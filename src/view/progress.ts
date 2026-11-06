// Per-player progress, stored in this browser only. Every access is guarded:
// storage can be blocked (private windows, itch iframes with strict settings).
const KEY = 'dreamshift.progress.v1';

export interface Progress {
  completed: string[];
  fragments: string[];
  /** The seed each dream is on, until you wake from it. Keyed by recipe id. */
  seeds: Record<string, number>;
}

export function loadProgress(): Progress {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<Progress>;
      return { completed: p.completed ?? [], fragments: p.fragments ?? [], seeds: p.seeds ?? {} };
    }
  } catch {
    /* storage unavailable: play without saving */
  }
  return { completed: [], fragments: [], seeds: {} };
}

function save(p: Progress): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* ignore */
  }
}

export function recordWin(level: string, gotFragment: boolean): Progress {
  const p = loadProgress();
  if (!p.completed.includes(level)) p.completed.push(level);
  if (gotFragment && !p.fragments.includes(level)) p.fragments.push(level);
  save(p);
  return p;
}

/** ?seed=N in the URL: every dream uses seed N (for sharing and testing). */
export function urlSeed(): number | null {
  const v = new URLSearchParams(location.search).get('seed');
  return v !== null && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null;
}

/** The seed this dream is on; rolls a new one if it has none. */
export function seedFor(dreamId: string, roll: () => number): number {
  return urlSeed() ?? loadProgress().seeds[dreamId] ?? roll();
}

export function setSeed(dreamId: string, seed: number): void {
  const p = loadProgress();
  p.seeds[dreamId] = seed;
  save(p);
}

/** After waking: the next visit to this dream is a new arrangement. */
export function clearSeed(dreamId: string): void {
  const p = loadProgress();
  delete p.seeds[dreamId];
  save(p);
}

/** Playtest helper: add ?unlock to the URL to open every level. */
export const unlockAll = (): boolean => new URLSearchParams(location.search).has('unlock');
