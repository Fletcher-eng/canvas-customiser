"use strict";
// The what if and target tool, against mock assignment groups whose
// numbers are worked out in tests/fixtures/api/groups201.json and 202.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, getLocal, clearLocal, waitFor } = require("../helpers/harness.js");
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
  await servers.setState({ coursesFixture: "gradeCourses" });
});

async function whatIfPage() {
  const w = item({ row: 0, cols: 6, rows: 10, type: "whatIf" });
  await setSettings(env.sw, { widgets: { items: [w] } });
  const opened = await openPage(env, base + "/");
  opened.w = w;
  opened.box = opened.page.locator('[data-id="' + w.id + '"]');
  await until(async () => (await opened.box.locator("select.courseSelect option").count()) > 1);
  return opened;
}

async function pick(box, courseId) {
  await box.locator("select.courseSelect").selectOption(courseId);
  await until(() => box.locator("input.score").count());
}

const text = (loc) => loc.textContent();
const paths = async () => (await servers.log()).requests.map((r) => r.path);

test("choosing a course loads only that course and typing a score moves the projection", async () => {
  const { page, box, errors } = await whatIfPage();
  assert.deepEqual([...new Set(await paths())], ["/api/v1/users/self", "/api/v1/courses"]);
  await pick(box, "201");
  const after = await paths();
  assert.equal(after.filter((p) => p.includes("assignment_groups")).length, 1);
  assert.deepEqual([...new Set(after)], ["/api/v1/users/self", "/api/v1/courses", "/api/v1/courses/201/assignment_groups"]);
  // Homework 19 / 20 = 95 at 40, Tests 95 / 100 = 95 at 60: 95.0
  assert.match(await text(box.locator(".wiNow")), /95\.0%/);
  assert.match(await text(box.locator(".wiNow")), /Canvas says 95\.0%/);
  assert.equal(await box.locator(".alert").count(), 0);
  assert.equal(await box.getByLabel("Score for Homework 1").inputValue(), "10");
  assert.equal(await box.getByLabel("Score for Test 2").inputValue(), "");
  // Test 2 at 100: Tests 195 / 200 = 97.5, so 0.4 * 95 + 0.6 * 97.5 = 96.5
  await box.getByLabel("Score for Test 2").fill("100");
  assert.match(await text(box.locator(".wiProjected")), /96\.5% A/);
  const xss = await page.evaluate(() => ({
    imgs: document.getElementById("coWidgetsHost").shadowRoot.querySelectorAll("img").length,
    pwned: window.__pwned,
  }));
  assert.deepEqual(xss, { imgs: 0, pwned: undefined });
  assert.ok(await box.getByLabel('Score for Homework <img src=x onerror="window.__pwned=1">').count());
  assert.deepEqual(errors, []);
  await page.close();
});

test("a mismatch with Canvas's own score shows a warning", async () => {
  const { page, box } = await whatIfPage();
  await pick(box, "202");
  const alert = box.locator(".alert");
  assert.equal(await alert.count(), 1);
  assert.equal(await text(alert), "Our number is 86.2 and Canvas says 87.0. Your school may use rules we do not handle.");
  assert.equal(await alert.getAttribute("role"), "alert");
  await page.close();
});

test("the target row names the needed average or says it cannot be reached", async () => {
  const { page, box } = await whatIfPage();
  await pick(box, "202");
  // (86.2 + x) / 200 = 0.9 gives x = 93.8
  await box.getByLabel("Target percent").fill("90");
  assert.equal(await text(box.locator(".wiTargetResult")), "You need an average of 93.8% on the 1 assignment still to be graded.");
  // Even 200 on the exam gives 286.2 / 200 = 143.1
  await box.getByLabel("Target percent").fill("150");
  assert.match(await text(box.locator(".wiTargetResult")), /not enough to reach 150\.0%/);
  // Target letter B uses the B cutoff of 83: (86.2 + x) / 200 = 0.83 gives 79.8
  await box.getByLabel("Target letter").selectOption("B");
  assert.equal(await text(box.locator(".wiLetterResult")), "You need an average of 79.8% on the 1 assignment still to be graded.");
  await page.close();
});

test("what ifs survive a reload, stay on this device, and Reset clears them", async () => {
  const { page, box, w } = await whatIfPage();
  await pick(box, "201");
  await box.getByLabel("Score for Test 2").fill("100");
  await box.getByLabel("Score for Homework 1").fill("5");
  const stored = await until(async () => {
    const d = ((await getLocal(env.sw, "widgetData")) || {})[w.id];
    return d && d.scores && d.scores["1202"] === 100 && d.scores["1101"] === 5 ? d : null;
  });
  assert.deepEqual(stored, { courseId: "201", scores: { 1202: 100, 1101: 5 } });
  await page.reload();
  await until(() => box.locator("input.score").count());
  assert.equal(await box.getByLabel("Score for Test 2").inputValue(), "100");
  assert.equal(await box.getByLabel("Score for Homework 1").inputValue(), "5");
  // Homework 14 / 20 = 70, Tests 97.5: 28 + 58.5 = 86.5
  assert.match(await text(box.locator(".wiProjected")), /86\.5%/);
  await box.getByRole("button", { name: "Reset what ifs" }).click();
  assert.equal(await box.getByLabel("Score for Test 2").inputValue(), "");
  assert.equal(await box.getByLabel("Score for Homework 1").inputValue(), "10");
  assert.match(await text(box.locator(".wiProjected")), /95\.0%/);
  assert.equal(await waitFor(async () => JSON.stringify(((await getLocal(env.sw, "widgetData")) || {})[w.id].scores), "{}", 3000), "{}");
  const all = await paths();
  assert.deepEqual([...new Set(all)].sort(), ["/api/v1/courses", "/api/v1/courses/201/assignment_groups", "/api/v1/users/self"]);
  assert.ok((await servers.log()).requests.every((r) => r.method === "GET"));
  assert.equal((await servers.log()).maxInFlight, 1);
  await page.close();
});
