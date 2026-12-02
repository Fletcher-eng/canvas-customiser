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
  size: { w: 200, h: 100 },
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
