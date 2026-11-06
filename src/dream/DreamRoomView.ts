import Phaser from 'phaser';
import type { Perspective, Room } from '../logic';
import { FLOOR_PROPS, WALLPAPERS } from '../view/constants';
import { ROOM_COLS, ROOM_H, ROOM_ROWS, ROOM_W, TILE, layoutRoom, type RoomLayout, type Tile } from './layout';

export interface DreamRoomView {
  readonly container: Phaser.GameObjects.Container;
  readonly fragment?: Phaser.GameObjects.Sprite;
  readonly lights: Phaser.GameObjects.Image[];
}

const SIDE = { wall: 0, floor: 1, platform: 2, ladder: 3, ceiling: 4 };
const TOP = { wall: 0, face: 1, furniture: [2, 3, 4, 5] };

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
  showFragment: boolean,
): DreamRoomView {
  const c = scene.add.container(0, 0);
  const lights: Phaser.GameObjects.Image[] = [];
  const h = (n: number) => hash(seed * 131 + room.id, n);

  if (room.doors === 0) {
    const fog = scene.add.tileSprite(0, 0, ROOM_W, ROOM_H, `void_${h(1) % 3}`).setOrigin(0).setAlpha(0.9);
    c.add(fog);
    if (room.anchored) addBolts(scene, c);
    return { container: c, lights };
  }

  const inner = scene.add.container(0, 0);
  c.add(inner);
  const flipped = perspective === 'flipped';
  // Draw with the layout as it looks right side up; flip the whole thing afterwards.
  const visual: RoomLayout =
    perspective === 'top' ? layoutRoom(room, 'top', seed) : flipped ? unflip(layoutRoom(room, 'flipped', seed)) : layoutRoom(room, 'side', seed);
  const color = room.exit ? 'sunrise' : WALLPAPERS[h(2) % WALLPAPERS.length]!;
  const kind = perspective === 'top' ? 'top' : 'side';
  inner.add(scene.add.tileSprite(0, 0, ROOM_W, ROOM_H, `bg_${kind}_${color}`).setOrigin(0));

  const at = (x: number, y: number): Tile => visual.tiles[y]?.[x] ?? '#';

  if (kind === 'side') {
    // furniture + lamp (decor only, drawn behind the structure)
    if (!room.exit) {
      const prop = FLOOR_PROPS[h(3) % FLOOR_PROPS.length]!;
      const img = scene.textures.get(`prop_${prop}`).getSourceImage();
      const left = !visual.decor.some((d) => d.kind === 'platform-left');
      const px = left ? TILE + 2 : ROOM_W - TILE - 2 - img.width;
      inner.add(scene.add.image(px, ROOM_H - TILE - img.height, `prop_${prop}`).setOrigin(0));
      const lx = left ? ROOM_W - 26 : 20;
      inner.add(scene.add.image(lx, TILE, 'prop_lamp').setOrigin(0));
      const cone = scene.add.image(lx + 2 - 12, TILE + 5, 'light_cone').setOrigin(0).setBlendMode(Phaser.BlendModes.ADD).setScale(1, 1.4);
      inner.add(cone);
      lights.push(cone);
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
        else if (t === 'o') frame = TOP.furniture[h(10 + x * 7 + y) % TOP.furniture.length]!;
        if (frame !== null) inner.add(scene.add.image(x * TILE, y * TILE, 'tiles_top', frame).setOrigin(0));
      }
    }
    if (visual.exit) {
      const glow = scene.add.image(visual.exit.x * TILE + TILE, visual.exit.y * TILE + TILE, 'exit_glow').setBlendMode(Phaser.BlendModes.ADD);
      inner.add(glow);
      lights.push(glow);
      inner.add(scene.add.image(visual.exit.x * TILE, visual.exit.y * TILE, 'exit_mat').setOrigin(0));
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

  if (flipped) inner.setScale(1, -1).setY(ROOM_H);
  if (room.anchored) addBolts(scene, c);
  return { container: c, fragment, lights };
}

/** The flipped layout, turned back right side up (for drawing). */
function unflip(l: RoomLayout): RoomLayout {
  return {
    tiles: [...l.tiles].reverse(),
    exit: l.exit && { ...l.exit, y: ROOM_ROWS - l.exit.y - l.exit.h },
    fragment: l.fragment && { x: l.fragment.x, y: ROOM_ROWS - l.fragment.y },
    decor: l.decor.map((d) => ({ ...d, rect: { ...d.rect, y: ROOM_ROWS - d.rect.y - d.rect.h } })),
  };
}

function addBolts(scene: Phaser.Scene, c: Phaser.GameObjects.Container): void {
  const g = scene.add.graphics();
  g.fillStyle(0xa9bde0);
  for (const [x, y] of [[2, 2], [ROOM_W - 4, 2], [2, ROOM_H - 4], [ROOM_W - 4, ROOM_H - 4]] as const) g.fillRect(x, y, 2, 2);
  c.add(g);
  c.add(scene.add.image(ROOM_W - 12, 4, 'icon_lock').setOrigin(0).setAlpha(0.9));
}
