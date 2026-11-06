// Level solver.
//   npm run solve                      every dream on seed 1, then the turn-based levels
//   npm run solve -- dream 7 417       dream 7 on seed 417 (prints the board)
//   npm run solve -- carried           levels whose name contains "carried"
//   npm run solve -- path/to/draft.json  a level file that isn't registered yet
import { readFileSync } from 'node:fs';
import { formatAction, formatFreeStep, parseLevel, solve, solveFree, type LevelFile } from '../src/logic';
import { LEVELS } from '../src/levels';
import { DREAM_COUNT, dreamAt } from '../src/procgen';

let arg = process.argv[2];
let levels: LevelFile[];
if (arg === 'dream') {
  const d = dreamAt(Number(process.argv[3] ?? 1) - 1, Number(process.argv[4] ?? 1));
  console.log(`dream ${d.recipe.name}, seed ${d.seed}: par ${d.par}, with fragment ${d.fragPar}`);
  console.log(d.level.grid.join('\n'));
  levels = [d.level];
  arg = undefined;
} else if (arg?.endsWith('.json')) {
  levels = [JSON.parse(readFileSync(arg, 'utf8'))];
} else {
  levels = [...Array.from({ length: DREAM_COUNT }, (_, i) => dreamAt(i, 1).level), ...LEVELS];
}
const filter = arg?.toLowerCase();
let failed = false;

levels.forEach((level, i) => {
  if (filter && !arg?.endsWith('.json') && !level.name.toLowerCase().includes(filter)) return;
  const state = parseLevel(level);
  if (level.perspective) {
    // Free-roam dream: walking is free, count the shifts.
    const t0 = performance.now();
    const r = solveFree(state);
    const ms = Math.round(performance.now() - t0);
    const hasFrag = state.rooms.some((room) => room.fragment);
    const fmt = (steps: typeof r.win) => (steps ? `${steps.length} shifts  ${steps.map(formatFreeStep).join(', ')}` : 'NOT FOUND');
    console.log(`\n[dream] ${level.name}  (${state.width}×${state.height}, ${level.perspective})`);
    console.log(`   wake:     ${fmt(r.win)}`);
    if (hasFrag) console.log(`   fragment: ${fmt(r.winWithFragment)}`);
    console.log(`   searched ${r.statesExplored.toLocaleString()} arrangements in ${ms} ms`);
    if (r.win?.length === 0) console.log('   ⚠ no shift needed: you can just walk to the exit');
    if (hasFrag && r.win && r.winWithFragment && r.winWithFragment.length === r.win.length) console.log('   ⚠ fragment costs no extra shift');
    if (!r.win || (hasFrag && !r.winWithFragment)) failed = true;
    return;
  }
  const t0 = performance.now();
  const r = solve(state);
  const ms = Math.round(performance.now() - t0);
  const hasFragment = state.rooms.some((room) => room.fragment);
  const fmt = (moves: typeof r.win) => (moves ? `${moves.length} moves  ${moves.map(formatAction).join(' ')}` : 'NOT FOUND');

  console.log(`\n${i + 1}. ${level.name}  (${state.width}×${state.height})`);
  console.log(`   win:      ${fmt(r.win)}`);
  if (hasFragment) console.log(`   fragment: ${fmt(r.winWithFragment)}`);
  console.log(`   searched ${r.statesExplored.toLocaleString()} states in ${ms} ms${r.exhaustive ? ' (exhaustive)' : ''}`);

  const warnings: string[] = [];
  if (!r.win) warnings.push(r.exhaustive ? 'UNSOLVABLE' : 'no solution within search limits');
  if (r.win && r.win.every((a) => a.type === 'wait')) warnings.push('solvable by only waiting');
  if (hasFragment && !r.winWithFragment) warnings.push('fragment unreachable');
  if (r.win && r.winWithFragment && r.winWithFragment.length === r.win.length) {
    warnings.push('fragment is on the shortest route (should cost a detour)');
  }
  for (const w of warnings) console.log(`   ⚠ ${w}`);
  if (!r.win || (hasFragment && !r.winWithFragment)) failed = true;
});

process.exit(failed ? 1 : 0);
