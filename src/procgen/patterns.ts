// Pattern builders: each dream starts as a TIDY house with a shape you can read
// (a staircase, a ring, shafts off a spine, one long corridor, a repeating hall),
// then the dream knocks a few lines out of place. The player repairs the pattern.
// Pure: no Phaser here.
//
// Rooms that aren't part of the pattern are solid, so every room on the board
// has a purpose: it's the route, the fragment's alcove, the Shade's lair, or a wall.
import { E, N, S, W, type Dir } from '../logic';
import type { Rand } from './rng';

export type Pos = readonly [x: number, y: number];

export interface Tidy {
  readonly w: number;
  readonly h: number;
  /** Door bitmask per cell, [y][x]. 0 = solid. */
  readonly doors: number[][];
  readonly start: Pos;
  readonly exit: Pos;
  readonly frag: Pos;
  readonly shade?: Pos;
  /** Doors you can only come in through (drops), [y][x]. */
  readonly inOnly?: number[][];
  readonly key?: Pos;
  readonly lamps?: readonly Pos[];
  /** Pairs of rooms joined by numbered doors. */
  readonly portals?: readonly (readonly [Pos, Pos])[];
  /** The pattern knocked itself out of place already: skip the generic scramble. */
  readonly scrambled?: boolean;
  /** Rows of the token grid to rotate before marking (pattern-made scrambles). */
  readonly rowShifts?: readonly number[];
}

export interface PatternOpts {
  /** The dream has a Shade: the pattern must give it a lair. */
  readonly shade: boolean;
}

export type PatternId =
  | 'staircase' | 'ring' | 'shafts' | 'corridor' | 'hall'
  | 'zigzag' | 'hotel' | 'cascade' | 'islands' | 'lamplit' | 'tunnels' | 'loop' | 'descent';

const STEPS: readonly [number, number, Dir][] = [
  [0, -1, N],
  [1, 0, E],
  [0, 1, S],
  [-1, 0, W],
];
const OPP: Record<Dir, Dir> = { [N]: S, [E]: W, [S]: N, [W]: E } as Record<Dir, Dir>;

const same = (a: Pos, b: Pos) => a[0] === b[0] && a[1] === b[1];
/** Rooms apart, counting wraparound (the far edge is close). The Shade must start at least 2 away. */
const wrapDist = (a: Pos, b: Pos, w: number, h: number) => {
  const dx = Math.abs(a[0] - b[0]);
  const dy = Math.abs(a[1] - b[1]);
  return Math.min(dx, w - dx) + Math.min(dy, h - dy);
};
const blank = (w: number, h: number) => Array.from({ length: h }, () => Array.from({ length: w }, () => 0));

function shuffled<T>(xs: readonly T[], rand: Rand): T[] {
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    const j = rand.int(i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Open a doorway between two neighbouring cells (both sides, so it passes). */
function link(doors: number[][], a: Pos, b: Pos): void {
  const step = STEPS.find(([dx, dy]) => a[0] + dx === b[0] && a[1] + dy === b[1]);
  if (!step) throw new Error(`not neighbours: ${a} ${b}`);
  doors[a[1]]![a[0]]! |= 1 << step[2];
  doors[b[1]]![b[0]]! |= 1 << OPP[step[2]];
}

function linkPath(doors: number[][], path: readonly Pos[]): void {
  for (let i = 1; i < path.length; i++) link(doors, path[i - 1]!, path[i]!);
}

function neighbours(w: number, h: number, p: Pos): Pos[] {
  return STEPS.map(([dx, dy]) => [p[0] + dx, p[1] + dy] as Pos).filter(([x, y]) => x >= 0 && y >= 0 && x < w && y < h);
}

/** A random simple path from `from` to `to` (depth-first, shuffled). */
function randomPath(
  w: number,
  h: number,
  from: Pos,
  to: Pos,
  rand: Rand,
  opts: { min?: number; max?: number; allow?: (a: Pos, b: Pos) => boolean; avoid?: (p: Pos) => boolean } = {},
): Pos[] | null {
  const min = opts.min ?? 0;
  const max = opts.max ?? w * h;
  const seen = new Set<number>();
  const path: Pos[] = [];
  let budget = 4000;
  const go = (p: Pos): boolean => {
    if (--budget < 0) return false;
    path.push(p);
    seen.add(p[1] * w + p[0]);
    if (same(p, to)) {
      if (path.length >= min) return true;
    } else if (path.length < max) {
      for (const q of shuffled(neighbours(w, h, p), rand)) {
        if (seen.has(q[1] * w + q[0]) || opts.avoid?.(q) || (opts.allow && !opts.allow(p, q))) continue;
        if (go(q)) return true;
      }
    }
    path.pop();
    seen.delete(p[1] * w + p[0]);
    return false;
  };
  return go(from) ? path : null;
}

/** A free cell next to the pattern, opened as a one-room alcove off `used`. */
function alcove(
  doors: number[][],
  w: number,
  h: number,
  used: Set<string>,
  rand: Rand,
  from: readonly Pos[],
  ok: (q: Pos) => boolean = () => true,
): Pos | null {
  const options: [Pos, Pos][] = [];
  for (const p of from) for (const q of neighbours(w, h, p)) if (!used.has(String(q)) && ok(q)) options.push([p, q]);
  if (!options.length) return null;
  const [p, q] = rand.pick(options);
  link(doors, p, q);
  used.add(String(q));
  return q;
}

/** Mirror a tidy house left-right (keeps every pattern's shape, doubles variety). */
function mirror(t: Tidy): Tidy {
  const fx = (p: Pos): Pos => [t.w - 1 - p[0], p[1]];
  const flipBits = (d: number) => (d & ~((1 << E) | (1 << W))) | (d & (1 << E) ? 1 << W : 0) | (d & (1 << W) ? 1 << E : 0);
  const flipGrid = (g?: number[][]) => g && g.map((row) => [...row].reverse().map(flipBits));
  return {
    ...t,
    doors: flipGrid(t.doors)!,
    inOnly: flipGrid(t.inOnly),
    start: fx(t.start),
    exit: fx(t.exit),
    frag: fx(t.frag),
    shade: t.shade && fx(t.shade),
    key: t.key && fx(t.key),
    lamps: t.lamps?.map(fx),
    portals: t.portals?.map(([a, b]) => [fx(a), fx(b)] as const),
  };
}

// ---------------------------------------------------------------- the patterns

/** The Stairwell: one staircase climbing from a bottom corner to the opposite top corner. */
function staircase(w: number, h: number, rand: Rand): Tidy | null {
  const start: Pos = [0, h - 1];
  const exit: Pos = [w - 1, 0];
  // Only ever step toward the exit: right, or up.
  const path = randomPath(w, h, start, exit, rand, { allow: (a, b) => b[0] >= a[0] && b[1] <= a[1] });
  if (!path) return null;
  const doors = blank(w, h);
  linkPath(doors, path);
  const used = new Set(path.map(String));
  // The fragment sits on a landing off the stairs (never the first step).
  const frag = alcove(doors, w, h, used, rand, path.slice(1, -1));
  if (!frag) return null;
  const t: Tidy = { w, h, doors, start, exit, frag };
  return rand.chance(0.5) ? mirror(t) : t;
}

/** The Floor Plan: a ring hallway. Start and waking door sit on opposite sides, so there are two ways round. */
function ring(w: number, h: number, rand: Rand, opts?: PatternOpts): Tidy | null {
  const a: Pos = [rand.int(w), rand.int(h)];
  const b = rand.pick(neighbours(w, h, a));
  // a ... b, then close the loop b -> a
  const loop = randomPath(w, h, a, b, rand, { min: 6, allow: (p, q) => !(same(p, a) && same(q, b)) });
  if (!loop) return null;
  const doors = blank(w, h);
  linkPath(doors, loop);
  link(doors, b, a);
  const n = loop.length;
  const used = new Set(loop.map(String));
  // Opposite sides of the ring: both ways round are at least two rooms long.
  const k = Math.floor(n / 2) + (n % 2 && rand.chance(0.5) ? 1 : 0);
  const start = loop[0]!;
  const exit = loop[k]!;
  // The fragment: a room off the ring, ideally the middle of it.
  const onRing = loop.filter((p) => !same(p, start) && !same(p, exit));
  const frag = alcove(doors, w, h, used, rand, onRing);
  if (!frag) return null;
  if (!opts?.shade) return { w, h, doors, start, exit, frag };
  const shade = alcove(doors, w, h, used, rand, onRing, (q) => wrapDist(q, start, w, h) >= 2);
  if (!shade) return null;
  return { w, h, doors, start, exit, frag, shade };
}

/**
 * Falling Up: a spine along the top or bottom row with shafts rising off it.
 * The waking door is at the far end of one shaft, the fragment at the end of another.
 */
function shafts(w: number, h: number, rand: Rand): Tidy | null {
  const top = rand.chance(0.5);
  const spine = top ? 0 : h - 1;
  const up = top ? 1 : -1; // direction the shafts grow, away from the spine
  const doors = blank(w, h);
  for (let x = 1; x < w; x++) link(doors, [x - 1, spine], [x, spine]);
  const startX = rand.int(w);
  const others = Array.from({ length: w }, (_, i) => i).filter((x) => x !== startX);
  const exitX = rand.pick(others);
  const fragX = rand.pick(others.filter((x) => x !== exitX));
  const start: Pos = [startX, spine];
  const exit: Pos = [exitX, spine + up * (h - 1)];
  let frag: Pos = [fragX, spine];
  for (const x of others) {
    // The exit's shaft runs the full height; the others 1..h-1 rooms.
    const height = x === exitX ? h - 1 : 1 + rand.int(h - 1);
    for (let i = 0; i < height; i++) link(doors, [x, spine + up * i], [x, spine + up * (i + 1)]);
    if (x === fragX) frag = [x, spine + up * height];
  }
  return { w, h, doors, start, exit, frag };
}

/**
 * Something Follows: one long winding corridor from the start to the waking
 * door. Off it, two alcoves: the fragment's, and the Shade's lair.
 */
function corridor(w: number, h: number, rand: Rand, opts: PatternOpts = { shade: true }): Tidy | null {
  const start: Pos = [0, rand.int(h)];
  const exit: Pos = [w - 1, rand.int(h)];
  const path = randomPath(w, h, start, exit, rand, { min: Math.ceil(w * h * 0.6) });
  if (!path) return null;
  const doors = blank(w, h);
  linkPath(doors, path);
  const used = new Set(path.map(String));
  // The lair is off the middle of the corridor, so it's between you and the door.
  let shade: Pos | undefined;
  if (opts.shade) {
    const middle = path.slice(Math.floor(path.length / 3), Math.ceil((path.length * 2) / 3));
    shade = alcove(doors, w, h, used, rand, middle, (q) => wrapDist(q, start, w, h) >= 2) ?? undefined;
    if (!shade) return null;
  }
  const frag = alcove(doors, w, h, used, rand, path.slice(1, -1));
  if (!frag) return null;
  const t: Tidy = { w, h, doors, start, exit, frag, shade };
  return rand.chance(0.5) ? mirror(t) : t;
}

/**
 * The Long Hall: three floors that repeat. Each floor is a run of identical
 * segments (2 or 4 rooms long, walled at the ends) with a ladder at the same
 * spot in every segment. Only the floors slide, so the puzzle is lining up
 * ladders. The repetition makes it easy to keep in your head off-screen.
 */
function hall(w: number, h: number, rand: Rand): Tidy | null {
  const doors = blank(w, h);
  const lengths = Array.from({ length: h }, () => rand.pick([2, 4].filter((l) => w % l === 0)));
  // Within each segment, rooms are joined east-west.
  for (let y = 0; y < h; y++) {
    const L = lengths[y]!;
    for (let x = 0; x < w; x++) if ((x + 1) % L !== 0) link(doors, [x, y], [x + 1, y]);
  }
  // Ladders between floor y and y+1: the same offset in every segment of each floor.
  const start: Pos = [rand.int(w), h - 1];
  for (let y = 0; y < h - 1; y++) {
    const up = rand.int(lengths[y + 1]!); // where the lower floor's ladder rises
    const down = rand.int(lengths[y]!); // where the upper floor's hatch opens
    for (let x = 0; x < w; x++) {
      if (x % lengths[y + 1]! === up) doors[y + 1]![x]! |= 1 << N;
      if (x % lengths[y]! === down) doors[y]![x]! |= 1 << S;
    }
  }
  const exit: Pos = [rand.int(w), 0];
  const fragY = rand.int(h);
  const frag: Pos = [rand.int(w), fragY];
  if (same(frag, start) || same(frag, exit)) return null;
  return { w, h, doors, start, exit, frag };
}


// ---------------------------------------------------------------- act 2 and 3

/** Cells of a tidy house that have doors. */
function usedCells(doors: number[][]): Set<string> {
  const used = new Set<string>();
  doors.forEach((row, y) => row.forEach((d, x) => d && used.add(String([x, y]))));
  return used;
}

/** A straight run of rooms along a row, joined east-west. */
function bar(doors: number[][], y: number, a: number, b: number): Pos[] {
  const cells: Pos[] = [];
  for (let x = Math.min(a, b); x <= Math.max(a, b); x++) cells.push([x, y]);
  linkPath(doors, cells);
  return cells;
}

/**
 * The Attic Below: a Z. A top bar, a middle bar, a bottom bar. The top and
 * bottom bars are LINKED rows (same colour): they always slide together.
 */
function zigzag(w: number, h: number, rand: Rand, opts?: PatternOpts): Tidy | null {
  const s = rand.int(w);
  const t1 = rand.int(w);
  const t2 = rand.int(w);
  const e = rand.int(w);
  if (Math.abs(s - t1) + Math.abs(t1 - t2) + Math.abs(t2 - e) < w) return null; // a Z, not a column
  const doors = blank(w, h);
  const route = [...bar(doors, 0, s, t1), ...bar(doors, 1, t1, t2), ...bar(doors, 2, t2, e)];
  link(doors, [t1, 0], [t1, 1]);
  link(doors, [t2, 1], [t2, 2]);
  const start: Pos = [s, 0];
  const exit: Pos = [e, 2];
  const used = usedCells(doors);
  const inner = route.filter((p) => !same(p, start) && !same(p, exit));
  const frag = alcove(doors, w, h, used, rand, inner);
  if (!frag) return null;
  if (!opts?.shade) return { w, h, doors, start, exit, frag };
  const shade = alcove(doors, w, h, used, rand, inner, (q) => wrapDist(q, start, w, h) >= 2);
  if (!shade) return null;
  return { w, h, doors, start, exit, frag, shade };
}

/**
 * Guest Rooms: a hotel corridor along the middle row, guest rooms above and
 * below it. The waking door at the end of the hall is locked; the key is in
 * one guest room, the fragment in another.
 */
function hotel(w: number, h: number, rand: Rand): Tidy | null {
  const mid = Math.floor(h / 2);
  const doors = blank(w, h);
  bar(doors, mid, 0, w - 1);
  const slots: Pos[] = [];
  for (let x = 1; x < w - 1; x++) for (const y of [0, h - 1]) slots.push([x, y]);
  const rooms = shuffled(slots, rand).slice(0, 3 + rand.int(2)); // key, fragment, and 1-2 empty guest rooms
  for (const r of rooms) link(doors, r, [r[0], mid]);
  const t: Tidy = { w, h, doors, start: [0, mid], exit: [w - 1, mid], key: rooms[0]!, frag: rooms[1]! };
  return rand.chance(0.5) ? mirror(t) : t;
}

/**
 * The Ceiling Garden (upside down: you fall toward the top of the screen).
 * Three floors. You drop from one to the next through hatches with no way
 * back, and one hatch is a trap: a pocket you can't climb out of.
 */
function cascade(w: number, h: number, rand: Rand): Tidy | null {
  const doors = blank(w, h);
  const inOnly = blank(w, h);
  // Falling goes from row y to row y-1: the upper room is entered through its S hatch, which has no ladder.
  const drop = (x: number, y: number) => {
    link(doors, [x, y], [x, y - 1]);
    inOnly[y - 1]![x]! |= 1 << S;
  };
  const s = rand.int(w);
  const d2 = rand.int(w);
  const d1 = rand.int(w);
  const e = rand.int(w);
  if (s === d2 || d2 === d1 || d1 === e) return null; // every floor makes you walk
  const route = [...bar(doors, 2, s, d2), ...bar(doors, 1, d2, d1), ...bar(doors, 0, d1, e)];
  drop(d2, 2);
  drop(d1, 1);
  const start: Pos = [s, 2];
  const exit: Pos = [e, 0];
  const used = usedCells(doors);
  // The fragment hangs off a floor; a trap pocket waits above another.
  const frag = alcove(doors, w, h, used, rand, route.filter((p) => !same(p, start) && !same(p, exit) && p[1] > 0));
  if (!frag) return null;
  const trapFrom = route.filter((p) => p[1] > 0 && !used.has(String([p[0], p[1] - 1])));
  if (trapFrom.length) {
    const [x, y] = rand.pick(trapFrom);
    drop(x, y);
    used.add(String([x, y - 1]));
  }
  return { w, h, doors, inOnly, start, exit, frag };
}

/**
 * A House of Doors: three islands. Numbered doors join the start's island to
 * the waking door's, and the waking door's island to the fragment's. A
 * numbered door always works, wherever its room is; the plain doors between
 * rooms are what the dream breaks.
 */
function islands(w: number, h: number, rand: Rand): Tidy | null {
  const used = new Set<string>();
  const isFree = (p: Pos) => !used.has(String(p));
  /** A short random walk over free cells. */
  const walk = (from: Pos, len: number): Pos[] | null => {
    const path: Pos[] = [from];
    used.add(String(from));
    while (path.length < len) {
      const next = shuffled(neighbours(w, h, path[path.length - 1]!), rand).find(isFree);
      if (!next) return null;
      path.push(next);
      used.add(String(next));
    }
    return path;
  };
  const doors = blank(w, h);
  const start: Pos = [0, rand.int(h)];
  const exit: Pos = [w - 1, rand.int(h)];
  used.add(String(exit));
  // Island A: the start and 1-2 rooms. Island B: 2-3 rooms ending at the waking door. Island C: 2 rooms.
  const a = walk(start, 2 + rand.int(2));
  if (!a) return null;
  used.delete(String(exit));
  const b = walk(exit, 2 + rand.int(2))?.reverse();
  if (!b) return null;
  const freeCells: Pos[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (isFree([x, y])) freeCells.push([x, y]);
  const c1 = shuffled(freeCells, rand).find((p) => neighbours(w, h, p).some(isFree));
  if (!c1) return null;
  used.add(String(c1));
  const c2 = shuffled(neighbours(w, h, c1), rand).find(isFree)!;
  linkPath(doors, a);
  linkPath(doors, b);
  link(doors, c1, c2);
  const bMiddle = b.filter((p) => !same(p, exit));
  return {
    w, h, doors, start, exit, frag: c2,
    portals: [[a[a.length - 1]!, b[0]!], [rand.pick(bMiddle), c1]],
  };
}

/**
 * It Knows the House: one long corridor and the Shade's lair, with two lit
 * rooms on the corridor. The Shade can't enter a lit room: slide them between
 * you and it.
 */
function lamplit(w: number, h: number, rand: Rand): Tidy | null {
  const t = corridor(w, h, rand, { shade: true });
  if (!t?.shade) return null;
  const route: Pos[] = [];
  t.doors.forEach((row, y) =>
    row.forEach((d, x) => {
      const p: Pos = [x, y];
      if (d && !same(p, t.start) && !same(p, t.exit) && !same(p, t.frag) && !same(p, t.shade!)) route.push(p);
    }),
  );
  if (route.length < 2) return null;
  return { ...t, lamps: shuffled(route, rand).slice(0, 2) };
}

/**
 * Crawlspace: two long tunnels, top and bottom, joined by one or two shafts.
 * The Shade's lair and the fragment hang between them.
 */
function tunnels(w: number, h: number, rand: Rand, opts?: PatternOpts): Tidy | null {
  const doors = blank(w, h);
  const route = [...bar(doors, 0, 0, w - 1), ...bar(doors, h - 1, 0, w - 1)];
  const cols = shuffled(Array.from({ length: w - 2 }, (_, i) => i + 1), rand);
  const shafts = cols.slice(0, 1 + rand.int(2));
  for (const c of shafts) for (let y = 0; y < h - 1; y++) link(doors, [c, y], [c, y + 1]);
  const used = usedCells(doors);
  const start: Pos = [0, 0];
  const exit: Pos = [w - 1, h - 1];
  const inner = route.filter((p) => !same(p, start) && !same(p, exit));
  const frag = alcove(doors, w, h, used, rand, inner);
  if (!frag) return null;
  let shade: Pos | undefined;
  if (opts?.shade) {
    shade = alcove(doors, w, h, used, rand, inner, (q) => wrapDist(q, start, w, h) >= 2) ?? undefined;
    if (!shade) return null;
  }
  const t: Tidy = { w, h, doors, start, exit, frag, shade };
  return rand.chance(0.5) ? mirror(t) : t;
}

/**
 * Hide and Seek: a loop of rooms in the middle of the house, where the Shade
 * starts. Your way from the start to the waking door crosses it.
 */
function seekLoop(w: number, h: number, rand: Rand): Tidy | null {
  // The loop: a rectangle of rooms in the middle columns.
  const x0 = 1 + rand.int(w - 3);
  const x1 = x0 + 1 + rand.int(w - 2 - x0);
  const y0 = rand.int(h - 1);
  const y1 = y0 + 1 + rand.int(h - 1 - y0);
  const loop: Pos[] = [];
  for (let x = x0; x <= x1; x++) loop.push([x, y0]);
  for (let y = y0 + 1; y <= y1; y++) loop.push([x1, y]);
  for (let x = x1 - 1; x >= x0; x--) loop.push([x, y1]);
  for (let y = y1 - 1; y > y0; y--) loop.push([x0, y]);
  const doors = blank(w, h);
  linkPath(doors, [...loop, loop[0]!]);
  // A corridor in from the left wall and one out to the right wall, both meeting the loop.
  const ys = Array.from({ length: y1 - y0 + 1 }, (_, i) => y0 + i);
  const ya = rand.pick(ys);
  const yb = rand.pick(ys);
  const inA = bar(doors, ya, 0, x0);
  const outB = bar(doors, yb, x1, w - 1);
  const start: Pos = [0, ya];
  const exit: Pos = [w - 1, yb];
  const enter: Pos = [x0, ya];
  const leave: Pos = [x1, yb];
  const used = usedCells(doors);
  const shadeOptions = loop.filter((p) => !same(p, enter) && !same(p, leave) && wrapDist(p, start, w, h) >= 2);
  if (!shadeOptions.length) return null;
  const shade = rand.pick(shadeOptions);
  const frag = alcove(doors, w, h, used, rand, [...inA.slice(1), ...outB.slice(0, -1), ...loop]);
  if (!frag) return null;
  const t: Tidy = { w, h, doors, start, exit, frag, shade };
  return rand.chance(0.5) ? mirror(t) : t;
}

/**
 * The Long Fall: a tall house, one floor per row. Each floor is a short hall
 * from where you land to the hatch down. Every floor is knocked the same step
 * out of line with the one below: read the first floor and you know them all.
 */
function descent(w: number, h: number, rand: Rand, opts?: PatternOpts): Tidy | null {
  const doors = blank(w, h);
  const s = rand.int(w);
  let arrive = s;
  const hatches: number[] = [];
  for (let y = 0; y < h; y++) {
    const leave = y < h - 1 ? rand.pick(Array.from({ length: w }, (_, i) => i).filter((x) => x !== arrive)) : rand.int(w);
    bar(doors, y, arrive, leave);
    if (y < h - 1) link(doors, [leave, y], [leave, y + 1]);
    hatches.push(leave);
    arrive = leave;
  }
  const start: Pos = [s, 0];
  const exit: Pos = [hatches[h - 1]!, h - 1];
  if (same(start, exit)) return null;
  const used = usedCells(doors);
  // The fragment: a pocket under a floor, one step off the hatch above it (an extra slide).
  const pockets: [Pos, Pos][] = [];
  for (let y = 1; y < h - 1; y++) {
    for (let x = 0; x < w; x++) {
      if (!doors[y]![x] || hatches[y] === x) continue;
      for (const dx of [1, w - 1]) {
        const f: Pos = [(x + dx) % w, y + 1];
        if (!used.has(String(f))) pockets.push([[x, y], f]);
      }
    }
  }
  if (!pockets.length) return null;
  const [[fx, fy], frag] = rand.pick(pockets);
  doors[fy]![fx]! |= 1 << S;
  doors[frag[1]]![frag[0]]! |= 1 << N;
  used.add(String(frag));
  // The Shade waits in a pocket hanging under the first floor.
  let shade: Pos | undefined;
  if (opts?.shade) {
    const lairs: Pos[] = [];
    for (let x = 0; x < w; x++) if (!used.has(String([x, 1])) && doors[0]![x] && hatches[0] !== x) lairs.push([x, 1]);
    if (!lairs.length) return null;
    shade = rand.pick(lairs);
    link(doors, [shade[0], 0], shade);
  }
  // Every floor one more step out of line than the floor above it.
  const step = rand.chance(0.5) ? 1 : -1;
  return {
    w, h, doors, start, exit, frag, shade, scrambled: true,
    rowShifts: Array.from({ length: h }, (_, y) => y * step),
  };
}

export const PATTERNS: Record<PatternId, (w: number, h: number, rand: Rand, opts?: PatternOpts) => Tidy | null> = {
  staircase,
  ring,
  shafts,
  corridor,
  hall,
  zigzag,
  hotel,
  cascade,
  islands,
  lamplit,
  tunnels,
  loop: seekLoop,
  descent,
};

/** A cell's door letters: lowercase for doors you can only come in through. */
export function doorString(d: number, inOnly = 0): string {
  if (!d) return '-';
  return ['N', 'E', 'S', 'W'].map((l, i) => (d & (1 << i) ? (inOnly & (1 << i) ? l.toLowerCase() : l) : '')).join('');
}
