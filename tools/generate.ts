// Level idea generator: random layouts, filtered by the solver.
// It proposes raw material; a human still picks, edits and names the level.
//
// npm run gen -- --w 4 --h 4 --min 5 --max 9 --anchors 1 --empty 0.25 --count 5 --seed 7 --pin-ends 1
import { formatAction, parseLevel, solve, type LevelFile } from '../src/logic';

const args = new Map<string, string>();
for (let i = 2; i < process.argv.length; i += 2) args.set(process.argv[i]!.replace(/^--/, ''), process.argv[i + 1]!);
const num = (k: string, d: number) => (args.has(k) ? Number(args.get(k)) : d);

const W = num('w', 4);
const H = num('h', 4);
const MIN = num('min', 5);
const MAX = num('max', 10);
const ANCHORS = num('anchors', 0);
const EMPTY = num('empty', 0.25);
const COUNT = num('count', 3);
const MIN_SHIFTS = num('shifts', 2);
const DETOUR = num('detour', 2);
const TRIES = num('tries', 4000);
/** Anchor the walker's start room and the waking door so the player can't just carry one to the other. */
const PIN_ENDS = args.get('pin-ends') === '1';
const STATE_CAP = num('cap', 80_000);
let seed = num('seed', Date.now() % 100000);

const rand = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!;

// Biased toward 2-door pieces: they make readable corridors.
const PIECES = ['EW', 'EW', 'NS', 'NS', 'NE', 'ES', 'SW', 'NW', 'NE', 'ES', 'SW', 'NW', 'NES', 'ESW', 'NSW', 'NEW', 'NESW'];

function candidate(): LevelFile {
  const cells: string[][] = Array.from({ length: H }, () =>
    Array.from({ length: W }, () => (rand() < EMPTY ? '-' : pick(PIECES))),
  );
  const filled: [number, number][] = [];
  cells.forEach((row, y) => row.forEach((c, x) => c !== '-' && filled.push([x, y])));
  if (filled.length < 4) return candidate();
  const take = () => filled.splice(Math.floor(rand() * filled.length), 1)[0]!;
  const [wx, wy] = take();
  const [ex, ey] = take();
  const [fx, fy] = take();
  const walkerDoors = cells[wy]![wx]!;
  cells[wy]![wx] += PIN_ENDS ? '@*' : '@';
  cells[ey]![ex] += PIN_ENDS ? 'X*' : 'X';
  cells[fy]![fx] += 'm';
  for (let i = 0; i < ANCHORS && filled.length; i++) {
    const [ax, ay] = take();
    cells[ay]![ax] += '*';
  }
  const pad = Math.max(...cells.flat().map((c) => c.length)) + 1;
  return {
    name: `gen-${seed}`,
    walkerFacing: pick(walkerDoors.split('') as LevelFile['walkerFacing'][]),
    grid: cells.map((row) => row.map((c) => c.padEnd(pad)).join('').trimEnd()),
  };
}

let found = 0;
for (let t = 0; t < TRIES && found < COUNT; t++) {
  const level = candidate();
  const state = parseLevel(level);
  const r = solve(state, { maxStates: STATE_CAP, maxDepth: MAX + DETOUR + 2 });
  if (!r.win || !r.winWithFragment) continue;
  const shifts = r.win.filter((a) => a.type === 'shift').length;
  if (r.win.length < MIN || r.win.length > MAX || shifts < MIN_SHIFTS) continue;
  if (r.winWithFragment.length - r.win.length < DETOUR) continue;
  found++;
  console.log(`\n// win ${r.win.length}: ${r.win.map(formatAction).join(' ')}`);
  console.log(`// fragment ${r.winWithFragment.length}: ${r.winWithFragment.map(formatAction).join(' ')}`);
  console.log(JSON.stringify(level, null, 2));
}
if (found < COUNT) console.error(`\nOnly found ${found}/${COUNT}. Loosen the limits or raise --tries.`);
