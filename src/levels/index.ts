import type { LevelFile } from '../logic';
import l01 from './01-wake-up.json';
import l02 from './02-carried-away.json';
import l03 from './03-pinned.json';
import l04 from './04-long-way-round.json';
import l05 from './05-night-hall.json';

/** Play order. Add new levels here, then run `npm run solve`. */
export const LEVELS = [l01, l02, l03, l04, l05] as LevelFile[];

export const hasFragment = (level: LevelFile): boolean => level.grid.some((row) => /m/.test(row));
