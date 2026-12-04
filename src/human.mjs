import { adjacent, BLACK, clueMap, DIRECTIONS, incident, loopComponents, OFF, ON, ray, UNKNOWN, WHITE } from './model.mjs';

const location = (grid, cell) => `row ${Math.floor(cell / grid.size) + 1}, column ${cell % grid.size + 1}`;
const move = (kind, index, value) => ({ kind, index, value });
const deduction = (level, rule, text, changes, cells = [], edges = [], clues = []) =>
  ({ level, rule, text, changes, cells, edges, clues });
const conflict = (rule, text, cells = [], edges = [], clues = []) =>
  ({ conflict: true, rule, text, changes: [], cells, edges, clues });

export function makeHuman(grid, clues) {
  const map = clueMap(grid, clues);
  const rays = clues.map(({ cell, direction, count }) => ({
    cells: ray(grid, cell, DIRECTIONS.indexOf(direction)), count, clues: [cell], direction,
  }));
  const differences = [];
  for (const outer of rays) for (const inner of rays) {
    if (inner === outer || inner.direction !== outer.direction || !outer.cells.includes(inner.clues[0])) continue;
    const prefix = outer.cells.indexOf(inner.clues[0]);
    differences.push({ cells: outer.cells.slice(0, prefix), count: outer.count - inner.count,
      clues: [...outer.clues, ...inner.clues] });
  }
  const neighbors = grid.cells.map((cell) => Array.from(adjacent(grid, cell)));
  const edgeLists = grid.cells.map((cell) => Array.from(incident(grid, cell)));
  const cuts = [];
  for (let i = 0; i < grid.size - 1; i++) {
    cuts.push(grid.cells.filter((cell) => cell % grid.size === i).map((cell) => grid.incident[cell * 4]));
    cuts.push(grid.cells.slice(i * grid.size, (i + 1) * grid.size).map((cell) => grid.incident[cell * 4 + 1]));
  }

  function state(cells, edges) {
    return {
      cells: Int8Array.from(grid.cells, (cell) => map[cell] ? WHITE : cells?.[cell] ?? UNKNOWN),
      edges: Int8Array.from(grid.a, (a, edge) => edges?.[edge] === ON ? ON :
        map[a] || map[grid.b[edge]] || cells?.[a] === BLACK || cells?.[grid.b[edge]] === BLACK ? OFF : edges?.[edge] ?? UNKNOWN),
    };
  }

  function answerState(cells, edges) {
    return state(Array.from(cells, (value) => value === BLACK ? BLACK : UNKNOWN),
      Array.from(edges, (value) => value === ON ? ON : UNKNOWN));
  }

  function unmarkedCellsNeedLines(inside, cells) {
    const outside = (cell) => !map[cell] && !inside.has(cell);
    // If the loop is complete, every other non-clue cell has to be black.
    if (grid.cells.some((cell) => cells[cell] === UNKNOWN && outside(cell) && neighbors[cell].some(outside))) return true;
    return rays.some(({ cells: ray, count }) => {
      let black = 0, unmarked = 0;
      for (const cell of ray) {
        if (cells[cell] === BLACK) black++;
        else if (cells[cell] === UNKNOWN && outside(cell)) unmarked++;
      }
      return black <= count && black + unmarked > count;
    });
  }

  function inspect({ cells, edges }, { live = false } = {}) {
    const degree = new Uint8Array(grid.count);
    const invalid = new Set(), wrongCells = new Set(), satisfiedClues = new Set();
    const issues = [];
    function report(problem) {
      issues.push(problem);
      for (const cell of [...problem.cells, ...problem.clues]) wrongCells.add(cell);
      for (const edge of problem.edges) invalid.add(edge);
    }
    for (const [edge, a] of grid.a.entries()) if (edges[edge] === ON) {
      const b = grid.b[edge];
      degree[a]++;
      degree[b]++;
      if (map[a] || map[b] || cells[a] === BLACK || cells[b] === BLACK) {
        report(conflict('blocked', 'A line enters a clue cell or a black cell.', [a, b], [edge]));
      }
    }
    for (const cell of grid.cells) {
      if (map[cell]) continue;
      const used = edgeLists[cell].filter((edge) => edges[edge] === ON);
      if (degree[cell] > 2) report(conflict('degree', 'There are more than two lines at this cell.', [cell], used));
      if ((cells[cell] === WHITE || used.length) && edgeLists[cell].filter((edge) => edges[edge] !== OFF).length < 2) {
        report(conflict('degree', 'A loop cell has fewer than two available edges.', [cell], used));
      }
      if (cells[cell] === BLACK) {
        const touching = neighbors[cell].filter((next) => next > cell && cells[next] === BLACK);
        if (touching.length) report(conflict('adjacent', 'Two black cells share a side.', [cell, ...touching]));
      }
    }
    for (const clue of rays) {
      const known = clue.cells.filter((cell) => cells[cell] === BLACK).length;
      if (known === clue.count) satisfiedClues.add(clue.clues[0]);
      let potential = known, previous = false;
      for (const cell of clue.cells) {
        const candidate = cells[cell] === UNKNOWN && !degree[cell];
        const place = candidate && (live || (!previous && !neighbors[cell].some((next) => cells[next] === BLACK)));
        potential += place;
        previous = place;
      }
      if (known > clue.count || potential < clue.count) {
        report(conflict('count', known > clue.count ? 'This arrow already sees too many black cells.' :
          'This arrow has too few possible black cells left.', [], [], clue.clues));
      }
    }
    const parts = loopComponents(grid, edges);
    for (const part of parts) {
      if (!part.cells.every((cell) => degree[cell] === 2)) continue;
      const inside = new Set(part.cells);
      const markedOutside = grid.cells.some((cell) => !map[cell] && !inside.has(cell) && (cells[cell] === WHITE || degree[cell]));
      if (markedOutside || (live && unmarkedCellsNeedLines(inside, cells))) {
        report(conflict('subloop', 'The loop closes while a required loop cell is still outside it.', part.cells, part.edges));
      }
    }
    return { degree, invalid, wrongCells, satisfiedClues, issues, components: parts.map((part) => part.cells),
      solved: !issues.length && parts.length === 1 && grid.cells.every((cell) =>
        map[cell] || cells[cell] === BLACK || degree[cell] === 2) };
  }

  function rayDeduction(line, cells, level, onlyExtreme) {
    const { count, clues: sources } = line;
    const target = count - line.cells.filter((cell) => cells[cell] === BLACK).length;
    const candidates = line.cells.map((cell) => cells[cell] === UNKNOWN && !neighbors[cell].some((next) => cells[next] === BLACK));
    let maximum = 0, previous = false;
    for (const available of candidates) {
      previous = available && !previous;
      maximum += previous;
    }
    if (target < 0 || target > maximum) return conflict('ray', 'These arrows cannot all reach their black-cell counts.', line.cells, [], sources);
    if (onlyExtreme && target !== 0 && target !== maximum) return null;
    // The DP keeps clue and white gaps so that nonconsecutive cells never become adjacent.
    function possible(forcedIndex = -1, forced = -1) {
      let empty = 1, black = 0;
      for (const [i, available] of candidates.entries()) {
        const nextEmpty = i === forcedIndex && forced === BLACK ? 0 : empty | black;
        black = available && (i !== forcedIndex || forced !== WHITE) ? empty << 1 : 0;
        empty = nextEmpty;
      }
      return Boolean((empty | black) & (1 << target));
    }
    const changes = [];
    for (const [i, cell] of line.cells.entries()) {
      if (!candidates[i]) continue;
      if (!possible(i, WHITE)) changes.push(move('cell', cell, BLACK));
      else if (!possible(i, BLACK)) changes.push(move('cell', cell, WHITE));
    }
    if (!changes.length) return null;
    const name = sources.length > 1 ? 'ray-difference' : target === 0 ? 'ray-filled' : 'ray-pattern';
    const text = sources.length > 1 ? 'Subtract the two clues. The cells between the arrows must account for the difference.' :
      target === 0 ? 'This arrow already has its full count. The other cells on its ray must remain white.' :
        'Every remaining placement on this arrow’s ray gives the highlighted cells the same state.';
    return deduction(level, name, text, changes, line.cells, [], sources);
  }

  function pathTest(cells, edges, status) {
    const componentOf = new Int16Array(grid.count).fill(-1);
    status.components.forEach((part, i) => { for (const cell of part) componentOf[cell] = i; });
    for (const [edge, a] of grid.a.entries()) {
      const b = grid.b[edge], part = componentOf[a];
      if (edges[edge] !== UNKNOWN || part < 0 || part !== componentOf[b] || status.degree[a] !== 1 || status.degree[b] !== 1) continue;
      if (grid.cells.some((cell) => !map[cell] && componentOf[cell] !== part && (cells[cell] === WHITE || status.degree[cell]))) {
        return deduction(2, 'subloop', 'Cross out this edge to keep the loop open for a required cell outside the path.',
          [move('edge', edge, OFF)], status.components[part], [edge]);
      }
    }
    return null;
  }

  function connectivity(cells, edges) {
    const order = new Int16Array(grid.count), low = new Int16Array(grid.count), stack = [];
    const blocks = [];
    let counter = 0;
    function visit(cell, parentEdge) {
      order[cell] = low[cell] = ++counter;
      for (const edge of edgeLists[cell]) {
        if (edge === parentEdge || edges[edge] === OFF) continue;
        const next = grid.a[edge] === cell ? grid.b[edge] : grid.a[edge];
        if (order[next]) {
          low[cell] = Math.min(low[cell], order[next]);
          if (order[next] < order[cell]) stack.push(edge);
          continue;
        }
        stack.push(edge);
        visit(next, edge);
        low[cell] = Math.min(low[cell], low[next]);
        if (low[next] < order[cell]) continue;
        const block = [];
        for (let e = stack.pop(); e !== undefined; e = stack.pop()) {
          block.push(e);
          if (e === edge) break;
        }
        if (block.length >= 4) blocks.push(block);
      }
    }
    for (const cell of grid.cells) if (!order[cell] && !map[cell] && cells[cell] !== BLACK) visit(cell, -1);
    const required = grid.cells.filter((cell) => !map[cell] && cells[cell] === WHITE);
    const used = grid.a.flatMap((_, edge) => edges[edge] === ON ? [edge] : []);
    const viable = new Set();
    for (const block of blocks) {
      const vertices = new Set(block.flatMap((edge) => [grid.a[edge], grid.b[edge]]));
      if (!required.every((cell) => vertices.has(cell)) || !used.every((edge) => block.includes(edge))) continue;
      for (const edge of block) viable.add(edge);
    }
    if (!viable.size) return conflict('connectivity', 'No single loop can reach all the required cells.', required, used);
    const changes = grid.a.flatMap((_, edge) => edges[edge] === UNKNOWN && !viable.has(edge) ? [move('edge', edge, OFF)] : []);
    return changes.length ? deduction(4, 'connectivity', 'These edges cannot belong to a single loop that reaches all required cells.',
      changes, [], changes.map(({ index }) => index)) : null;
  }

  function next(current, maxLevel = 4) {
    const { cells, edges } = current;
    const status = inspect(current);
    if (status.issues.length) return status.issues[0];
    if (status.solved) return null;
    for (const cell of grid.cells) {
      if (map[cell]) continue;
      const used = edgeLists[cell].filter((edge) => edges[edge] === ON);
      const open = edgeLists[cell].filter((edge) => edges[edge] === UNKNOWN);
      if (cells[cell] === BLACK) {
        const changes = neighbors[cell].filter((next) => cells[next] === UNKNOWN).map((next) => move('cell', next, WHITE));
        if (changes.length) return deduction(1, 'neighbor', 'A black cell cannot touch another black cell along a side.', changes, [cell, ...changes.map(({ index }) => index)]);
        if (open.length) return deduction(1, 'blocked', 'The loop cannot enter a black cell.', open.map((edge) => move('edge', edge, OFF)), [cell], open);
        continue;
      }
      if (used.length && cells[cell] === UNKNOWN) {
        return deduction(1, 'line-white', 'A cell with a line through it must be white.', [move('cell', cell, WHITE)], [cell], used);
      }
      if (open.length && (used.length === 2 || cells[cell] === WHITE && used.length + open.length === 2)) {
        const value = used.length === 2 ? OFF : ON;
        return deduction(1, 'degree', value === ON ? 'A white cell has only two available edges. The loop must use both.' :
          'The loop already uses two edges here. Cross out the rest.', open.map((edge) => move('edge', edge, value)), [cell], open);
      }
    }
    for (const line of rays) if (line.count === 0) {
      const found = rayDeduction(line, cells, 1, true);
      if (found) return found;
    }
    if (maxLevel < 2) return null;
    for (const line of rays) {
      const found = rayDeduction(line, cells, 2, true);
      if (found) return found;
    }
    for (const cell of grid.cells) {
      if (cells[cell] === UNKNOWN && edgeLists[cell].filter((edge) => edges[edge] !== OFF).length < 2) {
        return deduction(2, 'no-loop', 'The loop cannot pass through this cell with fewer than two available edges.',
          [move('cell', cell, BLACK)], [cell]);
      }
    }
    const path = pathTest(cells, edges, status);
    if (path || maxLevel < 3) return path;
    for (const line of [...differences, ...rays]) {
      const found = rayDeduction(line, cells, 3, false);
      if (found) return found;
    }
    if (maxLevel < 4) return null;
    for (const cut of cuts) {
      const open = cut.filter((edge) => edges[edge] === UNKNOWN);
      if (open.length > 1) continue;
      const parity = cut.filter((edge) => edges[edge] === ON).length % 2;
      if (!open.length && parity) return conflict('even-crossings', 'A closed loop cannot cross this border an odd number of times.', [], cut);
      if (open.length) return deduction(4, 'even-crossings', 'A closed loop crosses any full row or column boundary an even number of times.',
        [move('edge', open[0], parity ? ON : OFF)], [], cut);
    }
    const white = [0, 0], unknown = [[], []];
    for (const cell of grid.cells) {
      if (map[cell]) continue;
      const color = grid.color[cell];
      if (cells[cell] === WHITE) white[color]++;
      else if (cells[cell] === UNKNOWN) unknown[color].push(cell);
    }
    for (const color of [0, 1]) {
      const opposite = 1 - color;
      const gap = white[opposite] - white[color] - unknown[color].length;
      if (gap > 0) return conflict('checkerboard', 'The loop cannot visit equal numbers of both checkerboard colors.');
      if (gap === 0 && unknown[0].length + unknown[1].length) {
        const changes = [...unknown[color].map((cell) => move('cell', cell, WHITE)),
          ...unknown[opposite].map((cell) => move('cell', cell, BLACK))];
        return deduction(4, 'checkerboard', 'A closed loop visits equal numbers of both checkerboard colors. The remaining cells must preserve that balance.',
          changes, changes.map(({ index }) => index));
      }
    }
    return connectivity(cells, edges);
  }

  function apply(current, changes) {
    for (const { kind, index, value } of changes) {
      if (kind === 'edge') current.edges[index] = value;
      else {
        current.cells[index] = value;
        if (value === BLACK) for (const edge of edgeLists[index]) if (current.edges[edge] !== ON) current.edges[edge] = OFF;
      }
    }
  }

  function nextDeduction(current, maxLevel = 4) {
    const easy = next(current, Math.min(4, maxLevel));
    if (easy || maxLevel < 5 || inspect(current).solved) return easy;
    const probes = grid.cells.filter((cell) => current.cells[cell] === UNKNOWN)
      .sort((a, b) => neighbors[a].filter((cell) => current.cells[cell] === UNKNOWN).length -
        neighbors[b].filter((cell) => current.cells[cell] === UNKNOWN).length)
      .map((cell) => ['cell', cell]);
    probes.push(...grid.a.flatMap((_, edge) => current.edges[edge] === UNKNOWN ? [['edge', edge]] : []));
    for (const [kind, index] of probes.slice(0, 18)) {
      for (const value of [0, 1]) {
        const trial = { cells: current.cells.slice(), edges: current.edges.slice() };
        apply(trial, [move(kind, index, value)]);
        for (let step = 0; step < 16; step++) {
          const found = next(trial, 3);
          if (!found) break;
          if (found.conflict) {
            const describe = kind === 'cell' ? `${value === BLACK ? 'Shading' : 'Keeping'} ${location(grid, index)} ${value === BLACK ? 'black' : 'white'}` :
              value === ON ? 'Drawing the highlighted line' : 'Crossing out the highlighted edge';
            return deduction(5, 'contradiction', `${describe} leads to a contradiction. ${found.text}`,
              [move(kind, index, 1 - value)], kind === 'cell' ? [index] : [], kind === 'edge' ? [index] : [], found.clues);
          }
          apply(trial, found.changes);
        }
      }
    }
    return null;
  }

  function inspectVisibleConflicts(cellMarks, edgeMarks) {
    const { degree, wrongCells, invalid, issues } = inspect(state(cellMarks, edgeMarks), { live: true });
    for (const problem of issues) {
      if (problem.rule !== 'degree') continue;
      for (const cell of problem.cells) {
        if (degree[cell] >= 2) continue;
        for (const edge of edgeLists[cell]) if (edgeMarks[edge] === OFF) invalid.add(edge);
      }
    }
    return { wrongCells, invalid };
  }

  function nextAnswerMove(initial, maxLevel = 4) {
    const current = { cells: initial.cells.slice(), edges: initial.edges.slice() };
    for (let step = 0; step < grid.count + grid.edgeCount; step++) {
      const found = nextDeduction(current, maxLevel);
      if (!found || found.conflict) return found;
      const changes = found.changes.filter(({ kind, value }) => kind === 'cell' ? value === BLACK : value === ON);
      if (changes.length) {
        const plural = changes.length > 1 ? 's' : '';
        const instruction = changes[0].kind === 'cell' ?
          `Shade the highlighted cell${plural} black.` : `Draw the highlighted line${plural}.`;
        return { ...found, text: `${found.text} ${instruction}`, changes, cells: [], edges: [] };
      }
      apply(current, found.changes);
    }
    return null;
  }

  function solve(maxLevel = 5, maxSteps = grid.count + grid.edgeCount) {
    const current = state(), steps = [0, 0, 0, 0, 0, 0];
    let chain = 0, longestChain = 0;
    for (let i = 0; i < maxSteps; i++) {
      const found = nextDeduction(current, maxLevel);
      if (!found || found.conflict) break;
      steps[found.level]++;
      chain = found.level <= 2 ? chain + 1 : 0;
      longestChain = Math.max(longestChain, chain);
      apply(current, found.changes);
    }
    const result = inspect(current);
    return { solved: result.solved, conflict: result.issues.length > 0, steps, longestChain,
      remaining: current.cells.filter((value) => value === UNKNOWN).length +
        current.edges.filter((value) => value === UNKNOWN).length };
  }
  return { state, answerState, inspect, inspectVisibleConflicts, nextDeduction, nextAnswerMove, apply, solve };
}
