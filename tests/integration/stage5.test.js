"use strict";
// Whole stage checks: every Stage 5 switch on at once, then off again, on
// the dashboard and on a course page, plus the per setting resets in the
// settings page.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, getLocal, clearLocal, waitFor } = require("../helpers/harness.js");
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
  await servers.setState({});
});

// The styles the stage's rules can change, read in one go so the baseline
// and the after state are compared as a whole.
function snapshot(page) {
  return page.evaluate(() => {
    const read = (sel, props) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const cs = getComputedStyle(el);
      return props.map((p) => cs[p]).join(" | ");
    };
    return {
      header: read("#header", ["display", "width"]),
      menuText: read("#menu .menu-item__text", ["display"]),
      logo: read(".ic-app-header__logomark-container", ["display"]),
      leftSide: read("#left-side", ["display"]),
      right: read("#right-side-wrapper", ["display"]),
      crumbs: read("#breadcrumbs", ["display"]),
      wrapper: read("#wrapper", ["marginLeft", "maxWidth"]),
      content: read("#content", ["paddingTop", "paddingLeft", "lineHeight", "filter"]),
      avatar: read(".ic-avatar", ["filter"]),
      body: read("body", ["backgroundColor", "color"]),
      layoutAttr: document.documentElement.getAttribute("data-co-layout"),
      privacyAttr: document.documentElement.getAttribute("data-co-privacy"),
      darkAttr: document.documentElement.getAttribute("data-co-dark"),
    };
  });
}

// Storage hands objects back with their keys sorted, so compare sorted.
function canon(v) {
  if (Array.isArray(v)) return "[" + v.map(canon).join(",") + "]";
  if (v && typeof v === "object") return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}";
  return JSON.stringify(v);
}

function inView(locator) {
  return locator.evaluate((b) => {
    const r = b.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
  });
}

const ALL_ON = {
  layout: { minimalNav: true, focusMode: true, compact: true, backToTop: true },
  privacy: { enabled: true },
  appearance: { mode: "on", preset: "dark" },
};

async function setOn(on, widgets) {
  const s = await getLocal(env.sw, "settings");
  Object.assign(s.layout, on ? ALL_ON.layout : { minimalNav: false, focusMode: false, compact: false });
  s.privacy.enabled = on;
  s.appearance.mode = on ? "on" : "off";
  s.widgets = widgets;
  await env.sw.evaluate((v) => chrome.storage.local.set({ settings: v }), s);
}

for (const [name, path] of [["the dashboard", "/?fixture=canvasLayout"], ["a course page", "/courses/101?fixture=canvasLayout"]]) {
  test("everything on together works on " + name + ", and off returns to the start", async () => {
    // A widget shown everywhere, so the dock is on both pages.
    const clock = item({ type: "clock", showOn: "everywhere" });
    const base0 = await setSettings(env.sw, { widgets: { enabled: true, items: [clock] } });
    const { page, errors } = await openPage(env, base + path);
    await until(() => page.evaluate(() => document.documentElement.dataset.coState === "on"));
    await until(() => page.locator("[data-co=dock]").isVisible(), 6000);
    await sleep(400);
    const before = await snapshot(page);

    await setOn(true, base0.widgets);
    assert.equal(await waitFor(async () => (await snapshot(page)).header.startsWith("none"), true), true);
    assert.equal(await waitFor(async () => (await snapshot(page)).darkAttr, "1"), "1");
    const on = await snapshot(page);
    assert.equal(on.privacyAttr, "1");
    assert.match(on.layoutAttr, /minimalNav/);
    assert.match(on.layoutAttr, /focus/);
    assert.match(on.layoutAttr, /compact/);
    assert.notEqual(on.content, before.content);

    const exit = page.locator("#coFocusExitHost").locator("[data-co=focusExit]");
    assert.equal(await until(() => exit.isVisible()), true);
    assert.equal(await inView(exit), true);
    const dock = page.locator("[data-co=dock]");
    assert.equal(await dock.isVisible(), true);
    assert.equal(await inView(dock), true);

    await page.locator("#content").click({ position: { x: 5, y: 5 } });
    await page.keyboard.press("Control+KeyK");
    const box = page.locator("#coSearchHost").locator("input[role=combobox]");
    assert.equal(await until(() => box.isVisible(), 6000), true);
    await page.keyboard.press("Escape");
    assert.equal(await waitFor(() => box.isVisible(), false), false);

    await setOn(false, base0.widgets);
    assert.equal(await waitFor(async () => JSON.stringify(await snapshot(page)), JSON.stringify(before), 4000), JSON.stringify(before));
    assert.deepEqual(errors, []);
    await page.close();
  });
}

test("each Stage 5 setting has its own working reset in settings", async () => {
  await setSettings(env.sw, {
    layout: { minimalNav: true, hideLogo: true, compact: true, backToTop: false },
    privacy: { enabled: true, blurNames: false, blurAmount: 12 },
    shortcuts: { search: "Alt+K", privacy: "", top: "Alt+T" },
    bookmarks: [{ id: "abcd1234", title: "Library", url: "https://library.example.edu/" }],
    pet: { enabled: true },
  });
  const defaults = await env.sw.evaluate(() => CO.schema.defaults());
  const opts = await env.ctx.newPage();
  opts.on("dialog", (d) => d.accept());
  await opts.goto("chrome-extension://" + env.extId + "/options/options.html");
  const sections = ["layout", "privacy", "shortcuts", "bookmarks"];
  const buttons = { layout: "Reset layout", privacy: "Reset privacy", shortcuts: "Reset shortcuts", bookmarks: "Reset bookmarks" };
  for (let i = 0; i < sections.length; i++) {
    const key = sections[i];
    await opts.getByRole("button", { name: buttons[key] }).click();
    const want = canon(defaults[key]);
    assert.equal(await waitFor(async () => canon((await getLocal(env.sw, "settings"))[key]), want), want, key);
    // The sections not yet reset keep their values: a reset is per setting.
    const s = await getLocal(env.sw, "settings");
    for (const later of sections.slice(i + 1)) assert.notEqual(canon(s[later]), canon(defaults[later]), later);
    assert.equal(s.pet.enabled, true);
  }
  assert.equal(await opts.getByRole("switch", { name: "Hide the school logo" }).isChecked(), false);
  assert.equal(await opts.getByRole("switch", { name: "Back to top button" }).isChecked(), true);
  assert.equal(await opts.locator("#shortcut_search").inputValue(), "Ctrl+K");
  await opts.close();
});
