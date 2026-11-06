import Phaser from 'phaser';
import { E, N, S, W, hasDoor, type Room } from '../logic';
import { CELL, FEET_Y, FLOOR_PROPS, ROOM_MID_X, WALLPAPERS, WALL_PROPS } from './constants';

/** Deterministic per-room decoration so a room keeps its look while it slides. */
function hash(seed: number, n: number): number {
  let h = (seed * 2654435761 + n * 40503) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 1274126177) >>> 0;
  return (h ^ (h >>> 16)) >>> 0; // unsigned: indexes must never go negative
}

export interface RoomView {
  readonly container: Phaser.GameObjects.Container;
  readonly fragment?: Phaser.GameObjects.Sprite;
  readonly lights: Phaser.GameObjects.Image[];
}

/**
 * Builds one side-on room from layered PNGs (back to front):
 * wallpaper, wall decor, furniture, lamp + light, exit door, ladders,
 * walls/ceiling/floor (with door gaps), anchor overlay, memory fragment.
 * Origin is the room's top-left corner.
 */
export function buildRoomView(
  scene: Phaser.Scene,
  room: Room,
  levelSeed: number,
  showFragment: boolean,
): RoomView {
  const c = scene.add.container(0, 0);
  const lights: Phaser.GameObjects.Image[] = [];
  const add = (key: string, x = 0, y = 0) => {
    const img = scene.add.image(x, y, key).setOrigin(0, 0);
    c.add(img);
    return img;
  };
  const r = (n: number) => hash(levelSeed * 97 + room.id, n);

  if (room.doors === 0) {
    add(`void_${r(1) % 3}`);
    if (room.anchored) add('anchor_overlay');
    return { container: c, lights };
  }

  // --- back wall and decor
  add(room.exit ? 'wallpaper_sunrise' : `wallpaper_${WALLPAPERS[r(2) % WALLPAPERS.length]}`);
  const lampLeft = r(3) % 2 === 0;
  if (!room.exit) {
    if (r(4) % 3 !== 0) {
      const wp = WALL_PROPS[r(5) % WALL_PROPS.length]!;
      const tex = scene.textures.get(`prop_${wp}`).getSourceImage();
      add(`prop_${wp}`, lampLeft ? 30 - tex.width : 5, 7);
    }
    // furniture stays clear of the centre lane (ladder + walker)
    const left = FLOOR_PROPS[r(6) % FLOOR_PROPS.length]!;
    const right = FLOOR_PROPS[r(7) % FLOOR_PROPS.length]!;
    if (r(8) % 4 !== 0) {
      const h = scene.textures.get(`prop_${left}`).getSourceImage().height;
      add(`prop_${left}`, 3, FEET_Y - h);
    }
    if (r(9) % 4 !== 0 && right !== left) {
      const tex = scene.textures.get(`prop_${right}`).getSourceImage();
      add(`prop_${right}`, 33 - tex.width, FEET_Y - tex.height);
    }
    // hanging lamp with a soft cone of light
    const lx = lampLeft ? 6 : 25;
    add('prop_lamp', lx, 2);
    const cone = add('light_cone', lx + 2 - 12, 7).setBlendMode(Phaser.BlendModes.ADD);
    lights.push(cone);
  } else {
    const glow = add('exit_glow', ROOM_MID_X - 24, 23 - 24).setBlendMode(Phaser.BlendModes.ADD);
    lights.push(glow);
    add('exit_door', ROOM_MID_X - 7, FEET_Y - 18);
  }

  // --- ladders
  if (hasDoor(room.doors, N)) add('ladder_up');
  if (hasDoor(room.doors, S)) add('ladder_down');

  // --- structure, with gaps where doorways are
  add(hasDoor(room.doors, W) ? 'wall_w_open' : 'wall_w_closed');
  add(hasDoor(room.doors, E) ? 'wall_e_open' : 'wall_e_closed');
  add(hasDoor(room.doors, N) ? 'ceiling_open' : 'ceiling_closed');
  add(hasDoor(room.doors, S) ? 'floor_open' : 'floor_closed');
  if (room.anchored) add('anchor_overlay');

  // --- memory fragment floats in the middle of the room
  let fragment: Phaser.GameObjects.Sprite | undefined;
  if (room.fragment) {
    fragment = scene.add.sprite(ROOM_MID_X, 15, 'fragment').play('fragment-shine');
    fragment.setVisible(showFragment);
    c.add(fragment);
    scene.tweens.add({ targets: fragment, y: 13, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  c.setSize(CELL, CELL);
  return { container: c, fragment, lights };
}
