import { ARROWS, BLACK, DIRECTIONS, OFF, ON, ray, UNKNOWN, WHITE } from './model.mjs';
import { acceptsMark } from './player-marks.mjs';

function assignPathColors(paths, cellCount, previous) {
  const colors = new Int16Array(cellCount).fill(-1);
  const used = new Set();
  const uncolored = [];
  const assign = (path, color) => {
    used.add(color);
    for (const cell of path) colors[cell] = color;
  };

  // Preserve existing colors first. If a path splits, its longer part keeps the color.
  for (const path of [...paths].sort((a, b) => b.length - a.length)) {
    const overlap = new Map();
    for (const cell of path) {
      const color = previous?.[cell] ?? -1;
      if (color >= 0 && !used.has(color)) overlap.set(color, (overlap.get(color) ?? 0) + 1);
    }
    let best = -1, mostShared = 0;
    for (const [color, shared] of overlap) {
      if (shared > mostShared) {
        best = color;
        mostShared = shared;
      }
    }
    if (best >= 0) assign(path, best);
    else uncolored.push(path);
  }
  let next = 0;
  for (const path of uncolored) {
    while (used.has(next)) next++;
    assign(path, next++);
  }
  return colors;
}

export function setupBoard(canvas, read, edit, commit, announce) {
  const ctx = canvas.getContext('2d');
  let gesture = null, cursor = -1, frame = 0, printing = false;
  let pathColors = null, selectedClue = -1, keyboardCursor = false;
  const label = (cell, size) => `Row ${Math.floor(cell / size) + 1}, column ${cell % size + 1}`;

  function draw() {
    frame = 0;
    const { grid, clues, marks, trials, discardedStart, status, conflicts, settings, hint, checked } = read();
    if (!grid) return;
    const { size, count, a, b, color, edgeCount } = grid;
    const pixels = Math.max(1, Math.round(canvas.clientWidth * devicePixelRatio));
    if (canvas.width !== pixels || canvas.height !== pixels) canvas.width = canvas.height = pixels;
    const unit = pixels / size, css = getComputedStyle(canvas);
    const ink = (name) => css.getPropertyValue(name).trim();
    const x = (cell) => (cell % size + .5) * unit;
    const y = (cell) => (Math.floor(cell / size) + .5) * unit;
    ctx.fillStyle = printing ? '#fff' : ink('--paper');
    ctx.fillRect(0, 0, pixels, pixels);
    const clue = clues[selectedClue];
    const highlighted = !printing && clue ? new Set([selectedClue, ...ray(grid, selectedClue, DIRECTIONS.indexOf(clue.direction))]) : new Set();
    const hints = new Set([...(hint?.cells ?? []), ...(hint?.clues ?? []),
      ...(hint?.changes.filter(({ kind }) => kind === 'cell').map(({ index }) => index) ?? [])]);
    const hintEdges = new Set([...(hint?.edges ?? []),
      ...(hint?.changes.filter(({ kind }) => kind === 'edge').map(({ index }) => index) ?? [])]);
    const black = (cell) => !printing && marks[edgeCount + cell] === BLACK;
    const trialCell = (cell) => trials.some(({ base }) => base[edgeCount + cell] !== marks[edgeCount + cell]);
    for (let cell = 0; cell < count; cell++) {
      if (black(cell)) ctx.fillStyle = ink('--block');
      else if (hints.has(cell) && !printing) ctx.fillStyle = ink('--warm');
      else if (highlighted.has(cell)) ctx.fillStyle = ink('--ray');
      else if (clues[cell]) {
        const gray = settings.graySatisfiedClues && status.satisfiedClues.has(cell);
        ctx.fillStyle = printing ? '#e5e5e5' : ink(gray ? '--clue-satisfied' : '--clue');
      } else if (!printing && settings.parity && color[cell]) ctx.fillStyle = ink('--checker');
      else continue;
      ctx.fillRect(x(cell) - unit / 2, y(cell) - unit / 2, unit, unit);
    }
    ctx.lineWidth = devicePixelRatio * .8;
    ctx.strokeStyle = printing ? '#aaa' : ink('--grid');
    ctx.beginPath();
    for (let i = 1; i < size; i++) {
      ctx.moveTo(i * unit, 0); ctx.lineTo(i * unit, pixels);
      ctx.moveTo(0, i * unit); ctx.lineTo(pixels, i * unit);
    }
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = printing ? '#111' : ink('--text');
    ctx.font = `650 ${unit * .44}px ${ink('--body')}`;
    for (let cell = 0; cell < count; cell++) {
      if (!clues[cell]) continue;
      const { count: number, direction } = clues[cell];
      const arrow = ARROWS[DIRECTIONS.indexOf(direction)];
      if (direction === 'E' || direction === 'W') {
        ctx.fillText(arrow, x(cell), y(cell) - unit * .22);
        ctx.fillText(String(number), x(cell), y(cell) + unit * .22);
      } else {
        const text = `${number}${arrow}`;
        const roomOnRight = unit * .46 - ctx.measureText(text).width / 2;
        const shift = Math.max(0, Math.min(unit * .08, roomOnRight));
        ctx.fillText(text, x(cell) + shift, y(cell));
      }
    }
    if (printing) return;

    const showCheckErrors = checked && settings.showCheckErrors;
    for (let cell = 0; cell < count; cell++) {
      const wrong = checked ? showCheckErrors && checked.cells.has(cell) : settings.errors && conflicts.wrongCells.has(cell);
      const trial = trialCell(cell);
      if (wrong || hints.has(cell) || (trial && black(cell)) || cell === selectedClue) {
        ctx.strokeStyle = ink(wrong ? '--board-error' : hints.has(cell) ? '--board-hint' : trial ? '--board-trial' : '--accent');
        ctx.lineWidth = Math.max(devicePixelRatio, unit * .055);
        const inset = unit * .40;
        ctx.strokeRect(x(cell) - inset, y(cell) - inset, inset * 2, inset * 2);
      }
    }

    pathColors = settings.colorLines ? assignPathColors(status.components, count, pathColors) : null;
    const palette = pathColors ? ink('--board-path-palette').split(/\s+/) : [];
    const lightness = ink('--board-path-lightness');
    if (keyboardCursor && cursor >= 0 && cursor < count && document.activeElement === canvas) {
      ctx.strokeStyle = ink('--board-line');
      ctx.lineWidth = Math.max(1.5 * devicePixelRatio, unit * .055);
      ctx.strokeRect(x(cursor) - unit * .39, y(cursor) - unit * .39, unit * .78, unit * .78);
    }

    const gap = Math.max(unit * .11, 2 * devicePixelRatio);
    const cross = (cx, cy) => {
      ctx.beginPath();
      ctx.moveTo(cx - gap, cy - gap);
      ctx.lineTo(cx + gap, cy + gap);
      ctx.moveTo(cx - gap, cy + gap);
      ctx.lineTo(cx + gap, cy - gap);
      ctx.stroke();
    };
    ctx.lineCap = 'round';
    for (let edge = 0; edge < edgeCount; edge++) {
      const from = a[edge], to = b[edge], value = marks[edge];
      const autoCross = value === UNKNOWN && settings.blocked && (clues[from] || clues[to] ||
        black(from) || black(to) || status.degree[from] >= 2 || status.degree[to] >= 2);
      const cx = (x(from) + x(to)) / 2, cy = (y(from) + y(to)) / 2;
      if (hintEdges.has(edge)) {
        ctx.fillStyle = ink('--warm');
        ctx.beginPath();
        ctx.arc(cx, cy, unit * .26, 0, Math.PI * 2);
        ctx.fill();
      }
      if (value === UNKNOWN && !autoCross) continue;
      const error = checked ? showCheckErrors && checked.edges.has(edge) : settings.errors && conflicts.invalid.has(edge);
      const trialMark = trials.some(({ base }) => base[edge] !== value);
      if (!error && value === ON && pathColors) {
        const index = pathColors[from];
        ctx.strokeStyle = palette[index] ?? `hsl(${(index * 137.508) % 360} 45% ${lightness})`;
      } else {
        ctx.strokeStyle = ink(error ? '--board-error' : trialMark ? '--board-trial' :
          value === ON ? '--board-line' : autoCross ? '--board-neutral' : '--board-mark');
      }
      ctx.lineWidth = value === ON ? unit * .115 : Math.max(devicePixelRatio, unit * .046);
      if (value === ON) {
        ctx.setLineDash(error || trialMark ? [unit * .15, unit * .11] : []);
        ctx.beginPath();
        ctx.moveTo(x(from), y(from));
        ctx.lineTo(x(to), y(to));
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        cross(cx, cy);
        if (error || trialMark) {
          ctx.beginPath();
          ctx.arc(cx, cy, unit * .2, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }

    for (let cell = 0; cell < count; cell++) {
      if (clues[cell] || status.degree[cell] || marks[edgeCount + cell] !== WHITE) continue;
      ctx.fillStyle = ink(trialCell(cell) ? '--board-trial' : '--board-mark');
      ctx.beginPath();
      ctx.arc(x(cell), y(cell), unit * .09, 0, Math.PI * 2);
      ctx.fill();
    }

    const starts = new Map();
    for (const [index, trial] of trials.entries()) {
      if (trial.startEdge !== null) starts.set(trial.startEdge, index + 1);
    }
    if (discardedStart) starts.set(discardedStart.edge, discardedStart.level);
    if (!starts.size) return;

    const fontSize = Math.max(10 * devicePixelRatio, Math.min(12 * devicePixelRatio, unit * .28));
    const labelGap = 2 * devicePixelRatio;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const [edge, level] of starts) {
      if (edge >= edgeCount) {
        const cell = edge - edgeCount;
        ctx.font = `${discardedStart?.edge === edge ? 'italic ' : ''}650 ${fontSize}px ${ink('--body')}`;
        ctx.fillStyle = ink(black(cell) ? '--paper' : '--board-hint');
        ctx.fillText(String(level), x(cell) - unit * .3, y(cell) - unit * .3);
        continue;
      }
      const from = a[edge], to = b[edge], text = String(level);
      const discarded = discardedStart?.edge === edge;
      const horizontal = to - from === 1;
      const midX = (x(from) + x(to)) / 2, midY = (y(from) + y(to)) / 2;
      ctx.font = `${discarded ? 'italic ' : ''}650 ${fontSize}px ${ink('--body')}`;
      ctx.fillStyle = ink(discarded ? '--board-hint' : '--accent');
      if (horizontal) {
        const offset = fontSize / 2 + labelGap;
        ctx.fillText(text, midX, midY + (midY < fontSize + labelGap ? offset : -offset));
      } else {
        const width = ctx.measureText(text).width;
        const offset = width / 2 + labelGap;
        ctx.fillText(text, midX + (midX + width + labelGap > pixels ? -offset : offset), midY);
      }
    }
    ctx.restore();
  }

  function paint() {
    if (!frame) frame = requestAnimationFrame(draw);
  }

  function point(event) {
    const rect = canvas.getBoundingClientRect(), size = read().grid.size;
    return {
      x: (event.clientX - rect.left - canvas.clientLeft) * size / canvas.clientWidth,
      y: (event.clientY - rect.top - canvas.clientTop) * size / canvas.clientHeight,
    };
  }

  function cellAt({ x, y }, size) {
    return x >= 0 && y >= 0 && x < size && y < size ? Math.floor(y) * size + Math.floor(x) : -1;
  }

  function edgeAt({ x, y }, grid) {
    const { size, incident } = grid;
    const col = Math.round(x), row = Math.round(y);
    const vertical = col > 0 && col < size ? Math.abs(x - col) : Infinity;
    const horizontal = row > 0 && row < size ? Math.abs(y - row) : Infinity;
    if (Math.min(vertical, horizontal) > .20) return -1;
    return vertical <= horizontal ? incident[(Math.floor(y) * size + col - 1) * 4] :
      incident[((row - 1) * size + Math.floor(x)) * 4 + 1];
  }

  function apply(index, tool) {
    const { marks, grid, clues } = read();
    if (index < 0 || !acceptsMark(grid, clues, marks, index, tool)) return;
    if (gesture.value === undefined) gesture.value = marks[index] === tool ? UNKNOWN : tool;
    if (gesture.value === UNKNOWN && marks[index] !== tool) return;
    if (edit(index, gesture.value)) gesture.didEdit = true;
  }

  function focusClue(cell) {
    if (!read().clues[cell]) return false;
    selectedClue = selectedClue === cell ? -1 : cell;
    const clue = read().clues[cell];
    if (selectedClue >= 0) announce(`${label(cell, read().grid.size)}, ${clue.count} ${['right', 'down', 'left', 'up'][DIRECTIONS.indexOf(clue.direction)]}`);
    paint();
    return true;
  }

  function moveTo(p) {
    const { grid } = read(), size = grid.size;
    const { last, cell } = gesture;
    const dx = p.x - last.x, dy = p.y - last.y;
    const steps = Math.max(1, Math.min(200, Math.ceil(Math.hypot(dx, dy) * 6)));
    let previous = cell;
    for (let i = 1; i <= steps; i++) {
      const next = cellAt({ x: last.x + dx * i / steps, y: last.y + dy * i / steps }, size);
      if (next === previous) continue;
      gesture.crossedCell = true;
      if (previous >= 0 && next >= 0) {
        const colDelta = next % size - previous % size;
        const rowDelta = Math.floor(next / size) - Math.floor(previous / size);
        if (Math.abs(colDelta) + Math.abs(rowDelta) === 1) {
          const direction = colDelta === 1 ? 0 : rowDelta === 1 ? 1 : colDelta === -1 ? 2 : 3;
          apply(grid.incident[previous * 4 + direction], gesture.tool);
        }
      }
      previous = next;
    }
    gesture.cell = previous;
    gesture.last = p;
  }

  function held(event) {
    return gesture.touch && event.timeStamp - gesture.startedAt >= 450;
  }

  function drag(event, p) {
    if (!gesture.dragging) {
      if (Math.hypot(p.x - gesture.start.x, p.y - gesture.start.y) < .26) return;
      gesture.dragging = true;
      if (held(event)) gesture.tool = OFF;
      selectedClue = -1;
    }
    moveTo(p);
  }

  function stop(event, click = false) {
    if (!gesture || event.pointerId !== gesture.id) return;
    if (click) {
      const p = point(event);
      drag(event, p);
      if (!gesture.crossedCell) {
        const { grid } = read();
        const cell = cellAt(p, grid.size);
        if (cell >= 0) {
          const note = gesture.right || held(event);
          const edge = note ? edgeAt(p, grid) : -1;
          if (edge >= 0) {
            selectedClue = -1;
            apply(edge, OFF);
          } else if (!focusClue(cell)) {
            selectedClue = -1;
            apply(grid.edgeCount + cell, note ? WHITE : BLACK);
          }
        }
      }
    }
    const changed = gesture.didEdit;
    gesture = null;
    if (changed) commit();
    paint();
  }

  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  canvas.addEventListener('pointerdown', (event) => {
    const { grid, paused } = read();
    if (!grid || paused || gesture || ![0, 2].includes(event.button)) return;
    canvas.focus({ preventScroll: true });
    const p = point(event), right = event.button === 2;
    gesture = { id: event.pointerId, start: p, last: p, cell: cellAt(p, grid.size),
      right, tool: right ? OFF : ON, touch: event.pointerType === 'touch', startedAt: event.timeStamp };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (gesture?.id !== event.pointerId || read().paused) return;
    drag(event, point(event));
  });
  canvas.addEventListener('pointerup', (event) => stop(event, true));
  canvas.addEventListener('pointercancel', stop);
  canvas.addEventListener('lostpointercapture', stop);

  document.addEventListener('pointerdown', () => {
    if (!keyboardCursor) return;
    keyboardCursor = false;
    paint();
  }, { capture: true });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Tab') keyboardCursor = true;
  }, { capture: true });
  canvas.addEventListener('focus', () => {
    if (cursor < 0 && read().clues) cursor = 0;
    paint();
  });
  canvas.addEventListener('blur', paint);
  canvas.addEventListener('keydown', (event) => {
    const { grid, clues, marks, keyboardTool, paused } = read();
    const direction = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].indexOf(event.key);
    if (!grid || paused || cursor < 0 || event.altKey || event.metaKey || event.ctrlKey) return;
    const key = event.key.toLowerCase();
    if (direction >= 0 || ['b', 'w', 'l', 'x', 'enter'].includes(key)) {
      keyboardCursor = true;
      paint();
    }
    if (key === 'enter' && clues[cursor]) {
      event.preventDefault();
      focusClue(cursor);
    }
    if ((key === 'b' || key === 'w') && !clues[cursor]) {
      event.preventDefault();
      const index = grid.edgeCount + cursor, tool = key === 'b' ? BLACK : WHITE;
      const value = marks[index] === tool ? UNKNOWN : tool;
      if (edit(index, value)) {
        commit();
        announce(`${label(cursor, grid.size)}, ${value < 0 ? 'unmarked' : value === BLACK ? 'black' : 'dot'}`);
      }
    }
    if (direction < 0) return;
    event.preventDefault();
    const next = grid.neighbors[4 * cursor + direction], edge = grid.incident[4 * cursor + direction];
    if (next < 0) return;
    if (event.shiftKey && !clues[cursor] && !clues[next]) {
      edit(edge, marks[edge] === keyboardTool ? UNKNOWN : keyboardTool);
      commit();
    }
    cursor = next;
    const paths = grid.incident.slice(4 * cursor, 4 * cursor + 4);
    const directions = ['right', 'down', 'left', 'up'];
    const connections = [...paths].flatMap((e, d) => marks[e] === ON ? ['line ' + directions[d]] :
      marks[e] === OFF ? ['cross ' + directions[d]] : []);
    const clue = clues[cursor], mark = marks[grid.edgeCount + cursor];
    const description = clue ? `clue ${clue.count} ${directions[DIRECTIONS.indexOf(clue.direction)]}` :
      mark === BLACK ? 'black cell' : mark === WHITE ? 'dot' : 'unmarked cell';
    announce(`${label(cursor, grid.size)}, ${description}${connections.length ? ', ' + connections.join(', ') : ''}`);
    paint();
  });

  new ResizeObserver(paint).observe(canvas);
  window.addEventListener('beforeprint', () => { printing = true; draw(); });
  window.addEventListener('afterprint', () => { printing = false; paint(); });
  return { paint, reset() {
    cursor = read().grid ? 0 : -1;
    selectedClue = -1;
    gesture = null;
    pathColors = null;
    paint();
  },
    busy() { return gesture !== null; } };
}
