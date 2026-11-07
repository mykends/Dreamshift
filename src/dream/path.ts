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

/**
 * Cheapest 4-way path over a tile grid, where each tile has a cost to step
 * into (Infinity = never). The Shade uses it: open air costs 1, a wall costs
 * more (it can drift through, slowly), a lit room is out of bounds.
 * Returns null if `to` can't be reached.
 */
export function findWeightedPath(
  width: number,
  height: number,
  cost: (x: number, y: number) => number,
  from: Point,
  to: Point,
): Point[] | null {
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height;
  if (!inside(to.x, to.y) || !inside(from.x, from.y) || !Number.isFinite(cost(to.x, to.y))) return null;
  const n = width * height;
  const dist = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const start = from.y * width + from.x;
  const goal = to.y * width + to.x;
  dist[start] = 0;
  // binary heap of [distance, node]
  const heap: [number, number][] = [[0, start]];
  const push = (item: [number, number]) => {
    heap.push(item);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p]![0] <= heap[i]![0]) break;
      [heap[p], heap[i]] = [heap[i]!, heap[p]!];
      i = p;
    }
  };
  const pop = (): [number, number] => {
    const top = heap[0]!;
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && heap[l]![0] < heap[m]![0]) m = l;
        if (r < heap.length && heap[r]![0] < heap[m]![0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i]!, heap[m]!];
        i = m;
      }
    }
    return top;
  };
  while (heap.length) {
    const [d, cur] = pop();
    if (d > dist[cur]!) continue;
    if (cur === goal) break;
    const cx = cur % width;
    const cy = (cur - cx) / width;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!inside(nx, ny)) continue;
      const step = cost(nx, ny);
      if (!Number.isFinite(step)) continue;
      const nd = d + step;
      const ni = ny * width + nx;
      if (nd < dist[ni]!) {
        dist[ni] = nd;
        prev[ni] = cur;
        push([nd, ni]);
      }
    }
  }
  if (!Number.isFinite(dist[goal]!)) return null;
  const path: Point[] = [];
  for (let c = goal; ; c = prev[c]!) {
    path.push({ x: c % width, y: Math.floor(c / width) });
    if (c === start) break;
  }
  return path.reverse();
}
