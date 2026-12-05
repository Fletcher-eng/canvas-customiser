"use strict";
// Cross feature safety checks from the Stage 7B plan, Task 2: with every
// feature switched on, a quiz page and a suspended tool page get nothing at
// all from Easel (academic integrity); safe mode leaves no trace; features
// switched off leave the page as it was; and no console message says a
// module is missing.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, setLocal, clearLocal, getLocal } = require("../helpers/harness.js");
const { item, openPage, until, sleep } = require("../helpers/widgets.js");

let env;
let servers;
let base;

test.before(async () => {
  servers = await startServers();
  env = await launch();
  base = "http://127.0.0.1:" + servers.httpPort;
  // A stand in userScripts API, so a custom script run would be recorded.
  await env.sw.evaluate(() => {
    self.__lazyAsks = [];
    self.__ran = 0;
    chrome.runtime.onMessage.addListener((m) => { if (m && m.type === "lazy:load") self.__lazyAsks.push(m.module); });
    const fake = {
      getScripts: async () => [], configureWorld: async () => {}, register: async () => {}, unregister: async () => {},
      execute: async () => { self.__ran++; return []; },
    };
    for (const api of new Set([chrome, CO.ext])) {
      Object.defineProperty(api, "userScripts", { value: fake, configurable: true, writable: true });
      api.permissions.contains = async () => true;
    }
  });
});

test.after(async () => {
  await env.close();
  servers.close();
});

function everythingOn() {
  return {
    theme: { colours: { bg: "#112233" } },
    appearance: { mode: "on" },
    // A rail widget too, so the rail and its room on the right are covered.
    // Stage 11: class progress with a streak, and Canvas's To Do hidden.
    widgets: { items: [item({ showOn: "everywhere" }), item({ type: "todo", rail: true, rows: 5, showOn: "everywhere", config: { progress: "on", streak: true } })], style: "glass" },
    pet: { enabled: true },
    privacy: { enabled: true },
    layout: { focusMode: true, compact: true, backToTop: true, hideCanvasTodo: true },
    courses: { names: { 101: "Plants" } },
    custom: { cssEnabled: true, jsEnabled: true },
  };
}

// Everything Easel could leave on a page.
function traces(page) {
  return page.evaluate(() => {
    const root = document.documentElement;
    const coAttrs = [...root.attributes].map((a) => a.name).filter((n) => n.startsWith("data-co") && n !== "data-co-state");
    const marked = document.querySelectorAll("[data-co],[data-co-s],[data-co-tool],[id$=Host][id^=co]").length;
    return { sheets: document.adoptedStyleSheets.length, coAttrs, marked, outline: getComputedStyle(document.body).outlineStyle };
  });
}

for (const [label, path] of [
  ["a quiz taking page", "/courses/1/quizzes/2/take"],
  ["a quiz page on a shard course id", "/courses/12~345/quizzes/7/take"],
  ["a course page holding a tool launch frame", "/courses/1/assignments/2?fixture=toolLaunch&now=1"],
  ["a shard course page holding a tool launch frame", "/courses/12~345/assignments/6?fixture=toolLaunch&now=1"],
]) {
  test("with every feature on, " + label + " gets nothing from Easel", async () => {
    await clearLocal(env.sw);
    await setSettings(env.sw, everythingOn());
    await setLocal(env.sw, {
      customCss: [{ id: "redsnip1", name: "Red", enabled: true, pages: ["*"], css: "body{outline:3px solid red}" }],
      userScriptsData: [{ id: "abcd1234", name: "Helper", enabled: true, pages: ["*"], code: "document.title = 'RAN'" }],
    });
    await env.sw.evaluate(() => { self.__lazyAsks = []; self.__ran = 0; });
    const { page, errors } = await openPage(env, base + path);
    await page.waitForTimeout(1500);
    for (const keys of ["Control+KeyK", "Alt+KeyF", "Alt+KeyP", "Alt+KeyE"]) await page.keyboard.press(keys);
    await page.mouse.wheel(0, 4000);
    await page.waitForTimeout(600);
    assert.deepEqual(await traces(page), { sheets: 0, coAttrs: [], marked: 0, outline: "none" });
    assert.notEqual(await page.title(), "RAN");
    assert.deepEqual(await env.sw.evaluate(() => self.__lazyAsks), [], "a module was asked for");
    assert.equal(await env.sw.evaluate(() => self.__ran), 0, "a custom script was sent");
    const s = await getLocal(env.sw, "settings");
    assert.equal(s.privacy.enabled, true, "a shortcut changed settings");
    assert.equal(s.layout.focusMode, true, "a shortcut changed settings");
    assert.deepEqual(errors, []);
    await page.close();
  });
}

// Every console message and uncaught error from every world of the page,
// Easel's own content script world included, which page.on("console") does
// not always see.
async function watchAllWorlds(page) {
  const out = [];
  const cdp = await page.context().newCDPSession(page);
  cdp.on("Runtime.consoleAPICalled", (e) => out.push({ type: e.type, text: e.args.map((a) => a.value === undefined ? a.description || "" : String(a.value)).join(" ") }));
  cdp.on("Runtime.exceptionThrown", (e) => out.push({ type: "exception", text: (e.exceptionDetails.exception && e.exceptionDetails.exception.description) || e.exceptionDetails.text }));
  await cdp.send("Runtime.enable");
  return out;
}
const MISSING = /\[Easel\].*stopped|is not a function|is not defined|Cannot read properties of (undefined|null)|undefined \(reading/;

test("moving into a quiz page in place removes everything, and moving out brings it back", async () => {
  await clearLocal(env.sw);
  await setSettings(env.sw, { ...everythingOn(), layout: { compact: true, backToTop: true } });
  const { page, errors } = await openPage(env, base + "/");
  assert.ok(await until(async () => (await traces(page)).marked > 0, 6000), "Easel drew something on the dashboard");
  await page.evaluate(() => history.pushState({}, "", "/courses/1/quizzes/2/take"));
  assert.ok(await until(async () => {
    const t = await traces(page);
    return t.sheets === 0 && t.coAttrs.length === 0 && t.marked === 0;
  }, 4000), JSON.stringify(await traces(page)));
  await page.evaluate(() => history.pushState({}, "", "/"));
  assert.ok(await until(async () => (await traces(page)).sheets > 0 && (await traces(page)).marked > 0, 6000), "everything came back");
  assert.deepEqual(errors, []);
  await page.close();
});

test("safe mode removes every trace and stops watching the page, and turning it off restores everything", async () => {
  await clearLocal(env.sw);
  await setSettings(env.sw, { ...everythingOn(), layout: { compact: true, backToTop: true } });
  const { page, errors } = await openPage(env, base + "/");
  assert.ok(await until(async () => (await traces(page)).marked > 0 && (await traces(page)).sheets > 0, 6000));
  await setLocal(env.sw, { safeMode: true });
  assert.ok(await until(async () => {
    const t = await traces(page);
    return t.sheets === 0 && t.coAttrs.length === 0 && t.marked === 0 && t.outline === "none";
  }, 4000), JSON.stringify(await traces(page)));
  // Nothing is still watching: new frames, white boxes and course links that
  // Easel would mark stay untouched.
  await page.evaluate(() => {
    const d = document.createElement("div");
    d.style.background = "#ffffff";
    d.innerHTML = "<p>late content</p><iframe src='/frame'></iframe>";
    document.body.appendChild(d);
    history.pushState({}, "", "/courses/1");
    history.pushState({}, "", "/");
  });
  await sleep(1200);
  for (const keys of ["Control+KeyK", "Alt+KeyF", "Alt+KeyE"]) await page.keyboard.press(keys);
  await sleep(400);
  assert.deepEqual(await traces(page), { sheets: 0, coAttrs: [], marked: 0, outline: "none" });
  assert.equal(await page.evaluate(() => document.documentElement.dataset.coState), "safe");
  await setLocal(env.sw, { safeMode: false });
  assert.ok(await until(async () => (await traces(page)).sheets > 0 && (await traces(page)).marked > 0, 6000), "everything came back");
  assert.equal(await page.evaluate(() => document.documentElement.dataset.coState), "on");
  assert.deepEqual(errors, []);
  await page.close();
});

// Every element's look, for the properties Easel could ever change.
const PROPS = ["color", "backgroundColor", "backgroundImage", "display", "visibility", "position", "width", "height",
  "marginLeft", "marginRight", "marginTop", "paddingLeft", "paddingTop", "fontFamily", "fontSize", "lineHeight",
  "filter", "outlineStyle", "borderTopColor", "opacity", "zIndex", "colorScheme"];
function snapshot(page) {
  return page.evaluate((props) => [...document.querySelectorAll("*")].map((el) => {
    const cs = getComputedStyle(el);
    return el.tagName + (el.id ? "#" + el.id : "") + " " + props.map((p) => cs[p]).join("|");
  }), PROPS);
}

test("with widgets off, dark mode off and every layout switch off, the dashboard looks exactly as without Easel", async () => {
  await clearLocal(env.sw);
  const layoutOff = { minimalNav: false, hideLogo: false, hideHelp: false, hideRightSide: false, hideBreadcrumbs: false, focusMode: false, compact: false, backToTop: false };
  await setSettings(env.sw, { widgets: { enabled: false, items: [item()] }, appearance: { mode: "off" }, layout: layoutOff });
  const settings = await getLocal(env.sw, "settings");
  for (const k of Object.keys(settings.layout)) if (typeof settings.layout[k] === "boolean") assert.equal(settings.layout[k], false, "layout." + k);
  // localhost is the same server, but no Easel script runs there.
  const plain = await openPage(env, "http://localhost:" + servers.httpPort + "/");
  await plain.page.waitForLoadState("load");
  const before = await snapshot(plain.page);
  assert.equal(await plain.page.evaluate(() => document.documentElement.dataset.coState), undefined);
  const withEasel = await openPage(env, base + "/");
  await until(() => withEasel.page.evaluate(() => document.documentElement.dataset.coState === "on"));
  await withEasel.page.mouse.wheel(0, 3000);
  await sleep(1200);
  const after = await snapshot(withEasel.page);
  assert.equal(after.length, before.length, "Easel added or removed elements");
  const diff = after.filter((line, i) => line !== before[i]);
  assert.deepEqual(diff, [], "computed styles differ");
  assert.deepEqual(withEasel.errors, []);
  await plain.page.close();
  await withEasel.page.close();
});

test("with every feature on, no console message in any world says a module or property is missing", async () => {
  await clearLocal(env.sw);
  await setSettings(env.sw, {
    ...everythingOn(),
    privacy: { enabled: false },
    layout: { compact: true, backToTop: true },
    widgets: { items: [item({ type: "clock" }), item({ row: 4, type: "notes" }), item({ row: 6, type: "nextDue", showOn: "everywhere" })] },
  });
  await setLocal(env.sw, { customCss: [{ id: "redsnip1", name: "Red", enabled: true, pages: ["*"], css: "h1{outline:1px solid red}" }] });
  for (const path of ["/", "/courses/1", "/courses/1/grades", "/courses/101?fixture=canvasLayout"]) {
    const page = await env.ctx.newPage();
    const seen = await watchAllWorlds(page);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e));
    await page.goto(base + path);
    await until(() => page.evaluate(() => document.documentElement.dataset.coState === "on"));
    await sleep(800);
    await page.keyboard.press("Control+KeyK");
    await sleep(500);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Alt+KeyE");
    await sleep(500);
    await page.keyboard.press("Alt+KeyE");
    await page.mouse.wheel(0, 3000);
    await sleep(800);
    const bad = seen.filter((m) => m.type === "error" || m.type === "exception" || MISSING.test(m.text));
    assert.deepEqual(bad, [], path);
    assert.deepEqual(errors, [], path);
    await page.close();
  }
});
