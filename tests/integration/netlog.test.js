"use strict";
// The Network log section on the settings page.
const test = require("node:test");
const assert = require("node:assert/strict");
const { launch, setLocal, getLocal, clearLocal, waitFor } = require("../helpers/harness.js");

let env;

test.before(async () => {
  env = await launch();
});

test.after(async () => {
  await env.close();
});

test("the log starts empty, shows entries and clears", async () => {
  await clearLocal(env.sw);
  const options = await env.ctx.newPage();
  await options.goto("chrome-extension://" + env.extId + "/options/options.html");
  const list = options.locator("#netlogList");
  assert.equal(await waitFor(() => list.textContent(), "Nothing has left your device"), "Nothing has left your device");
  await setLocal(env.sw, { networkLog: [{ t: Date.now(), host: "fonts.gstatic.com", purpose: "font file" }] });
  assert.equal(await waitFor(() => list.locator("li.entry").count(), 1), 1);
  assert.match(await list.textContent(), /fonts\.gstatic\.com, font file/);
  await options.getByRole("button", { name: "Clear log" }).click();
  assert.equal(await waitFor(() => list.textContent(), "Nothing has left your device"), "Nothing has left your device");
  assert.deepEqual(await getLocal(env.sw, "networkLog"), []);
  await options.close();
});
