"use strict";
// Gradient headers and look controls on a live tab.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, getLocal, clearLocal, waitFor } = require("../helpers/harness.js");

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

const GRAD = { enabled: true, target: "nav", angle: 90, speed: 0, stops: [{ colour: "#112233", pos: 0 }, { colour: "#445566", pos: 100 }] };

function navStyle(page, prop) {
  return page.evaluate((p) => getComputedStyle(document.querySelector("#header")).getPropertyValue(p), prop);
}

test("a gradient paints the nav live", async () => {
  await setSettings(env.sw, {});
  const page = await env.ctx.newPage();
  await page.goto(base + "/");
  await page.waitForFunction(() => document.documentElement.dataset.coState === "on");
  assert.equal(await navStyle(page, "background-image"), "none");
  await setSettings(env.sw, { look: { gradient: GRAD } });
  const has = await waitFor(async () => (await navStyle(page, "background-image")).includes("linear-gradient"), true);
  assert.equal(has, true);
  await page.close();
});

test("a moving gradient only animates when motion is allowed", async () => {
  await setSettings(env.sw, { look: { gradient: { ...GRAD, speed: 2 } } });
  const moving = await env.ctx.newPage();
  await moving.emulateMedia({ reducedMotion: "no-preference" });
  await moving.goto(base + "/");
  assert.equal(await waitFor(() => navStyle(moving, "animation-name"), "coGradient"), "coGradient");
  await moving.close();

  const still = await env.ctx.newPage();
  await still.emulateMedia({ reducedMotion: "reduce" });
  await still.goto(base + "/");
  await waitFor(async () => (await navStyle(still, "background-image")).includes("linear-gradient"), true);
  assert.equal(await navStyle(still, "animation-name"), "none");
  await still.close();
});

async function openOptions() {
  const options = await env.ctx.newPage();
  await options.goto("chrome-extension://" + env.extId + "/options/options.html");
  await options.locator("#gradStops li").first().waitFor();
  return options;
}

async function storedGradient() {
  return (await getLocal(env.sw, "settings")).look.gradient;
}

test("the gradient switch repaints the nav live", async () => {
  await setSettings(env.sw, {});
  const page = await env.ctx.newPage();
  await page.goto(base + "/");
  await page.waitForFunction(() => document.documentElement.dataset.coState === "on");
  const options = await openOptions();
  await options.getByRole("switch", { name: "Gradient header" }).check();
  assert.equal(await waitFor(async () => (await navStyle(page, "background-image")).includes("linear-gradient"), true), true);
  assert.match(await options.locator("#gradPreview").evaluate((e) => e.style.backgroundImage), /linear-gradient/);
  await options.close();
  await page.close();
});

test("stops can be added up to five and removed down to one", async () => {
  await setSettings(env.sw, { look: { gradient: { ...GRAD } } });
  const options = await openOptions();
  assert.equal(await options.locator("#gradStops li").count(), 2);
  await options.getByRole("button", { name: "Add stop" }).click();
  assert.equal(await waitFor(async () => (await storedGradient()).stops.length, 3), 3);
  await options.getByRole("button", { name: "Add stop" }).click();
  await options.getByRole("button", { name: "Add stop" }).click();
  assert.equal(await waitFor(async () => (await storedGradient()).stops.length, 5), 5);
  await options.getByRole("button", { name: "Add stop" }).click();
  assert.equal(await options.locator("#gradStops li").count(), 5);
  assert.match(await options.locator("#lookStatus").textContent(), /up to 5/);

  await options.locator("#gradStops li").nth(1).locator("input[type=color]").fill("#ff0000");
  assert.equal(await waitFor(async () => (await storedGradient()).stops.some((s) => s.colour === "#ff0000"), true), true);

  for (let i = 0; i < 4; i++) await options.getByRole("button", { name: "Remove stop 1" }).click();
  assert.equal(await options.locator("#gradStops li").count(), 1);
  assert.match(await options.locator("#lookStatus").textContent(), /at least two/);
  assert.equal(await waitFor(async () => (await storedGradient()).enabled, false), false);
  assert.equal(await options.getByRole("switch", { name: "Gradient header" }).isChecked(), false);
  await options.close();
});

test("a pale gradient under white menu text shows a warning", async () => {
  await setSettings(env.sw, { look: { gradient: { ...GRAD, stops: [{ colour: "#ffffff", pos: 0 }, { colour: "#eeeeee", pos: 100 }] } } });
  const options = await openOptions();
  assert.match(await options.locator("#gradNote").textContent(), /hard to read/);
  await options.close();
  await setSettings(env.sw, { look: { gradient: { ...GRAD } } });
  const ok = await openOptions();
  assert.match(await ok.locator("#gradNote").textContent(), /easy to read/);
  await ok.close();
});
