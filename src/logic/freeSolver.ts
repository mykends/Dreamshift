// Solver for FREE-ROAM mode. Walking is free; what costs is shifting.
//
// The player moves between rooms whose doorways line up (same rule as
// turn-based mode, in any perspective). The player can only shift the row or
// column of the room they are standing in, and rides along with it.
// We search arrangements by number of shifts (breadth-first).
import type { GameState, RoomId, ShiftAction } from './types';
import { DX, DY } from './types';
import { canPass, isLineLocked, positionOf, roomAt, shift } from './rules';

export interface FreeStep {
  /** Grid cell the player shifts from. */
  readonly at: { x: number; y: number };
  readonly shift: ShiftAction;
}

export interface FreeSolveResult {
  readonly win: FreeStep[] | null;
  readonly winWithFragment: FreeStep[] | null;
  readonly statesExplored: number;
  readonly exhaustive: boolean;
}

/** Every room the player can walk to from `from` without shifting. */
export function reachableRooms(state: GameState, from: RoomId): Set<RoomId> {
  const seen = new Set<RoomId>([from]);
  const stack = [from];
  while (stack.length) {
    const id = stack.pop()!;
    const { x, y } = positionOf(state, id);
    for (const d of [0, 1, 2, 3] as const) {
      if (!canPass(state, x, y, d)) continue;
      const next = roomAt(state, x + DX[d], y + DY[d])!;
      if (!seen.has(next)) {
        seen.add(next);
        stack.push(next);
      }
    }
  }
  return seen;
}

export function solveFree(initial: GameState, opts: { maxShifts?: number; maxStates?: number } = {}): FreeSolveResult {
  const maxShifts = opts.maxShifts ?? 12;
  const maxStates = opts.maxStates ?? 400_000;
  const exitRooms = initial.rooms.filter((r) => r.exit).map((r) => r.id);
  const fragRoom = initial.rooms.find((r) => r.fragment)?.id;

  interface Node {
    state: GameState;
    frag: boolean;
    parent: Node | null;
    step: FreeStep | null;
    depth: number;
  }
  const path = (n: Node): FreeStep[] => {
    const out: FreeStep[] = [];
    for (let c: Node | null = n; c?.step; c = c.parent) out.push(c.step);
    return out.reverse();
  };
  const keyOf = (s: GameState, reach: Set<RoomId>, frag: boolean) =>
    `${s.cells.map((r) => r.join(',')).join('/')}|${Math.min(...reach)}|${frag ? 1 : 0}`;

  const seen = new Set<string>();
  let frontier: Node[] = [];
  const visit = (state: GameState, parent: Node | null, step: FreeStep | null, depth: number, prevFrag: boolean) => {
    const reach = reachableRooms(state, state.walker.room);
    const frag = prevFrag || (fragRoom !== undefined && reach.has(fragRoom));
    const key = keyOf(state, reach, frag);
    if (seen.has(key)) return null;
    seen.add(key);
    const node: Node = { state, frag, parent, step, depth };
    frontier.push(node);
    return { node, reach };
  };

  let win: FreeStep[] | null = null;
  let winWithFragment: FreeStep[] | null = null;
  const check = (node: Node, reach: Set<RoomId>) => {
    if (!exitRooms.some((e) => reach.has(e))) return;
    win ??= path(node);
    if (node.frag) winWithFragment ??= path(node);
  };

  const first = visit(initial, null, null, 0, false)!;
  check(first.node, first.reach);
  let truncated = false;

  while (frontier.length && !(win && (winWithFragment || fragRoom === undefined))) {
    const current = frontier;
    frontier = [];
    for (const node of current) {
      if (node.depth >= maxShifts) {
        truncated = true;
        continue;
      }
      for (const room of reachableRooms(node.state, node.state.walker.room)) {
        const at = positionOf(node.state, room);
        for (const [axis, index] of [['row', at.y], ['col', at.x]] as const) {
          if (isLineLocked(node.state, axis, index)) continue;
          for (const delta of [1, -1] as const) {
            const a: ShiftAction = { type: 'shift', axis, index, delta };
            const moved = shift({ ...node.state, walker: { ...node.state.walker, room } }, a);
            if (!moved) continue;
            const v = visit(moved, node, { at, shift: a }, node.depth + 1, node.frag);
            if (v) check(v.node, v.reach);
          }
        }
      }
      if (seen.size > maxStates) return { win, winWithFragment, statesExplored: seen.size, exhaustive: false };
    }
  }
  return { win, winWithFragment, statesExplored: seen.size, exhaustive: !truncated && frontier.length === 0 };
}

export function formatFreeStep(s: FreeStep): string {
  const a = s.shift;
  const arrow = a.axis === 'row' ? (a.delta > 0 ? '→' : '←') : a.delta > 0 ? '↓' : '↑';
  return `from(${s.at.x},${s.at.y}) ${a.axis === 'row' ? 'R' : 'C'}${a.index}${arrow}`;
}
