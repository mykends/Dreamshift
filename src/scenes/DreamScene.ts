import Phaser from 'phaser';
import {
  type Axis,
  type Dir,
  type GameState,
  type Perspective,
  type RoomId,
  type ShiftAction,
  DX,
  DY,
  canPass,
  hasDoor,
  isLineLocked,
  linesOf,
  opposite,
  parseLevel,
  portalPartner,
  reachableRooms,
  positionOf,
  roomAt,
  shift,
} from '../logic';
import { DREAM_COUNT, RECIPES, dreamAt, randomSeed, type Dream } from '../procgen';
import { ENDING, interludeLine, phoneRoom, tear } from '../story';
import { ENDING_TRACK, ambienceFor, actOf, detuneFor, loop, playMusic, sfx, slideFor, trackFor, type Loop, type SfxKey, type SfxOptions } from '../audio';
import { MARK_COLORS, buildDreamRoom, type DreamRoomView, type RoomViewOptions } from '../dream/DreamRoomView';
import { SHADE, Shade, type ShadeWorld } from '../dream/Shade';
import type { Point } from '../dream/path';
import { ROOM_COLS, ROOM_H, ROOM_ROWS, ROOM_W, TILE, layoutRoom, type RoomLayout, type Tile } from '../dream/layout';
import { GAME_H, GAME_W, TEXT } from '../view/constants';
import { clearSeed, recordWin, seedFor, setSeed } from '../view/progress';
import { type ControlLayout, controlLayout } from '../view/settings';
import { iconButton, label, textButton, tweenP } from '../view/ui';

// Collision tile indices in the (invisible) physics tilemap.
const SOLID = 0;
const ONE_WAY = 1; // platforms and ladder tops: you can stand on them, and pass through from the other side

const FEEL = {
  run: 74,
  jump: 194, // reaches a shelf (3 tiles up) with a little to spare
  gravity: 540,
  climb: 58,
  walkTop: 70,
  shiftMs: 230,
};

/** Lights Out: lightning strikes every 6.5-9.5 s, all at once, like a real storm. */
const STORM = { min: 6500, max: 9500 };

/** How bright a strike is, `t` ms after it hits: a flash, a flicker, a second flash, then it dies away. */
function strikeLight(t: number): number {
  if (t < 0) return 0;
  if (t < 70) return 1;
  if (t < 150) return 0.3;
  if (t < 240) return 1;
  return Math.exp(-(t - 240) / 260);
}
/** The order Waking Hour turns through the views. */
const CYCLE: readonly Perspective[] = ['side', 'top', 'flipped'];
const VIEW_NAME: Record<Perspective, string> = { side: 'from the side', top: 'from above', flipped: 'upside down' };

const TAGLINE: Record<Perspective, string> = {
  side: 'seen from the side',
  top: 'seen from above',
  flipped: 'seen upside down',
};
const CONTROLS: Record<ControlLayout, Record<Perspective, string>> = {
  classic: {
    side: 'a d move   w / space jump   w s climb   shift + wasd shifts',
    top: 'w a s d / arrows move   shift + wasd shifts',
    flipped: 'a d move   s / space jump   w s climb   shift + wasd shifts',
  },
  split: {
    side: 'j l move   i / space jump   i k climb   shift + wasd shifts',
    top: 'i j k l / arrows move   shift + wasd shifts',
    flipped: 'j l move   k / space jump   i k climb   shift + wasd shifts',
  },
};

/** Phaser key names. Movement is polled every frame; shifting fires on key down while Shift is held. */
interface KeyMap {
  left: string[];
  right: string[];
  up: string[];
  down: string[];
  /** Pressed with Shift: slide your row (left/right) or column (up/down). */
  shift: Record<string, [Axis, 1 | -1]>;
}
const SHIFT_WASD: KeyMap['shift'] = { A: ['row', -1], D: ['row', 1], W: ['col', -1], S: ['col', 1] };
const KEYMAPS: Record<ControlLayout, KeyMap> = {
  classic: {
    left: ['A', 'LEFT'],
    right: ['D', 'RIGHT'],
    up: ['W', 'UP'],
    down: ['S', 'DOWN'],
    shift: { ...SHIFT_WASD, LEFT: ['row', -1], RIGHT: ['row', 1], UP: ['col', -1], DOWN: ['col', 1] },
  },
  // One hand moves, the other shifts: Shift + IJKL still moves, so you never stop to shift.
  split: { left: ['J', 'LEFT'], right: ['L', 'RIGHT'], up: ['I', 'UP'], down: ['K', 'DOWN'], shift: SHIFT_WASD },
};
const ARROW_CODE: Record<string, string> = { LEFT: 'ArrowLeft', RIGHT: 'ArrowRight', UP: 'ArrowUp', DOWN: 'ArrowDown' };
/** Phaser key name → KeyboardEvent.code. */
const codeOf = (name: string) => ARROW_CODE[name] ?? `Key${name}`;

interface Snapshot {
  state: GameState;
  x: number;
  y: number;
  frag: boolean;
  key: boolean;
  perspective: Perspective;
}

export class DreamScene extends Phaser.Scene {
  private index = 0;
  /** The dream's seed (1..1000): which arrangement of this dream you're in. */
  private dreamSeed = 1;
  private dream!: Dream;
  private perspective: Perspective = 'side';
  /** Seed for room interiors (furniture, shelves). */
  private seed = 1;
  private state!: GameState;
  private layouts = new Map<RoomId, RoomLayout>();
  private views = new Map<RoomId, DreamRoomView>();
  private board!: Phaser.GameObjects.Container;
  private ox = 0;
  private oy = 0;

  private player!: Phaser.Types.Physics.Arcade.SpriteWithDynamicBody;
  private map?: Phaser.Tilemaps.Tilemap;
  private layer?: Phaser.Tilemaps.TilemapLayer;
  private collider?: Phaser.Physics.Arcade.Collider;
  /**
   * While the house slides, the room you're in carries its own collision with it,
   * so you can keep walking, jumping and climbing inside it mid-shift.
   */
  private ride?: {
    view: Phaser.GameObjects.Container;
    tiles: Tile[][];
    last: { x: number; y: number };
    map: Phaser.Tilemaps.Tilemap;
    layer: Phaser.Tilemaps.TilemapLayer;
    collider: Phaser.Physics.Arcade.Collider;
    /** When your room wraps around the edge: your double in the room coming in from the other side. */
    ghost?: { sprite: Phaser.GameObjects.Sprite; twin: Phaser.GameObjects.Container };
  };

  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private keymap: KeyMap = KEYMAPS.classic;
  private climbing = false;
  private shifting = false;
  private won = false;
  private fragCollected = false;
  private history: Snapshot[] = [];
  /** Input timestamps (ms). Events, not polling, so quick taps are never lost. */
  private jumpAt = -1e9;
  private awayAt = -1e9;
  private groundAt = -1e9;

  private shade?: Shade;
  private catching = false;
  /**
   * The Shade's mind. It hunts by sight and sound: it wanders, comes to look
   * where it heard a shift, stops and stares when it first sees you, then comes for you.
   */
  private shadeMode: 'wander' | 'listen' | 'notice' | 'hunt' = 'wander';
  private shadeTarget?: Point;
  private noticeUntil = 0;
  private lastSeenAt = -1e9;
  private darkness?: Phaser.GameObjects.RenderTexture;
  private lightBig!: Phaser.GameObjects.Image;
  private lightSmall!: Phaser.GameObjects.Image;
  private lightTiny!: Phaser.GameObjects.Image;
  private lightDoor!: Phaser.GameObjects.Image;
  /**
   * Dark dreams: the openings of each room that lead somewhere right now (in px, local to the room),
   * so the ones in your room can glow. No glow means a wall.
   */
  private doorways = new Map<RoomId, { x: number; y: number }[]>();
  /** When the house last moved (shift or undo): your room's doorways flare up to show what changed. */
  private movedAt = -1e9;
  private dread?: Phaser.GameObjects.Rectangle;

  private seals!: Phaser.GameObjects.Graphics;
  private guide!: Phaser.GameObjects.Graphics;
  private guideIcons: Phaser.GameObjects.Image[] = [];
  private guideCell = '';
  private fragIcon?: Phaser.GameObjects.Image;

  // --- the rules of dreams 5-15
  /** Guest Rooms: holding the key to the waking door. */
  private keyHeld = false;
  /** The room with tonight's phone (story.ts). */
  private phone?: RoomId;
  private hasKey = false;
  private keyIcon?: Phaser.GameObjects.Graphics;
  /** A House of Doors: stepping onto a numbered door only works after stepping off one. */
  private portalArmed = true;
  /** Lights Out: rooms you've been in stay faintly visible. */
  private visited = new Set<RoomId>();
  /** When the last lightning struck, and when the next one will. */
  private strikeAt = -1e9;
  private nextStrike = 0;
  /** Crawlspace: shifts you can make before your light is gone. */
  private candles = 0;
  private candleHud?: Phaser.GameObjects.Graphics;
  /** Hide and Seek: in a wardrobe; whether it saw you get in; where it last saw you; where it's searching. */
  private hidden = false;
  private seenHiding = false;
  private noteAt = 0;
  private controls?: Phaser.GameObjects.Text;
  private nextView?: Phaser.GameObjects.Text;

  // --- sound (audio.ts)
  /** When the last footstep played, and whether you were in the air last frame. */
  private stepAt = 0;
  private wasAirborne = false;
  private airAt = 0;
  /** Your heartbeat: it quickens and grows louder as the Shade closes in. */
  private heartbeat?: Loop;
  /** Act 3: the phone rings the first time you walk into its room. */
  private phoneRang = false;
  private bumpAt = 0;

  constructor() {
    super('dream');
  }

  init(data: { index?: number; seed?: number }): void {
    this.index = Math.min(data.index ?? 0, DREAM_COUNT - 1);
    this.dreamSeed = data.seed ?? 0;
    this.layouts = new Map();
    this.views = new Map();
    this.history = [];
    this.climbing = false;
    this.shifting = false;
    this.won = false;
    this.fragCollected = false;
    this.guideIcons = [];
    this.guideCell = '';
    this.jumpAt = this.awayAt = this.groundAt = -1e9;
    this.map = undefined;
    this.layer = undefined;
    this.collider = undefined;
    this.ride = undefined;
    this.shade = undefined;
    this.darkness = undefined;
    this.dread = undefined;
    this.catching = false;
    this.shadeMode = 'wander';
    this.shadeTarget = undefined;
    this.noticeUntil = 0;
    this.lastSeenAt = -1e9;
    this.keyHeld = false;
    this.hasKey = false;
    this.keyIcon = undefined;
    this.portalArmed = true;
    this.visited = new Set();
    this.strikeAt = -1e9;
    this.nextStrike = 0;
    this.doorways = new Map();
    this.movedAt = -1e9;
    this.candles = 0;
    this.candleHud = undefined;
    this.hidden = false;
    this.seenHiding = false;
    this.controls = undefined;
    this.nextView = undefined;
    this.stepAt = 0;
    this.wasAirborne = false;
    this.airAt = 0;
    this.heartbeat = undefined;
    this.phoneRang = false;
    this.bumpAt = 0;
  }

  /** A sound effect, pitched for this act. */
  private play(key: SfxKey, o: SfxOptions = {}): void {
    sfx(this, key, { ...o, detune: (o.detune ?? 0) + detuneFor(this.index) });
  }

  create(): void {
    const id = dreamAt(this.index, 1).recipe.id;
    this.dream = dreamAt(this.index, this.dreamSeed || seedFor(id, randomSeed));
    this.dreamSeed = this.dream.seed;
    setSeed(id, this.dreamSeed); // leave and come back: same dream until you wake
    const level = this.dream.level;
    this.perspective = level.perspective ?? 'side';
    this.seed = this.dreamSeed * 31 + this.index * 7 + 1;
    this.state = parseLevel(level);
    const s = this.state;

    this.hasKey = s.rooms.some((r) => r.key);
    this.phone = phoneRoom(s.rooms, s.walker.room, this.dreamSeed);
    this.add.image(0, 0, 'bg_night').setOrigin(0).setScrollFactor(0);
    // A house bigger than the screen scrolls: the camera follows the dreamer.
    const W = s.width * ROOM_W;
    const H = s.height * ROOM_H;
    const wide = W > GAME_W - 24;
    const tall = H > GAME_H - 52;
    this.ox = wide ? 16 : Math.round((GAME_W - W) / 2);
    this.oy = tall ? 30 : Math.round(26 + (GAME_H - 26 - 26 - H) / 2);
    this.add.rectangle(this.ox - 3, this.oy - 2, W + 6, H + 6, 0x0c0a1c, 0.55).setOrigin(0);

    this.board = this.add.container(this.ox, this.oy);
    const mask = this.make.graphics({}, false).fillRect(this.ox, this.oy, W, H);
    this.board.setMask(mask.createGeometryMask());
    this.seals = this.add.graphics();
    this.board.add(this.seals);
    this.buildRooms();
    this.drawLinks();

    // --- player
    const start = positionOf(s, s.walker.room);
    const top = this.perspective === 'top';
    const px = this.ox + start.x * ROOM_W + (top ? ROOM_W / 2 : 3 * TILE);
    const py = this.oy + start.y * ROOM_H + (top ? ROOM_H / 2 : this.perspective === 'flipped' ? 2 * TILE : ROOM_H - 2 * TILE);
    this.player = this.physics.add.sprite(px, py, 'sleeper');
    this.fitPlayer();
    this.player.setCollideWorldBounds(true);
    this.player.body.setMaxVelocity(140, 300);
    this.physics.world.setBounds(this.ox, this.oy, W, H);
    // Default tile bias (16px) is two of our tiles: bodies brushing a shelf got snapped onto its far side.
    // Our fastest speed is ~5 px/frame, so 6 px is enough to stop tunnelling.
    this.physics.world.TILE_BIAS = 6;
    if (wide || tall) {
      this.cameras.main
        .setBounds(0, 0, Math.max(GAME_W, W + 2 * this.ox), Math.max(GAME_H, H + this.oy + 42))
        .startFollow(this.player, true, 0.12, tall ? 0.12 : 0);
    }

    // --- the Shade, if this dream has one
    const shadeRoom = s.rooms.find((r) => r.shade);
    if (shadeRoom) {
      const sp = positionOf(s, shadeRoom.id);
      this.shade = new Shade(this, this.ox + sp.x * ROOM_W + ROOM_W / 2, this.oy + sp.y * ROOM_H + ROOM_H / 2);
    }
    if (this.dream.recipe.candles) this.candles = Math.max(this.dream.par + 2, this.dream.fragPar + 1);
    this.rebuildCollision();

    // --- draw order above the board: darkness, then glowing eyes and dread, then UI
    if (level.dark) {
      this.darkness = this.add.renderTexture(0, 0, GAME_W, GAME_H).setOrigin(0).setDepth(5).setScrollFactor(0);
      this.lightBig = this.make.image({ key: 'light_mask', add: false });
      this.lightSmall = this.make.image({ key: 'light_mask', add: false }).setScale(0.6);
      this.lightTiny = this.make.image({ key: 'light_mask', add: false }).setScale(0.22);
      this.lightDoor = this.make.image({ key: 'light_mask', add: false });
    }
    this.shade?.eyes.setDepth(6);
    if (this.shade) this.dread = this.add.rectangle(0, 0, GAME_W, GAME_H, 0x6a0020, 0).setOrigin(0).setDepth(6).setScrollFactor(0);

    this.guide = this.add.graphics().setDepth(8); // in the world: it marks rows and columns
    const uiFrom = this.children.list.length;
    this.buildHud(level.name);
    this.add.image(0, 0, 'vignette').setOrigin(0);
    // The HUD stays put on screen, even when the camera scrolls.
    for (const o of this.children.list.slice(uiFrom)) {
      (o as unknown as Phaser.GameObjects.Components.Depth).setDepth?.(8);
      (o as unknown as Phaser.GameObjects.Components.ScrollFactor).setScrollFactor?.(0);
    }

    const kb = this.input.keyboard!;
    this.keymap = KEYMAPS[controlLayout()];
    this.keys = kb.addKeys('W,A,S,D,I,J,K,L,UP,DOWN,LEFT,RIGHT,SPACE,SHIFT,Z,R,ESC') as Record<string, Phaser.Input.Keyboard.Key>;
    kb.addCapture('SPACE,UP,DOWN,LEFT,RIGHT,SHIFT');
    kb.on('keydown', (e: KeyboardEvent) => this.onKey(e));
    kb.on('keyup', (e: KeyboardEvent) => this.onKeyUp(e));
    kb.on('keydown-Z', () => this.undo());
    kb.on('keydown-R', () => this.scene.restart({ index: this.index, seed: this.dreamSeed }));
    kb.on('keydown-N', () => this.reroll());
    kb.on('keydown-ESC', () => {
      sfx(this, 'back');
      this.scene.start('dreams');
    });

    // --- sound: this dream's track, the bed under it, and your heartbeat if something hunts you
    playMusic(this, trackFor(this.index));
    const bed = ambienceFor(this.index, this.dream.recipe);
    if (bed) loop(this, bed);
    if (this.shade) this.heartbeat = loop(this, 'heartbeat', 0) ?? undefined;
    if (this.candles) this.time.delayedCall(500, () => this.play('match')); // the candles are lit

    this.ambience();
    this.intro(level.name);
  }

  // ================================================================ geometry

  private placeViews(): void {
    const s = this.state;
    for (let y = 0; y < s.height; y++) {
      for (let x = 0; x < s.width; x++) this.views.get(s.cells[y]![x]!)!.container.setPosition(x * ROOM_W, y * ROOM_H);
    }
  }

  private viewOpts(): RoomViewOptions {
    const r = this.dream.recipe;
    return {
      showFragment: !this.fragCollected,
      showKey: !this.keyHeld,
      locked: this.hasKey && !this.keyHeld,
      kinds: r.rooms,
      act: (Math.min(2, Math.floor(this.index / 5)) + 1) as 1 | 2 | 3,
      hiding: !!r.seek,
      phone: this.phone,
    };
  }

  /** (Re)build every room's layout and look for the current view. */
  private buildRooms(): void {
    for (const v of this.views.values()) v.container.destroy();
    this.views.clear();
    for (const room of this.state.rooms) {
      this.layouts.set(room.id, layoutRoom(room, this.perspective, this.seed, { hiding: !!this.dream.recipe.seek }));
      const v = buildDreamRoom(this, room, this.perspective, this.seed, this.viewOpts());
      this.views.set(room.id, v);
      this.board.addAt(v.container, 0); // under the sealed-doorway boards
    }
    this.placeViews();
  }

  /** The dreamer's body and gravity for the current view. */
  private fitPlayer(): void {
    const p = this.perspective;
    const top = p === 'top';
    this.player.anims.stop();
    this.player.setTexture(top ? 'sleeper_top' : 'sleeper', 0).setFlipY(p === 'flipped');
    if (top) this.player.body.setSize(6, 6).setOffset(2, 3);
    else if (p === 'flipped') this.player.body.setSize(6, 13).setOffset(3, 0);
    else this.player.body.setSize(6, 13).setOffset(3, 3);
    this.physics.world.gravity.y = top ? 0 : p === 'flipped' ? -FEEL.gravity : FEEL.gravity;
    this.player.body.setAllowGravity(true);
    this.climbing = false;
  }

  /** Waking Hour: turn the whole dream to a new view. You stay in the room you're in. */
  private setPerspective(p: Perspective): void {
    if (p === this.perspective) return;
    const cell = this.playerCell();
    const lx = Phaser.Math.Clamp(this.player.x - (this.ox + cell.x * ROOM_W), 1.5 * TILE, ROOM_W - 1.5 * TILE);
    this.perspective = p;
    this.buildRooms();
    this.fitPlayer();
    const top = p === 'top';
    this.player.body.reset(
      this.ox + cell.x * ROOM_W + (top ? ROOM_W / 2 : lx),
      this.oy + cell.y * ROOM_H + (top ? ROOM_H / 2 : p === 'flipped' ? 2 * TILE : ROOM_H - 2 * TILE),
    );
    this.rebuildCollision();
    this.unstickAll();
    this.shade?.invalidate();
    this.controls?.setText(CONTROLS[controlLayout()][p]);
    this.nextView?.setText(`next shift: ${VIEW_NAME[this.nextPerspective()]}`);
  }

  private nextPerspective(): Perspective {
    return CYCLE[(CYCLE.indexOf(this.perspective) + 1) % CYCLE.length]!;
  }

  /** Linked rows: a coloured bar at both ends of each row that moves with others. */
  private drawLinks(): void {
    const groups = this.state.linked ?? [];
    if (!groups.length) return;
    const g = this.add.graphics();
    const W = this.state.width * ROOM_W;
    groups.forEach((rows, i) => {
      const color = MARK_COLORS[i % MARK_COLORS.length]!;
      for (const r of rows) {
        const y = this.oy + r * ROOM_H + 6;
        g.fillStyle(color, 1).fillRect(this.ox - 7, y, 4, ROOM_H - 12).fillRect(this.ox + W + 3, y, 4, ROOM_H - 12);
        // a chain link, so it doesn't rely on colour alone
        g.lineStyle(1, 0x141128).strokeRect(this.ox - 7 + 0.5, y + ROOM_H / 2 - 9, 3, 4).strokeRect(this.ox + W + 3 + 0.5, y + ROOM_H / 2 - 9, 3, 4);
      }
    });
  }

  /** Tile at a world tile coordinate, looked up through the current arrangement. */
  private tileAt(tx: number, ty: number): Tile {
    const s = this.state;
    const cx = Math.floor(tx / ROOM_COLS);
    const cy = Math.floor(ty / ROOM_ROWS);
    if (cx < 0 || cy < 0 || cx >= s.width || cy >= s.height) return '#';
    const layout = this.layouts.get(s.cells[cy]![cx]!)!;
    return layout.tiles[ty - cy * ROOM_ROWS]![tx - cx * ROOM_COLS]!;
  }

  private tileAtWorld(wx: number, wy: number): Tile {
    const r = this.ride;
    if (r) {
      // Mid-shift only your own room is solid ground: read it where it is right now.
      const tx = Math.floor((wx - this.ox - r.view.x) / TILE);
      const ty = Math.floor((wy - this.oy - r.view.y) / TILE);
      return r.tiles[ty]?.[tx] ?? '#';
    }
    return this.tileAt(Math.floor((wx - this.ox) / TILE), Math.floor((wy - this.oy) / TILE));
  }

  /** Rebuild the invisible physics tilemap from the current arrangement. */
  private rebuildCollision(): void {
    this.collider?.destroy();
    this.layer?.destroy();
    this.map?.destroy();
    const s = this.state;
    this.seals.clear();
    const { map, layer } = this.collisionLayer(s.width * ROOM_COLS, s.height * ROOM_ROWS, this.ox, this.oy, (tx, ty) => this.tileAt(tx, ty), (tx, ty) => {
      if (!this.isSealed(tx, ty)) return false;
      this.drawSeal(tx, ty);
      return true;
    });
    this.map = map;
    this.layer = layer;
    if (this.dream.level.dark) this.findDoorways();
    this.collider = this.physics.add.collider(this.player, layer, undefined, this.passOneWay);
  }

  /** Ladder tops and platforms let you through while you climb. */
  private passOneWay = (_p: unknown, tile: unknown): boolean => {
    const t = tile as Phaser.Tilemaps.Tile;
    return !(t.index === ONE_WAY && this.climbing);
  };

  /**
   * An invisible collision layer of w×h tiles at (x, y). `tile` reads the tiles (outside counts as wall);
   * `sealed` says whether an open tile is boarded shut.
   */
  private collisionLayer(
    w: number,
    h: number,
    x: number,
    y: number,
    tile: (tx: number, ty: number) => Tile,
    sealed: (tx: number, ty: number) => boolean,
  ): { map: Phaser.Tilemaps.Tilemap; layer: Phaser.Tilemaps.TilemapLayer } {
    const map = this.make.tilemap({ tileWidth: TILE, tileHeight: TILE, width: w, height: h });
    const ts = map.addTilesetImage('tiles_side', 'tiles_side', TILE, TILE, 0, 0, 0)!;
    const layer = map.createBlankLayer('collision', ts, x, y)!;
    layer.setVisible(false);
    const gravityUp = this.perspective === 'flipped';
    const solidTile = (t: Tile) => t === '#' || t === 'o';
    for (let ty = 0; ty < h; ty++) {
      for (let tx = 0; tx < w; tx++) {
        const t = tile(tx, ty);
        if (solidTile(t) || sealed(tx, ty)) {
          layer.putTileAt(SOLID, tx, ty);
        } else if (t === '=') {
          layer.putTileAt(ONE_WAY, tx, ty);
        } else if (t === 'H' && this.perspective !== 'top') {
          // The end of a ladder (where it meets open air) is something to stand on.
          const beyond = tile(tx, ty + (gravityUp ? 1 : -1));
          if (beyond !== 'H') layer.putTileAt(ONE_WAY, tx, ty);
        }
      }
    }
    // Faces by hand: Phaser's automatic faces treat one-way tiles as solid neighbours,
    // which hides real walls next to them.
    const isSolid = (x: number, y: number) => layer.getTileAt(x, y)?.index === SOLID;
    layer.forEachTile((tile) => {
      if (tile.index === SOLID) {
        tile.setCollision(true, true, true, true, false);
        tile.faceTop = !isSolid(tile.x, tile.y - 1);
        tile.faceBottom = !isSolid(tile.x, tile.y + 1);
        tile.faceLeft = !isSolid(tile.x - 1, tile.y);
        tile.faceRight = !isSolid(tile.x + 1, tile.y);
      } else if (tile.index === ONE_WAY) {
        tile.setCollision(false, false, !gravityUp, gravityUp, false);
        tile.faceTop = !gravityUp;
        tile.faceBottom = gravityUp;
        tile.faceLeft = tile.faceRight = false;
      }
    });
    return { map, layer };
  }

  /** Dark dreams: where each room's open doorways are, one point per opening (the middle of its run of tiles). */
  private findDoorways(): void {
    this.doorways.clear();
    const s = this.state;
    for (let cy = 0; cy < s.height; cy++) {
      for (let cx = 0; cx < s.width; cx++) {
        const points: { x: number; y: number }[] = [];
        const open = (lx: number, ly: number) => {
          const t = this.tileAt(cx * ROOM_COLS + lx, cy * ROOM_ROWS + ly);
          return (t === '.' || t === 'H') && !this.isSealed(cx * ROOM_COLS + lx, cy * ROOM_ROWS + ly);
        };
        // Walk each edge and mark the middle of every run of open tiles.
        const edge = (len: number, at: (i: number) => [number, number]) => {
          let start = -1;
          for (let i = 0; i <= len; i++) {
            const isOpen = i < len && open(...at(i));
            if (isOpen && start < 0) start = i;
            if (!isOpen && start >= 0) {
              const [lx, ly] = at((start + i - 1) / 2);
              points.push({ x: (lx + 0.5) * TILE, y: (ly + 0.5) * TILE });
              start = -1;
            }
          }
        };
        edge(ROOM_ROWS, (i) => [0, i]);
        edge(ROOM_ROWS, (i) => [ROOM_COLS - 1, i]);
        edge(ROOM_COLS, (i) => [i, 0]);
        edge(ROOM_COLS, (i) => [i, ROOM_ROWS - 1]);
        this.doorways.set(s.cells[cy]![cx]!, points);
      }
    }
  }

  /**
   * A doorway or hatch on a room's edge only opens if the other side is open too
   * (same rule as the logic's canPass). Otherwise it is sealed shut.
   */
  private isSealed(tx: number, ty: number): boolean {
    const t = this.tileAt(tx, ty);
    if (t !== '.' && t !== 'H') return false;
    const lx = tx % ROOM_COLS;
    const ly = ty % ROOM_ROWS;
    const across = (dx: number, dy: number) => {
      const n = this.tileAt(tx + dx, ty + dy); // out of the board counts as '#'
      return n === '#' || n === 'o';
    };
    if (lx === 0 && across(-1, 0)) return true;
    if (lx === ROOM_COLS - 1 && across(1, 0)) return true;
    if (ly === 0 && across(0, -1)) return true;
    if (ly === ROOM_ROWS - 1 && across(0, 1)) return true;
    return false;
  }

  /** Boards nailed across a sealed opening, so it reads as closed. */
  private drawSeal(tx: number, ty: number): void {
    const x = tx * TILE;
    const y = ty * TILE;
    this.seals.fillStyle(0x4a3a5e).fillRect(x, y, TILE, TILE);
    this.seals.fillStyle(0x94704f).fillRect(x, y + 2, TILE, 2).fillRect(x, y + 5, TILE, 1);
  }

  private playerCell(): { x: number; y: number } {
    const b = this.player.body;
    return {
      x: Phaser.Math.Clamp(Math.floor((b.center.x - this.ox) / ROOM_W), 0, this.state.width - 1),
      y: Phaser.Math.Clamp(Math.floor((b.center.y - this.oy) / ROOM_H), 0, this.state.height - 1),
    };
  }

  // ================================================================ input

  private onKey(e: KeyboardEvent): void {
    if (e.repeat || this.won || this.catching) return; // caught: the dream is already starting over
    const m = this.keymap;
    if (e.shiftKey) {
      const name = Object.keys(m.shift).find((k) => codeOf(k) === e.code);
      if (name) {
        const [axis, delta] = m.shift[name]!;
        if (!this.shifting) void this.doShift(axis, delta);
        return; // a shift, not a jump
      }
    }
    if (e.code === 'Space') this.jumpAt = this.time.now;
    if (this.awayCodes().includes(e.code)) this.awayAt = this.time.now;
  }

  /** The "away from the floor" keys: they jump (and climb up, held on a ladder). */
  private awayCodes(): string[] {
    return (this.perspective === 'flipped' ? this.keymap.down : this.keymap.up).map(codeOf);
  }

  /** Variable jump height: letting go of jump early cuts the rise short (a hop). */
  private onKeyUp(e: KeyboardEvent): void {
    if (this.perspective === 'top' || this.won) return;
    const flipped = this.perspective === 'flipped';
    if ((e.code !== 'Space' && !this.awayCodes().includes(e.code)) || this.climbing) return;
    const b = this.player.body;
    const rising = flipped ? b.velocity.y > 0 : b.velocity.y < 0;
    if (rising) b.setVelocityY(b.velocity.y * 0.45);
  }

  // ================================================================ update

  update(): void {
    this.nightmare();
    // Eyes in the wallpaper follow you.
    const p = this.player;
    for (const v of this.views.values()) for (const look of v.watchers) look(p.x, p.y);
    if (this.won || this.catching || (this.shifting && !this.ride)) return;
    if (this.ride) this.followRide();
    const k = this.keys;
    const m = this.keymap;
    const held = (names: string[]) => names.some((n) => k[n]!.isDown);
    const left = held(m.left);
    const right = held(m.right);
    const up = held(m.up);
    const down = held(m.down);

    // --- the dream power: holding Shift shows what you can slide (directions are handled in onKey).
    // You keep moving while you hold it: in a chase there's no time to stand still.
    if (k.SHIFT!.isDown && !this.shifting) this.drawGuide();
    else this.clearGuide();

    if (this.perspective === 'top') {
      const v = new Phaser.Math.Vector2((right ? 1 : 0) - (left ? 1 : 0), (down ? 1 : 0) - (up ? 1 : 0)).normalize().scale(FEEL.walkTop);
      this.player.setVelocity(v.x, v.y);
      this.animate(v.x, v.y);
      this.footsteps(v.x !== 0 || v.y !== 0, 300);
    } else {
      this.platform(left, right, up, down);
    }
    if (this.shifting) return; // pickups and hiding wait until the house settles
    this.checkPickups();
    this.checkHiding();
  }

  /**
   * Mid-shift: carry the dreamer and their room's collision along with the sliding room,
   * and keep them inside it (its doorways lead nowhere until the house settles).
   */
  private followRide(): void {
    const r = this.ride!;
    const v = r.view;
    const rx = this.ox + v.x;
    const ry = this.oy + v.y;
    let dx = v.x - r.last.x;
    let dy = v.y - r.last.y;
    r.last = { x: v.x, y: v.y };
    r.layer.setPosition(rx, ry);
    const b = this.player.body;
    // Held in by the room's edge (say, standing over a hatch): stop pushing against it.
    if (b.left + dx < rx + 1) {
      dx = rx + 1 - b.left;
      b.velocity.x = Math.max(0, b.velocity.x);
    }
    if (b.right + dx > rx + ROOM_W - 1) {
      dx = rx + ROOM_W - 1 - b.right;
      b.velocity.x = Math.min(0, b.velocity.x);
    }
    if (b.top + dy < ry + 1) {
      dy = ry + 1 - b.top;
      b.velocity.y = Math.max(0, b.velocity.y);
    }
    if (b.bottom + dy > ry + ROOM_H - 1) {
      dy = ry + ROOM_H - 1 - b.bottom;
      b.velocity.y = Math.min(0, b.velocity.y);
    }
    this.player.x += dx;
    this.player.y += dy;
    if (r.ghost) {
      const p = this.player;
      r.ghost.sprite
        .setPosition(this.ox + r.ghost.twin.x + (p.x - rx), this.oy + r.ghost.twin.y + (p.y - ry))
        .setTexture(p.texture.key, p.frame.name)
        .setFlip(p.flipX, p.flipY);
    }
  }

  private platform(left: boolean, right: boolean, up: boolean, down: boolean): void {
    const b = this.player.body;
    const g = this.perspective === 'flipped' ? -1 : 1;
    const onGround = g > 0 ? b.blocked.down : b.blocked.up;
    // On a ladder if the body's middle, or the tile just under the feet, is ladder.
    // (Feet check lets you climb down from standing on a ladder top.)
    const ladder =
      this.tileAtWorld(b.center.x, b.center.y) === 'H' || this.tileAtWorld(b.center.x, g > 0 ? b.bottom + 1 : b.top - 1) === 'H';
    const now = this.time.now;
    if (onGround) this.groundAt = now;
    // Jump buffer: a press up to 130 ms before landing still counts.
    const space = now - this.jumpAt < 130;
    // The "away from the floor" key also jumps, but only when not on a ladder (there it climbs).
    const awayKey = now - this.awayAt < 130;
    const dir = (right ? 1 : 0) - (left ? 1 : 0);

    if (!this.climbing && ladder && (up || down)) this.climbing = true;
    if (this.climbing && (!ladder || space)) {
      this.climbing = false;
      if (space) {
        b.setVelocityY(-FEEL.jump * g);
        this.jumpAt = -1e9;
      }
    }
    const jumpKey = space || (awayKey && !ladder);

    if (this.climbing) {
      b.setAllowGravity(false);
      b.setVelocity(dir * FEEL.run * 0.5, ((down ? 1 : 0) - (up ? 1 : 0)) * FEEL.climb);
      this.player.anims.play('sleeper-climb', true);
      if (!up && !down) this.player.anims.pause();
      else this.player.anims.resume();
      this.footsteps(up || down, 420, 0.6); // rungs: slower and softer
      this.wasAirborne = false;
      return;
    }
    b.setAllowGravity(true);
    b.setVelocityX(dir * FEEL.run);
    // Only a real fall or jump lands. Walking over tile seams can lift you for a frame or two,
    // and a landing on top of a footstep sounded like a double step.
    if (!onGround && !this.wasAirborne) this.airAt = now;
    if (onGround && this.wasAirborne && now - this.airAt > 150) {
      this.play('land');
      this.stepAt = now; // the landing is this step
    }
    this.wasAirborne = !onGround;
    this.footsteps(onGround && dir !== 0, 280);
    // Coyote time: you can still jump for 90 ms after walking off a ledge.
    if (jumpKey && now - this.groundAt < 90) {
      b.setVelocityY(-FEEL.jump * g);
      this.jumpAt = this.awayAt = this.groundAt = -1e9;
    }
    this.animate(dir, onGround ? 0 : 1);
  }

  /** Wood underfoot from the side; seen from above you're on rugs, so the steps are softer and vary. */
  private footsteps(moving: boolean, gapMs: number, volume = 1): void {
    const now = this.time.now;
    if (!moving || now - this.stepAt < gapMs) return;
    this.stepAt = now;
    const key: SfxKey = this.perspective === 'top' ? (`step_carpet_${Phaser.Math.Between(0, 4)}` as SfxKey) : 'step';
    this.play(key, { volume, rate: Phaser.Math.FloatBetween(0.9, 1.1) });
  }

  private animate(vx: number, vy: number): void {
    const p = this.player;
    if (this.perspective === 'top') {
      if (vx === 0 && vy === 0) {
        p.anims.stop();
        return;
      }
      if (Math.abs(vx) > Math.abs(vy)) {
        p.setFlipX(vx < 0);
        p.anims.play('top-side', true);
      } else {
        p.setFlipX(false);
        p.anims.play(vy < 0 ? 'top-up' : 'top-down', true);
      }
      return;
    }
    if (vx !== 0) p.setFlipX(vx < 0);
    p.anims.play(vx !== 0 && vy === 0 ? 'sleeper-walk' : 'sleeper-idle', true);
  }

  // ================================================================ shifting

  private drawGuide(): void {
    const cell = this.playerCell();
    const key = `${cell.x},${cell.y}`;
    if (key === this.guideCell) return;
    this.clearGuide();
    this.guideCell = key;
    const s = this.state;
    const W = s.width * ROOM_W;
    const H = s.height * ROOM_H;
    const rowLocked = isLineLocked(s, 'row', cell.y);
    const colLocked = isLineLocked(s, 'col', cell.x);
    this.guide.fillStyle(0xffffff, 0.08);
    // Linked rows light up together: they move as one.
    if (!rowLocked) for (const r of linesOf(s, 'row', cell.y)) this.guide.fillRect(this.ox, this.oy + r * ROOM_H, W, ROOM_H);
    if (!colLocked) this.guide.fillRect(this.ox + cell.x * ROOM_W, this.oy, ROOM_W, H);
    this.guide.lineStyle(1, 0xffe9a8, 0.6).strokeRect(this.ox + cell.x * ROOM_W + 0.5, this.oy + cell.y * ROOM_H + 0.5, ROOM_W - 1, ROOM_H - 1);
    const icon = (x: number, y: number, angle: number, locked: boolean) => {
      const img = this.add.image(x, y, locked ? 'icon_lock' : 'arrow').setAngle(locked ? 0 : angle).setAlpha(locked ? 0.5 : 1).setDepth(8);
      this.guideIcons.push(img);
    };
    const cy = this.oy + cell.y * ROOM_H + ROOM_H / 2;
    const cx = this.ox + cell.x * ROOM_W + ROOM_W / 2;
    // Keep the arrows on screen when the house is bigger than it.
    const view = this.cameras.main.worldView;
    icon(Math.max(this.ox - 8, view.x + 8), cy, 180, rowLocked);
    icon(Math.min(this.ox + W + 8, view.right - 8), cy, 0, rowLocked);
    icon(cx, Math.max(this.oy - 8, view.y + 30), -90, colLocked);
    icon(cx, Math.min(this.oy + H + 8, view.bottom - 34), 90, colLocked);
  }

  private clearGuide(): void {
    if (!this.guideCell) return;
    this.guide.clear();
    this.guideIcons.forEach((i) => i.destroy());
    this.guideIcons = [];
    this.guideCell = '';
  }

  private async doShift(axis: Axis, delta: 1 | -1): Promise<void> {
    const cell = this.playerCell();
    const index = axis === 'row' ? cell.y : cell.x;
    const roomId = this.state.cells[cell.y]![cell.x]!;
    const before: GameState = { ...this.state, walker: { ...this.state.walker, room: roomId } };
    const a: ShiftAction = { type: 'shift', axis, index, delta };
    const after = shift(before, a);
    if (!after) {
      this.cameras.main.shake(120, 0.004);
      this.bump();
      return;
    }
    this.history.push(this.snapshot());
    this.shifting = true;
    this.play(slideFor(this.index), { volume: 0.7, rate: Phaser.Math.FloatBetween(0.95, 1.05) });
    this.clearGuide();
    this.seals.clear();
    // The house's collision is about to be wrong everywhere: only your own room's (below) counts.
    if (this.collider) this.collider.active = false;
    if (this.shade) this.shade.sprite.body.moves = false; // it rides (or waits); it doesn't hunt mid-shift

    const n = axis === 'row' ? before.width : before.height;
    // Every line that moves: this one, and any rows linked to it.
    const moving = new Map<RoomId, { line: number; i: number }>();
    for (const line of linesOf(before, axis, index)) {
      for (let i = 0; i < n; i++) moving.set(axis === 'row' ? before.cells[line]![i]! : before.cells[i]![line]!, { line, i });
    }
    const at = (line: number, i: number) => (axis === 'row' ? { x: i * ROOM_W, y: line * ROOM_H } : { x: line * ROOM_W, y: i * ROOM_H });
    const jobs: Promise<void>[] = [];
    const temp: Phaser.GameObjects.GameObject[] = [];
    const move = (target: object, to: { x: number; y: number }) =>
      jobs.push(tweenP(this, { targets: target, x: to.x, y: to.y, duration: FEEL.shiftMs, ease: 'Sine.easeInOut' }));

    // Everyone standing in a moving room rides along: the dreamer, and the Shade.
    interface Rider {
      sprite: Phaser.Types.Physics.Arcade.SpriteWithDynamicBody;
      room: RoomId;
      local: { x: number; y: number };
      vel: Phaser.Math.Vector2;
    }
    const riders: Rider[] = [];
    // You aren't carried by a tween: you keep moving inside your room while it slides.
    const pc = this.cellOf(this.player.body.center.x, this.player.body.center.y);
    const myRoom = before.cells[pc.y]![pc.x]!;
    if (moving.has(myRoom)) {
      const view = this.views.get(myRoom)!.container;
      const tiles = this.layouts.get(myRoom)!.tiles;
      const { map, layer } = this.collisionLayer(ROOM_COLS, ROOM_ROWS, this.ox + view.x, this.oy + view.y, (tx, ty) => tiles[ty]?.[tx] ?? '#', () => false);
      const collider = this.physics.add.collider(this.player, layer, undefined, this.passOneWay);
      this.ride = { view, tiles, last: { x: view.x, y: view.y }, map, layer, collider };
      this.player.setMask(this.board.mask!);
      // A room wrapping round slides off the edge of the board, and you with it: the room holds you in, not the world.
      this.player.setCollideWorldBounds(false);
    }
    for (const sprite of [this.player, this.shade?.sprite]) {
      if (sprite === this.player && this.ride) continue;
      if (!sprite) continue;
      const c = this.cellOf(sprite.body.center.x, sprite.body.center.y);
      const room = this.state.cells[c.y]![c.x]!;
      if (!moving.has(room)) continue;
      riders.push({
        sprite,
        room,
        local: { x: sprite.x - (this.ox + c.x * ROOM_W), y: sprite.y - (this.oy + c.y * ROOM_H) },
        vel: sprite.body.velocity.clone(),
      });
    }

    for (const [id, { line, i }] of moving) {
      const j = i + delta;
      move(this.views.get(id)!.container, at(line, j));
      if (j >= 0 && j < n) continue;
      // The room leaving one edge enters from the other: animate a twin, with twins of its riders.
      const twin = buildDreamRoom(this, before.rooms[id]!, this.perspective, this.seed, this.viewOpts());
      const from = at(line, j < 0 ? n : -1);
      const dest = at(line, j < 0 ? n - 1 : 0);
      twin.container.setPosition(from.x, from.y);
      this.board.add(twin.container);
      temp.push(twin.container);
      move(twin.container, dest);
      if (this.ride && id === myRoom) {
        const p = this.player;
        const ghost = this.add.sprite(p.x, p.y, p.texture.key, p.frame.name).setMask(this.board.mask!);
        temp.push(ghost);
        this.ride.ghost = { sprite: ghost, twin: twin.container };
      }
      for (const r of riders.filter((r) => r.room === id)) {
        const ghost = this.add.sprite(this.ox + from.x + r.local.x, this.oy + from.y + r.local.y, r.sprite.texture.key, r.sprite.frame.name);
        ghost.setFlip(r.sprite.flipX, r.sprite.flipY).setMask(this.board.mask!);
        temp.push(ghost);
        move(ghost, { x: this.ox + dest.x + r.local.x, y: this.oy + dest.y + r.local.y });
      }
    }
    for (const r of riders) {
      const { line, i } = moving.get(r.room)!;
      const d = at(line, i + delta);
      r.sprite.setMask(this.board.mask!);
      move(r.sprite, { x: this.ox + d.x + r.local.x, y: this.oy + d.y + r.local.y });
    }
    this.shade?.eyes.setVisible(false);
    await Promise.all(jobs);
    // Where you ended up in your room, and how you were moving.
    const ride = this.ride;
    const carried = ride && {
      local: { x: this.player.x - (this.ox + ride.view.x), y: this.player.y - (this.oy + ride.view.y) },
      vel: this.player.body.velocity.clone(),
    };
    if (ride) {
      ride.collider.destroy();
      ride.layer.destroy();
      ride.map.destroy();
      this.ride = undefined;
    }
    temp.forEach((o) => o.destroy());

    // commit
    this.state = after;
    this.placeViews();
    this.rebuildCollision();
    for (const r of riders) {
      r.sprite.clearMask();
      const np = positionOf(after, r.room);
      r.sprite.body.reset(this.ox + np.x * ROOM_W + r.local.x, this.oy + np.y * ROOM_H + r.local.y);
      this.keepInsideCell(r.sprite, np);
      r.sprite.body.setVelocity(r.vel.x, r.vel.y);
    }
    if (carried) {
      const np = positionOf(after, myRoom);
      this.player.clearMask().setCollideWorldBounds(true);
      this.player.body.reset(this.ox + np.x * ROOM_W + carried.local.x, this.oy + np.y * ROOM_H + carried.local.y);
      this.keepInsideCell(this.player, np);
      this.player.body.setVelocity(carried.vel.x, carried.vel.y);
    }
    if (this.shade) this.shade.sprite.body.moves = true;
    this.unstickAll();
    this.movedAt = this.time.now;
    this.shade?.eyes.setVisible(true);
    this.shade?.invalidate();
    this.hear(); // every shift makes a sound
    this.play('thud'); // ...and here it is: the rooms settle into place
    if (this.dream.level.cycle) {
      this.setPerspective(this.nextPerspective());
      this.cameras.main.flash(260, 200, 190, 255);
    }
    this.drawCandles();
    this.shifting = false;
  }

  /**
   * After the house moves, a doorway someone was standing in can seal shut around them.
   * Move them to the nearest open spot in their own room, so nobody slips through a wall.
   */
  private unstickAll(): void {
    this.unstick(this.player); // (the Shade drifts through walls: it can't get stuck)
  }

  private unstick(sprite: Phaser.Types.Physics.Arcade.SpriteWithDynamicBody): void {
    const b = sprite.body;
    const layer = this.layer;
    if (!layer) return;
    const solidUnder = (cx: number, cy: number) => {
      const x0 = Math.floor((cx - b.halfWidth - this.ox) / TILE);
      const x1 = Math.floor((cx + b.halfWidth - 0.01 - this.ox) / TILE);
      const y0 = Math.floor((cy - b.halfHeight - this.oy) / TILE);
      const y1 = Math.floor((cy + b.halfHeight - 0.01 - this.oy) / TILE);
      for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (layer.getTileAt(tx, ty)?.index === SOLID) return true;
      return false;
    };
    const c = b.center;
    if (!solidUnder(c.x, c.y)) return;
    const cell = this.cellOf(c.x, c.y);
    let best: { x: number; y: number; d: number } | null = null;
    for (let ty = 0; ty < ROOM_ROWS * 2; ty++) {
      for (let tx = 0; tx < ROOM_COLS * 2; tx++) {
        const x = this.ox + cell.x * ROOM_W + (tx + 1) * (TILE / 2);
        const y = this.oy + cell.y * ROOM_H + (ty + 1) * (TILE / 2);
        if (x + b.halfWidth > this.ox + (cell.x + 1) * ROOM_W || y + b.halfHeight > this.oy + (cell.y + 1) * ROOM_H) continue;
        if (solidUnder(x, y)) continue;
        const d = (x - c.x) ** 2 + (y - c.y) ** 2;
        if (!best || d < best.d) best = { x, y, d };
      }
    }
    if (best) b.reset(sprite.x + best.x - c.x, sprite.y + best.y - c.y);
  }

  private cellOf(x: number, y: number): { x: number; y: number } {
    return {
      x: Phaser.Math.Clamp(Math.floor((x - this.ox) / ROOM_W), 0, this.state.width - 1),
      y: Phaser.Math.Clamp(Math.floor((y - this.oy) / ROOM_H), 0, this.state.height - 1),
    };
  }

  /** After riding a shift, make sure a body sits inside its own room, not half in a neighbour's wall. */
  private keepInsideCell(sprite: Phaser.Types.Physics.Arcade.SpriteWithDynamicBody, cell: { x: number; y: number }): void {
    const b = sprite.body;
    const left = this.ox + cell.x * ROOM_W + 1;
    const right = this.ox + (cell.x + 1) * ROOM_W - 1;
    const top = this.oy + cell.y * ROOM_H + 1;
    const bottom = this.oy + (cell.y + 1) * ROOM_H - 1;
    let dx = 0;
    let dy = 0;
    if (b.left < left) dx = left - b.left;
    if (b.right > right) dx = right - b.right;
    if (b.top < top) dy = top - b.top;
    if (b.bottom > bottom) dy = bottom - b.bottom;
    if (dx || dy) b.reset(sprite.x + dx, sprite.y + dy);
  }

  private snapshot(): Snapshot {
    return {
      state: this.state,
      x: this.player.x,
      y: this.player.y,
      frag: this.fragCollected,
      key: this.keyHeld,
      perspective: this.perspective,
    };
  }

  private restore(snap: Snapshot): void {
    this.state = snap.state;
    this.fragCollected = snap.frag;
    this.keyHeld = snap.key;
    if (snap.perspective !== this.perspective) {
      this.perspective = snap.perspective;
      this.buildRooms();
      this.fitPlayer();
      this.controls?.setText(CONTROLS[controlLayout()][this.perspective]);
      this.nextView?.setText(`next shift: ${VIEW_NAME[this.nextPerspective()]}`);
    } else {
      this.placeViews();
    }
    this.rebuildCollision();
    this.player.body.reset(snap.x, snap.y);
    // You may land back on a numbered door you'd stepped off: step off it again before it works.
    this.portalArmed = false;
    // Undo moves the house, never the Shade: it stays where it is.
    this.shade?.invalidate();
    this.driveShadeFromLight();
    this.unstickAll();
    this.climbing = false;
    for (const v of this.views.values()) {
      v.fragment?.setVisible(!this.fragCollected);
      v.key?.setVisible(!this.keyHeld);
      v.lock?.setVisible(this.hasKey && !this.keyHeld);
    }
    this.fragIcon?.setTexture(this.fragCollected ? 'icon_fragment_full' : 'icon_fragment_empty');
    this.keyIcon?.setAlpha(this.keyHeld ? 1 : 0.3);
    this.drawCandles();
  }

  /**
   * Undo can bring a lit room back around the Shade. It can't stay in the light (and could never
   * path out of it): it flees to the middle of the nearest dark room that isn't yours.
   */
  private driveShadeFromLight(): void {
    const shade = this.shade;
    if (!shade) return;
    const sc = shade.center;
    if (!this.litAt(sc.x, sc.y)) return;
    const s = this.state;
    const mine = this.playerCell();
    let best: { x: number; y: number; d: number } | null = null;
    for (let y = 0; y < s.height; y++) {
      for (let x = 0; x < s.width; x++) {
        const room = s.rooms[s.cells[y]![x]!]!;
        if (room.lamp || !room.doors || (x === mine.x && y === mine.y)) continue;
        const cx = this.ox + x * ROOM_W + ROOM_W / 2;
        const cy = this.oy + y * ROOM_H + ROOM_H / 2;
        const d = (cx - sc.x) ** 2 + (cy - sc.y) ** 2;
        if (!best || d < best.d) best = { x: cx, y: cy, d };
      }
    }
    if (!best) return;
    shade.sprite.body.reset(shade.sprite.x + best.x - sc.x, shade.sprite.y + best.y - sc.y);
    shade.invalidate();
  }

  private undo(): void {
    if (this.shifting || this.won || this.catching) return;
    const snap = this.history.pop();
    if (!snap) return;
    this.restore(snap);
    this.movedAt = this.time.now;
    this.hear(); // undoing a shift makes a sound too
    this.play('undo');
    this.cameras.main.flash(140, 60, 50, 110);
  }


  // ================================================================ the nightmare

  /** Runs every frame, even mid-shift: darkness, the Shade's hunt, and being caught. */
  private nightmare(): void {
    const now = this.time.now;
    const pc = this.player.body.center;
    if (!this.shifting) this.visited.add(this.roomAtWorld(pc.x, pc.y));
    if (this.shade) {
      if (!this.shifting && !this.won && !this.catching) {
        // You only see it when it's in your field of vision.
        this.shade.show(this.inSight());
        const { goal, speed } = this.shadeBrain(now);
        this.shade.update(now, this.game.loop.delta / 1000, goal, speed, pc, this.shadeWorld());
        // A lit room is safe: it can't reach in. So is a wardrobe, if it didn't see you get in.
        const safe = this.litAt(pc.x, pc.y) || (this.hidden && !this.seenHiding);
        if (this.shade.touches({ x: pc.x, y: pc.y }) && !safe) void this.caught();
      }
      // Dread: the screen reddens as it closes in, faintly even when you can't see it.
      const d = Phaser.Math.Distance.Between(pc.x, pc.y, this.shade.center.x, this.shade.center.y);
      const dread = Phaser.Math.Clamp(1 - (d - 12) / 90, 0, 1);
      this.dread?.setAlpha(dread * (this.shade.shown ? 0.38 : 0.16));
      if (this.heartbeat && !this.catching && !this.won) {
        this.heartbeat.set(dread, 1 + dread * 0.5);
      }
    }
    // Act 3: the phone is ringing in its room, the first time you walk in.
    if (!this.phoneRang && actOf(this.index) === 2 && this.phone !== undefined && !this.shifting && this.roomAtWorld(pc.x, pc.y) === this.phone) {
      this.phoneRang = true;
      this.play('phone');
    }
    if (this.darkness) this.drawDarkness(now);
  }

  private drawDarkness(now: number): void {
    const rt = this.darkness!;
    const cam = this.cameras.main;
    const sx = cam.scrollX;
    const sy = cam.scrollY;
    const level = this.dream.level;
    const DARK = 0x05030f;
    rt.clear();
    if (level.lightning) {
      // Lightning: the whole house shows in one sudden flash, then the dark comes back. Thunder follows.
      if (!this.nextStrike) this.nextStrike = now + 1800;
      if (now >= this.nextStrike && !this.won) {
        this.strikeAt = now;
        this.nextStrike = now + Phaser.Math.Between(STORM.min, STORM.max);
        cam.flash(70, 235, 240, 255);
        this.time.delayedCall(Phaser.Math.Between(350, 800), () => {
          cam.shake(600, 0.0035);
          this.play('thunder', { rate: Phaser.Math.FloatBetween(0.85, 1.1), maxMs: 6000 });
        });
      }
      const veil = 0.975 * (1 - strikeLight(now - this.strikeAt));
      const s = this.state;
      const W = s.width * ROOM_W;
      const H = s.height * ROOM_H;
      const x0 = this.ox - sx;
      const y0 = this.oy - sy;
      rt.fill(DARK, veil, 0, 0, GAME_W, Math.max(0, y0));
      rt.fill(DARK, veil, 0, y0 + H, GAME_W, GAME_H);
      rt.fill(DARK, veil, 0, y0, Math.max(0, x0), H);
      rt.fill(DARK, veil, x0 + W, y0, GAME_W, H);
      for (let y = 0; y < s.height; y++) {
        for (let x = 0; x < s.width; x++) {
          // Rooms you've been in stay faintly visible.
          const seen = this.visited.has(s.cells[y]![x]!);
          rt.fill(DARK, seen ? Math.min(veil, 0.62) : veil, x0 + x * ROOM_W, y0 + y * ROOM_H, ROOM_W, ROOM_H);
        }
      }
    }
    // Crawlspace: every shift burns a candle. The dark thickens and your light shrinks with them;
    // with none left, only the waking door and the memory still glow.
    let light = 1;
    let veil = 0.9;
    if (this.dream.recipe.candles) {
      const left = Math.max(0, this.candles - this.history.length);
      light = left === 0 ? 0.17 : 0.3 + (0.7 * left) / this.candles;
      veil = left === 0 ? 0.965 : 0.9 + 0.06 * (1 - left / this.candles);
    }
    if (!level.lightning) rt.fill(DARK, veil);
    this.lightBig.setScale(light * (1 + Math.sin(now / 130) * 0.02));
    rt.erase(this.lightBig, this.player.x - sx, this.player.y - sy);
    const exitRoom = this.state.rooms.find((r) => r.exit)!;
    const ex = this.layouts.get(exitRoom.id)!.exit!;
    const exitView = this.views.get(exitRoom.id)!.container;
    // follow the view (not the state) so the light slides with the room during a shift
    rt.erase(this.lightSmall, this.ox + exitView.x + (ex.x + ex.w / 2) * TILE - sx, this.oy + exitView.y + (ex.y + ex.h / 2) * TILE - sy);
    // The ways out of the room you're in glow, so in the dark you can tell a shift opened a path
    // (or sealed one) without walking into the wall. They flare up for a moment after the house moves.
    if (!this.shifting) {
      const room = this.roomAtWorld(this.player.body.center.x, this.player.body.center.y);
      const rv = this.views.get(room)!.container;
      const flare = Math.max(0, 1 - (now - this.movedAt) / 900);
      this.lightDoor.setScale(0.3 + 0.3 * flare + Math.sin(now / 220) * 0.02);
      for (const d of this.doorways.get(room) ?? []) rt.erase(this.lightDoor, this.ox + rv.x + d.x - sx, this.oy + rv.y + d.y - sy);
    }
    const fragRoom = this.state.rooms.find((r) => r.fragment);
    if (fragRoom && !this.fragCollected) {
      const f = this.layouts.get(fragRoom.id)!.fragment!;
      const fv = this.views.get(fragRoom.id)!.container;
      this.lightTiny.setScale(0.22 + Math.sin(now / 300) * 0.03);
      rt.erase(this.lightTiny, this.ox + fv.x + f.x * TILE - sx, this.oy + fv.y + f.y * TILE - sy);
    }
  }

  private roomAtWorld(x: number, y: number): RoomId {
    const c = this.cellOf(x, y);
    return this.state.cells[c.y]![c.x]!;
  }

  /** It Knows the House: is this point in a lit room? */
  private litAt(x: number, y: number): boolean {
    return !!this.state.rooms[this.roomAtWorld(x, y)]!.lamp;
  }

  /**
   * Your field of vision, and its: the same room, a room joined to yours by
   * an open doorway, or close enough to touch (even through a wall).
   */
  private inSight(): boolean {
    if (!this.shade) return false;
    const s = this.state;
    const pc = this.player.body.center;
    const sc = this.shade.center;
    if (Phaser.Math.Distance.Between(pc.x, pc.y, sc.x, sc.y) < 30) return true;
    const a = positionOf(s, this.roomAtWorld(sc.x, sc.y));
    const b = positionOf(s, this.roomAtWorld(pc.x, pc.y));
    if (a.x === b.x && a.y === b.y) return true;
    const d = ([0, 1, 2, 3] as const).find((d) => a.x + DX[d] === b.x && a.y + DY[d] === b.y);
    return d !== undefined && (canPass(s, a.x, a.y, d) || canPass(s, b.x, b.y, opposite(d)));
  }

  /** It sees you: you're in its sight, and not hidden (a wardrobe hides you unless it watched you get in). */
  private seesYou(): boolean {
    return this.inSight() && !(this.hidden && !this.seenHiding);
  }

  /** Every shift and undo makes a sound. It comes to look, unless it's already coming for you. */
  private hear(): void {
    if (!this.shade || this.shadeMode === 'hunt' || this.shadeMode === 'notice') return;
    const pc = this.player.body.center;
    this.shadeMode = 'listen';
    this.shadeTarget = { x: pc.x, y: pc.y };
  }

  /** Where the Shade goes this frame, and how fast. */
  private shadeBrain(now: number): { goal: Point; speed: number } {
    const sc = this.shade!.center;
    const pc = this.player.body.center;
    if (this.seesYou()) {
      // It has found you. If it had lost you for a while, it stops and stares first: your moment to react.
      if (this.shadeMode !== 'hunt' && this.shadeMode !== 'notice' && now - this.lastSeenAt > 4000) {
        this.shadeMode = 'notice';
        this.noticeUntil = now + SHADE.notice;
        this.cameras.main.shake(200, 0.004);
      }
      this.lastSeenAt = now;
      this.shadeTarget = { x: pc.x, y: pc.y };
      if (this.shadeMode === 'notice' && now < this.noticeUntil) return { goal: sc, speed: 0 };
      this.shadeMode = 'hunt';
      return { goal: { x: pc.x, y: pc.y }, speed: SHADE.hunt };
    }
    // Out of sight: it goes to where it last saw or heard you...
    if (this.shadeMode === 'hunt' || this.shadeMode === 'notice') this.shadeMode = 'listen';
    if (this.shadeMode === 'listen' && this.shadeTarget) {
      if (Phaser.Math.Distance.Between(sc.x, sc.y, this.shadeTarget.x, this.shadeTarget.y) > 6) return { goal: this.shadeTarget, speed: SHADE.listen };
      this.shadeMode = 'wander';
      this.shadeTarget = undefined;
    }
    // ...then drifts about, room to room, nearby.
    if (!this.shadeTarget || Phaser.Math.Distance.Between(sc.x, sc.y, this.shadeTarget.x, this.shadeTarget.y) < 6) this.shadeTarget = this.wanderSpot();
    return { goal: this.shadeTarget, speed: SHADE.wander };
  }

  /** The middle of a room next to the Shade's (never a lit one). */
  private wanderSpot(): Point {
    const s = this.state;
    const sc = this.shade!.center;
    const here = this.cellOf(sc.x, sc.y);
    const spots: Point[] = [];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = here.x + dx;
        const y = here.y + dy;
        if ((!dx && !dy) || x < 0 || y < 0 || x >= s.width || y >= s.height) continue;
        if (s.rooms[s.cells[y]![x]!]!.lamp) continue;
        spots.push({ x: this.ox + x * ROOM_W + ROOM_W / 2, y: this.oy + y * ROOM_H + ROOM_H / 2 });
      }
    }
    return spots.length ? Phaser.Utils.Array.GetRandom(spots) : sc;
  }

  /** Hide and Seek: step into a wardrobe to hide. It only works if it didn't see you get in. */
  private checkHiding(): void {
    if (!this.dream.recipe.seek) return;
    const { id, lx, ly } = this.roomUnderPlayer();
    const r = this.layouts.get(id)!.hide;
    const inside = !!r && lx >= r.x && lx <= r.x + r.w && ly >= r.y && ly <= r.y + r.h;
    if (inside && !this.hidden) {
      const seen = this.seesYou();
      this.hidden = true;
      this.seenHiding = seen;
      this.play('door_creak', { volume: 0.5, rate: 1.2, maxMs: 700 }); // the wardrobe door, eased shut
      this.player.setAlpha(seen ? 0.7 : 0.3);
      if (seen) this.note('it saw you hide', '#ff9ab0');
    } else if (!inside && this.hidden) {
      this.hidden = false;
      this.seenHiding = false;
      this.player.setAlpha(1);
    }
  }

  private note(text: string, color: string = TEXT.sun): void {
    const now = this.time.now;
    if (now - this.noteAt < 1500) return;
    this.noteAt = now;
    const msg = label(this, GAME_W / 2, GAME_H / 2, text, { origin: [0.5, 0.5], color }).setDepth(40).setScrollFactor(0);
    this.tweens.add({ targets: msg, alpha: 0, delay: 900, duration: 500, onComplete: () => msg.destroy() });
  }

  private shadeWorld(): ShadeWorld {
    const s = this.state;
    const tilesW = s.width * ROOM_COLS;
    const tilesH = s.height * ROOM_ROWS;
    const lit = s.rooms.some((r) => r.lamp);
    const litTile = (tx: number, ty: number) => {
      const id = s.cells[Math.floor(ty / ROOM_ROWS)]?.[Math.floor(tx / ROOM_COLS)];
      return id !== undefined && !!s.rooms[id]!.lamp;
    };
    return {
      tilesW,
      tilesH,
      tileOf: (x, y) => ({ x: Math.floor((x - this.ox) / TILE), y: Math.floor((y - this.oy) / TILE) }),
      centerOf: (t) => ({ x: this.ox + t.x * TILE + TILE / 2, y: this.oy + t.y * TILE + TILE / 2 }),
      // Open air is easy, walls are slow going, and a lit room is out of bounds.
      cost: (tx, ty) => (lit && litTile(tx, ty) ? Infinity : this.layer?.getTileAt(tx, ty)?.index === SOLID ? SHADE.wallCost : 1),
    };
  }

  /** It caught you: the dream starts over (same arrangement). */
  private async caught(): Promise<void> {
    this.catching = true;
    const cam = this.cameras.main;
    this.heartbeat?.stop();
    this.play('thunder', { rate: 0.7, maxMs: 1300 }); // a low boom under the red flash
    cam.shake(320, 0.012);
    cam.flash(320, 120, 0, 40);
    this.physics.pause();
    this.shade?.sprite.setAlpha(1);
    this.shade?.eyes.setAlpha(1);
    label(this, GAME_W / 2, GAME_H / 2, 'it found you', { size: 16, origin: [0.5, 0.5], color: '#ff9ab0' }).setDepth(40).setScrollFactor(0);
    await new Promise((r) => this.time.delayedCall(900, r));
    cam.fadeOut(350, 20, 17, 40);
    cam.once('camerafadeoutcomplete', () => this.scene.restart({ index: this.index, seed: this.dreamSeed }));
  }

  // ================================================================ pickups and waking

  private roomUnderPlayer(): { id: RoomId; lx: number; ly: number } {
    const c = this.playerCell();
    const b = this.player.body;
    return {
      id: this.state.cells[c.y]![c.x]!,
      lx: (b.center.x - this.ox - c.x * ROOM_W) / TILE,
      ly: (b.center.y - this.oy - c.y * ROOM_H) / TILE,
    };
  }

  private checkPickups(): void {
    const { id, lx, ly } = this.roomUnderPlayer();
    const layout = this.layouts.get(id)!;
    const v = this.views.get(id)!;
    if (layout.fragment && !this.fragCollected && Math.hypot(lx - layout.fragment.x, ly - layout.fragment.y) < 1.1) {
      this.fragCollected = true;
      v.fragment?.setVisible(false);
      sfx(this, 'shard'); // one music-box note, never detuned: the memory stays clear
      this.burst(this.player.x, this.player.y - 4);
      this.fragIcon?.setTexture('icon_fragment_full');
      if (this.fragIcon) this.tweens.add({ targets: this.fragIcon, scale: 2, duration: 140, yoyo: true });
    }
    // Guest Rooms: the key unlocks the waking door.
    if (layout.key && !this.keyHeld && Math.hypot(lx - layout.key.x, ly - layout.key.y) < 1.4) {
      this.keyHeld = true;
      v.key?.setVisible(false);
      this.play('keys');
      for (const o of this.views.values()) o.lock?.setVisible(false);
      this.burst(this.player.x, this.player.y - 4);
      this.keyIcon?.setAlpha(1);
      if (this.keyIcon) this.tweens.add({ targets: this.keyIcon, scale: 2, duration: 140, yoyo: true });
    }
    // A House of Doors: step onto a numbered door and come out of its twin.
    const pad = layout.portal;
    const onPad = !!pad && lx >= pad.x && lx <= pad.x + pad.w && ly >= pad.y && ly <= pad.y + pad.h;
    if (onPad && this.portalArmed) {
      const to = portalPartner(this.state, id);
      if (to !== undefined) this.travel(to);
    } else if (!onPad) {
      this.portalArmed = true;
    }
    const e = layout.exit;
    // Generous: brushing past the waking door counts.
    if (e && !this.climbing && lx >= e.x - 0.5 && lx <= e.x + e.w + 0.75 && ly >= e.y - 1.5 && ly <= e.y + e.h + 1) {
      if (this.hasKey && !this.keyHeld) this.lockedNote();
      else void this.wake();
    }
  }

  private travel(to: RoomId): void {
    this.portalArmed = false; // arrive standing on its twin: step off before it works again
    const pad = this.layouts.get(to)!.portal!;
    const p = positionOf(this.state, to);
    this.player.body.reset(this.ox + p.x * ROOM_W + (pad.x + pad.w / 2) * TILE, this.oy + p.y * ROOM_H + (pad.y + pad.h / 2) * TILE);
    this.cameras.main.flash(160, 120, 100, 200);
    this.play('whoosh');
  }

  private lockedNote(): void {
    this.note('locked. the key is somewhere in the house');
    this.bump();
  }

  /** Something won't budge (an anchored line, a locked door). At most every 600 ms, so leaning on it isn't a drumroll. */
  private bump(): void {
    const now = this.time.now;
    if (now - this.bumpAt < 600) return;
    this.bumpAt = now;
    this.play('bump');
  }


  private burst(x: number, y: number): void {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const p = this.add.rectangle(x, y, 1, 1, 0xff9ad5);
      this.tweens.add({ targets: p, x: x + Math.cos(a) * 16, y: y + Math.sin(a) * 16, alpha: 0, duration: 500, ease: 'Cubic.easeOut', onComplete: () => p.destroy() });
    }
  }

  private async wake(): Promise<void> {
    this.won = true;
    this.physics.pause();
    this.heartbeat?.stop();
    if (this.hasKey) this.play('unlock');
    sfx(this, 'chime'); // waking sounds the same every night
    if (this.shade) this.tweens.add({ targets: [this.shade.sprite, this.shade.eyes], alpha: 0, duration: 400 });
    this.dread?.setVisible(false);
    this.clearGuide();
    const level = this.dream.level;
    const progress = recordWin(level.name, this.fragCollected);
    clearSeed(this.dream.recipe.id); // next time, a new arrangement
    this.cameras.main.flash(700, 255, 233, 168);
    await tweenP(this, { targets: this.player, alpha: 0, duration: 500 });

    const c = this.add.container(0, 0).setDepth(30).setScrollFactor(0, 0, true);
    c.add(this.add.rectangle(0, 0, GAME_W, GAME_H, 0x141128, 0.86).setOrigin(0));
    // The last dream of an act also shows the act's line; the last dream shows the ending.
    const last = this.index === DREAM_COUNT - 1;
    const actEnd = this.index % 5 === 4;
    let y = actEnd ? 40 : 66;
    const line = (text: string, color: string, gap = 6, size: 8 | 16 = 8) => {
      const t = label(this, GAME_W / 2, y, text, { origin: [0.5, 0], color, align: 'center', wrap: 320, size });
      c.add(t);
      y += t.height + gap;
    };
    line('you woke up', TEXT.sun, 8, 16);
    const used = this.history.length;
    const par = this.fragCollected ? this.dream.fragPar : this.dream.par;
    const verdict = used <= par ? 'as few as possible' : `fewest possible: ${par}`;
    line(`${used} shift${used === 1 ? '' : 's'}  ·  ${verdict}`, used <= par ? TEXT.sun : TEXT.ui, 10);
    if (level.memory) {
      const got = this.fragCollected;
      c.add(this.add.image(GAME_W / 2, y + 4, got ? 'icon_fragment_full' : 'icon_fragment_empty').setAlpha(got ? 1 : 0.6));
      y += 14;
      // A missed memory still shows its shape, so you know there was something to read.
      line(got ? level.memory.toLowerCase() : tear(level.memory).toLowerCase(), got ? TEXT.frag : TEXT.dim, 12);
    }
    if (actEnd) {
      const act = Math.floor(this.index / 5);
      const have = RECIPES.slice(act * 5, act * 5 + 5).map((r) => progress.fragments.includes(r.name));
      line(interludeLine(act, have).toLowerCase(), TEXT.hi, 12);
    }
    if (last) {
      const all = RECIPES.every((r) => progress.fragments.includes(r.name));
      for (const l of all ? ENDING.awake : ENDING.dreaming) line(l.toLowerCase(), all ? TEXT.sun : TEXT.ui, 4);
      playMusic(this, ENDING_TRACK);
      // "It rings once. Someone picks up." Only on the true ending.
      if (all) this.time.delayedCall(1800, () => sfx(this, 'phone'));
      y += 8;
      c.add(textButton(this, GAME_W / 2, y + 6, 'dreams', () => this.scene.start('dreams')));
    } else {
      c.add(textButton(this, GAME_W / 2, y + 12, 'next dream  >', () => this.nextDream(), 16));
      c.add(label(this, GAME_W / 2, y + 36, 'enter: next   r: same again   n: dream it differently   esc: dreams', { origin: [0.5, 0.5], color: TEXT.dim }));
      this.input.keyboard!.once('keydown-ENTER', () => this.nextDream());
    }
    c.setAlpha(0);
    this.tweens.add({ targets: c, alpha: 1, duration: 400 });
  }

  /** Same dream, different arrangement. */
  private reroll(): void {
    if (this.shifting || this.catching) return;
    let seed = randomSeed();
    if (seed === this.dreamSeed) seed = (seed % 1000) + 1;
    setSeed(this.dream.recipe.id, seed);
    this.scene.restart({ index: this.index, seed });
  }

  private nextDream(): void {
    const cam = this.cameras.main;
    // fall into the next dream: spin, zoom, fade
    this.tweens.add({ targets: cam, zoom: 2.2, rotation: 0.35, duration: 700, ease: 'Cubic.easeIn' });
    cam.fadeOut(700, 20, 17, 40);
    cam.once('camerafadeoutcomplete', () => this.scene.restart({ index: this.index + 1 }));
  }

  // ================================================================ presentation

  private buildHud(name: string): void {
    // A house taller than the screen scrolls under the HUD: give the text something to sit on.
    if (this.state.height * ROOM_H > GAME_H - 52) {
      this.add.rectangle(0, 0, GAME_W, 32, 0x141128, 0.88).setOrigin(0);
      this.add.rectangle(0, GAME_H - 38, GAME_W, 38, 0x141128, 0.88).setOrigin(0);
    }
    label(this, 10, 8, `dream ${this.index + 1}  ${name}`.toUpperCase(), { color: TEXT.hi });
    label(this, GAME_W - 76, 11, `seed ${this.dreamSeed}`, { origin: [1, 0.5], color: TEXT.dim });
    // How many shifts it takes: work out which lines are out of place, don't guess.
    const par = this.dream.par;
    label(this, GAME_W / 2 + 40, 11, `wake in ${par} shift${par === 1 ? '' : 's'}`, { origin: [0.5, 0.5], color: TEXT.dim });
    if (this.state.rooms.some((r) => r.fragment)) this.fragIcon = this.add.image(14, 24, 'icon_fragment_empty').setOrigin(0, 0.5);
    iconButton(this, GAME_W - 60, 11, 'icon_undo', 'z', () => this.undo());
    iconButton(this, GAME_W - 37, 11, 'icon_restart', 'r', () => this.scene.restart({ index: this.index, seed: this.dreamSeed }));
    iconButton(this, GAME_W - 14, 11, 'icon_menu', 'esc', () => this.scene.start('dreams'));
    this.controls = label(this, GAME_W / 2, GAME_H - 19, CONTROLS[controlLayout()][this.perspective], { origin: [0.5, 0.5], color: TEXT.ui });
    // This dream's rule, stated plainly.
    const rule = this.dream.recipe.rule;
    if (rule) label(this, GAME_W / 2, GAME_H - 30, rule, { origin: [0.5, 0.5], color: TEXT.sun });
    if (this.hasKey) {
      this.keyIcon = this.add.graphics({ x: 34, y: 24 }).setAlpha(0.3);
      this.keyIcon.fillStyle(0xffd166).fillCircle(-3, 0, 2.5).fillRect(-1, -0.5, 6, 1.5).fillRect(3, 1, 1, 2).fillRect(5, 1, 1, 1.5);
    }
    if (this.candles) {
      this.candleHud = this.add.graphics();
      this.drawCandles();
    }
    if (this.dream.level.cycle) {
      this.nextView = label(this, GAME_W / 2, 24, `next shift: ${VIEW_NAME[this.nextPerspective()]}`, { origin: [0.5, 0.5], color: TEXT.frag });
    }
    const power =
      this.state.slides === 'row' ? 'hold shift + a / d: slide the floor you stand in'
      : this.state.slides === 'col' ? 'hold shift + w / s: slide the column you stand in'
      : 'hold shift + direction: shift the row or column you stand in';
    label(this, GAME_W / 2, GAME_H - 8, power, { origin: [0.5, 0.5], color: TEXT.frag });
  }

  /** Crawlspace: one candle per shift you can make before your light is gone. */
  private drawCandles(): void {
    const g = this.candleHud;
    if (!g) return;
    g.clear();
    const left = Math.max(0, this.candles - this.history.length);
    for (let i = 0; i < this.candles; i++) {
      const x = 30 + i * 7;
      const lit = i < left;
      g.fillStyle(lit ? 0xf3e6c8 : 0x4a4268).fillRect(x, 22, 3, 6);
      if (lit) g.fillStyle(0xffb347).fillRect(x + 0.5, 19, 2, 2.5);
    }
  }

  private intro(name: string): void {
    const cam = this.cameras.main;
    cam.setZoom(1.8).setRotation(-0.3);
    this.tweens.add({ targets: cam, zoom: 1, rotation: 0, duration: 900, ease: 'Cubic.easeOut' });
    cam.fadeIn(700, 20, 17, 40);
    const card = this.add.container(0, 0);
    card.add(this.add.rectangle(0, GAME_H / 2 - 24, GAME_W, 48, 0x141128, 0.8).setOrigin(0));
    card.add(label(this, GAME_W / 2, GAME_H / 2 - 8, name.toUpperCase(), { size: 16, origin: [0.5, 0.5], color: TEXT.hi }));
    card.add(label(this, GAME_W / 2, GAME_H / 2 + 10, this.dream.level.tagline ?? TAGLINE[this.perspective], { origin: [0.5, 0.5], color: TEXT.frag }));
    card.setScrollFactor(0, 0, true).setDepth(30);
    this.tweens.add({ targets: card, alpha: 0, delay: 1700, duration: 600, onComplete: () => card.destroy() });
  }

  private ambience(): void {
    this.time.addEvent({
      delay: 1900,
      loop: true,
      callback: () => {
        const lights = [...this.views.values()].flatMap((v) => v.lights);
        const l = Phaser.Utils.Array.GetRandom(lights) as Phaser.GameObjects.Image | null;
        if (l) this.tweens.add({ targets: l, alpha: 0.25, duration: 60, yoyo: true, repeat: Phaser.Math.Between(0, 2) });
      },
    });
  }
}
