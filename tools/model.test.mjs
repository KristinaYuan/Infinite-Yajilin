import assert from 'node:assert/strict';
import test from 'node:test';
import { ExactSolver, loadExact, SAT, UNSAT, UNKNOWN_RESULT } from '../src/exact.mjs';
import { generateWith } from '../src/generator.mjs';
import { makeHuman } from '../src/human.mjs';
import { BLACK, clueMap, DIRECTIONS, incident, makeGrid, OFF, ON, ray, UNKNOWN, validate, WHITE } from '../src/model.mjs';
import { acceptsMark, answerDifferences, normalizeMarks, setMark } from '../src/player-marks.mjs';
import { clueLimits, hardChecks, SIZES, spatial, supportsSize, topology, VERSION } from '../src/quality.mjs';
import first from '../src/first-puzzle.mjs';

const module = await loadExact();
const budget = () => ({ deadline: Infinity, maxCalls: 4000, conflicts: 13000, calls: 0, cuts: 0 });

function layout(grid, clues) {
  return Uint8Array.from(clueMap(grid, clues), Boolean);
}

function solve(grid, clues, setup) {
  const exact = new ExactSolver(module, grid, layout(grid, clues), budget());
  try {
    for (const clue of clues) exact.clue(ray(grid, clue.cell, DIRECTIONS.indexOf(clue.direction)), clue.count);
    setup?.(exact);
    return exact.solve();
  } finally { exact.dispose(); }
}

function solutionFromEdges(grid, clues, mask) {
  const edges = grid.a.map((_, edge) => (mask >> edge) & 1);
  const shaded = layout(grid, clues);
  const degree = new Uint8Array(grid.count);
  for (const [edge, a] of grid.a.entries()) if (edges[edge]) {
    degree[a]++;
    degree[grid.b[edge]]++;
  }
  return { black: grid.cells.map((cell) => Number(!shaded[cell] && !degree[cell])), edges };
}

test('standard ray crosses clues and supports zero-length arrows', () => {
  const grid = makeGrid(3);
  assert.deepEqual(ray(grid, 0, 0), [1, 2]);
  assert.deepEqual(ray(grid, 0, 2), []);
  const clues = [{ cell: 0, direction: 'E', count: 1 }, { cell: 1, direction: 'N', count: 0 },
    { cell: 3, direction: 'W', count: 0 }, { cell: 6, direction: 'W', count: 0 }];
  const { status, solution } = solve(grid, clues);
  assert.equal(status, SAT);
  assert.equal(solution.black[2], 1);
  assert.ok(validate(grid, clues, solution));
  assert.equal(solve(grid, clues, (solver) => solver.block(solution)).status, UNSAT);
});

test('rule validator rejects empty, disconnected and incomplete loops', () => {
  const grid = makeGrid(4);
  const loops = [...grid.squares[0].edges, ...grid.squares.at(-1).edges];
  const edges = grid.a.map((_, edge) => Number(loops.includes(edge)));
  assert.equal(validate(grid, [], { black: grid.cells.map(() => 0), edges }), false);
  assert.equal(validate(grid, [], { black: grid.cells.map(() => 0), edges: edges.map(() => 0) }), false);
  const firstOnly = edges.map((value, edge) => value && Number(grid.squares[0].edges.includes(edge)));
  assert.equal(validate(grid, [], { black: grid.cells.map(() => 0), edges: firstOnly }), false);
});

test('Tarjan accepts a double passage and rejects a cut point, dead end and disconnection', () => {
  const grid = makeGrid(5), { neighbors } = spatial(grid);
  const excluded = (cells) => Uint8Array.from(grid.cells, (cell) => Number(cells.includes(cell)));
  assert.equal(topology(neighbors, excluded([7, 12, 17])), null);
  assert.equal(topology(neighbors, excluded([7, 12, 17, 22])), 'articulation');
  assert.equal(topology(neighbors, excluded([1])), 'deadEnd');
  assert.equal(topology(neighbors, excluded([2, 7, 12, 17, 22])), 'disconnected');
});

test('exhaustive small-board enumeration agrees with the exact model and full answer blocking', () => {
  const grid = makeGrid(3);
  const clueSets = [[], [{ cell: 0, direction: 'E', count: 0 }]];
  for (const cell of grid.cells) for (const direction of DIRECTIONS) {
    for (const count of [0, 1, 2]) clueSets.push([{ cell, direction, count }]);
  }
  for (const clues of clueSets) {
    const legal = [];
    for (let mask = 1; mask < 1 << grid.edgeCount; mask++) {
      const solution = solutionFromEdges(grid, clues, mask);
      if (validate(grid, clues, solution)) legal.push(solution);
    }
    const result = solve(grid, clues);
    assert.equal(result.status, legal.length ? SAT : UNSAT, JSON.stringify(clues));
    if (result.status !== SAT) continue;
    assert.ok(validate(grid, clues, result.solution));
    assert.equal(solve(grid, clues, (exact) => exact.block(result.solution)).status, legal.length > 1 ? SAT : UNSAT);
  }
});

test('fixed black cells can still have multiple undirected loops', () => {
  const grid = makeGrid(4), black = new Uint8Array(grid.count);
  const first = solve(grid, [], (exact) => exact.fixBlack(black));
  assert.equal(first.status, SAT);
  const alternative = solve(grid, [], (exact) => {
    exact.fixBlack(black);
    exact.block(first.solution, false);
  });
  assert.equal(alternative.status, SAT);
  assert.deepEqual(alternative.solution.black, black);
  assert.notDeepEqual(alternative.solution.edges, first.solution.edges);
});

test('Clue selectors are reversible and deadlines return UNKNOWN', () => {
  const grid = makeGrid(4);
  const clues = [{ cell: 0, direction: 'E', count: 0 }];
  const limits = budget();
  const exact = new ExactSolver(module, grid, layout(grid, clues), limits);
  try {
    const zero = exact.clue(ray(grid, 0, 0), 0, true);
    const one = exact.clue(ray(grid, 0, 0), 1, true);
    assert.equal(exact.solve([zero, -one]).status, SAT);
    const other = exact.solve([-zero, one]);
    assert.equal(other.status, SAT);
    assert.equal(other.solution.black.slice(1, 4).reduce((a, b) => a + b, 0), 1);
    assert.equal(exact.solve([zero, one]).status, UNSAT);
    limits.deadline = 0;
    assert.equal(exact.solve([zero, -one]).status, UNKNOWN_RESULT);
  } finally { exact.dispose(); }
});

test('starter and generated samples pass independent rules and exact uniqueness checks', () => {
  const repeat = generateWith(module, first.size, first.seed).puzzle;
  assert.deepEqual(repeat, first);
  const puzzles = [first, ...Array.from({ length: 5 }, (_, i) => generateWith(module, 12, `bench-${i}`).puzzle)];
  for (const puzzle of puzzles) {
    const grid = makeGrid(puzzle.size);
    assert.ok(validate(grid, puzzle.clues, puzzle.solution));
    assert.ok(hardChecks(grid, spatial(grid), puzzle.clues, puzzle.solution));
    assert.equal(solve(grid, puzzle.clues, (exact) => exact.block(puzzle.solution)).status, UNSAT);
    const human = makeHuman(grid, puzzle.clues), current = human.state();
    const seen = new Set();
    for (let i = 0; i < grid.count + grid.edgeCount; i++) {
      const hint = human.nextDeduction(current, 5);
      if (!hint) break;
      assert.ok(!hint.conflict, hint.text);
      seen.add(hint.rule);
      for (const { kind, index, value } of hint.changes) {
        const actual = kind === 'edge' ? puzzle.solution.edges[index] : puzzle.solution.black[index];
        assert.equal(value, actual, hint.text);
      }
      human.apply(current, hint.changes);
    }
    assert.ok(seen.size > 2);
    const finished = human.state(puzzle.solution.black, puzzle.solution.edges);
    assert.equal(human.inspect(finished).solved, true);
  }
});

test('board sizes use their own clue ranges and old puzzles still replay', () => {
  assert.deepEqual(SIZES, [10, 12, 15, 20]);
  assert.deepEqual(SIZES.map((size) => clueLimits(makeGrid(size))), [[10, 12], [15, 17], [30, 33], [56, 68]]);
  assert.equal(supportsSize(18, VERSION), false);
  assert.throws(() => generateWith(module, 18, 'bench-0'), /Unsupported grid size/);
  const old = generateWith(module, 18, 'bench-0', { version: '2' }).puzzle;
  assert.ok(old);
  assert.equal(old.generatorVersion, '2');
  assert.ok(validate(makeGrid(18), old.clues, old.solution));

  const legacy = generateWith(module, 12, 'ivy', { version: '1' }).puzzle;
  assert.equal(legacy.configHash, 'f046c754');
  assert.equal(legacy.clues.length, 30);

  for (const [size, seed] of [[10, 'bench-0'], [12, 'bench-0'], [15, 'bench-0'], [20, 'bench-2']]) {
    const puzzle = generateWith(module, size, seed).puzzle;
    const grid = makeGrid(size), [min, max] = clueLimits(grid);
    assert.ok(puzzle);
    assert.equal(puzzle.generatorVersion, VERSION);
    assert.ok(puzzle.clues.length >= min && puzzle.clues.length <= max);
    assert.ok(hardChecks(grid, spatial(grid), puzzle.clues, puzzle.solution));
    assert.ok(validate(grid, puzzle.clues, puzzle.solution));
    assert.equal(solve(grid, puzzle.clues, (exact) => exact.block(puzzle.solution)).status, UNSAT);
  }
});

test('human conflict reports touching blacks without using an answer', () => {
  const grid = makeGrid(3), human = makeHuman(grid, []);
  const current = human.state();
  human.apply(current, [{ kind: 'cell', index: 0, value: BLACK }, { kind: 'cell', index: 1, value: BLACK },
    { kind: 'cell', index: 3, value: WHITE }]);
  assert.equal(human.nextDeduction(current).rule, 'adjacent');
});

test('new cell and edge marks replace conflicting marks', () => {
  const grid = makeGrid(3), clues = clueMap(grid, []);
  const marks = Array(grid.edgeCount + grid.count).fill(UNKNOWN);
  const a = grid.edgeCount, b = a + 1, horizontal = grid.incident[0], vertical = grid.incident[1];
  const put = (index, value) => {
    assert.equal(acceptsMark(grid, clues, marks, index, value), true);
    setMark(grid, marks, index, value);
  };
  put(a, BLACK);
  put(a, WHITE);
  assert.equal(marks[a], WHITE);

  put(b, WHITE);
  put(horizontal, OFF);
  put(horizontal, ON);
  assert.deepEqual([marks[a], marks[b], marks[horizontal]], [UNKNOWN, UNKNOWN, ON]);
  assert.equal(acceptsMark(grid, clues, marks, a, WHITE), false);

  put(vertical, ON);
  put(horizontal, OFF);
  assert.deepEqual([marks[horizontal], marks[vertical]], [OFF, ON]);

  put(a, BLACK);
  assert.deepEqual([marks[horizontal], marks[vertical]], [UNKNOWN, UNKNOWN]);
  put(b, BLACK);
  put(horizontal, ON);
  assert.deepEqual([marks[a], marks[b], marks[horizontal]], [UNKNOWN, UNKNOWN, ON]);

  clues[0] = { cell: 0, direction: 'E', count: 0 };
  assert.equal(acceptsMark(grid, clues, marks, a, WHITE), false);
  assert.equal(acceptsMark(grid, clues, marks, horizontal, ON), false);
});

test('older saves clear obsolete notes and lines while preserving the original snapshot', () => {
  const grid = makeGrid(3), clues = clueMap(grid, []);
  const saved = Array(grid.edgeCount + grid.count).fill(UNKNOWN);
  saved[grid.edgeCount] = BLACK;
  saved[grid.edgeCount + 4] = WHITE;
  saved[grid.incident[0]] = ON;
  saved[grid.incident[1]] = OFF;
  const connected = grid.incident[4 * 4];
  saved[connected] = ON;
  const marks = normalizeMarks(grid, clues, saved);
  assert.deepEqual([marks[grid.incident[0]], marks[grid.incident[1]], marks[grid.edgeCount + 4]], [UNKNOWN, UNKNOWN, UNKNOWN]);
  assert.equal(marks[connected], ON);
  assert.equal(saved[grid.incident[0]], ON);
});

test('formal progress and actionable hints ignore notes', () => {
  const grid = makeGrid(3), human = makeHuman(grid, []);
  const cells = Array(grid.count).fill(UNKNOWN), edges = Array(grid.edgeCount).fill(UNKNOWN);
  const [line, missing] = grid.incident;
  cells[8] = WHITE;
  edges[line] = ON;
  edges[missing] = OFF;
  assert.ok(human.inspect(human.state(cells, edges)).issues.length);
  const answer = human.answerState(cells, edges);
  assert.equal(human.inspect(answer).issues.length, 0);
  assert.equal(human.nextDeduction(answer).rule, 'line-white');
  assert.deepEqual(human.nextAnswerMove(answer).changes, [{ kind: 'edge', index: missing, value: ON }]);

  const large = makeGrid(first.size), complete = makeHuman(large, first.clues);
  assert.equal(complete.inspect(complete.answerState(first.solution.black, first.solution.edges)).solved, true);
});

test('Check only reports placed black cells and lines that differ from the answer', () => {
  const grid = makeGrid(3), marks = Array(grid.count + grid.edgeCount).fill(UNKNOWN);
  const solution = { black: Array(grid.count).fill(0), edges: Array(grid.edgeCount).fill(0) };
  solution.black[0] = solution.black[2] = BLACK;
  solution.edges[2] = solution.edges[3] = ON;
  marks[grid.edgeCount] = WHITE;
  marks[grid.edgeCount + 1] = BLACK;
  marks[grid.edgeCount + 2] = BLACK;
  marks[0] = ON;
  marks[2] = OFF;
  marks[3] = ON;
  assert.deepEqual(answerDifferences(grid, marks, solution), { cells: new Set([1]), edges: new Set([0]) });
});

test('a clue is satisfied only at its exact black count, including past another clue', () => {
  const grid = makeGrid(5);
  const human = makeHuman(grid, [{ cell: 0, direction: 'E', count: 1 }, { cell: 1, direction: 'W', count: 0 }]);
  const cells = Array(grid.count).fill(UNKNOWN), edges = Array(grid.edgeCount).fill(UNKNOWN);
  const satisfied = () => human.inspect(human.answerState(cells, edges)).satisfiedClues;
  cells[2] = WHITE;
  assert.deepEqual(satisfied(), new Set([1]));
  cells[2] = BLACK;
  assert.deepEqual(satisfied(), new Set([0, 1]));
  cells[4] = BLACK;
  assert.deepEqual(satisfied(), new Set([1]));
  cells[2] = UNKNOWN;
  assert.deepEqual(satisfied(), new Set([0, 1]));
});

test('live conflicts use dots for arrow totals and crosses around required cells', () => {
  const grid = makeGrid(5);
  const human = makeHuman(grid, [{ cell: 0, direction: 'E', count: 2 }]);
  const cells = Array(grid.count).fill(UNKNOWN), edges = Array(grid.edgeCount).fill(UNKNOWN);
  for (const cell of [1, 3, 4]) cells[cell] = WHITE;
  assert.ok(human.inspectVisibleConflicts(cells, edges).wrongCells.has(0));
  assert.equal(human.inspect(human.answerState(cells, edges)).issues.length, 0);

  cells[12] = WHITE;
  const crosses = incident(grid, 12).slice(0, 3);
  for (const edge of crosses) edges[edge] = OFF;
  const warnings = human.inspectVisibleConflicts(cells, edges);
  assert.ok(warnings.wrongCells.has(12));
  assert.ok(crosses.every((edge) => warnings.invalid.has(edge)));
});

test('live conflicts leave overlapping arrow deductions and forced black cells to the player', () => {
  const grid = makeGrid(7), cells = Array(grid.count).fill(UNKNOWN), edges = Array(grid.edgeCount).fill(UNKNOWN);
  const human = makeHuman(grid, [{ cell: 0, direction: 'E', count: 2 }, { cell: 3, direction: 'E', count: 1 }]);
  cells[1] = cells[2] = WHITE;
  const empty = { wrongCells: new Set(), invalid: new Set() };
  assert.deepEqual(human.inspectVisibleConflicts(cells, edges), empty);

  cells.fill(UNKNOWN);
  const [a, b] = [23, 24];
  const shared = grid.incident[a * 4];
  for (const cell of [a, b]) for (const edge of incident(grid, cell)) {
    if (edge !== shared) edges[edge] = OFF;
  }
  assert.deepEqual(human.inspectVisibleConflicts(cells, edges), empty);
});

test('live arrow checks count open cells without inferring how the black cells must fit', () => {
  const grid = makeGrid(7), human = makeHuman(grid, [{ cell: 0, direction: 'E', count: 3 }]);
  const cells = Array(grid.count).fill(UNKNOWN), edges = Array(grid.edgeCount).fill(UNKNOWN);
  for (const cell of [4, 5, 6]) cells[cell] = WHITE;
  assert.ok(human.inspect(human.state(cells, edges)).wrongCells.has(0));
  assert.equal(human.inspectVisibleConflicts(cells, edges).wrongCells.has(0), false);
  cells[3] = WHITE;
  assert.ok(human.inspectVisibleConflicts(cells, edges).wrongCells.has(0));
});

test('live conflicts flag a closed loop when adjacent outside cells still need a line', () => {
  const grid = makeGrid(3);
  const human = makeHuman(grid, [6, 7, 8].map((cell) => ({ cell, direction: 'S', count: 0 })));
  const cells = Array(grid.count).fill(UNKNOWN), edges = Array(grid.edgeCount).fill(UNKNOWN);
  const loop = grid.squares[0].edges;
  for (const edge of loop) edges[edge] = ON;
  const invalid = () => human.inspectVisibleConflicts(cells, edges).invalid;
  assert.deepEqual(invalid(), new Set(loop));
  cells[5] = BLACK;
  assert.deepEqual(invalid(), new Set(loop));
  edges[loop[0]] = UNKNOWN;
  assert.equal(invalid().size, 0);
});

test('live conflicts allow a closed loop when the remaining cell can be black', () => {
  const grid = makeGrid(3);
  const cells = Array(grid.count).fill(UNKNOWN), edges = Array(grid.edgeCount).fill(UNKNOWN);
  const clues = [6, 7, 8].map((cell) => ({ cell, direction: 'S', count: 0 }));
  const loop = grid.squares[0].edges;
  for (const edge of loop) edges[edge] = ON;

  const canShade = makeHuman(grid, [...clues, { cell: 5, direction: 'N', count: 1 }]);
  assert.equal(canShade.inspectVisibleConflicts(cells, edges).invalid.size, 0);
  const mustVisit = makeHuman(grid, [...clues, { cell: 5, direction: 'N', count: 0 }]);
  assert.deepEqual(mustVisit.inspectVisibleConflicts(cells, edges).invalid, new Set(loop));
  cells[2] = WHITE;
  const dotted = canShade.inspectVisibleConflicts(cells, edges);
  assert.ok(loop.every((edge) => dotted.invalid.has(edge)));
});

test('live conflicts leave separated regions and odd boundary crossings to the player', () => {
  const grid = makeGrid(8), human = makeHuman(grid, []);
  const cells = Array(grid.count).fill(UNKNOWN), edges = Array(grid.edgeCount).fill(UNKNOWN);
  const seam = grid.cells.filter((cell) => cell % grid.size === 3).map((cell) => grid.incident[cell * 4]);
  const empty = { wrongCells: new Set(), invalid: new Set() };
  cells[9] = cells[54] = WHITE;
  for (const edge of seam) edges[edge] = OFF;
  assert.deepEqual(human.inspectVisibleConflicts(cells, edges), empty);
  for (const row of [1, 3, 6]) edges[seam[row]] = ON;
  assert.deepEqual(human.inspectVisibleConflicts(cells, edges), empty);
});

test('partial marks consistent with the solution do not produce live conflict highlights', () => {
  const grid = makeGrid(first.size), human = makeHuman(grid, first.clues);
  const clueCells = new Set(first.clues.map(({ cell }) => cell));
  const unshaded = Array(grid.count).fill(UNKNOWN);
  assert.equal(human.inspectVisibleConflicts(unshaded, first.solution.edges).invalid.size, 0);
  for (const stride of [2, 3, 5, 7]) {
    const cells = first.solution.black.map((value, cell) => clueCells.has(cell) || cell % stride ? UNKNOWN : value);
    const edges = first.solution.edges.map((value, edge) => edge % (stride + 1) ? UNKNOWN : value);
    assert.deepEqual(human.inspectVisibleConflicts(cells, edges), { wrongCells: new Set(), invalid: new Set() });
  }
});
