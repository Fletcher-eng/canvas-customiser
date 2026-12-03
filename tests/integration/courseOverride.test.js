"use strict";
// Per course overrides: a profile mapped to one course changes that course
// only, follows in page moves, falls back when the profile is deleted, and
// is already on at the first frame after a reload.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, setLocal, clearLocal, waitFor } = require("../helpers/harness.js");
const { openPage } = require("../helpers/widgets.js");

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

const dark = (page) => page.evaluate(() => document.documentElement.getAttribute("data-co-dark"));
const NIGHT = { darkone1: { name: "Night", settings: { appearance: { mode: "on" } } } };

async function mapped() {
  await setSettings(env.sw, { profile: { activeId: null, courseMap: { 5: "darkone1" } } });
  await setLocal(env.sw, { profiles: NIGHT });
}

test("a mapped course is dark while other courses and the dashboard stay light", async () => {
  await mapped();
  const { page, errors } = await openPage(env, base + "/courses/5/");
  assert.equal(await waitFor(() => dark(page), "1", 3000), "1");
  await page.goto(base + "/courses/6/");
  await page.waitForTimeout(500);
  assert.equal(await dark(page), null);
  await page.goto(base + "/");
  await page.waitForTimeout(500);
  assert.equal(await dark(page), null);
  assert.deepEqual(errors, []);
  await page.close();
});

test("in page moves switch the override on and off", async () => {
  await mapped();
  const { page } = await openPage(env, base + "/courses/6/");
  assert.equal(await waitFor(() => page.evaluate(() => document.documentElement.dataset.coState), "on", 3000), "on");
  assert.equal(await dark(page), null);
  await page.evaluate(() => history.pushState({}, "", "/courses/5/"));
  assert.equal(await waitFor(() => dark(page), "1", 2000), "1");
  await page.evaluate(() => history.pushState({}, "", "/courses/6/"));
  assert.equal(await waitFor(() => dark(page), null, 2000), null);
  await page.evaluate(() => history.pushState({}, "", "/"));
  assert.equal(await waitFor(() => dark(page), null, 2000), null);
  await page.close();
});

test("deleting the profile removes the override", async () => {
  await mapped();
  const { page } = await openPage(env, base + "/courses/5/");
  assert.equal(await waitFor(() => dark(page), "1", 3000), "1");
  await setLocal(env.sw, { profiles: {} });
  assert.equal(await waitFor(() => dark(page), null, 3000), null);
  await page.close();
});

test("a reload on the mapped course is dark at the first frame", async () => {
  await mapped();
  const url = "http://127.0.0.1:" + slow.httpPort + "/courses/5/";
  const warm = await env.ctx.newPage();
  await warm.goto(url);
  await waitFor(() => dark(warm), "1", 3000);
  await waitFor(() => warm.evaluate(() => (localStorage.getItem("easelBoot") || "").includes("\"courses\"")), true, 3000);
  await warm.close();
  for (let i = 0; i < 3; i++) {
    const page = await env.ctx.newPage();
    await page.addInitScript(() => {
      requestAnimationFrame(() => {
        window.__first = { sheets: document.adoptedStyleSheets.length, scheme: getComputedStyle(document.documentElement).colorScheme };
      });
    });
    await page.goto(url);
    await page.waitForFunction(() => window.__first !== undefined);
    const first = await page.evaluate(() => window.__first);
    assert.ok(first.sheets >= 1, "sheets " + first.sheets);
    assert.equal(first.scheme, "dark");
    await page.close();
  }
  // The dashboard on the same site still starts light.
  const dash = await env.ctx.newPage();
  await dash.addInitScript(() => {
    requestAnimationFrame(() => { window.__first = getComputedStyle(document.documentElement).colorScheme; });
  });
  await dash.goto("http://127.0.0.1:" + slow.httpPort + "/");
  await dash.waitForFunction(() => window.__first !== undefined);
  assert.notEqual(await dash.evaluate(() => window.__first), "dark");
  await dash.close();
});

test("the Per course section saves a course link and Use main look removes it", async () => {
  await setSettings(env.sw, {});
  await setLocal(env.sw, { profiles: NIGHT });
  const options = await env.ctx.newPage();
  await options.goto("chrome-extension://" + env.extId + "/options/options.html");
  await options.locator("#courseMapId").fill("42");
  await options.locator("#courseMapProfile").selectOption("darkone1");
  await options.locator("#addCourseMap").click();
  const { getLocal } = require("../helpers/harness.js");
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).profile.courseMap["42"], "darkone1", 3000), "darkone1");
  await options.locator('#courseMapRows select[data-course="42"]').selectOption("");
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).profile.courseMap["42"] === undefined, true, 3000), true);
  await options.close();
});

// Review part 3 I4: a course look saved with focus mode on and privacy off.
test("on a mapped course privacy follows the popup and focus mode can always be left", async () => {
  const snap = { appearance: { mode: "on" }, privacy: { enabled: false }, layout: { focusMode: true } };
  await setSettings(env.sw, { privacy: { enabled: true }, profile: { activeId: null, courseMap: { 5: "bio00001" } } });
  await setLocal(env.sw, { profiles: { bio00001: { name: "Bio", settings: snap } } });
  const { page, errors } = await openPage(env, base + "/courses/5/");
  assert.equal(await waitFor(() => dark(page), "1", 3000), "1");
  const root = (name) => page.evaluate((n) => document.documentElement.getAttribute(n), name);
  assert.equal(await waitFor(() => root("data-co-privacy"), "1", 3000), "1");
  const layout = await root("data-co-layout");
  assert.ok(!String(layout || "").includes("focusMode"), "focus mode came from the course look: " + layout);
  assert.deepEqual(errors, []);
  await page.close();
});
