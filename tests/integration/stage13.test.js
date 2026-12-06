"use strict";
// Stage 13 in the browser: the three design nits, the theme maker and the
// patterns. Layout checks measure the real page, not a screenshot.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, clearLocal } = require("../helpers/harness.js");
const { item, openPage, until, settled } = require("../helpers/widgets.js");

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

const settingsUrl = () => "chrome-extension://" + env.extId + "/options/options.html";

async function openSettings(width = 1000) {
  const page = await env.ctx.newPage();
  await page.setViewportSize({ width, height: 900 });
  await page.goto(settingsUrl());
  await page.locator("#stockThemes li").first().waitFor();
  return page;
}

// The drawer over the mock dashboard, and the settings frame inside it.
async function openDrawer(patch = {}) {
  await setSettings(env.sw, { widgets: { items: [item({ type: "clock" })] }, ...patch });
  const { page, errors } = await openPage(env, base + "/");
  await page.locator("[data-co=customise]").click();
  await until(() => page.evaluate(() => {
    const h = document.querySelector("[data-co-test=customise]");
    const f = h && h.shadowRoot && h.shadowRoot.querySelector("iframe");
    return Boolean(f && f.style.visibility === "visible");
  }), 6000);
  const frame = page.frames().find((f) => /options\/embed\.html\?nonce=/.test(f.url()));
  await frame.locator("#stockThemes li").first().waitFor();
  return { page, frame, errors };
}

// The space between the Themes heading and the Gallery heading, and the
// height of the empty status line between them.
const headingGap = (where) => where.evaluate(() => {
  const h2 = document.getElementById("themesHeading").getBoundingClientRect();
  const h3 = document.getElementById("galleryHeading").getBoundingClientRect();
  return { gap: h3.top - h2.bottom, status: document.getElementById("themeStatus").getBoundingClientRect().height };
});

test("nit: no blank band between the Themes heading and the gallery, and the status line still speaks", async () => {
  const page = await openSettings();
  const full = await headingGap(page);
  assert.equal(full.status, 0, JSON.stringify(full));
  assert.ok(full.gap <= 24, "full page gap " + JSON.stringify(full));
  const status = page.locator("#themeStatus");
  assert.equal(await status.getAttribute("role"), "status");
  assert.equal(await status.getAttribute("aria-live"), "polite");
  await page.getByRole("button", { name: "Use Midnight" }).click();
  assert.equal(await status.textContent(), "Midnight is on.");
  assert.ok((await status.boundingBox()).height > 10);
  await page.close();
  const { page: canvas, frame } = await openDrawer();
  const drawer = await headingGap(frame);
  assert.equal(drawer.status, 0, JSON.stringify(drawer));
  assert.ok(drawer.gap <= 24, "drawer gap " + JSON.stringify(drawer));
  await canvas.close();
});

// Where each gallery card starts, rounded, so rows and columns can be counted.
const cardBoxes = (where) => where.evaluate(() => [...document.querySelectorAll("#stockThemes > li")].map((li) => {
  const r = li.getBoundingClientRect();
  return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width) };
}));
const columns = (boxes) => boxes.filter((b) => b.y === boxes[0].y).length;

test("nit: the gallery shows two smaller cards a row in the 420 pixel drawer and keeps three on the full page", async () => {
  const page = await openSettings(1000);
  assert.equal(columns(await cardBoxes(page)), 3);
  await page.close();
  const { page: canvas, frame, errors } = await openDrawer();
  const width = await frame.evaluate(() => window.innerWidth);
  assert.ok(width <= 420, "the drawer frame is " + width + " wide");
  const boxes = await cardBoxes(frame);
  assert.equal(columns(boxes), 2, JSON.stringify(boxes.slice(0, 3)));
  assert.ok(boxes[0].w < 200, "smaller cards: " + boxes[0].w);
  // Every action still fits inside its card, and cards stay keyboard operable
  // with a visible focus ring.
  const fits = await frame.evaluate(() => [...document.querySelectorAll("#stockThemes > li")].every((li) => {
    const c = li.getBoundingClientRect();
    return [...li.querySelectorAll("button")].every((b) => { const r = b.getBoundingClientRect(); return r.left >= c.left && r.right <= c.right + 0.5; });
  }));
  assert.equal(fits, true);
  const use = frame.getByRole("button", { name: "Use Paper" });
  await use.focus();
  await canvas.keyboard.press("Tab");
  await canvas.keyboard.press("Shift+Tab");
  assert.equal(await frame.evaluate(() => document.activeElement.getAttribute("aria-label")), "Use Paper");
  const ring = await use.evaluate((el) => getComputedStyle(el).outlineStyle);
  assert.notEqual(ring, "none");
  await canvas.keyboard.press("Enter");
  assert.equal(await frame.locator("#themeStatus").textContent(), "Paper is on.");
  assert.deepEqual(errors, []);
  await canvas.close();
});

// How much empty space is left under the cards inside the Courses widget.
const courseSpace = (page, id) => page.evaluate((wid) => {
  const host = document.getElementById("coWidgetsHost");
  const box = host && host.shadowRoot.querySelector('[data-co=widget][data-id="' + wid + '"]');
  if (!box) return null;
  const body = box.querySelector(".body").getBoundingClientRect();
  const cards = [...box.querySelectorAll(".card")].map((c) => c.getBoundingClientRect());
  if (!cards.length) return null;
  return { below: body.bottom - Math.max(...cards.map((c) => c.bottom)), cards: cards.length, heights: cards.map((c) => Math.round(c.height)) };
}, id);

test("nit: the Courses widget fills its box in both starters, and small cards stay small", async () => {
  const looks = require("../helpers/load.js").loadCO(["core/ns.js", "core/colour.js", "widgets/looks.js"]).widgetLooks;
  for (const kind of ["band", "rail"]) {
    const list = looks.STARTERS[kind].map((s, i) => item({ ...s, id: "strt000" + i, config: { ...(s.config || {}), showFeeds: false } }));
    await setSettings(env.sw, { widgets: { items: list } });
    const { page, errors } = await openPage(env, base + "/", { width: 1280, height: 900 });
    const id = list.find((s) => s.type === "courseCards").id;
    const space = await until(() => courseSpace(page, id), 6000);
    await settled(page);
    const after = await courseSpace(page, id);
    assert.ok(after && after.below <= 20, kind + ": " + JSON.stringify(after || space));
    assert.deepEqual(errors, []);
    await page.close();
  }
  // Small cards keep their thin colour band, however tall the widget is.
  const small = item({ type: "courseCards", cols: 8, rows: 4, config: { columns: 3, condensed: true } });
  await setSettings(env.sw, { widgets: { items: [small] } });
  const { page } = await openPage(env, base + "/");
  await until(() => courseSpace(page, small.id), 6000);
  const band = await page.evaluate((wid) => {
    const host = document.getElementById("coWidgetsHost");
    return host.shadowRoot.querySelector('[data-id="' + wid + '"] .swatch').getBoundingClientRect().height;
  }, small.id);
  assert.ok(band <= 12, "condensed band " + band);
  await page.close();
});
