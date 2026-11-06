import { describe, expect, it } from 'vitest';
import { findPath } from './path';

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
