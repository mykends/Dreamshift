import { type Dir, type GameState, type Room, N, E, S, W } from './types';

/**
 * Level file format (see DESIGN.md, "Level format").
 *
 * grid: one string per row, cells separated by whitespace. Each cell token is
 *   doors  : any of N E S W (order irrelevant), or "-" for a room with no doors.
 *            Lowercase = a door you can come in through but never leave by (a drop).
 *   markers: appended after the doors, any of
 *            @  walker starts here
 *            X  waking door (exit)
 *            *  anchored (locks its row and column)
 *            m  memory fragment
 *            !  the Shade starts here (free-roam only)
 *            k  the key to the waking door
 *            L  a lamp: the Shade can't enter this room
 *            1-9  joined to the other room with the same number
 *   e.g. "EW", "NES@", "SW*", "NX", "Ens", "EW!L", "-"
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
  /** Free-roam: lightning shows the whole dark house every few seconds. */
  readonly lightning?: boolean;
  /** Free-roam: your light shrinks with every shift (a budget of candles). */
  readonly candles?: boolean;
  /** Free-roam: the view turns side -> top -> upside down with every shift. */
  readonly cycle?: boolean;
  /** Groups of rows that always slide together. */
  readonly linkedRows?: readonly (readonly number[])[];
  /** Free-roam: only rows (or only columns) slide in this dream. */
  readonly slides?: 'row' | 'col';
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
        const m = /^(-|[NESWnesw]+)([@X*m!kL1-9]*)$/.exec(token);
        if (!m) throw new LevelError(`${level.name}: bad cell "${token}" at (${x},${y})`);
        const doorPart = m[1] ?? '-';
        const markers = m[2] ?? '';
        let doors = 0;
        let inOnly = 0;
        if (doorPart !== '-') {
          for (const ch of doorPart) {
            doors |= 1 << DIR_OF[ch.toUpperCase()]!;
            if (ch !== ch.toUpperCase()) inOnly |= 1 << DIR_OF[ch.toUpperCase()]!;
          }
        }
        const portal = /[1-9]/.exec(markers)?.[0];
        const id = rooms.length;
        const room: Room = {
          id,
          doors,
          anchored: markers.includes('*'),
          exit: markers.includes('X'),
          fragment: markers.includes('m'),
          shade: markers.includes('!'),
          ...(inOnly ? { inOnly } : {}),
          ...(markers.includes('k') ? { key: true } : {}),
          ...(markers.includes('L') ? { lamp: true } : {}),
          ...(portal ? { portal: Number(portal) } : {}),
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
  for (const r of rooms) {
    if (r.portal && rooms.filter((o) => o.portal === r.portal).length !== 2) throw new LevelError(`${level.name}: door ${r.portal} needs exactly one partner`);
  }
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
    ...(level.slides ? { slides: level.slides } : {}),
    ...(level.linkedRows ? { linked: level.linkedRows } : {}),
  };
}
