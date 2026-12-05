"use strict";
// Stage 9C: the right rail and widget shapes, on the mock Canvas dashboard.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, getLocal, clearLocal } = require("../helpers/harness.js");
const { item, openPage, settled, sleep, until, inContentWorld } = require("../helpers/widgets.js");

let env;
let servers;
let base;
const DASH = "/?fixture=dashboard";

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

async function open(widgets, opts) {
  await setSettings(env.sw, { layout: { backToTop: false }, widgets });
  const opened = await openPage(env, base + DASH, opts);
  await until(() => opened.page.locator("[data-co=widget]").count());
  await settled(opened.page);
  return opened;
}

// Where things are: the rail, the band, #content and its padding.
function measure(page) {
  return page.evaluate(() => {
    const root = document.getElementById("coWidgetsHost").shadowRoot;
    const r = (el) => { const b = el.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, width: b.width, height: b.height }; };
    const rail = root.querySelector("[data-co=rail]");
    const content = document.getElementById("content");
    const cs = getComputedStyle(content);
    return {
      railShown: !rail.hidden,
      rail: r(rail),
      band: r(root.querySelector("[data-co=band]")),
      content: r(content),
      padRight: parseFloat(cs.paddingRight),
      title: r(document.getElementById("dashTitle")),
      inRail: [...root.querySelectorAll("[data-co=railGrid] [data-co=widget]")].map((b) => b.dataset.id),
      inBand: [...root.querySelectorAll("[data-co=grid] [data-co=widget]")].map((b) => b.dataset.id),
    };
  });
}

const stored = async (id) => ((await getLocal(env.sw, "settings")).widgets.items || []).find((i) => i.id === id);

test("rail widgets sit in one column at the rail width, and Canvas content makes room on the right", async () => {
  const clock = item({ col: 0, row: 0, cols: 6, rows: 2 });
  const todo = item({ type: "todo", rail: true, row: 0, rows: 5 });
  const next = item({ type: "nextDue", rail: true, row: 5, rows: 3 });
  const { page, errors } = await open({ railWidth: 300, items: [clock, todo, next] });
  const m = await measure(page);
  assert.equal(m.railShown, true);
  assert.deepEqual(m.inRail.sort(), [todo.id, next.id].sort());
  assert.deepEqual(m.inBand, [clock.id]);
  assert.ok(Math.abs(m.rail.width - 300) <= 1, String(m.rail.width));
  // Same top as the band, the band to its left, both inside #content.
  assert.ok(Math.abs(m.rail.top - m.band.top) <= 1);
  assert.ok(m.band.right <= m.rail.left - 15, JSON.stringify([m.band, m.rail]));
  assert.ok(Math.abs(m.rail.right - (m.content.right - 36)) <= 1, JSON.stringify([m.rail, m.content]));
  // 36 px of Canvas's own padding plus the rail and one gap.
  assert.equal(m.padRight, 36 + 300 + 16);
  // Canvas's own title now ends before the rail.
  assert.ok(m.title.right <= m.rail.left, JSON.stringify([m.title, m.rail]));
  const boxes = await page.evaluate(() => [...document.getElementById("coWidgetsHost").shadowRoot.querySelectorAll("[data-co=railGrid] [data-co=widget]")]
    .map((b) => { const r = b.getBoundingClientRect(); return { top: r.top, width: r.width, height: r.height }; }).sort((a, b) => a.top - b.top));
  for (const b of boxes) assert.ok(Math.abs(b.width - 300) <= 1, String(b.width));
  // Stacked top to bottom, To do first, one gap apart.
  assert.ok(Math.abs(boxes[1].top - (boxes[0].top + boxes[0].height + 16)) <= 1, JSON.stringify(boxes));
  // Without widgets in the rail there is no rail and no extra padding.
  await setSettings(env.sw, { layout: { backToTop: false }, widgets: { items: [clock] } });
  await until(async () => !(await measure(page)).railShown);
  const gone = await measure(page);
  assert.equal(gone.padRight, 36);
  assert.deepEqual(errors, []);
  await page.close();
});

test("with pushPage off the rail floats over the content and nothing moves", async () => {
  const todo = item({ type: "todo", rail: true, rows: 5 });
  const clock = item({ col: 0, row: 0, cols: 12, rows: 2 });
  const { page, errors } = await open({ pushPage: false, items: [clock, todo] });
  const m = await measure(page);
  assert.equal(m.railShown, true);
  assert.equal(m.padRight, 36);
  assert.ok(Math.abs(m.rail.right - (m.content.right - 36)) <= 1);
  // The band still keeps clear of the rail.
  assert.ok(m.band.right <= m.rail.left - 15);
  assert.deepEqual(errors, []);
  await page.close();
});

test("under 1000 pixels the rail folds into the band below the other widgets, and nothing is saved", async () => {
  const clock = item({ col: 0, row: 0, cols: 12, rows: 2 });
  const next = item({ type: "nextDue", rail: true, row: 0, rows: 3 });
  const todo = item({ type: "todo", rail: true, row: 3, rows: 6 });
  const { page, errors } = await open({ items: [clock, next, todo] }, { width: 900 });
  const m = await measure(page);
  assert.equal(m.railShown, false);
  assert.equal(m.padRight, 36);
  assert.equal(m.inBand.length, 3);
  const r = (id) => page.evaluate((wid) => { const b = document.getElementById("coWidgetsHost").shadowRoot.querySelector('[data-id="' + wid + '"]').getBoundingClientRect(); return { left: b.left, top: b.top, bottom: b.bottom, width: b.width }; }, id);
  const [c, n, t] = [await r(clock.id), await r(next.id), await r(todo.id)];
  assert.ok(n.top >= c.bottom && t.top >= c.bottom, "below the band widgets");
  // Two side by side on six columns, in rail order.
  assert.ok(Math.abs(n.top - t.top) <= 1 && n.left < t.left, JSON.stringify([n, t]));
  assert.ok(Math.abs(n.width - t.width) <= 1);
  await sleep(500);
  assert.equal((await stored(next.id)).rail, true);
  assert.equal((await stored(todo.id)).row, 3);
  assert.deepEqual(errors, []);
  await page.close();
});

test("a widget dragged from the band onto the rail lands there with one write", async () => {
  const clock = item({ col: 0, row: 0, cols: 4, rows: 2 });
  const todo = item({ type: "todo", rail: true, row: 0, rows: 5 });
  const { page, errors } = await open({ items: [clock, todo] });
  await page.locator("[data-co=edit]").click();
  await settled(page);
  const writes = () => env.sw.evaluate(() => self.__writes || 0);
  await env.sw.evaluate(() => {
    self.__writes = 0;
    chrome.storage.onChanged.addListener((c) => { if (c.settings) self.__writes++; });
  });
  const bar = await page.locator('[data-id="' + clock.id + '"] .bar').boundingBox();
  const tb = await page.locator('[data-id="' + todo.id + '"]').boundingBox();
  await page.mouse.move(bar.x + 30, bar.y + 12);
  await page.mouse.down();
  const to = { x: tb.x + 40, y: tb.y + 20 };
  for (let i = 1; i <= 12; i++) await page.mouse.move(bar.x + 30 + ((to.x - bar.x - 30) * i) / 12, bar.y + 12 + ((to.y - bar.y - 12) * i) / 12);
  // The rail lights up and the ghost is in the rail.
  const mid = await page.evaluate(() => {
    const root = document.getElementById("coWidgetsHost").shadowRoot;
    const g = root.querySelector("[data-co=ghost]");
    return { drop: root.querySelector("[data-co=rail]").classList.contains("dropTarget"), ghostIn: g && g.parentNode.dataset.co };
  });
  assert.deepEqual(mid, { drop: true, ghostIn: "railGrid" });
  await page.mouse.up();
  const s = await until(async () => { const x = await stored(clock.id); return x && x.rail ? x : null; });
  assert.ok(s, "clock is in the rail");
  assert.equal(s.row, 0, "dropped above the To do");
  assert.equal(s.cols, 4, "keeps its band width for later");
  assert.equal((await stored(todo.id)).row, s.rows);
  await sleep(500);
  assert.equal(await writes(), 1);
  await settled(page);
  const m = await measure(page);
  assert.deepEqual(m.inRail.sort(), [clock.id, todo.id].sort());
  assert.match(await page.locator("[data-co=live]").textContent(), /Moved to the rail/);
  assert.deepEqual(errors, []);
  await page.close();
});

test("keyboard users move a widget to the rail and back with one button, and hear where it went", async () => {
  const clock = item({ col: 4, row: 0, cols: 5, rows: 2 });
  const notes = item({ type: "notes", rail: true, row: 0, rows: 3 });
  const { page, errors } = await open({ items: [clock, notes] });
  await page.locator("[data-co=edit]").click();
  const btn = page.locator('[data-id="' + clock.id + '"] [data-co=railMove]');
  assert.equal(await btn.getAttribute("aria-label"), "Move Clock to rail");
  await btn.focus();
  await page.keyboard.press("Enter");
  const s = await until(async () => { const x = await stored(clock.id); return x && x.rail ? x : null; });
  assert.equal(s.row, 3, "below the rail widgets");
  assert.equal(await until(() => page.locator("[data-co=live]").textContent().then((t) => /Moved to the rail\. Clock, rail, row 4/.test(t))), true);
  // The focus stays on the button, which now offers the way back.
  assert.equal(await btn.getAttribute("aria-label"), "Move Clock to main area");
  assert.equal(await page.evaluate(() => document.getElementById("coWidgetsHost").shadowRoot.activeElement.dataset.co), "railMove");
  // Up arrow on the handle moves it up the rail.
  await page.locator('[data-id="' + clock.id + '"] [data-co=handle]').focus();
  await page.keyboard.press("ArrowUp");
  assert.equal(await until(async () => (await stored(clock.id)).row === 0), true);
  assert.equal(await until(async () => (await stored(notes.id)).row === 2), true);
  await btn.focus();
  await page.keyboard.press("Enter");
  const back = await until(async () => { const x = await stored(clock.id); return x && !x.rail ? x : null; });
  assert.deepEqual([back.cols, back.rows], [5, 2], "its band size came back");
  assert.match(await page.locator("[data-co=live]").textContent(), /Moved to the main area/);
  assert.deepEqual(errors, []);
  await page.close();
});

test("the rail follows the page while scrolling and stops at the end of the content", async () => {
  const next = item({ type: "nextDue", rail: true, rows: 3 });
  const clock = item({ col: 0, row: 0, cols: 12, rows: 2 });
  const { page, errors } = await open({ items: [clock, next] }, { height: 700, reducedMotion: "reduce" });
  const top0 = (await measure(page)).rail.top;
  await page.evaluate(() => window.scrollTo(0, 600));
  const stuck = await until(async () => { const t = (await measure(page)).rail.top; return Math.abs(t - 16) <= 1 ? t : null; });
  assert.ok(stuck, "stuck 16 px from the top");
  // At the very bottom it rests where the content ends instead.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await sleep(300);
  const end = await measure(page);
  assert.ok(end.rail.top + end.rail.height <= end.content.top + end.content.height + 1, JSON.stringify(end));
  await page.evaluate(() => window.scrollTo(0, 0));
  await until(async () => Math.abs((await measure(page)).rail.top - top0) <= 1);
  // Switched off, it scrolls away with the page.
  await setSettings(env.sw, { layout: { backToTop: false }, widgets: { railSticky: false, items: [clock, next] } });
  await sleep(400);
  await page.evaluate(() => window.scrollTo(0, 600));
  await sleep(300);
  assert.ok(Math.abs((await measure(page)).rail.top - (top0 - 600)) <= 1);
  assert.deepEqual(errors, []);
  await page.close();
});

// The computed look of the first box.
function boxLook(page, id) {
  return page.evaluate((wid) => {
    const b = document.getElementById("coWidgetsHost").shadowRoot.querySelector('[data-id="' + wid + '"]');
    const cs = getComputedStyle(b);
    return { radius: cs.borderTopLeftRadius, shadow: cs.boxShadow, border: cs.borderTopColor, blur: cs.backdropFilter, bg: cs.backgroundColor, image: cs.backgroundImage };
  }, id);
}

test("corner and style settings change the radius, border and shadow of every widget", async () => {
  const clock = item({ col: 0, row: 0, cols: 4, rows: 2 });
  // Reduced motion, so no transition is halfway when the style is read.
  const { page, errors } = await open({ items: [clock] }, { reducedMotion: "reduce" });
  const set = async (radius, style) => {
    await setSettings(env.sw, { layout: { backToTop: false }, widgets: { radius, style, items: [clock] } });
    await until(() => page.evaluate((s) => document.getElementById("coWidgetsHost").shadowRoot.querySelector("[data-co=widget]").dataset.style === s, style));
  };
  assert.equal((await boxLook(page, clock.id)).radius, "12px");
  const want = { sharp: "0px", soft: "8px", round: "12px", pill: "28px" };
  for (const [radius, px] of Object.entries(want)) {
    await set(radius, "raised");
    assert.equal((await boxLook(page, clock.id)).radius, px, radius);
  }
  await set("round", "flat");
  const flat = await boxLook(page, clock.id);
  assert.equal(flat.shadow, "none");
  assert.equal(flat.border, "rgba(0, 0, 0, 0)");
  await set("round", "outlined");
  const outlined = await boxLook(page, clock.id);
  assert.equal(outlined.shadow, "none");
  assert.notEqual(outlined.border, "rgba(0, 0, 0, 0)");
  await set("round", "raised");
  assert.notEqual((await boxLook(page, clock.id)).shadow, "none");
  await set("round", "glass");
  const glass = await boxLook(page, clock.id);
  assert.match(glass.blur, /blur\(16px\)/);
  assert.match(glass.bg, /color\(srgb|rgba/);
  await set("round", "gradient");
  assert.match((await boxLook(page, clock.id)).image, /gradient/);
  assert.deepEqual(errors, []);
  await page.close();
});

test("glass turns solid when the browser has no blur or the system asks for less transparency", async () => {
  const clock = item({ col: 0, row: 0, cols: 4, rows: 2 });
  const { page, errors } = await open({ style: "glass", items: [clock] });
  assert.match((await boxLook(page, clock.id)).blur, /blur/);
  // No backdrop-filter support, as in an older browser.
  await inContentWorld(page, "CSS.supports = () => false; true");
  // Any real change makes the widgets draw again; calm is now the
  // default, so the change is to full motion.
  await setSettings(env.sw, { layout: { backToTop: false }, widgets: { style: "glass", motion: "full", items: [clock] } });
  await until(async () => (await boxLook(page, clock.id)).blur === "none");
  const solid = await boxLook(page, clock.id);
  assert.equal(solid.blur, "none");
  assert.equal(solid.bg, "rgb(255, 255, 255)");
  await page.close();
  // Reduced transparency asked for by the system.
  const again = await open({ style: "glass", items: [clock] });
  await inContentWorld(again.page, "const mm = window.matchMedia.bind(window); window.matchMedia = (q) => /transparency/.test(q) ? { matches: true, media: q } : mm(q); true");
  await setSettings(env.sw, { layout: { backToTop: false }, widgets: { style: "glass", motion: "off", items: [clock] } });
  await until(async () => (await boxLook(again.page, clock.id)).blur === "none");
  assert.equal((await boxLook(again.page, clock.id)).bg, "rgb(255, 255, 255)");
  assert.deepEqual([...errors, ...again.errors], []);
  await again.page.close();
});

test("one widget's own look wins over the shared one, set from its settings form", async () => {
  const clock = item({ col: 0, row: 0, cols: 4, rows: 2 });
  const notes = item({ type: "notes", col: 4, row: 0, cols: 4, rows: 3 });
  const { page, errors } = await open({ radius: "soft", items: [clock, notes] }, { reducedMotion: "reduce" });
  await page.locator("[data-co=edit]").click();
  await page.locator('[data-id="' + clock.id + '"] [data-co=gear]').click();
  const form = page.getByRole("group", { name: "Clock settings" });
  await form.getByLabel("Corners").selectOption("pill");
  await form.getByLabel("Style").selectOption("outlined");
  const s = await until(async () => { const x = await stored(clock.id); return x.config.look && x.config.look.style === "outlined" ? x : null; });
  assert.deepEqual(s.config.look, { radius: "pill", style: "outlined" });
  assert.equal((await boxLook(page, clock.id)).radius, "28px");
  assert.notEqual((await boxLook(page, clock.id)).border, "rgba(0, 0, 0, 0)");
  assert.equal((await boxLook(page, notes.id)).radius, "8px");
  // Back to "Match the rest".
  await form.getByLabel("Corners").selectOption("");
  assert.equal(await until(async () => (await boxLook(page, clock.id)).radius === "8px"), true);
  assert.deepEqual(errors, []);
  await page.close();
});

test("the empty Customise card offers both starter layouts, and Right rail fills the rail", async () => {
  const { page, errors } = await (async () => {
    await setSettings(env.sw, { layout: { backToTop: false }, widgets: { items: [] } });
    return openPage(env, base + DASH);
  })();
  await until(() => page.locator("[data-co=edit]").isVisible());
  await page.locator("[data-co=edit]").click();
  assert.equal(await page.locator("[data-co=railTile]").isVisible(), true);
  await page.locator("[data-co=emptyRail]").click();
  const items = await until(async () => { const l = (await getLocal(env.sw, "settings")).widgets.items; return l.length === 4 ? l : null; });
  const byType = Object.fromEntries(items.map((i) => [i.type, i.rail]));
  assert.deepEqual(byType, { clock: false, courseCards: false, nextDue: true, todo: true });
  await settled(page);
  assert.equal((await measure(page)).inRail.length, 2);
  // The palette lists both layouts too.
  await page.locator("[data-co=add]").click();
  assert.equal(await page.locator("[data-co=starterLayout]").textContent(), "Top band");
  assert.equal(await page.locator("[data-co=starterRail]").textContent(), "Right rail");
  assert.deepEqual(errors, []);
  await page.close();
});
