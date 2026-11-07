// Room interiors for FREE-ROAM mode. Pure: no Phaser here.
//
// Every room is ROOM_COLS x ROOM_ROWS tiles. Doorways sit at fixed spots, so
// any east door lines up with any west door (and north with south) after a
// shift. Perspectives:
//   side    platformer, gravity down. E/W doors at floor level, N/S are hatches with ladders.
//   flipped the same, upside down: gravity up, built by flipping a side room.
//   top     top-down floor plan. Doors are gaps in the middle of each wall.
import { E, N, S, W, hasDoor, type Doors, type Perspective, type Room } from '../logic';

export const TILE = 8;
export const ROOM_COLS = 10;
export const ROOM_ROWS = 8;
export const ROOM_W = ROOM_COLS * TILE;
export const ROOM_H = ROOM_ROWS * TILE;

/** '.' empty, '#' wall, '=' one-way platform, 'H' ladder (not solid), 'o' furniture (solid, top-down). */
export type Tile = '.' | '#' | '=' | 'H' | 'o';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RoomLayout {
  readonly tiles: Tile[][]; // [row][col]
  /** Waking door area, in tiles (exit rooms only). */
  readonly exit?: Rect;
  /** Fragment position, in tiles (fragment rooms only). */
  readonly fragment?: { x: number; y: number };
  /** Key position, in tiles (key rooms only). */
  readonly key?: { x: number; y: number };
  /** The numbered door's pad, in tiles (paired-door rooms only). */
  readonly portal?: Rect;
  /** Hide and Seek: the wardrobe you can hide in, in tiles. */
  readonly hide?: Rect;
  /** Hatches with no ladder back (doors you can only come in through), as drawn. */
  readonly drops?: readonly ('N' | 'S')[];
  /** Decoration slots the view may fill (in tiles). */
  readonly decor: { kind: 'platform-left' | 'platform-right' | 'obstacle'; rect: Rect }[];
}

function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const grid = (fill: Tile): Tile[][] =>
  Array.from({ length: ROOM_ROWS }, () => Array.from({ length: ROOM_COLS }, () => fill));

function sideLayout(doors: Doors, room: Room, rand: () => number, inOnly: Doors = room.inOnly ?? 0): RoomLayout {
  const t = grid('.');
  for (let x = 0; x < ROOM_COLS; x++) {
    t[0]![x] = '#';
    t[ROOM_ROWS - 1]![x] = '#';
  }
  for (let y = 0; y < ROOM_ROWS; y++) {
    t[y]![0] = '#';
    t[y]![ROOM_COLS - 1] = '#';
  }
  // Side doors: two tiles tall, right above the floor.
  if (hasDoor(doors, W)) t[5]![0] = t[6]![0] = '.';
  if (hasDoor(doors, E)) t[5]![ROOM_COLS - 1] = t[6]![ROOM_COLS - 1] = '.';
  // Hatches with a ladder down the middle (cols 4-5). A drop (in-only hatch) has no ladder: you fall in, and can't climb back.
  const drops: ('N' | 'S')[] = [];
  if (hasDoor(doors, N) && hasDoor(inOnly, N)) {
    t[0]![4] = t[0]![5] = '.';
    drops.push('N');
  } else if (hasDoor(doors, N)) {
    for (let y = 0; y <= 6; y++) t[y]![4] = t[y]![5] = 'H';
  }
  if (hasDoor(doors, S)) {
    // Ladder poking up through the floor hatch. Its top (row 4) is above head height
    // when you walk the floor, and lower than the shelves (row 3).
    for (let y = 4; y <= 7; y++) t[y]![4] = t[y]![5] = 'H';
  }

  const decor: RoomLayout['decor'] = [];
  let exit: Rect | undefined;
  let fragment: RoomLayout['fragment'];
  if (room.exit) exit = { x: 6, y: 5, w: 2, h: 2 };
  // A shelf to jump on. The fragment always sits above one, so collecting it takes a jump.
  const platformLeft = room.fragment || room.exit || rand() < 0.5;
  if (room.fragment || rand() < 0.6) {
    const px = platformLeft ? 1 : 7;
    t[3]![px] = t[3]![px + 1] = '=';
    decor.push({ kind: platformLeft ? 'platform-left' : 'platform-right', rect: { x: px, y: 3, w: 2, h: 1 } });
    if (room.fragment) fragment = { x: px + 1, y: 1.6 };
  }
  // The key and a numbered door sit on the floor, away from the ladder.
  const key = room.key ? { x: 7.5, y: 6 } : undefined;
  const portal = room.portal ? { x: 6, y: 4, w: 2, h: 3 } : undefined;
  return { tiles: t, exit, fragment, key, portal, decor, drops };
}

function swapNS(doors: Doors): Doors {
  let out = doors & ~((1 << N) | (1 << S));
  if (hasDoor(doors, N)) out |= 1 << S;
  if (hasDoor(doors, S)) out |= 1 << N;
  return out;
}

function flipLayout(l: RoomLayout): RoomLayout {
  const flipY = (r: Rect): Rect => ({ ...r, y: ROOM_ROWS - r.y - r.h });
  return {
    tiles: [...l.tiles].reverse(),
    exit: l.exit && flipY(l.exit),
    fragment: l.fragment && { x: l.fragment.x, y: ROOM_ROWS - l.fragment.y },
    key: l.key && { x: l.key.x, y: ROOM_ROWS - l.key.y },
    portal: l.portal && flipY(l.portal),
    decor: l.decor.map((d) => ({ ...d, rect: flipY(d.rect) })),
    drops: l.drops?.map((d) => (d === 'N' ? 'S' : 'N')),
  };
}

function topLayout(doors: Doors, room: Room, rand: () => number, hiding = false): RoomLayout {
  const t = grid('.');
  for (let x = 0; x < ROOM_COLS; x++) {
    t[0]![x] = '#';
    t[ROOM_ROWS - 1]![x] = '#';
  }
  for (let y = 0; y < ROOM_ROWS; y++) {
    t[y]![0] = '#';
    t[y]![ROOM_COLS - 1] = '#';
  }
  if (hasDoor(doors, W)) t[3]![0] = t[4]![0] = '.';
  if (hasDoor(doors, E)) t[3]![ROOM_COLS - 1] = t[4]![ROOM_COLS - 1] = '.';
  if (hasDoor(doors, N)) t[0]![4] = t[0]![5] = '.';
  if (hasDoor(doors, S)) t[ROOM_ROWS - 1]![4] = t[ROOM_ROWS - 1]![5] = '.';

  // Four corner pockets, off the central cross that links the doors.
  const pockets: Rect[] = [
    { x: 1, y: 1, w: 3, h: 2 },
    { x: 6, y: 1, w: 3, h: 2 },
    { x: 1, y: 5, w: 3, h: 2 },
    { x: 6, y: 5, w: 3, h: 2 },
  ];
  const exit = room.exit ? { x: 6, y: 1, w: 2, h: 2 } : undefined;
  const fragment = room.fragment ? { x: 2, y: 6 } : undefined;
  const key = room.key ? { x: 2.5, y: 2 } : undefined;
  const portal = room.portal ? { x: 6, y: 5, w: 3, h: 2 } : undefined;
  // Hide and Seek: a wardrobe in the top-left corner (or bottom-right if the key's there).
  const hide = hiding ? (key ? { x: 7, y: 5, w: 2, h: 2 } : { x: 1, y: 1, w: 2, h: 2 }) : undefined;
  const decor: RoomLayout['decor'] = [];
  pockets.forEach((p, i) => {
    if ((exit && i === 1) || (fragment && i === 2) || (key && i === 0) || (portal && i === 3) || (hide && i === (key ? 3 : 0))) return;
    if (rand() < 0.45) {
      const w = rand() < 0.5 ? 2 : 1;
      const ox = p.x + Math.floor(rand() * (p.w - w + 1));
      const oy = p.y + (rand() < 0.5 ? 0 : 1);
      for (let x = ox; x < ox + w; x++) t[oy]![x] = 'o';
      decor.push({ kind: 'obstacle', rect: { x: ox, y: oy, w, h: 1 } });
    }
  });
  if (fragment) {
    // a little alcove: the fragment is tucked behind furniture
    t[5]![2] = 'o';
    t[5]![3] = 'o';
    decor.push({ kind: 'obstacle', rect: { x: 2, y: 5, w: 2, h: 1 } });
  }
  return { tiles: t, exit, fragment, key, portal, hide, decor };
}

export function layoutRoom(room: Room, perspective: Perspective, seed: number, opts: { hiding?: boolean } = {}): RoomLayout {
  const rand = rng(seed * 7919 + room.id * 104729);
  if (room.doors === 0) return { tiles: grid('#'), decor: [] };
  switch (perspective) {
    case 'top':
      return topLayout(room.doors, room, rand, opts.hiding);
    case 'flipped':
      return flipLayout(sideLayout(swapNS(room.doors), room, rand, swapNS(room.inOnly ?? 0)));
    default:
      return sideLayout(room.doors, room, rand);
  }
}
