// Procedural dreams: the game's entry point. Pure: no Phaser here.
import type { LevelFile } from '../logic';
import { buildDream, searchDream } from './generate';
import type { SeedManifest } from './manifest';
import { RECIPES, SEED_MAX, SEED_MIN, type DreamRecipe } from './recipes';
import seeds from './seeds.json';

export { RECIPES, SEED_MAX, SEED_MIN, type DreamRecipe };
export const DREAM_COUNT = RECIPES.length;

const MANIFEST = seeds as SeedManifest;

export interface Dream {
  readonly recipe: DreamRecipe;
  readonly seed: number;
  readonly level: LevelFile;
  /** Fewest shifts to wake / to wake with the fragment (from the solver). */
  readonly par: number;
  readonly fragPar: number;
}

/** Any number becomes a valid seed (1..1000). */
export function normalizeSeed(n: number): number {
  const span = SEED_MAX - SEED_MIN + 1;
  const i = Math.floor(Number.isFinite(n) ? n : SEED_MIN) - SEED_MIN;
  return SEED_MIN + (((i % span) + span) % span);
}

export function randomSeed(): number {
  return SEED_MIN + Math.floor(Math.random() * (SEED_MAX - SEED_MIN + 1));
}

/** The board for dream `index` (0-based) and `seed`. Instant: the solver ran ahead of time. */
export function dreamAt(index: number, seed: number): Dream {
  const recipe = RECIPES[index];
  if (!recipe) throw new Error(`no dream ${index}`);
  seed = normalizeSeed(seed);
  const entry = MANIFEST.dreams[recipe.id];
  const i = seed - SEED_MIN;
  if (entry && entry.attempts[i] !== undefined) {
    return { recipe, seed, level: buildDream(recipe, seed, entry.attempts[i]!), par: Number(entry.par[i]), fragPar: Number(entry.frag[i]) };
  }
  // seeds.json is missing this dream (e.g. a recipe changed and `npm run seeds` wasn't rerun): solve now.
  const r = searchDream(recipe, seed);
  if (!r) throw new Error(`${recipe.id}: no board for seed ${seed}`);
  return { recipe, seed, level: r.level, par: r.par, fragPar: r.fragPar };
}
