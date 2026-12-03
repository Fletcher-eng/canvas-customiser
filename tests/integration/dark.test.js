"use strict";
// Dark mode on a page full of hard coded light colours: the paint rules and
// the runtime pass together must leave nothing light and nothing unreadable.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, clearLocal, waitFor } = require("../helpers/harness.js");
const { loadCO } = require("../helpers/load.js");
const { until } = require("../helpers/widgets.js");

const CO = loadCO(["core/ns.js", "core/colour.js", "core/tokens.js", "core/darkPresets.js"]);
const P = CO.darkPresets.dark;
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

function rgbToHex(rgb) {
  const c = CO.colour.parseToRgba(rgb);
  return c ? "#" + [c.r, c.g, c.b].map((v) => v.toString(16).padStart(2, "0")).join("") : null;
}

async function open(url) {
  const page = await env.ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e));
  await page.goto(url);
  return { page, errors };
}

function styleOf(page, id) {
  return page.evaluate((i) => {
    const el = document.getElementById(i);
    const cs = getComputedStyle(el);
    // The colour behind text is the nearest ancestor with a solid background.
    let bgEl = el;
    let bg = cs.backgroundColor;
    while (bgEl && /rgba\(0, 0, 0, 0\)|transparent/.test(getComputedStyle(bgEl).backgroundColor)) bgEl = bgEl.parentElement;
    if (bgEl) bg = getComputedStyle(bgEl).backgroundColor;
    return { bg, ownBg: cs.backgroundColor, color: cs.color, filter: cs.filter };
  }, id);
}

function tagCount(page) {
  return page.evaluate(() => document.querySelectorAll("[data-co-s],[data-co-t],[data-co-b]").length);
}

function darkOn() {
  return setSettings(env.sw, { appearance: { mode: "on", preset: "dark" } });
}

test("hard coded light areas turn dark and stay readable", async () => {
  await darkOn();
  const { page, errors } = await open(base + "/?fixture=darkTail");
  assert.equal(await waitFor(() => page.evaluate(() => document.documentElement.dataset.coDark || null), "1"), "1");
  const surface = await waitFor(async () => rgbToHex((await styleOf(page, "whiteBox")).ownBg), P.surface, 2000);
  assert.equal(surface, P.surface);
  const react = await waitFor(async () => rgbToHex((await styleOf(page, "reactBox")).ownBg), P.surface, 2000);
  assert.equal(react, P.surface);

  for (const [id, min] of [["darkText", 7], ["reactText", 7], ["whiteBox", 7], ["mutedLine", 4.5], ["realLink", 4.5]]) {
    const s = await styleOf(page, id);
    const ratio = CO.colour.contrast(rgbToHex(s.color), rgbToHex(s.bg));
    assert.ok(ratio >= min, id + " contrast " + ratio.toFixed(2) + " (" + s.color + " on " + s.bg + ")");
  }
  const button = await styleOf(page, "blueButton");
  assert.equal(button.ownBg, "rgb(3, 116, 181)");
  assert.equal(button.color, "rgb(255, 255, 255)");
  assert.equal((await styleOf(page, "pic")).filter, "none");
  assert.equal(await page.evaluate(() => document.getElementById("avatar").className), "fs-exclude");
  assert.deepEqual(errors, []);
  await page.close();
});

test("the first pass over 3000 elements is quick, and later elements get tagged", async () => {
  await darkOn();
  const { page, errors } = await open(base + "/?fixture=darkTail");
  const done = await until(() => page.evaluate(() => document.documentElement.getAttribute("data-co-remap-done")), 3000);
  assert.ok(done !== null, "first pass finished");
  assert.ok(Number(done) < 800, "first pass took " + done + " ms");
  console.log("first pass ms " + done);
  await page.evaluate(() => {
    const box = document.getElementById("content");
    for (let i = 0; i < 200; i++) {
      const d = document.createElement("div");
      d.className = "late whiteBox";
      d.textContent = "Late " + i;
      box.appendChild(d);
    }
  });
  const tagged = await waitFor(() => page.evaluate(() =>
    [...document.querySelectorAll(".late")].every((d) => d.getAttribute("data-co-s") === "surface")), true, 3000);
  assert.equal(tagged, true);
  assert.deepEqual(errors, []);
  await page.close();
});

test("turning dark off removes every tag", async () => {
  await darkOn();
  const { page } = await open(base + "/?fixture=darkTail");
  assert.ok(await waitFor(async () => (await tagCount(page)) > 100, true, 3000));
  await setSettings(env.sw, { appearance: { mode: "off" } });
  assert.equal(await waitFor(() => tagCount(page), 0, 3000), 0);
  assert.equal(await page.evaluate(() => document.documentElement.hasAttribute("data-co-dark")), false);
  assert.equal(rgbToHex((await styleOf(page, "whiteBox")).ownBg), "#ffffff");
  await page.close();
});

test("moving to a quiz in page removes every tag and keeps them off", async () => {
  await darkOn();
  const { page, errors } = await open(base + "/?fixture=darkTail");
  assert.ok(await waitFor(async () => (await tagCount(page)) > 100, true, 3000));
  await page.evaluate(() => history.pushState({}, "", "/courses/1/quizzes/2/take"));
  assert.equal(await waitFor(() => tagCount(page), 0, 1500), 0);
  assert.equal(await page.evaluate(() => document.documentElement.hasAttribute("data-co-dark")), false);
  await page.evaluate(() => {
    const d = document.createElement("div");
    d.className = "whiteBox";
    d.textContent = "Quiz content";
    document.getElementById("content").appendChild(d);
  });
  await page.waitForTimeout(600);
  assert.equal(await tagCount(page), 0, "paused while on the quiz");
  await page.evaluate(() => history.pushState({}, "", "/"));
  assert.ok(await waitFor(async () => (await tagCount(page)) > 100, true, 3000), "back again after the quiz");
  assert.deepEqual(errors, []);
  await page.close();
});

test("a very large page switches the pass off without errors", async () => {
  await darkOn();
  const { page, errors } = await open(base + "/?fixture=darkTail&n=25000");
  const off = await waitFor(() => page.evaluate(() => document.documentElement.getAttribute("data-co-remap")), "off", 8000);
  assert.equal(off, "off");
  assert.equal(await tagCount(page), 0);
  assert.deepEqual(errors, []);
  await page.close();
});

// Review part 1 W3: later re walks used to count toward the first pass
// limit, so a long session switched the dark pass off for good.
test("many later class changes never switch the pass off", async () => {
  await darkOn();
  const { page, errors } = await open(base + "/?fixture=darkTail");
  await until(() => page.evaluate(() => document.documentElement.getAttribute("data-co-remap-done")), 3000);
  const total = await page.evaluate(() => document.body.getElementsByTagName("*").length);
  const rounds = Math.ceil(21000 / Math.max(1, total)) + 1;
  for (let i = 0; i < rounds; i++) {
    await page.evaluate((n) => document.body.classList.toggle("flip" + (n % 2)), i);
    // Wait out the per second budget so each re walk really runs.
    await page.waitForTimeout(Math.ceil(total / 1500) * 1000 + 300);
  }
  assert.equal(await page.evaluate(() => document.documentElement.getAttribute("data-co-remap")), null);
  assert.ok((await tagCount(page)) > 100);
  assert.deepEqual(errors, []);
  await page.close();
});
