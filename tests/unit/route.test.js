"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "config/selectors.js", "core/route.js"]);
const S = CO.selectors;

function fakeDoc(present) {
  return { querySelector: (css) => (present.includes(css) ? {} : null) };
}
const el = (k) => S.elements[k].css;

test("detect recognises the main pages", () => {
  const id = (p) => CO.route.detect(p, S.routes).id;
  assert.equal(id("/"), "dashboard");
  assert.equal(id("/courses/123/assignments/9"), "assignment");
  assert.equal(id("/courses/123/grades"), "grades");
  assert.equal(id("/grades"), "grades");
  assert.equal(id("/conversations"), "inbox");
});

test("quiz taking pages are never touched", () => {
  for (const p of ["/courses/123/quizzes/45/take", "/courses/123/quizzes/45/take/questions/9"]) {
    assert.deepEqual(plain(CO.route.detect(p, S.routes)), { id: "quizTake", neverTouch: true });
  }
  assert.deepEqual(plain(CO.route.detect("/courses/123/quizzes/45", S.routes)), { id: "unknown", neverTouch: false });
});

test("isCanvasDocument needs both app and global nav", () => {
  assert.equal(CO.route.isCanvasDocument(fakeDoc([el("app"), el("globalNav")]), S), true);
  assert.equal(CO.route.isCanvasDocument(fakeDoc([el("app")]), S), false);
  assert.equal(CO.route.isCanvasDocument(fakeDoc([]), S), false);
});

test("layout detects learner, cards or unknown", () => {
  assert.equal(CO.route.layout(fakeDoc([el("dashTabs")]), S), "learner");
  assert.equal(CO.route.layout(fakeDoc([el("dashCard")]), S), "cards");
  assert.equal(CO.route.layout(fakeDoc([]), S), "unknown");
  assert.equal(CO.route.layout(fakeDoc([el("dashTabs"), el("dashCard")]), S), "learner");
});

function fakeWindow(pathname, { navigation = true } = {}) {
  const intervals = new Map();
  let next = 1;
  const navListeners = [];
  const win = {
    location: { pathname },
    setInterval(fn, ms) { const id = next++; intervals.set(id, { fn, ms }); return id; },
    clearInterval(id) { intervals.delete(id); },
    tick() { for (const t of [...intervals.values()]) t.fn(); },
    intervals,
    navListeners,
  };
  if (navigation) {
    win.navigation = {
      addEventListener(type, fn) { if (type === "currententrychange") navListeners.push(fn); },
      removeEventListener(type, fn) { const i = navListeners.indexOf(fn); if (i >= 0) navListeners.splice(i, 1); },
    };
  }
  return win;
}

test("the route watcher reports a path change from the navigation event", () => {
  const win = fakeWindow("/");
  const doc = { hidden: false };
  const seen = [];
  CO.route.createWatcher({ win, doc, onChange: (to, from) => seen.push([to, from]) });
  win.location.pathname = "/courses/1/quizzes/2/take";
  win.navListeners.forEach((f) => f());
  assert.deepEqual(seen, [["/courses/1/quizzes/2/take", "/"]]);
  win.navListeners.forEach((f) => f());
  assert.equal(seen.length, 1, "same path is not a change");
});

test("the route watcher polls once a second while visible as a fallback", () => {
  const win = fakeWindow("/", { navigation: false });
  const doc = { hidden: false };
  const seen = [];
  const w = CO.route.createWatcher({ win, doc, onChange: (to) => seen.push(to) });
  assert.deepEqual([...win.intervals.values()].map((t) => t.ms), [1000]);
  win.location.pathname = "/grades";
  doc.hidden = true;
  win.tick();
  assert.deepEqual(seen, []);
  doc.hidden = false;
  win.tick();
  assert.deepEqual(seen, ["/grades"]);
  w.stop();
  assert.equal(win.intervals.size, 0);
});

test("a throwing change handler does not stop the watcher", () => {
  const win = fakeWindow("/", { navigation: false });
  const doc = { hidden: false };
  let calls = 0;
  CO.route.createWatcher({ win, doc, onChange: () => { calls++; throw new Error("boom"); } });
  win.location.pathname = "/a";
  win.tick();
  win.location.pathname = "/b";
  win.tick();
  assert.equal(calls, 2);
});
