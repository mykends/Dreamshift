import { describe, expect, it } from 'vitest';
import { E, N, S, W, applyAction, parseLevel, positionOf, Session, LevelError, solve } from './index';
import type { Action, LevelFile } from './index';
import { LEVELS, hasFragment } from '../levels';

const lvl = (grid: string[], walkerFacing: LevelFile['walkerFacing'] = 'E'): LevelFile => ({
  name: 'test',
  walkerFacing,
  grid,
});
const wait: Action = { type: 'wait' };
const play = (state: ReturnType<typeof parseLevel>, actions: Action[]) =>
  actions.reduce((s, a) => {
    const next = applyAction(s, a);
    if (!next) throw new Error(`illegal action ${JSON.stringify(a)}`);
    return next;
  }, state);

describe('parseLevel', () => {
  it('rejects levels without walker or exit', () => {
    expect(() => parseLevel(lvl(['EW EWX']))).toThrow(LevelError);
    expect(() => parseLevel(lvl(['E@ W']))).toThrow(LevelError);
  });
  it('rejects ragged rows and bad tokens', () => {
    expect(() => parseLevel(lvl(['E@ WX', 'NS']))).toThrow(LevelError);
    expect(() => parseLevel(lvl(['E@ Q WX']))).toThrow(LevelError);
  });
});

describe('walker', () => {
  it('only passes through matching doors', () => {
    const s = parseLevel(lvl(['E@ NS WX']));
    expect(play(s, [wait]).walker.room).toBe(s.walker.room); // E -> NS: no match
  });

  it('prefers straight, then right, then left, then back', () => {
    // Walker in a cross room facing N; N, E, W, S neighbours all connect.
    const s = parseLevel(lvl(['-  NS  -', 'EW NESW@ EW', '-  NS  WX'], 'N'));
    const pos = (st: typeof s) => positionOf(st, st.walker.room);
    expect(pos(play(s, [wait]))).toEqual({ x: 1, y: 0 });
    expect(play(s, [wait]).walker.facing).toBe(N);

    const noNorth = parseLevel(lvl(['-  -  -', 'EW NESW@ EW', '-  NS  WX'], 'N'));
    expect(pos(play(noNorth, [wait]))).toEqual({ x: 2, y: 1 });
    expect(play(noNorth, [wait]).walker.facing).toBe(E);

    const onlyLeftBack = parseLevel(lvl(['-  -  -', 'EW NESW@ -', '-  NS  WX'], 'N'));
    expect(play(onlyLeftBack, [wait]).walker.facing).toBe(W);

    const onlyBack = parseLevel(lvl(['-  -  -', '- NESW@ -', '-  NS  WX'], 'N'));
    expect(play(onlyBack, [wait]).walker.facing).toBe(S);
  });

  it('treats the grid edge as a wall', () => {
    const s = parseLevel(lvl(['W@ WX'], 'W'));
    expect(play(s, [wait]).walker.room).toBe(s.walker.room);
  });
});

describe('shifting', () => {
  it('wraps rows and carries the walker', () => {
    const s = parseLevel(lvl(['E@ - -', '- - WX']));
    const next = play(s, [{ type: 'shift', axis: 'row', index: 0, delta: -1 }]);
    expect(positionOf(next, s.walker.room)).toEqual({ x: 2, y: 0 }); // wrapped left edge -> right
  });

  it('refuses to slide a line containing an anchored room', () => {
    const s = parseLevel(lvl(['E@ -* -', '- - WX']));
    expect(applyAction(s, { type: 'shift', axis: 'row', index: 0, delta: 1 })).toBeNull();
    expect(applyAction(s, { type: 'shift', axis: 'col', index: 1, delta: 1 })).toBeNull();
    expect(applyAction(s, { type: 'shift', axis: 'col', index: 0, delta: 1 })).not.toBeNull();
  });
});

describe('win, fragment, session', () => {
  it('collects the fragment on the way and wins at the waking door', () => {
    const s = parseLevel(lvl(['E@ EWm WX']));
    const end = play(s, [wait, wait]);
    expect(end.fragmentCollected).toBe(true);
    expect(end.status).toBe('won');
    expect(applyAction(end, wait)).toBeNull();
  });

  it('undoes and restarts', () => {
    const session = new Session(parseLevel(lvl(['E@ EW WX'])));
    session.act(wait);
    session.act(wait);
    expect(session.state.status).toBe('won');
    expect(session.undo()).toBe(true);
    expect(session.state.status).toBe('playing');
    session.restart();
    expect(session.state.turn).toBe(0);
    expect(session.canUndo).toBe(false);
  });
});

describe('shipped levels', () => {
  it('all parse', () => {
    for (const level of LEVELS) expect(() => parseLevel(level)).not.toThrow();
  });
  it('level 1 solves by sliding the middle column down', () => {
    const s = parseLevel(LEVELS[0]!);
    expect(play(s, [{ type: 'shift', axis: 'col', index: 1, delta: 1 }, wait]).status).toBe('won');
  });
  it('level 2 solves by carrying the walker down two rows', () => {
    const s = parseLevel(LEVELS[1]!);
    const down = { type: 'shift', axis: 'col', index: 0, delta: 1 } as const;
    expect(play(s, [down, down, wait, wait]).status).toBe('won');
  });
  it('are all solvable, with a reachable fragment that costs a detour', () => {
    for (const level of LEVELS) {
      const r = solve(parseLevel(level));
      expect(r.win, `${level.name} unsolvable`).not.toBeNull();
      if (hasFragment(level)) {
        expect(r.winWithFragment, `${level.name} fragment unreachable`).not.toBeNull();
        expect(r.winWithFragment!.length, `${level.name} fragment on shortest route`).toBeGreaterThan(r.win!.length);
      }
    }
  }, 30_000);
});
