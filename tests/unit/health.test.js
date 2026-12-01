"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "config/selectors.js", "core/health.js"]);
const S = CO.selectors;
const el = (k) => S.elements[k].css;
const shellCss = ["page", "app", "globalNav", "content"].map(el);

function existsFrom(list) {
  return (css) => list.includes(css);
}

test("grades page without its table is unsupported", () => {
  const h = CO.health.evaluate(S, { routeId: "grades", layoutId: "unknown" }, existsFrom(shellCss));
  assert.deepEqual(plain(h.features.gradesPage), { state: "unsupported", missing: ["gradesTable"] });
  assert.equal(h.features.shell.state, "ok");
  assert.equal(h.routeId, "grades");
  assert.equal(h.layoutId, "unknown");
});

test("new dashboard tabs are ok when present", () => {
  const h = CO.health.evaluate(S, { routeId: "dashboard", layoutId: "learner" }, existsFrom([...shellCss, el("dashTabs")]));
  assert.equal(h.features.dashboardTabs.state, "ok");
  assert.deepEqual(plain(h.features.dashboardTabs.missing), []);
});

test("features outside their page or layout are not applicable", () => {
  const a = CO.health.evaluate(S, { routeId: "assignment", layoutId: "unknown" }, existsFrom(shellCss));
  assert.equal(a.features.gradesPage.state, "notApplicable");
  const c = CO.health.evaluate(S, { routeId: "dashboard", layoutId: "cards" }, existsFrom(shellCss));
  assert.equal(c.features.dashboardTabs.state, "notApplicable");
});

test("a null css counts as missing", () => {
  const fake = {
    elements: { a: { css: null } },
    features: { f: { pages: ["*"], layout: "any", needs: ["a"] } },
  };
  const h = CO.health.evaluate(fake, { routeId: "x", layoutId: "unknown" }, () => true);
  assert.deepEqual(plain(h.features.f), { state: "unsupported", missing: ["a"] });
});

function instantTimers() {
  const waits = [];
  return {
    waits,
    setTimeout(fn, ms) { waits.push(ms); Promise.resolve().then(fn); return waits.length; },
    clearTimeout() {},
  };
}

test("run stops early when everything is ok", async () => {
  const timers = instantTimers();
  const doc = { querySelector: (css) => (shellCss.includes(css) ? {} : null) };
  const h = await CO.health.run(S, { routeId: "assignment", layoutId: "unknown" }, doc, { timers });
  assert.equal(h.features.shell.state, "ok");
  assert.deepEqual(timers.waits, []);
});

test("run keeps checking until the last delay and returns the final result", async () => {
  const timers = instantTimers();
  let calls = 0;
  const doc = {
    querySelector(css) {
      calls++;
      return shellCss.includes(css) ? {} : null;
    },
  };
  const h = await CO.health.run(S, { routeId: "grades", layoutId: "unknown" }, doc, { timers });
  assert.deepEqual(timers.waits, [2000, 4000]);
  assert.equal(h.features.gradesPage.state, "unsupported");
  assert.ok(calls > 0);
});

test("run returns ok once a late element mounts", async () => {
  const timers = instantTimers();
  const present = [...shellCss];
  const doc = { querySelector: (css) => (present.includes(css) ? {} : null) };
  const origSet = timers.setTimeout;
  timers.setTimeout = (fn, ms) => { present.push(el("gradesTable")); return origSet(fn, ms); };
  const h = await CO.health.run(S, { routeId: "grades", layoutId: "unknown" }, doc, { timers });
  assert.equal(h.features.gradesPage.state, "ok");
  assert.deepEqual(timers.waits, [2000]);
});
