import { Cadical, loadCadical } from '../vendor/cadical/index.js';
import { incident, loopComponents } from './model.mjs';

export const loadExact = loadCadical;
export const SAT = 'satisfiable', UNSAT = 'unsatisfiable', UNKNOWN_RESULT = 'unknown';

export function add(solver, literals, guard = 0) {
  solver.addClause(guard ? [-guard, ...literals] : literals);
}

// Each output is equivalent to "at least i + 1 literals are true".
function thresholds(solver, literals, limit, guard) {
  if (literals.length <= 1) return literals;
  const middle = literals.length >> 1;
  const left = thresholds(solver, literals.slice(0, middle), limit, guard);
  const right = thresholds(solver, literals.slice(middle), limit, guard);
  const out = Array.from({ length: Math.min(literals.length, limit) }, () => solver.newVar());
  for (let i = 0; i <= left.length; i++) {
    for (let j = 0; j <= right.length; j++) {
      const sum = i + j;
      if (sum > 0 && sum <= out.length) {
        add(solver, [...(i ? [-left[i - 1]] : []), ...(j ? [-right[j - 1]] : []), out[sum - 1]], guard);
      }
      if (sum < out.length) {
        add(solver, [...(i < left.length ? [left[i]] : []), ...(j < right.length ? [right[j]] : []), -out[sum]], guard);
      }
    }
  }
  return out;
}

export function cardinality(solver, literals, low, high, guard = 0) {
  if (low > high || low > literals.length || high < 0) return add(solver, [], guard);
  if (high === 0 || low === literals.length) {
    for (const lit of literals) add(solver, [high === 0 ? -lit : lit], guard);
    return;
  }
  if (literals.length - low < high && high >= literals.length) {
    return cardinality(solver, literals.map((lit) => -lit), 0, literals.length - low, guard);
  }
  const cap = high < literals.length ? high + 1 : low;
  if (!cap) return;
  const out = thresholds(solver, literals, cap, guard);
  if (low > 0) add(solver, [out[low - 1]], guard);
  if (high < literals.length) add(solver, [-out[high]], guard);
}

export class ExactSolver {
  constructor(module, grid, layout, budget, seed = 0) {
    this.grid = grid;
    this.layout = layout;
    this.budget = budget;
    this.solver = new Cadical(module, { quiet: true, seed });
    this.solver.setTerminate(() => performance.now() >= budget.deadline);
    const solver = this.solver;
    this.black = grid.cells.map((cell) => layout[cell] ? 0 : solver.newVar());
    this.edges = grid.a.map((a, e) => layout[a] || layout[grid.b[e]] ? 0 : solver.newVar());
    for (const cell of grid.cells) {
      const black = this.black[cell];
      if (!black) continue;
      const edges = Array.from(incident(grid, cell), (e) => this.edges[e]).filter(Boolean);
      for (let i = 0; i < edges.length; i++) {
        add(solver, [-black, -edges[i]]);
        add(solver, [-edges[i], ...edges.filter((_, j) => i !== j)]);
        add(solver, [black, ...edges.filter((_, j) => i !== j)]);
        for (let j = i + 1; j < edges.length; j++) {
          for (let k = j + 1; k < edges.length; k++) add(solver, [-edges[i], -edges[j], -edges[k]]);
        }
      }
      if (!edges.length) add(solver, [black]);
    }
    for (const [e, a] of grid.a.entries()) {
      if (this.edges[e]) add(solver, [-this.black[a], -this.black[grid.b[e]]]);
    }
    // A nonempty cycle in an orthogonal grid contains at least four cells.
    add(solver, this.edges.filter(Boolean));
  }

  clue(cells, count, guarded = false) {
    const guard = guarded ? this.solver.newVar() : 0;
    cardinality(this.solver, cells.map((cell) => this.black[cell]).filter(Boolean), count, count, guard);
    return guard;
  }

  block(solution, includeBlack = true) {
    add(this.solver, [
      ...(includeBlack ? this.black.flatMap((v, i) => v ? [solution.black[i] ? -v : v] : []) : []),
      ...this.edges.flatMap((v, i) => v ? [solution.edges[i] ? -v : v] : []),
    ]);
  }

  fixBlack(black) {
    for (const [cell, v] of this.black.entries()) if (v) add(this.solver, [black[cell] ? v : -v]);
  }

  solve(assumptions = [], maxCuts = 100) {
    const { solver, grid, budget } = this;
    for (let cuts = 0; cuts <= maxCuts; cuts++) {
      if (performance.now() >= budget.deadline || budget.calls >= budget.maxCalls) break;
      budget.calls++;
      const decisions = budget.conflicts * 12;
      const status = solver.solve({ assumptions, conflicts: budget.conflicts, decisions });
      if (status !== SAT) return { status };
      const black = Uint8Array.from(this.black, (v) => v && solver.value(v) ? 1 : 0);
      const edges = Uint8Array.from(this.edges, (v) => v && solver.value(v) ? 1 : 0);
      const components = loopComponents(grid, edges);
      if (components.length === 1) return { status, solution: { black, edges } };
      for (const component of components) {
        const inside = new Set(component.cells);
        const loop = component.edges.map((e) => -this.edges[e]);
        const boundary = grid.a.flatMap((a, e) => this.edges[e] && inside.has(a) !== inside.has(grid.b[e]) ? [this.edges[e]] : []);
        if (budget.adjacentPairs) {
          // Each side contains an adjacent ordinary pair from one of the model's loops.
          // At least one vertex of each pair must remain white in every solution.
          add(solver, loop);
          add(solver, boundary);
        } else {
          for (const other of components) {
            if (other !== component) add(solver, [this.black[other.cells[0]], ...loop]);
          }
          const anchor = components.find((other) => other !== component).cells[0];
          add(solver, [this.black[component.cells[0]], this.black[anchor], ...boundary]);
        }
        budget.cuts++;
      }
    }
    return { status: UNKNOWN_RESULT };
  }

  dispose() {
    this.solver.dispose();
  }
}
