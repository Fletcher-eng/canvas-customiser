"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, setLocal, clearLocal, waitFor } = require("../helpers/harness.js");
const { openPage, sleep, until } = require("../helpers/widgets.js");

let env;
let servers;
let base;

test.before(async () => {
  servers = await startServers();
  env = await launch();
  base = "http://127.0.0.1:" + servers.httpPort;
});

test.after(async () => {
  await env.close();
  servers.close();
});

test.beforeEach(async () => {
  await clearLocal(env.sw);
});

const petCount = (page) => page.locator("[data-co=pet]").count();

test("the pet shows on every page by default, and only the dashboard when asked", async () => {
  await setSettings(env.sw, { pet: { enabled: true } });
  const { page, errors } = await openPage(env, base + "/");
  assert.equal(await until(() => petCount(page)), 1);
  assert.equal(await page.locator("[data-co=pet]").getAttribute("aria-label"), "Pip");
  await page.goto(base + "/courses/1/grades");
  assert.equal(await until(() => petCount(page)), 1);
  await setSettings(env.sw, { pet: { enabled: true, showOn: "dashboard" } });
  await page.reload();
  await sleep(1500);
  assert.equal(await petCount(page), 0);
  await page.goto(base + "/");
  assert.equal(await until(() => petCount(page)), 1);
  await setSettings(env.sw, { pet: { enabled: false } });
  assert.equal(await waitFor(() => petCount(page), 0), 0);
  assert.deepEqual(errors, []);
  await page.close();
});

test("the pet moves or changes what it is doing", async () => {
  await setSettings(env.sw, { pet: { enabled: true, speed: 2 } });
  const { page } = await openPage(env, base + "/");
  await until(() => petCount(page));
  const pet = page.locator("[data-co=pet]");
  const read = () => pet.evaluate((el) => el.dataset.state + "|" + el.style.transform);
  const first = await read();
  // A random sleep can last 15 seconds, so 10 seconds sometimes saw no change.
  const changed = await until(async () => (await read()) !== first, 20000);
  assert.ok(changed, "pet changed from " + first);
  await page.close();
});

test("reduced motion keeps the pet still, and a click makes it happy", async () => {
  await setSettings(env.sw, { pet: { enabled: true } });
  const { page } = await openPage(env, base + "/", { reducedMotion: "reduce" });
  await until(() => petCount(page));
  const pet = page.locator("[data-co=pet]");
  assert.equal(await pet.getAttribute("data-state"), "still");
  await sleep(2000);
  assert.equal(await pet.getAttribute("data-state"), "still");
  await pet.click();
  assert.equal(await pet.getAttribute("data-state"), "happy");
  assert.equal(await waitFor(() => pet.getAttribute("data-state"), "still"), "still");
  await page.close();
});

test("the pet never appears on a quiz page or in safe mode", async () => {
  await setSettings(env.sw, { pet: { enabled: true } });
  const { page } = await openPage(env, base + "/courses/1/quizzes/2/take");
  await sleep(1500);
  assert.equal(await petCount(page), 0);
  await page.goto(base + "/");
  assert.equal(await until(() => petCount(page)), 1);
  await setLocal(env.sw, { safeMode: true });
  assert.equal(await waitFor(() => petCount(page), 0), 0);
  await page.reload();
  await sleep(1500);
  assert.equal(await petCount(page), 0);
  await page.close();
});
