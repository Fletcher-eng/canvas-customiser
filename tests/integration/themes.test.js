"use strict";
// The Themes section: stock themes, the library, theme files and pasted colours.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, getLocal, clearLocal, getBg, waitFor } = require("../helpers/harness.js");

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

async function openOptions() {
  const options = await env.ctx.newPage();
  await options.goto("chrome-extension://" + env.extId + "/options/options.html");
  await options.locator("#stockThemes li").first().waitFor();
  return options;
}

async function openCanvas() {
  const page = await env.ctx.newPage();
  await page.goto(base + "/");
  await page.waitForFunction(() => document.documentElement.dataset.coState === "on");
  return page;
}

async function library() {
  return (await getLocal(env.sw, "themeLibrary")) || {};
}

test("using the stock Midnight theme repaints an open tab and records it", async () => {
  await setSettings(env.sw, {});
  const canvas = await openCanvas();
  const options = await openOptions();
  // The gallery opens on its first three rows of 30 themes.
  assert.equal(await options.locator("#stockThemes li").count(), 9);
  await options.getByRole("button", { name: "Use Midnight" }).click();
  assert.equal(await waitFor(() => getBg(canvas), "rgb(13, 27, 42)"), "rgb(13, 27, 42)");
  const s = await getLocal(env.sw, "settings");
  assert.equal(s.activeThemeId, "stockMidnight");
  assert.equal(s.appearance.preset, "dark");
  await options.close();
  await canvas.close();
});

test("save, duplicate, rename and delete a theme", async () => {
  await setSettings(env.sw, { theme: { colours: { bg: "#123456" } } });
  const options = await openOptions();
  await options.locator("#themeName").fill("Mine");
  await options.getByRole("button", { name: "Save current look as a theme" }).click();
  assert.equal(await waitFor(async () => Object.keys(await library()).length, 1), 1);
  const [id] = Object.keys(await library());
  assert.equal((await library())[id].colours.bg, "#123456");

  await options.getByRole("button", { name: "Duplicate Mine" }).click();
  assert.equal(await waitFor(async () => Object.keys(await library()).length, 2), 2);
  const names = () => library().then((l) => Object.values(l).map((t) => t.name).sort().join("|"));
  assert.equal(await names(), "Mine|Mine copy");

  options.once("dialog", (d) => d.accept("Renamed"));
  await options.getByRole("button", { name: "Rename Mine copy" }).click();
  assert.equal(await waitFor(names, "Mine|Renamed"), "Mine|Renamed");

  options.once("dialog", (d) => d.accept());
  await options.getByRole("button", { name: "Delete Renamed" }).click();
  assert.equal(await waitFor(names, "Mine"), "Mine");
  assert.equal(await options.locator("#savedThemes li").count(), 1);
  await options.close();
});

test("an exported theme imports into a cleared profile", async () => {
  await setSettings(env.sw, { theme: { colours: { accent: "#aa3300" } } });
  const options = await openOptions();
  await options.locator("#themeName").fill("Trip/ple: name");
  await options.getByRole("button", { name: "Save current look as a theme" }).click();
  await options.getByRole("button", { name: "Export Trip/ple: name" }).waitFor();
  const [download] = await Promise.all([
    options.waitForEvent("download"),
    options.getByRole("button", { name: "Export Trip/ple: name" }).click(),
  ]);
  assert.match(download.suggestedFilename(), /^[A-Za-z0-9_]+\.easelTheme\.json$/);
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "easelTheme")), download.suggestedFilename());
  await download.saveAs(file);

  await clearLocal(env.sw);
  await options.reload();
  await options.locator("#stockThemes li").first().waitFor();
  assert.equal(await options.locator("#savedThemes li.themeCard").count(), 0);
  await options.locator("#themeFile").setInputFiles(file);
  assert.equal(await waitFor(async () => Object.keys(await library()).length, 1), 1);
  const t = Object.values(await library())[0];
  assert.equal(t.name, "Trip/ple: name");
  assert.equal(t.colours.accent, "#aa3300");
  assert.match(await options.locator("#themeStatus").textContent(), /Imported/);
  await options.close();
});

test("a hostile theme file shows an error and changes nothing", async () => {
  const before = await setSettings(env.sw, { theme: { colours: { bg: "#112233" } } });
  const canvas = await openCanvas();
  const options = await openOptions();
  const hostile = JSON.stringify({ app: "easel", kind: "theme", version: 1, name: "Bad", colours: { bg: "red;}body{display:none" } });
  await options.locator("#themeFile").setInputFiles({ name: "bad.easelTheme.json", mimeType: "application/json", buffer: Buffer.from(hostile) });
  const msg = await waitFor(async () => /not accepted/.test(await options.locator("#themeStatus").textContent()), true);
  assert.equal(msg, true);
  assert.match(await options.locator("#themeStatus").textContent(), /colours\.bg/);
  assert.equal(await getLocal(env.sw, "themeLibrary"), undefined);
  assert.deepEqual((await getLocal(env.sw, "settings")).theme, before.theme);
  assert.equal(await getBg(canvas), "rgb(17, 34, 51)");
  assert.equal(await canvas.evaluate(() => getComputedStyle(document.body).display), "block");
  await options.close();
  await canvas.close();
});

test("pasted colours preview, pass the check and repaint the tab", async () => {
  await setSettings(env.sw, {});
  const canvas = await openCanvas();
  const options = await openOptions();
  await options.locator("#paletteText").fill("#102a43 #243b53 #f0f4f8 #ffb703");
  await options.getByRole("button", { name: "Preview" }).click();
  assert.equal(await options.locator("#paletteSwatches .chip").count(), 4);
  assert.match(await options.locator("#paletteCheck").textContent(), /easy to read/);
  await options.getByRole("button", { name: "Use these colours" }).click();
  assert.equal(await waitFor(() => getBg(canvas), "rgb(240, 244, 248)"), "rgb(240, 244, 248)");
  const s = await getLocal(env.sw, "settings");
  assert.equal(s.theme.colours.bg, "#f0f4f8");
  assert.equal(s.activeThemeId, null);
  await options.close();
  await canvas.close();
});
