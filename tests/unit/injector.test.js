"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadCO, plain, SRC } = require("../helpers/load.js");

const FILES = ["core/ns.js", "core/colour.js", "config/selectors.js", "core/tokens.js", "config/schema.js",
  "core/themes.js", "core/storage.js", "core/route.js", "core/safeMode.js", "core/injector.js"];
const CO = loadCO(FILES);

function input(over = {}) {
  return { hostname: "school.instructure.com", pathname: "/", settings: CO.schema.defaults(), safe: false, ...over };
}
const decide = (over) => plain(CO.injector.decide(input(over)));

test("default settings apply on an instructure host", () => {
  assert.deepEqual(decide(), { apply: true, reason: "ok" });
});

test("quiz pages are never touched, whatever else is set", () => {
  const settings = CO.schema.defaults();
  settings.domains = ["school.instructure.com"];
  assert.deepEqual(decide({ pathname: "/courses/1/quizzes/2/take", settings }), { apply: false, reason: "neverTouch" });
});

test("safe mode, disabled and wrong hosts are refused", () => {
  assert.deepEqual(decide({ safe: true }), { apply: false, reason: "safe" });
  const off = CO.schema.defaults();
  off.enabled = false;
  assert.deepEqual(decide({ settings: off }), { apply: false, reason: "disabled" });
  for (const hostname of ["example.com", "instructure.com.evil.com", "evilinstructure.com"]) {
    assert.deepEqual(decide({ hostname }), { apply: false, reason: "host" }, hostname);
  }
});

test("host check comes before safe mode", () => {
  assert.deepEqual(decide({ hostname: "example.com", safe: true }), { apply: false, reason: "host" });
});

test("a custom domain in settings applies", () => {
  const settings = CO.schema.defaults();
  settings.domains = ["canvas.myschool.edu"];
  assert.deepEqual(decide({ hostname: "canvas.myschool.edu", settings }), { apply: true, reason: "ok" });
});

test("start does nothing on a quiz page, not even a storage read", async () => {
  let reads = 0;
  const ext = { storage: { local: { get: async () => { reads++; return {}; }, set: async () => {} }, onChanged: { addListener() {} } } };
  await CO.injector.start({ ext, doc: {}, loc: { hostname: "a.instructure.com", pathname: "/courses/1/quizzes/2/take", search: "" } });
  assert.equal(reads, 0);
});

test("base.css only has class rules starting with co", () => {
  const css = fs.readFileSync(path.join(SRC, "css/base.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const selectors = [];
  const re = /([^{}]+)\{/g;
  let m;
  while ((m = re.exec(css))) {
    const sel = m[1].trim();
    if (sel.startsWith("@")) continue;
    selectors.push(...sel.split(",").map((s) => s.trim()));
  }
  assert.ok(selectors.length > 0);
  for (const s of selectors) assert.match(s, /^\.co[A-Z]/, s);
});
