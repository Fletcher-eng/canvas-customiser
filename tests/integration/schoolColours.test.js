"use strict";
// Stage 9A: in dark mode the main menu, its icons, the logo and primary
// buttons keep the school's own colours unless the student turns that off.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, getLocal, clearLocal, waitFor } = require("../helpers/harness.js");
const { loadCO } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/colour.js", "core/tokens.js", "core/darkPresets.js"]);
const P = CO.darkPresets.dark;
const toRgb = (hex) => {
  const c = CO.colour.parseToRgba(hex);
  return "rgb(" + c.r + ", " + c.g + ", " + c.b + ")";
};
const SCHOOL = "rgb(139, 26, 26)";
const LOGO = "rgb(90, 15, 15)";
let env;
let servers;
let slow;
let base;

test.before(async () => {
  servers = await startServers();
  slow = await startServers({ delayMs: 400 });
  env = await launch();
  base = "http://127.0.0.1:" + servers.httpPort;
});

test.after(async () => {
  await env.close();
  servers.close();
  slow.close();
});

test.beforeEach(async () => {
  await clearLocal(env.sw);
});

function look(page) {
  return page.evaluate(() => {
    const bg = (sel) => getComputedStyle(document.querySelector(sel)).backgroundColor;
    const fg = (sel) => getComputedStyle(document.querySelector(sel)).color;
    return {
      nav: bg("#header"), logo: bg(".ic-app-header__logomark-container"), navText: fg("#navText"),
      icon: getComputedStyle(document.querySelector("#menu svg")).fill,
      button: bg("#primary"), buttonText: fg("#primary"), body: bg("body"), box: bg("#whiteBox"),
      marksInNav: document.querySelectorAll("#header [data-co-s], #header [data-co-t], #header [data-co-b], #header[data-co-s], #header[data-co-t], #header[data-co-b]").length,
      marksOnButton: document.querySelectorAll("#primary[data-co-s], #primary[data-co-t], #primary[data-co-b]").length,
      remapDone: document.documentElement.hasAttribute("data-co-remap-done"),
    };
  });
}

async function openDark(url) {
  const page = await env.ctx.newPage();
  await page.goto(url);
  await waitFor(() => page.evaluate(() => document.documentElement.getAttribute("data-co-dark")), "1");
  await waitFor(async () => (await look(page)).remapDone, true, 4000);
  return page;
}

test("dark mode keeps the school's menu, logo and buttons by default", async () => {
  await setSettings(env.sw, { appearance: { mode: "on", preset: "dark" } });
  assert.equal((await getLocal(env.sw, "settings")).appearance.keepSchoolColours, true);
  const page = await openDark(base + "/?fixture=schoolBrand");
  const l = await look(page);
  assert.equal(l.nav, SCHOOL);
  assert.equal(l.logo, LOGO);
  assert.equal(l.navText, "rgb(255, 255, 255)");
  assert.equal(l.icon, "rgb(255, 255, 255)");
  assert.equal(l.button, SCHOOL);
  assert.equal(l.buttonText, "rgb(255, 255, 255)");
  assert.equal(l.marksInNav, 0);
  assert.equal(l.marksOnButton, 0);
  // The page itself is dark, and the runtime pass still darkens white boxes.
  assert.equal(l.body, toRgb(P.bg));
  assert.equal(await waitFor(async () => (await look(page)).box, toRgb(P.surface)), toRgb(P.surface));
  // Our own variable follows the school, so widgets match the menu.
  assert.equal(await page.evaluate(() => {
    const probe = document.createElement("div");
    probe.style.background = "var(--co-nav)";
    document.body.append(probe);
    const c = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return c;
  }), SCHOOL);
  await page.close();
});

test("with the switch off the menu and buttons follow the dark preset", async () => {
  await setSettings(env.sw, { appearance: { mode: "on", preset: "dark", keepSchoolColours: false } });
  const page = await openDark(base + "/?fixture=schoolBrand");
  const l = await look(page);
  assert.equal(l.nav, toRgb(P.nav));
  assert.equal(l.button, toRgb(P.button));
  assert.equal(l.navText, toRgb(P.onNav));
  assert.equal(l.body, toRgb(P.bg));
  await page.close();
});

test("the switch repaints an open tab both ways", async () => {
  await setSettings(env.sw, { appearance: { mode: "on", preset: "dark" } });
  const page = await openDark(base + "/?fixture=schoolBrand");
  assert.equal((await look(page)).nav, SCHOOL);
  await setSettings(env.sw, { appearance: { mode: "on", preset: "dark", keepSchoolColours: false } });
  assert.equal(await waitFor(async () => (await look(page)).nav, toRgb(P.nav)), toRgb(P.nav));
  await setSettings(env.sw, { appearance: { mode: "on", preset: "dark" } });
  assert.equal(await waitFor(async () => (await look(page)).nav, SCHOOL), SCHOOL);
  assert.equal(await waitFor(async () => (await look(page)).logo, LOGO), LOGO);
  await page.close();
});

test("a school with a light menu keeps it light and readable", async () => {
  await setSettings(env.sw, { appearance: { mode: "on", preset: "dark" } });
  const page = await openDark(base + "/?fixture=schoolLight");
  const l = await look(page);
  assert.equal(l.nav, "rgb(244, 244, 244)");
  assert.equal(l.logo, "rgb(238, 238, 238)");
  // The runtime pass must not turn the menu text light on a light menu.
  assert.equal(l.navText, "rgb(34, 34, 34)");
  assert.equal(l.marksInNav, 0);
  assert.equal(l.body, toRgb(P.bg));
  await page.close();
});

test("the first frames after a reload already show the school's menu", async () => {
  await setSettings(env.sw, { appearance: { mode: "on", preset: "dark" } });
  const url = "http://127.0.0.1:" + slow.httpPort + "/?fixture=schoolBrand";
  const warm = await env.ctx.newPage();
  await warm.goto(url);
  await waitFor(() => warm.evaluate(() => document.documentElement.getAttribute("data-co-dark")), "1");
  await waitFor(() => warm.evaluate(() => (localStorage.getItem("easelBoot") || "").includes("color-scheme:dark")), true);
  // The mirror holds the same css the normal path paints.
  const mirrored = await warm.evaluate(() => JSON.parse(localStorage.getItem("easelBoot")).css);
  assert.ok(mirrored.includes("--co-nav:var(--ic-brand-global-nav-bgd,"), "mirror keeps the brand variable");
  assert.ok(!/#header\.ic-app-header[^{]*\{background-color/.test(mirrored), "mirror never paints the menu");
  await warm.close();
  for (let i = 0; i < 3; i++) {
    const page = await env.ctx.newPage();
    await page.addInitScript(() => {
      window.__frames = [];
      const step = () => {
        const h = document.getElementById("header");
        if (h && document.body) {
          window.__frames.push({ nav: getComputedStyle(h).backgroundColor, body: getComputedStyle(document.body).backgroundColor });
        }
        if (window.__frames.length < 40) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    await page.goto(url);
    await page.waitForFunction(() => window.__frames.length >= 40, null, { timeout: 5000 });
    const frames = await page.evaluate(() => window.__frames);
    for (const f of frames) {
      assert.equal(f.nav, SCHOOL, "a frame showed the menu as " + f.nav);
      assert.equal(f.body, toRgb(P.bg), "a frame showed the page as " + f.body);
    }
    await page.close();
  }
});

test("the options switch is on by default and saves", async () => {
  await setSettings(env.sw, { appearance: { mode: "on" } });
  const options = await env.ctx.newPage();
  await options.goto("chrome-extension://" + env.extId + "/options/options.html");
  const box = options.getByLabel("Keep my school's colours on the main menu and buttons");
  await waitFor(() => box.isChecked(), true);
  assert.equal(await box.isChecked(), true);
  assert.equal(await box.getAttribute("aria-describedby"), "appearanceSchoolHelp");
  await box.focus();
  await options.keyboard.press("Space");
  const saved = await waitFor(async () => (await getLocal(env.sw, "settings")).appearance.keepSchoolColours, false, 3000);
  assert.equal(saved, false);
  await options.close();
});
