"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, setLocal, getLocal, clearLocal, waitFor } = require("../helpers/harness.js");
const { item, openPage, boxRect, gridRect, sleep, until } = require("../helpers/widgets.js");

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

test("edit mode shows the grid cells and handles, and Escape leaves it", async () => {
  const clock = item({ col: 1, row: 1 });
  const { page, errors } = await dashboard([clock]);
  const handle = page.locator('[data-id="' + clock.id + '"] [data-co=handle]');
  const cells = page.locator(".cell");
  assert.equal(await handle.isVisible(), false);
  assert.equal(await cells.count(), 0);
  await page.locator("[data-co=edit]").click();
  assert.equal(await page.locator("[data-co=edit]").getAttribute("aria-pressed"), "true");
  assert.equal(await handle.isVisible(), true);
  assert.equal(await page.locator('[data-id="' + clock.id + '"] [data-co=resize]').isVisible(), true);
  assert.equal(await cells.first().isVisible(), true);
  // One row more than the widgets use, for the Add widget tile.
  assert.equal(await cells.count(), 12 * 3);
  assert.equal(await page.locator("[data-co=addTile]").isVisible(), true);
  await page.keyboard.press("Escape");
  assert.equal(await waitFor(() => handle.isVisible(), false), false);
  assert.equal(await cells.count(), 0);
  assert.equal(await page.locator("[data-co=addTile]").count(), 0);
  assert.deepEqual(errors, []);
  await page.close();
});

test("dragging the header snaps the widget to a cell with one settings write", async () => {
  const clock = item({ col: 0, row: 0 });
  const { page, errors } = await dashboard([clock]);
  await page.locator("[data-co=edit]").click();
  const bar = page.locator('[data-id="' + clock.id + '"] .bar');
  const g = await gridRect(page);
  const before = await boxRect(page, clock.id);
  const b = await bar.boundingBox();
  const start = { x: b.x + 40, y: b.y + b.height / 2 };
  await sleep(400);
  const w0 = await writes();
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  // Two and a bit columns right: it snaps to the nearest cell, column 3.
  const dx = 2.3 * g.pitchX;
  for (let i = 1; i <= 8; i++) await page.mouse.move(start.x + (dx * i) / 8, start.y + i);
  assert.equal(await page.locator("[data-co=ghost]").isVisible(), true);
  await page.mouse.up();
  await sleep(1000);
  assert.equal((await writes()) - w0, 1);
  const s = await stored(clock.id);
  assert.deepEqual([s.col, s.row, s.cols, s.rows], [2, 0, 3, 2]);
  const after = (await until(async () => {
    const r = await boxRect(page, clock.id);
    return Math.abs(r.left - (before.left + 2 * g.pitchX)) <= 1 ? r : null;
  })) || (await boxRect(page, clock.id));
  assert.ok(Math.abs(after.left - (before.left + 2 * g.pitchX)) <= 1, after.left + " vs " + (before.left + 2 * g.pitchX));
  assert.equal(await page.locator("[data-co=ghost]").count(), 0);
  // A drag that ends where it began writes nothing.
  const w1 = await writes();
  const b2 = await bar.boundingBox();
  await page.mouse.move(b2.x + 40, b2.y + 10);
  await page.mouse.down();
  await page.mouse.move(b2.x + 45, b2.y + 12);
  await page.mouse.up();
  await sleep(700);
  assert.equal(await writes(), w1);
  assert.deepEqual(errors, []);
  await page.close();
});

test("dragging a widget down onto its neighbour moves the neighbour out of the way", async () => {
  const a = item({ col: 0, row: 0, cols: 3, rows: 2 });
  const b = item({ type: "notes", col: 0, row: 2, cols: 3, rows: 2 });
  const { page, errors } = await dashboard([a, b]);
  await page.locator("[data-co=edit]").click();
  const g = await gridRect(page);
  const bar = page.locator('[data-id="' + a.id + '"] .bar');
  const box = await bar.boundingBox();
  await sleep(400);
  await page.mouse.move(box.x + 40, box.y + 10);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(box.x + 40, box.y + 10 + (2.2 * g.pitchY * i) / 8);
  // While the pointer is down the neighbour has already moved up.
  const mid = await until(async () => {
    const r = await boxRect(page, b.id);
    return Math.abs(r.top - g.top) <= 1 ? r : null;
  });
  assert.ok(mid, "the neighbour glides up while dragging");
  await page.mouse.up();
  const sa = await until(async () => {
    const it = await stored(a.id);
    return it && it.row === 2 ? it : null;
  });
  assert.ok(sa, "the dragged widget is saved on row 3");
  assert.equal((await stored(b.id)).row, 0);
  assert.deepEqual(errors, []);
  await page.close();
});

test("Escape during a drag puts the widget back and writes nothing", async () => {
  const clock = item({ col: 0, row: 0 });
  const { page } = await dashboard([clock]);
  await page.locator("[data-co=edit]").click();
  const g = await gridRect(page);
  const bar = page.locator('[data-id="' + clock.id + '"] .bar');
  const box = await bar.boundingBox();
  await sleep(400);
  const w0 = await writes();
  await page.mouse.move(box.x + 40, box.y + 10);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(box.x + 40 + i * g.pitchX, box.y + 10);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await sleep(700);
  assert.equal(await writes(), w0);
  assert.equal((await stored(clock.id)).col, 0);
  // Escape here only ended the drag; Customise mode is still on.
  assert.equal(await page.locator("[data-co=edit]").getAttribute("aria-pressed"), "true");
  await page.close();
});

test("resizing from the corner grip snaps to whole cells", async () => {
  const clock = item({ col: 0, row: 0, cols: 3, rows: 2 });
  const { page } = await dashboard([clock]);
  await page.locator("[data-co=edit]").click();
  const g = await gridRect(page);
  const grip = page.locator('[data-id="' + clock.id + '"] [data-co=resize]');
  const c = await center(grip);
  await sleep(400);
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(c.x + (1.8 * g.pitchX * i) / 8, c.y + (1.1 * g.pitchY * i) / 8);
  assert.match(await page.locator("[data-co=ghost]").textContent(), /^5 by 3$/);
  await page.mouse.up();
  const s = await until(async () => {
    const it = await stored(clock.id);
    return it && it.cols === 5 ? it : null;
  });
  assert.ok(s, "stored 5 columns");
  assert.equal(s.rows, 3);
  const r = (await until(async () => {
    const x = await boxRect(page, clock.id);
    return Math.abs(x.width - (5 * g.pitchX - g.gap)) <= 1 ? x : null;
  })) || (await boxRect(page, clock.id));
  assert.ok(Math.abs(r.width - (5 * g.pitchX - g.gap)) <= 1, "width " + r.width);
  // The clock cannot shrink below its smallest size, 2 by 2. Wait as before
  // the first gesture: the save after a resize redraws the box, and a busy
  // test machine can press the grip while that is still settling.
  await sleep(400);
  const c2 = await center(grip);
  await page.mouse.move(c2.x, c2.y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(c2.x - i * 80, c2.y - i * 60);
  await page.mouse.up();
  const small = await until(async () => {
    const it = await stored(clock.id);
    return it && it.cols === 2 ? it : null;
  });
  assert.ok(small, "stopped at the smallest width, stored " + JSON.stringify(await stored(clock.id)));
  assert.equal(small.rows, 2);
  await page.close();
});

test("arrow keys move and shift arrows resize by one cell", async () => {
  const a = item({ col: 0, row: 0, cols: 3, rows: 2 });
  const b = item({ type: "notes", col: 0, row: 2, cols: 3, rows: 2 });
  const { page } = await dashboard([a, b]);
  await page.locator("[data-co=edit]").click();
  const g = await gridRect(page);
  const handle = page.locator('[data-id="' + a.id + '"] [data-co=handle]');
  const before = await boxRect(page, a.id);
  await handle.focus();
  await page.keyboard.press("ArrowRight");
  // Boxes glide to their new cell, so wait for the move to finish.
  const moved = await until(async () => {
    const r = await boxRect(page, a.id);
    return Math.abs(r.left - before.left - g.pitchX) <= 1 ? r : null;
  });
  assert.ok(moved, "one column right");
  await page.keyboard.press("ArrowLeft");
  // Down passes the neighbour below, which moves up into the space.
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("Shift+ArrowDown");
  const grown = await until(async () => {
    const r = await boxRect(page, a.id);
    return Math.abs(r.width - (4 * g.pitchX - g.gap)) <= 1 && Math.abs(r.height - (3 * g.pitchY - g.gap)) <= 1 ? r : null;
  }) || (await boxRect(page, a.id));
  assert.ok(Math.abs(grown.width - (4 * g.pitchX - g.gap)) <= 1, "width " + grown.width);
  assert.ok(Math.abs(grown.height - (3 * g.pitchY - g.gap)) <= 1, "height " + grown.height);
  assert.equal(await page.evaluate(() => document.getElementById("coWidgetsHost").shadowRoot.activeElement.dataset.co), "handle");
  // The live region is emptied and refilled a moment later, so it is read again.
  assert.ok(await until(async () => /Clock, 4 by 3/.test(await page.locator("[data-co=live]").textContent())), "announced the new size");
  await sleep(700);
  const sa = await stored(a.id);
  const sb = await stored(b.id);
  assert.deepEqual([sa.col, sa.row, sa.cols, sa.rows], [0, 2, 4, 3]);
  assert.deepEqual([sb.col, sb.row], [0, 0]);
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
