"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, setLocal, clearLocal, waitFor } = require("../helpers/harness.js");
const { item, openPage, hasHost, widgetsAttr, boxRect, sleep, until } = require("../helpers/widgets.js");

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

test("a widget is placed from its fractions and only on the dashboard", async () => {
  const clock = item({ x: 0.5, y: 0.2 });
  await setSettings(env.sw, { widgets: { items: [clock] } });
  const { page, errors } = await openPage(env, base + "/");
  const r = await until(() => boxRect(page, clock.id));
  assert.ok(r, "box exists");
  assert.ok(Math.abs(r.left - 640) <= 1, "left " + r.left);
  assert.ok(Math.abs(r.top - 160) <= 1, "top " + r.top);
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

test("hostile saved widgets load capped, with a placeholder, on screen", async () => {
  const items = Array.from({ length: 1000 }, (_, i) => item({ x: (i % 10) / 10, y: 0.05 }));
  items[0] = item({ type: "mystery", x: -5, y: -5, w: 99999 });
  items[1] = item({ x: 2, y: 2, w: 99999, h: 99999 });
  await setSettings(env.sw, { widgets: { items } });
  const { page, errors } = await openPage(env, base + "/");
  const count = () => page.evaluate(() => document.getElementById("coWidgetsHost")
    ? document.getElementById("coWidgetsHost").shadowRoot.querySelectorAll("[data-co=widget]").length : 0);
  assert.equal(await waitFor(count, 30, 4000), 30);
  const text = await page.evaluate((id) => document.getElementById("coWidgetsHost").shadowRoot
    .querySelector('[data-id="' + id + '"]').textContent, items[0].id);
  assert.match(text, /not known/);
  const all = await page.evaluate(() => [...document.getElementById("coWidgetsHost").shadowRoot.querySelectorAll("[data-co=widget]")]
    .map((el) => el.getBoundingClientRect()).map((r) => ({ l: r.left, t: r.top, r: r.right, b: r.bottom })));
  for (const r of all) assert.ok(r.l >= 0 && r.t >= 0 && r.r <= 1280 && r.b <= 800, JSON.stringify(r));
  assert.deepEqual(errors, []);
  await page.close();
});

test("a small window keeps boxes and the dock on screen", async () => {
  const a = item({ x: 0.9, y: 0.9, w: 360, h: 300 });
  const b = item({ x: 0.5, y: 0.5 });
  await setSettings(env.sw, { widgets: { items: [a, b] } });
  const { page, errors } = await openPage(env, base + "/");
  assert.ok(await until(() => boxRect(page, a.id)));
  await page.setViewportSize({ width: 400, height: 300 });
  await sleep(300);
  for (const id of [a.id, b.id]) {
    const r = await boxRect(page, id);
    assert.ok(r.left >= 0 && r.top >= 0 && r.right <= 400 && r.bottom <= 300, id + " " + JSON.stringify(r));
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
