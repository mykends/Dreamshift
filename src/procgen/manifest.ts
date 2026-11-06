import { hash32, hashString } from './rng';

/**
 * seeds.json, written by `npm run seeds`. For each dream, per seed (index 0 = seed 1):
 *   attempts  which candidate the solver accepted
 *   par       fewest shifts to wake, one digit per seed
 *   frag      fewest shifts to wake with the fragment, one digit per seed
 *   checksum  hash of all 1000 boards, so a changed generator is caught by the tests
 */
export interface SeedManifest {
  seeds: number[];
  dreams: Record<string, { attempts: number[]; par: string; frag: string; checksum: string }>;
}

export function checksum(keys: readonly string[]): string {
  let h = 0;
  for (const k of keys) h = hash32(h, hashString(k));
  return h.toString(16).padStart(8, '0');
}
