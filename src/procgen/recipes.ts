// The 15 dreams. Each dream is a RECIPE: a fixed set of rules (perspective,
// board size, what's in it, how hard it must be). Every seed 1..1000 turns the
// recipe into a different arrangement of rooms that follows those rules and
// has been checked by the solver (see tools/seeds.ts and seeds.json).
import type { Perspective } from '../logic';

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
}

const base = { empty: 0.2, anchors: 0, pinStart: true, pinExit: true, deadEnds: 0 } as const;

/**
 * Three acts of five. Act 1 whimsical, act 2 surreal, act 3 nightmare.
 * Dream 4 is the first glimpse of the Shade.
 */
export const RECIPES: readonly DreamRecipe[] = [
  // ---- Act 1
  { ...base, id: 'stairwell', name: 'The Stairwell', perspective: 'side', w: 3, h: 3, pinStart: false, pinExit: false,
    par: [1, 2], detour: [0, 1], memory: 'The phone is face down on the nightstand.' },
  { ...base, id: 'floor-plan', name: 'The Floor Plan', perspective: 'top', w: 4, h: 3,
    par: [2, 2], detour: [1, 2], memory: 'It buzzed twice tonight. You let it.' },
  { ...base, id: 'falling-up', name: 'Falling Up', perspective: 'flipped', w: 4, h: 3,
    par: [2, 3], detour: [1, 2], memory: 'You have written the first sentence a hundred times.' },
  { ...base, id: 'something-follows', name: 'Something Follows', perspective: 'top', dark: true, shade: true, w: 5, h: 3,
    tagline: 'seen from above, in the dark', par: [3, 3], detour: [1, 2], memory: 'You know exactly what they will say.' },
  { ...base, id: 'long-hall', name: 'The Long Hall', perspective: 'side', w: 5, h: 3, anchors: 1,
    par: [3, 4], detour: [1, 2], memory: 'Their name is still pinned at the top of the list.' },
  // ---- Act 2
  { ...base, id: 'attic-below', name: 'The Attic Below', perspective: 'flipped', w: 4, h: 3, anchors: 1, deadEnds: 1,
    par: [3, 4], detour: [1, 2], memory: 'You used to call every Sunday.' },
  { ...base, id: 'guest-rooms', name: 'Guest Rooms', perspective: 'top', w: 5, h: 3, anchors: 1, deadEnds: 1,
    par: [3, 4], detour: [1, 2], memory: 'The last thing you said was a joke. It wasn\'t funny.' },
  { ...base, id: 'lights-out', name: 'Lights Out', perspective: 'side', dark: true, w: 4, h: 3, anchors: 1,
    tagline: 'side view, in the dark', par: [3, 4], detour: [1, 2], memory: 'Their sweater is still on the back of the chair.' },
  { ...base, id: 'ceiling-garden', name: 'The Ceiling Garden', perspective: 'flipped', w: 5, h: 3, anchors: 1, deadEnds: 1,
    par: [4, 4], detour: [1, 2], memory: 'The silence got easier every week.' },
  { ...base, id: 'house-of-doors', name: 'A House of Doors', perspective: 'top', w: 5, h: 3, anchors: 2, deadEnds: 1,
    par: [4, 5], detour: [1, 2], memory: 'There is a draft that starts with "I\'m sorry".' },
  // ---- Act 3
  { ...base, id: 'knows-the-house', name: 'It Knows the House', perspective: 'side', shade: true, w: 4, h: 3, anchors: 1,
    tagline: 'side view. it is here', par: [3, 4], detour: [1, 2], memory: 'The Shade speaks in your voice.' },
  { ...base, id: 'crawlspace', name: 'Crawlspace', perspective: 'flipped', dark: true, shade: true, w: 4, h: 3, anchors: 1, deadEnds: 1,
    tagline: 'upside down, in the dark', par: [3, 4], detour: [1, 2], memory: 'You were afraid they had stopped waiting.' },
  { ...base, id: 'hide-and-seek', name: 'Hide and Seek', perspective: 'top', dark: true, shade: true, w: 5, h: 3, anchors: 1, deadEnds: 1,
    tagline: 'from above, in the dark', par: [4, 5], detour: [1, 2], memory: 'They hadn\'t.' },
  { ...base, id: 'long-fall', name: 'The Long Fall', perspective: 'flipped', dark: true, shade: true, w: 5, h: 3, anchors: 1, deadEnds: 1,
    tagline: 'upside down, in the dark', par: [4, 5], detour: [1, 2], memory: 'Your thumb is over the call button.' },
  { ...base, id: 'waking-hour', name: 'Waking Hour', perspective: 'side', dark: true, shade: true, w: 5, h: 3, anchors: 1, deadEnds: 1,
    tagline: 'the last dream', par: [5, 6], detour: [1, 2], memory: 'It rings once. Someone picks up.' },
];
