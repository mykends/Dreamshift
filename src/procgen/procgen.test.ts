import { describe, expect, it } from 'vitest';
import { parseLevel, positionOf, reachableRooms } from '../logic';
import { buildDream, evaluate, gridKey } from './generate';
import { checksum, type SeedManifest } from './manifest';
import { DREAM_COUNT, RECIPES, SEED_MAX, SEED_MIN, dreamAt, normalizeSeed } from '.';
import seeds from './seeds.json';

const manifest = seeds as SeedManifest;
const ALL_SEEDS = Array.from({ length: SEED_MAX - SEED_MIN + 1 }, (_, i) => SEED_MIN + i);

describe('procedural dreams', () => {
  it('has 15 dreams with unique ids, all on a board that fits the screen (wide ones scroll sideways)', () => {
    expect(DREAM_COUNT).toBe(15);
    expect(new Set(RECIPES.map((r) => r.id)).size).toBe(15);
    for (const r of RECIPES) if (!r.pattern) expect(r.w * 80 <= 480 && r.h * 64 <= 270 - 52, r.id).toBe(true);
  });

  it('seeds.json covers seeds 1..1000 of every dream', () => {
    expect(manifest.seeds).toEqual([SEED_MIN, SEED_MAX]);
    for (const r of RECIPES) {
      const e = manifest.dreams[r.id];
      expect(e, r.id).toBeDefined();
      expect(e!.attempts).toHaveLength(ALL_SEEDS.length);
      expect(e!.par).toHaveLength(ALL_SEEDS.length);
      expect(e!.frag).toHaveLength(ALL_SEEDS.length);
    }
  });

  // Cheap check on all 15,000: the generator still builds exactly the boards the
  // solver verified (no solving here; `npm run seeds:check` re-solves them all).
  it('every stored seed rebuilds the verified board, and no two seeds of a dream share a board', () => {
    for (const r of RECIPES) {
      const e = manifest.dreams[r.id]!;
      const keys = ALL_SEEDS.map((seed, i) => gridKey(buildDream(r, seed, e.attempts[i]!)));
      expect(checksum(keys), `${r.id}: generator changed, run npm run seeds`).toBe(e.checksum);
      expect(new Set(keys).size, `${r.id}: duplicate boards`).toBe(keys.length);
    }
  }, 60_000);

  it('stored difficulty stays inside each dream\'s rules', () => {
    for (const r of RECIPES) {
      const e = manifest.dreams[r.id]!;
      ALL_SEEDS.forEach((seed, i) => {
        const par = Number(e.par[i]);
        const detour = Number(e.frag[i]) - par;
        expect(par >= r.par[0] && par <= r.par[1], `${r.id} seed ${seed} par ${par}`).toBe(true);
        expect(detour >= r.detour[0] && detour <= r.detour[1], `${r.id} seed ${seed} detour ${detour}`).toBe(true);
      });
    }
  });

  it('every board starts closed: the waking door, fragment and Shade are out of reach', () => {
    for (let d = 0; d < DREAM_COUNT; d++) {
      for (const seed of ALL_SEEDS) {
        const { level, recipe } = dreamAt(d, seed);
        const s = parseLevel(level);
        const reach = reachableRooms(s, s.walker.room);
        for (const room of s.rooms) {
          if (room.exit || room.fragment || room.shade) expect(reach.has(room.id), `${recipe.id} seed ${seed}`).toBe(false);
        }
        expect(s.rooms.some((r) => r.shade)).toBe(!!recipe.shade);
        if (recipe.shade) {
          const a = positionOf(s, s.walker.room);
          const b = positionOf(s, s.rooms.find((r) => r.shade)!.id);
          expect(a).not.toEqual(b);
        }
      }
    }
  }, 60_000);

  // A sample is re-solved here; the full 15,000 are re-solved by `npm run seeds:check`.
  it('re-solves a sample of seeds and gets the stored par', () => {
    for (const r of RECIPES) {
      const e = manifest.dreams[r.id]!;
      for (const seed of [1, 2, 500, 999, 1000]) {
        const i = seed - SEED_MIN;
        const v = evaluate(r, buildDream(r, seed, e.attempts[i]!));
        expect(v.ok, `${r.id} seed ${seed}`).toBe(true);
        if (v.ok) expect([v.par, v.fragPar]).toEqual([Number(e.par[i]), Number(e.frag[i])]);
      }
    }
  }, 60_000);

  it('the same seed always gives the same dream; any number maps into 1..1000', () => {
    expect(gridKey(dreamAt(6, 417).level)).toBe(gridKey(dreamAt(6, 417).level));
    expect(gridKey(dreamAt(6, 417).level)).not.toBe(gridKey(dreamAt(6, 418).level));
    expect(normalizeSeed(1)).toBe(1);
    expect(normalizeSeed(1000)).toBe(1000);
    expect(normalizeSeed(1001)).toBe(1);
    expect(normalizeSeed(0)).toBe(1000);
    expect(normalizeSeed(-5)).toBe(995);
    expect(normalizeSeed(Number.NaN)).toBe(1);
  });
});
