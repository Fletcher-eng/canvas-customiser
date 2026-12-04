"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, setLocal, getLocal, clearLocal, waitFor } = require("../helpers/harness.js");
const { item, openPage, hasHost, widgetsAttr, boxRect, gridRect, settled, sleep, until } = require("../helpers/widgets.js");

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

test("a widget is placed by its grid cell and only on the dashboard", async () => {
  // Widgets fall up to the first free row, so one sits above the clock.
  const above = item({ type: "notes", col: 6, row: 0, cols: 3, rows: 1 });
  const clock = item({ col: 6, row: 1, cols: 3, rows: 2 });
  await setSettings(env.sw, { widgets: { items: [above, clock] } });
  const { page, errors } = await openPage(env, base + "/");
  assert.ok(await until(() => boxRect(page, clock.id)), "box exists");
  await settled(page);
  const r = await boxRect(page, clock.id);
  const g = await gridRect(page);
  // Comfortable density: 72 pixel rows and 16 pixel gaps on 12 columns.
  const colW = (g.width - 11 * 16) / 12;
  assert.ok(Math.abs(r.left - (g.left + 6 * (colW + 16))) <= 1, "left " + r.left);
  assert.ok(Math.abs(r.top - (g.top + 88)) <= 1, "top " + r.top);
  assert.ok(Math.abs(r.width - (3 * colW + 2 * 16)) <= 1, "width " + r.width);
  assert.ok(Math.abs(r.height - (2 * 72 + 16)) <= 1, "height " + r.height);
  assert.equal(await widgetsAttr(page), "on");
  await page.goto(base + "/courses/1/grades");
  await until(() => widgetsAttr(page), 3000);
  await sleep(300);
  assert.equal(await boxRect(page, clock.id), null);
  assert.deepEqual(errors, []);
  await page.close();
});

test("a widget set to show everywhere shows on other pages", async () => {
  const clock = item({ showOn: "everywhere" });
  await setSettings(env.sw, { widgets: { items: [clock] } });
  const { page } = await openPage(env, base + "/courses/1/grades");
  assert.ok(await until(() => boxRect(page, clock.id)));
  await page.close();
});

test("safe mode removes widgets live and brings them back", async () => {
  const clock = item();
  await setSettings(env.sw, { widgets: { items: [clock] } });
  const { page, errors } = await openPage(env, base + "/");
  assert.equal(await until(() => widgetsAttr(page)), "on");
  await setLocal(env.sw, { safeMode: true });
  assert.equal(await waitFor(() => hasHost(page), false), false);
  assert.equal(await widgetsAttr(page), null);
  await setLocal(env.sw, { safeMode: false });
  assert.equal(await waitFor(() => hasHost(page), true), true);
  assert.equal(await widgetsAttr(page), "on");
  assert.ok(await until(() => boxRect(page, clock.id)));
  assert.deepEqual(errors, []);
  await page.close();
});

test("widgets never appear when off, on a quiz page or off Canvas", async () => {
  await setSettings(env.sw, { widgets: { enabled: false, items: [item({ showOn: "everywhere" })] } });
  const { page } = await openPage(env, base + "/");
  await sleep(1500);
  assert.equal(await hasHost(page), false);
  assert.equal(await widgetsAttr(page), null);

  await setSettings(env.sw, { widgets: { items: [item({ showOn: "everywhere" })] }, pet: { enabled: true } });
  for (const p of ["/courses/1/quizzes/2/take", "/notcanvas"]) {
    await page.goto(base + p);
    await sleep(1500);
    assert.equal(await hasHost(page), false, p);
    assert.equal(await widgetsAttr(page), null, p);
  }
  await page.close();
});

test("hostile saved widgets load capped, with a placeholder, inside the grid", async () => {
  const items = Array.from({ length: 1000 }, (_, i) => item({ col: i % 10, row: 0 }));
  items[0] = item({ type: "mystery", col: -5, row: -5, cols: 99999 });
  items[1] = item({ col: 20, row: 99999, cols: 99999, rows: 99999 });
  items[2] = item({ col: "x", row: null, cols: NaN, rows: 1.7 });
  await setSettings(env.sw, { widgets: { items } });
  const { page, errors } = await openPage(env, base + "/");
  const count = () => page.evaluate(() => document.getElementById("coWidgetsHost")
    ? document.getElementById("coWidgetsHost").shadowRoot.querySelectorAll("[data-co=widget]").length : 0);
  assert.equal(await waitFor(count, 30, 4000), 30);
  const text = await page.evaluate((id) => document.getElementById("coWidgetsHost").shadowRoot
    .querySelector('[data-id="' + id + '"]').textContent, items[0].id);
  assert.match(text, /not known/);
  const g = await gridRect(page);
  const all = await page.evaluate(() => [...document.getElementById("coWidgetsHost").shadowRoot.querySelectorAll("[data-co=widget]")]
    .map((el) => el.getBoundingClientRect()).map((r) => ({ l: r.left, t: r.top, r: r.right, b: r.bottom })));
  for (const r of all) assert.ok(r.l >= g.left - 1 && r.r <= g.left + g.width + 1 && r.t >= g.top - 1, JSON.stringify(r));
  // No two widgets overlap, however the saved numbers looked.
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const p = all[i];
      const q = all[j];
      const overlap = p.l < q.r - 1 && q.l < p.r - 1 && p.t < q.b - 1 && q.t < p.b - 1;
      assert.ok(!overlap, "boxes " + i + " and " + j + " overlap");
    }
  }
  assert.deepEqual(errors, []);
  await page.close();
});

test("a small window stacks widgets in one column and keeps the dock on screen", async () => {
  const a = item({ col: 8, row: 6, cols: 4, rows: 4 });
  const b = item({ col: 4, row: 4 });
  await setSettings(env.sw, { widgets: { items: [a, b] } });
  const { page, errors } = await openPage(env, base + "/");
  assert.ok(await until(() => boxRect(page, a.id)));
  await page.setViewportSize({ width: 400, height: 300 });
  await until(async () => (await gridRect(page)).columns === 1);
  await sleep(300);
  await settled(page);
  for (const id of [a.id, b.id]) {
    const r = await boxRect(page, id);
    assert.ok(r.left >= 0 && r.right <= 400, id + " " + JSON.stringify(r));
  }
  const dock = await page.evaluate(() => {
    const el = document.getElementById("coWidgetsHost").shadowRoot.querySelector("[data-co=dock]");
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { l: r.left, t: r.top, r: r.right, b: r.bottom };
  });
  assert.ok(dock, "dock exists");
  assert.ok(dock.l >= 0 && dock.t >= 0 && dock.r <= 400 && dock.b <= 300, JSON.stringify(dock));
  assert.deepEqual(errors, []);
  await page.close();
});

// The page grows with the widgets: Canvas's own content sits below the band.
const DASH = "/?fixture=dashboard";
const titleTop = (page) => page.evaluate(() => document.getElementById("dashTitle").getBoundingClientRect().top + window.scrollY);
const bandVar = (page) => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--co-band").trim());

async function dashTop(width = 1280) {
  await setSettings(env.sw, { widgets: { enabled: false } });
  const { page } = await openPage(env, base + DASH, { width });
  const top = await titleTop(page);
  await page.close();
  return top;
}

test("widgets push the Canvas dashboard down by the band height, and the page grows", async () => {
  const plain = await dashTop();
  const clock = item({ col: 0, row: 0, cols: 3, rows: 3 });
  await setSettings(env.sw, { widgets: { items: [clock] } });
  const { page, errors } = await openPage(env, base + DASH);
  assert.ok(await until(() => boxRect(page, clock.id)));
  // Three 72 pixel rows, two 16 pixel gaps, then 20 pixels before Canvas.
  const band = 3 * 72 + 2 * 16;
  assert.equal(await waitFor(async () => Math.round((await titleTop(page)) - plain), band + 20), band + 20);
  await settled(page);
  const r = await boxRect(page, clock.id);
  const title = await page.evaluate(() => document.getElementById("dashTitle").getBoundingClientRect().top);
  assert.ok(r.bottom <= title, "the widget ends above the dashboard title");
  const h1 = await page.evaluate(() => document.documentElement.scrollHeight);
  // A widget added past the bottom makes the page longer by its rows.
  const lower = item({ type: "notes", col: 0, row: 3, cols: 6, rows: 4 });
  await setSettings(env.sw, { widgets: { items: [clock, lower] } });
  assert.ok(await until(() => boxRect(page, lower.id)));
  const grow = 4 * 72 + 4 * 16;
  assert.equal(await waitFor(async () => Math.round((await titleTop(page)) - plain), band + grow + 20), band + grow + 20);
  const h2 = await page.evaluate(() => document.documentElement.scrollHeight);
  assert.ok(h2 - h1 >= grow - 1, "scroll height grew by " + (h2 - h1));
  assert.deepEqual(errors, []);
  await page.close();
});

test("with Push Canvas content off nothing on the page moves", async () => {
  const plain = await dashTop();
  const clock = item({ col: 0, row: 0, cols: 3, rows: 3 });
  await setSettings(env.sw, { widgets: { pushPage: false, items: [clock] } });
  const { page, errors } = await openPage(env, base + DASH);
  assert.ok(await until(() => boxRect(page, clock.id)));
  await sleep(500);
  assert.equal(Math.round(await titleTop(page)), Math.round(plain));
  assert.equal(await bandVar(page), "");
  assert.deepEqual(errors, []);
  await page.close();
});

test("safe mode, switching widgets off and a quiz page all leave no spacer", async () => {
  const plain = await dashTop();
  const clock = item({ col: 0, row: 0, cols: 3, rows: 3, showOn: "everywhere" });
  await setSettings(env.sw, { widgets: { items: [clock] } });
  const { page, errors } = await openPage(env, base + DASH);
  assert.ok(await until(() => boxRect(page, clock.id)));
  assert.notEqual(await bandVar(page), "");
  await setLocal(env.sw, { safeMode: true });
  assert.equal(await waitFor(() => hasHost(page), false), false);
  assert.equal(await waitFor(() => bandVar(page), ""), "");
  assert.equal(Math.round(await titleTop(page)), Math.round(plain));
  await setLocal(env.sw, { safeMode: false });
  assert.equal(await waitFor(() => hasHost(page), true), true);
  assert.ok(await until(() => bandVar(page)), "the spacer is back");
  await setSettings(env.sw, { widgets: { enabled: false, items: [clock] } });
  assert.equal(await waitFor(() => hasHost(page), false), false);
  assert.equal(await bandVar(page), "");
  await setSettings(env.sw, { widgets: { items: [clock] } });
  await page.goto(base + "/courses/1/quizzes/2/take?fixture=dashboard");
  await sleep(1500);
  assert.equal(await hasHost(page), false);
  assert.equal(await bandVar(page), "");
  assert.equal(Math.round(await titleTop(page)), Math.round(plain));
  assert.deepEqual(errors, []);
  await page.close();
});

test("below 1000 pixels the grid has 6 columns, below 640 one column", async () => {
  const a = item({ col: 0, row: 0, cols: 4, rows: 3 });
  const b = item({ type: "notes", col: 4, row: 0, cols: 8, rows: 3 });
  await setSettings(env.sw, { widgets: { items: [a, b] } });
  const wide = await openPage(env, base + DASH, { width: 900 });
  assert.ok(await until(() => boxRect(wide.page, b.id)));
  const g6 = await until(async () => {
    const g = await gridRect(wide.page);
    return g && g.columns === 6 ? g : null;
  });
  assert.ok(g6, "six columns at 900 pixels");
  await settled(wide.page);
  const ra = await boxRect(wide.page, a.id);
  const rb = await boxRect(wide.page, b.id);
  // Spans halve: 4 becomes 2 and 8 becomes 4, side by side.
  assert.ok(Math.abs(ra.width - (2 * g6.pitchX - g6.gap)) <= 1, "a " + ra.width);
  assert.ok(Math.abs(rb.width - (4 * g6.pitchX - g6.gap)) <= 1, "b " + rb.width);
  assert.ok(Math.abs(ra.top - rb.top) <= 1);
  assert.deepEqual(wide.errors, []);
  await wide.page.close();

  const narrow = await openPage(env, base + DASH, { width: 500 });
  assert.ok(await until(() => boxRect(narrow.page, b.id)));
  const g1 = await until(async () => {
    const g = await gridRect(narrow.page);
    return g && g.columns === 1 ? g : null;
  });
  assert.ok(g1, "one column at 500 pixels");
  await settled(narrow.page);
  const na = await boxRect(narrow.page, a.id);
  const nb = await boxRect(narrow.page, b.id);
  assert.ok(Math.abs(na.width - g1.width) <= 1 && Math.abs(nb.width - g1.width) <= 1, "full width");
  assert.ok(nb.top >= na.bottom, "stacked in reading order");
  // Narrow positions are only a view: what is saved is still 12 columns.
  const saved = (await getLocal(env.sw, "settings")).widgets.items;
  assert.deepEqual(saved.map((i) => [i.col, i.row, i.cols, i.rows]), [[0, 0, 4, 3], [4, 0, 8, 3]]);
  // One column has no dragging; up and down buttons move a widget instead.
  await narrow.page.locator("[data-co=edit]").click();
  await narrow.page.locator('[data-id="' + b.id + '"] [data-co=up]').click();
  const order = await until(async () => {
    const list = (await getLocal(env.sw, "settings")).widgets.items;
    const sa = list.find((i) => i.id === a.id);
    const sb = list.find((i) => i.id === b.id);
    return sb.row < sa.row || (sb.row === sa.row && sb.col < sa.col) ? "b first" : null;
  });
  assert.equal(order, "b first");
  assert.deepEqual(narrow.errors, []);
  await narrow.page.close();
});

test("with reduced motion no widget animation runs", async () => {
  const items = [
    item({ type: "clock", col: 0, row: 0, cols: 3, rows: 3 }),
    item({ type: "nextDue", col: 3, row: 0, cols: 5, rows: 3, config: { showFeeds: false } }),
    item({ type: "countdown", col: 8, row: 0, cols: 4, rows: 3, config: { label: "Exam", target: "2030-01-01T09:00" } }),
  ];
  await setSettings(env.sw, { widgets: { items } });
  const { page, errors } = await openPage(env, base + DASH, { reducedMotion: "reduce" });
  assert.ok(await until(() => boxRect(page, items[2].id)));
  await page.locator("[data-co=edit]").click();
  await sleep(600);
  const running = await page.evaluate(() => {
    const root = document.getElementById("coWidgetsHost").shadowRoot;
    const named = [...root.querySelectorAll("*")].map((el) => getComputedStyle(el).animationName).filter((n) => n && n !== "none");
    return { named, live: root.getAnimations().length };
  });
  assert.deepEqual(running, { named: [], live: 0 });
  assert.deepEqual(errors, []);
  await page.close();
});

test("the widgets motion setting set to off stills everything without the system setting", async () => {
  const items = [item({ type: "clock" }), item({ type: "nextDue", col: 3, cols: 5, rows: 3, config: { showFeeds: false } })];
  await setSettings(env.sw, { widgets: { motion: "off", items } });
  const { page } = await openPage(env, base + DASH);
  assert.ok(await until(() => boxRect(page, items[1].id)));
  await sleep(600);
  const running = await page.evaluate(() => {
    const root = document.getElementById("coWidgetsHost").shadowRoot;
    return [...root.querySelectorAll("*")].map((el) => getComputedStyle(el).animationName).filter((n) => n && n !== "none");
  });
  assert.deepEqual(running, []);
  await page.close();
});
