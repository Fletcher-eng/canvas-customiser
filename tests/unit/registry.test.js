"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

function fresh() {
  return loadCO(["core/ns.js", "core/colour.js", "config/selectors.js", "core/tokens.js", "core/gradient.js", "core/keys.js", "config/schema.js",
    "widgets/util.js", "widgets/registry.js", "widgets/data.js"]);
}
const CO = fresh();
const W = CO.widgets;

const DEF = {
  label: "Test",
  size: { cols: 3, rows: 2 },
  min: { cols: 2, rows: 1 },
  defaults: { name: "Me", on: true, count: 2, pick: "a", when: "", extra: 1 },
  fields: [
    { key: "name", label: "Name", kind: "text", maxLength: 10 },
    { key: "on", label: "On", kind: "checkbox" },
    { key: "count", label: "Count", kind: "number", min: 1, max: 4, step: 1 },
    { key: "pick", label: "Pick", kind: "select", options: [{ value: "a", label: "A" }, { value: "b", label: "B" }] },
    { key: "when", label: "When", kind: "datetime" },
  ],
  create() { return { el: null, update() {}, destroy() {} }; },
};

test("normaliseConfig coerces each kind", () => {
  const n = (c) => plain(W.normaliseConfig(DEF, c));
  assert.deepEqual(n({}), { name: "Me", on: true, count: 2, pick: "a", when: "", extra: 1 });
  assert.equal(n({ count: 0 }).count, 1);
  assert.equal(n({ count: 99 }).count, 4);
  assert.equal(n({ count: "abc" }).count, 2);
  assert.equal(n({ count: "3" }).count, 3);
  assert.equal(n({ count: 2.6 }).count, 3);
  assert.equal(n({ pick: "z" }).pick, "a");
  assert.equal(n({ pick: "b" }).pick, "b");
  assert.equal(n({ name: "  " + "x".repeat(500) }).name, "x".repeat(10));
  assert.equal(n({ name: 5 }).name, "Me");
  assert.equal(n({ on: false }).on, false);
  assert.equal(n({ on: "yes" }).on, true);
  assert.equal(n({ when: "2026-13-45T99:99" }).when, "");
  assert.equal(n({ when: "2026-02-30T10:00" }).when, "");
  assert.equal(n({ when: "2026-12-24T09:30" }).when, "2026-12-24T09:30");
  assert.equal("unknown" in n({ unknown: 1 }), false);
  const noMax = { ...DEF, fields: [{ key: "t", label: "T", kind: "text" }], defaults: { t: "" } };
  assert.equal(W.normaliseConfig(noMax, { t: "y".repeat(200) }).t.length, 80);
  assert.equal(n(null).name, "Me");
});

test("sizeOf reads cells and the minimum, with safe fallbacks", () => {
  assert.deepEqual(plain(W.sizeOf(DEF)), { cols: 3, rows: 2, min: { cols: 2, rows: 1 } });
  assert.deepEqual(plain(W.sizeOf({})), { cols: 4, rows: 3, min: { cols: 2, rows: 2 } });
  assert.deepEqual(plain(W.sizeOf(null)), { cols: 4, rows: 3, min: { cols: 2, rows: 2 } });
  assert.deepEqual(plain(W.sizeOf({ size: { cols: 40, rows: 0.5 }, min: { cols: 99, rows: -1 } })), { cols: 12, rows: 3, min: { cols: 12, rows: 1 } });
  assert.deepEqual(plain(W.sizeOf({ size: { w: 200, h: 100 } })), { cols: 4, rows: 3, min: { cols: 2, rows: 2 } });
});

// Every real widget type declares a size on the grid that fits the grid,
// and a minimum no bigger than that size.
test("each widget type has a grid size and a minimum", () => {
  const all = loadCO(["core/ns.js", "core/colour.js", "config/selectors.js", "core/tokens.js", "core/gradient.js", "core/keys.js", "config/schema.js",
    "widgets/util.js", "widgets/registry.js", "widgets/visuals.js", "widgets/data.js", "widgets/types/clock.js", "widgets/types/notes.js", "widgets/types/countdown.js",
    "widgets/types/courseCards.js", "widgets/feedData.js", "widgets/progress.js", "widgets/types/todo.js", "grades/calc.js", "grades/data.js", "widgets/types/gpa.js",
    "widgets/types/whatIf.js", "widgets/types/gradeTrend.js", "widgets/types/agenda.js", "widgets/types/nextDue.js", "widgets/types/bookmarks.js"], { URL });
  const want = {
    clock: [3, 2], countdown: [3, 2], nextDue: [4, 3], courseCards: [6, 4], todo: [4, 4], gpa: [4, 4],
    whatIf: [5, 5], gradeTrend: [5, 3], agenda: [4, 4], notes: [4, 4], bookmarks: [3, 3],
  };
  const types = plain(all.widgets.list()).map((t) => t.type).sort();
  assert.deepEqual(types, Object.keys(want).sort());
  for (const [type, [cols, rows]] of Object.entries(want)) {
    const def = all.widgets.get(type);
    assert.deepEqual([def.size.cols, def.size.rows], [cols, rows], type);
    const s = plain(all.widgets.sizeOf(def));
    assert.ok(s.min.cols >= 1 && s.min.cols <= cols && s.min.rows >= 1 && s.min.rows <= rows, type + " " + JSON.stringify(s));
    assert.ok(!("w" in def.size) && !("h" in def.size), type + " still has pixel sizes");
  }
});

test("shouldShow and dockVisible follow the route", () => {
  assert.equal(W.shouldShow({ showOn: "dashboard" }, "dashboard"), true);
  assert.equal(W.shouldShow({ showOn: "dashboard" }, "grades"), false);
  assert.equal(W.shouldShow({ showOn: "everywhere" }, "grades"), true);
  const s = CO.schema.defaults();
  assert.equal(W.dockVisible("dashboard", s), true);
  assert.equal(W.dockVisible("grades", s), false);
  s.widgets.items = [{ id: "abcd1234", type: "clock", showOn: "dashboard" }];
  assert.equal(W.dockVisible("grades", s), false);
  s.widgets.items.push({ id: "abcd1235", type: "clock", showOn: "everywhere" });
  assert.equal(W.dockVisible("grades", s), true);
  const p = CO.schema.defaults();
  p.pet.enabled = true;
  assert.equal(W.dockVisible("grades", p), true);
  p.pet.showOn = "dashboard";
  assert.equal(W.dockVisible("grades", p), false);
});

test("the registry checks types and refuses duplicates", () => {
  const C = fresh();
  C.widgets.register("testThing", DEF);
  assert.equal(C.widgets.get("testThing").label, "Test");
  assert.equal(C.widgets.get("nope"), null);
  assert.deepEqual(plain(C.widgets.list()), [{ type: "testThing", label: "Test" }]);
  assert.throws(() => C.widgets.register("testThing", DEF), /already/);
  for (const bad of ["bad type", "x1", "", "a".repeat(25), "__proto__"]) {
    assert.throws(() => C.widgets.register(bad, DEF), /type/, bad);
  }
  assert.throws(() => C.widgets.register("noCreate", { ...DEF, create: null }), /create/);
});

function fakeArea(initial = {}) {
  const data = JSON.parse(JSON.stringify(initial));
  const area = {
    data,
    sets: 0,
    async get(keys) {
      const out = {};
      for (const k of [].concat(keys)) if (k in data) out[k] = JSON.parse(JSON.stringify(data[k]));
      return out;
    },
    async set(obj) { area.sets++; Object.assign(data, JSON.parse(JSON.stringify(obj))); },
  };
  return area;
}

function fakeTimers() {
  const pending = new Map();
  let next = 1;
  return {
    setTimeout(fn) { const id = next++; pending.set(id, fn); return id; },
    clearTimeout(id) { pending.delete(id); },
  };
}

test("the data store keeps the old value when a new one is too big", async () => {
  const area = fakeArea({ widgetData: { abcd1234: { text: "old" } } });
  const d = W.createDataStore(area, { timers: fakeTimers() });
  await d.load();
  assert.deepEqual(plain(d.get("abcd1234")), { text: "old" });
  assert.deepEqual(plain(d.get("zzzz0000")), {});
  assert.equal(d.set("abcd1234", { text: "x".repeat(20001) }), false);
  assert.deepEqual(plain(d.get("abcd1234")), { text: "old" });
  assert.equal(d.set("abcd1234", "not an object"), false);
  assert.equal(d.set("bad id", { a: 1 }), false);
  await d.flush();
  assert.equal(area.sets, 0);
});

test("the data store coalesces writes and merges with storage", async () => {
  const area = fakeArea({ widgetData: { abcd1234: { text: "old" } } });
  const d = W.createDataStore(area, { timers: fakeTimers() });
  await d.load();
  assert.equal(d.set("abcd1234", { text: "one" }), true);
  assert.equal(d.set("abcd1234", { text: "two" }), true);
  // Another tab writes a different widget meanwhile.
  area.data.widgetData.other111 = { text: "theirs" };
  await d.flush();
  assert.equal(area.sets, 1);
  assert.deepEqual(area.data.widgetData, { abcd1234: { text: "two" }, other111: { text: "theirs" } });
  d.remove("abcd1234");
  await d.flush();
  assert.deepEqual(area.data.widgetData, { other111: { text: "theirs" } });
  assert.deepEqual(plain(d.get("abcd1234")), {});
  const got = d.get("other111");
  got.text = "changed";
  assert.equal(d.get("other111").text, "theirs");
});

test("normaliseConfig keeps a widget's own look only when its values are known", () => {
  const def = { defaults: { a: 1 }, fields: [{ key: "a", kind: "number" }] };
  assert.deepEqual(plain(W.normaliseConfig(def, { a: 2, look: { radius: "pill", style: "glass" } })), { a: 2, look: { radius: "pill", style: "glass" } });
  assert.deepEqual(plain(W.normaliseConfig(def, { look: { radius: "blob", style: "outlined", extra: 1 } })), { a: 1, look: { style: "outlined" } });
  assert.deepEqual(plain(W.normaliseConfig(def, { look: { radius: "", style: "" } })), { a: 1 });
  assert.deepEqual(plain(W.normaliseConfig(def, { look: "round" })), { a: 1 });
});
