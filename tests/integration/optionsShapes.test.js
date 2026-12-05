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

// Stage 10 moved these into the Widget look group: the controls sit in
// collapsed Fine tune sections and the preview is a real widget sample
// drawn in its own shadow root with the real widget styles.
async function sampleBox(page) {
  return page.evaluate(() => {
    const root = document.getElementById("lookSample").shadowRoot;
    const frame = root.querySelector(".frame");
    const box = root.querySelector(".box");
    return { radius: box.dataset.radius, style: box.dataset.style, corner: getComputedStyle(box).borderTopLeftRadius, header: frame.dataset.header };
  });
}

test("shape and rail controls save, show a live preview and are labelled", async () => {
  await clearLocal(env.sw);
  await setSettings(env.sw, {});
  const page = await env.ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e));
  await page.goto("chrome-extension://" + env.extId + "/options/options.html");
  // Collapsed by default, so the page stays short.
  assert.equal(await page.locator("#fine_surface").evaluate((d) => d.open), false);
  await page.locator("#fine_surface summary").click();
  const radius = page.getByLabel("Corners", { exact: true });
  const style = page.getByLabel("Style", { exact: true });
  assert.equal(await radius.inputValue(), "round");
  assert.equal(await style.inputValue(), "raised");
  assert.equal((await sampleBox(page)).corner, "12px");
  await radius.selectOption("pill");
  await style.selectOption("gradient");
  const preview = await until(async () => {
    const got = await sampleBox(page);
    return got.radius === "pill" && got.style === "gradient" ? got : null;
  });
  assert.ok(preview, "the sample follows the change");
  assert.equal(preview.corner, "28px");
  await page.locator("#fine_rail summary").click();
  const width = page.getByLabel("Rail width");
  await width.fill("400");
  assert.equal(await page.locator("#widgetsRailWidthValue").textContent(), "400 px");
  await page.getByLabel("Rail follows the page as you scroll").uncheck();
  const w = await until(async () => {
    const s = (await getLocal(env.sw, "settings")).widgets;
    return s.radius === "pill" && s.style === "gradient" && s.railWidth === 400 && s.railSticky === false ? s : null;
  });
  assert.ok(w, "all four saved");
  assert.equal(w.look.name, "custom", "a changed field makes the look Custom");
  // Keyboard: the controls are in the tab order in reading order.
  await radius.focus();
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.id), "widgetsStyle");
  assert.deepEqual(errors, []);
  await page.close();
});

test("the look cards pick a whole look, and an untouched old install gets Calm with no nag", async () => {
  await clearLocal(env.sw);
  await setSettings(env.sw, { widgets: { motion: "full", style: "raised", radius: "round" } });
  const page = await env.ctx.newPage();
  await page.goto("chrome-extension://" + env.extId + "/options/options.html");
  assert.equal(await page.locator("#look_calm").isChecked(), true);
  assert.equal(await page.locator("#tryCalm").isHidden(), true);
  await page.locator(".lookCard:has(#look_vivid)").click();
  const s = await until(async () => {
    const got = (await getLocal(env.sw, "settings")).widgets;
    return got.look && got.look.name === "vivid" ? got : null;
  });
  assert.equal(s.motion, "full");
  assert.equal(s.look.stripe, true);
  assert.equal((await sampleBox(page)).header, "bar");
  assert.match(await page.locator("#lookNow").textContent(), /Vivid/);
  await page.locator("#resetLook").click();
  assert.ok(await until(async () => (await getLocal(env.sw, "settings")).widgets.look.name === "calm"));
  await page.close();
});

test("a student who chose their own style before keeps it and is offered Calm", async () => {
  await clearLocal(env.sw);
  await setSettings(env.sw, { widgets: { motion: "full", style: "outlined", radius: "pill" } });
  const page = await env.ctx.newPage();
  await page.goto("chrome-extension://" + env.extId + "/options/options.html");
  assert.equal(await page.locator("#tryCalm").isVisible(), true);
  assert.equal((await sampleBox(page)).radius, "pill");
  await page.locator("#tryCalmButton").click();
  assert.ok(await until(async () => (await getLocal(env.sw, "settings")).widgets.look.name === "calm"));
  assert.equal(await page.locator("#tryCalm").isHidden(), true);
  await page.close();
});
