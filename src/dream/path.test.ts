import { describe, expect, it } from 'vitest';
import { findPath, findWeightedPath } from './path';

const grid = (rows: string[]) => ({
  w: rows[0]!.length,
  h: rows.length,
  blocked: (x: number, y: number) => rows[y]![x] === '#',
});

describe('findPath', () => {
  it('goes around walls through the gap', () => {
    const g = grid(['....', '###.', '....']);
    const p = findPath(g.w, g.h, g.blocked, { x: 0, y: 0 }, { x: 0, y: 2 })!;
    expect(p[0]).toEqual({ x: 0, y: 0 });
    expect(p.at(-1)).toEqual({ x: 0, y: 2 });
    expect(p).toContainEqual({ x: 3, y: 1 });
    expect(p.length).toBe(9);
  });
  it('returns null when sealed off', () => {
    const g = grid(['..#..', '..#..']);
    expect(findPath(g.w, g.h, g.blocked, { x: 0, y: 0 }, { x: 4, y: 0 })).toBeNull();
  });
});

describe('findWeightedPath', () => {
  it('goes round a wall when that is cheaper, and through it when it is not', () => {
    // a 5x3 grid with a wall down the middle column; the gap is at the bottom
    const wall = (x: number, y: number) => x === 2 && y < 2;
    const cost = (x: number, y: number) => (wall(x, y) ? 3 : 1);
    const round = findWeightedPath(5, 3, cost, { x: 0, y: 2 }, { x: 4, y: 2 })!;
    expect(round.some((p) => wall(p.x, p.y))).toBe(false);
    const through = findWeightedPath(5, 3, cost, { x: 0, y: 0 }, { x: 4, y: 0 })!;
    expect(through.some((p) => wall(p.x, p.y))).toBe(true); // 1 wall tile (cost 3) beats a 4-tile detour
  });

  it('never enters a tile that costs Infinity', () => {
    const cost = (x: number) => (x === 2 ? Infinity : 1);
    expect(findWeightedPath(5, 3, cost, { x: 0, y: 0 }, { x: 4, y: 0 })).toBeNull();
  });
});
