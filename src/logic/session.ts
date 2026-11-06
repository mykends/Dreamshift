import type { Action, GameState } from './types';
import { playTurn, type TurnResult } from './rules';

/** Wraps a level with unlimited undo and restart. States are immutable, so history is a stack. */
export class Session {
  private history: GameState[] = [];
  private current: GameState;

  constructor(readonly initial: GameState) {
    this.current = initial;
  }

  get state(): GameState {
    return this.current;
  }

  get canUndo(): boolean {
    return this.history.length > 0;
  }

  /** Applies the action and returns what happened, or null if it was illegal. */
  act(action: Action): TurnResult | null {
    const result = playTurn(this.current, action);
    if (result === null) return null;
    this.history.push(this.current);
    this.current = result.after;
    return result;
  }

  /** Undo works after a loss too: that is the "rewind" in the lose flow. */
  undo(): boolean {
    const prev = this.history.pop();
    if (!prev) return false;
    this.current = prev;
    return true;
  }

  restart(): void {
    this.history = [];
    this.current = this.initial;
  }
}
