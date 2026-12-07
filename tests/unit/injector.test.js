"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadCO, plain, SRC } = require("../helpers/load.js");

const FILES = ["core/ns.js", "core/colour.js", "config/selectors.js", "core/tokens.js", "core/gradient.js", "core/keys.js", "config/schema.js",
  "core/themes.js", "core/customCss.js", "core/profiles.js", "core/storage.js", "core/route.js", "core/integrity.js", "core/safeMode.js", "core/injector.js"];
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

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
    data,
  };
}

function goodMirror(over = {}) {
  return { v: CO.themes.BUILD_VERSION, css: ":root{--co-bg:#112233;}", safe: false, ok: true, ...over };
}

test("readMirror refuses missing, malformed, wrong version and oversized mirrors", () => {
  const read = (value) => plain(CO.injector.readMirror(memoryStorage(value === undefined ? {} : { easelBoot: value }),
    "school.instructure.com", undefined));
  assert.equal(read(undefined), null);
  assert.equal(read("{not json"), null);
  assert.equal(read("null"), null);
  assert.equal(read("[]"), null);
  assert.equal(read(JSON.stringify(goodMirror({ v: CO.themes.BUILD_VERSION + 1 }))), null);
  assert.equal(read(JSON.stringify(goodMirror({ css: 5 }))), null);
  assert.equal(read(JSON.stringify(goodMirror({ safe: "no" }))), null);
  assert.equal(read(JSON.stringify(goodMirror({ ok: "yes" }))), null);
  // An older copy that still lists school addresses is not trusted.
  const old = goodMirror({ domains: ["a.b"] });
  delete old.ok;
  assert.equal(read(JSON.stringify(old)), null);
  assert.equal(read(JSON.stringify(goodMirror({ css: "x".repeat(300001) }))), null);
  assert.deepEqual(read(JSON.stringify(goodMirror())), goodMirror());
});

test("readMirror survives a storage that throws", () => {
  const storage = { getItem() { throw new Error("denied"); } };
  assert.equal(CO.injector.readMirror(storage, "a.instructure.com"), null);
  assert.equal(CO.injector.readMirror(null, "a.instructure.com"), null);
});

test("mirrorDecision applies only for an allowed host, a normal route and no safe mode", () => {
  const d = (mirror, hostname = "school.instructure.com", pathname = "/") =>
    plain(CO.injector.mirrorDecision(mirror, hostname, pathname)).apply;
  assert.equal(d(goodMirror()), true);
  assert.equal(d(goodMirror({ safe: true })), false);
  assert.equal(d(goodMirror(), "school.instructure.com", "/courses/1/quizzes/2/take"), false);
  // The copy lives on one site only, so a yes or no for that site is enough.
  assert.equal(d(goodMirror({ ok: false }), "canvas.myschool.edu"), false);
  assert.equal(d(goodMirror({ ok: true }), "canvas.myschool.edu"), true);
  assert.equal(d(goodMirror({ ok: false })), true, "instructure.com is always allowed");
  assert.equal(d(null), false);
});

test("start paints the mirror before the async storage read finishes", async () => {
  const storage = memoryStorage({ easelBoot: JSON.stringify(goodMirror({ css: "body{color:red}" })) });
  const sets = [];
  let release;
  const gate = new Promise((r) => { release = r; });
  const ext = { storage: { local: { get: () => gate.then(() => ({})), set: async () => {} }, onChanged: { addListener() {} } } };
  const doc = {
    readyState: "complete",
    documentElement: { dataset: {} },
    adoptedStyleSheets: [],
    addEventListener() {},
    querySelector: () => null,
  };
  const started = CO.injector.start({
    ext, doc, loc: { hostname: "school.instructure.com", pathname: "/", search: "" }, storage,
    createSheet: () => ({ set: (css) => sets.push(css), clear() {} }),
  });
  assert.deepEqual(sets, ["body{color:red}"]);
  release();
  await started;
});

test("readMirror accepts a large css and never keeps an address list", () => {
  const domains = Array.from({ length: 20 }, (_, i) => "a".repeat(60) + i + ".example.edu");
  const m = goodMirror({ css: "x".repeat(299900), domains });
  const got = CO.injector.readMirror(memoryStorage({ easelBoot: JSON.stringify(m) }));
  assert.ok(got, "mirror read back");
  assert.equal(got.domains, undefined);
  assert.equal(got.ok, true);
});

// Firefox content scripts may refuse to adopt a sheet made in their own
// sandbox. The theme must then fall back to a style element, not vanish.
test("createSheet falls back to a style element when adopting throws", () => {
  class FakeSheet {
    replaceSync(css) { this.css = css; }
  }
  const FxCO = loadCO(FILES, { CSSStyleSheet: FakeSheet });
  const appended = [];
  const doc = {
    get adoptedStyleSheets() { return []; },
    set adoptedStyleSheets(_) { throw new TypeError("Accessing from Xray wrapper is not supported"); },
    createElement() {
      return { attrs: {}, textContent: "", isConnected: false,
        setAttribute(k, v) { this.attrs[k] = v; }, remove() { this.isConnected = false; } };
    },
    documentElement: { appendChild(el) { el.isConnected = true; appended.push(el); } },
  };
  const sheet = FxCO.injector.createSheet(doc);
  sheet.set("body{color:red}");
  assert.equal(appended.length, 1);
  assert.equal(appended[0].textContent, "body{color:red}");
  assert.ok("data-co" in appended[0].attrs);
  sheet.set("body{color:blue}");
  assert.equal(appended.length, 1);
  assert.equal(appended[0].textContent, "body{color:blue}");
  sheet.clear();
  assert.equal(appended[0].isConnected, false);
});

test("the mirror paints custom CSS at first paint only on the route it was built for", async () => {
  const run = async (pathname) => {
    const storage = memoryStorage({ easelBoot: JSON.stringify(goodMirror({ css: "t{}", custom: "c{}", customRoute: "dashboard" })) });
    const sets = [];
    const ext = { storage: { local: { get: () => new Promise(() => {}), set: async () => {} }, onChanged: { addListener() {} } } };
    const doc = { readyState: "complete", documentElement: { dataset: {} }, adoptedStyleSheets: [], addEventListener() {}, querySelector: () => null };
    CO.injector.start({ ext, doc, loc: { hostname: "school.instructure.com", pathname, search: "" }, storage,
      createSheet: () => ({ set: (css) => sets.push(css), clear() {} }) });
    await new Promise((r) => setTimeout(r, 0));
    return sets;
  };
  assert.deepEqual(await run("/"), ["t{}", "c{}"]);
  assert.deepEqual(await run("/courses/1/grades"), ["t{}"]);
  // Review Part 3 M2: a course page may turn out to hold a quiz, so user CSS
  // waits there until the gate has looked, even for its own route.
  const own = async (pathname, route) => {
    const storage = memoryStorage({ easelBoot: JSON.stringify(goodMirror({ css: "t{}", custom: "c{}", customRoute: route })) });
    const sets = [];
    const ext = { storage: { local: { get: () => new Promise(() => {}), set: async () => {} }, onChanged: { addListener() {} } } };
    const doc = { readyState: "complete", documentElement: { dataset: {} }, adoptedStyleSheets: [], addEventListener() {}, querySelector: () => null };
    CO.injector.start({ ext, doc, loc: { hostname: "school.instructure.com", pathname, search: "" }, storage,
      createSheet: () => ({ set: (css) => sets.push(css), clear() {} }) });
    await new Promise((r) => setTimeout(r, 0));
    return sets;
  };
  assert.deepEqual(await own("/courses/1/assignments/2", "assignment"), ["t{}"]);
  assert.deepEqual(await own("/courses/1", "courseHome"), ["t{}"]);
  const bad = CO.injector.readMirror(memoryStorage({ easelBoot: JSON.stringify(goodMirror({ custom: 5, customRoute: "dashboard" })) }));
  assert.equal(bad.custom, undefined);
});

test("the look module is wanted on course pages only when the course colour switch is on", () => {
  const s = CO.schema.defaults();
  const wants = (path) => CO.injector.wantsLookModule(s, path);
  assert.equal(wants("/courses/101"), false);
  s.appearance.courseAccent = true;
  for (const p of ["/courses/101", "/courses/101/", "/courses/101/modules", "/courses/7/pages/home"]) assert.equal(wants(p), true, p);
  for (const p of ["/", "/courses", "/courses/", "/courses/abc", "/courses/1a", "/courses/~1", "/courses/sis_course_id:9", "/profile", "/accounts/1", "/courses101", undefined, 5]) {
    assert.equal(wants(p), false, String(p));
  }
  // The other reasons are unchanged.
  s.appearance.courseAccent = false;
  s.look.background.enabled = true;
  assert.equal(wants("/"), true);
});
