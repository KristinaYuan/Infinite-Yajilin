import { Cadical } from '../vendor/cadical/index.js';
import { cardinality, ExactSolver, loadExact, SAT, UNSAT } from './exact.mjs';
import { makeHuman } from './human.mjs';
import { DIRECTIONS, makeGrid, ray, validate } from './model.mjs';
import { blackRange, candidateClues, clueLimits, configHash, generatorConfig, hardChecks, quality, sampleLayout, seeded, spatial, SIZES, supportsSize, VERSION } from './quality.mjs';

export { SIZES, VERSION };
export const canonicalClues = (clues) => [...clues].sort((a, b) => a.cell - b.cell)
  .map(({ cell, direction, count }) => ({ cell, direction, count }));

function alternative(module, grid, layout, clues, solution, budget, fixed = false) {
  const exact = new ExactSolver(module, grid, layout, budget);
  try {
    if (fixed) exact.fixBlack(solution.black);
    for (const { cell, direction, count } of clues) exact.clue(ray(grid, cell, DIRECTIONS.indexOf(direction)), count);
    exact.block(solution, !fixed);
    return exact.solve();
  } finally {
    exact.dispose();
  }
}

function assignClues(module, grid, layout, solution, budget, random, measure, optimize, config) {
  const groups = candidateClues(grid, layout, solution.black);
  if (groups.some((choices) => !choices.length)) return null;
  const master = new Cadical(module, { quiet: true, lucky: false, rephase: 0 });
  const exact = new ExactSolver(module, grid, layout, budget);
  const choices = groups.flat();

  try {
    exact.block(solution);
    for (const group of groups) {
      for (const item of group) {
        item.variable = master.newVar();
        item.guard = exact.clue(item.cells, item.count, true);
      }
      cardinality(master, group.map(({ variable }) => variable), 1, 1);
    }
    if (config.adjacentPairs) {
      const probe = exact.solve(choices.map(({ guard }) => guard), 24);
      if (probe.status === SAT) return null;
    }
    master.setTerminate(() => performance.now() >= budget.deadline);
    for (let round = 0; round < config.refinements && budget.calls < budget.maxCalls; round++) {
      budget.refinements++;
      for (const group of groups) {
        const preference = random() * 5;
        let bestValue = -Infinity, preferred;
        for (const item of group) {
          const value = -.6 * Math.abs(item.information - preference) - (item.count === 0 ? 1.2 : 0) + random() * 1.2;
          if (value > bestValue) { bestValue = value; preferred = item; }
        }
        for (const item of group) master.phase(item === preferred ? item.variable : -item.variable);
      }
      budget.calls++;
      if (master.solve({ conflicts: budget.conflicts, decisions: budget.conflicts * 12 }) !== SAT) break;
      const selected = choices.filter(({ variable }) => master.value(variable));
      const active = new Set(selected);
      const result = exact.solve(choices.map((item) => active.has(item) ? item.guard : -item.guard));
      if (result.status === UNSAT) {
        let current = selected;
        let clues = canonicalClues(current), metrics = measure(clues);
        for (let step = 0; step < optimize && performance.now() < budget.deadline; step++) {
          const selectedByCell = new Map(current.map((item) => [item.cell, item]));
          const variants = choices.filter((item) => selectedByCell.get(item.cell) !== item)
            .map((item) => {
              const same = selectedByCell.get(item.cell);
              const gain = (metrics.directions[DIRECTIONS.indexOf(same.direction)] -
                metrics.directions[DIRECTIONS.indexOf(item.direction)]) / current.length;
              return { item, gain: gain + .2 * ((same.count === 0) - (item.count === 0)) + .3 * random() };
            }).sort((a, b) => b.gain - a.gain);
          const variant = variants[step]?.item;
          if (!variant) break;
          const changed = current.map((item) => item.cell === variant.cell ? variant : item);
          const next = new Set(changed);
          if (exact.solve(choices.map((item) => next.has(item) ? item.guard : -item.guard)).status !== UNSAT) continue;
          const candidate = canonicalClues(changed), score = measure(candidate);
          if (score.score > metrics.score) {
            current = changed;
            clues = candidate;
            metrics = score;
          }
        }
        return { clues, metrics };
      } else if (result.status === SAT) {
        const exclude = choices.filter(({ cells, count }) =>
          cells.reduce((total, cell) => total + result.solution.black[cell], 0) !== count);
        if (!exclude.length) { budget.indistinguishable++; break; }
        master.addClause(exclude.map(({ variable }) => variable));
      } else break;
    }
    return null;
  } finally {
    master.dispose();
    exact.dispose();
  }
}

// Only the benchmark entry point supplies partial quality filters.
const full = Object.freeze({ topology: true, density: true, coverage: true, human: true });
export function experimentWith(module, size, seed, stage) {
  const order = 'ABCDE'.indexOf(stage);
  if (!'ABCDE'.split('').includes(stage)) throw new RangeError('Unknown benchmark stage');
  return run(module, size, seed, {}, { topology: order >= 1, density: order >= 2, coverage: order >= 3, human: order >= 4 });
}

export function generateWith(module, size, seed, options = {}) {
  return run(module, size, seed, options, full);
}

function run(module, size, seed, options, filters) {
  const version = options.version ?? VERSION;
  if (!supportsSize(size, version)) throw new RangeError('Unsupported grid size');
  const grid = makeGrid(size), space = spatial(grid), config = generatorConfig(version);
  // Bump VERSION when the configuration or search order changes.
  const random = seeded(`${version}/standard-${version}/${size}/${seed}`);
  const budget = {
    deadline: performance.now() + (options.timeout ?? (size >= 18 ? config.largeTimeout : null) ?? config.timeout), calls: 0, cuts: 0,
    maxCalls: config.maxCalls, conflicts: config.conflicts, refinements: 0, indistinguishable: 0, adjacentPairs: config.adjacentPairs,
  };
  const stats = { layout: 0, layoutRejected: 0, answer: 0, fixedRejected: 0, cluesRejected: 0, finalRejected: 0 };
  const [low, high] = clueLimits(grid, config);
  const result = (puzzle = null) => ({ puzzle, stats: { ...stats, calls: budget.calls, cuts: budget.cuts,
    refinements: budget.refinements, indistinguishable: budget.indistinguishable } });
  const hasTime = () => performance.now() < budget.deadline && budget.calls < budget.maxCalls;
  function qualify(layout, solution) {
    options.progress?.('clues');
    const assigned = assignClues(module, grid, layout, solution, budget, random, (clues) => {
      const metrics = quality(grid, space, clues, solution);
      if (!filters.human) return metrics;
      const human = makeHuman(grid, clues).solve(4);
      const unfinished = human.solved ? 0 : human.remaining / (grid.count + grid.edgeCount);
      const penalties = [...metrics.penalties, unfinished];
      return { ...metrics, human, penalties, score: 1 - penalties.reduce((a, b) => a + b, 0) / penalties.length };
    }, filters.human ? config.optimize : 0, config);
    if (!assigned) { stats.cluesRejected++; return null; }
    const { clues, metrics } = assigned;
    options.progress?.('verify');
    if (!hardChecks(grid, space, clues, solution, filters, config) || !validate(grid, clues, solution) ||
      alternative(module, grid, layout, clues, solution, budget).status !== UNSAT) {
      stats.finalRejected++;
      return null;
    }
    const human = filters.human ? (metrics.human.solved ? metrics.human : makeHuman(grid, clues).solve(5)) : null;
    if (!hasTime() || human?.conflict) { stats.finalRejected++; return null; }
    const level = human?.steps.findLastIndex(Boolean);
    const difficulty = human?.solved ? ['easy', 'easy', 'easy', 'normal', 'hard', 'expert'][Math.max(0, level)] : 'unrated';
    return { size, height: size, width: size, seed, generatorVersion: version, configHash: filters === full ? configHash(config) : null, clues,
      solution: { black: Array.from(solution.black), edges: Array.from(solution.edges) },
      difficulty, quality: { ...metrics, human } };
  }

  for (let attempt = 0; attempt < config.layoutAttempts && hasTime(); attempt++) {
    options.progress?.('layout');
    stats.layout++;
    const target = low + Math.floor(random() ** (size >= 18 ? .43 : .75) * (high - low + 1));
    const [minBlack, maxBlack] = blackRange(grid.count, target, filters.coverage, config);
    if (minBlack > maxBlack) continue;
    const layout = sampleLayout(grid, space, random, target, filters);
    if (!layout) { stats.layoutRejected++; continue; }
    const exact = new ExactSolver(module, grid, layout, budget, Math.floor(random() * 1000000000));
    try {
      cardinality(exact.solver, exact.black.filter(Boolean), minBlack, maxBlack);
      if (size >= 18 && config.spreadLargeBoardBlacks) {
        // Steer the search away from open white patches with many interchangeable paths.
        for (const window of space.three) {
          if (window.every((cell) => !layout[cell])) exact.solver.addClause(window.map((cell) => exact.black[cell]));
        }
      }
      for (let answer = 0; answer < config.solutionAttempts && hasTime(); answer++) {
        options.progress?.('loop');
        for (const v of exact.black.filter(Boolean)) exact.solver.phase(random() < .22 ? v : -v);
        for (const v of exact.edges.filter(Boolean)) exact.solver.phase(random() < .52 ? v : -v);
        const found = exact.solve();
        if (found.status !== SAT) break;
        stats.answer++;
        const { solution } = found;
        const fixed = alternative(module, grid, layout, [], solution, budget, true);
        if (fixed.status !== UNSAT) {
          stats.fixedRejected++;
          // If the black pattern admits two loops, every loop with that pattern is unusable.
          exact.solver.addClause(exact.black.flatMap((v, i) => v ? [solution.black[i] ? -v : v] : []));
          if (fixed.status === SAT) {
            // Search elsewhere after a loop exchange. This heuristic only guides answer generation.
            const exchange = exact.edges.flatMap((v, i) => v && solution.edges[i] !== fixed.solution.edges[i] ?
              [solution.edges[i] ? -v : v] : []);
            exact.solver.addClause(exchange);
          }
          continue;
        }
        exact.block(solution);
        const puzzle = qualify(layout, solution);
        if (puzzle) return result(puzzle);
      }
    } finally {
      exact.dispose();
    }
  }
  return result();
}

export async function generate(size, seed, options) {
  return generateWith(await loadExact(), size, seed, options);
}
