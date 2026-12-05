"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

function fakeTimers() {
  let next = 1;
  const pending = new Map();
  return {
    setTimeout(fn, ms) { const id = next++; pending.set(id, fn); return id; },
    clearTimeout(id) { pending.delete(id); },
    runAll() { const fns = [...pending.values()]; pending.clear(); fns.forEach((f) => f()); },
    get size() { return pending.size; },
  };
}

test("KEYS has exactly the nineteen storage keys", () => {
  const CO = loadCO(["core/ns.js"]);
  assert.deepEqual(plain(CO.KEYS), {
    settings: "settings", backups: "backups", themeCache: "themeCache", safeMode: "safeMode", health: "health", layoutCheck: "layoutCheck",
    widgetData: "widgetData", themeLibrary: "themeLibrary", backgroundImage: "backgroundImage", coursePictures: "coursePictures", fonts: "fonts",
    networkLog: "networkLog", feedSecrets: "feedSecrets", feedEvents: "feedEvents", gradeHistory: "gradeHistory",
    customCss: "customCss", userScriptsData: "userScriptsData", userScriptErrors: "userScriptErrors", profiles: "profiles",
  });
});

test("ext is undefined in Node and picks browser before chrome", () => {
  assert.equal(loadCO(["core/ns.js"]).ext, undefined);
  const browser = { id: "b" };
  const chrome = { id: "c" };
  assert.equal(loadCO(["core/ns.js"], { browser, chrome }).ext, browser);
  assert.equal(loadCO(["core/ns.js"], { chrome }).ext, chrome);
});

test("debounce calls once with the last arguments", () => {
  const CO = loadCO(["core/ns.js"]);
  const timers = fakeTimers();
  const calls = [];
  const d = CO.debounce((x) => calls.push(x), 300, timers);
  for (let i = 1; i <= 5; i++) d(i);
  assert.equal(calls.length, 0);
  timers.runAll();
  assert.deepEqual(calls, [5]);
});

test("debounce cancel prevents the call and flush runs it now", () => {
  const CO = loadCO(["core/ns.js"]);
  const timers = fakeTimers();
  const calls = [];
  const d = CO.debounce((x) => calls.push(x), 300, timers);
  d(1);
  d.cancel();
  timers.runAll();
  assert.deepEqual(calls, []);
  d(2);
  d.flush();
  assert.deepEqual(calls, [2]);
  timers.runAll();
  assert.deepEqual(calls, [2]);
});

test("guard swallows sync throws and rejected promises, logging once per label", async () => {
  const logs = [];
  const fakeConsole = { ...console, debug: (...a) => logs.push(a) };
  const CO = loadCO(["core/ns.js"], { console: fakeConsole });
  const sync = CO.guard(() => { throw new Error("boom"); }, "syncLabel");
  assert.equal(sync(), undefined);
  assert.equal(sync(), undefined);
  const asyncFn = CO.guard(() => Promise.reject(new Error("later")), "asyncLabel");
  assert.equal(await asyncFn(), undefined);
  assert.equal(await asyncFn(), undefined);
  assert.equal(logs.length, 2);
  const ok = CO.guard((a, b) => a + b, "ok");
  assert.equal(ok(2, 3), 5);
});

// Review Part 1 W8: Canvas page scripts (and session recorders) must not
// read notes, grades or feed events out of Easel's shadow roots.
function fakeHost() {
  const host = { modes: [], shadowRoot: null };
  host.attachShadow = (init) => {
    host.modes.push(init.mode);
    const root = { activeElement: null, mode: init.mode };
    if (init.mode === "open") host.shadowRoot = root;
    return root;
  };
  return host;
}

test("shadow roots are closed in the release build and open only in the test build", () => {
  const release = loadCO(["core/ns.js"]);
  const h = fakeHost();
  const root = release.attachRoot(h);
  assert.deepEqual(h.modes, ["closed"]);
  assert.equal(h.shadowRoot, null);
  assert.equal(release.rootOf(h), root);
  const testBuild = loadCO(["core/ns.js"]);
  testBuild.openRoots = true;
  const t = fakeHost();
  testBuild.attachRoot(t);
  assert.deepEqual(t.modes, ["open"]);
});

test("the deep focused element is found through closed roots", () => {
  const CO2 = loadCO(["core/ns.js"]);
  const outer = fakeHost();
  const root = CO2.attachRoot(outer);
  const input = { tagName: "TEXTAREA", nodeType: 1 };
  root.activeElement = input;
  assert.equal(CO2.deepActive({ activeElement: outer }), input);
  const plainEl = { tagName: "BUTTON", shadowRoot: null };
  assert.equal(CO2.deepActive({ activeElement: plainEl }), plainEl);
  assert.equal(CO2.deepActive({ activeElement: null }), null);
});

test("every shadow root in src is made through CO.attachRoot", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const { SRC } = require("../helpers/load.js");
  const found = [];
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (/\.js$/.test(e.name) && /attachShadow\(/.test(fs.readFileSync(full, "utf8"))) found.push(path.relative(SRC, full));
    }
  })(SRC);
  assert.deepEqual(found, ["core/ns.js"]);
});
