import { type Dir, type GameState, type Room, N, E, S, W } from './types';

/**
 * Level file format (see DESIGN.md, "Level format").
 *
 * grid: one string per row, cells separated by whitespace. Each cell token is
 *   doors  : any of N E S W (order irrelevant), or "-" for a room with no doors
 *   markers: appended after the doors, any of
 *            @  walker starts here
 *            X  waking door (exit)
 *            *  anchored (locks its row and column)
 *            m  memory fragment
 *            !  the Shade starts here (free-roam only)
 *   e.g. "EW", "NES@", "SW*", "NX", "-"
 * walkerFacing: "N" | "E" | "S" | "W"
 */
export type Perspective = 'side' | 'top' | 'flipped';

export interface LevelFile {
  readonly name: string;
  /** Turn-based mode only: which way the sleepwalker starts facing. */
  readonly walkerFacing?: 'N' | 'E' | 'S' | 'W';
  /** Free-roam mode: how this dream is seen. side = platformer, top = top-down, flipped = upside-down platformer. */
  readonly perspective?: Perspective;
  readonly grid: readonly string[];
  /** Optional one-liner shown under the board. */
  readonly hint?: string;
  /** The memory revealed by this level's fragment (one short line). */
  readonly memory?: string;
  /** Free-roam: subtitle on the dream's title card (defaults to the perspective). */
  readonly tagline?: string;
  /** Free-roam: the dream is dark, lit only around the player and the waking door. */
  readonly dark?: boolean;
}

const DIR_OF: Record<string, Dir> = { N, E, S, W };

export class LevelError extends Error {}

export function parseLevel(level: LevelFile): GameState {
  const rows = level.grid.map((line) => line.trim().split(/\s+/));
  const height = rows.length;
  const width = rows[0]?.length ?? 0;
  if (height === 0 || width === 0) throw new LevelError(`${level.name}: empty grid`);

  const rooms: Room[] = [];
  const cells: number[][] = [];
  let walkerRoom: number | null = null;
  let exits = 0;
  let fragments = 0;

  rows.forEach((row, y) => {
    if (row.length !== width) {
      throw new LevelError(`${level.name}: row ${y} has ${row.length} cells, expected ${width}`);
    }
    cells.push(
      row.map((token, x) => {
        const m = /^(-|[NESW]+)([@X*m!]*)$/.exec(token);
        if (!m) throw new LevelError(`${level.name}: bad cell "${token}" at (${x},${y})`);
        const doorPart = m[1] ?? '-';
        const markers = m[2] ?? '';
        let doors = 0;
        if (doorPart !== '-') {
          for (const ch of doorPart) doors |= 1 << DIR_OF[ch]!;
        }
        const id = rooms.length;
        const room: Room = {
          id,
          doors,
          anchored: markers.includes('*'),
          exit: markers.includes('X'),
          fragment: markers.includes('m'),
          shade: markers.includes('!'),
        };
        if (room.exit) exits++;
        if (room.fragment) fragments++;
        if (markers.includes('@')) {
          if (walkerRoom !== null) throw new LevelError(`${level.name}: more than one walker`);
          walkerRoom = id;
        }
        rooms.push(room);
        return id;
      }),
    );
  });

  if (walkerRoom === null) throw new LevelError(`${level.name}: no walker (@)`);
  if (exits === 0) throw new LevelError(`${level.name}: no waking door (X)`);
  if (fragments > 1) throw new LevelError(`${level.name}: more than one fragment (m)`);
  const facing = DIR_OF[level.walkerFacing ?? 'E'];
  if (facing === undefined) throw new LevelError(`${level.name}: bad walkerFacing`);

  return {
    width,
    height,
    cells,
    rooms,
    walker: { room: walkerRoom, facing },
    fragmentCollected: false,
    status: 'playing',
    turn: 0,
  };
}
