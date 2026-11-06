import Phaser from 'phaser';
import {
  type Axis,
  type GameState,
  type Perspective,
  type RoomId,
  type ShiftAction,
  isLineLocked,
  parseLevel,
  positionOf,
  shift,
} from '../logic';
import { DREAM_COUNT, dreamAt, randomSeed, type Dream } from '../procgen';
import { buildDreamRoom, type DreamRoomView } from '../dream/DreamRoomView';
import { Shade, type ShadeWorld } from '../dream/Shade';
import { ROOM_COLS, ROOM_H, ROOM_ROWS, ROOM_W, TILE, layoutRoom, type RoomLayout, type Tile } from '../dream/layout';
import { GAME_H, GAME_W, TEXT } from '../view/constants';
import { clearSeed, recordWin, seedFor, setSeed } from '../view/progress';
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

const TAGLINE: Record<Perspective, string> = {
  side: 'seen from the side',
  top: 'seen from above',
  flipped: 'seen upside down',
};
const CONTROLS: Record<Perspective, string> = {
  side: 'a d move   w / space jump   w s climb',
  top: 'w a s d / arrows move',
  flipped: 'a d move   s / space jump   w s climb',
};

interface Snapshot {
  state: GameState;
  x: number;
  y: number;
  frag: boolean;
  shade?: { x: number; y: number };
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

  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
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
  private shadeCollider?: Phaser.Physics.Arcade.Collider;
  /** Where being caught rewinds to: the moment just after your last shift. */
  private checkpoint!: Snapshot;
  private graceUntil = 0;
  private catching = false;
  private darkness?: Phaser.GameObjects.RenderTexture;
  private lightBig!: Phaser.GameObjects.Image;
  private lightSmall!: Phaser.GameObjects.Image;
  private lightTiny!: Phaser.GameObjects.Image;
  private dread?: Phaser.GameObjects.Rectangle;

  private seals!: Phaser.GameObjects.Graphics;
  private guide!: Phaser.GameObjects.Graphics;
  private guideIcons: Phaser.GameObjects.Image[] = [];
  private guideCell = '';
  private fragIcon?: Phaser.GameObjects.Image;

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
    this.shade = undefined;
    this.shadeCollider = undefined;
    this.darkness = undefined;
    this.dread = undefined;
    this.graceUntil = 0;
    this.catching = false;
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

    this.add.image(0, 0, 'bg_night').setOrigin(0);
    this.ox = Math.round((GAME_W - s.width * ROOM_W) / 2);
    this.oy = Math.round(26 + (GAME_H - 26 - 26 - s.height * ROOM_H) / 2);
    this.add.rectangle(this.ox - 3, this.oy - 2, s.width * ROOM_W + 6, s.height * ROOM_H + 6, 0x0c0a1c, 0.55).setOrigin(0);

    for (const room of s.rooms) this.layouts.set(room.id, layoutRoom(room, this.perspective, this.seed));

    this.board = this.add.container(this.ox, this.oy);
    const mask = this.make.graphics({}, false).fillRect(this.ox, this.oy, s.width * ROOM_W, s.height * ROOM_H);
    this.board.setMask(mask.createGeometryMask());
    for (const room of s.rooms) {
      const v = buildDreamRoom(this, room, this.perspective, this.seed, true);
      this.views.set(room.id, v);
      this.board.add(v.container);
    }
    this.placeViews();
    this.seals = this.add.graphics();
    this.board.add(this.seals);

    // --- player
    const start = positionOf(s, s.walker.room);
    const top = this.perspective === 'top';
    const px = this.ox + start.x * ROOM_W + (top ? ROOM_W / 2 : 3 * TILE);
    const py = this.oy + start.y * ROOM_H + (top ? ROOM_H / 2 : this.perspective === 'flipped' ? 2 * TILE : ROOM_H - 2 * TILE);
    this.player = this.physics.add.sprite(px, py, top ? 'sleeper_top' : 'sleeper');
    if (top) {
      this.player.body.setSize(6, 6).setOffset(2, 3);
    } else if (this.perspective === 'flipped') {
      this.player.setFlipY(true);
      this.player.body.setSize(6, 13).setOffset(3, 0);
    } else {
      this.player.body.setSize(6, 13).setOffset(3, 3);
    }
    this.player.setCollideWorldBounds(true);
    this.player.body.setMaxVelocity(140, 300);
    this.physics.world.setBounds(this.ox, this.oy, s.width * ROOM_W, s.height * ROOM_H);
    this.physics.world.gravity.y = top ? 0 : this.perspective === 'flipped' ? -FEEL.gravity : FEEL.gravity;
    // Default tile bias (16px) is two of our tiles: bodies brushing a shelf got snapped onto its far side.
    // Our fastest speed is ~5 px/frame, so 6 px is enough to stop tunnelling.
    this.physics.world.TILE_BIAS = 6;

    // --- the Shade, if this dream has one
    const shadeRoom = s.rooms.find((r) => r.shade);
    if (shadeRoom) {
      const sp = positionOf(s, shadeRoom.id);
      this.shade = new Shade(this, this.ox + sp.x * ROOM_W + ROOM_W / 2, this.oy + sp.y * ROOM_H + ROOM_H / 2);
    }
    this.rebuildCollision();
    this.checkpoint = this.snapshot();

    // --- draw order above the board: darkness, then glowing eyes and dread, then UI
    if (level.dark) {
      this.darkness = this.add.renderTexture(0, 0, GAME_W, GAME_H).setOrigin(0).setDepth(5);
      this.lightBig = this.make.image({ key: 'light_mask', add: false });
      this.lightSmall = this.make.image({ key: 'light_mask', add: false }).setScale(0.6);
      this.lightTiny = this.make.image({ key: 'light_mask', add: false }).setScale(0.22);
    }
    this.shade?.eyes.setDepth(6);
    if (this.shade) this.dread = this.add.rectangle(0, 0, GAME_W, GAME_H, 0x6a0020, 0).setOrigin(0).setDepth(6);

    const uiFrom = this.children.list.length;
    this.guide = this.add.graphics();
    this.buildHud(level.name);
    this.add.image(0, 0, 'vignette').setOrigin(0);
    for (const o of this.children.list.slice(uiFrom)) (o as unknown as Phaser.GameObjects.Components.Depth).setDepth?.(8);

    const kb = this.input.keyboard!;
    this.keys = kb.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT,SPACE,SHIFT,Z,R,ESC') as Record<string, Phaser.Input.Keyboard.Key>;
    kb.addCapture('SPACE,UP,DOWN,LEFT,RIGHT,SHIFT');
    kb.on('keydown', (e: KeyboardEvent) => this.onKey(e));
    kb.on('keyup', (e: KeyboardEvent) => this.onKeyUp(e));
    kb.on('keydown-Z', () => this.undo());
    kb.on('keydown-R', () => this.scene.restart({ index: this.index, seed: this.dreamSeed }));
    kb.on('keydown-N', () => this.reroll());
    kb.on('keydown-ESC', () => this.scene.start('dreams'));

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
    return this.tileAt(Math.floor((wx - this.ox) / TILE), Math.floor((wy - this.oy) / TILE));
  }

  /** Rebuild the invisible physics tilemap from the current arrangement. */
  private rebuildCollision(): void {
    this.collider?.destroy();
    this.layer?.destroy();
    this.map?.destroy();
    const s = this.state;
    const w = s.width * ROOM_COLS;
    const h = s.height * ROOM_ROWS;
    const map = this.make.tilemap({ tileWidth: TILE, tileHeight: TILE, width: w, height: h });
    const ts = map.addTilesetImage('tiles_side', 'tiles_side', TILE, TILE, 0, 0, 0)!;
    const layer = map.createBlankLayer('collision', ts, this.ox, this.oy)!;
    layer.setVisible(false);
    const gravityUp = this.perspective === 'flipped';
    const solidTile = (t: Tile) => t === '#' || t === 'o';
    this.seals.clear();
    for (let ty = 0; ty < h; ty++) {
      for (let tx = 0; tx < w; tx++) {
        const t = this.tileAt(tx, ty);
        if (solidTile(t) || this.isSealed(tx, ty)) {
          layer.putTileAt(SOLID, tx, ty);
          if (!solidTile(t)) this.drawSeal(tx, ty);
        } else if (t === '=') {
          layer.putTileAt(ONE_WAY, tx, ty);
        } else if (t === 'H' && this.perspective !== 'top') {
          // The end of a ladder (where it meets open air) is something to stand on.
          const beyond = this.tileAt(tx, ty + (gravityUp ? 1 : -1));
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
    this.map = map;
    this.layer = layer;
    this.collider = this.physics.add.collider(this.player, layer, undefined, (_p, tile) => {
      const t = tile as Phaser.Tilemaps.Tile;
      return !(t.index === ONE_WAY && this.climbing);
    });
    this.shadeCollider?.destroy();
    // The Shade floats: it only respects real walls, never shelves or ladder tops.
    if (this.shade) this.shadeCollider = this.physics.add.collider(this.shade.sprite, layer, undefined, (_s, tile) => (tile as Phaser.Tilemaps.Tile).index === SOLID);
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
    if (e.repeat || this.won) return;
    const dir: Record<string, [Axis, 1 | -1]> = {
      KeyA: ['row', -1], ArrowLeft: ['row', -1],
      KeyD: ['row', 1], ArrowRight: ['row', 1],
      KeyW: ['col', -1], ArrowUp: ['col', -1],
      KeyS: ['col', 1], ArrowDown: ['col', 1],
    };
    const d = dir[e.code];
    if (e.shiftKey && d) {
      if (!this.shifting) void this.doShift(d[0], d[1]);
      return;
    }
    if (e.code === 'Space') this.jumpAt = this.time.now;
    const flipped = this.perspective === 'flipped';
    if ((!flipped && (e.code === 'KeyW' || e.code === 'ArrowUp')) || (flipped && (e.code === 'KeyS' || e.code === 'ArrowDown'))) {
      this.awayAt = this.time.now;
    }
  }

  /** Variable jump height: letting go of jump early cuts the rise short (a hop). */
  private onKeyUp(e: KeyboardEvent): void {
    if (this.perspective === 'top' || this.shifting || this.won) return;
    const flipped = this.perspective === 'flipped';
    const jumpCodes = flipped ? ['Space', 'KeyS', 'ArrowDown'] : ['Space', 'KeyW', 'ArrowUp'];
    if (!jumpCodes.includes(e.code) || this.climbing) return;
    const b = this.player.body;
    const rising = flipped ? b.velocity.y > 0 : b.velocity.y < 0;
    if (rising) b.setVelocityY(b.velocity.y * 0.45);
  }

  // ================================================================ update

  update(): void {
    this.nightmare();
    if (this.shifting || this.won || this.catching) return;
    const k = this.keys;
    const left = k.A!.isDown || k.LEFT!.isDown;
    const right = k.D!.isDown || k.RIGHT!.isDown;
    const up = k.W!.isDown || k.UP!.isDown;
    const down = k.S!.isDown || k.DOWN!.isDown;

    // --- the dream power: hold Shift (directions are handled in onKey)
    if (k.SHIFT!.isDown) {
      this.drawGuide();
      this.player.setVelocityX(0);
      if (this.perspective === 'top') this.player.setVelocityY(0);
      this.animate(0, 0);
      return;
    }
    this.clearGuide();

    if (this.perspective === 'top') {
      const v = new Phaser.Math.Vector2((right ? 1 : 0) - (left ? 1 : 0), (down ? 1 : 0) - (up ? 1 : 0)).normalize().scale(FEEL.walkTop);
      this.player.setVelocity(v.x, v.y);
      this.animate(v.x, v.y);
    } else {
      this.platform(left, right, up, down);
    }
    this.checkPickups();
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
      return;
    }
    b.setAllowGravity(true);
    b.setVelocityX(dir * FEEL.run);
    // Coyote time: you can still jump for 90 ms after walking off a ledge.
    if (jumpKey && now - this.groundAt < 90) {
      b.setVelocityY(-FEEL.jump * g);
      this.jumpAt = this.awayAt = this.groundAt = -1e9;
    }
    this.animate(dir, onGround ? 0 : 1);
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
    if (!rowLocked) this.guide.fillRect(this.ox, this.oy + cell.y * ROOM_H, W, ROOM_H);
    if (!colLocked) this.guide.fillRect(this.ox + cell.x * ROOM_W, this.oy, ROOM_W, H);
    this.guide.lineStyle(1, 0xffe9a8, 0.6).strokeRect(this.ox + cell.x * ROOM_W + 0.5, this.oy + cell.y * ROOM_H + 0.5, ROOM_W - 1, ROOM_H - 1);
    const icon = (x: number, y: number, angle: number, locked: boolean) => {
      const img = this.add.image(x, y, locked ? 'icon_lock' : 'arrow').setAngle(locked ? 0 : angle).setAlpha(locked ? 0.5 : 1).setDepth(8);
      this.guideIcons.push(img);
    };
    const cy = this.oy + cell.y * ROOM_H + ROOM_H / 2;
    const cx = this.ox + cell.x * ROOM_W + ROOM_W / 2;
    icon(this.ox - 8, cy, 180, rowLocked);
    icon(this.ox + W + 8, cy, 0, rowLocked);
    icon(cx, this.oy - 8, -90, colLocked);
    icon(cx, this.oy + H + 8, 90, colLocked);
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
      return;
    }
    this.history.push(this.snapshot());
    this.shifting = true;
    this.clearGuide();
    this.physics.pause();
    this.seals.clear();

    const n = axis === 'row' ? before.width : before.height;
    const ids = Array.from({ length: n }, (_, i) => (axis === 'row' ? before.cells[index]![i]! : before.cells[i]![index]!));
    const at = (i: number) => (axis === 'row' ? { x: i * ROOM_W, y: index * ROOM_H } : { x: index * ROOM_W, y: i * ROOM_H });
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
    for (const sprite of [this.player, this.shade?.sprite]) {
      if (!sprite) continue;
      const c = this.cellOf(sprite.body.center.x, sprite.body.center.y);
      const room = this.state.cells[c.y]![c.x]!;
      if (!ids.includes(room)) continue;
      riders.push({
        sprite,
        room,
        local: { x: sprite.x - (this.ox + c.x * ROOM_W), y: sprite.y - (this.oy + c.y * ROOM_H) },
        vel: sprite.body.velocity.clone(),
      });
    }

    ids.forEach((id, i) => {
      const j = i + delta;
      move(this.views.get(id)!.container, at(j));
      if (j >= 0 && j < n) return;
      // The room leaving one edge enters from the other: animate a twin, with twins of its riders.
      const twin = buildDreamRoom(this, before.rooms[id]!, this.perspective, this.seed, !this.fragCollected);
      const from = at(j < 0 ? n : -1);
      const dest = at(j < 0 ? n - 1 : 0);
      twin.container.setPosition(from.x, from.y);
      this.board.add(twin.container);
      temp.push(twin.container);
      move(twin.container, dest);
      for (const r of riders.filter((r) => r.room === id)) {
        const ghost = this.add.sprite(this.ox + from.x + r.local.x, this.oy + from.y + r.local.y, r.sprite.texture.key, r.sprite.frame.name);
        ghost.setFlip(r.sprite.flipX, r.sprite.flipY).setMask(this.board.mask!);
        temp.push(ghost);
        move(ghost, { x: this.ox + dest.x + r.local.x, y: this.oy + dest.y + r.local.y });
      }
    });
    for (const r of riders) {
      const d = at(ids.indexOf(r.room) + delta);
      r.sprite.setMask(this.board.mask!);
      move(r.sprite, { x: this.ox + d.x + r.local.x, y: this.oy + d.y + r.local.y });
    }
    this.shade?.eyes.setVisible(false);
    await Promise.all(jobs);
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
    this.shade?.eyes.setVisible(true);
    this.shade?.invalidate();
    this.checkpoint = this.snapshot();
    this.physics.resume();
    this.shifting = false;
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
      shade: this.shade && { x: this.shade.sprite.x, y: this.shade.sprite.y },
    };
  }

  private restore(snap: Snapshot): void {
    this.state = snap.state;
    this.fragCollected = snap.frag;
    this.placeViews();
    this.rebuildCollision();
    this.player.body.reset(snap.x, snap.y);
    if (this.shade && snap.shade) {
      this.shade.sprite.body.reset(snap.shade.x, snap.shade.y);
      this.shade.invalidate();
    }
    this.climbing = false;
    for (const v of this.views.values()) v.fragment?.setVisible(!this.fragCollected);
    this.fragIcon?.setTexture(this.fragCollected ? 'icon_fragment_full' : 'icon_fragment_empty');
  }

  private undo(): void {
    if (this.shifting || this.won) return;
    const snap = this.history.pop();
    if (!snap) return;
    this.restore(snap);
    this.checkpoint = snap;
    this.shade?.freeze(600);
    this.cameras.main.flash(140, 60, 50, 110);
  }

  // ================================================================ the nightmare

  /** Runs every frame, even mid-shift: darkness, the Shade's hunt, and being caught. */
  private nightmare(): void {
    const now = this.time.now;
    const pc = this.player.body.center;
    if (this.shade) {
      if (!this.shifting && !this.won && !this.catching) {
        this.shade.update(now, { x: pc.x, y: pc.y }, this.shadeWorld());
        if (now > this.graceUntil && this.shade.touches({ x: pc.x, y: pc.y })) void this.caught();
      }
      // Dread: the screen reddens as it closes in.
      const d = Phaser.Math.Distance.Between(pc.x, pc.y, this.shade.center.x, this.shade.center.y);
      const dread = Phaser.Math.Clamp(1 - (d - 12) / 90, 0, 1);
      this.dread?.setAlpha(this.shade.frozen ? 0 : dread * 0.38);
    }
    if (this.darkness) {
      const rt = this.darkness;
      rt.clear().fill(0x05030f, 0.9);
      const flicker = 1 + Math.sin(now / 130) * 0.02;
      this.lightBig.setScale(flicker);
      rt.erase(this.lightBig, this.player.x, this.player.y);
      const exitRoom = this.state.rooms.find((r) => r.exit)!;
      const ex = this.layouts.get(exitRoom.id)!.exit!;
      const exitView = this.views.get(exitRoom.id)!.container;
      // follow the view (not the state) so the light slides with the room during a shift
      rt.erase(this.lightSmall, this.ox + exitView.x + (ex.x + ex.w / 2) * TILE, this.oy + exitView.y + (ex.y + ex.h / 2) * TILE);
      const fragRoom = this.state.rooms.find((r) => r.fragment);
      if (fragRoom && !this.fragCollected) {
        const f = this.layouts.get(fragRoom.id)!.fragment!;
        const fv = this.views.get(fragRoom.id)!.container;
        this.lightTiny.setScale(0.22 + Math.sin(now / 300) * 0.03);
        rt.erase(this.lightTiny, this.ox + fv.x + f.x * TILE, this.oy + fv.y + f.y * TILE);
      }
    }
  }

  private shadeWorld(): ShadeWorld {
    const s = this.state;
    const tilesW = s.width * ROOM_COLS;
    const tilesH = s.height * ROOM_ROWS;
    return {
      tilesW,
      tilesH,
      tileOf: (x, y) => ({ x: Math.floor((x - this.ox) / TILE), y: Math.floor((y - this.oy) / TILE) }),
      centerOf: (t) => ({ x: this.ox + t.x * TILE + TILE / 2, y: this.oy + t.y * TILE + TILE / 2 }),
      blocked: (tx, ty) => this.layer?.getTileAt(tx, ty)?.index === SOLID,
    };
  }

  private async caught(): Promise<void> {
    this.catching = true;
    this.graceUntil = this.time.now + 2000;
    const cam = this.cameras.main;
    cam.shake(260, 0.012);
    cam.flash(320, 120, 0, 40);
    this.physics.pause();
    const msg = label(this, GAME_W / 2, GAME_H / 2, 'it found you', { size: 16, origin: [0.5, 0.5], color: '#ff9ab0' }).setDepth(40);
    await new Promise((r) => this.time.delayedCall(420, r));
    // The dream rewinds to just after your last shift.
    this.restore(this.checkpoint);
    this.shade?.freeze(1400);
    this.physics.resume();
    this.tweens.add({ targets: msg, alpha: 0, duration: 700, onComplete: () => msg.destroy() });
    this.catching = false;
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
    if (layout.fragment && !this.fragCollected && Math.hypot(lx - layout.fragment.x, ly - layout.fragment.y) < 1.1) {
      this.fragCollected = true;
      const v = this.views.get(id)!;
      v.fragment?.setVisible(false);
      this.burst(this.player.x, this.player.y - 4);
      this.fragIcon?.setTexture('icon_fragment_full');
      if (this.fragIcon) this.tweens.add({ targets: this.fragIcon, scale: 2, duration: 140, yoyo: true });
    }
    const e = layout.exit;
    // Generous: brushing past the waking door counts.
    if (e && !this.climbing && lx >= e.x - 0.5 && lx <= e.x + e.w + 0.75 && ly >= e.y - 1.5 && ly <= e.y + e.h + 1) void this.wake();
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
    if (this.shade) this.tweens.add({ targets: [this.shade.sprite, this.shade.eyes], alpha: 0, duration: 400 });
    this.dread?.setVisible(false);
    this.clearGuide();
    const level = this.dream.level;
    recordWin(level.name, this.fragCollected);
    clearSeed(this.dream.recipe.id); // next time, a new arrangement
    this.cameras.main.flash(700, 255, 233, 168);
    await tweenP(this, { targets: this.player, alpha: 0, duration: 500 });

    const c = this.add.container(0, 0).setDepth(30);
    c.add(this.add.rectangle(0, 0, GAME_W, GAME_H, 0x141128, 0.86).setOrigin(0));
    c.add(label(this, GAME_W / 2, 66, 'you woke up', { size: 16, origin: [0.5, 0.5], color: TEXT.sun }));
    const used = this.history.length;
    const par = this.fragCollected ? this.dream.fragPar : this.dream.par;
    const verdict = used <= par ? 'as few as possible' : `fewest possible: ${par}`;
    c.add(label(this, GAME_W / 2, 84, `${used} shift${used === 1 ? '' : 's'}  ·  ${verdict}`, { origin: [0.5, 0.5], color: used <= par ? TEXT.sun : TEXT.ui }));
    if (level.memory) {
      const got = this.fragCollected;
      c.add(this.add.image(GAME_W / 2, 104, got ? 'icon_fragment_full' : 'icon_fragment_empty').setAlpha(got ? 1 : 0.6));
      c.add(label(this, GAME_W / 2, 118, got ? level.memory.toLowerCase() : 'a memory slipped past you', { origin: [0.5, 0], color: got ? TEXT.frag : TEXT.dim, align: 'center', wrap: 320 }));
    }
    const last = this.index === DREAM_COUNT - 1;
    if (last) {
      c.add(label(this, GAME_W / 2, 160, 'you are awake. thank you for dreaming with us.', { origin: [0.5, 0.5] }));
      c.add(textButton(this, GAME_W / 2, 190, 'dreams', () => this.scene.start('dreams')));
    } else {
      c.add(textButton(this, GAME_W / 2, 172, 'next dream  >', () => this.nextDream(), 16));
      c.add(label(this, GAME_W / 2, 200, 'enter: next   r: same again   n: dream it differently   esc: dreams', { origin: [0.5, 0.5], color: TEXT.dim }));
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
    label(this, 10, 8, `dream ${this.index + 1}  ${name}`.toUpperCase(), { color: TEXT.hi });
    label(this, GAME_W - 76, 11, `seed ${this.dreamSeed}`, { origin: [1, 0.5], color: TEXT.dim });
    if (this.state.rooms.some((r) => r.fragment)) this.fragIcon = this.add.image(14, 24, 'icon_fragment_empty').setOrigin(0, 0.5);
    iconButton(this, GAME_W - 60, 11, 'icon_undo', 'z', () => this.undo());
    iconButton(this, GAME_W - 37, 11, 'icon_restart', 'r', () => this.scene.restart({ index: this.index, seed: this.dreamSeed }));
    iconButton(this, GAME_W - 14, 11, 'icon_menu', 'esc', () => this.scene.start('dreams'));
    label(this, GAME_W / 2, GAME_H - 19, CONTROLS[this.perspective], { origin: [0.5, 0.5], color: TEXT.ui });
    label(this, GAME_W / 2, GAME_H - 8, 'hold shift + direction: shift the row or column you stand in', { origin: [0.5, 0.5], color: TEXT.frag });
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
    card.setScrollFactor(0).setDepth(30);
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
