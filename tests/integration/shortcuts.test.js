"use strict";
// The one page shortcut listener and the Shortcuts section of the options
// page. The test browser runs on Linux, so Mod is Ctrl here.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, getLocal, clearLocal, waitFor } = require("../helpers/harness.js");
const { openPage, sleep, until } = require("../helpers/widgets.js");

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

const PAGE = "/courses/101?fixture=canvasLayout";
const focusOn = async () => (await getLocal(env.sw, "settings")).layout.focusMode;

async function open(patch = {}) {
  await setSettings(env.sw, { layout: { backToTop: false }, ...patch });
  const opened = await openPage(env, base + PAGE);
  await until(() => opened.page.evaluate(() => document.documentElement.dataset.coState === "on"));
  // The listener is a document_idle script.
  await until(() => opened.page.evaluate(() => document.readyState === "complete"));
  await sleep(300);
  return opened;
}

async function options() {
  const page = await env.ctx.newPage();
  await page.goto("chrome-extension://" + env.extId + "/options/options.html");
  return page;
}

test("the focus combo toggles focus mode, and key repeat does not toggle it again", async () => {
  const { page, errors } = await open();
  await page.keyboard.press("Alt+KeyF");
  assert.equal(await waitFor(focusOn, true), true);
  await page.keyboard.press("Alt+KeyF");
  assert.equal(await waitFor(focusOn, false), false);
  await page.keyboard.down("Alt");
  await page.keyboard.down("KeyF");
  await page.keyboard.down("KeyF");
  await page.keyboard.down("KeyF");
  await page.keyboard.up("KeyF");
  await page.keyboard.up("Alt");
  await sleep(600);
  assert.equal(await focusOn(), true);
  assert.deepEqual(errors, []);
  await page.close();
});

test("the same keys typed in an input, a textarea, a contenteditable box or a frame do nothing", async () => {
  const { page, errors } = await open();
  for (const sel of ["#plainInput", "#plainArea", "#editor"]) {
    await page.locator(sel).focus();
    await page.keyboard.press("Alt+KeyF");
    await page.keyboard.press("Alt+KeyP");
  }
  const frame = page.frameLocator("#innerFrame");
  await frame.locator("#frameInput").focus();
  await page.keyboard.press("Alt+KeyF");
  await sleep(600);
  const s = await getLocal(env.sw, "settings");
  assert.equal(s.layout.focusMode, false);
  assert.equal(s.privacy.enabled, false);
  assert.deepEqual(errors, []);
  await page.close();
});

test("Ctrl+K typed in the page's own text editor does not open search", async () => {
  const { page, errors } = await open();
  await page.locator("#editor").focus();
  await page.keyboard.press("Control+KeyK");
  await sleep(800);
  assert.equal(await page.evaluate(() => Boolean(document.getElementById("coSearchHost"))), false);
  assert.deepEqual(errors, []);
  await page.close();
});

test("the privacy and back to top combos work", async () => {
  const { page, errors } = await open({ shortcuts: { top: "Alt+T" } });
  await page.keyboard.press("Alt+KeyP");
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).privacy.enabled, true), true);
  await page.evaluate(() => window.scrollTo(0, 1500));
  assert.ok((await page.evaluate(() => window.scrollY)) > 1000);
  await page.keyboard.press("Alt+KeyT");
  assert.equal(await waitFor(() => page.evaluate(() => window.scrollY), 0), 0);
  assert.deepEqual(errors, []);
  await page.close();
});

test("a binding changed in options works in an open tab without a reload, and Clear turns it off", async () => {
  const { page, errors } = await open();
  const opts = await options();
  assert.equal(await opts.locator("#shortcut_focus").inputValue(), "Alt+F");
  assert.equal(await opts.locator("#shortcut_search").inputValue(), "Ctrl+K");
  await opts.getByRole("button", { name: "Change Focus mode shortcut" }).click();
  // A bare modifier is ignored while it listens.
  await opts.keyboard.press("Shift");
  await opts.keyboard.press("Alt+Shift+KeyJ");
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).shortcuts.focus, "Alt+Shift+J"), "Alt+Shift+J");
  assert.equal(await opts.locator("#shortcut_focus").inputValue(), "Alt+Shift+J");

  await page.bringToFront();
  await page.keyboard.press("Alt+KeyF");
  await sleep(500);
  assert.equal(await focusOn(), false);
  await page.keyboard.press("Alt+Shift+KeyJ");
  assert.equal(await waitFor(focusOn, true), true);
  await page.keyboard.press("Alt+Shift+KeyJ");
  assert.equal(await waitFor(focusOn, false), false);

  await opts.bringToFront();
  await opts.getByRole("button", { name: "Clear Focus mode shortcut" }).click();
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).shortcuts.focus, ""), "");
  assert.equal(await opts.locator("#shortcut_focus").inputValue(), "");
  await page.bringToFront();
  await page.keyboard.press("Alt+Shift+KeyJ");
  await page.keyboard.press("Alt+KeyF");
  await sleep(600);
  assert.equal(await focusOn(), false);

  await opts.getByRole("button", { name: "Reset shortcuts" }).click();
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).shortcuts.focus, "Alt+F"), "Alt+F");
  await opts.close();
  assert.deepEqual(errors, []);
  await page.close();
});

test("a combo another action already uses is refused, and stored clashes are listed", async () => {
  await setSettings(env.sw, {});
  const opts = await options();
  await opts.getByRole("button", { name: "Change Privacy mode shortcut" }).click();
  await opts.keyboard.press("Alt+KeyF");
  assert.match(await waitFor(() => opts.locator("#shortcutStatus").textContent(), "Alt+F is already used by Focus mode. Nothing was changed."),
    /already used by Focus mode/);
  assert.equal((await getLocal(env.sw, "settings")).shortcuts.privacy, "Alt+P");
  await opts.close();

  await setSettings(env.sw, { shortcuts: { privacy: "Alt+F" } });
  const again = await options();
  assert.match(await waitFor(() => again.locator("#shortcutConflicts").textContent(), "Privacy mode and Focus mode use the same keys, Alt+F. Only Privacy mode will run."),
    /use the same keys/);
  await again.close();
});

test("a key without Ctrl, Alt or an F key is refused while changing", async () => {
  await setSettings(env.sw, {});
  const opts = await options();
  await opts.getByRole("button", { name: "Change Edit widgets shortcut" }).click();
  await opts.keyboard.press("KeyQ");
  assert.match(await waitFor(() => opts.locator("#shortcutStatus").textContent(), "Use Ctrl, Alt or an F key in the shortcut. Nothing was changed."),
    /Nothing was changed/);
  assert.equal((await getLocal(env.sw, "settings")).shortcuts.edit, "Alt+E");
  await opts.close();
});

// Review part 2 W3: browser keys and the safe mode command are refused.
test("a combo the browser or safe mode uses is refused while changing", async () => {
  await setSettings(env.sw, {});
  const opts = await options();
  for (const [keys, reason] of [["Control+KeyC", "That combo belongs to the browser."], ["Alt+Shift+KeyS", "That combo turns safe mode on and off."]]) {
    await opts.getByRole("button", { name: "Change Search shortcut" }).click();
    await opts.keyboard.press(keys);
    const want = reason + " Nothing was changed.";
    assert.equal(await waitFor(() => opts.locator("#shortcutStatus").textContent(), want), want);
  }
  assert.equal((await getLocal(env.sw, "settings")).shortcuts.search, "Mod+K");
  await opts.close();
});

test("no shortcut runs after moving to a quiz in page", async () => {
  const { page, errors } = await open();
  await page.evaluate(() => history.pushState({}, "", "/courses/1/quizzes/2/take"));
  await waitFor(() => page.evaluate(() => document.documentElement.dataset.coState), "neverTouch", 2500);
  await page.keyboard.press("Alt+KeyF");
  await page.keyboard.press("Alt+KeyP");
  await sleep(600);
  const s = await getLocal(env.sw, "settings");
  assert.equal(s.layout.focusMode, false);
  assert.equal(s.privacy.enabled, false);
  assert.deepEqual(errors, []);
  await page.close();
});

// Review Part 2 M3: clicking away from Change stops the recorder, so the
// next key typed in another box is not eaten.
test("the shortcut recorder stops when the Change button loses focus", async () => {
  const opts = await options();
  await opts.getByRole("button", { name: "Change Focus mode shortcut" }).click();
  await opts.locator("#bookmarkTitle").click();
  await opts.keyboard.type("L");
  assert.equal(await opts.locator("#bookmarkTitle").inputValue(), "L");
  assert.equal(await opts.getByRole("button", { name: "Change Focus mode shortcut" }).textContent(), "Change");
  const saved = await getLocal(env.sw, "settings");
  assert.equal(saved ? saved.shortcuts.focus : "Alt+F", "Alt+F", "nothing was saved");
  await opts.close();
});
