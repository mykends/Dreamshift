import {
  type Action,
  type Dir,
  type GameState,
  type RoomId,
  type ShiftAction,
  DX,
  DY,
  hasDoor,
  opposite,
  turnLeft,
  turnRight,
} from './types';

export interface Pos {
  readonly x: number;
  readonly y: number;
}

export function roomAt(state: GameState, x: number, y: number): RoomId | undefined {
  if (x < 0 || y < 0 || x >= state.width || y >= state.height) return undefined;
  return state.cells[y]?.[x];
}

export function positionOf(state: GameState, room: RoomId): Pos {
  for (let y = 0; y < state.height; y++) {
    const x = state.cells[y]!.indexOf(room);
    if (x !== -1) return { x, y };
  }
  throw new Error(`room ${room} not on grid`);
}

/** True if the walker could pass from (x,y) through side d: both doors must line up. */
export function canPass(state: GameState, x: number, y: number, d: Dir): boolean {
  const here = roomAt(state, x, y);
  const there = roomAt(state, x + DX[d], y + DY[d]);
  if (here === undefined || there === undefined) return false; // grid edge is a wall
  const from = state.rooms[here]!;
  return hasDoor(from.doors, d) && !hasDoor(from.inOnly ?? 0, d) && hasDoor(state.rooms[there]!.doors, opposite(d));
}

/** A row/column is locked if any room in it is anchored, or if the dream only lets the other axis slide. */
export function isLineLocked(state: GameState, axis: ShiftAction['axis'], index: number): boolean {
  if (state.slides && state.slides !== axis) return true;
  return linesOf(state, axis, index).some((i) => {
    const ids = axis === 'row' ? state.cells[i] ?? [] : state.cells.map((row) => row[i]!);
    return ids.some((id) => state.rooms[id]!.anchored);
  });
}

/** Every line that moves when this one is slid: itself, plus any rows linked to it. */
export function linesOf(state: GameState, axis: ShiftAction['axis'], index: number): readonly number[] {
  if (axis === 'row') return state.linked?.find((g) => g.includes(index)) ?? [index];
  return [index];
}

export function canShift(state: GameState, a: ShiftAction): boolean {
  const size = a.axis === 'row' ? state.height : state.width;
  return a.index >= 0 && a.index < size && !isLineLocked(state, a.axis, a.index);
}

/** Slide one row/column with wraparound. Returns null if the line is locked. */
export function shift(state: GameState, a: ShiftAction): GameState | null {
  if (!canShift(state, a)) return null;
  const cells = state.cells.map((row) => [...row]);
  if (a.axis === 'row') {
    for (const i of linesOf(state, 'row', a.index)) {
      const row = cells[i]!;
      const n = row.length;
      cells[i] = row.map((_, x) => row[(((x - a.delta) % n) + n) % n]!);
    }
  } else {
    const n = state.height;
    const col = cells.map((row) => row[a.index]!);
    for (let y = 0; y < n; y++) cells[y]![a.index] = col[(((y - a.delta) % n) + n) % n]!;
  }
  return { ...state, cells };
}

/** Walker priority: straight, right, left, back. Stays put if nothing is open. */
export function stepWalker(state: GameState): GameState {
  const { x, y } = positionOf(state, state.walker.room);
  const f = state.walker.facing;
  for (const d of [f, turnRight(f), turnLeft(f), opposite(f)]) {
    if (canPass(state, x, y, d)) {
      const room = roomAt(state, x + DX[d], y + DY[d])!;
      return { ...state, walker: { room, facing: d } };
    }
  }
  return state;
}

function resolve(state: GameState): GameState {
  const room = state.rooms[state.walker.room]!;
  let next = state;
  if (room.fragment && !state.fragmentCollected) next = { ...next, fragmentCollected: true };
  if (room.exit) next = { ...next, status: 'won' };
  // TODO(act 3): Shade step + nightmare rooms -> status 'lost'.
  return next;
}

/** Everything that happened in one turn, so the view can animate it step by step. */
export interface TurnResult {
  readonly action: Action;
  readonly before: GameState;
  /** After the slide, before the walker steps. Equal to `before` for a wait. */
  readonly afterShift: GameState;
  readonly after: GameState;
  /** Direction the walker stepped, or null if it stayed put. */
  readonly walkerStep: Dir | null;
  readonly collectedFragment: boolean;
}

/**
 * One full turn: player action, then walker step, then resolution.
 * Returns null if the action is illegal (locked line, game over).
 */
export function playTurn(state: GameState, action: Action): TurnResult | null {
  if (state.status !== 'playing') return null;
  const afterShift = action.type === 'shift' ? shift(state, action) : state;
  if (afterShift === null) return null;
  const stepped = stepWalker(afterShift);
  const after = { ...resolve(stepped), turn: state.turn + 1 };
  return {
    action,
    before: state,
    afterShift,
    after,
    walkerStep: stepped.walker.room !== afterShift.walker.room ? stepped.walker.facing : null,
    collectedFragment: after.fragmentCollected && !state.fragmentCollected,
  };
}

export function applyAction(state: GameState, action: Action): GameState | null {
  return playTurn(state, action)?.after ?? null;
}

/** Every action legal in this state: all unlocked slides, plus wait. */
export function legalActions(state: GameState): Action[] {
  if (state.status !== 'playing') return [];
  const actions: Action[] = [];
  for (const [axis, size] of [
    ['row', state.height],
    ['col', state.width],
  ] as const) {
    for (let index = 0; index < size; index++) {
      if (isLineLocked(state, axis, index)) continue;
      actions.push({ type: 'shift', axis, index, delta: 1 }, { type: 'shift', axis, index, delta: -1 });
    }
  }
  actions.push({ type: 'wait' });
  return actions;
}
