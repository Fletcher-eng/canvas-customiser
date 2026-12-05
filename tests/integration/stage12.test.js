"use strict";
// Stage 12 in the browser: the concentric class progress rings, the theme
// gallery and the in page Customise panel with its security checks.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, clearLocal, waitFor } = require("../helpers/harness.js");
const { item, openPage, until } = require("../helpers/widgets.js");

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
  await env.sw.evaluate(() => chrome.storage.session.clear());
  await servers.setState({});
});

const RINGS = { progress: "on", timeframe: "2weeks", shape: "rings" };

async function todoPage(config = {}, extra = {}, opts = {}) {
  const todo = item({ row: 0, cols: opts.cols || 5, rows: 10, type: "todo", rail: opts.rail === true, config });
  await setSettings(env.sw, { ...extra, widgets: { ...(extra.widgets || {}), items: [todo] } });
  const opened = await openPage(env, base + "/", opts);
  opened.box = opened.page.locator('[data-id="' + todo.id + '"]');
  await until(() => opened.box.locator(".todoRow").count());
  return opened;
}

test("rings: one donut, a ring per class, the total in the middle, and a legend that filters", async () => {
  const { page, box, errors } = await todoPage(RINGS);
  await until(() => box.locator(".pDonut").count());
  assert.equal(await box.locator(".pDonut .pFill").count(), 3, "three classes, three rings");
  const middle = await box.locator(".pDonut text").allTextContents();
  assert.deepEqual(middle, ["16%", "1 of 6"]);
  const wrap = box.locator(".pDonutWrap");
  assert.equal(await wrap.getAttribute("role"), "img");
  assert.match(await wrap.getAttribute("aria-label"), /^Class progress rings, outside in\. 16% done in the next 2 weeks, 1 of 6\. Biology 0 of 2, Chemistry 2 0 of 2, History .* 1 of 2\.$/);
  // Every ring starts at 12 o'clock.
  const turns = await box.locator(".pDonut .pFill").evaluateAll((els) => els.map((e) => e.getAttribute("transform")));
  for (const t of turns) assert.match(t, /^rotate\(-90 /);
  // The legend: the same class buttons, one tab stop each, "n of m".
  const legend = box.locator(".progList[data-shape=rings] button.prog");
  assert.equal(await legend.count(), 3);
  assert.deepEqual(await legend.locator(".progNum").allTextContents(), ["0 of 2", "0 of 2", "1 of 2"]);
  assert.match(await legend.nth(0).getAttribute("aria-label"), /^Biology: 0 of 2 done in the next 2 weeks, 1 missing$/);
  await legend.nth(1).click();
  assert.equal(await legend.nth(1).getAttribute("aria-pressed"), "true");
  assert.deepEqual((await box.locator(".todoTitle").allTextContents()).sort(), ["Atoms quiz", "Lab safety talk"]);
  // A tick fills the ring a little more.
  await box.getByRole("checkbox", { name: "Done: Atoms quiz" }).click();
  assert.equal(await waitFor(() => box.locator(".pDonut text").first().textContent(), "33%"), "33%");
  assert.equal(await page.evaluate(() => window.__pwned), undefined);
  assert.deepEqual(errors, []);
  await page.close();
});

test("rings: the donut scales from a 200 pixel rail to a wide widget and stays inside the box", async () => {
  for (const [railWidth, w] of [[200, 1280], [240, 1280], [420, 1400]]) {
    const { page, box } = await todoPage(RINGS, { widgets: { railWidth } }, { rail: true, width: w, height: 900, cols: 4 });
    await until(() => box.locator(".pDonut").count());
    const sizes = await box.evaluate((el) => {
      const d = el.querySelector(".pDonut").getBoundingClientRect();
      const b = el.getBoundingClientRect();
      const legend = [...el.querySelectorAll(".progList .prog")].map((x) => x.getBoundingClientRect());
      return { d: d.width, h: d.height, left: d.left - b.left, right: b.right - d.right, legendInside: legend.every((r) => r.left >= b.left - 0.5 && r.right <= b.right + 0.5) };
    });
    assert.ok(sizes.d >= 70 && sizes.d <= 130, railWidth + ": " + JSON.stringify(sizes));
    assert.ok(Math.abs(sizes.d - sizes.h) < 1, "a circle");
    assert.ok(sizes.left > 0 && sizes.right > 0, "inside the box");
    assert.ok(sizes.legendInside, "the legend wraps inside the box");
    await page.close();
  }
});

test("rings: Vivid uses them by default, Calm keeps class progress off, and privacy mode does not blur counts", async () => {
  const vivid = await todoPage({ timeframe: "2weeks" }, { widgets: { look: { name: "vivid" } } });
  assert.ok(await until(() => vivid.box.locator(".pDonut").count()));
  await vivid.page.close();
  const calm = await todoPage({}, { widgets: { look: { name: "calm" } } });
  await calm.page.waitForTimeout(400);
  assert.equal(await calm.box.locator(".pDonut").count(), 0);
  await calm.page.close();
  const priv = await todoPage(RINGS, { privacy: { enabled: true, blurGrades: true } });
  await until(() => priv.box.locator(".pDonut").count());
  const filter = await priv.box.locator(".pDonutWrap").evaluate((el) => getComputedStyle(el).filter);
  assert.equal(filter, "none");
  await priv.page.close();
});

test("rings: they fill with a short glide when motion allows, and never under reduced motion", async () => {
  const vivid = { widgets: { look: { name: "vivid", progress: true } } };
  const moving = await todoPage(RINGS, vivid);
  await until(() => moving.box.locator(".pDonut .pFill").count());
  const t1 = await moving.box.locator(".pDonut .pFill").first().evaluate((el) => getComputedStyle(el).transitionDuration);
  assert.notEqual(t1, "0s");
  await moving.page.close();
  const still = await todoPage(RINGS, vivid, { reducedMotion: "reduce" });
  await until(() => still.box.locator(".pDonut .pFill").count());
  const t2 = await still.box.locator(".pDonut .pFill").first().evaluate((el) => getComputedStyle(el).transitionDuration);
  assert.equal(t2, "0s");
  await still.page.close();
});
