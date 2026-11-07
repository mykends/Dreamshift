// Procedural dreams. Pure: no Phaser here.
//
// A dream = recipe (the rules, src/procgen/recipes.ts) + seed (1..1000).
// For each seed we try candidate boards in a fixed order (attempt 0, 1, 2, ...)
// and keep the first one the solver accepts. The winning attempt number is
// stored in seeds.json, so the game rebuilds the board instantly without
// solving anything at runtime.
import {
  type ShiftAction,
  isLineLocked,
  DX,
  DY,
  hasDoor,
  opposite,
  parseLevel,
  positionOf,
  reachableRooms,
  roomAt,
  shift,
  solveFree,
  type FreeStep,
  type GameState,
  type LevelFile,
} from '../logic';
import { hash32, hashString, makeRand, type Rand } from './rng';
import type { DreamRecipe } from './recipes';
import { PATTERNS, doorString } from './patterns';

/** Room shapes by door set. Straight pieces are doubled: corridors read well. */
const PIECES = ['EW', 'EW', 'NS', 'NE', 'ES', 'SW', 'NW', 'NES', 'ESW', 'NSW', 'NEW', 'NESW'] as const;
const DEAD_ENDS = ['N', 'E', 'S', 'W'] as const;

/** Solver budget per candidate. Boards that need more are rejected as unverifiable. */
export const SOLVE_LIMIT = { maxStates: 60_000 };

export interface DreamResult {
  readonly level: LevelFile;
  readonly attempt: number;
  /** Fewest shifts to wake. */
  readonly par: number;
  /** Fewest shifts to wake with the fragment. */
  readonly fragPar: number;
}

export type Verdict = { ok: true; par: number; fragPar: number } | { ok: false; reason: string };

export function attemptSeed(recipe: DreamRecipe, seed: number, attempt: number): number {
  return hash32(hashString(recipe.id), seed, attempt);
}

function pickPiece(recipe: DreamRecipe, rand: Rand): string {
  if (recipe.deadEnds > 0 && rand.chance((recipe.deadEnds * DEAD_ENDS.length) / (recipe.deadEnds * DEAD_ENDS.length + PIECES.length * 2))) {
    return rand.pick(DEAD_ENDS);
  }
  return rand.pick(PIECES);
}

/** Rotate one row or column of a token grid by one step (wraps), like the game's shift. Linked rows go together. */
function rotateLine(cells: string[][], axis: 'row' | 'col', index: number, delta: number, linked?: readonly (readonly number[])[]): void {
  if (axis === 'row' && linked) {
    for (const i of linked.find((g) => g.includes(index)) ?? [index]) rotateLine(cells, 'row', i, delta);
    return;
  }
  if (axis === 'row') {
    const row = cells[index]!;
    const n = row.length;
    cells[index] = row.map((_, x) => row[(((x - delta) % n) + n) % n]!);
  } else {
    const n = cells.length;
    const col = cells.map((row) => row[index]!);
    for (let y = 0; y < n; y++) cells[y]![index] = col[(((y - delta) % n) + n) % n]!;
  }
}

/**
 * Pattern dreams: build the tidy house, mark it, then knock `scramble` lines
 * out of place. Only lines the player could move themselves are scrambled.
 */
function buildPatterned(recipe: DreamRecipe, rand: Rand): string[][] | null {
  const tidy = PATTERNS[recipe.pattern!](recipe.w, recipe.h, rand, { shade: !!recipe.shade });
  if (!tidy) return null;
  const cells = tidy.doors.map((row, y) => row.map((d, x) => doorString(d, tidy.inOnly?.[y]![x])));
  const mark = (p: readonly [number, number], m: string) => (cells[p[1]]![p[0]] += m);
  mark(tidy.start, recipe.pinStart ? '@*' : '@');
  mark(tidy.exit, recipe.pinExit ? 'X*' : 'X');
  mark(tidy.frag, 'm');
  if (recipe.shade) {
    if (!tidy.shade) return null;
    mark(tidy.shade, '!');
  }
  if (tidy.key) mark(tidy.key, 'k');
  for (const l of tidy.lamps ?? []) mark(l, 'L');
  tidy.portals?.forEach(([a, b], i) => {
    mark(a, String(i + 1));
    mark(b, String(i + 1));
  });
  tidy.rowShifts?.forEach((k, y) => rotateLine(cells, 'row', y, k));
  if (tidy.scrambled) return cells;
  const linked = recipe.linkedRows;
  const lineOf = (axis: 'row' | 'col', i: number) => (axis === 'row' ? cells[i]! : cells.map((r) => r[i]!));
  const pinned = (axis: 'row' | 'col', i: number) =>
    (recipe.slides && recipe.slides !== axis) ||
    ((axis === 'row' && linked?.find((g) => g.includes(i))) || [i]).some((j) => lineOf(axis, j).some((c) => c.includes('*')));
  const lines: ['row' | 'col', number][] = [];
  for (let y = 0; y < recipe.h; y++) if (!pinned('row', y)) lines.push(['row', y]);
  for (let x = 0; x < recipe.w; x++) if (!pinned('col', x)) lines.push(['col', x]);
  if (!lines.length) return null;
  const [lo, hi] = recipe.scramble ?? recipe.par;
  const k = lo + rand.int(hi - lo + 1);
  let last: string | null = null;
  for (let i = 0; i < k; i++) {
    const [axis, index] = rand.pick(lines);
    const delta: 1 | -1 = rand.chance(0.5) ? 1 : -1;
    if (last === `${axis}${index}${-delta}`) {
      i--; // never undo the step just made
      continue;
    }
    rotateLine(cells, axis, index, delta, linked);
    last = `${axis}${index}${delta}`;
  }
  return cells;
}

function toLevel(recipe: DreamRecipe, cells: string[][]): LevelFile {
  const pad = Math.max(...cells.flat().map((c) => c.length)) + 1;
  return {
    name: recipe.name,
    perspective: recipe.perspective,
    ...(recipe.dark ? { dark: true } : {}),
    ...(recipe.tagline ? { tagline: recipe.tagline } : {}),
    ...(recipe.slides ? { slides: recipe.slides } : {}),
    ...(recipe.linkedRows ? { linkedRows: recipe.linkedRows } : {}),
    ...(recipe.lightning ? { lightning: true } : {}),
    ...(recipe.candles ? { candles: true } : {}),
    ...(recipe.cycle ? { cycle: true } : {}),
    memory: recipe.memory,
    grid: cells.map((row) => row.map((c) => c.padEnd(pad)).join('').trimEnd()),
  };
}

/** One candidate board for (recipe, seed, attempt). Cheap; not checked yet. */
export function buildDream(recipe: DreamRecipe, seed: number, attempt: number): LevelFile {
  const rand = makeRand(attemptSeed(recipe, seed, attempt));
  if (recipe.pattern) {
    // A pattern that can't be built on this attempt gives a board the solver rejects.
    return toLevel(recipe, buildPatterned(recipe, rand) ?? [['-@', '-X']]);
  }
  const cells: string[][] = Array.from({ length: recipe.h }, () =>
    Array.from({ length: recipe.w }, () => (rand.chance(recipe.empty) ? '-' : pickPiece(recipe, rand))),
  );
  const open: [number, number][] = [];
  cells.forEach((row, y) => row.forEach((c, x) => c !== '-' && open.push([x, y])));
  const take = (): [number, number] | null => (open.length ? open.splice(rand.int(open.length), 1)[0]! : null);
  const mark = (p: [number, number] | null, m: string) => p && (cells[p[1]]![p[0]] += m);

  mark(take(), recipe.pinStart ? '@*' : '@');
  mark(take(), recipe.pinExit ? 'X*' : 'X');
  mark(take(), 'm');
  if (recipe.shade) mark(take(), '!');
  for (let i = 0; i < recipe.anchors; i++) mark(take(), '*');

  const pad = Math.max(...cells.flat().map((c) => c.length)) + 1;
  return {
    name: recipe.name,
    perspective: recipe.perspective,
    ...(recipe.dark ? { dark: true } : {}),
    ...(recipe.tagline ? { tagline: recipe.tagline } : {}),
    memory: recipe.memory,
    grid: cells.map((row) => row.map((c) => c.padEnd(pad)).join('').trimEnd()),
  };
}

/** Grid distance with wraparound (rooms wrap, so the far edge is close). */
function wrapDistance(a: { x: number; y: number }, b: { x: number; y: number }, w: number, h: number): number {
  const dx = Math.abs(a.x - b.x);
  const dy = Math.abs(a.y - b.y);
  return Math.min(dx, w - dx) + Math.min(dy, h - dy);
}

/** Rooms the Shade can float to from its room: through open doorways, never into a lit room. */
function shadeReach(s: GameState, from: number): Set<number> {
  const seen = new Set([from]);
  const stack = [from];
  while (stack.length) {
    const id = stack.pop()!;
    const { x, y } = positionOf(s, id);
    for (const d of [0, 1, 2, 3] as const) {
      const n = roomAt(s, x + DX[d], y + DY[d]);
      if (n === undefined || seen.has(n) || s.rooms[n]!.lamp) continue;
      if (!hasDoor(s.rooms[id]!.doors, d) || !hasDoor(s.rooms[n]!.doors, opposite(d))) continue;
      seen.add(n);
      stack.push(n);
    }
  }
  return seen;
}

/** Replay a solution; true if the Shade can ever get into the dreamer's part of the house. */
function shadeMeetsYou(initial: GameState, steps: readonly FreeStep[], shadeRoom: number): boolean {
  let s = initial;
  for (const step of steps) {
    const room = roomAt(s, step.at.x, step.at.y)!;
    s = shift({ ...s, walker: { ...s.walker, room } }, step.shift)!;
    const mine = reachableRooms(s, room);
    for (const r of shadeReach(s, shadeRoom)) if (mine.has(r) && !s.rooms[r]!.lamp) return true;
  }
  return false;
}

/**
 * How often a player shifting at random wakes up: walk to any room you can
 * reach, slide its row or column either way, repeat, for twice the fewest
 * shifts. Boards that luck solves too often are rejected: every dream should
 * be solved by reading it, not by spamming shifts. Deterministic per board.
 */
export function luck(s0: GameState, steps: number, tries = 200): number {
  const rand = makeRand(hashString(s0.cells.map((r) => r.join(',')).join('/')));
  const exits = s0.rooms.filter((r) => r.exit).map((r) => r.id);
  const key = s0.rooms.find((r) => r.key)?.id;
  let wins = 0;
  for (let t = 0; t < tries; t++) {
    let s = s0;
    let held = key === undefined;
    for (let k = 0; k <= steps; k++) {
      const reach = reachableRooms(s, s.walker.room);
      if (key !== undefined && reach.has(key)) held = true;
      if (held && exits.some((e) => reach.has(e))) {
        wins++;
        break;
      }
      if (k === steps) break;
      const moves: [number, ShiftAction][] = [];
      for (const room of reach) {
        const p = positionOf(s, room);
        for (const [axis, index] of [['row', p.y], ['col', p.x]] as const) {
          if (isLineLocked(s, axis, index)) continue;
          for (const delta of [1, -1] as const) moves.push([room, { type: 'shift', axis, index, delta }]);
        }
      }
      if (!moves.length) break;
      const [room, a] = rand.pick(moves);
      s = shift({ ...s, walker: { ...s.walker, room } }, a)!;
    }
  }
  return wins / tries;
}

/** Does this board follow the recipe's rules? Runs the solver. */
export function evaluate(recipe: DreamRecipe, level: LevelFile): Verdict {
  let state: GameState;
  try {
    state = parseLevel(level);
  } catch {
    return { ok: false, reason: 'unparseable' };
  }
  const fragRoom = state.rooms.find((r) => r.fragment);
  const exitRoom = state.rooms.find((r) => r.exit);
  if (!fragRoom || !exitRoom) return { ok: false, reason: 'too few rooms' };
  const start = state.walker.room;
  const reach = reachableRooms(state, start);
  if (reach.has(exitRoom.id)) return { ok: false, reason: 'exit already open' };
  if (reach.has(fragRoom.id)) return { ok: false, reason: 'fragment already open' };
  const keyRoom = state.rooms.find((r) => r.key);
  if (keyRoom && reach.has(keyRoom.id)) return { ok: false, reason: 'key already open' };

  const shadeRoom = state.rooms.find((r) => r.shade);
  if (recipe.shade) {
    if (!shadeRoom) return { ok: false, reason: 'too few rooms' };
    if (reach.has(shadeRoom.id)) return { ok: false, reason: 'shade starts connected' };
    const d = wrapDistance(positionOf(state, start), positionOf(state, shadeRoom.id), state.width, state.height);
    if (d < 2) return { ok: false, reason: 'shade starts too close' };
  }

  const [minPar, maxPar] = recipe.par;
  const [, maxDetour] = recipe.detour;
  // Stage 1, cheap: is there a way out within par? Most candidates fail here.
  const quick = solveFree(state, { maxShifts: maxPar, maxStates: SOLVE_LIMIT.maxStates });
  if (!quick.win) return { ok: false, reason: quick.exhaustive ? 'unsolvable' : 'too hard / unverified' };
  if (quick.win.length < minPar) return { ok: false, reason: 'too easy' };
  // Stage 2: the full answer, including the fragment.
  const r = quick.winWithFragment ? quick : solveFree(state, { maxShifts: maxPar + maxDetour, maxStates: SOLVE_LIMIT.maxStates });
  if (!r.win) return { ok: false, reason: 'too hard / unverified' };
  const par = r.win.length;
  if (par < minPar) return { ok: false, reason: 'too easy' };
  if (par > maxPar) return { ok: false, reason: 'too hard / unverified' };
  if (!r.winWithFragment) return { ok: false, reason: 'fragment too far' };
  const detour = r.winWithFragment.length - par;
  if (detour < recipe.detour[0]) return { ok: false, reason: 'fragment on the way' };
  if (detour > maxDetour) return { ok: false, reason: 'fragment too far' };

  // The Shade must matter: on the shortest way out, at some point it can reach you.
  if (recipe.shade && shadeRoom && !shadeMeetsYou(state, r.win, shadeRoom.id)) return { ok: false, reason: 'shade never reaches you' };

  // No luck: random shifting must rarely wake you.
  if (luck(state, par * 2) > (recipe.maxLuck ?? 0.08)) return { ok: false, reason: 'solvable by luck' };

  return { ok: true, par, fragPar: r.winWithFragment.length };
}

/**
 * Find the first accepted attempt for this seed. Used by tools/seeds.ts to
 * build seeds.json, and by the game only as a fallback.
 */
export function searchDream(
  recipe: DreamRecipe,
  seed: number,
  opts: { from?: number; maxAttempts?: number; skip?: (level: LevelFile) => boolean; onReject?: (reason: string) => void } = {},
): DreamResult | null {
  const from = opts.from ?? 0;
  const max = opts.maxAttempts ?? 20_000;
  for (let attempt = from; attempt < from + max; attempt++) {
    const level = buildDream(recipe, seed, attempt);
    if (opts.skip?.(level)) {
      opts.onReject?.('duplicate');
      continue;
    }
    const v = evaluate(recipe, level);
    if (v.ok) return { level, attempt, par: v.par, fragPar: v.fragPar };
    opts.onReject?.(v.reason);
  }
  return null;
}

/** A board's identity, ignoring padding. Used to keep every seed unique. */
export const gridKey = (level: LevelFile): string => level.grid.map((r) => r.trim().split(/\s+/).join(' ')).join('/');
