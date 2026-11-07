// Every dream happens in your house. Pure data: no Phaser here.
//
// Each room on a board is one of the house's rooms (its wallpaper and furniture
// say which), and the dream puts odd things in it: gentle in act 1, strange in
// act 2, the phone everywhere in act 3.

export type RoomKind = 'bedroom' | 'kitchen' | 'bathroom' | 'living' | 'study' | 'hall' | 'attic' | 'cellar';

/** A texture, optionally one frame of a sheet. */
export interface Art {
  readonly key: string;
  readonly frame?: number;
}

export interface KindLook {
  /** Wallpaper (side) / floor (top) colour. */
  readonly paper: string;
  /** Furniture standing on the floor, side view. */
  readonly floor: readonly string[];
  /** Things hanging on the wall, side view. */
  readonly wall: readonly string[];
  /** Furniture seen from above, one 8x8 tile each. */
  readonly top: readonly Art[];
}

const T = (frame: number): Art => ({ key: 'tiles_top', frame });
const DRESSER = T(2);
const PLANT = T(3);
const BED = T(4);
const TABLE = T(5);
const top = (name: string): Art => ({ key: `top_${name}` });

export const KINDS: Record<RoomKind, KindLook> = {
  bedroom: {
    paper: 'lavender',
    floor: ['prop_bed', 'prop_dresser', 'house_wardrobe', 'prop_teddy'],
    wall: ['prop_window', 'prop_picture', 'house_photo', 'house_mirror'],
    top: [BED, DRESSER, PLANT],
  },
  kitchen: {
    paper: 'mint',
    floor: ['house_fridge', 'house_stove', 'house_sink'],
    wall: ['house_calendar', 'prop_window', 'house_wallphone'],
    top: [top('counter'), TABLE],
  },
  bathroom: {
    paper: 'sky',
    floor: ['house_tub', 'house_toilet'],
    wall: ['house_mirror'],
    top: [top('tub'), top('toilet')],
  },
  living: {
    paper: 'rose',
    floor: ['house_sofa', 'house_tv', 'prop_plant', 'house_bookcase'],
    wall: ['prop_picture', 'house_photo', 'prop_window', 'prop_frame_round'],
    top: [top('sofa'), top('tv'), PLANT, TABLE],
  },
  study: {
    paper: 'peach',
    floor: ['house_desk', 'house_bookcase', 'prop_chair'],
    wall: ['house_calendar', 'prop_frame_round', 'house_wallphone'],
    top: [top('desk'), top('shelf')],
  },
  hall: {
    paper: 'peach',
    floor: ['house_coatrack', 'prop_clock', 'prop_plant'],
    wall: ['house_mirror', 'house_photo', 'house_wallphone'],
    top: [PLANT, TABLE, top('shelf')],
  },
  attic: {
    paper: 'plank',
    floor: ['house_boxes', 'house_trunk', 'prop_teddy'],
    wall: ['prop_frame_round', 'prop_window'],
    top: [top('box'), top('box'), DRESSER],
  },
  cellar: {
    paper: 'stone',
    floor: ['house_boxes', 'house_pipes', 'house_trunk'],
    wall: [],
    top: [top('box'), top('box')],
  },
};

export type Place = 'air' | 'wall' | 'floor' | 'ceiling';
export type Motion = 'bob' | 'swim' | 'drift' | 'watch' | 'buzz' | 'ring' | 'drip';

export interface Oddity {
  readonly key: string;
  readonly place: Place;
  readonly motion?: Motion;
  /** Hung upside down. */
  readonly flip?: boolean;
}

/** Side view: what the dream puts in the house, act by act. */
export const ODDITIES: Record<1 | 2 | 3, readonly Oddity[]> = {
  1: [
    { key: 'house_odd_teacup', place: 'air', motion: 'bob' },
    { key: 'house_odd_fish', place: 'air', motion: 'swim' },
    { key: 'house_odd_tinydoor', place: 'floor' },
    { key: 'house_odd_cloud', place: 'ceiling', motion: 'drift' },
    { key: 'prop_picture', place: 'wall', flip: true },
  ],
  2: [
    { key: 'house_odd_meltclock', place: 'wall' },
    { key: 'house_odd_wallstairs', place: 'wall' },
    { key: 'house_odd_door', place: 'wall' },
    { key: 'house_odd_eye', place: 'wall', motion: 'watch' },
    { key: 'prop_chair', place: 'ceiling', flip: true },
  ],
  3: [
    { key: 'house_odd_cords', place: 'ceiling' },
    { key: 'house_odd_hands', place: 'wall' },
    { key: 'house_odd_faceless', place: 'wall' },
    { key: 'house_odd_window', place: 'wall' },
    { key: 'house_odd_drip', place: 'ceiling', motion: 'drip' },
  ],
};

/** Top view: odd things on the floor. */
export const TOP_ODDITIES: Record<1 | 2 | 3, readonly Oddity[]> = {
  1: [
    { key: 'top_odd_boat', place: 'floor' },
    { key: 'house_odd_fish', place: 'air', motion: 'swim' },
  ],
  2: [
    { key: 'top_odd_rug', place: 'floor' },
    { key: 'house_odd_teacup', place: 'air', motion: 'bob' },
  ],
  3: [
    { key: 'top_odd_puddle', place: 'floor' },
  ],
};

/**
 * The phone. Not a random oddity: every dream has exactly one (see `phoneRoom`
 * in story.ts). Face down and still in act 1, buzzing now and then in act 2,
 * ringing in act 3.
 */
export const PHONE: Record<1 | 2 | 3, Oddity> = {
  1: { key: 'house_odd_phone', place: 'floor' },
  2: { key: 'house_odd_phone', place: 'floor', motion: 'buzz' },
  3: { key: 'house_odd_phone', place: 'floor', motion: 'ring' },
};

/** How often a room has something odd in it, by act. */
export const ODD_CHANCE: Record<1 | 2 | 3, number> = { 1: 0.4, 2: 0.6, 3: 0.8 };

/** Every texture this module names (for the loader). */
export function houseTextures(): string[] {
  const keys = new Set<string>();
  for (const k of Object.values(KINDS)) {
    k.floor.forEach((f) => keys.add(f));
    k.wall.forEach((f) => keys.add(f));
    k.top.forEach((a) => a.key !== 'tiles_top' && keys.add(a.key));
  }
  for (const list of [...Object.values(ODDITIES), ...Object.values(TOP_ODDITIES)]) list.forEach((o) => keys.add(o.key));
  keys.add('house_odd_pupil');
  keys.add(PHONE[1].key);
  keys.add('top_wardrobe');
  return [...keys];
}
