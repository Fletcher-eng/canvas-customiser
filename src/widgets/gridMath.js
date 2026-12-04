/*
 * gridMath.js: the layout rules of the widget grid, with no page access, so
 * every rule can be tested in Node. An item is {id, col, row, cols, rows} on
 * a grid of COLUMNS columns and endless rows. Every function returns new
 * items and never changes the ones it was given, so a drag preview can be
 * worked out many times a second and thrown away.
 *
 * The rules are the ones Canvas's own Customize dashboard and most grid
 * dashboards use: no two items overlap, an item dropped on another pushes it
 * down, and gaps float up, so there is never an empty row above an item.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});
  if (CO.gridMath) return;

  const COLUMNS = 12;
  const MAX_ROWS = 24;
  // The window an old pixel layout was most likely made in. Only used to
  // turn saved x, y, w, h into cells once.
  const REF = { w: 1280, h: 800, row: 80 };

  function int(n, lo, hi) {
    const v = Math.round(Number(n)) || 0;
    return Math.min(hi, Math.max(lo, v));
  }

  function copy(it) {
    return { ...it };
  }

  // A span wider than the grid is cut down first, then the item is moved
  // left until it fits, so its right edge never leaves the grid.
  function clampToColumns(it, columns = COLUMNS) {
    const cols = int(it.cols, 1, columns);
    return { ...it, cols, col: int(it.col, 0, columns - cols), row: int(it.row, 0, 100000), rows: int(it.rows, 1, MAX_ROWS) };
  }

  function overlaps(a, b) {
    return a.col < b.col + b.cols && b.col < a.col + a.cols && a.row < b.row + b.rows && b.row < a.row + a.rows;
  }

  function hitsAt(placed, it, row) {
    const probe = { col: it.col, cols: it.cols, row, rows: it.rows };
    return placed.some((p) => p.id !== it.id && overlaps(p, probe));
  }

  // Reading order: top to bottom, then left to right. A tie keeps the order
  // the items came in, and the item named first wins it.
  function ordered(list, firstId) {
    return list
      .map((it, i) => ({ it, i }))
      .sort((a, b) => a.it.row - b.it.row || a.it.col - b.it.col
        || (a.it.id === firstId ? -1 : b.it.id === firstId ? 1 : a.i - b.i))
      .map((x) => x.it);
  }

  // Vertical compaction. Each item rises until something is in the way,
  // then drops past anything it still overlaps. Overlapping input, such as
  // a hand edited settings file, comes out with no overlaps.
  function compact(items, columns = COLUMNS, firstId) {
    const placed = [];
    for (const raw of ordered(items.map((it) => clampToColumns(it, columns)), firstId)) {
      const it = copy(raw);
      let r = it.row;
      while (r > 0 && !hitsAt(placed, it, r - 1)) r--;
      while (hitsAt(placed, it, r)) r++;
      it.row = r;
      placed.push(it);
    }
    // Hand back the input order, so callers can match items by position.
    const out = new Map(placed.map((p) => [p.id, p]));
    return items.map((it) => out.get(it.id)).filter(Boolean);
  }

  // Puts one item first, then lets every other item make room. Moving down
  // onto an item lets that item hop above, which is what makes dragging a
  // widget below its neighbour work at all under compaction.
  function settle(list, m, allowUp, columns) {
    const placed = [m];
    for (const it of ordered(list.filter((x) => x.id !== m.id))) {
      let r = it.row;
      if (overlaps({ ...it, row: r }, m)) {
        const up = Math.max(0, m.row - it.rows);
        r = allowUp && !hitsAt(placed, it, up) ? up : m.row + m.rows;
      }
      while (hitsAt(placed, it, r)) r++;
      it.row = r;
      placed.push(it);
    }
    return compact(list, columns, m.id);
  }

  function find(list, id) {
    return list.find((it) => it.id === id) || null;
  }

  function place(items, id, col, row, columns = COLUMNS) {
    const list = items.map((it) => clampToColumns(it, columns));
    const m = find(list, id);
    if (!m) return list;
    m.col = int(col, 0, columns - m.cols);
    m.row = int(row, 0, 100000);
    return settle(list, m, true, columns);
  }

  // min is the smallest size the widget type allows.
  function resize(items, id, cols, rows, min = {}, columns = COLUMNS) {
    const list = items.map((it) => clampToColumns(it, columns));
    const m = find(list, id);
    if (!m) return list;
    m.cols = int(cols, Math.min(columns, min.cols || 1), columns - m.col);
    m.rows = int(rows, min.rows || 1, MAX_ROWS);
    return settle(list, m, false, columns);
  }

  function bottom(items) {
    return items.reduce((n, it) => Math.max(n, it.row + it.rows), 0);
  }

  // The highest free spot, scanning rows from the top and columns from the
  // left, so a new widget lands where the eye expects it.
  function firstFreeSlot(items, cols, rows, columns = COLUMNS) {
    const c = int(cols, 1, columns);
    const r = int(rows, 1, MAX_ROWS);
    const list = items.map((it) => clampToColumns(it, columns));
    for (let row = 0; row <= bottom(list); row++) {
      for (let col = 0; col + c <= columns; col++) {
        if (!list.some((p) => overlaps(p, { col, row, cols: c, rows: r }))) return { col, row };
      }
    }
    return { col: 0, row: bottom(list) };
  }

  // Narrow screens get a derived layout that is never saved. Six columns
  // halve each span, never below two; one column stacks in reading order.
  function collapse(items, columnsNow) {
    if (columnsNow >= COLUMNS) return compact(items, COLUMNS);
    const base = compact(items, COLUMNS);
    if (columnsNow <= 1) {
      let row = 0;
      const out = new Map();
      for (const it of ordered(base)) {
        out.set(it.id, { ...it, col: 0, cols: 1, row });
        row += it.rows;
      }
      return base.map((it) => out.get(it.id));
    }
    const k = COLUMNS / columnsNow;
    // Halved spans no longer line up the way the 12 column layout did, so
    // each widget, in reading order, takes the first free spot from the top,
    // trying its own column first. Plain scaling left holes beside widgets.
    const placed = [];
    const out = new Map();
    for (const it of ordered(base)) {
      const cols = Math.min(columnsNow, Math.max(2, Math.round(it.cols / k)));
      const want = Math.min(Math.floor(it.col / k), columnsNow - cols);
      const tries = [want];
      for (let c = 0; c <= columnsNow - cols; c++) if (c !== want) tries.push(c);
      let spot = null;
      for (let row = 0; !spot; row++) {
        for (const col of tries) {
          const cand = { ...it, col, row, cols };
          if (!placed.some((p) => overlaps(p, cand))) {
            spot = cand;
            break;
          }
        }
      }
      placed.push(spot);
      out.set(it.id, spot);
    }
    return compact(base.map((it) => out.get(it.id)), columnsNow);
  }

  // The same mapping the settings migration does in core, kept here so the
  // tests can prove the two agree.
  function fromPixels(it) {
    const colW = REF.w / COLUMNS;
    const c = (n, d, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number(n) / d) || 0));
    const cols = c(it.w, colW, 1, COLUMNS);
    return {
      col: Math.min(c(it.x * REF.w, colW, 0, COLUMNS - 1), COLUMNS - cols),
      row: c(it.y * REF.h, REF.row, 0, 999),
      cols,
      rows: c(it.h, REF.row, 1, MAX_ROWS),
    };
  }

  function same(a, b) {
    if (a.length !== b.length) return false;
    return a.every((x, i) => b[i] && x.id === b[i].id && x.col === b[i].col && x.row === b[i].row && x.cols === b[i].cols && x.rows === b[i].rows);
  }

  CO.gridMath = { COLUMNS, MAX_ROWS, REF, clampToColumns, overlaps, compact, place, resize, firstFreeSlot, collapse, fromPixels, bottom, same };
})();
