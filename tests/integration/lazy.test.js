"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, clearLocal } = require("../helpers/harness.js");
const { item, openPage, hasHost, widgetsAttr, sleep, until } = require("../helpers/widgets.js");

let env;
let servers;
let base;

test.before(async () => {
  servers = await startServers();
  env = await launch();
  base = "http://127.0.0.1:" + servers.httpPort;
  await env.sw.evaluate(() => {
    self.__lazyAsks = 0;
    chrome.runtime.onMessage.addListener((m) => { if (m && m.type === "lazy:load") self.__lazyAsks++; });
  });
});

test.after(async () => {
  await env.close();
  servers.close();
});

test.beforeEach(async () => {
  await clearLocal(env.sw);
  await env.sw.evaluate(() => { self.__lazyAsks = 0; });
});

// Runs code in the content script world of the page, so messages carry the
// same sender (tab, frame 0, page address) as the extension's own scripts.
async function inContentWorld(page, expression) {
  const cdp = await page.context().newCDPSession(page);
  const contexts = [];
  cdp.on("Runtime.executionContextCreated", (e) => contexts.push(e.context));
  await cdp.send("Runtime.enable");
  const ctx = await until(() => contexts.find((c) => c.auxData && c.auxData.type === "isolated" && /Easel/.test(c.name)));
  assert.ok(ctx, "found the content script world");
  const r = await cdp.send("Runtime.evaluate", { expression, contextId: ctx.id, awaitPromise: true, returnByValue: true });
  await cdp.detach();
  return r.result.value;
}

test("a page with widgets off never asks for the module", async () => {
  await setSettings(env.sw, { widgets: { enabled: false, items: [item()] }, pet: { enabled: true } });
  const { page } = await openPage(env, base + "/");
  await sleep(1500);
  assert.equal(await env.sw.evaluate(() => self.__lazyAsks), 0);
  assert.equal(await widgetsAttr(page), null);
  assert.equal(await hasHost(page), false);
  await page.close();
});

test("a page with nothing to show away from the dashboard never asks", async () => {
  await setSettings(env.sw, { widgets: { items: [item()] } });
  const { page } = await openPage(env, base + "/courses/1/grades");
  await sleep(1500);
  assert.equal(await env.sw.evaluate(() => self.__lazyAsks), 0);
  assert.equal(await hasHost(page), false);
  await page.close();
});

test("an unknown module is refused", async () => {
  await setSettings(env.sw, { widgets: { enabled: false } });
  const { page } = await openPage(env, base + "/");
  const r = await inContentWorld(page, 'chrome.runtime.sendMessage({ type: "lazy:load", module: "nope" })');
  assert.equal(r.ok, false);
  const proto = await inContentWorld(page, 'chrome.runtime.sendMessage({ type: "lazy:load", module: "__proto__" })');
  assert.equal(proto.ok, false);
  assert.equal(await hasHost(page), false);
  await page.close();
});

test("an extension page cannot load the module", async () => {
  const options = await env.ctx.newPage();
  await options.goto("chrome-extension://" + env.extId + "/options/options.html");
  const r = await options.evaluate(() => chrome.runtime.sendMessage({ type: "lazy:load", module: "widgets" }));
  assert.equal(r.ok, false);
  await options.close();
});

test("two quick asks still give one widget layer", async () => {
  await setSettings(env.sw, { widgets: { items: [item()] } });
  const { page, errors } = await openPage(env, base + "/");
  assert.equal(await until(() => widgetsAttr(page)), "on");
  const r = await inContentWorld(page, 'Promise.all([chrome.runtime.sendMessage({ type: "lazy:load", module: "widgets" }), chrome.runtime.sendMessage({ type: "lazy:load", module: "widgets" })])');
  assert.deepEqual(r.map((x) => x.ok), [true, true]);
  await sleep(500);
  assert.equal(await page.evaluate(() => document.querySelectorAll("#coWidgetsHost").length), 1);
  assert.equal(await page.locator("[data-co=widget]").count(), 1);
  assert.equal(await page.locator("[data-co=dock]").count(), 1);
  assert.deepEqual(errors, []);
  await page.close();
});
