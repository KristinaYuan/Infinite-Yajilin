export const UNKNOWN = -1;
export const OFF = 0;
export const ON = 1;

// Edge IDs are fixed for a size, including edges touching clue and black cells.
export function makeGrid(size) {
  const count = size * size;
  const cells = Array.from({ length: count }, (_, i) => i);
  const a = [], b = [];
  const neighbors = new Int16Array(count * 4).fill(-1);
  const incident = new Int16Array(count * 4).fill(-1);
  const color = new Uint8Array(count);

  function add(from, to, direction) {
    const reverse = (direction + 2) % 4;
    neighbors[4 * from + direction] = to;
    neighbors[4 * to + reverse] = from;
    incident[4 * from + direction] = incident[4 * to + reverse] = a.length;
    a.push(from);
    b.push(to);
  }
  for (const cell of cells) {
    const row = Math.floor(cell / size), col = cell % size;
    color[cell] = (row + col) % 2;
    if (col + 1 < size) add(cell, cell + 1, 0);
    if (row + 1 < size) add(cell, cell + size, 1);
  }
  const squares = [];
  for (let row = 0; row + 1 < size; row++) {
    for (let col = 0; col + 1 < size; col++) {
      const tl = row * size + col, tr = tl + 1, bl = tl + size, br = bl + 1;
      squares.push({
        cells: [tl, tr, br, bl],
        edges: [incident[4 * tl], incident[4 * tr + 1], incident[4 * bl], incident[4 * tl + 1]],
      });
    }
  }
  return { size, count, cells, a, b, color, incident, neighbors, squares, edgeCount: a.length };
}

export const BLACK = 1;
export const WHITE = 0;
export const DIRECTIONS = ['E', 'S', 'W', 'N'];
export const ARROWS = ['→', '↓', '←', '↑'];

export function ray(grid, cell, direction) {
  const cells = [];
  for (let next = grid.neighbors[4 * cell + direction]; next >= 0; next = grid.neighbors[4 * next + direction]) {
    cells.push(next);
  }
  return cells;
}

export function adjacent(grid, cell) {
  return grid.neighbors.subarray(cell * 4, cell * 4 + 4).filter((neighbor) => neighbor >= 0);
}

export function incident(grid, cell) {
  return grid.incident.subarray(cell * 4, cell * 4 + 4).filter((edge) => edge >= 0);
}

export function clueMap(grid, clues) {
  const map = Array(grid.count).fill(null);
  for (const clue of clues) map[clue.cell] = clue;
  return map;
}

export function loopComponents(grid, edges) {
  const seen = new Uint8Array(grid.count);
  const components = [];
  for (const start of grid.cells) {
    if (seen[start] || !incident(grid, start).some((edge) => edges[edge] === ON)) continue;
    const cells = [start], used = [];
    seen[start] = 1;
    for (const cell of cells) {
      for (let d = 0; d < 4; d++) {
        const edge = grid.incident[cell * 4 + d];
        if (edges[edge] !== ON) continue;
        if (grid.a[edge] === cell) used.push(edge);
        const next = grid.neighbors[cell * 4 + d];
        if (seen[next]) continue;
        seen[next] = 1;
        cells.push(next);
      }
    }
    components.push({ cells, edges: used });
  }
  return components;
}

export function validate(grid, clues, solution) {
  const { black, edges } = solution;
  if (black.length !== grid.count || edges.length !== grid.edgeCount ||
      [...black, ...edges].some((value) => value !== 0 && value !== 1)) return false;
  const map = clueMap(grid, clues);
  if (map.filter(Boolean).length !== clues.length ||
      clues.some(({ cell, direction, count }) => !Number.isInteger(cell) || cell < 0 || cell >= grid.count ||
        !DIRECTIONS.includes(direction) || !Number.isInteger(count) || count < 0 ||
        ray(grid, cell, DIRECTIONS.indexOf(direction)).reduce((sum, next) => sum + black[next], 0) !== count)) return false;
  for (const cell of grid.cells) {
    const degree = incident(grid, cell).reduce((sum, edge) => sum + edges[edge], 0);
    if (map[cell] ? black[cell] || degree : degree !== (black[cell] ? 0 : 2)) return false;
    if (black[cell] && adjacent(grid, cell).some((next) => black[next])) return false;
  }
  return loopComponents(grid, edges).length === 1;
}
