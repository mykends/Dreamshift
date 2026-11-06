// Tile pathfinding for the Shade. Pure: no Phaser here.

export interface Point {
  x: number;
  y: number;
}

/**
 * Shortest 4-way path over a tile grid, from `from` to `to` (both included).
 * Returns null if `to` can't be reached.
 */
export function findPath(
  width: number,
  height: number,
  blocked: (x: number, y: number) => boolean,
  from: Point,
  to: Point,
  maxNodes = 4000,
): Point[] | null {
  const idx = (x: number, y: number) => y * width + x;
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height;
  if (!inside(to.x, to.y) || !inside(from.x, from.y)) return null;
  const prev = new Int32Array(width * height).fill(-1);
  const start = idx(from.x, from.y);
  const goal = idx(to.x, to.y);
  prev[start] = start;
  const queue = [start];
  for (let head = 0; head < queue.length && head < maxNodes; head++) {
    const cur = queue[head]!;
    if (cur === goal) break;
    const cx = cur % width;
    const cy = (cur - cx) / width;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!inside(nx, ny) || blocked(nx, ny)) continue;
      const n = idx(nx, ny);
      if (prev[n] !== -1) continue;
      prev[n] = cur;
      queue.push(n);
    }
  }
  if (prev[goal] === -1) return null;
  const path: Point[] = [];
  for (let c = goal; ; c = prev[c]!) {
    path.push({ x: c % width, y: Math.floor(c / width) });
    if (c === start) break;
  }
  return path.reverse();
}
