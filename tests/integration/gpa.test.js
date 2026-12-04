"use strict";
// The GPA widget and the Grades settings, against mock courses whose
// numbers are worked out by hand in the comments.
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

async function gpaPage(config = {}, patch = {}) {
  const w = item({ row: 0, cols: 5, rows: 6, type: "gpa", config });
  await setSettings(env.sw, { widgets: { items: [w] }, ...patch });
  const opened = await openPage(env, base + "/");
  opened.box = opened.page.locator('[data-id="' + w.id + '"]');
  await until(() => opened.box.locator(".gpaValue").count());
  return opened;
}

// The number counts up the first time it shows; read it once it has landed.
const gpaText = async (box) => {
  await box.locator(".gpaValue:not(.counting)").waitFor();
  return box.locator(".gpaValue").textContent();
};

test("the GPA uses Canvas scores, skips hidden and missing grades, and makes one request", async () => {
  const { page, box, errors } = await gpaPage();
  // Algebra 95 is A 4.0, Physics 87 is B+ 3.3, Spanish 74 is C 2.0: 9.3 / 3 = 3.10
  assert.equal(await gpaText(box), "3.10");
  const rows = await box.locator("tr").evaluateAll((trs) => trs.map((tr) => [...tr.children].map((td) => td.textContent)));
  assert.deepEqual(rows, [
    ["Algebra", "95.0%", "A", "4.00"],
    ["Art", "No grade"],
    ["Drama", "No grade"],
    ["Physics", "87.0%", "B+", "3.30"],
    ["Spanish <b>2</b>", "74.0%", "C", "2.00"],
  ]);
  assert.match(await box.locator(".gpaCredits").textContent(), /^3 credits, 4\.0 scale$/);
  const log = await servers.log();
  assert.deepEqual([...new Set(log.requests.map((r) => r.path))], ["/api/v1/users/self", "/api/v1/courses"]);
  assert.equal(log.maxInFlight, 1);
  assert.ok(log.requests.every((r) => r.method === "GET"));
  assert.equal(await page.evaluate(() => document.getElementById("coWidgetsHost").shadowRoot.querySelectorAll("b").length), 0);
  assert.deepEqual(errors, []);
  await page.close();
});

test("each scale gives its own GPA", async () => {
  // 4.33 scale: (4 + 3.33 + 2) / 3 = 3.11. 5 point: (5 + 4 + 3) / 3 = 4.00
  for (const [scale, want] of [["plusminus433", "3.11"], ["five", "4.00"], ["standard4", "3.10"]]) {
    const { page, box } = await gpaPage({ scale });
    assert.equal(await gpaText(box), want, scale);
    await page.close();
  }
  // Custom points from settings: A 5, B+ 3.5, C 1 gives 9.5 / 3 = 3.17
  const custom = { "A+": 5, A: 5, "A-": 4, "B+": 3.5, B: 3, "B-": 2.7, "C+": 2.3, C: 1, "C-": 1, "D+": 1, D: 1, "D-": 1, F: 0 };
  const { page, box } = await gpaPage({}, { grades: { scale: "custom", customPoints: custom } });
  assert.equal(await gpaText(box), "3.17");
  await page.close();
});

test("honors adds 0.5 and credits weight the average", async () => {
  // (4.5 + 3.3 + 2) / 3 = 3.27
  let opened = await gpaPage({}, { grades: { courseOverrides: { 201: { credits: 1, kind: "honors" } } } });
  assert.equal(await gpaText(opened.box), "3.27");
  await opened.page.close();
  // AP Physics with 2 credits: (4 + 4.3 * 2 + 2) / 4 = 3.65
  opened = await gpaPage({}, { grades: { courseOverrides: { 202: { credits: 2, kind: "ap" } } } });
  assert.equal(await gpaText(opened.box), "3.65");
  await opened.page.close();
});

test("the final grade type uses Canvas's final scores", async () => {
  // 90 A- 3.7, 80 B- 2.7, 70 C- 1.7: 8.1 / 3 = 2.70
  const { page, box } = await gpaPage({ gradeType: "final" });
  assert.equal(await gpaText(box), "2.70");
  await page.close();
});

test("changing the scale and cutoffs in settings changes the widget live", async () => {
  const { page, box } = await gpaPage();
  assert.equal(await gpaText(box), "3.10");
  const options = await env.ctx.newPage();
  await options.goto("chrome-extension://" + env.extId + "/options/options.html");
  await options.locator("#cutoffRows input").first().waitFor();
  await options.selectOption("#gradeScale", "five");
  assert.equal(await waitFor(() => gpaText(box), "4.00", 4000), "4.00");
  assert.equal((await getLocal(env.sw, "settings")).grades.scale, "five");
  assert.equal(await options.locator("#customPointsBox").isHidden(), true);

  // Out of order cutoffs are refused with a message and nothing is saved.
  await options.locator("#cutoff_B").fill("99");
  await options.locator("#cutoff_B").dispatchEvent("change");
  assert.match(await options.locator("#cutoffNote").textContent(), /not higher than the letter above/);
  assert.equal((await getLocal(env.sw, "settings")).grades.cutoffs.B, 83);

  // Moving the A cutoff above 95 turns Algebra into an A minus (5 point: still 5).
  await options.selectOption("#gradeScale", "standard4");
  await options.locator("#cutoff_B").fill("83");
  await options.locator("#cutoff_Aplus").fill("99");
  await options.locator("#cutoff_Aplus").dispatchEvent("change");
  await options.locator("#cutoff_A").fill("96");
  await options.locator("#cutoff_A").dispatchEvent("change");
  // A minus 3.7, B+ 3.3, C 2.0: 9.0 / 3 = 3.00
  assert.equal(await waitFor(() => gpaText(box), "3.00", 4000), "3.00");

  // Course names come from the course list the Canvas tab cached.
  assert.equal(await until(() => options.locator('#courseOverrideRows tr[data-course="201"]').count()), 1);
  await options.reload();
  await options.locator('#courseOverrideRows tr[data-course="201"]').waitFor();
  assert.equal(await options.locator('#courseOverrideRows tr[data-course="201"] th').textContent(), "Algebra");
  await options.selectOption("#kind_201", "honors");
  await options.selectOption("#credits_201", "2");
  const o = await waitFor(async () => JSON.stringify((await getLocal(env.sw, "settings")).grades.courseOverrides["201"]), JSON.stringify({ credits: 2, kind: "honors" }), 4000);
  assert.equal(o, JSON.stringify({ credits: 2, kind: "honors" }));

  await options.getByRole("button", { name: "Reset grade settings" }).click();
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).grades.cutoffs.A, 93, 4000), 93);
  assert.equal(await waitFor(() => gpaText(box), "3.10", 4000), "3.10");
  await options.close();
  await page.close();
});
