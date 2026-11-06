import { describe, expect, it } from 'vitest';
import { parseLevel, type Perspective } from '../logic';
import { DREAM_COUNT, SEED_MAX, SEED_MIN, dreamAt } from '../procgen';
import { ROOM_COLS, ROOM_ROWS, layoutRoom } from './layout';

const PERSPECTIVES: Perspective[] = ['side', 'top', 'flipped'];
const ALL_DOORS = parseLevel({ name: 't', grid: ['NESW@ NESWX'] }).rooms[0]!;

describe('room layouts', () => {
  for (const p of PERSPECTIVES) {
    it(`${p}: an east door lines up with a west door, a north hatch with a south one`, () => {
      const l = layoutRoom(ALL_DOORS, p, 1);
      const east = l.tiles.map((row) => row[ROOM_COLS - 1] !== '#');
      const west = l.tiles.map((row) => row[0] !== '#');
      expect(east).toEqual(west);
      expect(east.some(Boolean)).toBe(true);
      const north = l.tiles[0]!.map((t) => t !== '#');
      const south = l.tiles[ROOM_ROWS - 1]!.map((t) => t !== '#');
      expect(north).toEqual(south);
      expect(north.some(Boolean)).toBe(true);
    });
  }

  it('exits and fragments never sit inside a wall', () => {
    for (let i = 0; i < DREAM_COUNT; i++) {
      for (let seed = SEED_MIN; seed <= SEED_MAX; seed += 97) {
        const dream = dreamAt(i, seed).level;
        const s = parseLevel(dream);
        for (const room of s.rooms) {
          const l = layoutRoom(room, dream.perspective ?? 'side', seed);
          if (l.exit) expect(l.tiles[l.exit.y]![l.exit.x]).not.toBe('#');
          if (l.fragment) expect(l.tiles[Math.floor(l.fragment.y)]![Math.floor(l.fragment.x)]).not.toBe('#');
        }
      }
    }
  }, 60_000);

  // Top-down rooms get random furniture. For every door combination and many
  // furniture seeds, every doorway, the waking door and the fragment must stay
  // connected by floor.
  it('top-down furniture never cuts a room in two', () => {
    const tokens = ['N', 'E', 'S', 'W', 'NE', 'NS', 'NW', 'ES', 'EW', 'SW', 'NES', 'NEW', 'NSW', 'ESW', 'NESW'];
    for (const doors of tokens) {
      for (const marker of ['', 'X', 'm']) {
        const room = parseLevel({ name: 't', grid: [`${doors}${marker}@ NX`] }).rooms[0]!;
        for (let seed = 1; seed <= 400; seed++) {
          const l = layoutRoom(room, 'top', seed);
          const free = (x: number, y: number) => l.tiles[y]?.[x] === '.';
          const goals: [number, number][] = [];
          l.tiles.forEach((row, y) => row.forEach((t, x) => {
            const edge = x === 0 || y === 0 || x === ROOM_COLS - 1 || y === ROOM_ROWS - 1;
            if (edge && t === '.') goals.push([x, y]);
          }));
          if (l.exit) goals.push([l.exit.x, l.exit.y]);
          if (l.fragment) goals.push([l.fragment.x, l.fragment.y]);
          const seen = new Set<string>();
          const stack = [goals[0]!];
          while (stack.length) {
            const [x, y] = stack.pop()!;
            const k = `${x},${y}`;
            if (seen.has(k) || !free(x, y)) continue;
            seen.add(k);
            stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
          }
          for (const [x, y] of goals) expect(seen.has(`${x},${y}`), `${doors}${marker} seed ${seed}: (${x},${y}) cut off`).toBe(true);
        }
      }
    }
  }, 60_000);
});
