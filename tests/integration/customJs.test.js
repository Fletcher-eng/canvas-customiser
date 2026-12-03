"use strict";
// The Custom JavaScript section. The real userScripts API cannot be turned
// on in the test browser, so these check the setup flow, the editor and
// the error list; real script execution is not tested here.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { launch, setSettings, setLocal, getLocal, clearLocal, waitFor } = require("../helpers/harness.js");

let env;

test.before(async () => {
  env = await launch();
});

test.after(async () => {
  await env.close();
});

test.beforeEach(async () => {
  await clearLocal(env.sw);
  await setSettings(env.sw, {});
});

async function openOptions({ dialogs = "accept" } = {}) {
  const options = await env.ctx.newPage();
  const seen = [];
  options.on("dialog", (d) => {
    seen.push(d.message());
    if (dialogs === "accept") d.accept();
    else d.dismiss();
  });
  await options.goto("chrome-extension://" + env.extId + "/options/options.html");
  await options.locator("#newJsScript").waitFor();
  return { options, seen };
}

const panelText = (options) => options.locator("#jsSetup").textContent();

test("the status panel shows a state with its next step, never a blank panel", async () => {
  const { options } = await openOptions();
  const text = await waitFor(async () => {
    const t = await panelText(options);
    return /Allow custom scripts|Allow User Scripts|cannot run custom scripts/.test(t) ? "shown" : t;
  }, "shown", 4000);
  assert.equal(text, "shown");
  await options.close();
});

test("each of the four states shows the right words", async () => {
  const { options } = await openOptions();
  const show = (state) => options.evaluate((s) => {
    const real = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = (m) => (m && m.type === "userScripts:status"
      ? Promise.resolve({ ok: true, availability: { state: s, chromeMajor: 140 }, counts: { scripts: 2, enabled: 1, registered: 1 } })
      : real(m));
    return CO.jsPanel.refresh();
  }, state);
  await show("unsupported");
  assert.match(await panelText(options), /This browser cannot run custom scripts\./);
  await show("noPermission");
  assert.equal(await options.getByRole("button", { name: "Allow custom scripts" }).count(), 1);
  await show("switchOff");
  const t = await panelText(options);
  assert.match(t, /Allow User Scripts/);
  assert.match(t, /Check again/);
  assert.match(t, /Developer mode/);
  assert.equal(await options.locator("#jsExtensionsAddress").inputValue(), "chrome://extensions/?id=" + env.extId);
  await show("ready");
  assert.match(await panelText(options), /ready/i);
  assert.match(await panelText(options), /1 of 2 scripts? (is|are) on/);
  await options.close();
});

test("the master switch asks first and stays off when the question is dismissed", async () => {
  const no = await openOptions({ dialogs: "dismiss" });
  // click, not check: the box is meant to spring back when dismissed.
  await no.options.locator("#customJsEnabled").click();
  await no.options.waitForTimeout(400);
  assert.equal(await no.options.locator("#customJsEnabled").isChecked(), false);
  assert.equal((await getLocal(env.sw, "settings")).custom.jsEnabled, false);
  assert.match(no.seen.join("\n"), /read everything on the page/);
  await no.options.close();
  const yes = await openOptions();
  await yes.options.locator("#customJsEnabled").check();
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).custom.jsEnabled, true, 3000), true);
  await yes.options.close();
});

test("a saved script lives in userScriptsData only, and never in a settings export", async () => {
  const { options } = await openOptions();
  await options.locator("#newJsScript").click();
  const box = options.locator("#jsList textarea");
  await box.waitFor();
  await box.fill("document.title = 'SECRETSCRIPT';");
  await options.getByRole("button", { name: "Save New script" }).click();
  assert.equal(await waitFor(async () => {
    const list = await getLocal(env.sw, "userScriptsData");
    return Boolean(list && list[0] && list[0].code.includes("SECRETSCRIPT"));
  }, true, 3000), true);
  assert.equal((await getLocal(env.sw, "userScriptsData"))[0].enabled, false, "a new script starts switched off");
  assert.ok(!JSON.stringify(await getLocal(env.sw, "settings")).includes("SECRETSCRIPT"));
  const exported = await options.evaluate(() => CO.getStore().exportJson());
  assert.ok(!exported.includes("SECRETSCRIPT") && !exported.includes("userScriptsData"));
  await options.close();
});

test("stored errors show as plain text and can be cleared", async () => {
  await setLocal(env.sw, {
    userScriptsData: [{ id: "abcd1234", name: "Helper", enabled: false, pages: ["*"], code: "x()" }],
    userScriptErrors: [{ id: "abcd1234", t: Date.now(), message: '<img src=x onerror="window.__pwned=1">' }],
  });
  const { options } = await openOptions();
  const row = options.locator("#jsErrors li").first();
  await row.waitFor();
  assert.match(await row.textContent(), /Helper/);
  assert.match(await row.textContent(), /<img src=x onerror/);
  assert.equal(await options.locator("#jsErrors img").count(), 0);
  assert.equal(await options.evaluate(() => window.__pwned), undefined);
  await options.getByRole("button", { name: "Clear errors" }).click();
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "userScriptErrors") || []).length, 0, 3000), 0);
  await options.close();
});

test("an exported code file with scripts imports switched off", async () => {
  await setLocal(env.sw, {
    userScriptsData: [{ id: "abcd1234", name: "Helper", enabled: true, pages: ["grades"], code: "console.log(1)" }],
    customCss: [{ id: "cssa1234", name: "Look", enabled: true, pages: ["*"], css: "a{color:red}" }],
  });
  const { options } = await openOptions();
  const [dl] = await Promise.all([options.waitForEvent("download"), options.locator("#exportCustomCode").click()]);
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "easelJs")), "code.json");
  await dl.saveAs(file);
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(data.userScripts[0].code, "console.log(1)");
  await setLocal(env.sw, { userScriptsData: [], customCss: [] });
  await options.locator("#customImportFile").setInputFiles(file);
  assert.equal(await waitFor(async () => /2 items were imported/.test(await options.locator("#customStatus").textContent()), true, 3000), true);
  const scripts = await getLocal(env.sw, "userScriptsData");
  assert.equal(scripts.length, 1);
  assert.equal(scripts[0].enabled, false);
  assert.equal((await getLocal(env.sw, "customCss"))[0].enabled, false);
  await options.close();
});
