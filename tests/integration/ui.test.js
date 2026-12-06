"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, getLocal, clearLocal, getBg, waitFor } = require("../helpers/harness.js");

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

test("the popup switch turns safe mode on", async () => {
  await clearLocal(env.sw);
  const popup = await env.ctx.newPage();
  await popup.goto("chrome-extension://" + env.extId + "/popup/popup.html");
  await popup.getByRole("switch", { name: "Safe mode" }).check();
  assert.equal(await waitFor(() => getLocal(env.sw, "safeMode"), true), true);
  assert.equal(await popup.locator("#health li").first().textContent(), "Nothing checked yet");
  await popup.close();
});

test("the options page repaints an open tab, exports and imports", async () => {
  await clearLocal(env.sw);
  await setSettings(env.sw, {});
  const canvas = await env.ctx.newPage();
  await canvas.goto("http://127.0.0.1:" + servers.httpPort + "/");

  const options = await env.ctx.newPage();
  await options.goto("chrome-extension://" + env.extId + "/options/options.html");
  await options.locator("#pick_bg").fill("#abcdef");
  assert.equal(await waitFor(() => getBg(canvas), "rgb(171, 205, 239)"), "rgb(171, 205, 239)");

  const [download] = await Promise.all([
    options.waitForEvent("download"),
    options.getByRole("button", { name: "Export settings" }).click(),
  ]);
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "easelExport")), "easelSettings.json");
  await download.saveAs(file);
  const exported = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(exported.app, "easel");
  assert.equal(exported.settings.theme.colours.bg, "#abcdef");

  await options.locator("#pick_bg").fill("#000000");
  assert.equal(await waitFor(() => getBg(canvas), "rgb(0, 0, 0)"), "rgb(0, 0, 0)");

  await options.locator("#importFile").setInputFiles(file);
  assert.equal(await waitFor(() => getBg(canvas), "rgb(171, 205, 239)"), "rgb(171, 205, 239)");
  assert.match(await options.locator("#status").textContent(), /Imported/);
  const stored = await getLocal(env.sw, "settings");
  assert.equal(stored.theme.colours.bg, "#abcdef");
  await options.close();
  await canvas.close();
});

test("the options page controls widgets and the pet", async () => {
  await clearLocal(env.sw);
  const note = { id: "note0001", type: "notes", col: 1, row: 1, cols: 2, rows: 2, showOn: "dashboard", opacity: 1, config: {} };
  const odd = { id: "odd00001", type: "mystery", col: 6, row: 1, cols: 2, rows: 2, showOn: "everywhere", opacity: 1, config: {} };
  await setSettings(env.sw, { widgets: { items: [note, odd] } });
  await env.sw.evaluate(() => chrome.storage.local.set({ widgetData: { note0001: { text: "hi" }, odd00001: { a: 1 } } }));
  const options = await env.ctx.newPage();
  options.on("dialog", (d) => d.accept());
  await options.goto("chrome-extension://" + env.extId + "/options/options.html");
  const items = await options.locator("#widgetList li").allTextContents();
  assert.match(items[0], /Notes, dashboard only/);
  assert.match(items[1], /mystery, every Canvas page/);
  await options.getByRole("button", { name: "Remove Notes" }).click();
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).widgets.items.length, 1), 1);
  assert.deepEqual(await waitFor(async () => Object.keys(await getLocal(env.sw, "widgetData")).join(), "odd00001"), "odd00001");

  await options.getByRole("switch", { name: "Show widgets" }).uncheck();
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).widgets.enabled, false), false);
  // Stage 10: these live in collapsed Fine tune sections, and calm is
  // now the default motion, so the change is to off.
  for (const id of ["surface", "motion", "rail"]) await options.locator("#fine_" + id + " summary").click();
  await options.getByLabel("Widget density").selectOption("roomy");
  await options.getByLabel("Widget motion").selectOption("off");
  await options.getByRole("switch", { name: "Push Canvas content below widgets" }).uncheck();
  await options.getByRole("switch", { name: "Show the cat" }).check();
  await options.getByLabel("Name", { exact: true }).fill("Mochi");
  await options.getByRole("switch", { name: "Follow my mouse" }).check();
  const pet = await waitFor(async () => {
    const s = await getLocal(env.sw, "settings");
    return s.pet.name === "Mochi" && s.pet.followCursor && s.widgets.density === "roomy" && s.widgets.motion === "off" && s.widgets.pushPage === false ? "ok" : JSON.stringify(s.pet);
  }, "ok");
  assert.equal(pet, "ok");
  await options.getByRole("button", { name: "Reset pet" }).click();
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).pet.name, "Pip"), "Pip");
  await options.close();
});

test("the popup widgets switch and a failed Edit widgets", async () => {
  await clearLocal(env.sw);
  await setSettings(env.sw, {});
  const popup = await env.ctx.newPage();
  await popup.goto("chrome-extension://" + env.extId + "/popup/popup.html");
  await popup.getByRole("switch", { name: "Show widgets" }).uncheck();
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).widgets.enabled, false), false);
  // The active tab is the popup page itself, which has no widgets.
  await popup.getByRole("button", { name: "Edit widgets" }).click();
  assert.equal(await waitFor(() => popup.locator("#popupStatus").textContent(), "Open your Canvas dashboard first"),
    "Open your Canvas dashboard first");
  await popup.close();
});
