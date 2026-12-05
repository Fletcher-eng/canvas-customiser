"use strict";
// Stage 10: the layout self check on deliberately awkward pages. Canvas's
// new dashboard markup has never been seen, so each case here is one way
// it could surprise the widgets. Every case must end with nothing of ours
// over the first piece of content, or an honest fallback, and a report in
// storage that the popup shows as its Layout check line.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, getLocal, clearLocal } = require("../helpers/harness.js");
const { item, openPage, settled, sleep, until } = require("../helpers/widgets.js");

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

const BAND = [item({ type: "clock", cols: 4, rows: 2 }), item({ type: "notes", col: 4, cols: 4, rows: 2 })];
const RAIL = [item({ type: "clock", rail: true, rows: 2 })];

async function open(pageCase, { items = BAND, widgets = {}, width, height } = {}) {
  await setSettings(env.sw, { layout: { backToTop: false }, widgets: { items: items.map((i) => ({ ...i })), ...widgets } });
  const opened = await openPage(env, base + "/?fixture=layoutAwkward&case=" + pageCase, { width, height });
  await until(() => opened.page.locator("[data-co=widget]").count());
  await settled(opened.page);
  return opened;
}

// The report the layout check saved, once it has one.
async function report(after = 0) {
  return until(async () => {
    const r = await getLocal(env.sw, "layoutCheck");
    return r && r.ts > after ? r : null;
  }, 6000);
}

// What the page looks like now: how far the band and rail cover the first
// visible block of the content area, and whether anything of ours runs
// past the window. Measured here, apart from the extension's own sums.
function overlapNow(page) {
  return page.evaluate(() => {
    const root = document.getElementById("coWidgetsHost").shadowRoot;
    const content = document.querySelector("#content, [role=main], main") || document.querySelector("#not_right_side > div > div");
    const first = [...content.children].find((c) => c.getClientRects().length && c.getBoundingClientRect().height > 0);
    const f = first.getBoundingClientRect();
    const cover = (el) => {
      if (!el || el.hidden) return 0;
      const b = el.getBoundingClientRect();
      const x = Math.min(b.right, f.right) - Math.max(b.left, f.left);
      const y = Math.min(b.bottom, f.bottom) - Math.max(b.top, f.top);
      return x > 1 && y > 1 ? Math.round(y) : 0;
    };
    const band = root.querySelector("[data-co=band]");
    const rail = root.querySelector("[data-co=rail]");
    const vw = document.documentElement.clientWidth;
    const right = Math.max(band.getBoundingClientRect().right, rail.hidden ? 0 : rail.getBoundingClientRect().right);
    return { band: cover(band), rail: cover(rail), overflow: Math.max(0, Math.round(right - vw)), first: first.className || first.tagName };
  });
}

function checkRecord(r) {
  assert.ok(r, "a layout report was saved");
  for (const k of ["ts", "bandTop", "bandHeight", "railWidth", "corrections", "overlap", "overflow"]) assert.equal(typeof r[k], "number", k);
  for (const k of ["route", "anchor", "verdict", "spacer", "railSide"]) assert.match(r[k], /^[A-Za-z0-9]+$/, k);
  assert.ok(r.corrections <= 3, "never more than three corrections");
}

test("a plain page fits first time and says so", async () => {
  const { page, errors } = await open("plain");
  const r = await report();
  checkRecord(r);
  assert.equal(r.verdict, "fit");
  assert.equal(r.anchor, "content");
  assert.equal(r.spacer, "spacer");
  assert.deepEqual(await overlapNow(page), { band: 0, rail: 0, overflow: 0, first: "ic-Dashboard-header__layout" });
  assert.deepEqual(errors, []);
  await page.close();
});

test("#content as a flex container still gets room above its content", async () => {
  const { page, errors } = await open("flex");
  const r = await report();
  checkRecord(r);
  assert.match(r.verdict, /^(fit|adjusted)$/);
  assert.equal(r.spacer, "padding", "a flex box takes padding, not a ::before line");
  const o = await overlapNow(page);
  assert.equal(o.band, 0);
  assert.equal(o.overflow, 0);
  assert.deepEqual(errors, []);
  await page.close();
});

test("#content with large top padding: the band sits inside the padding and nothing is covered", async () => {
  const { page } = await open("padTop");
  const r = await report();
  checkRecord(r);
  assert.match(r.verdict, /^(fit|adjusted)$/);
  assert.equal((await overlapNow(page)).band, 0);
  await page.close();
});

test("a position:absolute heading: no spacer moves it, so the check ends on a top margin and nothing is covered", async () => {
  const { page, errors } = await open("absHeading");
  const r = await until(async () => {
    const got = await getLocal(env.sw, "layoutCheck");
    // The first margin report can still hold the overlap measured just
    // before the margin went in; the next check after the relayout counts.
    return got && got.spacer === "margin" && got.overlap === 0 ? got : null;
  }, 8000);
  checkRecord(r);
  assert.equal(r.verdict, "adjusted");
  assert.equal(r.overlap, 0);
  await settled(page);
  // The heading is out of the flow, so measure it by hand as well.
  const covered = await page.evaluate(() => {
    const band = document.getElementById("coWidgetsHost").shadowRoot.querySelector("[data-co=band]").getBoundingClientRect();
    const hit = (el) => { const h = el.getBoundingClientRect(); return band.bottom > h.top && band.top < h.bottom; };
    return { heading: hit(document.getElementById("dashTitle")), cards: hit(document.getElementById("dashCards")) };
  });
  assert.deepEqual(covered, { heading: false, cards: false });
  assert.deepEqual(errors, []);
  await page.close();
});

test("a sticky bar at the top of the content is pushed down with the rest", async () => {
  const { page } = await open("sticky");
  const r = await report();
  checkRecord(r);
  assert.equal(r.verdict, "fit");
  const o = await overlapNow(page);
  assert.equal(o.first, "stickyBar");
  assert.equal(o.band, 0);
  await page.close();
});

test("a page rule that overrides the spacer with !important: the check notices and switches to padding", async () => {
  const { page, errors } = await open("override");
  const r = await until(async () => {
    const got = await getLocal(env.sw, "layoutCheck");
    return got && got.spacer === "padding" ? got : null;
  }, 8000);
  checkRecord(r);
  assert.equal(r.verdict, "adjusted");
  await settled(page);
  assert.equal((await overlapNow(page)).band, 0, "nothing covered after the fix");
  assert.deepEqual(errors, []);
  await page.close();
});

test("no #content: the widgets anchor to [role=main] and report it", async () => {
  const { page } = await open("noContent");
  const r = await report();
  checkRecord(r);
  assert.equal(r.anchor, "mainRole");
  assert.equal((await overlapNow(page)).band, 0);
  await page.close();
});

test("nothing to anchor to: an honest noAnchor report, and the band keeps clear of the menu", async () => {
  const { page, errors } = await open("bare");
  const r = await report();
  checkRecord(r);
  assert.equal(r.verdict, "noAnchor");
  assert.equal(r.anchor, "none");
  const clear = await page.evaluate(() => {
    const band = document.getElementById("coWidgetsHost").shadowRoot.querySelector("[data-co=band]").getBoundingClientRect();
    return band.left >= document.getElementById("header").getBoundingClientRect().right;
  });
  assert.equal(clear, true);
  assert.deepEqual(errors, []);
  await page.close();
});

test("late content and a late stylesheet: the observers notice and the page is fixed again", async () => {
  const { page, errors } = await open("late");
  const first = await report();
  checkRecord(first);
  assert.equal(first.spacer, "spacer");
  await page.waitForSelector("#lateBanner");
  const r = await until(async () => {
    const got = await getLocal(env.sw, "layoutCheck");
    return got && got.spacer === "padding" ? got : null;
  }, 8000);
  checkRecord(r);
  await settled(page);
  const o = await overlapNow(page);
  assert.equal(o.first, "lateBanner");
  assert.equal(o.band, 0);
  assert.deepEqual(errors, []);
  await page.close();
});

test("a narrow window: the band fits inside it and the rail never runs off the side", async () => {
  const { page } = await open("plain", { items: [...BAND, ...RAIL], width: 600, height: 800 });
  const r = await report();
  checkRecord(r);
  assert.equal(r.overflow, 0);
  const o = await overlapNow(page);
  assert.equal(o.overflow, 0);
  assert.equal(o.band, 0);
  assert.equal(o.rail, 0);
  await page.close();
});

test("the rail on either side never covers the content, and the report says which side", async () => {
  for (const side of ["right", "left"]) {
    await clearLocal(env.sw);
    const { page } = await open("plain", { items: [...BAND, ...RAIL], widgets: { look: { railSide: side } } });
    const r = await report();
    checkRecord(r);
    assert.equal(r.railSide, side);
    assert.ok(r.railWidth > 0);
    const o = await overlapNow(page);
    assert.equal(o.rail, 0, side);
    assert.equal(o.band, 0, side);
    await page.close();
  }
});

test("overlay by choice is reported, not fixed", async () => {
  const { page } = await open("plain", { widgets: { pushPage: false } });
  const r = await report();
  checkRecord(r);
  assert.equal(r.verdict, "overlayChosen");
  assert.equal(r.spacer, "off");
  await page.close();
});

test("the popup shows the Layout check line and copies a report with only words and numbers", async () => {
  const { page } = await open("override");
  await until(async () => {
    const got = await getLocal(env.sw, "layoutCheck");
    return got && got.spacer === "padding";
  }, 8000);
  const popup = await env.ctx.newPage();
  await popup.goto("chrome-extension://" + env.extId + "/popup/popup.html");
  const line = popup.locator("#layoutState");
  await until(async () => (await line.textContent()).trim().length > 0);
  const text = (await line.textContent()).trim();
  assert.match(text, /adjusted/i);
  assert.doesNotMatch(text, /[<>]/);
  await popup.click("#copyLayout");
  // The report is also shown in the box, for when the clipboard says no.
  const copied = await until(() => popup.inputValue("#healthReportText"));
  assert.match(copied, /Anchor: content/);
  assert.match(copied, /Spacer: padding/);
  assert.doesNotMatch(copied, /127\.0\.0\.1|Dashboard|Biology/);
  await sleep(50);
  await popup.close();
  await page.close();
});
