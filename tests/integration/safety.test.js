"use strict";
// The one cross feature safety check kept from the Stage 7B plan: with every
// feature switched on, a quiz page and a suspended tool page get nothing at
// all from Easel (academic integrity).
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, setLocal, clearLocal, getLocal } = require("../helpers/harness.js");
const { item, openPage } = require("../helpers/widgets.js");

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
    widgets: { items: [item({ showOn: "everywhere" })] },
    pet: { enabled: true },
    privacy: { enabled: true },
    layout: { focusMode: true, compact: true, backToTop: true },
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
