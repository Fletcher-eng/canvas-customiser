"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "widgets/util.js", "widgets/registry.js", "widgets/types/nextDue.js"]);
const text = CO.widgets.countdownText;
const NOW = Date.UTC(2026, 11, 2, 10, 0, 0);
const MIN = 60000;

test("countdown text on a fixed clock", () => {
  assert.equal(text(NOW + (2 * 1440 + 4 * 60) * MIN, NOW), "2d 4h");
  assert.equal(text(NOW + (2 * 1440 + 4 * 60 - 1) * MIN, NOW), "2d 3h");
  assert.equal(text(NOW + 190 * MIN, NOW), "3h 10m");
  assert.equal(text(NOW + 45 * MIN, NOW), "45m");
  assert.equal(text(NOW + 45 * MIN - 1000, NOW), "44m");
  assert.equal(text(NOW + 30000, NOW), "0m");
  assert.equal(text(NOW, NOW), "Overdue");
  assert.equal(text(NOW - 30 * MIN, NOW), "Overdue");
});

test("the next due widget is registered with the planned size and fields", () => {
  const def = CO.widgets.get("nextDue");
  assert.equal(def.label, "Next due");
  assert.deepEqual(JSON.parse(JSON.stringify(def.size)), { cols: 4, rows: 3 });
  assert.deepEqual(JSON.parse(JSON.stringify(def.min)), { cols: 3, rows: 2 });
  assert.deepEqual(JSON.parse(JSON.stringify(def.defaults)), { items: 3, showFeeds: true });
  const n = CO.widgets.normaliseConfig(def, { items: 20, showFeeds: false });
  assert.equal(n.items, 8);
  assert.equal(n.showFeeds, false);
});
