// The 15 dreams. Each dream is a RECIPE: a fixed set of rules (perspective,
// board size, what's in it, how hard it must be). Every seed 1..1000 turns the
// recipe into a different arrangement of rooms that follows those rules and
// has been checked by the solver (see tools/seeds.ts and seeds.json).
import type { Perspective } from '../logic';
import type { RoomKind } from '../dream/house';
import type { PatternId } from './patterns';

export const SEED_MIN = 1;
export const SEED_MAX = 1000;

export interface DreamRecipe {
  /** Stable key. Changing it changes every seed of this dream. */
  readonly id: string;
  readonly name: string;
  readonly perspective: Perspective;
  readonly dark?: boolean;
  /** The Shade hunts the dreamer. */
  readonly shade?: boolean;
  readonly tagline?: string;
  /** The line revealed by this dream's fragment. */
  readonly memory: string;
  /** Board size in rooms. The screen fits at most 5×3. */
  readonly w: number;
  readonly h: number;
  /** Chance that a cell is a solid block with no doors. */
  readonly empty: number;
  /** Pinned rooms besides the start and the waking door. */
  readonly anchors: number;
  /** Pin the start room / the waking door (locks their row and column). */
  readonly pinStart: boolean;
  readonly pinExit: boolean;
  /** Relative weight of single-door rooms (dead ends). 0 = none. */
  readonly deadEnds: number;
  /** Fewest shifts needed to wake, inclusive range. */
  readonly par: readonly [number, number];
  /** Extra shifts the fragment costs on top of par, inclusive range. */
  readonly detour: readonly [number, number];
  /**
   * Build from a readable pattern (a tidy house knocked out of shape) instead of
   * scattering random rooms. `empty`, `anchors` and `deadEnds` don't apply then.
   */
  readonly pattern?: PatternId;
  /** Pattern dreams: how many lines get knocked out of place (defaults to `par`). */
  readonly scramble?: readonly [number, number];
  /** Only rows (or only columns) slide in this dream. */
  readonly slides?: 'row' | 'col';
  /** The most often a player shifting at random may wake up (default 0.08). */
  readonly maxLuck?: number;
  /** Groups of rows that always slide together. */
  readonly linkedRows?: readonly (readonly number[])[];
  /** Dark, but lightning shows the whole house every few seconds. */
  readonly lightning?: boolean;
  /** Your light shrinks with every shift. */
  readonly candles?: boolean;
  /** The view turns with every shift. */
  readonly cycle?: boolean;
  /** Hide and Seek: the Shade seeks you by sight, and every room has a wardrobe to hide in. */
  readonly seek?: boolean;
  /** Which rooms of your house this dream is made of. */
  readonly rooms?: readonly RoomKind[];
  /** One line under the board that states this dream's rule. */
  readonly rule?: string;
  /** Short label on the dream list. */
  readonly card?: string;
}

const base = { empty: 0.2, anchors: 0, pinStart: true, pinExit: true, deadEnds: 0 } as const;

/**
 * Three acts of five. Act 1 whimsical, act 2 surreal, act 3 nightmare.
 * Dream 4 is the first glimpse of the Shade.
 */
export const RECIPES: readonly DreamRecipe[] = [
  // ---- Act 1
  { ...base, id: 'stairwell', maxLuck: 0.3, rooms: ['hall', 'bedroom', 'living'], name: 'The Stairwell', perspective: 'side', w: 3, h: 3, pinStart: false, pinExit: false,
    pattern: 'staircase', scramble: [1, 2], tagline: 'a staircase with a step out of place',
    par: [1, 2], detour: [0, 1], memory: 'The phone is face down on the nightstand.' },
  { ...base, id: 'floor-plan', maxLuck: 0.15, rooms: ['bedroom', 'kitchen', 'bathroom', 'living', 'study', 'hall'], name: 'The Floor Plan', perspective: 'top', w: 4, h: 3, pinExit: false,
    pattern: 'ring', scramble: [2, 4], tagline: 'two ways round',
    par: [2, 3], detour: [1, 2], memory: 'They drew this house on a napkin: your room, my room, the good stairs.' },
  { ...base, id: 'falling-up', maxLuck: 0.1, rooms: ['bedroom', 'attic', 'study'], name: 'Falling Up', perspective: 'flipped', w: 4, h: 3, pinStart: false,
    pattern: 'shafts', scramble: [2, 3],
    par: [2, 3], detour: [1, 2], memory: 'You slept head to foot in the top bunk. Upside down, on purpose.' },
  { ...base, id: 'something-follows', maxLuck: 0.1, rooms: ['hall', 'kitchen', 'living'], name: 'Something Follows', perspective: 'top', dark: true, shade: true, w: 5, h: 3,
    pattern: 'corridor', scramble: [3, 4],
    tagline: 'seen from above, in the dark', par: [3, 3], detour: [1, 2], memory: 'There was something in the hall at night. They said it was the boiler.' },
  { ...base, id: 'long-hall', maxLuck: 0.1, rooms: ['hall', 'hall', 'living', 'study'], name: 'The Long Hall', perspective: 'side', w: 8, h: 3, pinStart: false, pinExit: false,
    pattern: 'hall', slides: 'row', scramble: [3, 6], tagline: 'only the floors slide', card: 'only floors slide',
    par: [3, 4], detour: [1, 2], memory: 'Every Sunday, seven sharp. They always called first.' },
  // ---- Act 2: each dream adds one rule you can read off the board
  { ...base, id: 'attic-below', rooms: ['attic', 'attic', 'bedroom'], name: 'The Attic Below', perspective: 'flipped', w: 4, h: 3, pinStart: false, pinExit: false,
    pattern: 'zigzag', linkedRows: [[0, 2]], scramble: [3, 4], card: 'linked rows',
    tagline: 'upside down. some rows move as one', rule: 'rows marked with the same colour always slide together',
    par: [3, 4], detour: [1, 2], memory: 'When they moved out, their things went up to the attic.' },
  { ...base, id: 'guest-rooms', rooms: ['bedroom', 'bedroom', 'bathroom', 'hall'], name: 'Guest Rooms', perspective: 'top', w: 5, h: 3,
    pattern: 'hotel', scramble: [3, 4], card: 'key and lock',
    tagline: 'the door is locked', rule: 'the waking door is locked. the key is in one of the guest rooms',
    par: [3, 4], detour: [1, 2], memory: 'You still have a key to their flat. You never used it.' },
  { ...base, id: 'lights-out', rooms: ['living', 'kitchen', 'study'], name: 'Lights Out', perspective: 'side', dark: true, lightning: true, w: 4, h: 3, pinStart: false,
    pattern: 'staircase', scramble: [3, 4], card: 'lightning',
    tagline: 'a storm outside', rule: 'lightning shows the whole house. rooms you have been in stay faint',
    par: [3, 4], detour: [1, 2], memory: 'One Sunday you watched it ring until it stopped.' },
  { ...base, id: 'ceiling-garden', rooms: ['living', 'bedroom', 'kitchen'], name: 'The Ceiling Garden', perspective: 'flipped', w: 5, h: 3,
    pattern: 'cascade', scramble: [3, 4], card: 'one-way drops',
    tagline: 'upside down. no way back', rule: 'you can fall through a hatch, but never climb back',
    par: [3, 4], detour: [1, 2], memory: 'Your last message was a joke. You can\'t take it back.' },
  { ...base, id: 'house-of-doors', rooms: ['hall', 'bathroom', 'study', 'bedroom'], name: 'A House of Doors', perspective: 'top', w: 5, h: 3,
    pattern: 'islands', scramble: [3, 5], card: 'paired doors',
    tagline: 'every door leads somewhere', rule: 'doors with the same number are one doorway, wherever they are',
    par: [3, 5], detour: [1, 2], memory: 'There is a draft that starts with "I\'m sorry."' },
  // ---- Act 3: the Shade, and one rule each about how to live with it
  { ...base, id: 'knows-the-house', rooms: ['kitchen', 'living', 'study'], name: 'It Knows the House', perspective: 'side', shade: true, w: 5, h: 3,
    pattern: 'lamplit', scramble: [3, 4], card: 'lamplight',
    tagline: 'side view. it is here', rule: 'it cannot enter a lit room',
    par: [3, 4], detour: [1, 2], memory: 'The Shade speaks in your voice.' },
  { ...base, id: 'crawlspace', rooms: ['cellar', 'cellar', 'attic'], name: 'Crawlspace', perspective: 'flipped', dark: true, shade: true, candles: true, w: 5, h: 3, pinExit: false,
    pattern: 'tunnels', scramble: [4, 6], card: 'candles',
    tagline: 'upside down, in the dark', rule: 'every shift burns a candle',
    par: [3, 4], detour: [1, 2], memory: 'Twelve missed calls. The last one was this morning.' },
  { ...base, id: 'hide-and-seek', rooms: ['bedroom', 'living', 'hall', 'study'], name: 'Hide and Seek', perspective: 'top', dark: true, shade: true, seek: true, w: 5, h: 3,
    pattern: 'loop', scramble: [3, 4], card: 'hide',
    tagline: 'from above, in the dark', rule: 'it is looking for you. hide in a wardrobe when it can\'t see you',
    par: [3, 4], detour: [1, 2], memory: 'You always hid in the wardrobe. They always came looking.' },
  { ...base, id: 'long-fall', rooms: ['hall', 'bedroom', 'kitchen', 'bathroom', 'living', 'study'], name: 'The Long Fall', perspective: 'side', shade: true, w: 5, h: 5, pinStart: false, pinExit: false,
    pattern: 'descent', slides: 'row', card: 'the descent',
    tagline: 'all the way down', rule: 'every floor is one step out of line with the next',
    par: [4, 5], detour: [1, 2], memory: 'Its hands are full. It has been holding your phone.' },
  { ...base, id: 'waking-hour', rooms: ['bedroom', 'study', 'kitchen', 'hall'], name: 'Waking Hour', perspective: 'side', shade: true, cycle: true, w: 5, h: 3, pinExit: false,
    pattern: 'zigzag', scramble: [3, 5], card: 'every view',
    tagline: 'the last dream', rule: 'the view turns with every shift: side, above, upside down',
    par: [3, 4], detour: [1, 2], memory: 'It was never chasing you away. It was bringing you back.' },
];
