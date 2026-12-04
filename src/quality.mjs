import { adjacent, ARROWS, clueMap, DIRECTIONS, ray } from './model.mjs';

export const SIZES = [10, 12, 15, 20];
const legacySizes = [12, 15, 18, 20];
export const VERSION = '3';
export const LEGACY_VERSION = '1';
const legacyConfig = Object.freeze({
  clueMin: .15, clueMax: .25, blackMin: .12, blackMax: .20, coverage: .60,
  two: 2, three: 4, perimeterFive: 2, zeroGoal: .35,
  layoutAttempts: 90, placements: 1700, solutionAttempts: 10, refinements: 75,
  conflicts: 13000, maxCalls: 3800, optimize: 4, timeout: 8500,
});
const previousConfig = Object.freeze({ ...legacyConfig, clueMax: .19, spreadLargeBoardBlacks: true });
export const CONFIG = Object.freeze({
  ...previousConfig,
  clueDensity: Object.freeze({ 10: [10, 12], 12: [10, 12], 15: [13, 15], 20: [14, 17] }),
  adjacentPairs: true, refinements: 150, maxCalls: 8500, largeTimeout: 13000,
});
const versions = new Map([[LEGACY_VERSION, legacyConfig], ['2', previousConfig], [VERSION, CONFIG]]);

export const supportsVersion = (version) => versions.has(version);

export function supportsSize(size, version) {
  return supportsVersion(version) && (version === VERSION ? SIZES : legacySizes).includes(size);
}

export function clueLimits(grid, config = CONFIG) {
  const density = config.clueDensity?.[grid.size];
  if (!density) return [Math.ceil(grid.count * config.clueMin), Math.floor(grid.count * config.clueMax)];
  const [min, max] = density;
  return [Math.ceil(grid.count * min / 100), Math.floor(grid.count * max / 100)];
}

export function generatorConfig(version) {
  const config = versions.get(version);
  if (!config) throw new RangeError('Unsupported generator version');
  return config;
}

function fingerprint(input) {
  let hash = 2166136261;
  for (const char of input) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return hash >>> 0;
}

export function configHash(config) {
  return fingerprint(JSON.stringify(config)).toString(16).padStart(8, '0');
}

export const CONFIG_HASH = configHash(CONFIG);

export function seeded(seed) {
  let state = fingerprint(seed);
  return () => {
    let n = state = (state + 0x6d2b79f5) | 0;
    n = Math.imul(n ^ n >>> 15, n | 1);
    n ^= n + Math.imul(n ^ n >>> 7, n | 61);
    return ((n ^ n >>> 14) >>> 0) / 4294967296;
  };
}

export function spatial(grid) {
  const { size, count } = grid;
  const perimeter = [
    ...grid.cells.slice(0, size),
    ...Array.from({ length: size - 1 }, (_, i) => (i + 2) * size - 1),
    ...Array.from({ length: size - 1 }, (_, i) => count - 2 - i),
    ...Array.from({ length: size - 2 }, (_, i) => count - (i + 2) * size),
  ];
  const windows = (side) => {
    const cells = [];
    for (let r = 0; r <= size - side; r++) {
      for (let c = 0; c <= size - side; c++) {
        cells.push(Array.from({ length: side * side }, (_, i) => (r + Math.floor(i / side)) * size + c + i % side));
      }
    }
    return cells;
  };
  const three = windows(3), stride = size - 2;
  const hard = [
    ...windows(2).map((cells) => ({ cells, max: CONFIG.two })),
    ...three.map((cells) => ({ cells, max: CONFIG.three })),
    ...perimeter.map((_, i) => ({
      cells: Array.from({ length: 5 }, (_, d) => perimeter[(i + d) % perimeter.length]), max: CONFIG.perimeterFive,
    })),
  ];
  const memberships = grid.cells.map(() => []);
  for (const [i, { cells }] of hard.entries()) for (const cell of cells) memberships[cell].push(i);
  return {
    hard, memberships, perimeter, boundary: new Set(perimeter), three, four: windows(4),
    corners: [three[0], three[stride - 1], three.at(-stride), three.at(-1)],
    neighbors: grid.cells.map((cell) => Array.from(adjacent(grid, cell))),
  };
}

export function topology(neighbors, layout) {
  const start = layout.indexOf(0);
  const ordinary = layout.reduce((sum, clue) => sum + !clue, 0);
  if (ordinary < 4) return 'small';
  for (const [cell, links] of neighbors.entries()) {
    if (!layout[cell] && links.reduce((sum, next) => sum + !layout[next], 0) < 2) return 'deadEnd';
  }
  const seen = new Int16Array(layout.length), low = new Int16Array(layout.length);
  let visits = 0, cut = false;
  function dfs(cell, parent) {
    seen[cell] = low[cell] = ++visits;
    let children = 0;
    for (const next of neighbors[cell]) {
      if (layout[next] || next === parent) continue;
      if (seen[next]) low[cell] = Math.min(low[cell], seen[next]);
      else {
        dfs(next, cell);
        low[cell] = Math.min(low[cell], low[next]);
        if (++children >= 2 && parent < 0 || parent >= 0 && low[next] >= seen[cell]) cut = true;
      }
    }
  }
  dfs(start, -1);
  return visits !== ordinary ? 'disconnected' : cut ? 'articulation' : null;
}

export function blackRange(count, clues, coverage = true, config = CONFIG) {
  let low = Math.ceil(config.blackMin * count), high = Math.min(
    Math.floor(config.blackMax * count), count - clues - (coverage ? Math.ceil(config.coverage * count) : 4));
  if ((count - clues - low) % 2) low++;
  if ((count - clues - high) % 2) high--;
  return [low, high];
}

export function sampleLayout(grid, space, random, target, filters) {
  const layout = new Uint8Array(grid.count);
  const used = new Uint8Array(space.hard.length);
  const available = grid.cells.filter((cell) => cell !== 0 && cell !== grid.size - 1 &&
    cell !== grid.count - grid.size && cell !== grid.count - 1);
  let clues = 0;
  for (let attempt = 0; clues < target && available.length && attempt < CONFIG.placements; attempt++) {
    let total = 0;
    const weights = available.map((cell) => {
      const nearby = space.memberships[cell].reduce((sum, window) => sum + used[window], 0);
      total += (space.boundary.has(cell) ? .65 : 1) / (1 + nearby * .1);
      return total;
    });
    const dart = random() * total;
    const cell = available.splice(weights.findIndex((weight) => weight > dart), 1)[0];
    const memberships = space.memberships[cell];
    if (filters.density && memberships.some((i) => used[i] >= space.hard[i].max)) continue;
    layout[cell] = 1;
    if (filters.topology && topology(space.neighbors, layout)) layout[cell] = 0;
    else {
      for (const i of memberships) used[i]++;
      clues++;
    }
  }
  return clues === target ? layout : null;
}

function sum(cells, values) {
  return cells.reduce((n, cell) => n + values[cell], 0);
}

export function hardChecks(grid, space, clues, solution, filters = { topology: true, density: true, coverage: true }, config = CONFIG) {
  const layout = Uint8Array.from(clueMap(grid, clues), Boolean);
  const black = sum(grid.cells, solution.black), [low, high] = blackRange(grid.count, clues.length, filters.coverage, config);
  const [minClues, maxClues] = clueLimits(grid, config);
  return clues.length >= minClues && clues.length <= maxClues && black >= low && black <= high &&
    (!filters.topology || !topology(space.neighbors, layout)) &&
    (!filters.density || space.hard.every(({ cells, max }) => sum(cells, layout) <= max)) &&
    clues.every(({ cell, direction }) => ray(grid, cell, DIRECTIONS.indexOf(direction)).some((next) => !layout[next]));
}

export function candidateClues(grid, layout, black) {
  return grid.cells.filter((cell) => layout[cell]).map((cell) =>
    DIRECTIONS.flatMap((direction, d) => {
      const cells = ray(grid, cell, d);
      if (!cells.some((next) => !layout[next])) return [];
      const count = sum(cells, black);
      // Count independent sets of each size along the actual ray. A clue cell resets adjacency.
      let empty = [1], shaded = [0];
      for (const next of cells) {
        const afterEmpty = empty.map((n, i) => n + shaded[i]);
        afterEmpty.push(0);
        shaded = layout[next] ? Array(afterEmpty.length).fill(0) : [0, ...empty];
        empty = afterEmpty;
      }
      const combinations = empty.map((n, i) => n + shaded[i]);
      const information = Math.log2(combinations.reduce((a, b) => a + b, 0) / combinations[count]);
      return [{ cell, direction, count, cells, information }];
    }));
}

export function quality(grid, space, clues, solution) {
  const layout = Uint8Array.from(clueMap(grid, clues), Boolean);
  const loop = grid.cells.map((cell) => !(layout[cell] || solution.black[cell]));
  const zeroRatio = clues.filter(({ count }) => count === 0).length / clues.length;
  const windows = space.four.map((cells) => sum(cells, loop));
  const boundaryCoverage = sum(space.perimeter, loop) / space.perimeter.length;
  const perimeterClues = sum(space.perimeter, layout) / space.perimeter.length;
  const lowWindows = windows.filter((value) => value < 7).length;
  const cornerCoverage = space.corners.map((cells) => sum(cells, loop) / 9);
  let boundaryGap = 0, run = 0;
  for (const cell of [...space.perimeter, ...space.perimeter]) {
    run = loop[cell] ? 0 : run + 1;
    boundaryGap = Math.max(boundaryGap, run);
  }
  const penalties = [
    Math.max(0, zeroRatio - CONFIG.zeroGoal),
    Math.max(0, Math.max(...DIRECTIONS.map((direction) => clues.filter((clue) => clue.direction === direction).length)) / clues.length - .40),
    Math.max(0, .60 - boundaryCoverage), lowWindows / windows.length,
    Math.max(0, perimeterClues - .25), space.four.filter((cells) => sum(cells, layout) > 6).length / windows.length,
    space.corners.filter((cells) => sum(cells, layout) > 3).length / 4,
    cornerCoverage.reduce((total, coverage) => total + Math.max(0, .40 - coverage), 0) / 4,
    boundaryGap / space.perimeter.length,
  ];
  return {
    score: 1 - penalties.reduce((a, b) => a + b, 0) / penalties.length,
    clueRatio: clues.length / grid.count, blackRatio: sum(grid.cells, solution.black) / grid.count,
    zeroRatio, directions: DIRECTIONS.map((direction) => clues.filter((clue) => clue.direction === direction).length),
    globalCoverage: sum(grid.cells, loop) / grid.count, boundaryCoverage, perimeterClues,
    worstWindow: Math.min(...windows) / 16, lowWindows, cornerCoverage, boundaryGap, penalties,
  };
}
