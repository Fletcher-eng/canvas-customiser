"use strict";
// Dark mode in frames: same origin frames get their own dark sheet, known
// tool frames are inverted from outside, and quiz frames are never touched.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, clearLocal, waitFor } = require("../helpers/harness.js");
const { loadCO } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/colour.js", "core/tokens.js", "core/darkPresets.js"]);
const P = CO.darkPresets.dark;
const toRgb = (hex) => {
  const c = CO.colour.parseToRgba(hex);
  return "rgb(" + c.r + ", " + c.g + ", " + c.b + ")";
};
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

function frameStyle(page, id) {
  return page.evaluate((i) => {
    const f = document.getElementById(i);
    const d = f && f.contentDocument;
    if (!d || !d.body) return null;
    const cs = getComputedStyle(d.body);
    return cs.backgroundColor + "|" + cs.color;
  }, id);
}

function frameAttr(page, id) {
  return page.evaluate((i) => {
    const f = document.getElementById(i);
    return { tool: f.getAttribute("data-co-tool"), filter: getComputedStyle(f).filter };
  }, id);
}

async function open() {
  const page = await env.ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e));
  await page.goto(base + "/?fixture=frames");
  return { page, errors };
}

const DARK = () => toRgb(P.bg) + "|" + toRgb(P.text);

test("same origin frames turn dark, including one added later", async () => {
  await setSettings(env.sw, { appearance: { mode: "on" } });
  const { page, errors } = await open();
  assert.equal(await waitFor(() => frameStyle(page, "blankFrame"), DARK(), 3000), DARK());
  assert.equal(await waitFor(() => frameStyle(page, "srcdocFrame"), DARK(), 3000), DARK());
  assert.equal(await waitFor(() => frameStyle(page, "lateFrame"), DARK(), 4000), DARK());
  assert.deepEqual(errors, []);
  await page.close();
});

test("a tool frame is inverted, a quiz frame is not, and nothing throws", async () => {
  await setSettings(env.sw, { appearance: { mode: "on" } });
  const { page, errors } = await open();
  const tool = await waitFor(async () => (await frameAttr(page, "toolFrame")).tool, "1", 4000);
  assert.equal(tool, "1");
  assert.equal((await frameAttr(page, "toolFrame")).filter, "invert(1) hue-rotate(180deg)");
  const quiz = await frameAttr(page, "quizFrame");
  assert.equal(quiz.tool, null);
  assert.equal(quiz.filter, "none");
  assert.equal((await frameAttr(page, "crossFrame")).tool, null, "a cross origin frame that is not a tool is left alone");
  assert.equal((await frameAttr(page, "sandboxFrame")).tool, null);
  assert.deepEqual(errors, []);
  await page.close();
});

test("darken tools off leaves tool frames alone", async () => {
  await setSettings(env.sw, { appearance: { mode: "on", darkenTools: false } });
  const { page } = await open();
  assert.equal(await waitFor(() => frameStyle(page, "srcdocFrame"), DARK(), 3000), DARK());
  await page.waitForTimeout(300);
  assert.deepEqual(await frameAttr(page, "toolFrame"), { tool: null, filter: "none" });
  await page.close();
});

test("turning dark off removes every frame style and mark", async () => {
  await setSettings(env.sw, { appearance: { mode: "on" } });
  const { page, errors } = await open();
  assert.equal(await waitFor(() => frameStyle(page, "srcdocFrame"), DARK(), 3000), DARK());
  assert.equal(await waitFor(async () => (await frameAttr(page, "toolFrame")).tool, "1", 4000), "1");
  await setSettings(env.sw, { appearance: { mode: "off" } });
  const light = "rgb(255, 255, 255)|rgb(34, 34, 34)";
  assert.equal(await waitFor(() => frameStyle(page, "srcdocFrame"), light, 3000), light);
  assert.equal(await waitFor(() => frameStyle(page, "blankFrame"), light, 3000), light);
  assert.deepEqual(await frameAttr(page, "toolFrame"), { tool: null, filter: "none" });
  assert.deepEqual(errors, []);
  await page.close();
});

test("a frame that reloads is styled again", async () => {
  await setSettings(env.sw, { appearance: { mode: "on" } });
  const { page } = await open();
  assert.equal(await waitFor(() => frameStyle(page, "srcdocFrame"), DARK(), 3000), DARK());
  await page.evaluate(() => {
    document.getElementById("srcdocFrame").srcdoc = "<body style='background:#ffffff;color:#222222'>Again</body>";
  });
  await page.waitForTimeout(300);
  assert.equal(await waitFor(() => frameStyle(page, "srcdocFrame"), DARK(), 3000), DARK());
  await page.close();
});
