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
