"use strict";
// Stage 15: the Focus timer widget in a real browser.
//
// Playwright's page.clock does not reach content scripts (they run in their
// own world, with their own Date), so these tests move time the way a real
// student does: the saved end time sits a few seconds, minutes or half an
// hour away from now, and the test waits for the real clock.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, setLocal, getLocal, clearLocal } = require("../helpers/harness.js");
const { item, openPage, until, sleep, inContentWorld } = require("../helpers/widgets.js");

let env;
let servers;
let base;
const MIN = 60000;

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
  await servers.setState({});
});

function today() {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

// One focus timer, with saved data if given, on the dashboard.
async function focusPage({ data, config = {}, cols = 3, rows = 3, width = 1280, look, path = "/" } = {}) {
  const w = item({ type: "focus", cols, rows, config: look ? { ...config, look } : config });
  await setSettings(env.sw, { widgets: { items: [w] } });
  if (data) await setLocal(env.sw, { widgetData: { [w.id]: data } });
  const opened = await openPage(env, base + path, { width });
  const consoleErrors = [];
  opened.page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  opened.consoleErrors = consoleErrors;
  opened.w = w;
  opened.box = opened.page.locator('[data-co=widget][data-id="' + w.id + '"]');
  await until(() => opened.box.locator(".focusTime").count());
  return opened;
}

const text = (box, cls) => box.locator(cls).textContent();
const stored = async (w) => ((await getLocal(env.sw, "widgetData")) || {})[w.id];
const seconds = (t) => t.split(":").reduce((a, n) => a * 60 + Number(n), 0);

test("it is in the Add list and starts Ready at 25:00 with the timer role", async () => {
  await setSettings(env.sw, {});
  const { page, errors } = await openPage(env, base + "/");
  await until(() => page.locator("[data-co=dock]").isVisible());
  await page.locator("[data-co=edit]").click();
  await page.locator("[data-co=add]").click();
  await page.locator("[data-co=palette] button", { hasText: "Focus timer" }).first().click();
  const box = page.locator("[data-co=widget][data-type=focus]");
  await until(() => box.locator(".focusTime").count());
  assert.equal(await text(box, ".focusTime"), "25:00");
  assert.equal(await text(box, ".focusPhase"), "Ready");
  const time = box.locator(".focusTime");
  assert.equal(await time.getAttribute("role"), "timer");
  assert.equal(await time.getAttribute("aria-live"), "off");
  assert.deepEqual(await box.locator(".focusBtns button").allTextContents(), ["Start", "Reset", "Skip"]);
  assert.equal(await box.locator(".focusDot").count(), 0);
  assert.equal(await box.locator(".focusDots").getAttribute("aria-label"), "Focus sessions today: 0");
  assert.deepEqual(errors, []);
  await page.close();
});

test("Start drains the time, Pause holds it and Start carries on from there", async () => {
  const { page, box, w, errors } = await focusPage();
  const before = Date.now();
  await box.getByRole("button", { name: "Start" }).click();
  assert.equal(await text(box, ".focusPhase"), "Focus");
  const s = await until(async () => { const d = await stored(w); return d && d.end ? d : null; });
  assert.equal(s.phase, "focus");
  assert.ok(s.end >= before + 25 * MIN && s.end <= Date.now() + 25 * MIN, "end is 25 minutes from Start");
  assert.ok(await until(async () => seconds(await text(box, ".focusTime")) <= 25 * 60 - 2, 5000), "the time drains");
  // The live region says it once.
  assert.equal(await until(async () => (await page.locator("[data-co=live]").textContent()) === "Focus started."), true);

  await box.getByRole("button", { name: "Pause" }).click();
  const paused = await until(async () => { const d = await stored(w); return d && !d.end ? d : null; });
  assert.ok(paused.left > 22 * MIN && paused.left < 25 * MIN, "left is kept");
  const held = await text(box, ".focusTime");
  await sleep(2200);
  assert.equal(await text(box, ".focusTime"), held, "a paused timer holds still");
  assert.equal(await box.locator(".focusBtns button").first().textContent(), "Start");

  const again = Date.now();
  await box.getByRole("button", { name: "Start" }).click();
  const resumed = await until(async () => { const d = await stored(w); return d && d.end ? d : null; });
  assert.ok(Math.abs(resumed.end - (again + paused.left)) < 1500, "it carries on from the time left");
  assert.equal(resumed.left, 0);
  assert.deepEqual(errors, []);
  await page.close();
});

test("Reset goes back to Ready and Skip moves to the break without counting", async () => {
  const { page, box, w } = await focusPage({ data: { phase: "focus", end: Date.now() + 10 * MIN, day: today(), done: 1 } });
  assert.equal(await text(box, ".focusPhase"), "Focus");
  await box.getByRole("button", { name: "Skip" }).click();
  assert.equal(await text(box, ".focusPhase"), "Short break");
  assert.equal(await text(box, ".focusTime"), "5:00");
  assert.equal(await box.locator(".focusDot").count(), 1, "a skipped focus phase is not counted");
  let d = await until(async () => { const v = await stored(w); return v && v.phase === "short" ? v : null; });
  assert.deepEqual([d.end, d.left, d.done], [0, 0, 1]);
  assert.equal(await until(async () => (await page.locator("[data-co=live]").textContent()) === "Short break is next."), true);

  await box.getByRole("button", { name: "Skip" }).click();
  assert.equal(await text(box, ".focusPhase"), "Focus");
  await box.getByRole("button", { name: "Start" }).click();
  await box.getByRole("button", { name: "Reset" }).click();
  assert.equal(await text(box, ".focusPhase"), "Ready");
  assert.equal(await text(box, ".focusTime"), "25:00");
  d = await until(async () => { const v = await stored(w); return v && v.phase === "ready" ? v : null; });
  assert.deepEqual([d.end, d.left, d.round, d.done], [0, 0, 0, 1], "Reset keeps today's count");
  // Skip does nothing in Ready.
  await box.getByRole("button", { name: "Skip" }).click();
  assert.equal(await text(box, ".focusPhase"), "Ready");
  await page.close();
});

test("a focus phase ends, the break starts by itself and a dot appears", async () => {
  const { page, box, w, errors } = await focusPage({
    config: { auto: true },
    data: { phase: "focus", end: Date.now() + 2500, day: today(), done: 2 },
  });
  assert.equal(await box.locator(".focusDot").count(), 2);
  assert.equal(await until(async () => (await box.locator(".focusDot").count()) === 3, 6000), true);
  assert.equal(await text(box, ".focusPhase"), "Short break");
  assert.equal(await box.locator(".focusDots").getAttribute("aria-label"), "Focus sessions today: 3");
  // The data store writes half a second after a change.
  const d = await until(async () => { const v = await stored(w); return v && v.phase === "short" ? v : null; });
  assert.equal(d.phase, "short");
  assert.equal(d.round, 1);
  assert.ok(d.end > Date.now() + 4 * MIN, "the break is running");
  assert.equal(await until(async () => (await page.locator("[data-co=live]").textContent()) === "Focus done. Short break started."), true);
  assert.deepEqual(errors, []);
  await page.close();
});

test("without auto start a finished focus phase waits, showing it is done", async () => {
  const { page, box, w } = await focusPage({ data: { phase: "focus", end: Date.now() + 2000, day: today(), done: 0 } });
  assert.equal(await until(async () => (await text(box, ".focusPhase")) === "Focus done", 6000), true);
  assert.equal(await text(box, ".focusTime"), "5:00");
  assert.equal(await box.locator(".focusBtns button").first().textContent(), "Start");
  const d = await until(async () => { const v = await stored(w); return v && v.phase === "short" ? v : null; });
  assert.deepEqual([d.phase, d.end, d.done, d.fin], ["short", 0, 1, "focus"]);
  await page.close();
});

test("coming back to a tab long after the end still counts the session (the ticker sleeps in a hidden tab)", async () => {
  const { page, box, w } = await focusPage({ data: { phase: "focus", end: Date.now() + 10 * MIN, day: today(), done: 0, round: 1 } });
  // The page is already open, so this is like returning to it: not a page
  // load. Wait out the store's half second write first, so ours is not undone.
  await sleep(1200);
  await setLocal(env.sw, { widgetData: { [w.id]: { phase: "focus", end: Date.now() - 40 * MIN, day: today(), done: 0, round: 1 } } });
  assert.equal(await until(async () => (await text(box, ".focusPhase")) === "Focus done", 4000), true);
  assert.equal(await box.locator(".focusDot").count(), 1);
  const d = await until(async () => { const v = await stored(w); return v && v.fin ? v : null; });
  assert.deepEqual([d.phase, d.done, d.round], ["short", 1, 2]);
  await page.close();
});

test("a reload keeps the time, which comes from the saved end time", async () => {
  const { page, box, w } = await focusPage({ data: { phase: "focus", end: Date.now() + 12 * MIN + 30000, day: today(), done: 0 } });
  const first = seconds(await text(box, ".focusTime"));
  assert.ok(first <= 12 * 60 + 30 && first >= 12 * 60 + 25, "about 12:30 left, got " + first);
  const end = (await stored(w)).end;
  await page.reload();
  await until(() => box.locator(".focusTime").count());
  const second = seconds(await text(box, ".focusTime"));
  assert.ok(second <= first && second >= first - 5, "the reload changed nothing");
  assert.equal((await stored(w)).end, end);
  // A running timer read back from storage writes nothing more, though
  // storage hands its keys back in another order. Chrome sends no change
  // event for a write of the same value, so count the writes themselves.
  await sleep(1500);
  await inContentWorld(page, "(() => { const a = chrome.storage.local; const set = a.set.bind(a); globalThis.__writes = 0; a.set = (o) => { if (o && o.widgetData) globalThis.__writes++; return set(o); }; return 1; })()");
  await sleep(4000);
  assert.equal(await inContentWorld(page, "globalThis.__writes"), 0, "no storage writes while it runs");
  await page.close();
});

test("a phase that ended 5 minutes ago counts as done; one from 30 minutes ago resets and counts nothing", async () => {
  let opened = await focusPage({ data: { phase: "focus", end: Date.now() - 5 * MIN, day: today(), done: 0 } });
  assert.equal(await text(opened.box, ".focusPhase"), "Focus done");
  assert.equal(await opened.box.locator(".focusDot").count(), 1);
  await opened.page.close();

  opened = await focusPage({ data: { phase: "focus", end: Date.now() - 30 * MIN, day: today(), done: 0, round: 2 } });
  assert.equal(await text(opened.box, ".focusPhase"), "Ready");
  assert.equal(await text(opened.box, ".focusTime"), "25:00");
  assert.equal(await opened.box.locator(".focusDot").count(), 0);
  const d = await until(async () => { const v = await stored(opened.w); return v && v.phase === "ready" ? v : null; });
  assert.deepEqual([d.end, d.done, d.round], [0, 0, 0]);
  await opened.page.close();

  // Yesterday's count is dropped, and junk is read as Ready.
  opened = await focusPage({ data: { phase: "long", end: "soon", day: "2001-01-01", done: 7, left: -4 } });
  assert.equal(await text(opened.box, ".focusPhase"), "Ready");
  assert.equal(await opened.box.locator(".focusDot").count(), 0);
  assert.deepEqual(opened.errors, []);
  await opened.page.close();
});

test("no audio context while the chime is off; one after Start once it is on", async () => {
  const { page, box, w } = await focusPage();
  // Count AudioContexts made in Easel's own world.
  await inContentWorld(page, "(() => { const A = globalThis.AudioContext; globalThis.__made = 0; globalThis.AudioContext = function (...a) { globalThis.__made++; return new A(...a); }; return 1; })()");
  await box.getByRole("button", { name: "Start" }).click();
  await sleep(300);
  await box.getByRole("button", { name: "Pause" }).click();
  assert.equal(await inContentWorld(page, "globalThis.__made"), 0);

  // A widget with focus inside keeps its settings until focus leaves (so
  // typing is never undone), so move focus out first, as the gear form does.
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await setSettings(env.sw, { widgets: { items: [{ ...w, config: { chime: true } }] } });
  await sleep(800);
  assert.equal(await inContentWorld(page, "globalThis.__made"), 0, "turning it on makes nothing until Start");
  await box.getByRole("button", { name: "Start" }).click();
  assert.equal(await until(() => inContentWorld(page, "globalThis.__made")), 1);
  await page.close();
});

test("the widget makes no network requests and logs no console errors", async () => {
  const asked = [];
  const listen = (r) => asked.push(r.url());
  const { page, box, consoleErrors, errors } = await focusPage({ config: { chime: true } });
  await sleep(800);
  env.ctx.on("request", listen);
  for (const name of ["Start", "Pause", "Skip", "Reset", "Start"]) {
    await box.getByRole("button", { name }).click();
    await sleep(150);
  }
  await sleep(1500);
  env.ctx.off("request", listen);
  assert.deepEqual(asked, []);
  assert.deepEqual(consoleErrors, []);
  assert.deepEqual(errors, []);
  await page.close();
});

test("keyboard only: Tab to Start, Space starts and pauses, Enter resets", async () => {
  const { page, box } = await focusPage();
  const active = () => page.evaluate(() => {
    let a = document.activeElement;
    while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement;
    return a ? a.textContent : "";
  });
  let found = false;
  for (let i = 0; i < 60 && !found; i++) {
    await page.keyboard.press("Tab");
    found = (await active()) === "Start";
  }
  assert.ok(found, "Start can be reached with Tab");
  await page.keyboard.press("Space");
  assert.equal(await text(box, ".focusPhase"), "Focus");
  assert.equal(await active(), "Pause", "focus stays on the same button");
  await page.keyboard.press("Space");
  assert.equal(await active(), "Start");
  await page.keyboard.press("Tab");
  assert.equal(await active(), "Reset");
  await page.keyboard.press("Enter");
  assert.equal(await text(box, ".focusPhase"), "Ready");
  await page.keyboard.press("Tab");
  assert.equal(await active(), "Skip");
  await page.close();
});

test("safe mode and quiz pages show no timer", async () => {
  const { page, box } = await focusPage({ data: { phase: "focus", end: Date.now() + 10 * MIN, day: today(), done: 1 } });
  await setLocal(env.sw, { safeMode: true });
  assert.equal(await until(async () => (await box.count()) === 0), true);
  await setLocal(env.sw, { safeMode: false });
  await page.goto(base + "/courses/1/quizzes/2/take");
  await sleep(1500);
  assert.equal(await page.evaluate(() => Boolean(document.getElementById("coWidgetsHost"))), false);
  assert.equal(await page.locator(".focusTime").count(), 0);
  await page.close();
});

// Every style, 2 by 2 and 3 by 2, a single column on a phone width, and
// 2 by 2 on the dashboard with Canvas's side column (about 120 pixels wide,
// where Skip is left out): nothing spills out of the box and
// nothing needs a scroll bar.
for (const style of ["flat", "outlined", "raised", "glass", "gradient"]) {
  test("looks: the " + style + " style fits at 2 by 2, 3 by 2 and in one column", async () => {
    const data = { phase: "short", end: Date.now() + 3 * MIN, day: today(), done: 4, round: 1, fin: "focus" };
    for (const [cols, rows, width, path] of [[2, 2, 1280], [3, 2, 1280], [3, 3, 420], [2, 2, 1280, "/?fixture=dashboard"], [3, 3, 1280, "/?fixture=dashboard"]]) {
      const { page, box, errors } = await focusPage({ data, cols, rows, width, path, look: { style } });
      await sleep(400);
      const fit = await box.evaluate((b) => {
        const r = b.getBoundingClientRect();
        const spill = [...b.querySelectorAll(".focus *")].filter((e) => {
          const q = e.getBoundingClientRect();
          return q.width && (q.right > r.right + 0.5 || q.bottom > r.bottom + 0.5 || q.left < r.left - 0.5);
        }).length;
        const body = b.querySelector(".body");
        // The buttons sit on one row, and the time never overlaps the phase.
        const rows = new Set([...b.querySelectorAll(".focusBtns button")].filter((e) => e.offsetWidth).map((e) => Math.round(e.getBoundingClientRect().top))).size;
        const overlap = b.querySelector(".focusTime").getBoundingClientRect().bottom > b.querySelector(".focusPhase").getBoundingClientRect().top + 0.5;
        return { spill, scroll: body.scrollHeight > body.clientHeight + 1, rows, overlap };
      });
      assert.deepEqual(fit, { spill: 0, scroll: false, rows: 1, overlap: false }, style + " " + cols + "x" + rows + " at " + width + (path || ""));
      // Pause and Reset always show; Skip only where there is room.
      assert.ok(await box.getByRole("button", { name: "Pause" }).isVisible());
      assert.ok(await box.getByRole("button", { name: "Reset" }).isVisible());
      assert.ok(await box.locator(".focusTime").isVisible());
      assert.deepEqual(errors, []);
      await page.close();
    }
  });
}
