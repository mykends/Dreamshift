// The story. Pure data and rules, no Phaser. The shard lines themselves live on
// the recipes (`memory`); everything around them lives here. DESIGN.md, "Story".
//
// The dreamer stopped answering an older sibling's Sunday calls. Tonight they
// dread the call they should make. The house is the dreamer's mind and the Shade
// is their shadow. It has been carrying their phone all along.
import type { Room, RoomId } from './logic';

/**
 * The time on the nightstand clock as each dream begins, one per dream.
 * Waking Hour is at seven: the time the Sunday calls came (shard 5).
 */
export const NIGHT_CLOCK: readonly string[] = [
  '1:12', '1:40', '2:05', '2:31', '2:58',
  '3:22', '3:47', '4:13', '4:38', '5:02',
  '5:29', '5:51', '6:20', '6:58', '7:00',
];

/**
 * One line after each act. Part i belongs to that act's dream i and only shows
 * once its shard is collected; until then it shows torn.
 */
export const INTERLUDES: readonly (readonly string[])[] = [
  ['You had', 'someone', 'who always', 'called', 'first.'],
  ['You stopped', 'picking up,', 'and then', 'you didn\'t know', 'how to start.'],
  ['The thing in the house', 'is the part of you', 'that still', 'wants', 'to call.'],
];

/** After the last dream. `awake` needs every shard; otherwise the house comes back. */
export const ENDING = {
  dreaming: ['You wake at seven. The phone buzzes, face down.', '1 missed call.', 'You\'ll dream the house again tonight.'],
  awake: ['You wake at seven and turn the phone over.', 'It rings once. Someone picks up.'],
} as const;

/**
 * A memory you missed: you can see its shape but not read it. Words of four or
 * more letters become blanks of the same length; short words and punctuation stay.
 */
export function tear(line: string): string {
  return line.replace(/[A-Za-z']+/g, (w) => (w.replace(/'/g, '').length >= 4 ? '_'.repeat(w.length) : w));
}

/** The act's line, with the parts whose shard you don't have torn. */
export function interludeLine(act: number, collected: readonly boolean[]): string {
  const parts = INTERLUDES[act] ?? [];
  return parts.map((p, i) => (collected[i] ? p : tear(p))).join(' ');
}

/**
 * Which room holds the phone tonight. One per dream, never the room you start
 * in, the waking door, the shard, the key or the Shade's lair. Depends only on
 * the board and the seed, so a replay puts it in the same place.
 */
export function phoneRoom(rooms: readonly Room[], start: RoomId, seed: number): RoomId | undefined {
  const free = rooms.filter((r) => r.doors !== 0 && r.id !== start && !r.exit && !r.fragment && !r.key && !r.shade);
  if (!free.length) return undefined;
  return free[(seed * 7919) % free.length]!.id;
}
