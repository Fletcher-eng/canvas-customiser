"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadCO, plain, SRC } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/colour.js", "config/selectors.js", "core/tokens.js", "core/gradient.js", "core/keys.js", "config/schema.js", "core/route.js", "background/lazy.js"], { URL });

test("hostOk accepts Canvas hosts only", () => {
  const d = CO.schema.defaults();
  assert.equal(CO.lazy.hostOk("school.instructure.com", d), true);
  assert.equal(CO.lazy.hostOk("instructure.com.evil.com", d), false);
  assert.equal(CO.lazy.hostOk("evilinstructure.com", d), false);
  assert.equal(CO.lazy.hostOk("canvas.myschool.edu", d), false);
  assert.equal(CO.lazy.hostOk("canvas.myschool.edu", { ...d, domains: ["canvas.myschool.edu"] }), true);
  assert.equal(CO.lazy.hostOk("127.0.0.1", d), false);
  assert.equal(CO.lazy.hostOk("127.0.0.1", d, ["127.0.0.1"]), true);
  assert.equal(CO.lazy.hostOk("", d, ["127.0.0.1"]), false);
  assert.equal(CO.lazy.hostOk(undefined, null), false);
});

test("the widgets module lists its files in load order", () => {
  assert.deepEqual(plain(Object.keys(CO.lazy.MODULES)), ["widgets", "dark", "look", "search", "layout", "customise"]);
  // The Customise panel is a module of its own (with the shared widget
  // helpers), so a page pays for it only when the student opens it.
  assert.deepEqual(plain(CO.lazy.MODULES.customise), ["widgets/util.js", "customise/panel.js"]);
  const list = CO.lazy.MODULES.widgets;
  assert.equal(list[0], "api/canvasApi.js");
  assert.equal(list[list.length - 1], "widgets/boot.js");
  assert.equal(list.length, 30);
  // The Focus timer registers after the registry and the ring it draws with.
  assert.ok(list.indexOf("widgets/types/focusTimer.js") > list.indexOf("widgets/visuals.js") && list.indexOf("widgets/types/focusTimer.js") < list.indexOf("widgets/editMode.js"));
  // The grid rules, the look rules and the layout check must be loaded
  // before the overlay that uses them.
  assert.ok(list.indexOf("widgets/gridMath.js") < list.indexOf("widgets/overlay.js"));
  assert.ok(list.indexOf("widgets/looks.js") < list.indexOf("widgets/overlay.js"));
  assert.ok(list.indexOf("widgets/layoutCheck.js") < list.indexOf("widgets/overlay.js"));
  assert.ok(list.indexOf("widgets/feedData.js") < list.indexOf("widgets/types/todo.js"));
  // Class progress rules come before the To do widget that draws them.
  assert.ok(list.indexOf("widgets/progress.js") < list.indexOf("widgets/types/todo.js"));
  // Grade code rides in the widgets module, before the palette is built,
  // so the grade widgets can be picked like any other.
  for (const f of ["grades/calc.js", "grades/data.js", "widgets/types/gpa.js", "widgets/types/whatIf.js", "widgets/types/gradeTrend.js"]) {
    assert.ok(list.indexOf(f) > list.indexOf("widgets/registry.js") && list.indexOf(f) < list.indexOf("widgets/editMode.js"), f);
  }
  for (const f of list) assert.ok(fs.existsSync(path.join(SRC, f)), f);
});

test("the search module brings the API client and ends with its boot file", () => {
  assert.deepEqual(plain(CO.lazy.MODULES.search), ["api/canvasApi.js", "widgets/util.js", "search/score.js", "search/sources.js", "search/ui.js", "search/boot.js"]);
  for (const f of CO.lazy.MODULES.search) assert.ok(fs.existsSync(path.join(SRC, f)), f);
});

test("the look module brings the API client and widget helpers for course colours, and ends with its boot file", () => {
  const list = CO.lazy.MODULES.look;
  assert.deepEqual(plain(list), ["api/canvasApi.js", "widgets/util.js", "look/background.js", "look/fonts.js", "look/courseAccent.js", "look/boot.js"]);
  assert.equal(list[list.length - 1], "look/boot.js");
  for (const f of list) assert.ok(fs.existsSync(path.join(SRC, f)), f);
});

test("MODULES is one JSON compatible statement", () => {
  const text = fs.readFileSync(path.join(SRC, "background/lazy.js"), "utf8");
  const m = /const MODULES = (\{.*\});/.exec(text);
  assert.ok(m);
  assert.deepEqual(JSON.parse(m[1]), plain(CO.lazy.MODULES));
});

test("the dark module ends with its boot file", () => {
  const list = CO.lazy.MODULES.dark;
  assert.equal(list[0], "dark/remap.js");
  assert.equal(list[list.length - 1], "dark/boot.js");
});

function fakeExt(pageAnswer = true) {
  const calls = [];
  return { calls, scripting: { executeScript: async (opts) => { calls.push(opts); return opts.func ? [{ result: pageAnswer }] : []; } } };
}
const SENDER = (extra = {}) => ({ tab: { id: 4 }, frameId: 0, documentId: "doc-A", url: "https://school.instructure.com/", ...extra });

test("inject binds the module to the exact document that asked", async () => {
  const ext = fakeExt();
  const injected = new Set();
  await CO.lazy.inject(ext, { message: { module: "dark" }, sender: SENDER(), settings: CO.schema.defaults(), injected });
  assert.equal(ext.calls.length, 1);
  assert.deepEqual(plain(ext.calls[0].target), { tabId: 4, documentIds: ["doc-A"] });
  assert.deepEqual(plain(ext.calls[0].files), plain(CO.lazy.MODULES.dark));
  // The same document asking again runs nothing twice.
  await CO.lazy.inject(ext, { message: { module: "dark" }, sender: SENDER(), settings: CO.schema.defaults(), injected });
  assert.equal(ext.calls.length, 1);
});

// Review part 2 W1: Firefox sends no documentId, so the top frame is used
// after the page itself confirms it is still the Canvas page that asked.
test("without a document id the top frame is checked first, then loaded", async () => {
  const ext = fakeExt(true);
  const injected = new Set();
  const sender = SENDER({ documentId: undefined });
  await CO.lazy.inject(ext, { message: { module: "dark" }, sender, settings: CO.schema.defaults(), injected });
  assert.equal(ext.calls.length, 2);
  assert.deepEqual(plain(ext.calls[0].target), { tabId: 4, frameIds: [0] });
  assert.equal(typeof ext.calls[0].func, "function");
  assert.deepEqual(plain(ext.calls[0].args), [sender.url, "dark"]);
  assert.deepEqual(plain(ext.calls[1].target), { tabId: 4, frameIds: [0] });
  assert.deepEqual(plain(ext.calls[1].files), plain(CO.lazy.MODULES.dark));
  // The page check refuses a page that moved, is off, or is suspended.
  const check = ext.calls[0].func;
  const page = (href, state, suspended, co = true) => ({
    location: { href },
    document: { documentElement: { dataset: { coState: state } } },
    CO: co ? { integrity: { current: () => ({ suspended }) } } : undefined,
  });
  const good = page(sender.url, "on", false);
  assert.equal(check(sender.url, "dark", good), true);
  // A second ask from the same page loads nothing twice.
  assert.equal(check(sender.url, "dark", good), "have");
  assert.equal(check(sender.url, "dark", page(sender.url + "courses/1/quizzes/2/take", "on", false)), false);
  assert.equal(check(sender.url, "dark", page(sender.url, "off", false)), false);
  assert.equal(check(sender.url, "dark", page(sender.url, "on", true)), false);
  assert.equal(check(sender.url, "dark", page(sender.url, "on", false, false)), false);

  const moved = fakeExt(false);
  await assert.rejects(CO.lazy.inject(moved, { message: { module: "dark" }, sender, settings: CO.schema.defaults(), injected: new Set() }), /changed/);
  assert.equal(moved.calls.length, 1, "no module files after a failed check");
});

test("inject refuses a quiz page, a frame and an unknown module", async () => {
  const ext = fakeExt();
  const d = CO.schema.defaults();
  const run = (sender, module = "widgets") => CO.lazy.inject(ext, { message: { module }, sender, settings: d, injected: new Set() });
  await assert.rejects(run(SENDER({ url: "https://school.instructure.com/courses/1/quizzes/2/take" })), /quiz/);
  await assert.rejects(run(SENDER({ frameId: 3 })), /top frame/);
  await assert.rejects(run(SENDER(), "toString"), /Unknown/);
  await assert.rejects(run(SENDER({ url: "https://evil.example/" })), /Canvas/);
  assert.equal(ext.calls.length, 0);
});
