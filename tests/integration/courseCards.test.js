"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, clearLocal } = require("../helpers/harness.js");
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
});

async function cardsPage(state = {}) {
  await servers.setState(state);
  const cards = item({ cols: 6, rows: 6, type: "courseCards", config: { columns: 1 } });
  await setSettings(env.sw, { widgets: { items: [cards] } });
  const opened = await openPage(env, base + "/");
  opened.box = opened.page.locator('[data-id="' + cards.id + '"]');
  return opened;
}

const apiPaths = async () => (await servers.log()).requests.map((r) => r.path);

test("shows the eligible courses with names, colours, grades and links", async () => {
  const { page, box, errors } = await cardsPage();
  assert.ok(await until(() => box.locator(".card").count()));
  const cards = await box.locator(".card").evaluateAll((els) => els.map((a) => ({
    name: a.querySelector(".cardName").textContent,
    href: a.getAttribute("href"),
    badge: a.querySelector(".badge").textContent,
    colour: getComputedStyle(a.querySelector(".swatch")).backgroundColor,
  })));
  assert.deepEqual(cards.map((c) => c.name), ["Biology", "Chem", 'History <img src=x onerror="window.__pwned=1">']);
  assert.deepEqual(cards.map((c) => c.href), ["/courses/101", "/courses/102", "/courses/103"]);
  assert.equal(cards[0].badge, "No grade");
  assert.equal(cards[1].badge, "Hidden");
  assert.equal(cards[2].badge, "77.5% C+");
  assert.equal(cards[0].colour, "rgb(224, 62, 45)");
  assert.equal(cards[2].colour, "rgb(18, 122, 27)");
  const r = await page.evaluate(() => ({
    imgs: document.getElementById("coWidgetsHost").shadowRoot.querySelectorAll("img").length,
    pwned: window.__pwned,
  }));
  assert.equal(r.imgs, 0);
  assert.equal(r.pwned, undefined);
  const log = await servers.log();
  assert.ok(log.requests.every((q) => q.method === "GET"));
  assert.ok(log.requests.every((q) => q.accept.includes("canvas-string-ids")));
  assert.deepEqual(errors, []);
  await page.close();
});

test("three pages load one request at a time", async () => {
  const { page, box } = await cardsPage({ coursePages: 3, delayMs: 100 });
  assert.equal(await until(async () => (await box.locator(".card").count()) === 3), true);
  const log = await servers.log();
  assert.equal(log.requests.filter((q) => q.path === "/api/v1/courses").length, 3);
  assert.equal(log.maxInFlight, 1);
  assert.ok(log.requests.every((q) => q.accept.includes("canvas-string-ids")));
  await page.close();
});

test("a rate limit is retried once and the cards still appear", async () => {
  const { page, box } = await cardsPage({ rateLimitNext: 1 });
  assert.equal(await until(async () => (await box.locator(".card").count()) === 3), true);
  const courseCalls = (await servers.log()).requests.filter((q) => q.path === "/api/v1/courses");
  assert.equal(courseCalls.length, 2);
  assert.equal(courseCalls[0].query, courseCalls[1].query);
  await page.close();
});

test("a second student on the same browser never sees the first one's cached courses", async () => {
  const first = await cardsPage();
  assert.ok(await until(() => first.box.locator(".card").count()));
  await first.page.close();
  // Within the cache time a different student signs in.
  const second = await cardsPage({ userId: "2", coursesFixture: "gradeCourses" });
  assert.ok(await until(async () => /Algebra/.test(await second.box.textContent())), "the new student's courses show");
  assert.doesNotMatch(await second.box.textContent(), /Biology|Chem/);
  const keys = await env.sw.evaluate(() => chrome.storage.session.get(null).then((all) => Object.keys(all)));
  assert.ok(keys.length > 0);
  // Keys carry a hash of the user, never the id itself.
  for (const k of keys) assert.doesNotMatch(k, /\/api\/v1\/users\/self$/, k);
  assert.ok(!(await env.sw.evaluate(() => chrome.storage.session.get(null).then((all) => JSON.stringify(all)))).includes("Biology"));
  assert.deepEqual(second.errors, []);
  await second.page.close();
});

test("a login page asks the student to sign in and does not keep asking", async () => {
  const { page, box, errors } = await cardsPage({ loginPage: true });
  assert.ok(await until(async () => /Sign in to Canvas/.test(await box.textContent())));
  assert.equal(await box.getByRole("button", { name: "Try again" }).count(), 1);
  const before = (await apiPaths()).length;
  await sleep(3000);
  assert.equal((await apiPaths()).length, before);
  assert.deepEqual(errors, []);
  await servers.setState({});
  await box.getByRole("button", { name: "Try again" }).click();
  assert.equal(await until(async () => (await box.locator(".card").count()) === 3), true);
  await page.close();
});
