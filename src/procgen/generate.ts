// Procedural dreams. Pure: no Phaser here.
//
// A dream = recipe (the rules, src/procgen/recipes.ts) + seed (1..1000).
// For each seed we try candidate boards in a fixed order (attempt 0, 1, 2, ...)
// and keep the first one the solver accepts. The winning attempt number is
// stored in seeds.json, so the game rebuilds the board instantly without
// solving anything at runtime.
import {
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

/** One candidate board for (recipe, seed, attempt). Cheap; not checked yet. */
export function buildDream(recipe: DreamRecipe, seed: number, attempt: number): LevelFile {
  const rand = makeRand(attemptSeed(recipe, seed, attempt));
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

/** Replay a solution; true if the Shade's room is ever connected to the dreamer's. */
function shadeMeetsYou(initial: GameState, steps: readonly FreeStep[], shadeRoom: number): boolean {
  let s = initial;
  for (const step of steps) {
    const room = roomAt(s, step.at.x, step.at.y)!;
    s = shift({ ...s, walker: { ...s.walker, room } }, step.shift)!;
    if (reachableRooms(s, room).has(shadeRoom)) return true;
  }
  return false;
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
