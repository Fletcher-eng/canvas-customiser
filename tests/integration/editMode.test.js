"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, setLocal, getLocal, clearLocal, waitFor } = require("../helpers/harness.js");
const { item, openPage, boxRect, sleep, until } = require("../helpers/widgets.js");

let env;
let servers;
let base;

test.before(async () => {
  servers = await startServers();
  env = await launch();
  base = "http://127.0.0.1:" + servers.httpPort;
  await env.sw.evaluate(() => {
    self.__settingsWrites = 0;
    chrome.storage.onChanged.addListener((changes) => { if (changes.settings) self.__settingsWrites++; });
  });
});

test.after(async () => {
  await env.close();
  servers.close();
});

test.beforeEach(async () => {
  await clearLocal(env.sw);
});

const writes = () => env.sw.evaluate(() => self.__settingsWrites);
const stored = async (id) => ((await getLocal(env.sw, "settings")).widgets.items.find((i) => i.id === id)) || null;

async function dashboard(items) {
  await setSettings(env.sw, { widgets: { items } });
  const opened = await openPage(env, base + "/");
  await until(() => opened.page.locator("[data-co=dock]").isVisible());
  return opened;
}

async function center(locator) {
  const b = await locator.boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

test("edit mode shows the grid and handles, and Escape leaves it", async () => {
  const clock = item({ x: 0.1, y: 0.1 });
  const { page, errors } = await dashboard([clock]);
  const handle = page.locator('[data-id="' + clock.id + '"] [data-co=handle]');
  assert.equal(await handle.isVisible(), false);
  await page.locator("[data-co=edit]").click();
  assert.equal(await page.locator("[data-co=edit]").getAttribute("aria-pressed"), "true");
  assert.equal(await handle.isVisible(), true);
  assert.equal(await page.locator('[data-id="' + clock.id + '"] [data-co=resize]').isVisible(), true);
  assert.equal(await page.locator(".grid").isVisible(), true);
  await page.keyboard.press("Escape");
  assert.equal(await waitFor(() => handle.isVisible(), false), false);
  assert.equal(await page.locator(".grid").isVisible(), false);
  assert.deepEqual(errors, []);
  await page.close();
});

test("dragging the handle moves the widget with one settings write", async () => {
  const clock = item({ x: 0.1, y: 0.1 });
  const { page, errors } = await dashboard([clock]);
  await page.locator("[data-co=edit]").click();
  const handle = page.locator('[data-id="' + clock.id + '"] [data-co=handle]');
  const before = await boxRect(page, clock.id);
  const start = await center(handle);
  await sleep(400);
  const w0 = await writes();
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(start.x + 13 * i, start.y + 7 * i);
  await page.mouse.up();
  await sleep(1000);
  assert.equal((await writes()) - w0, 1);
  const s = await stored(clock.id);
  const wantX = (before.left + 104) / 1280;
  const wantY = (before.top + 56) / 800;
  assert.ok(Math.abs(s.x - wantX) <= 8 / 1280 + 1e-9, s.x + " vs " + wantX);
  assert.ok(Math.abs(s.y - wantY) <= 8 / 800 + 1e-9, s.y + " vs " + wantY);
  const after = await boxRect(page, clock.id);
  assert.ok(Math.abs(after.left - (before.left + 104)) <= 8);
  assert.deepEqual(errors, []);
  await page.close();
});

test("arrow keys move and shift arrows resize by one grid step", async () => {
  const clock = item({ x: 0.25, y: 0.25, w: 200, h: 96 });
  const { page } = await dashboard([clock]);
  await page.locator("[data-co=edit]").click();
  const handle = page.locator('[data-id="' + clock.id + '"] [data-co=handle]');
  const before = await boxRect(page, clock.id);
  await handle.focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowDown");
  const moved = await boxRect(page, clock.id);
  assert.equal(moved.left - before.left, 8);
  assert.equal(moved.top - before.top, 8);
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("Shift+ArrowDown");
  const grown = await boxRect(page, clock.id);
  assert.equal(grown.width - moved.width, 8);
  assert.equal(grown.height - moved.height, 8);
  assert.equal(await page.evaluate(() => document.getElementById("coWidgetsHost").shadowRoot.activeElement.dataset.co), "handle");
  await sleep(700);
  const s = await stored(clock.id);
  assert.equal(s.w, 208);
  assert.equal(s.h, 104);
  await page.close();
});

test("the palette adds a notes widget", async () => {
  const { page, errors } = await dashboard([item()]);
  await page.locator("[data-co=edit]").click();
  await page.locator("[data-co=add]").click();
  assert.equal(await page.locator("[data-co=palette]").isVisible(), true);
  await page.locator("[data-co=palette] button", { hasText: "Notes" }).click();
  assert.ok(await until(() => page.locator('[data-co=widget][data-type="notes"]').count()));
  const items = await until(async () => {
    const list = (await getLocal(env.sw, "settings")).widgets.items;
    return list.some((i) => i.type === "notes") ? list : null;
  });
  assert.ok(items, "a notes item was stored");
  assert.deepEqual(errors, []);
  await page.close();
});

test("the gear form switches the clock to 24 hour time live", async () => {
  const clock = item({ config: { hour12: true, seconds: false, date: false } });
  const { page } = await dashboard([clock]);
  await page.locator("[data-co=edit]").click();
  await page.locator('[data-id="' + clock.id + '"] [data-co=gear]').click();
  await page.getByLabel("12 hour clock").uncheck();
  const s = await until(async () => {
    const it = await stored(clock.id);
    return it && it.config.hour12 === false ? it : null;
  });
  assert.ok(s, "stored hour12 false");
  const text = await page.locator('[data-id="' + clock.id + '"] .clockTime').textContent();
  assert.ok(!/AM|PM|am|pm/.test(text), text);
  await page.close();
});

test("delete removes the widget and its data", async () => {
  const note = item({ type: "notes" });
  await setLocal(env.sw, { widgetData: { [note.id]: { text: "hello" } } });
  const { page } = await dashboard([note]);
  page.on("dialog", (d) => d.accept());
  await page.locator("[data-co=edit]").click();
  await page.locator('[data-id="' + note.id + '"] [data-co=delete]').click();
  assert.equal(await waitFor(() => page.locator('[data-id="' + note.id + '"]').count(), 0), 0);
  assert.equal(await waitFor(async () => (await stored(note.id)) === null, true), true);
  assert.equal(await waitFor(async () => Boolean((await getLocal(env.sw, "widgetData"))[note.id]), false), false);
  await page.close();
});

test("the starter set adds four widgets on an empty dashboard", async () => {
  const { page } = await dashboard([]);
  await page.locator("[data-co=starter]").click();
  assert.equal(await waitFor(() => page.locator("[data-co=widget]").count(), 4), 4);
  assert.equal(await page.locator("[data-co=starter]").isVisible(), false);
  await page.close();
});

test("the popup Edit widgets button toggles edit mode", async () => {
  const { page } = await dashboard([item()]);
  const popup = await env.ctx.newPage();
  await popup.goto("chrome-extension://" + env.extId + "/popup/popup.html");
  // A real popup has no tab of its own, so the Canvas tab is the active one.
  // Bringing it to the front gives the popup page the same view.
  await page.bringToFront();
  await popup.getByRole("button", { name: "Edit widgets" }).click();
  assert.equal(await waitFor(() => page.locator("[data-co=edit]").getAttribute("aria-pressed"), "true"), "true");
  await popup.close();
  await page.close();
});

// Accessibility finding 12: the keys that move and resize a widget are said.
test("the Move tool says which keys move and resize the widget", async () => {
  const clock = item();
  await setSettings(env.sw, { widgets: { items: [clock] } });
  const { page } = await openPage(env, base + "/");
  await until(() => page.locator("[data-co=dock]").isVisible());
  await page.locator("[data-co=edit]").click();
  const handle = page.locator('[data-id="' + clock.id + '"] [data-co=handle]');
  assert.equal(await handle.getAttribute("aria-keyshortcuts"), "ArrowUp ArrowDown ArrowLeft ArrowRight Shift+ArrowUp Shift+ArrowDown Shift+ArrowLeft Shift+ArrowRight");
  assert.match(await handle.getAttribute("title"), /Arrow keys move it, Shift and arrow keys change its size/);
  assert.equal(await handle.getAttribute("aria-label"), "Move Clock");
  await page.close();
});
