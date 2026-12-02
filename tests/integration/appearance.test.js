"use strict";
// Live dark state: the open tab follows settings, the schedule, the popup
// and the options page without a reload.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, getLocal, clearLocal, getBg, waitFor } = require("../helpers/harness.js");
const { loadCO } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/colour.js", "core/tokens.js", "core/darkPresets.js"]);
const toRgb = (hex) => {
  const c = CO.colour.parseToRgba(hex);
  return "rgb(" + c.r + ", " + c.g + ", " + c.b + ")";
};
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

function darkAttr(page) {
  return page.evaluate(() => document.documentElement.getAttribute("data-co-dark"));
}

function rootVar(page, name) {
  return page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);
}

function hhmm(date) {
  return String(date.getHours()).padStart(2, "0") + ":" + String(date.getMinutes()).padStart(2, "0");
}

const LIGHT = { theme: { colours: { bg: "#112233" } } };

test("always dark repaints an open tab, and off brings the light theme back", async () => {
  await setSettings(env.sw, LIGHT);
  const page = await env.ctx.newPage();
  await page.goto(base + "/");
  assert.equal(await waitFor(() => getBg(page), "rgb(17, 34, 51)"), "rgb(17, 34, 51)");
  await setSettings(env.sw, { ...LIGHT, appearance: { mode: "on" } });
  assert.equal(await waitFor(() => getBg(page), toRgb(CO.darkPresets.dark.bg)), toRgb(CO.darkPresets.dark.bg));
  assert.equal(await darkAttr(page), "1");
  await setSettings(env.sw, { ...LIGHT, appearance: { mode: "off" } });
  assert.equal(await waitFor(() => getBg(page), "rgb(17, 34, 51)"), "rgb(17, 34, 51)");
  assert.equal(await darkAttr(page), null);
  await page.close();
});

test("a schedule of hours follows the clock", async () => {
  const now = new Date();
  const cover = { mode: "schedule", schedule: { kind: "hours", from: hhmm(new Date(now - 3600000)), to: hhmm(new Date(now.getTime() + 3600000)) } };
  await setSettings(env.sw, { appearance: cover });
  const page = await env.ctx.newPage();
  await page.goto(base + "/");
  assert.equal(await waitFor(() => darkAttr(page), "1"), "1");
  const away = { mode: "schedule", schedule: { kind: "hours", from: hhmm(new Date(now.getTime() + 3600000)), to: hhmm(new Date(now.getTime() + 7200000)) } };
  await setSettings(env.sw, { appearance: away });
  assert.equal(await waitFor(() => darkAttr(page), null), null);
  await page.close();
});

test("a schedule that starts in a moment turns dark by itself", async () => {
  // Starts at the next whole minute, so the timer, not a settings change, flips it.
  const now = new Date();
  let start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes() + 1);
  // Too close to the boundary and the page could load already dark.
  if (start - now < 5000) start = new Date(start.getTime() + 60000);
  const end = new Date(start.getTime() + 3600000);
  await setSettings(env.sw, { appearance: { mode: "schedule", schedule: { kind: "hours", from: hhmm(start), to: hhmm(end) } } });
  const page = await env.ctx.newPage();
  await page.goto(base + "/");
  await page.waitForFunction(() => document.documentElement.dataset.coState === "on");
  assert.equal(await darkAttr(page), null);
  const wait = start.getTime() - Date.now() + 3000;
  assert.equal(await waitFor(() => darkAttr(page), "1", wait), "1");
  await page.close();
});

test("the device preference is followed live", async () => {
  await setSettings(env.sw, { appearance: { mode: "schedule", schedule: { kind: "device" } } });
  const page = await env.ctx.newPage();
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto(base + "/");
  await page.waitForFunction(() => document.documentElement.dataset.coState === "on");
  assert.equal(await darkAttr(page), null);
  await page.emulateMedia({ colorScheme: "dark" });
  assert.equal(await waitFor(() => darkAttr(page), "1"), "1");
  await page.emulateMedia({ colorScheme: "light" });
  assert.equal(await waitFor(() => darkAttr(page), null), null);
  await page.close();
});

test("changing the preset repaints live, and a dark accent overrides only accent", async () => {
  await setSettings(env.sw, { appearance: { mode: "on", preset: "dark" } });
  const page = await env.ctx.newPage();
  await page.goto(base + "/");
  assert.equal(await waitFor(() => getBg(page), toRgb(CO.darkPresets.dark.bg)), toRgb(CO.darkPresets.dark.bg));
  await setSettings(env.sw, { appearance: { mode: "on", preset: "dim" } });
  assert.equal(await waitFor(() => getBg(page), toRgb(CO.darkPresets.dim.bg)), toRgb(CO.darkPresets.dim.bg));
  await setSettings(env.sw, { appearance: { mode: "on", preset: "dim" }, theme: { darkColours: { accent: "#ff0000" } } });
  assert.equal(await waitFor(() => rootVar(page, "--co-accent"), "#ff0000"), "#ff0000");
  assert.equal(await rootVar(page, "--co-bg"), CO.darkPresets.dim.bg);
  assert.equal(await rootVar(page, "--co-link"), CO.darkPresets.dim.link);
  await page.close();
});

test("the popup dark mode control sets the mode", async () => {
  await setSettings(env.sw, {});
  const popup = await env.ctx.newPage();
  await popup.goto("chrome-extension://" + env.extId + "/popup/popup.html");
  await popup.getByRole("radio", { name: "On", exact: true }).check();
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).appearance.mode, "on"), "on");
  await popup.getByRole("radio", { name: "Schedule" }).check();
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).appearance.mode, "schedule"), "schedule");
  await popup.getByRole("radio", { name: "Off" }).check();
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).appearance.mode, "off"), "off");
  await popup.close();
});

test("the options page sets appearance and reports contrast", async () => {
  await setSettings(env.sw, {});
  const options = await env.ctx.newPage();
  await options.goto("chrome-extension://" + env.extId + "/options/options.html");
  const report = options.locator("#contrastReport");
  assert.match(await waitFor(() => report.textContent(), "x", 500), /All dark colours are easy to read/);
  assert.match(await report.textContent(), /All light colours are easy to read/);

  await options.locator("#appearanceMode").selectOption("on");
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).appearance.mode, "on"), "on");
  await options.locator("#appearancePreset").selectOption("amoled");
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).appearance.preset, "amoled"), "amoled");
  assert.equal(await options.locator("#presetSwatch span").count() >= 4, true);

  await options.getByRole("radio", { name: "Dark colours" }).check();
  await options.locator("#hex_link").fill("#222222");
  await options.locator("#hex_link").dispatchEvent("change");
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).theme.darkColours.link, "#222222"), "#222222");
  assert.equal((await getLocal(env.sw, "settings")).theme.colours.link, null, "light colours untouched");
  const text = await waitFor(async () => /Links on Content background is [0-9.]+ to 1, needs 4\.5/.test(await report.textContent()), true);
  assert.equal(text, true, await report.textContent());

  await options.locator("#scheduleKind").selectOption("sunset");
  await options.locator("#scheduleLat").fill("40.7");
  await options.locator("#scheduleLat").dispatchEvent("change");
  await options.locator("#scheduleLon").fill("-74");
  await options.locator("#scheduleLon").dispatchEvent("change");
  await options.getByRole("switch", { name: "Darken hard coded areas" }).uncheck();
  const saved = await waitFor(async () => {
    const s = (await getLocal(env.sw, "settings")).appearance;
    return s.schedule.kind === "sunset" && s.schedule.lat === 40.7 && s.schedule.lon === -74 && s.remap === false;
  }, true);
  assert.equal(saved, true);
  await options.close();
});

test("a page that was dark when closed is dark at the first frame", async () => {
  await setSettings(env.sw, { appearance: { mode: "on" } });
  const url = "http://127.0.0.1:" + slow.httpPort + "/";
  const warm = await env.ctx.newPage();
  await warm.goto(url);
  await waitFor(() => darkAttr(warm), "1");
  await waitFor(() => warm.evaluate(() => (localStorage.getItem("easelBoot") || "").includes("color-scheme:dark")), true);
  await warm.close();
  for (let i = 0; i < 5; i++) {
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
});
