"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, setLocal, getLocal, clearLocal, getBg, waitFor } = require("../helpers/harness.js");

const PAGE_BG = "rgb(250, 250, 250)";
let env;
let servers;
let slow;
let base;

test.before(async () => {
  servers = await startServers();
  slow = await startServers({ delayMs: 400 });
  env = await launch();
  base = "http://127.0.0.1:" + servers.httpPort;
});

test.after(async () => {
  await env.close();
  servers.close();
  slow.close();
});

test.beforeEach(async () => {
  await clearLocal(env.sw);
});

async function openPage(url) {
  const page = await env.ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e));
  await page.goto(url);
  return { page, errors };
}

test("a colour applies, updates live and survives a reload", async () => {
  await setSettings(env.sw, { theme: { colours: { bg: "#112233" } } });
  const { page } = await openPage(base + "/");
  assert.equal(await waitFor(() => getBg(page), "rgb(17, 34, 51)"), "rgb(17, 34, 51)");
  await setSettings(env.sw, { theme: { colours: { bg: "#445566" } } });
  assert.equal(await waitFor(() => getBg(page), "rgb(68, 85, 102)"), "rgb(68, 85, 102)");
  await page.reload();
  assert.equal(await waitFor(() => getBg(page), "rgb(68, 85, 102)"), "rgb(68, 85, 102)");
  await page.close();
});

test("the last theme is in place by the first frame, 20 loads in a row", async () => {
  await setSettings(env.sw, { theme: { colours: { bg: "#112233" } } });
  const url = "http://127.0.0.1:" + slow.httpPort + "/";
  const warm = await openPage(url);
  await waitFor(() => getBg(warm.page), "rgb(17, 34, 51)");
  assert.ok(await getLocal(env.sw, "themeCache"));
  assert.ok(await waitFor(() => warm.page.evaluate(() => localStorage.getItem("easelBoot") !== null), true));
  await warm.page.close();

  for (let i = 0; i < 20; i++) {
    const page = await env.ctx.newPage();
    await page.addInitScript(() => {
      requestAnimationFrame(() => {
        window.__sheetsAtFirstFrame = document.adoptedStyleSheets.length;
      });
    });
    await page.goto(url);
    await page.waitForFunction(() => window.__sheetsAtFirstFrame !== undefined);
    const sheets = await page.evaluate(() => window.__sheetsAtFirstFrame);
    assert.ok(sheets >= 1, "load " + (i + 1) + ": sheets at first frame: " + sheets);
    await page.close();
  }
});

test("the page copy never holds the list of school addresses", async () => {
  await setSettings(env.sw, { theme: { colours: { bg: "#112233" } }, domains: ["canvas.myschool.test"] });
  const { page } = await openPage(base + "/");
  assert.equal(await waitFor(() => getBg(page), "rgb(17, 34, 51)"), "rgb(17, 34, 51)");
  await page.waitForFunction(() => localStorage.getItem("easelBoot") !== null);
  const text = await page.evaluate(() => localStorage.getItem("easelBoot"));
  assert.ok(text, "a copy was written");
  assert.doesNotMatch(text, /myschool/);
  assert.equal(JSON.parse(text).ok, true);
  assert.equal(JSON.parse(text).domains, undefined);
  await page.close();
});

test("safe mode leaves the page alone and can be switched by address", async () => {
  await setSettings(env.sw, { theme: { colours: { bg: "#112233" } } });
  await setLocal(env.sw, { safeMode: true });
  const { page } = await openPage(base + "/");
  await page.waitForFunction(() => document.documentElement.dataset.coState === "safe");
  assert.equal(await getBg(page), PAGE_BG);
  await setLocal(env.sw, { safeMode: false });
  assert.equal(await waitFor(() => getBg(page), "rgb(17, 34, 51)"), "rgb(17, 34, 51)");

  await page.goto(base + "/?easel_safe=1");
  await page.waitForFunction(() => document.documentElement.dataset.coState === "safe");
  assert.equal(await getLocal(env.sw, "safeMode"), true);
  assert.equal(await getBg(page), PAGE_BG);

  await page.goto(base + "/?easel_safe=0");
  assert.equal(await waitFor(() => getBg(page), "rgb(17, 34, 51)"), "rgb(17, 34, 51)");
  assert.equal(await getLocal(env.sw, "safeMode"), false);
  await page.close();
});

test("quiz taking pages are never painted", async () => {
  await setSettings(env.sw, { theme: { colours: { bg: "#112233" } } });
  const { page } = await openPage(base + "/courses/1/quizzes/2/take");
  await page.waitForTimeout(500);
  assert.equal(await getBg(page), PAGE_BG);
  assert.equal(await page.evaluate(() => document.documentElement.hasAttribute("data-co-state")), false);
  assert.equal(await page.evaluate(() => document.adoptedStyleSheets.length), 0);
  await page.close();
});

test("a page that is not Canvas ends with no stylesheet", async () => {
  await setSettings(env.sw, { theme: { colours: { bg: "#112233" } } });
  const { page } = await openPage(base + "/notcanvas");
  await page.waitForFunction(() => document.documentElement.dataset.coState === "notCanvas");
  assert.equal(await page.evaluate(() => document.adoptedStyleSheets.length), 0);
  assert.equal(await getBg(page), PAGE_BG);
  await page.close();
});

test("corrupt or newer settings load without errors and without paint", async () => {
  for (const value of ["garbage", { schemaVersion: 99, theme: { colours: { bg: "#112233" } } }]) {
    await clearLocal(env.sw);
    await setLocal(env.sw, { settings: value });
    const { page, errors } = await openPage(base + "/");
    await page.waitForFunction(() => document.documentElement.dataset.coState !== undefined);
    await page.waitForTimeout(300);
    assert.equal(await getBg(page), PAGE_BG);
    assert.deepEqual(errors, []);
    assert.deepEqual(await getLocal(env.sw, "settings"), value);
    await page.close();
  }
});

test("the health check reports after load", async () => {
  await setSettings(env.sw, {});
  const { page } = await openPage(base + "/");
  const health = await waitFor(async () => {
    const h = await getLocal(env.sw, "health");
    return h && h.features && h.features.shell.state;
  }, "ok", 5000);
  assert.equal(health, "ok");
  const h = await getLocal(env.sw, "health");
  assert.equal(h.routeId, "dashboard");
  await page.close();
});
