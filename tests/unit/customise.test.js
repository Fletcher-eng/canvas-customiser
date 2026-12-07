"use strict";
// Stage 12: the Customise panel's security rules. The service worker's
// nonces (background/customise.js), the panel's message check
// (customise/panel.js), and the settings page (options/start.js) running
// as the panel only inside a frame with a good nonce, and never in a frame
// under its own name.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { loadCO, SRC } = require("../helpers/load.js");

const BASE = "chrome-extension://abc/options/options.html";
const PANEL = "chrome-extension://abc/options/embed.html";
function fakeExt() {
  return {
    runtime: { getURL: (p) => "chrome-extension://abc/" + p },
    windows: { create: async (o) => { fakeExt.opened.push(o); } },
    tabs: { create: async (o) => { fakeExt.opened.push({ tab: o }); }, get: async (id) => ({ id, url: "https://school.instructure.com/" }) },
  };
}
fakeExt.opened = [];
function memoryArea() {
  const store = {};
  return { store, get: async (k) => ({ [k[0]]: store[k[0]] }), set: async (o) => { Object.assign(store, JSON.parse(JSON.stringify(o))); } };
}

const CO = loadCO(["core/ns.js", "core/colour.js", "config/selectors.js", "core/tokens.js", "core/gradient.js", "core/keys.js", "config/schema.js", "core/route.js", "background/lazy.js", "background/customise.js"], { URL, btoa, crypto: globalThis.crypto });
const settings = CO.schema.defaults();
const tabSender = (over = {}) => ({ tab: { id: 7 }, frameId: 0, url: "https://school.instructure.com/courses/1", ...over });
const CANVAS = ["https://school.instructure.com"];
const frameSender = (over = {}) => ({ tab: { id: 7 }, frameId: 3, url: PANEL + "?nonce=x", ...over });

function setup(clock = { t: 1000 }) {
  const area = memoryArea();
  const bg = CO.customiseBg.create(fakeExt(), { area, now: () => clock.t });
  return { bg, area, clock };
}

test("a nonce is minted for an instructure.com tab, carried in the frame address, and works once", async () => {
  const { bg } = setup();
  const r = await bg.mint({ sender: tabSender(), settings });
  assert.equal(r.mode, "frame");
  assert.equal(r.origin, "chrome-extension://abc");
  const nonce = new URL(r.url).searchParams.get("nonce");
  assert.match(nonce, CO.customiseBg.NONCE_RE);
  assert.ok(r.url.startsWith(PANEL + "?nonce="));
  const first = await bg.claim({ message: { nonce, ancestors: CANVAS }, sender: frameSender() });
  assert.equal(first.ok, true);
  assert.equal(first.parentOrigin, "https://school.instructure.com");
  const second = await bg.claim({ message: { nonce, ancestors: CANVAS }, sender: frameSender() });
  assert.equal(second.ok, false, "a nonce never works twice");
});

test("two claims racing for one nonce: only one wins", async () => {
  const { bg } = setup();
  const nonce = new URL((await bg.mint({ sender: tabSender(), settings })).url).searchParams.get("nonce");
  const both = await Promise.all([bg.claim({ message: { nonce, ancestors: CANVAS }, sender: frameSender() }), bg.claim({ message: { nonce, ancestors: CANVAS }, sender: frameSender() })]);
  assert.deepEqual(both.map((r) => r.ok).sort(), [false, true]);
});

test("a claim fails from another tab, from the top frame, from another page, when stale or made up, and spends the nonce", async () => {
  const { bg, clock } = setup();
  const mint = async () => new URL((await bg.mint({ sender: tabSender(), settings })).url).searchParams.get("nonce");
  const cases = [
    frameSender({ tab: { id: 8 } }),
    frameSender({ tab: undefined }),
    frameSender({ frameId: 0 }),
    frameSender({ url: "chrome-extension://abc/popup/popup.html" }),
    frameSender({ url: BASE + "?embed=1&nonce=x" }),
    frameSender({ url: "https://evil.example/options/options.html" }),
    undefined,
  ];
  for (const sender of cases) {
    const nonce = await mint();
    assert.equal((await bg.claim({ message: { nonce, ancestors: CANVAS }, sender })).ok, false, JSON.stringify(sender));
    assert.equal((await bg.claim({ message: { nonce, ancestors: CANVAS }, sender: frameSender() })).ok, false, "spent by the failed try");
  }
  const old = await mint();
  clock.t += CO.customiseBg.TTL_MS + 1;
  assert.equal((await bg.claim({ message: { nonce: old, ancestors: CANVAS }, sender: frameSender() })).ok, false, "stale");
  for (const nonce of [undefined, "", "short", "x".repeat(32) + "!", "A".repeat(32), { toString: () => "x" }]) {
    assert.equal((await bg.claim({ message: { nonce, ancestors: CANVAS }, sender: frameSender() })).ok, false, String(nonce));
  }
});

test("a mint racing a claim never writes the claimed nonce back", async () => {
  const { bg, area } = setup();
  const nonce = new URL((await bg.mint({ sender: tabSender(), settings })).url).searchParams.get("nonce");
  // The mint reads the table first, then the claim spends the nonce, then
  // the mint writes: the old read must not bring the nonce back.
  const realGet = area.get;
  let release;
  const gate = new Promise((r) => { release = r; });
  area.get = async (k) => {
    const got = await realGet(k);
    area.get = realGet;
    await gate;
    return got;
  };
  const minting = bg.mint({ sender: tabSender(), settings });
  await new Promise((r) => setImmediate(r));
  assert.equal((await bg.claim({ message: { nonce, ancestors: CANVAS }, sender: frameSender() })).ok, true);
  release();
  await minting;
  assert.equal(Object.hasOwn(area.store[CO.customiseBg.KEY], nonce), false);
});

test("a claim must come from a frame sitting directly in the Canvas page the nonce was made for", async () => {
  const { bg } = setup();
  const mint = async () => new URL((await bg.mint({ sender: tabSender(), settings })).url).searchParams.get("nonce");
  for (const ancestors of [
    [], ["https://evil.example"], ["https://school.instructure.com", "https://evil.example"],
    ["https://evil.example", "https://school.instructure.com"], ["https://other.instructure.com"], undefined, "https://school.instructure.com",
  ]) {
    const nonce = await mint();
    assert.equal((await bg.claim({ message: { nonce, ancestors }, sender: frameSender() })).ok, false, JSON.stringify(ancestors));
  }
  // Firefox has no ancestorOrigins, so it sends null and the other checks apply alone.
  assert.equal((await bg.claim({ message: { nonce: await mint(), ancestors: null }, sender: frameSender() })).ok, true);
  assert.equal((await bg.claim({ message: { nonce: await mint(), ancestors: CANVAS }, sender: frameSender() })).ok, true);
});

test("the popup's Customise Canvas only asks Easel's own page script in frame 0, and injects nothing", async () => {
  const sent = [];
  const ext = fakeExt();
  ext.scripting = { executeScript: async () => { throw new Error("must not inject"); } };
  ext.tabs.sendMessage = async (tabId, m, o) => { sent.push([tabId, m, o]); return tabId === 7 ? { ok: true } : undefined; };
  const bg = CO.customiseBg.create(ext, { area: memoryArea() });
  assert.deepEqual({ ...(await bg.openInTab({ tabId: 7 })) }, { ok: true });
  // A quiz page has no Easel, so nothing answers and the popup is told no.
  await assert.rejects(bg.openInTab({ tabId: 9 }));
  await assert.rejects(bg.openInTab({ tabId: "7" }));
  assert.deepEqual(JSON.parse(JSON.stringify(sent)), [[7, { type: "customise:open" }, { frameId: 0 }], [9, { type: "customise:open" }, { frameId: 0 }]]);
});

test("nonces are random, and a page asking in a loop cannot fill storage", async () => {
  const { bg, area } = setup();
  const seen = new Set();
  for (let i = 0; i < 50; i++) seen.add(new URL((await bg.mint({ sender: tabSender(), settings })).url).searchParams.get("nonce"));
  assert.equal(seen.size, 50);
  assert.ok(Object.keys(area.store[CO.customiseBg.KEY]).length <= 20);
});

test("mint refuses frames, quiz pages and addresses Easel may not run on, and custom domains get the window", async () => {
  const { bg } = setup();
  await assert.rejects(bg.mint({ sender: tabSender({ frameId: 2 }), settings }));
  await assert.rejects(bg.mint({ sender: tabSender({ tab: undefined }), settings }));
  await assert.rejects(bg.mint({ sender: tabSender({ url: "https://school.instructure.com/courses/1/quizzes/2/take" }), settings }));
  await assert.rejects(bg.mint({ sender: tabSender({ url: "https://evil.example/" }), settings }));
  const own = { ...settings, domains: ["canvas.myschool.edu"] };
  assert.deepEqual({ ...(await bg.mint({ sender: tabSender({ url: "https://canvas.myschool.edu/" }), settings: own })) }, { ok: true, mode: "window" });
  fakeExt.opened = [];
  await bg.openWindow({ sender: tabSender({ url: "https://canvas.myschool.edu/" }), settings: own });
  assert.deepEqual(JSON.parse(JSON.stringify(fakeExt.opened)), [{ url: BASE, type: "popup", width: 460, height: 760 }]);
  await assert.rejects(bg.openWindow({ sender: tabSender({ url: "https://evil.example/" }), settings }));
});

// The panel's message rule.
const P = loadCO(["core/ns.js", "widgets/util.js", "customise/panel.js"]).customise;
const frame = {};
const ORIGIN = "chrome-extension://abc";
const msg = (over) => ({ source: frame, origin: ORIGIN, data: { easel: "customise", type: "ready" }, ...over });

test("the panel accepts only ready and close, from its own frame, from the extension's exact origin", () => {
  assert.equal(P.readMessage(msg(), frame, ORIGIN), "ready");
  assert.equal(P.readMessage(msg({ data: { easel: "customise", type: "close" } }), frame, ORIGIN), "close");
  // Wrong source: the page itself, or another frame.
  assert.equal(P.readMessage(msg({ source: {} }), frame, ORIGIN), null);
  assert.equal(P.readMessage(msg({ source: null }), frame, ORIGIN), null);
  assert.equal(P.readMessage(msg(), null, ORIGIN), null);
  // Wrong origin, close but not exact.
  for (const origin of ["https://school.instructure.com", "chrome-extension://abd", "chrome-extension://abc/", "null", ""]) {
    assert.equal(P.readMessage(msg({ origin }), frame, ORIGIN), null, origin);
  }
  assert.equal(P.readMessage(msg(), frame, ""), null);
  // Unknown types, extra keys, oversized payloads and odd shapes.
  for (const data of [
    { easel: "customise", type: "size" }, { easel: "customise", type: "setSettings" }, { easel: "customise", type: "__proto__" },
    { easel: "customise", type: "ready", settings: {} }, { easel: "customise", type: "ready", pad: "x".repeat(100000) },
    { easel: "other", type: "ready" }, { type: "ready" }, ["customise", "ready"], "ready", null, 7,
    Object.assign(Object.create({ easel: "customise" }), { type: "ready", x: 1 }),
  ]) {
    assert.equal(P.readMessage(msg({ data }), frame, ORIGIN), null, JSON.stringify(data));
  }
});

// options/start.js under its two names, with fake browser objects.
function runStart({ framed, page = "embed.html", search = "", reply, ancestorOrigins }) {
  const appended = [];
  const sent = [];
  const root = { style: { display: "" }, classList: { add(c) { root.cls = c; } } };
  const win = {};
  win.top = framed ? {} : win;
  const context = vm.createContext({
    window: win, location: { search, pathname: "/options/" + page, ancestorOrigins }, URLSearchParams, Array,
    document: { documentElement: root, createElement: () => ({}), body: { appendChild: (s) => appended.push(s.src) } },
    CO: { ext: { runtime: { sendMessage: async (m) => { sent.push(m); return reply; } } } },
    Promise,
  });
  context.globalThis = context;
  vm.runInContext(fs.readFileSync(path.join(SRC, "options/start.js"), "utf8"), context);
  return { appended, sent, root, context };
}

const GOOD = { ok: true, parentOrigin: "https://school.instructure.com" };
const FULL_ONLY = ["netlogPanel.js", "feedsPanel.js", "editors.js", "jsPanel.js", "resetPanel.js"];

test("the panel page stays blank and loads nothing unless it is framed and its nonce is accepted", async () => {
  const none = runStart({ framed: true, search: "" });
  assert.equal(none.root.style.display, "none");
  assert.deepEqual([none.appended, none.sent], [[], []]);
  const refused = runStart({ framed: true, search: "?nonce=abc", reply: { ok: false } });
  await new Promise((r) => setImmediate(r));
  assert.equal(refused.sent[0].type, "customise:claim");
  assert.equal(refused.root.style.display, "none");
  assert.deepEqual(refused.appended, []);
  // Opened at the top of a window (a page's window.open, with or without
  // an opener), even with a good nonce: blank, and the nonce is not tried.
  const top = runStart({ framed: false, search: "?nonce=abc", reply: GOOD });
  await new Promise((r) => setImmediate(r));
  assert.equal(top.root.style.display, "none");
  assert.deepEqual([top.appended, top.sent], [[], []]);
  const good = runStart({ framed: true, search: "?nonce=abc", reply: GOOD, ancestorOrigins: { 0: "https://school.instructure.com", length: 1 } });
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(JSON.parse(JSON.stringify(good.sent)), [{ type: "customise:claim", nonce: "abc", ancestors: ["https://school.instructure.com"] }]);
  assert.equal(refused.sent[0].ancestors, null, "no ancestorOrigins, as in Firefox: null");
  assert.equal(good.root.style.display, "");
  assert.equal(good.root.cls, "embed");
  assert.ok(good.appended.includes("options.js") && good.appended[good.appended.length - 1] === "embed.js");
  assert.equal(good.context.CO.embed.parentOrigin, "https://school.instructure.com");
  // The scripts for the data-full-only sections, which the panel page has not got, are never loaded there.
  for (const f of FULL_ONLY) assert.equal(good.appended.includes(f), false, f);
});

test("the settings page loads at once as its own tab, and never inside a frame", async () => {
  const own = runStart({ framed: false, page: "options.html", search: "?nonce=abc" });
  assert.ok(own.appended.length > 40);
  for (const f of FULL_ONLY) assert.ok(own.appended.includes(f), f);
  assert.deepEqual(own.sent, []);
  const framed = runStart({ framed: true, page: "options.html", search: "?nonce=abc", reply: GOOD });
  await new Promise((r) => setImmediate(r));
  assert.equal(framed.root.style.display, "none");
  assert.deepEqual([framed.appended, framed.sent], [[], []]);
});

test("only the panel page is web accessible, and the build writes it from the settings page", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(SRC, "manifest.json"), "utf8"));
  assert.deepEqual(manifest.web_accessible_resources, [{ resources: ["options/embed.html"], matches: ["https://*.instructure.com/*"] }]);
  assert.equal(fs.existsSync(path.join(SRC, "options/embed.html")), false, "never kept by hand, so the two cannot drift");
  assert.match(fs.readFileSync(path.join(SRC, "..", "tools/build.mjs"), "utf8"), /writeFileSync\(join\(OUT, "options\/embed\.html"\), embedPage\(/);
});
