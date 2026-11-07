// Dev tool: how often each dream's generator passes the solver, and how many
// distinct boards it can make.  npm run measure -- [dream ids...] [--n 4000]
import { RECIPES } from '../src/procgen/recipes';
import { buildDream, evaluate, gridKey } from '../src/procgen/generate';

const args = process.argv.slice(2);
const n = Number(args[args.indexOf('--n') + 1] || 4000);
const only = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--n');
for (const r of RECIPES) {
  if (only.length ? !only.includes(r.id) : !r.pattern) continue;
  const reasons = new Map<string, number>();
  const ok = new Set<string>();
  const pars = new Map<string, number>();
  const t0 = performance.now();
  for (let a = 0; a < n; a++) {
    const level = buildDream(r, 1 + (a % 1000), Math.floor(a / 1000));
    if (a % 50000 === 49999) console.log(`   ${a + 1} tries: ${ok.size} unique`);
    const v = evaluate(r, level);
    const why = v.ok ? 'ok' : v.reason;
    reasons.set(why, (reasons.get(why) ?? 0) + 1);
    if (v.ok) {
      ok.add(gridKey(level));
      const k = `${v.par}+${v.fragPar - v.par}`;
      pars.set(k, (pars.get(k) ?? 0) + 1);
    }
  }
  const ms = (performance.now() - t0) / n;
  console.log(`${r.id.padEnd(18)} accepted ${(((reasons.get('ok') ?? 0) / n) * 100).toFixed(1)}%  unique ${ok.size}  ${ms.toFixed(2)} ms/try`);
  console.log(`   par+detour: ${[...pars].sort().map(([k, v]) => `${k}:${v}`).join(' ')}`);
  console.log(`   rejects: ${[...reasons].filter(([k]) => k !== 'ok').sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ')}`);
}
