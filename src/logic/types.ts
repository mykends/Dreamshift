// Pure game logic types. Nothing in src/logic may import Phaser.

/** 0 = North, 1 = East, 2 = South, 3 = West. Turning right is +1 mod 4. */
export type Dir = 0 | 1 | 2 | 3;

export const N: Dir = 0;
export const E: Dir = 1;
export const S: Dir = 2;
export const W: Dir = 3;

export const DX = [0, 1, 0, -1] as const;
export const DY = [-1, 0, 1, 0] as const;

export const turnRight = (d: Dir): Dir => ((d + 1) % 4) as Dir;
export const turnLeft = (d: Dir): Dir => ((d + 3) % 4) as Dir;
export const opposite = (d: Dir): Dir => ((d + 2) % 4) as Dir;

/** Bitmask of doors: bit d set means the room has a door on side d. */
export type Doors = number;
export const hasDoor = (doors: Doors, d: Dir): boolean => (doors & (1 << d)) !== 0;

export type RoomId = number;

export interface Room {
  readonly id: RoomId;
  readonly doors: Doors;
  /** Locks its whole row and column: neither can slide. */
  readonly anchored: boolean;
  /** The waking door. Reaching it wins the level. */
  readonly exit: boolean;
  /** Holds this level's memory fragment (until collected). */
  readonly fragment: boolean;
  /** Free-roam: the Shade (the nightmare) starts in this room. */
  readonly shade?: boolean;
  /** Doors you can come in through but never leave by: a drop with no ladder back. Also set in `doors`. */
  readonly inOnly?: Doors;
  /** The key to the waking door. While a dream has a key, the door is locked until you've held it. */
  readonly key?: boolean;
  /** A lit room. The Shade can't enter it. */
  readonly lamp?: boolean;
  /** Rooms with the same number are joined by a doorway, wherever they are. */
  readonly portal?: number;
}

/**
 * Entities live in rooms, not cells. Sliding permutes cells, so anything in a
 * moved room rides along for free.
 */
export interface Walker {
  readonly room: RoomId;
  readonly facing: Dir;
}

export type Status = 'playing' | 'won' | 'lost';

export interface GameState {
  readonly width: number;
  readonly height: number;
  /** cells[y][x] = id of the room currently at that cell. */
  readonly cells: readonly (readonly RoomId[])[];
  readonly rooms: readonly Room[]; // indexed by RoomId
  readonly walker: Walker;
  readonly fragmentCollected: boolean;
  readonly status: Status;
  readonly turn: number;
  /** Only lines on this axis can slide (e.g. a hall where only the floors move). */
  readonly slides?: Axis;
  /** Groups of rows that always slide together. */
  readonly linked?: readonly (readonly number[])[];
}

export type Axis = 'row' | 'col';

/** Slide a whole row or column one step. +1 = right/down, -1 = left/up. Wraps. */
export interface ShiftAction {
  readonly type: 'shift';
  readonly axis: Axis;
  readonly index: number;
  readonly delta: 1 | -1;
}

export interface WaitAction {
  readonly type: 'wait';
}

export type Action = ShiftAction | WaitAction;
