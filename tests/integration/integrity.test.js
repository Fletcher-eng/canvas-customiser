"use strict";
// The integrity gate in a browser: a course page that gains a tool launch
// frame (New Quizzes start as about:blank) is treated exactly like a quiz.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, clearLocal, getBg, waitFor } = require("../helpers/harness.js");
const { item, openPage, hasHost, until } = require("../helpers/widgets.js");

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

const state = (page) => page.evaluate(() => document.documentElement.dataset.coState || null);
const sheets = (page) => page.evaluate(() => document.adoptedStyleSheets.length);
const pets = (page) => page.locator("[data-co=pet]").count();
const dark = (page) => page.evaluate(() => document.documentElement.getAttribute("data-co-dark"));
const frameMark = (page) => page.evaluate(() => {
  const f = document.getElementById("tool_content");
  return f ? (f.getAttribute("data-co-tool") || "") + "|" + getComputedStyle(f).filter : null;
});

function everything() {
  return {
    theme: { colours: { bg: "#112233" } },
    appearance: { mode: "on" },
    widgets: { items: [item({ showOn: "everywhere" })] },
    pet: { enabled: true },
  };
}

test("a tool frame added later suspends everything, and removing it resumes", async () => {
  await setSettings(env.sw, everything());
  const { page, errors } = await openPage(env, base + "/courses/1/assignments/2?fixture=toolLaunch");
  assert.equal(await waitFor(() => state(page), "on", 3000), "on");
  assert.equal(await until(() => hasHost(page)), true);
  assert.equal(await until(() => pets(page)), 1);
  const themed = await getBg(page);
  assert.notEqual(themed, "rgb(250, 250, 250)");
  await page.evaluate(() => {
    window.__coEvents = [];
    for (const t of ["co:teardown", "co:resume"]) document.addEventListener(t, () => window.__coEvents.push(t));
  });

  await page.evaluate(() => window.insertTool("blank"));
  assert.equal(await waitFor(() => state(page), "neverTouch", 1500), "neverTouch");
  assert.equal(await waitFor(() => sheets(page), 0, 1500), 0);
  assert.equal(await waitFor(() => hasHost(page), false, 1500), false);
  assert.equal(await pets(page), 0);
  assert.equal(await dark(page), null);
  assert.equal(await getBg(page), "rgb(250, 250, 250)");
  assert.equal(await frameMark(page), "|none");
  // Nothing comes back while the frame is there, even after a settings change.
  await setSettings(env.sw, { ...everything(), pet: { enabled: true, name: "Moss" } });
  await page.waitForTimeout(800);
  assert.equal(await hasHost(page), false);
  assert.equal(await sheets(page), 0);

  await page.evaluate(() => window.removeTool());
  assert.equal(await waitFor(() => state(page), "on", 1500), "on");
  assert.equal(await waitFor(() => getBg(page), themed, 1500), themed);
  assert.equal(await until(() => hasHost(page)), true);
  assert.deepEqual(await page.evaluate(() => window.__coEvents), ["co:teardown", "co:resume"]);
  assert.deepEqual(errors, []);
  await page.close();
});

test("a page that loads with a tool frame never shows widgets, the pet or dark frames", async () => {
  await setSettings(env.sw, everything());
  const { page, errors } = await openPage(env, base + "/courses/1/assignments/2?fixture=toolLaunch&now=1");
  assert.equal(await waitFor(() => state(page), "neverTouch", 1500), "neverTouch");
  await page.waitForTimeout(1500);
  assert.equal(await hasHost(page), false);
  assert.equal(await pets(page), 0);
  assert.equal(await sheets(page), 0);
  assert.equal(await frameMark(page), "|none");
  assert.deepEqual(errors, []);
  await page.close();
});

// Review part 3 I1: shard and SIS course ids in the address.
test("a tool page on a course with a shard or SIS id is suspended too", async () => {
  await setSettings(env.sw, everything());
  for (const id of ["12~345", "sis_course_id:ABC"]) {
    const { page, errors } = await openPage(env, base + "/courses/" + id + "/assignments/6?fixture=toolLaunch&now=1");
    assert.equal(await waitFor(() => state(page), "neverTouch", 1500), "neverTouch", id);
    await page.waitForTimeout(1000);
    assert.equal(await hasHost(page), false, id);
    assert.equal(await pets(page), 0, id);
    assert.equal(await sheets(page), 0, id);
    await page.keyboard.press("Control+KeyK");
    await page.waitForTimeout(400);
    assert.equal(await page.locator("#coSearchHost").count(), 0, id);
    assert.deepEqual(errors, [], id);
    await page.close();
  }
});

test("a frame on a quiz host is never styled and suspends the course page", async () => {
  await setSettings(env.sw, everything());
  const { page } = await openPage(env, base + "/courses/1/pages/intro?fixture=toolLaunch");
  assert.equal(await waitFor(() => state(page), "on", 3000), "on");
  await page.evaluate(() => window.insertTool("quiz"));
  assert.equal(await waitFor(() => state(page), "neverTouch", 1500), "neverTouch");
  await page.waitForTimeout(500);
  assert.equal(await frameMark(page), "|none");
  assert.equal(await hasHost(page), false);
  await page.close();
});
