import Phaser from 'phaser';
import type { Perspective, Room, RoomId } from '../logic';
import { KINDS, ODDITIES, ODD_CHANCE, PHONE, TOP_ODDITIES, type Oddity, type RoomKind } from './house';
import { ROOM_COLS, ROOM_H, ROOM_ROWS, ROOM_W, TILE, layoutRoom, type RoomLayout, type Tile } from './layout';

export interface DreamRoomView {
  readonly container: Phaser.GameObjects.Container;
  readonly fragment?: Phaser.GameObjects.Sprite;
  readonly key?: Phaser.GameObjects.Graphics;
  /** Over the waking door while it's locked. */
  readonly lock?: Phaser.GameObjects.Container;
  readonly lights: Phaser.GameObjects.Image[];
  /** Eyes in the wallpaper: call with the dreamer's world position and they look at you. */
  readonly watchers: ((x: number, y: number) => void)[];
}

export interface RoomViewOptions {
  /** Which of the house's rooms this dream is made of. */
  readonly kinds?: readonly RoomKind[];
  /** 1 whimsy, 2 surreal, 3 nightmare: how strange the house gets. */
  readonly act?: 1 | 2 | 3;
  /** Hide and Seek: every room has a wardrobe to hide in. */
  readonly hiding?: boolean;
  /** Show the fragment (false once collected). */
  readonly showFragment: boolean;
  /** Show the key (false once held). */
  readonly showKey?: boolean;
  /** The waking door is locked. */
  readonly locked?: boolean;
  /** The room that holds tonight's phone (story.ts `phoneRoom`). */
  readonly phone?: RoomId;
}

/** Colours for numbered doors and linked rows (readable together with their shapes/numbers). */
export const MARK_COLORS = [0xffd166, 0x7ee0c3, 0xff8fab, 0x9ab8ff] as const;

const SIDE = { wall: 0, floor: 1, platform: 2, ladder: 3, ceiling: 4 };
const TOP = { wall: 0, face: 1 };
const ALL_KINDS = Object.keys(KINDS) as RoomKind[];

const hash = (a: number, b: number) => {
  let h = (Math.imul(a, 2654435761) ^ Math.imul(b + 1, 40503)) >>> 0;
  h ^= h >>> 15;
  return Math.imul(h, 2246822519) >>> 0;
};

/**
 * Visual for one room. Collision lives in the scene's tilemap; this is looks only.
 * Upside-down rooms are drawn as a normal side room and flipped vertically, so
 * lamps hang from the floor and furniture clings to the ceiling.
 */
export function buildDreamRoom(
  scene: Phaser.Scene,
  room: Room,
  perspective: Perspective,
  seed: number,
  opts: RoomViewOptions,
): DreamRoomView {
  const showFragment = opts.showFragment;
  const c = scene.add.container(0, 0);
  const lights: Phaser.GameObjects.Image[] = [];
  const watchers: ((x: number, y: number) => void)[] = [];
  const h = (n: number) => hash(seed * 131 + room.id, n);
  const act = opts.act ?? 1;

  if (room.doors === 0) {
    // A room that isn't there tonight: the inside of the house's walls.
    const wall = scene.add.tileSprite(0, 0, ROOM_W, ROOM_H, `void_${h(1) % 3}`).setOrigin(0);
    c.add(wall);
    if (room.anchored) addBolts(scene, c);
    return { container: c, lights, watchers };
  }

  const inner = scene.add.container(0, 0);
  c.add(inner);
  const flipped = perspective === 'flipped';
  // Draw with the layout as it looks right side up; flip the whole thing afterwards.
  const visual: RoomLayout =
    perspective === 'top' ? layoutRoom(room, 'top', seed, { hiding: opts.hiding }) : flipped ? unflip(layoutRoom(room, 'flipped', seed)) : layoutRoom(room, 'side', seed);
  // Which room of your house this is, and what the dream has put in it tonight.
  const kinds = opts.kinds?.length ? opts.kinds : ALL_KINDS;
  const look = KINDS[kinds[h(2) % kinds.length]!];
  const color = room.exit ? 'sunrise' : look.paper;
  const kind = perspective === 'top' ? 'top' : 'side';
  inner.add(scene.add.tileSprite(0, 0, ROOM_W, ROOM_H, `bg_${kind}_${color}`).setOrigin(0));
  const pool = kind === 'top' ? TOP_ODDITIES : ODDITIES;
  // Strange things come from this act (more often) and the acts before it.
  const odds: Oddity[] = [];
  for (let a = 1; a <= act; a++) for (const o of pool[a as 1 | 2 | 3]) odds.push(...(a === act ? [o, o] : [o]));
  const odd =
    room.id === opts.phone ? PHONE[act]
    : !room.exit && (h(7) % 1000) / 1000 < ODD_CHANCE[act] ? odds[h(8) % odds.length]
    : undefined;

  const at = (x: number, y: number): Tile => visual.tiles[y]?.[x] ?? '#';

  if (kind === 'side') {
    // furniture, something on the wall, a lamp (decor only, drawn behind the structure)
    if (!room.exit) {
      const prop = look.floor[h(3) % look.floor.length]!;
      const img = scene.textures.get(prop).getSourceImage();
      const left = !visual.decor.some((d) => d.kind === 'platform-left');
      const px = left ? TILE + 2 : ROOM_W - TILE - 2 - img.width;
      const furnitureTop = ROOM_H - TILE - img.height;
      inner.add(scene.add.image(px, furnitureTop, prop).setOrigin(0));
      // On the wall above the furniture (the shelf, if any, is on the other side).
      const hang = odd?.place === 'wall' ? odd.key : look.wall.length ? look.wall[h(4) % look.wall.length] : undefined;
      if (hang) {
        const w = scene.textures.get(hang).getSourceImage();
        const wx = left ? TILE + 3 : ROOM_W - TILE - 3 - w.width;
        const wy = Phaser.Math.Clamp(furnitureTop - w.height - 3, TILE + 1, 2 * TILE + 2);
        const art = scene.add.image(wx, wy, hang).setOrigin(0).setFlipY(!!(odd?.place === 'wall' && odd.flip));
        inner.add(art);
        if (odd?.place === 'wall') animateOdd(scene, odd, art, watchers, flipped);
      }
      const lx = left ? ROOM_W - 26 : 20;
      inner.add(scene.add.image(lx, TILE, 'prop_lamp').setOrigin(0));
      const cone = scene.add.image(lx + 2 - 12, TILE + 5, 'light_cone').setOrigin(0).setBlendMode(Phaser.BlendModes.ADD).setScale(1, 1.4);
      inner.add(cone);
      lights.push(cone);
      if (odd && odd.place !== 'wall') {
        const w = scene.textures.get(odd.key).getSourceImage();
        const spot =
          odd.place === 'floor' ? { x: left ? px + img.width + 3 : px - w.width - 3, y: ROOM_H - TILE - w.height }
          : odd.place === 'ceiling' ? { x: left ? TILE + 2 : ROOM_W - TILE - 2 - w.width, y: TILE }
          : { x: left ? 26 : ROOM_W - 26 - w.width, y: 3 * TILE + 2 }; // in the air
        const art = scene.add.image(spot.x, spot.y, odd.key).setOrigin(0).setFlipY(!!odd.flip);
        inner.add(art);
        animateOdd(scene, odd, art, watchers, flipped);
      }
    }
    for (let y = 0; y < ROOM_ROWS; y++) {
      for (let x = 0; x < ROOM_COLS; x++) {
        const t = at(x, y);
        let frame: number | null = null;
        if (t === '#') {
          const openAbove = y > 0 && at(x, y - 1) !== '#';
          const openBelow = y < ROOM_ROWS - 1 && at(x, y + 1) !== '#';
          frame = openAbove ? SIDE.floor : openBelow ? SIDE.ceiling : SIDE.wall;
        } else if (t === '=') frame = SIDE.platform;
        else if (t === 'H') frame = SIDE.ladder;
        if (frame !== null) inner.add(scene.add.image(x * TILE, y * TILE, 'tiles_side', frame).setOrigin(0));
      }
    }
    if (visual.exit) {
      const ex = visual.exit.x * TILE + TILE;
      const glow = scene.add.image(ex, ROOM_H - TILE - 9, 'exit_glow').setBlendMode(Phaser.BlendModes.ADD);
      inner.add(glow);
      lights.push(glow);
      inner.add(scene.add.image(ex, ROOM_H - TILE, 'exit_door').setOrigin(0.5, 1));
    }
  } else {
    for (let y = 0; y < ROOM_ROWS; y++) {
      for (let x = 0; x < ROOM_COLS; x++) {
        const t = at(x, y);
        let frame: number | null = null;
        if (t === '#') frame = y < ROOM_ROWS - 1 && at(x, y + 1) !== '#' ? TOP.face : TOP.wall;
        else if (t === 'o') {
          const art = look.top[h(10 + x * 7 + y) % look.top.length]!;
          inner.add(scene.add.image(x * TILE, y * TILE, art.key, art.frame).setOrigin(0));
        }
        if (frame !== null) inner.add(scene.add.image(x * TILE, y * TILE, 'tiles_top', frame).setOrigin(0));
      }
    }
    if (visual.exit) {
      const glow = scene.add.image(visual.exit.x * TILE + TILE, visual.exit.y * TILE + TILE, 'exit_glow').setBlendMode(Phaser.BlendModes.ADD);
      inner.add(glow);
      lights.push(glow);
      inner.add(scene.add.image(visual.exit.x * TILE, visual.exit.y * TILE, 'exit_mat').setOrigin(0));
    }
    // Hide and Seek: a wardrobe to hide in.
    if (visual.hide) inner.add(scene.add.image(visual.hide.x * TILE, visual.hide.y * TILE, 'top_wardrobe').setOrigin(0));
    if (odd) {
      const art = scene.add.image(ROOM_W / 2, ROOM_H / 2 - (odd.place === 'air' ? 8 : 0), odd.key);
      inner.add(art);
      animateOdd(scene, odd, art, watchers, false);
    }
  }

  let fragment: Phaser.GameObjects.Sprite | undefined;
  if (visual.fragment) {
    const fx = visual.fragment.x * TILE;
    const fy = visual.fragment.y * TILE;
    fragment = scene.add.sprite(fx, fy, 'fragment').play('fragment-shine').setVisible(showFragment);
    inner.add(fragment);
    scene.tweens.add({ targets: fragment, y: fy - 2, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  // A lit room: the Shade can't come in.
  if (room.lamp) {
    const warm = scene.add.rectangle(0, 0, ROOM_W, ROOM_H, 0xffc870, 0.16).setOrigin(0).setBlendMode(Phaser.BlendModes.ADD);
    inner.add(warm);
    const glow = scene.add.image(ROOM_W / 2, kind === 'side' ? 3 * TILE : ROOM_H / 2, 'exit_glow').setScale(2.2).setAlpha(0.8).setBlendMode(Phaser.BlendModes.ADD);
    inner.add(glow);
    lights.push(glow);
  }

  // Drops: an arrow at the hatch you fall in through. There's no ladder back.
  for (const d of visual.drops ?? []) {
    const g = scene.add.graphics();
    const y = d === 'N' ? TILE + 2 : ROOM_H - TILE - 6;
    const dir = d === 'N' ? 1 : -1;
    g.fillStyle(0xffe9a8, 0.9);
    for (let i = 0; i < 2; i++) g.fillTriangle(ROOM_W / 2 - 4, y + i * 5 * dir, ROOM_W / 2 + 4, y + i * 5 * dir, ROOM_W / 2, y + (i * 5 + 4) * dir);
    inner.add(g);
  }

  let key: Phaser.GameObjects.Graphics | undefined;
  if (visual.key) {
    key = drawKey(scene, visual.key.x * TILE, visual.key.y * TILE).setVisible(opts.showKey ?? true);
    inner.add(key);
    scene.tweens.add({ targets: key, y: key.y - 2, duration: 800, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  let lock: Phaser.GameObjects.Container | undefined;
  if (visual.exit && opts.locked) {
    const ex = kind === 'side' ? visual.exit.x * TILE + TILE : visual.exit.x * TILE + TILE;
    const ey = kind === 'side' ? ROOM_H - TILE - 10 : visual.exit.y * TILE + TILE;
    lock = scene.add.container(ex, ey);
    const bars = scene.add.graphics();
    bars.fillStyle(0x2a2340, 0.85).fillRect(-7, -8, 14, 16);
    bars.lineStyle(1, 0xa9bde0).strokeRect(-6.5, -7.5, 13, 15);
    lock.add([bars, scene.add.image(0, 0, 'icon_lock')]);
    inner.add(lock);
  }

  if (visual.portal && room.portal) {
    const p = visual.portal;
    const color = MARK_COLORS[(room.portal - 1) % MARK_COLORS.length]!;
    const g = scene.add.graphics();
    g.fillStyle(0x1a1430, 1).fillRect(p.x * TILE, p.y * TILE, p.w * TILE, p.h * TILE);
    g.lineStyle(2, color, 1).strokeRect(p.x * TILE + 1, p.y * TILE + 1, p.w * TILE - 2, p.h * TILE - 2);
    inner.add(g);
    const n = scene.add.text((p.x + p.w / 2) * TILE, (p.y + p.h / 2) * TILE, String(room.portal), {
      fontFamily: 'Silkscreen', fontSize: '8px', color: '#' + color.toString(16).padStart(6, '0'),
    }).setOrigin(0.5).setResolution(1);
    if (flipped) n.setScale(1, -1);
    inner.add(n);
  }

  // Deeper into the night, the house loses its colour.
  if (act > 1) inner.add(scene.add.rectangle(0, 0, ROOM_W, ROOM_H, act === 2 ? 0xeee6f7 : 0xd6cadf).setOrigin(0).setBlendMode(Phaser.BlendModes.MULTIPLY));

  if (flipped) inner.setScale(1, -1).setY(ROOM_H);
  if (room.anchored) addBolts(scene, c);
  if (room.lamp) {
    // A warm frame, so a lit room reads at a glance (by shape too, not only colour).
    const frame = scene.add.graphics();
    frame.lineStyle(2, 0xffc870, 0.95).strokeRect(2, 2, ROOM_W - 4, ROOM_H - 4);
    frame.fillStyle(0xffc870, 1);
    for (const [x, y] of [[2, 2], [ROOM_W - 6, 2], [2, ROOM_H - 6], [ROOM_W - 6, ROOM_H - 6]] as const) frame.fillRect(x, y, 4, 4);
    c.add(frame);
  }
  return { container: c, fragment, key, lock, lights, watchers };
}

/** Bring a dream oddity to life: it bobs, swims, drifts, watches you, rings, or drips. */
function animateOdd(
  scene: Phaser.Scene,
  odd: Oddity,
  art: Phaser.GameObjects.Image,
  watchers: ((x: number, y: number) => void)[],
  flipped: boolean,
): void {
  const parent = art.parentContainer; // the room (oddities are added to it before they're animated)
  switch (odd.motion) {
    case 'bob':
      scene.tweens.add({ targets: art, y: art.y - 3, duration: 1100, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      break;
    case 'drift':
      scene.tweens.add({ targets: art, x: art.x + 6, duration: 3200, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      break;
    case 'swim':
      scene.tweens.add({
        targets: art, x: art.x + 16, duration: 2600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut',
        onYoyo: () => art.setFlipX(true), onRepeat: () => art.setFlipX(false),
      });
      break;
    case 'buzz': {
      // act 2: the phone buzzes now and then
      const x = art.x;
      scene.tweens.add({ targets: art, x: x + 1, duration: 60, yoyo: true, repeat: 3, loop: -1, loopDelay: 5200 });
      break;
    }
    case 'ring': {
      // the phone: a burst of rattling, then quiet, then again
      const x = art.x;
      scene.tweens.add({ targets: art, x: x + 1, duration: 45, yoyo: true, repeat: 9, loop: -1, loopDelay: 2200 });
      break;
    }
    case 'drip': {
      const drop = scene.add.rectangle(art.x + 1.5, art.y + 6, 1, 2, 0x2c2440).setOrigin(0.5, 0);
      parent?.add(drop);
      scene.tweens.add({ targets: drop, y: ROOM_H - TILE - 2, alpha: { from: 1, to: 0.2 }, duration: 900, repeat: -1, repeatDelay: 1300, ease: 'Quad.easeIn' });
      break;
    }
    case 'watch': {
      // an eye in the wallpaper that follows you around the room
      const pupil = scene.add.image(art.x + 4, art.y + 2, 'house_odd_pupil').setOrigin(0);
      const rest = { x: pupil.x, y: pupil.y };
      parent?.add(pupil);
      watchers.push((px, py) => {
        const m = pupil.getWorldTransformMatrix();
        const dx = Phaser.Math.Clamp((px - m.tx) / 30, -1, 1);
        const dy = Phaser.Math.Clamp((py - m.ty) / 30, -1, 1) * (flipped ? -1 : 1);
        pupil.setPosition(rest.x + Math.round(dx * 2), rest.y + Math.round(dy));
      });
      break;
    }
  }
}

/** A small brass key. */
function drawKey(scene: Phaser.Scene, x: number, y: number): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics({ x, y });
  g.fillStyle(0xffd166);
  g.fillCircle(-3, 0, 2.5);
  g.fillRect(-1, -0.5, 6, 1.5);
  g.fillRect(3, 1, 1, 2);
  g.fillRect(5, 1, 1, 1.5);
  g.fillStyle(0x2a2340).fillRect(-3.5, -0.5, 1, 1);
  return g;
}

/** The flipped layout, turned back right side up (for drawing). */
function unflip(l: RoomLayout): RoomLayout {
  return {
    tiles: [...l.tiles].reverse(),
    exit: l.exit && { ...l.exit, y: ROOM_ROWS - l.exit.y - l.exit.h },
    fragment: l.fragment && { x: l.fragment.x, y: ROOM_ROWS - l.fragment.y },
    key: l.key && { x: l.key.x, y: ROOM_ROWS - l.key.y },
    portal: l.portal && { ...l.portal, y: ROOM_ROWS - l.portal.y - l.portal.h },
    decor: l.decor.map((d) => ({ ...d, rect: { ...d.rect, y: ROOM_ROWS - d.rect.y - d.rect.h } })),
    drops: l.drops?.map((d) => (d === 'N' ? 'S' : 'N')),
  };
}

function addBolts(scene: Phaser.Scene, c: Phaser.GameObjects.Container): void {
  const g = scene.add.graphics();
  g.fillStyle(0xa9bde0);
  for (const [x, y] of [[2, 2], [ROOM_W - 4, 2], [2, ROOM_H - 4], [ROOM_W - 4, ROOM_H - 4]] as const) g.fillRect(x, y, 2, 2);
  c.add(g);
  c.add(scene.add.image(ROOM_W - 12, 4, 'icon_lock').setOrigin(0).setAlpha(0.9));
}
