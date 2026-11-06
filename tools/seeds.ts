// Build or verify seeds.json: seeds 1..1000 for every dream.
//
//   npm run seeds                   build every dream (parallel, ~10 min)
//   npm run seeds -- long-hall      rebuild one dream, keep the rest
//   npm run seeds:check             re-verify every stored seed with the solver
//
// Build: for each (dream, seed) find the first candidate the solver accepts
// (src/procgen/generate.ts). Then, in seed order, any board identical to an
// earlier seed's board is replaced by searching on, so all 1000 are unique.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { RECIPES, SEED_MAX, SEED_MIN, type DreamRecipe } from '../src/procgen/recipes';
import { buildDream, evaluate, gridKey, searchDream } from '../src/procgen/generate';
import { checksum, type SeedManifest } from '../src/procgen/manifest';

const MANIFEST = fileURLToPath(new URL('../src/procgen/seeds.json', import.meta.url));
const MAX_ATTEMPTS = 500_000;

interface Task {
  mode: 'build' | 'check';
  dream: number;
  seed: number;
  attempt?: number;
}
interface Done {
  dream: number;
  seed: number;
  attempt: number;
  par: number;
  fragPar: number;
  key: string;
  error?: string;
  ms: number;
}

function runTask(t: Task): Done {
  const recipe = RECIPES[t.dream]!;
  const t0 = performance.now();
  if (t.mode === 'check') {
    const level = buildDream(recipe, t.seed, t.attempt!);
    const v = evaluate(recipe, level);
    return {
      dream: t.dream, seed: t.seed, attempt: t.attempt!, key: gridKey(level), ms: performance.now() - t0,
      par: v.ok ? v.par : -1, fragPar: v.ok ? v.fragPar : -1, error: v.ok ? undefined : v.reason,
    };
  }
  const r = searchDream(recipe, t.seed, { maxAttempts: MAX_ATTEMPTS });
  if (!r) return { dream: t.dream, seed: t.seed, attempt: -1, par: -1, fragPar: -1, key: '', error: 'no board found', ms: performance.now() - t0 };
  return { dream: t.dream, seed: t.seed, attempt: r.attempt, par: r.par, fragPar: r.fragPar, key: gridKey(r.level), ms: performance.now() - t0 };
}

if (!isMainThread) {
  parentPort!.on('message', (t: Task | null) => {
    if (t === null) process.exit(0);
    parentPort!.postMessage(runTask(t));
  });
} else {
  await main();
}

async function runAll(tasks: Task[], label: string): Promise<Done[]> {
  const threads = Math.max(1, Math.min(availableParallelism(), 16));
  const queue = [...tasks];
  const out: Done[] = [];
  const t0 = performance.now();
  let lastLog = 0;
  await Promise.all(
    Array.from({ length: threads }, () => new Promise<void>((resolve, reject) => {
      const w = new Worker(fileURLToPath(import.meta.url), { execArgv: ['--import', 'tsx'], workerData: null });
      const next = () => w.postMessage(queue.shift() ?? null);
      w.on('message', (d: Done) => {
        out.push(d);
        const now = performance.now();
        if (now - lastLog > 5000) {
          lastLog = now;
          console.log(`  ${label}: ${out.length}/${tasks.length}  (${((now - t0) / 1000).toFixed(0)} s)`);
        }
        next();
      });
      w.on('error', reject);
      w.on('exit', () => resolve());
      next();
    })),
  );
  void workerData;
  return out;
}

function stats(recipe: DreamRecipe, par: string, frag: string): string {
  const count = (s: string) => {
    const m = new Map<string, number>();
    for (const c of s) m.set(c, (m.get(c) ?? 0) + 1);
    return [...m].sort().map(([k, v]) => `${k}:${v}`).join(' ');
  };
  const detours = [...par].map((p, i) => String(Number(frag[i]) - Number(p))).join('');
  return `${recipe.id.padEnd(18)} wake in ${count(par).padEnd(16)} fragment detour ${count(detours)}`;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const check = args.includes('--check');
  const only = args.filter((a) => !a.startsWith('--'));
  const seeds = Array.from({ length: SEED_MAX - SEED_MIN + 1 }, (_, i) => SEED_MIN + i);

  if (check) {
    const m = JSON.parse(readFileSync(MANIFEST, 'utf8')) as SeedManifest;
    const tasks: Task[] = [];
    RECIPES.forEach((r, dream) => {
      if (only.length && !only.includes(r.id)) return;
      const entry = m.dreams[r.id];
      if (!entry) throw new Error(`seeds.json has no entry for ${r.id}`);
      seeds.forEach((seed, i) => tasks.push({ mode: 'check', dream, seed, attempt: entry.attempts[i]! }));
    });
    const done = await runAll(tasks, 'verifying');
    let bad = 0;
    RECIPES.forEach((r, dream) => {
      if (only.length && !only.includes(r.id)) return;
      const entry = m.dreams[r.id]!;
      const mine = done.filter((d) => d.dream === dream).sort((a, b) => a.seed - b.seed);
      const keys = new Set<string>();
      for (const d of mine) {
        const i = d.seed - SEED_MIN;
        const problem = d.error
          ?? (String(d.par) !== entry.par[i] ? `par ${d.par} but seeds.json says ${entry.par[i]}` : undefined)
          ?? (String(d.fragPar) !== entry.frag[i] ? `fragment ${d.fragPar} but seeds.json says ${entry.frag[i]}` : undefined)
          ?? (keys.has(d.key) ? 'duplicate board' : undefined);
        keys.add(d.key);
        if (problem) {
          bad++;
          if (bad <= 30) console.log(`  ✗ ${r.id} seed ${d.seed}: ${problem}`);
        }
      }
      const sum = checksum(mine.map((d) => d.key));
      if (sum !== entry.checksum) {
        bad++;
        console.log(`  ✗ ${r.id}: checksum ${sum} ≠ ${entry.checksum}`);
      }
      console.log(`${bad ? '✗' : '✓'} ${stats(r, entry.par, entry.frag)}`);
    });
    console.log(bad ? `\n${bad} problems` : `\nall ${tasks.length} seeds verified: solvable, within their dream's rules, unique`);
    process.exit(bad ? 1 : 0);
  }

  const m: SeedManifest = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : { seeds: [SEED_MIN, SEED_MAX], dreams: {} };
  const targets = RECIPES.map((r, i) => [r, i] as const).filter(([r]) => !only.length || only.includes(r.id));
  // Heaviest dreams first, so the slow ones don't finish last on one core.
  const tasks: Task[] = targets.slice().reverse().flatMap(([, dream]) => seeds.map((seed) => ({ mode: 'build' as const, dream, seed })));
  const t0 = performance.now();
  const done = await runAll(tasks, 'building');

  for (const [recipe, dream] of targets) {
    const mine = done.filter((d) => d.dream === dream).sort((a, b) => a.seed - b.seed);
    const failed = mine.filter((d) => d.error);
    if (failed.length) throw new Error(`${recipe.id}: no board for seeds ${failed.map((d) => d.seed).join(', ')}`);
    // Uniqueness, in seed order: a later seed never reuses an earlier seed's board.
    const keys = new Set<string>();
    let replaced = 0;
    for (const d of mine) {
      if (keys.has(d.key)) {
        const r = searchDream(recipe, d.seed, { from: d.attempt + 1, maxAttempts: MAX_ATTEMPTS, skip: (l) => keys.has(gridKey(l)) });
        if (!r) throw new Error(`${recipe.id} seed ${d.seed}: no unique board`);
        Object.assign(d, { attempt: r.attempt, par: r.par, fragPar: r.fragPar, key: gridKey(r.level) });
        replaced++;
      }
      keys.add(d.key);
    }
    const slowest = Math.max(...mine.map((d) => d.ms));
    m.dreams[recipe.id] = {
      attempts: mine.map((d) => d.attempt),
      par: mine.map((d) => d.par).join(''),
      frag: mine.map((d) => d.fragPar).join(''),
      checksum: checksum(mine.map((d) => d.key)),
    };
    console.log(`${stats(recipe, m.dreams[recipe.id]!.par, m.dreams[recipe.id]!.frag)}  (${replaced} duplicates replaced, slowest seed ${(slowest / 1000).toFixed(1)} s)`);
  }
  // Keep entries in play order; drop dreams that no longer exist.
  m.dreams = Object.fromEntries(RECIPES.filter((r) => m.dreams[r.id]).map((r) => [r.id, m.dreams[r.id]!]));
  writeFileSync(MANIFEST, JSON.stringify(m) + '\n');
  console.log(`\nwrote ${Object.keys(m.dreams).length} dreams × ${seeds.length} seeds in ${((performance.now() - t0) / 1000).toFixed(0)} s`);
}
