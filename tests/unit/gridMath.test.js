"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["widgets/gridMath.js"]);
const G = CO.gridMath;

const it = (id, col, row, cols, rows) => ({ id, col, row, cols, rows });
const pos = (list) => Object.fromEntries(plain(list).map((x) => [x.id, [x.col, x.row, x.cols, x.rows]]));

function noOverlap(list, columns = 12) {
  for (const a of list) {
    assert.ok(a.col >= 0 && a.col + a.cols <= columns, "inside the columns " + JSON.stringify(a));
    assert.ok(a.row >= 0 && Number.isInteger(a.row), "row " + JSON.stringify(a));
    for (const b of list) if (a !== b) assert.equal(G.overlaps(a, b), false, JSON.stringify([a, b]));
  }
}

// No row above an item may be free across its whole span, or it would float.
function compacted(list) {
  for (const a of list) {
    if (a.row === 0) continue;
    const probe = { ...a, row: a.row - 1 };
    assert.ok(list.some((b) => b.id !== a.id && G.overlaps(b, probe)), "item can still rise " + JSON.stringify(a));
  }
}

test("clampToColumns keeps an item inside twelve columns with whole numbers", () => {
  assert.deepEqual(plain(G.clampToColumns(it("a", 10, 0, 4, 2))), it("a", 8, 0, 4, 2));
  assert.deepEqual(plain(G.clampToColumns(it("a", -3, -1, 40, 99))), it("a", 0, 0, 12, 24));
  assert.deepEqual(plain(G.clampToColumns(it("a", 2.6, 1.4, 3.5, 0))), it("a", 3, 1, 4, 1));
  assert.deepEqual(plain(G.clampToColumns({ id: "a", col: "x", row: NaN, cols: null, rows: undefined })), it("a", 0, 0, 1, 1));
  assert.deepEqual(plain(G.clampToColumns(it("a", 5, 0, 4, 2), 6)), it("a", 2, 0, 4, 2));
});

test("compact floats gaps up and keeps the input order", () => {
  const out = G.compact([it("a", 0, 5, 4, 2), it("b", 4, 3, 4, 2), it("c", 0, 9, 4, 1)]);
  assert.deepEqual(plain(out).map((x) => x.id), ["a", "b", "c"]);
  assert.deepEqual(pos(out), { a: [0, 0, 4, 2], b: [4, 0, 4, 2], c: [0, 2, 4, 1] });
});

test("compact separates items that overlap", () => {
  const out = G.compact([it("a", 0, 0, 4, 2), it("b", 0, 0, 4, 2), it("c", 2, 0, 4, 3)]);
  noOverlap(out);
  compacted(out);
  assert.deepEqual(pos(out), { a: [0, 0, 4, 2], b: [0, 2, 4, 2], c: [2, 4, 4, 3] });
});

test("compact does not change items given to it", () => {
  const input = [it("a", 0, 3, 4, 2)];
  G.compact(input);
  assert.deepEqual(input[0], it("a", 0, 3, 4, 2));
});

test("place moves an item and pushes the one it lands on down", () => {
  const start = [it("a", 0, 0, 4, 2), it("b", 4, 0, 4, 2), it("c", 4, 2, 4, 2)];
  const out = G.place(start, "a", 4, 0);
  noOverlap(out);
  assert.deepEqual(pos(out), { a: [4, 0, 4, 2], b: [4, 2, 4, 2], c: [4, 4, 4, 2] });
});

test("place lets an item dragged down go below its neighbour", () => {
  const start = [it("a", 0, 0, 4, 2), it("b", 0, 2, 4, 3)];
  // Only halfway onto the taller neighbour is not far enough to pass it.
  assert.deepEqual(pos(G.place(start, "a", 0, 2)), { a: [0, 0, 4, 2], b: [0, 2, 4, 3] });
  const out = G.place(start, "a", 0, 3);
  noOverlap(out);
  assert.deepEqual(pos(out), { a: [0, 3, 4, 2], b: [0, 0, 4, 3] });
});

test("place up past an item swaps them", () => {
  const start = [it("a", 0, 0, 4, 2), it("b", 0, 2, 4, 2)];
  assert.deepEqual(pos(G.place(start, "b", 0, 0)), { a: [0, 2, 4, 2], b: [0, 0, 4, 2] });
});

test("place into empty space below still floats to the top", () => {
  assert.deepEqual(pos(G.place([it("a", 0, 0, 3, 2)], "a", 6, 7)), { a: [6, 0, 3, 2] });
});

test("place clamps a drop past the right edge", () => {
  assert.deepEqual(pos(G.place([it("a", 0, 0, 4, 2)], "a", 11, 0)), { a: [8, 0, 4, 2] });
  assert.deepEqual(pos(G.place([it("a", 0, 0, 4, 2)], "a", -4, -2)), { a: [0, 0, 4, 2] });
});

test("place with an unknown id changes nothing but clamping", () => {
  assert.deepEqual(pos(G.place([it("a", 0, 0, 4, 2)], "zz", 3, 3)), { a: [0, 0, 4, 2] });
});

test("resize snaps in cells, respects the minimum and pushes below", () => {
  const start = [it("a", 0, 0, 4, 2), it("b", 0, 2, 4, 2), it("c", 6, 0, 2, 2)];
  const grown = G.resize(start, "a", 5, 3);
  noOverlap(grown);
  assert.deepEqual(pos(grown), { a: [0, 0, 5, 3], b: [0, 3, 4, 2], c: [6, 0, 2, 2] });
  const small = G.resize(start, "a", 1, 1, { cols: 3, rows: 2 });
  assert.deepEqual(pos(small).a, [0, 0, 3, 2]);
  const wide = G.resize(start, "c", 9, 2);
  assert.deepEqual(pos(wide).c, [6, 0, 6, 2]);
  const tall = G.resize(start, "a", 4, 99);
  assert.equal(pos(tall).a[3], 24);
});

test("resizing down never makes the item below hop above it", () => {
  const out = G.resize([it("a", 0, 3, 4, 2), it("b", 0, 5, 4, 2), it("x", 6, 0, 2, 3)], "a", 4, 4);
  assert.ok(pos(out).b[1] >= pos(out).a[1] + 4, JSON.stringify(pos(out)));
});

test("firstFreeSlot finds the highest free spot, left first", () => {
  assert.deepEqual(plain(G.firstFreeSlot([], 4, 2)), { col: 0, row: 0 });
  const list = [it("a", 0, 0, 4, 2), it("b", 4, 0, 6, 3)];
  assert.deepEqual(plain(G.firstFreeSlot(list, 2, 2)), { col: 10, row: 0 });
  assert.deepEqual(plain(G.firstFreeSlot(list, 4, 2)), { col: 0, row: 2 });
  const full = [it("a", 0, 0, 12, 3)];
  assert.deepEqual(plain(G.firstFreeSlot(full, 12, 1)), { col: 0, row: 3 });
});

test("collapse to six columns halves spans with a minimum of two", () => {
  const list = [it("a", 0, 0, 3, 2), it("b", 3, 0, 9, 2), it("c", 0, 2, 1, 1)];
  const out = G.collapse(list, 6);
  noOverlap(out, 6);
  compacted(out);
  const p = pos(out);
  assert.deepEqual(p.a, [0, 0, 2, 2]);
  assert.equal(p.b[2], 5);
  assert.equal(p.c[2], 2);
});

test("collapse to six columns keeps the starter layout's top row side by side", () => {
  const list = [it("clock", 0, 0, 3, 3), it("due", 3, 0, 5, 3), it("todo", 8, 0, 4, 6), it("cards", 0, 3, 8, 3)];
  const out = G.collapse(list, 6);
  noOverlap(out, 6);
  compacted(out);
  const p = pos(out);
  assert.deepEqual(p.clock, [0, 0, 2, 3]);
  assert.deepEqual(p.due, [2, 0, 3, 3]);
  assert.deepEqual(p.cards, [0, 3, 4, 3]);
  assert.deepEqual(p.todo, [4, 3, 2, 6]);
});

test("collapse to one column stacks in reading order", () => {
  const list = [it("c", 0, 4, 4, 1), it("b", 6, 0, 4, 3), it("a", 0, 0, 4, 2)];
  const out = G.collapse(list, 1);
  assert.deepEqual(pos(out), { a: [0, 0, 1, 2], b: [0, 2, 1, 3], c: [0, 5, 1, 1] });
  assert.deepEqual(plain(out).map((x) => x.id), ["c", "b", "a"]);
});

test("collapse at twelve columns is plain compaction", () => {
  const list = [it("a", 0, 3, 4, 2)];
  assert.deepEqual(pos(G.collapse(list, 12)), { a: [0, 0, 4, 2] });
});

test("fromPixels turns an old 1280 by 800 layout into cells", () => {
  assert.deepEqual(plain(G.fromPixels({ x: 0.5, y: 0.2, w: 320, h: 160 })), { col: 6, row: 2, cols: 3, rows: 2 });
  assert.deepEqual(plain(G.fromPixels({ x: 0, y: 0, w: 120, h: 60 })), { col: 0, row: 0, cols: 1, rows: 1 });
  assert.deepEqual(plain(G.fromPixels({ x: 1, y: 1, w: 800, h: 800 })), { col: 4, row: 10, cols: 8, rows: 10 });
  assert.deepEqual(plain(G.fromPixels({ x: "a", y: null, w: NaN })), { col: 0, row: 0, cols: 1, rows: 1 });
});

test("same compares positions and order", () => {
  assert.equal(G.same([it("a", 0, 0, 1, 1)], [it("a", 0, 0, 1, 1)]), true);
  assert.equal(G.same([it("a", 0, 0, 1, 1)], [it("a", 0, 1, 1, 1)]), false);
  assert.equal(G.same([it("a", 0, 0, 1, 1)], []), false);
});

// A small seeded generator, so a failure can be replayed.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

test("many random layouts and moves never overlap and stay compact", () => {
  const r = rng(12345);
  const n = (k) => Math.floor(r() * k);
  for (let round = 0; round < 300; round++) {
    const count = 1 + n(14);
    let list = Array.from({ length: count }, (_, i) => it("w" + i, n(14) - 1, n(20), 1 + n(13), 1 + n(6)));
    list = G.compact(list);
    noOverlap(list);
    compacted(list);
    for (let step = 0; step < 6; step++) {
      const id = "w" + n(count);
      list = r() < 0.6 ? G.place(list, id, n(14) - 1, n(30)) : G.resize(list, id, n(14), n(8), { cols: 1, rows: 1 });
      assert.equal(list.length, count);
      noOverlap(list);
      compacted(list);
    }
    for (const c of [6, 1]) {
      const narrow = G.collapse(list, c);
      noOverlap(narrow, c);
      assert.equal(narrow.length, count);
    }
  }
});

// Stage 9C: the rail is a grid of one column, worked out with the same rules.
test("one column: compaction stacks rail items top to bottom with no gaps", () => {
  const out = G.compact([it("a", 0, 5, 1, 3), it("b", 0, 0, 1, 2), it("c", 0, 2, 1, 4)], 1);
  assert.deepEqual(pos(out), { a: [0, 6, 1, 3], b: [0, 0, 1, 2], c: [0, 2, 1, 4] });
  noOverlap(out, 1);
  compacted(out);
});

test("one column: a wide item is cut down to the single column", () => {
  const out = G.compact([it("a", 7, 0, 4, 3)], 1);
  assert.deepEqual(pos(out), { a: [0, 0, 1, 3] });
});

test("one column: dropping an item above another moves it up and pushes the other down", () => {
  const base = [it("a", 0, 0, 1, 3), it("b", 0, 3, 1, 4)];
  const up = G.place(base, "b", 0, 0, 1);
  assert.deepEqual(pos(up), { b: [0, 0, 1, 4], a: [0, 4, 1, 3] });
  const down = G.place(base, "a", 0, 9, 1);
  assert.deepEqual(pos(down), { a: [0, 4, 1, 3], b: [0, 0, 1, 4] });
  noOverlap(up, 1);
  noOverlap(down, 1);
});

test("one column: resize changes only the height and pushes items below", () => {
  const base = [it("a", 0, 0, 1, 2), it("b", 0, 2, 1, 2)];
  const out = G.resize(base, "a", 5, 5, { cols: 1, rows: 2 }, 1);
  assert.deepEqual(pos(out), { a: [0, 0, 1, 5], b: [0, 5, 1, 2] });
  assert.deepEqual(pos(G.resize(base, "a", 1, 1, { cols: 1, rows: 2 }, 1)), pos(base));
});

test("one column: random rail layouts never overlap and never float", () => {
  for (let n = 0; n < 200; n++) {
    const list = [];
    for (let i = 0; i < 1 + (n % 8); i++) list.push(it("r" + i, 0, Math.floor(Math.random() * 20), 1, 1 + Math.floor(Math.random() * 6)));
    const c = G.compact(list, 1);
    noOverlap(c, 1);
    compacted(c);
    const moved = G.place(c, "r0", 0, Math.floor(Math.random() * 30), 1);
    noOverlap(moved, 1);
    compacted(moved);
  }
});

test("one column: the first free slot in the rail is below the last item", () => {
  assert.deepEqual(plain(G.firstFreeSlot([it("a", 0, 0, 1, 3), it("b", 0, 3, 1, 2)], 1, 4, 1)), { col: 0, row: 5 });
  assert.deepEqual(plain(G.firstFreeSlot([], 1, 4, 1)), { col: 0, row: 0 });
});
