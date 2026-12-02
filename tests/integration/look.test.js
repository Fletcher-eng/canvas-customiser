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
