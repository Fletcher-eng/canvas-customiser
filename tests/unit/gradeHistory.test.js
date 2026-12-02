"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/colour.js", "core/tokens.js", "core/gradient.js", "core/keys.js", "config/schema.js", "grades/calc.js", "grades/data.js"]);
const H = CO.grades.history;

function fakeArea(initial = {}) {
  const data = JSON.parse(JSON.stringify(initial));
  return {
    data,
    async get(keys) {
      const out = {};
      for (const k of [].concat(keys)) if (k in data) out[k] = JSON.parse(JSON.stringify(data[k]));
      return out;
    },
    async set(obj) { Object.assign(data, JSON.parse(JSON.stringify(obj))); },
    async remove(keys) { for (const k of [].concat(keys)) delete data[k]; },
  };
}

function withHistory(on) {
  const s = CO.schema.defaults();
  s.grades.recordHistory = on;
  return fakeArea({ settings: s });
}

const day = (n) => new Date(2026, 0, 1 + n, 12).getTime();

test("two records on the same local date keep one point and the later one wins", async () => {
  const area = withHistory(true);
  await H.record(area, { 101: 88.5 }, () => day(0));
  await H.record(area, { 101: 90.25, 102: 70 }, () => day(0) + 3600000);
  assert.deepEqual(plain(await H.list(area)), { 101: [{ d: "2026-01-01", s: 90.25 }], 102: [{ d: "2026-01-01", s: 70 }] });
  await H.record(area, { 101: 91 }, () => day(1));
  assert.deepEqual(plain((await H.list(area))["101"]), [{ d: "2026-01-01", s: 90.25 }, { d: "2026-01-02", s: 91 }]);
});

test("200 days keep the newest 180 points", async () => {
  const area = withHistory(true);
  for (let i = 0; i < 200; i++) await H.record(area, { 101: 50 + (i % 40) }, () => day(i));
  const list = (await H.list(area))["101"];
  assert.equal(list.length, 180);
  assert.equal(list[0].d, "2026-01-21");
  assert.equal(list[179].d, new Date(day(199)).toISOString().slice(0, 10));
});

test("non finite numbers and bad ids are ignored", async () => {
  const area = withHistory(true);
  await H.record(area, { 101: NaN, 102: Infinity, abc: 90, 103: "80", 104: 75 }, () => day(0));
  assert.deepEqual(plain(await H.list(area)), { 104: [{ d: "2026-01-01", s: 75 }] });
});

test("at most 40 courses are kept", async () => {
  const area = withHistory(true);
  const days = {};
  for (let i = 0; i < 45; i++) days[String(1000 + i)] = 80;
  await H.record(area, days, () => day(0));
  assert.equal(Object.keys(await H.list(area)).length, 40);
});

test("nothing is written while history is off", async () => {
  const area = withHistory(false);
  await H.record(area, { 101: 90 }, () => day(0));
  assert.equal(area.data.gradeHistory, undefined);
  assert.deepEqual(plain(await H.list(area)), {});
});

test("clear empties the history", async () => {
  const area = withHistory(true);
  await H.record(area, { 101: 90 }, () => day(0));
  await H.clear(area);
  assert.deepEqual(plain(await H.list(area)), {});
  assert.equal(area.data.gradeHistory, undefined);
});

test("list cleans a broken stored history", async () => {
  const area = fakeArea({ gradeHistory: { 101: [{ d: "2026-01-01", s: 90 }, { d: "nope", s: 1 }, { d: "2026-01-02", s: "x" }], bad: [], 102: "x" } });
  assert.deepEqual(plain(await H.list(area)), { 101: [{ d: "2026-01-01", s: 90 }] });
});

test("series gives one course or the daily average of all", () => {
  const hist = { 101: [{ d: "2026-01-01", s: 80 }, { d: "2026-01-02", s: 90 }], 102: [{ d: "2026-01-02", s: 70 }] };
  assert.deepEqual(plain(H.series(hist, "101")), [{ d: "2026-01-01", s: 80 }, { d: "2026-01-02", s: 90 }]);
  assert.deepEqual(plain(H.series(hist, "")), [{ d: "2026-01-01", s: 80 }, { d: "2026-01-02", s: 80 }]);
  assert.deepEqual(plain(H.series(hist, "999")), []);
});
