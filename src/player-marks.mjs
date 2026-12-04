import { BLACK, incident, OFF, ON, UNKNOWN, WHITE } from './model.mjs';

export function acceptsMark(grid, clues, marks, index, value) {
  const { a, b, edgeCount } = grid;
  if (index < edgeCount) {
    const from = a[index], to = b[index];
    return !clues[from] && !clues[to] && marks[edgeCount + from] !== BLACK &&
      marks[edgeCount + to] !== BLACK && (value !== OFF || marks[index] !== ON);
  }

  const cell = index - edgeCount;
  return !clues[cell] && (value !== WHITE || marks[index] !== BLACK &&
    !incident(grid, cell).some((edge) => marks[edge] === ON));
}

// Apply a mark that passed acceptsMark. The caller records the whole edit as one move.
export function setMark(grid, marks, index, value) {
  marks[index] = value;
  if (index >= grid.edgeCount && value === BLACK) {
    for (const edge of incident(grid, index - grid.edgeCount)) marks[edge] = UNKNOWN;
  } else if (index < grid.edgeCount && value === ON) {
    for (const cell of [grid.a[index], grid.b[index]]) {
      const slot = grid.edgeCount + cell;
      if (marks[slot] === WHITE) marks[slot] = UNKNOWN;
    }
  }
}

export function normalizeMarks(grid, clues, saved) {
  const marks = [...saved];
  for (const [edge, from] of grid.a.entries()) {
    const to = grid.b[edge];
    if (clues[from] || clues[to] || marks[grid.edgeCount + from] === BLACK || marks[grid.edgeCount + to] === BLACK) {
      marks[edge] = UNKNOWN;
    }
  }
  for (const cell of grid.cells) {
    const index = grid.edgeCount + cell;
    if (clues[cell] || marks[index] === WHITE && incident(grid, cell).some((edge) => marks[edge] === ON)) {
      marks[index] = UNKNOWN;
    }
  }
  return marks;
}

export function answerDifferences(grid, marks, solution) {
  const cells = new Set(), edges = new Set();
  for (let edge = 0; edge < grid.edgeCount; edge++) {
    if (marks[edge] === ON && solution.edges[edge] !== ON) edges.add(edge);
  }
  for (const cell of grid.cells) {
    if (marks[grid.edgeCount + cell] === BLACK && solution.black[cell] !== BLACK) cells.add(cell);
  }
  return { cells, edges };
}
