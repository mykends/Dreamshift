import type { Action, GameState } from './types';
import { applyAction, legalActions } from './rules';

export interface SolveResult {
  /** Shortest winning sequence, or null if none was found within the limits. */
  readonly win: Action[] | null;
  /** Shortest winning sequence that also collects the fragment. */
  readonly winWithFragment: Action[] | null;
  readonly statesExplored: number;
  /** True if the whole reachable space was searched (so "null" really means impossible). */
  readonly exhaustive: boolean;
}

export interface SolveOptions {
  readonly maxDepth?: number;
  readonly maxStates?: number;
}

export function stateKey(s: GameState): string {
  return `${s.cells.map((r) => r.join(',')).join('/')}|${s.walker.room}:${s.walker.facing}|${s.fragmentCollected ? 1 : 0}`;
}

/** Breadth-first search over whole turns. Winning states are terminal. */
export function solve(initial: GameState, opts: SolveOptions = {}): SolveResult {
  const maxDepth = opts.maxDepth ?? 30;
  const maxStates = opts.maxStates ?? 1_500_000;
  const hasFragment = initial.rooms.some((r) => r.fragment);

  interface Node {
    state: GameState;
    parent: Node | null;
    action: Action | null;
    depth: number;
  }
  const path = (n: Node): Action[] => {
    const out: Action[] = [];
    for (let c: Node | null = n; c?.action; c = c.parent) out.push(c.action);
    return out.reverse();
  };

  const seen = new Set<string>([stateKey(initial)]);
  let frontier: Node[] = [{ state: initial, parent: null, action: null, depth: 0 }];
  let win: Action[] | null = null;
  let winWithFragment: Action[] | null = null;
  let truncated = false;

  while (frontier.length > 0) {
    const next: Node[] = [];
    for (const node of frontier) {
      if (node.depth >= maxDepth) {
        truncated = true;
        continue;
      }
      for (const action of legalActions(node.state)) {
        const s = applyAction(node.state, action);
        if (!s) continue;
        const key = stateKey(s);
        if (seen.has(key)) continue;
        seen.add(key);
        const child: Node = { state: s, parent: node, action, depth: node.depth + 1 };
        if (s.status === 'won') {
          win ??= path(child);
          if (s.fragmentCollected) winWithFragment ??= path(child);
          if (win && (winWithFragment || !hasFragment)) {
            return { win, winWithFragment, statesExplored: seen.size, exhaustive: false };
          }
          continue;
        }
        if (s.status === 'playing') next.push(child);
      }
      if (seen.size > maxStates) {
        return { win, winWithFragment, statesExplored: seen.size, exhaustive: false };
      }
    }
    frontier = next;
  }
  return { win, winWithFragment, statesExplored: seen.size, exhaustive: !truncated };
}

/** Compact move notation: R0→ (row 0 right), C2↑ (column 2 up), · (wait). */
export function formatAction(a: Action): string {
  if (a.type === 'wait') return '·';
  return a.axis === 'row'
    ? `R${a.index}${a.delta > 0 ? '→' : '←'}`
    : `C${a.index}${a.delta > 0 ? '↓' : '↑'}`;
}
