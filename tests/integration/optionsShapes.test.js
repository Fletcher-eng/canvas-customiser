"use strict";
// Stage 9C: the Widget shapes and Right rail controls on the options page.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, getLocal, clearLocal } = require("../helpers/harness.js");
const { until } = require("../helpers/widgets.js");

let env;
let servers;

test.before(async () => {
  servers = await startServers();
  env = await launch();
});

test.after(async () => {
  await env.close();
  servers.close();
});

test("shape and rail controls save, show a live preview and are labelled", async () => {
  await clearLocal(env.sw);
  await setSettings(env.sw, {});
  const page = await env.ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e));
  await page.goto("chrome-extension://" + env.extId + "/options/options.html");
  const radius = page.getByLabel("Corners", { exact: true });
  const style = page.getByLabel("Style", { exact: true });
  assert.equal(await radius.inputValue(), "round");
  assert.equal(await style.inputValue(), "raised");
  await radius.selectOption("pill");
  await style.selectOption("gradient");
  const preview = page.locator("#shapePreview");
  assert.equal(await preview.getAttribute("data-radius"), "pill");
  assert.equal(await preview.getAttribute("data-style"), "gradient");
  assert.equal(await preview.locator(".sampleBox").evaluate((b) => getComputedStyle(b).borderTopLeftRadius), "28px");
  const width = page.getByLabel("Rail width");
  await width.fill("400");
  assert.equal(await page.locator("#widgetsRailWidthValue").textContent(), "400 px");
  await page.getByLabel("Rail follows the page as you scroll").uncheck();
  const w = await until(async () => {
    const s = (await getLocal(env.sw, "settings")).widgets;
    return s.radius === "pill" && s.style === "gradient" && s.railWidth === 400 && s.railSticky === false ? s : null;
  });
  assert.ok(w, "all four saved");
  // Keyboard: the controls are in the tab order in reading order.
  await radius.focus();
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.id), "widgetsStyle");
  assert.deepEqual(errors, []);
  await page.close();
});
