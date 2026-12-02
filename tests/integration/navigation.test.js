"use strict";
// In page navigation: Canvas can change the address with history.pushState,
// which reloads no script. A quiz reached that way must still get nothing.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, clearLocal, getBg, waitFor } = require("../helpers/harness.js");
const { item, openPage, hasHost, widgetsAttr, until } = require("../helpers/widgets.js");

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

function sheets(page) {
  return page.evaluate(() => document.adoptedStyleSheets.length);
}

function state(page) {
  return page.evaluate(() => document.documentElement.dataset.coState || null);
}

function push(page, path) {
  return page.evaluate((p) => history.pushState({}, "", p), path);
}

test("moving to a quiz in page removes everything, and moving back restores it", async () => {
  const clock = item();
  await setSettings(env.sw, { theme: { colours: { bg: "#112233" } }, widgets: { items: [clock] } });
  const { page, errors } = await openPage(env, base + "/");
  assert.equal(await waitFor(() => getBg(page), "rgb(17, 34, 51)"), "rgb(17, 34, 51)");
  assert.equal(await until(() => widgetsAttr(page)), "on");
  assert.equal(await until(() => hasHost(page)), true);
  await page.evaluate(() => {
    window.__coEvents = [];
    for (const t of ["co:teardown", "co:resume"]) document.addEventListener(t, () => window.__coEvents.push(t));
  });

  await push(page, "/courses/1/quizzes/2/take");
  assert.equal(await waitFor(() => sheets(page), 0, 1500), 0);
  assert.equal(await waitFor(() => state(page), "neverTouch", 1500), "neverTouch");
  assert.equal(await waitFor(() => hasHost(page), false, 1500), false);
  assert.equal(await widgetsAttr(page), null);
  assert.equal(await getBg(page), "rgb(250, 250, 250)");

  await push(page, "/");
  assert.equal(await waitFor(() => getBg(page), "rgb(17, 34, 51)"), "rgb(17, 34, 51)");
  assert.equal(await waitFor(() => state(page), "on"), "on");
  assert.equal(await until(() => hasHost(page)), true);
  assert.equal(await widgetsAttr(page), "on");
  assert.deepEqual(await page.evaluate(() => window.__coEvents), ["co:teardown", "co:resume"]);
  assert.deepEqual(errors, []);
  await page.close();
});

test("the page mirror is not wiped by a visit to a quiz", async () => {
  await setSettings(env.sw, { theme: { colours: { bg: "#112233" } } });
  const { page } = await openPage(env, base + "/");
  assert.equal(await waitFor(() => getBg(page), "rgb(17, 34, 51)"), "rgb(17, 34, 51)");
  await push(page, "/courses/1/quizzes/2/take");
  assert.equal(await waitFor(() => state(page), "neverTouch", 1500), "neverTouch");
  const mirror = await page.evaluate(() => JSON.parse(localStorage.getItem("easelBoot")));
  assert.ok(mirror.css.includes("#112233"));
  await page.close();
});

test("widgets switched on later load when the page moves to the dashboard in page", async () => {
  const clock = item();
  await setSettings(env.sw, { widgets: { enabled: false, items: [clock] } });
  const { page, errors } = await openPage(env, base + "/profile/settings");
  assert.equal(await waitFor(() => state(page), "on"), "on");
  await page.waitForTimeout(500);
  assert.equal(await hasHost(page), false);
  await setSettings(env.sw, { widgets: { enabled: true, items: [clock] } });
  await page.waitForTimeout(500);
  assert.equal(await hasHost(page), false, "a dashboard only widget stays away from the settings page");
  await push(page, "/");
  assert.equal(await until(() => hasHost(page)), true);
  assert.equal(await widgetsAttr(page), "on");
  assert.deepEqual(errors, []);
  await page.close();
});
