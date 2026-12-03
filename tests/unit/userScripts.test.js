"use strict";
// The user scripts engine with a fake browser. The real chrome.userScripts
// API cannot be switched on in the test browser, so this is where the
// wrapper, the route guard and registration are proven.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/colour.js", "config/selectors.js", "core/tokens.js", "core/gradient.js", "core/keys.js",
  "config/schema.js", "core/storage.js", "core/route.js", "background/lazy.js", "background/userScripts.js"], { URL });
const U = CO.userScripts;
const QUIZ = CO.selectors.routes.find((r) => r.id === "quizTake").test;

const UA = {
  c119: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36",
  c121: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36",
  c140: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
  ff130: "Mozilla/5.0 (X11; Linux x86_64; rv:130.0) Gecko/20100101 Firefox/130.0",
};

function fakeExt({ api = true, granted = true, getThrows = false, execute = true } = {}) {
  const regs = new Map();
  const calls = { configure: 0, register: [], unregister: [], execute: [] };
  const ext = {
    calls,
    regs,
    permissions: { contains: async (p) => granted && JSON.stringify(p) === JSON.stringify({ permissions: ["userScripts"] }) },
  };
  if (api) {
    ext.userScripts = {
      async getScripts() {
        if (getThrows) throw new Error("Allow User Scripts is off");
        return [...regs.values()].map((r) => ({ ...r }));
      },
      async configureWorld(c) { calls.configure++; calls.world = c; },
      async register(list) {
        for (const r of list) {
          if (regs.has(r.id)) throw new Error("Duplicate script ID");
          regs.set(r.id, r);
        }
        calls.register.push(list.map((r) => r.id));
      },
      async unregister(filter) {
        const ids = filter && filter.ids ? filter.ids : [...regs.keys()];
        for (const id of ids) regs.delete(id);
        calls.unregister.push(ids);
      },
    };
    if (execute) ext.userScripts.execute = async (opts) => { calls.execute.push(opts); return []; };
  }
  return ext;
}

test("availability over browsers and switches", async () => {
  const a = async (opts, ua) => plain(await U.availability(fakeExt(opts), ua));
  assert.deepEqual(await a({ api: false }, UA.c119), { state: "unsupported", chromeMajor: 119 });
  assert.deepEqual(await a({ api: false }, UA.ff130), { state: "unsupported", chromeMajor: null });
  assert.deepEqual(await a({ api: false, granted: false }, UA.c121), { state: "noPermission", chromeMajor: 121 });
  assert.deepEqual(await a({ api: false, granted: true }, UA.c121), { state: "switchOff", chromeMajor: 121 });
  assert.deepEqual(await a({ api: true, granted: true, getThrows: true }, UA.c140), { state: "switchOff", chromeMajor: 140 });
  assert.deepEqual(await a({ api: true, granted: false }, UA.c140), { state: "noPermission", chromeMajor: 140 });
  assert.deepEqual(await a({ api: true, granted: true }, UA.c140), { state: "ready", chromeMajor: 140 });
  // Review part 3 I2: without userScripts.execute (before Chrome 135) the
  // code could only be registered to decide for itself, so it never runs.
  assert.deepEqual(await a({ api: true, granted: true, execute: false }, UA.c121), { state: "unsupported", chromeMajor: 121 });
  // A getter that throws (older Chrome without developer mode) is not ready.
  const odd = fakeExt({ api: false });
  Object.defineProperty(odd, "userScripts", { get() { throw new Error("no"); } });
  assert.equal((await U.availability(odd, UA.c121)).state, "switchOff");
});

function page(extra = {}) {
  const listeners = {};
  return {
    documentElement: { dataset: { coState: extra.coState === undefined ? "on" : extra.coState } },
    querySelector: extra.querySelector || (() => null),
    querySelectorAll: extra.querySelectorAll || (() => []),
    addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); },
    fire: (type) => (listeners[type] || []).forEach((fn) => fn()),
  };
}

function runWrapped(code, pathname, extra = {}) {
  const sent = [];
  const sandbox = {
    URL,
    location: { pathname, href: "https://school.instructure.com" + pathname },
    document: extra.document || page(),
    chrome: { runtime: { sendMessage: (m) => { sent.push(m); } } },
    marker: [],
  };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return { sent, marker: sandbox.marker };
}

const script = (over = {}) => ({ id: "abcd1234", name: "Mine", enabled: true, pages: ["*"], code: "marker.push(1);", ...over });
const wrapFor = (s) => U.wrap(s, QUIZ, U.pagesToRegex(s.pages, CO.selectors.routes), CO.selectors);

test("the wrapper never runs the author's code on a quiz page", () => {
  const code = wrapFor(script());
  assert.deepEqual(runWrapped(code, "/courses/1/quizzes/2/take").marker, []);
  assert.deepEqual(runWrapped(code, "/courses/1/quizzes/2/questions/3").marker, []);
  assert.deepEqual(runWrapped(code, "/").marker, [1]);
});

test("the wrapper returns on a course page with a tool or quiz frame", () => {
  const code = wrapFor(script());
  const toolDoc = page({ querySelector: (css) => (css.includes("tool_content") ? {} : null) });
  assert.deepEqual(runWrapped(code, "/courses/1/assignments/2", { document: toolDoc }).marker, []);
  const quizDoc = page({ querySelectorAll: () => [{ src: "https://abc.quiz-lti.instructure.com/x", getAttribute: () => "https://abc.quiz-lti.instructure.com/x" }] });
  assert.deepEqual(runWrapped(code, "/courses/1/pages/a", { document: quizDoc }).marker, []);
  // Review part 3 I3: a protocol relative quiz frame and a shard course id.
  const relDoc = page({ querySelectorAll: () => [{ getAttribute: () => "//abc.quiz-lti-iad-prod.instructure.com/x" }] });
  assert.deepEqual(runWrapped(code, "/courses/12~345/assignments/6", { document: relDoc }).marker, []);
  // The dashboard is not a course page, so a tool frame there does not stop it.
  assert.deepEqual(runWrapped(code, "/", { document: toolDoc }).marker, [1]);
});

// Review part 3 I3: the page's own state (safe mode, switched off, not
// Canvas, suspended) decides, and a script can hear when Easel steps back.
test("the wrapper runs only while Easel's page state is on, and tells the script when it is suspended", () => {
  const code = wrapFor(script({ code: "marker.push(1); easel.onSuspend(function () { marker.push('stop'); });" }));
  for (const state of ["neverTouch", "off", "notCanvas", "safe", ""]) {
    assert.deepEqual(runWrapped(code, "/", { document: page({ coState: state }) }).marker, [], state);
  }
  const doc = page();
  const run = runWrapped(code, "/", { document: doc });
  assert.deepEqual(run.marker, [1]);
  doc.fire("co:teardown");
  assert.deepEqual(run.marker, [1, "stop"]);
});

test("the wrapper honours a pages list", () => {
  const code = wrapFor(script({ pages: ["grades"] }));
  assert.deepEqual(runWrapped(code, "/courses/1/grades").marker, [1]);
  assert.deepEqual(runWrapped(code, "/").marker, []);
  assert.equal(U.pagesToRegex(["*"], CO.selectors.routes), null);
  assert.deepEqual(plain(U.pagesToRegex(["quizTake"], CO.selectors.routes)), []);
});

test("a throwing script reports once with a cut message", () => {
  const code = wrapFor(script({ code: "throw new Error('x'.repeat(500));" }));
  const { sent } = runWrapped(code, "/");
  assert.equal(sent.length, 1);
  assert.equal(sent[0].type, "userScript:error");
  assert.equal(sent[0].id, "abcd1234");
  assert.equal(sent[0].message.length, 300);
});

test("a trailing line comment cannot swallow the closing code", () => {
  const code = wrapFor(script({ code: "marker.push(2); // the end" }));
  assert.deepEqual(runWrapped(code, "/").marker, [2]);
});

test("a name with new lines cannot add code, and ids are embedded as JSON", () => {
  const code = wrapFor(script({ name: "x\nmarker.push(9);\u2028marker.push(8);\r//", id: "abcd1234" }));
  const lines = code.split("\n");
  assert.ok(lines[0].startsWith("// Easel custom script: "));
  assert.ok(!lines.slice(1).some((l) => l.includes("marker.push(9)") || l.includes("marker.push(8)")));
  assert.ok(!/[\u2028\u2029\r]/.test(code.split("\n")[0]));
  assert.deepEqual(runWrapped(code, "/").marker, [1]);
  const hostile = U.wrap({ id: "\"); marker.push(7); (\"", pages: ["*"] }, QUIZ, null, CO.selectors).replace("/*CODE*/", "");
  assert.ok(hostile.includes(JSON.stringify("\"); marker.push(7); (\"")));
});

function fakeStore(settings) {
  return { load: async () => ({ settings }) };
}
function areaWith(safe, scripts) {
  return { get: async () => ({ safeMode: safe, userScriptsData: scripts }) };
}
async function sync(ext, { jsEnabled = true, safe = false, scripts = [script()], ua = UA.c140 } = {}) {
  const settings = CO.schema.defaults();
  settings.custom.jsEnabled = jsEnabled;
  return plain(await U.sync(ext, { store: fakeStore(settings), area: areaWith(safe, scripts), userAgent: ua }));
}

// Review part 3 I2: nothing is registered for the browser to run on its
// own any more; older registrations are removed.
test("sync registers nothing and removes Easel's older registrations only", async () => {
  const ext = fakeExt();
  ext.regs.set("coUser:abcd1234", { id: "coUser:abcd1234" });
  ext.regs.set("someoneElse", { id: "someoneElse" });
  const r = await sync(ext);
  assert.deepEqual(r, { registered: 0, removed: 1, state: "ready" });
  assert.deepEqual([...ext.regs.keys()], ["someoneElse"]);
  assert.equal(ext.calls.register.length, 0);
  assert.equal((await sync(fakeExt({ api: false }), { ua: UA.ff130 })).state, "unsupported");
});

const SENDER = (extra = {}) => ({ tab: { id: 4 }, frameId: 0, documentId: "doc-A", url: "https://school.instructure.com/courses/12~345/grades", ...extra });
async function run(ext, { jsEnabled = true, safe = false, scripts = [script()], sender = SENDER(), done = new Set(), ua = UA.c140 } = {}) {
  const settings = CO.schema.defaults();
  settings.custom.jsEnabled = jsEnabled;
  return U.runFor(ext, { sender, settings, area: areaWith(safe, scripts), userAgent: ua, done });
}

test("runFor executes the enabled scripts for this page in the exact document that asked", async () => {
  const ext = fakeExt();
  const scripts = [script(), script({ id: "grades00", pages: ["grades"] }), script({ id: "dash0000", pages: ["dashboard"] }), script({ id: "off00000", enabled: false })];
  const done = new Set();
  const r = await run(ext, { scripts, done });
  assert.deepEqual(plain(r), { ran: 2 });
  assert.equal(ext.calls.execute.length, 2);
  for (const call of ext.calls.execute) {
    assert.deepEqual(plain(call.target), { tabId: 4, documentIds: ["doc-A"] });
    assert.equal(call.world, "USER_SCRIPT");
  }
  assert.ok(ext.calls.execute[0].js[0].code.includes("marker.push(1);"));
  assert.ok(ext.calls.execute[1].js[0].code.includes(JSON.stringify("grades00")));
  assert.deepEqual(plain(ext.calls.world), { messaging: true });
  // The same document asking again runs nothing twice.
  await run(ext, { scripts, done });
  assert.equal(ext.calls.execute.length, 2);
});

test("runFor runs nothing on a quiz page, in safe mode, switched off, without a document id or on another site", async () => {
  for (const opts of [
    { sender: SENDER({ url: "https://school.instructure.com/courses/1/quizzes/2/take" }) },
    { safe: true },
    { jsEnabled: false },
    { sender: SENDER({ documentId: undefined }) },
    { sender: SENDER({ frameId: 2 }) },
    { sender: SENDER({ url: "https://evil.example/" }) },
    { ua: UA.c121, ext: fakeExt({ execute: false }) },
  ]) {
    const ext = opts.ext || fakeExt();
    const r = await run(ext, opts).catch((err) => ({ error: err.message }));
    assert.equal(ext.calls.execute.length, 0, JSON.stringify(opts));
    assert.ok(r.error || r.ran === 0, JSON.stringify(r));
  }
});

test("configureWorld falls back when messaging is not understood", async () => {
  const ext = fakeExt();
  ext.userScripts.configureWorld = async (c) => {
    if (c && c.messaging) throw new Error("Unexpected property: 'messaging'");
    ext.calls.world = c;
  };
  assert.deepEqual(plain(await run(ext)), { ran: 1 });
  assert.deepEqual(plain(ext.calls.world), {});
});

test("validateScripts caps and cleans the stored list", () => {
  const many = Array.from({ length: 12 }, (_, i) => script({ id: "s" + String(i).padStart(7, "0") }));
  assert.equal(U.validateScripts(many).value.length, 10);
  const v = U.validateScripts([script({ code: "x".repeat(70000), pages: ["quizTake", "grades"] }), { id: "BAD" }, script()]);
  assert.equal(v.ok, false);
  assert.equal(v.value.length, 1);
  assert.equal(v.value[0].code.length, 60000);
  assert.deepEqual(plain(v.value[0].pages), ["grades"]);
  assert.equal(v.value[0].enabled, false);
  assert.equal(U.validateScripts([script()], { forceDisabled: true }).value[0].enabled, false);
});

test("errors are stored newest first, cut, capped at 30 and checked", async () => {
  const data = {};
  const area = { get: async (k) => ({ [k[0]]: data[k[0]] }), set: async (o) => Object.assign(data, JSON.parse(JSON.stringify(o))) };
  for (let i = 0; i < 35; i++) await U.recordError(area, { id: "abcd1234", message: "e" + i + "x".repeat(400) }, () => 1000 + i);
  assert.equal(data.userScriptErrors.length, 30);
  assert.ok(data.userScriptErrors[0].message.startsWith("e34"));
  assert.equal(data.userScriptErrors[0].message.length, 300);
  assert.equal(data.userScriptErrors[0].t, 1034);
  assert.equal(await U.recordError(area, { id: 5, message: "x" }), false);
  assert.equal(await U.recordError(area, { id: "abcd1234", message: {} }), false);
});
