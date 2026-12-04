"use strict";
// The opt in grade history and the Grade trend widget.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, setLocal, getLocal, clearLocal, waitFor } = require("../helpers/harness.js");
const { item, openPage, sleep, until } = require("../helpers/widgets.js");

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
  await servers.setState({ coursesFixture: "gradeCourses" });
});

function today() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
}

async function cardsPage(recordHistory) {
  const cards = item({ cols: 5, rows: 6, type: "courseCards" });
  await setSettings(env.sw, { widgets: { items: [cards] }, grades: { recordHistory } });
  const opened = await openPage(env, base + "/");
  opened.box = opened.page.locator('[data-id="' + cards.id + '"]');
  await until(() => opened.box.locator(".card").count());
  return opened;
}

test("with history on, the course cards save one point per graded course and no names", async () => {
  const { page } = await cardsPage(true);
  const hist = await until(() => getLocal(env.sw, "gradeHistory"));
  assert.deepEqual(hist, { 201: [{ d: today(), s: 95 }], 202: [{ d: today(), s: 87 }], 203: [{ d: today(), s: 74 }] });
  const text = JSON.stringify(hist);
  for (const name of ["Algebra", "Physics", "Spanish", "Art", "Drama"]) assert.ok(!text.includes(name), name);
  await page.reload();
  await sleep(800);
  assert.deepEqual(await getLocal(env.sw, "gradeHistory"), hist, "a reload the same day adds nothing");
  await page.close();
});

test("with history off nothing is saved", async () => {
  const { page } = await cardsPage(false);
  await sleep(800);
  assert.equal(await getLocal(env.sw, "gradeHistory"), undefined);
  await page.close();
});

function seed() {
  const hist = { 201: [], 202: [] };
  for (let i = 0; i < 5; i++) {
    const d = "2026-10-0" + (i + 1);
    hist[201].push({ d, s: 80 + i * 2 });
    if (i >= 2) hist[202].push({ d, s: 70 });
  }
  return hist;
}

async function trendPage(recordHistory) {
  const w = item({ row: 0, cols: 4, rows: 4, type: "gradeTrend" });
  await setSettings(env.sw, { widgets: { items: [w] }, grades: { recordHistory } });
  await setLocal(env.sw, { gradeHistory: seed() });
  const opened = await openPage(env, base + "/");
  opened.w = w;
  opened.box = opened.page.locator('[data-id="' + w.id + '"]');
  return opened;
}

function polyCount(box) {
  return box.locator("svg[role=img] polyline").evaluate((p) => p.getAttribute("points").trim().split(/\s+/).length).catch(() => 0);
}

test("the trend widget draws one point per day for a course or the average", async () => {
  const { page, box, errors } = await trendPage(true);
  // The history is read from storage after the course names arrive, so give
  // the data time to land before counting points.
  await until(() => box.locator("svg[role=img] polyline").count(), 10000);
  assert.equal(await waitFor(() => polyCount(box), 5, 6000), 5);
  const label = await box.locator("svg[role=img]").getAttribute("aria-label");
  // Average of all: 80, 82, (84 + 70) / 2 = 77, (86 + 70) / 2 = 78, (88 + 70) / 2 = 79
  assert.equal(label, "Average of all courses: from 80.0% on 2026-10-01 to 79.0% on 2026-10-05");
  assert.equal(await box.locator("svg[role=img] title").textContent(), label);
  assert.equal(await box.locator("svg[role=img] line.axis").count(), 2);
  await until(async () => (await box.locator("select.courseSelect option").count()) > 1);
  await box.locator("select.courseSelect").selectOption("202");
  assert.equal(await waitFor(() => polyCount(box), 3, 4000), 3);
  assert.match(await box.locator("svg[role=img]").getAttribute("aria-label"), /^Physics: from 70\.0% on 2026-10-03 to 70\.0% on 2026-10-05$/);
  // The pick is saved with the widget and comes back after a reload.
  const w = await page.evaluate(() => document.getElementById("coWidgetsHost").shadowRoot.querySelector("[data-type=gradeTrend]").dataset.id);
  assert.ok(await until(async () => (((await getLocal(env.sw, "widgetData")) || {})[w] || {}).courseId === "202"));
  await page.reload();
  assert.equal(await waitFor(() => polyCount(box), 3, 4000), 3);
  // The widget itself never asks for grades, only for course names.
  assert.deepEqual([...new Set((await servers.log()).requests.map((r) => r.path))], ["/api/v1/users/self", "/api/v1/courses"]);
  assert.deepEqual(errors, []);
  await page.close();
});

test("with history off the widget explains how to turn it on", async () => {
  const { page, box } = await trendPage(false);
  assert.equal(await waitFor(async () => (await box.textContent()).includes("Turn on grade history in settings"), true, 4000), true);
  assert.match(await box.textContent(), /It saves one percentage per course per day on this device\./);
  // The chart is the only svg image; header icons are aria hidden art.
  assert.equal(await box.locator("svg[role=img]").count(), 0);
  await page.close();
});

test("the settings switch, Delete grade history, and exports", async () => {
  await setSettings(env.sw, { grades: { recordHistory: false } });
  await setLocal(env.sw, { gradeHistory: seed() });
  const options = await env.ctx.newPage();
  await options.goto("chrome-extension://" + env.extId + "/options/options.html");
  await options.locator("#cutoffRows input").first().waitFor();
  await options.locator("#gradeHistory").check();
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).grades.recordHistory, true, 3000), true);
  const exported = await options.evaluate(() => CO.getStore().exportJson());
  assert.ok(!exported.includes("gradeHistory"));
  assert.ok(!exported.includes("2026-10-01"));
  options.once("dialog", (d) => d.accept());
  await options.getByRole("button", { name: "Delete grade history" }).click();
  assert.equal(await waitFor(() => getLocal(env.sw, "gradeHistory"), undefined, 3000), undefined);
  assert.match(await options.locator("#gradesStatus").textContent(), /deleted/);
  await options.close();
});
