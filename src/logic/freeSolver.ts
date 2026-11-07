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

/** The room joined to this one by a numbered door, if any. */
export function portalPartner(state: GameState, id: RoomId): RoomId | undefined {
  const p = state.rooms[id]!.portal;
  return p ? state.rooms.find((r) => r.portal === p && r.id !== id)?.id : undefined;
}

/** Every room the player can walk to from `from` without shifting. */
export function reachableRooms(state: GameState, from: RoomId): Set<RoomId> {
  const seen = new Set<RoomId>([from]);
  const stack = [from];
  while (stack.length) {
    const id = stack.pop()!;
    const { x, y } = positionOf(state, id);
    const next: RoomId[] = [];
    for (const d of [0, 1, 2, 3] as const) if (canPass(state, x, y, d)) next.push(roomAt(state, x + DX[d], y + DY[d])!);
    const p = portalPartner(state, id);
    if (p !== undefined) next.push(p);
    for (const n of next) {
      if (!seen.has(n)) {
        seen.add(n);
        stack.push(n);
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
  const keyRoom = initial.rooms.find((r) => r.key)?.id;
  // One-way doors make walking directional: then a region is its exact set of rooms.
  const directed = initial.rooms.some((r) => r.inOnly);

  interface Node {
    state: GameState;
    frag: boolean;
    /** Has held the key (dreams with a locked waking door). */
    key: boolean;
    parent: Node | null;
    step: FreeStep | null;
    depth: number;
  }
  const path = (n: Node): FreeStep[] => {
    const out: FreeStep[] = [];
    for (let c: Node | null = n; c?.step; c = c.parent) out.push(c.step);
    return out.reverse();
  };
  const keyOf = (s: GameState, reach: Set<RoomId>, frag: boolean, key: boolean) =>
    `${s.cells.map((r) => r.join(',')).join('/')}|${directed ? [...reach].sort((a, b) => a - b).join('.') : Math.min(...reach)}|${frag ? 1 : 0}${key ? 1 : 0}`;

  const seen = new Set<string>();
  let frontier: Node[] = [];
  const visit = (state: GameState, parent: Node | null, step: FreeStep | null, depth: number, prevFrag: boolean, prevKey: boolean) => {
    const reach = reachableRooms(state, state.walker.room);
    const frag = prevFrag || (fragRoom !== undefined && reach.has(fragRoom));
    const key = prevKey || keyRoom === undefined || reach.has(keyRoom);
    const id = keyOf(state, reach, frag, key);
    if (seen.has(id)) return null;
    seen.add(id);
    const node: Node = { state, frag, key, parent, step, depth };
    frontier.push(node);
    return { node, reach };
  };

  let win: FreeStep[] | null = null;
  let winWithFragment: FreeStep[] | null = null;
  const check = (node: Node, reach: Set<RoomId>) => {
    if (!node.key || !exitRooms.some((e) => reach.has(e))) return;
    win ??= path(node);
    if (node.frag) winWithFragment ??= path(node);
  };

  const first = visit(initial, null, null, 0, false, false)!;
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
            const v = visit(moved, node, { at, shift: a }, node.depth + 1, node.frag, node.key);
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
