"use strict";
// Stage 12 in the browser: the concentric class progress rings, the theme
// gallery and the in page Customise panel with its security checks.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, clearLocal, waitFor } = require("../helpers/harness.js");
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
  await servers.setState({});
});

const RINGS = { progress: "on", timeframe: "2weeks", shape: "rings" };

async function todoPage(config = {}, extra = {}, opts = {}) {
  const todo = item({ row: 0, cols: opts.cols || 5, rows: 10, type: "todo", rail: opts.rail === true, config });
  await setSettings(env.sw, { ...extra, widgets: { ...(extra.widgets || {}), items: [todo] } });
  const opened = await openPage(env, base + "/", opts);
  opened.box = opened.page.locator('[data-id="' + todo.id + '"]');
  await until(() => opened.box.locator(".todoRow").count());
  return opened;
}

test("rings: one donut, a ring per class, the total in the middle, and a legend that filters", async () => {
  const { page, box, errors } = await todoPage(RINGS);
  await until(() => box.locator(".pDonut").count());
  assert.equal(await box.locator(".pDonut .pFill").count(), 3, "three classes, three rings");
  const middle = await box.locator(".pDonut text").allTextContents();
  assert.deepEqual(middle, ["16%", "1 of 6"]);
  const wrap = box.locator(".pDonutWrap");
  assert.equal(await wrap.getAttribute("role"), "img");
  assert.match(await wrap.getAttribute("aria-label"), /^Class progress rings, outside in\. 16% done in the next 2 weeks, 1 of 6\. Biology 0 of 2, Chemistry 2 0 of 2, History .* 1 of 2\.$/);
  // Every ring starts at 12 o'clock.
  const turns = await box.locator(".pDonut .pFill").evaluateAll((els) => els.map((e) => e.getAttribute("transform")));
  for (const t of turns) assert.match(t, /^rotate\(-90 /);
  // The legend: the same class buttons, one tab stop each, "n of m".
  const legend = box.locator(".progList[data-shape=rings] button.prog");
  assert.equal(await legend.count(), 3);
  assert.deepEqual(await legend.locator(".progNum").allTextContents(), ["0 of 2", "0 of 2", "1 of 2"]);
  assert.match(await legend.nth(0).getAttribute("aria-label"), /^Biology: 0 of 2 done in the next 2 weeks, 1 missing$/);
  await legend.nth(1).click();
  assert.equal(await legend.nth(1).getAttribute("aria-pressed"), "true");
  assert.deepEqual((await box.locator(".todoTitle").allTextContents()).sort(), ["Atoms quiz", "Lab safety talk"]);
  // A tick fills the ring a little more.
  await box.getByRole("checkbox", { name: "Done: Atoms quiz" }).click();
  assert.equal(await waitFor(() => box.locator(".pDonut text").first().textContent(), "33%"), "33%");
  assert.equal(await page.evaluate(() => window.__pwned), undefined);
  assert.deepEqual(errors, []);
  await page.close();
});

test("rings: the donut scales from a 200 pixel rail to a wide widget and stays inside the box", async () => {
  for (const [railWidth, w] of [[200, 1280], [240, 1280], [420, 1400]]) {
    const { page, box } = await todoPage(RINGS, { widgets: { railWidth } }, { rail: true, width: w, height: 900, cols: 4 });
    await until(() => box.locator(".pDonut").count());
    const sizes = await box.evaluate((el) => {
      const d = el.querySelector(".pDonut").getBoundingClientRect();
      const b = el.getBoundingClientRect();
      const legend = [...el.querySelectorAll(".progList .prog")].map((x) => x.getBoundingClientRect());
      return { d: d.width, h: d.height, left: d.left - b.left, right: b.right - d.right, legendInside: legend.every((r) => r.left >= b.left - 0.5 && r.right <= b.right + 0.5) };
    });
    assert.ok(sizes.d >= 70 && sizes.d <= 130, railWidth + ": " + JSON.stringify(sizes));
    assert.ok(Math.abs(sizes.d - sizes.h) < 1, "a circle");
    assert.ok(sizes.left > 0 && sizes.right > 0, "inside the box");
    assert.ok(sizes.legendInside, "the legend wraps inside the box");
    await page.close();
  }
});

test("rings: Vivid uses them by default, Calm keeps class progress off, and privacy mode does not blur counts", async () => {
  const vivid = await todoPage({ timeframe: "2weeks" }, { widgets: { look: { name: "vivid" } } });
  assert.ok(await until(() => vivid.box.locator(".pDonut").count()));
  await vivid.page.close();
  const calm = await todoPage({}, { widgets: { look: { name: "calm" } } });
  await calm.page.waitForTimeout(400);
  assert.equal(await calm.box.locator(".pDonut").count(), 0);
  await calm.page.close();
  const priv = await todoPage(RINGS, { privacy: { enabled: true, blurGrades: true } });
  await until(() => priv.box.locator(".pDonut").count());
  const filter = await priv.box.locator(".pDonutWrap").evaluate((el) => getComputedStyle(el).filter);
  assert.equal(filter, "none");
  await priv.page.close();
});

test("rings: they fill with a short glide when motion allows, and never under reduced motion", async () => {
  const vivid = { widgets: { look: { name: "vivid", progress: true } } };
  const moving = await todoPage(RINGS, vivid);
  await until(() => moving.box.locator(".pDonut .pFill").count());
  const t1 = await moving.box.locator(".pDonut .pFill").first().evaluate((el) => getComputedStyle(el).transitionDuration);
  assert.notEqual(t1, "0s");
  await moving.page.close();
  const still = await todoPage(RINGS, vivid, { reducedMotion: "reduce" });
  await until(() => still.box.locator(".pDonut .pFill").count());
  const t2 = await still.box.locator(".pDonut .pFill").first().evaluate((el) => getComputedStyle(el).transitionDuration);
  assert.equal(t2, "0s");
  await still.page.close();
});

// The Customise panel.
const CLOCK = () => ({ widgets: { items: [item({ type: "clock" })] } });
const panel = (page) => page.evaluate(() => {
  const h = document.querySelector("[data-co-test=customise]");
  const r = h && h.shadowRoot;
  if (!r) return null;
  const f = r.querySelector("iframe");
  const m = r.querySelector(".msg");
  return {
    open: true, away: r.querySelector(".drawer").classList.contains("away"), tab: !r.querySelector(".tab").hidden,
    frame: f ? f.src : null, shown: f ? f.style.visibility : null, msg: m.hidden ? "" : m.textContent,
    role: r.querySelector(".drawer").getAttribute("role"), label: r.querySelector(".drawer").getAttribute("aria-label"),
  };
});
const settingsFrame = (page) => page.frames().find((f) => /options\/embed\.html\?nonce=/.test(f.url()));

// The fallback window: a new page on the settings page with no nonce.
function settingsWindow(ms) {
  return until(() => env.ctx.pages().find((p) => /\/options\/options\.html$/.test(p.url())), ms);
}

async function openFromDock(page) {
  await page.locator("[data-co=customise]").click();
  await until(async () => { const p = await panel(page); return p && p.shown === "visible"; }, 5000);
  return settingsFrame(page);
}

// What the toolbar popup's Customise Canvas button sends, for a named tab.
async function openFromPopup(urlPart) {
  const popup = await env.ctx.newPage();
  await popup.goto("chrome-extension://" + env.extId + "/popup/popup.html");
  const reply = await popup.evaluate(async (part) => {
    const tabs = await chrome.tabs.query({});
    const tab = tabs.find((t) => t.url && t.url.includes(part));
    return chrome.runtime.sendMessage({ type: "customise:open", tabId: tab ? tab.id : -1 });
  }, urlPart);
  await popup.close();
  return reply;
}

test("Customise opens over Canvas from the dock, switches tabs, repaints Canvas live, hides to preview and closes with Escape", async () => {
  await setSettings(env.sw, CLOCK());
  const { page, errors } = await openPage(env, base + "/");
  assert.equal(await page.locator("[data-co=edit]").textContent(), "Edit widgets");
  const frame = await openFromDock(page);
  assert.ok(frame, "the settings page is in the drawer");
  const p = await panel(page);
  assert.equal(p.role, "dialog");
  assert.equal(p.label, "Customise Canvas");
  // Focus moved into the drawer.
  assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.dataset.coTest), "customise");
  // Six tabs from the page's own sections; only the chosen tab shows.
  const tabs = frame.getByRole("tab");
  assert.deepEqual(await tabs.allTextContents(), ["Themes", "Look", "Widgets", "Layout", "Courses", "Other"]);
  // The page title is kept for screen readers only.
  assert.ok((await frame.locator("h1").boundingBox()).width <= 1);
  assert.equal(await frame.locator("#themesHeading").isVisible(), true);
  assert.equal(await frame.locator("#widgetLookHeading").isVisible(), false);
  await tabs.nth(1).click();
  assert.equal(await frame.locator("#widgetLookHeading").isVisible(), true);
  assert.equal(await frame.locator("#themesHeading").isVisible(), false);
  assert.equal(await frame.locator("#widgetsEnabled").isVisible(), false);
  // Arrow keys move between tabs.
  await frame.getByRole("tab", { name: "Look" }).press("ArrowRight");
  assert.equal(await frame.getByRole("tab", { name: "Widgets" }).getAttribute("aria-selected"), "true");
  assert.equal(await frame.locator("#widgetsEnabled").isVisible(), true);
  await frame.getByRole("tab", { name: "Other" }).click();
  assert.equal(await frame.locator("#bookmarksHeading").isVisible(), true);
  // A theme picked in the drawer paints Canvas behind it at once.
  await frame.getByRole("tab", { name: "Themes" }).click();
  await frame.getByRole("button", { name: "Use Midnight" }).click();
  assert.equal(await waitFor(() => page.evaluate(() => getComputedStyle(document.body).backgroundColor), "rgb(13, 27, 42)"), "rgb(13, 27, 42)");
  // Hide to preview leaves a thin tab, and the tab brings it back.
  const root = (sel) => page.locator("[data-co-test=customise]").locator(sel);
  await root("button.peek").click();
  assert.deepEqual([(await panel(page)).away, (await panel(page)).tab], [true, true]);
  await root("button.tab").click();
  assert.deepEqual([(await panel(page)).away, (await panel(page)).tab], [false, false]);
  // Escape inside the settings closes the drawer and focus goes back to the dock.
  // Pressed through the page keyboard: the frame is gone once the key lands,
  // and a press on an element in a removed frame never reports done.
  await frame.getByRole("tab", { name: "Themes" }).focus();
  await page.keyboard.press("Escape");
  assert.equal(await waitFor(() => panel(page), null), null);
  assert.equal(await page.evaluate(() => {
    const h = document.getElementById("coWidgetsHost");
    const a = h.shadowRoot.activeElement;
    return a && a.dataset.co;
  }), "customise");
  assert.deepEqual(errors, []);
  await page.close();
});

test("Customise opens from the popup on a page that is not the dashboard, and Escape on the drawer closes it", async () => {
  await setSettings(env.sw, {});
  const { page } = await openPage(env, base + "/courses/1/assignments/2");
  await page.waitForFunction(() => document.documentElement.dataset.coState === "on");
  const r = await openFromPopup("/courses/1/assignments/2");
  assert.equal(r.ok, true, JSON.stringify(r));
  await until(async () => { const p = await panel(page); return p && p.shown === "visible"; }, 5000);
  await page.locator("[data-co-test=customise]").locator("button.close").focus();
  await page.keyboard.press("Escape");
  assert.equal(await waitFor(() => panel(page), null), null);
  await page.close();
});

test("the panel never exists on a quiz page, in a tool page, after safe mode or after teardown", async () => {
  await setSettings(env.sw, CLOCK());
  // A quiz page has no Easel at all, so the popup is refused.
  const quiz = await openPage(env, base + "/courses/1/quizzes/2/take");
  const q = await openFromPopup("/quizzes/2/take");
  assert.equal(q.ok, false);
  assert.equal(await panel(quiz.page), null);
  await quiz.page.close();
  // A page with a tool frame is suspended, so the module refuses to open.
  const tool = await openPage(env, base + "/courses/1/assignments/2?fixture=toolLaunch");
  await tool.page.waitForTimeout(600);
  await tool.page.evaluate(() => window.insertTool("blank"));
  await waitFor(() => tool.page.evaluate(() => document.documentElement.dataset.coState), "neverTouch");
  const t = await openFromPopup("fixture=toolLaunch");
  assert.equal(t.ok, false);
  assert.equal(await panel(tool.page), null);
  // Open first, then a tool frame arrives: teardown removes the drawer.
  await tool.page.evaluate(() => window.removeTool());
  await waitFor(() => tool.page.evaluate(() => document.documentElement.dataset.coState), "on");
  assert.equal((await openFromPopup("fixture=toolLaunch")).ok, true);
  assert.ok(await until(() => panel(tool.page)));
  await tool.page.evaluate(() => window.insertTool("quiz"));
  assert.equal(await waitFor(() => panel(tool.page), null), null);
  await tool.page.close();
  // Safe mode closes it.
  const { page } = await openPage(env, base + "/");
  await openFromDock(page);
  await env.sw.evaluate(() => chrome.storage.local.set({ safeMode: true }));
  assert.equal(await waitFor(() => panel(page), null), null);
  await page.close();
});

// The panel page (embed.html) is the only page a website may load from
// Easel, and the real settings page is not web accessible at all.
const panelUrl = () => "chrome-extension://" + env.extId + "/options/embed.html";
const settingsUrl = () => "chrome-extension://" + env.extId + "/options/options.html";

// What a loaded Easel page holds: nothing at all unless it is the panel.
const inside = (f) => f.evaluate(() => ({
  embed: document.documentElement.classList.contains("embed"), shown: document.documentElement.style.display !== "none",
  ran: typeof (globalThis.CO && globalThis.CO.getStore), cards: document.querySelectorAll("#stockThemes li").length,
})).catch(() => "unreachable");

test("a page that frames the panel page without a nonce, or with a used one, or frames the settings page itself, gets nothing", async () => {
  await setSettings(env.sw, CLOCK());
  const { page } = await openPage(env, base + "/");
  const frame = await openFromDock(page);
  const used = settingsFrame(page).url();
  const hostile = (src) => page.evaluate((s) => new Promise((resolve) => {
    const f = document.createElement("iframe");
    f.src = s;
    f.onload = () => resolve(true);
    setTimeout(() => resolve(false), 2000);
    document.body.appendChild(f);
  }), src);
  for (const url of [panelUrl(), panelUrl() + "?nonce=" + "A".repeat(32), used]) {
    await hostile(url);
    await page.waitForTimeout(600);
    const f = page.frames().find((x) => x.url() === url && x !== frame && x.parentFrame() === page.mainFrame());
    assert.ok(f, url);
    assert.deepEqual(await inside(f), { embed: false, shown: false, ran: "undefined", cards: 0 }, url);
  }
  // The settings page is refused outright: nothing of it runs in the page.
  for (const url of [settingsUrl(), settingsUrl() + "?embed=1"]) {
    await hostile(url);
    await page.waitForTimeout(400);
    for (const f of page.frames().filter((x) => x.url().startsWith(settingsUrl()) && x !== frame)) {
      assert.equal((await inside(f)).ran === "function", false, url);
    }
  }
  // The real panel kept working.
  assert.equal(await frame.locator("#themesHeading").isVisible(), true);
  await page.close();
});

test("a page that opens the panel page or the settings page in a window of its own gets nothing to click", async () => {
  await setSettings(env.sw, CLOCK());
  const { page } = await openPage(env, base + "/");
  const frame = await openFromDock(page);
  const used = settingsFrame(page).url();
  const targets = [
    [panelUrl() + "?nonce=" + "C".repeat(32), ""], [used, ""], [used, "noopener"],
    [settingsUrl(), ""], [settingsUrl(), "noopener"],
  ];
  for (const [url, features] of targets) {
    const before = new Set(env.ctx.pages());
    await page.evaluate(([u, f]) => { window.open(u, "_blank", f); }, [url, features]);
    const win = await until(() => env.ctx.pages().find((p) => !before.has(p)), 3000);
    if (!win) continue;
    await win.waitForLoadState().catch(() => {});
    await win.waitForTimeout(500);
    const got = await inside(win.mainFrame());
    // Refused outright (Chrome's error page), or loaded and blank.
    const refused = got === "unreachable" || win.url().startsWith("chrome-error:");
    assert.ok(refused || (got.ran === "undefined" && !got.shown && got.cards === 0), url + " " + features + " " + JSON.stringify(got) + " " + win.url());
    await win.close();
  }
  assert.equal(await frame.locator("#themesHeading").isVisible(), true);
  await page.close();
});

test("a hostile page posting fake messages, or moving the frame, changes nothing", async () => {
  await setSettings(env.sw, CLOCK());
  const { page } = await openPage(env, base + "/");
  const frame = await openFromDock(page);
  const before = JSON.stringify(await env.sw.evaluate(() => chrome.storage.local.get("settings")));
  await page.evaluate(() => {
    for (const type of ["close", "ready", "size", "setSettings"]) {
      window.postMessage({ easel: "customise", type }, "*");
      for (let i = 0; i < window.frames.length; i++) window.frames[i].postMessage({ easel: "customise", type, settings: { widgets: { enabled: false } } }, "*");
    }
  });
  await page.waitForTimeout(500);
  assert.ok(await panel(page), "a forged close from the page does not close the drawer");
  assert.equal(JSON.stringify(await env.sw.evaluate(() => chrome.storage.local.get("settings"))), before);
  assert.equal(await frame.locator("#themesHeading").isVisible(), true);
  // The frame sits in a closed shadow root, so the page cannot even find
  // it among its own frames to move it elsewhere.
  assert.equal(await page.evaluate(() => window.frames.length), 0);
  await page.close();
});

test("a page whose policy allows no frames still shows the settings frame, because Chrome lets the extension's own frame through", async () => {
  await setSettings(env.sw, {});
  const { page } = await openPage(env, base + "/courses/1?fixture=frameBlocked");
  await page.waitForFunction(() => document.documentElement.dataset.coState === "on");
  assert.equal((await openFromPopup("fixture=frameBlocked")).ok, true);
  assert.ok(await until(async () => { const p = await panel(page); return p && p.shown === "visible"; }, 5000));
  await settingsFrame(page).locator("#themesHeading").waitFor();
  await page.close();
});

test("a frame that never says ready falls back to a settings window within the time limit", async () => {
  await setSettings(env.sw, {});
  const { page } = await openPage(env, base + "/courses/1/assignments/2");
  await page.waitForFunction(() => document.documentElement.dataset.coState === "on");
  // The nonce is never stored, so the framed page stays blank and silent,
  // the way a frame blocked by some other cause would.
  await env.sw.evaluate(() => {
    globalThis.realSessionSet = chrome.storage.session.set;
    chrome.storage.session.set = async () => {};
  });
  try {
    const started = Date.now();
    assert.equal((await openFromPopup("/courses/1/assignments/2")).ok, true);
    const win = await settingsWindow(6000);
    const took = Date.now() - started;
    assert.ok(win, "a settings window opened");
    assert.ok(took < 4500, "took " + took + " ms");
    const p = await panel(page);
    assert.equal(p.frame, null);
    assert.match(p.msg, /^Opening Settings in a new window/);
    // The window is the full settings page, not the blank framed one.
    await win.locator("#themesHeading").waitFor();
    await win.close();
  } finally {
    await env.sw.evaluate(() => {
      chrome.storage.session.set = globalThis.realSessionSet;
    });
  }
  await page.close();
});

test("a school on its own domain opens settings in a window straight away", async (t) => {
  if (!servers.httpsPort) {
    t.skip("openssl is missing");
    return;
  }
  const HOST = "canvas.myschool.test";
  await setSettings(env.sw, { domains: [HOST] });
  const sync = await env.ctx.newPage();
  await sync.goto("chrome-extension://" + env.extId + "/options/options.html");
  await sync.evaluate(() => chrome.runtime.sendMessage({ type: "domains:sync" }));
  await sync.close();
  const { page } = await openPage(env, "https://" + HOST + ":" + servers.httpsPort + "/courses/1");
  await page.waitForFunction(() => document.documentElement.dataset.coState === "on", null, { timeout: 5000 });
  assert.equal((await openFromPopup(HOST)).ok, true);
  const win = await settingsWindow(4000);
  assert.match(win.url(), /options\/options\.html$/);
  const p = await panel(page);
  assert.equal(p.frame, null);
  assert.match(p.msg, /open in a new window/);
  await win.close();
  await page.close();
});

test("the settings page as its own tab is still the full page, and reduced motion stills the drawer", async () => {
  const options = await env.ctx.newPage();
  await options.goto(settingsUrl() + "?embed=1&nonce=" + "B".repeat(32));
  await options.locator("#stockThemes li").first().waitFor();
  assert.equal(await options.locator("h1").isVisible(), true);
  assert.equal(await options.getByRole("tab").count(), 0);
  assert.equal(await options.locator("#backupHeading").isVisible(), true);
  await options.close();
  await setSettings(env.sw, CLOCK());
  const { page } = await openPage(env, base + "/", { reducedMotion: "reduce" });
  await openFromDock(page);
  const t = await page.evaluate(() => getComputedStyle(document.querySelector("[data-co-test=customise]").shadowRoot.querySelector(".drawer")).transitionDuration);
  assert.equal(t, "0s");
  await page.close();
});

test("the settings in the drawer follow Canvas's dark mode, not the system's, and switch when it changes", async () => {
  await setSettings(env.sw, { ...CLOCK(), appearance: { mode: "on", preset: "dark" } });
  const { page } = await openPage(env, base + "/");
  const frame = await openFromDock(page);
  const scheme = () => frame.evaluate(() => [document.documentElement.dataset.scheme, getComputedStyle(document.body).backgroundColor]);
  assert.deepEqual(await scheme(), ["dark", "rgb(31, 36, 40)"]);
  await frame.locator("#tab_look").click();
  await env.sw.evaluate(async () => {
    const { settings } = await chrome.storage.local.get("settings");
    settings.appearance.mode = "off";
    await chrome.storage.local.set({ settings });
  });
  assert.deepEqual(await waitFor(scheme, ["light", "rgb(255, 255, 255)"]), ["light", "rgb(255, 255, 255)"]);
  await page.close();
});

// Task 4b: the fixes from the independent security review.
const RISKY = ["#customCssHeading", "#customJsHeading", "#customCodeHeading", "#domainsHeading", "#feedsHeading", "#backupHeading", "#masterHeading", "#netlogHeading", "#fontDownload"];

test("the drawer holds nothing that runs code, reaches a new site, imports, resets or asks for a permission", async () => {
  await setSettings(env.sw, CLOCK());
  const { page } = await openPage(env, base + "/");
  const frame = await openFromDock(page);
  await frame.getByRole("tab", { name: "Other" }).click();
  const state = () => frame.evaluate((sels) => sels.map((sel) => {
    const el = document.querySelector(sel);
    const box = el.closest("[data-full-only]");
    const focusable = [...box.querySelectorAll("button, input, textarea, select, a[href]")];
    for (const f of focusable) f.focus();
    return [sel, box.hidden, box.inert, el.getClientRects().length, focusable.some((f) => document.activeElement === f)];
  }), RISKY);
  for (const [sel, hidden, inert, rects, focused] of await state()) assert.deepEqual([hidden, inert, rects, focused], [true, true, 0, false], sel);
  assert.equal(await frame.getByRole("button", { name: /Reset everything|Import|Turn on custom JavaScript/ }).count(), 0);
  // One line says where they are, with a way there.
  assert.match(await frame.locator(".embedMore .help").textContent(), /live in the full settings\.$/);
  assert.equal(await frame.getByRole("button", { name: "Open full settings" }).isVisible(), true);
  // The Tab key never reaches them either: walk the whole Other tab.
  await frame.getByRole("tab", { name: "Other" }).focus();
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press("Tab");
    const inRisky = await frame.evaluate(() => Boolean(document.activeElement && document.activeElement.closest("[data-full-only]")));
    assert.equal(inRisky, false);
  }
  await page.close();
  // The full settings tab still has every one of them, working.
  const options = await env.ctx.newPage();
  await options.goto(settingsUrl());
  for (const sel of RISKY) assert.equal(await options.locator(sel).isVisible(), true, sel);
  await options.locator("#feedsHeading").scrollIntoViewIfNeeded();
  await options.close();
});

test("a page cannot hide, move, blur or click through the drawer with its own styles, and the host name changes each time", async () => {
  await setSettings(env.sw, CLOCK());
  const { page } = await openPage(env, base + "/");
  await openFromDock(page);
  // The drawer's host is the last element on <html>, which a page can find.
  await page.evaluate(() => {
    const st = document.createElement("style");
    st.textContent = "html > div:last-child { opacity: .01 !important; transform: translateX(-600px) !important; filter: blur(6px) !important;"
      + " clip-path: inset(50%) !important; visibility: hidden !important; pointer-events: none !important; contain: paint !important }";
    st.id = "hostile";
    document.head.appendChild(st);
  });
  const style = () => page.evaluate(() => {
    const h = document.querySelector("[data-co-test=customise]");
    const c = getComputedStyle(h);
    return { id: h.id, v: [c.opacity, c.transform, c.filter, c.clipPath, c.visibility, c.pointerEvents, c.contain] };
  });
  const first = await style();
  assert.deepEqual(first.v, ["1", "none", "none", "none", "visible", "auto", "none"]);
  assert.match(first.id, /^co[0-9a-f]{12}$/);
  // A real click on the drawer lands on the drawer.
  await page.locator("[data-co-test=customise]").locator("button.close").click();
  assert.equal(await waitFor(() => panel(page), null), null);
  // With the drawer gone the rule would now hit the widgets, so it goes too.
  await page.evaluate(() => document.getElementById("hostile").remove());
  await openFromDock(page);
  const second = await style();
  assert.match(second.id, /^co[0-9a-f]{12}$/);
  assert.notEqual(second.id, first.id);
  await page.close();
});

test("if the page removes the drawer, nothing is left behind and Customise opens again", async () => {
  await setSettings(env.sw, CLOCK());
  const { page } = await openPage(env, base + "/");
  await openFromDock(page);
  await page.evaluate(() => document.querySelector("[data-co-test=customise]").remove());
  assert.equal(await panel(page), null);
  const frame = await openFromDock(page);
  assert.ok(frame, "opened again");
  assert.equal(await page.locator("[data-co-test=customise]").count(), 1);
  await page.close();
});

test("a keydown made up by a page script runs no Easel shortcut, and a real one still does", async () => {
  await setSettings(env.sw, {});
  const { page } = await openPage(env, base + "/courses/1/assignments/2");
  await page.waitForFunction(() => document.documentElement.dataset.coState === "on");
  await page.evaluate(() => {
    for (const t of [document, document.body]) t.dispatchEvent(new KeyboardEvent("keydown", { key: "p", code: "KeyP", altKey: true, bubbles: true }));
  });
  await page.waitForTimeout(400);
  const privacy = async () => ((await env.sw.evaluate(() => chrome.storage.local.get("settings"))).settings.privacy || {}).enabled === true;
  assert.equal(await privacy(), false);
  await page.mouse.click(400, 300);
  await page.keyboard.press("Alt+KeyP");
  assert.equal(await waitFor(privacy, true), true);
  await page.close();
});

// Task 3: the theme gallery.
async function openGallery() {
  const options = await env.ctx.newPage();
  await options.goto(settingsUrl());
  await options.locator("#stockThemes li").first().waitFor();
  return options;
}
const getSettings = async () => (await env.sw.evaluate(() => chrome.storage.local.get("settings"))).settings;
const cardNames = (options) => options.locator("#stockThemes .themeName").allTextContents();

test("the gallery starts with three rows, and search, tag chips and Show all find themes", async () => {
  await setSettings(env.sw, {});
  const options = await openGallery();
  assert.equal(await options.locator("#stockThemes li").count(), 9);
  // The count comes from the bundled data, so more themes need no test change.
  const total = await options.evaluate(() => globalThis.CO.galleryThemes.list().length);
  assert.ok(total >= 30);
  assert.equal(await options.locator("#galleryCount").textContent(), total + " themes");
  // Each card shows a little Canvas page in the theme's colours, hidden from screen readers.
  assert.equal(await options.locator("#stockThemes li .mini[aria-hidden=true]").count(), 9);
  await options.getByRole("button", { name: "Show all " + total + " themes" }).click();
  assert.equal(await options.locator("#stockThemes li").count(), total);
  assert.equal(await options.evaluate(() => document.activeElement.getAttribute("aria-label")), "Use " + (await cardNames(options))[9]);
  assert.equal(await options.locator("#galleryMore").isVisible(), false);
  await options.locator("#gallerySearch").fill("  OCEAN ");
  assert.deepEqual(await cardNames(options), ["Ocean"]);
  assert.equal(await options.locator("#galleryCount").textContent(), "1 of " + total + " themes");
  await options.locator("#gallerySearch").fill("zzzz");
  assert.equal(await options.locator("#stockThemes li").count(), 0);
  assert.equal(await options.locator("#galleryCount").textContent(), "No themes match. Try another word.");
  await options.locator("#gallerySearch").fill("");
  const dark = options.locator("#galleryTags").getByRole("button", { name: "Dark", exact: true });
  await dark.click();
  assert.equal(await dark.getAttribute("aria-pressed"), "true");
  const tags = await options.locator("#stockThemes .cardTags").allTextContents();
  assert.ok(tags.length > 3 && tags.every((t) => t.split(", ").includes("Dark")), tags.join(" / "));
  await options.locator("#galleryTags").getByRole("button", { name: "All" }).click();
  await options.close();
});

test("favourites are kept on this device, survive a reload and have their own chip", async () => {
  await setSettings(env.sw, {});
  let options = await openGallery();
  await options.locator("#galleryTags").getByRole("button", { name: "Favourites" }).click();
  assert.equal(await options.locator("#galleryCount").textContent(), "No favourites yet. Tap the star on a theme to keep it here.");
  await options.locator("#galleryTags").getByRole("button", { name: "All" }).click();
  const star = options.getByRole("button", { name: "Favourite Midnight" });
  assert.equal(await star.getAttribute("aria-pressed"), "false");
  await star.click();
  assert.equal(await waitFor(() => options.getByRole("button", { name: "Favourite Midnight" }).getAttribute("aria-pressed"), "true"), "true");
  assert.deepEqual(await env.sw.evaluate(() => chrome.storage.local.get("galleryFavourites")), { galleryFavourites: ["midnight"] });
  await options.close();
  options = await openGallery();
  await options.locator("#galleryTags").getByRole("button", { name: "Favourites" }).click();
  assert.deepEqual(await cardNames(options), ["Midnight"]);
  await options.getByRole("button", { name: "Favourite Midnight" }).click();
  await waitFor(() => options.locator("#stockThemes li").count(), 0);
  await options.close();
});

test("Use paints Canvas, Remix saves an editable copy and opens Colours, and a shared code round trips", async () => {
  await setSettings(env.sw, {});
  const { page } = await openPage(env, base + "/courses/1/assignments/2");
  const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const options = await openGallery();
  await options.getByRole("button", { name: "Use Midnight" }).click();
  assert.equal(await waitFor(bg, "rgb(13, 27, 42)"), "rgb(13, 27, 42)");
  assert.equal((await getSettings()).activeThemeId, "stockMidnight");
  assert.equal(await options.locator("#stockThemes li[data-active='1'] .themeName").textContent(), "Midnight");
  // Remix: a copy in My themes, on at once, with the colour editor in focus.
  await options.getByRole("button", { name: "Remix Paper" }).click();
  await options.locator("#savedThemes li", { hasText: "Paper remix" }).waitFor();
  assert.equal(await options.evaluate(() => document.activeElement.id), "coloursHeading");
  const s = await getSettings();
  assert.match(s.activeThemeId, /^[a-z0-9]{8}$/);
  assert.equal(await waitFor(bg, "rgb(250, 248, 243)"), "rgb(250, 248, 243)");
  await options.getByRole("button", { name: "Remix Paper" }).click();
  await options.locator("#savedThemes li", { hasText: "Paper remix 2" }).waitFor();
  // Share code: the code for Seaside, pasted back, puts Seaside's colours on.
  await options.getByRole("button", { name: "Share code for Seaside" }).click();
  const code = await waitFor(async () => (await options.locator("#code_themeText").inputValue()) || null, "never");
  assert.ok(code && code.length > 20);
  assert.match(await options.locator("#themeStatus").textContent(), /code for Seaside/);
  await options.locator("#code_themeCheck").click();
  await options.locator("#code_themePreview").waitFor();
  assert.match(await options.locator("#code_themeWords").textContent(), /^Seaside changes your/, await options.locator("#themeStatus").textContent());
  await options.locator("#code_themeUse").click();
  const seaside = await options.evaluate(() => globalThis.CO.galleryThemes.get("seaside").theme.darkColours.bg);
  assert.equal(await waitFor(async () => (await getSettings()).theme.darkColours.bg, seaside), seaside);
  await options.close();
  await page.close();
});

test("Surprise me puts on a different theme, and Undo puts the last look back exactly", async () => {
  await setSettings(env.sw, { look: { font: { family: "Georgia", source: "system", size: 110, weight: 0, lineHeight: 1.5 } } });
  const options = await openGallery();
  await options.locator("#gallerySearch").fill("ocean");
  await options.getByRole("button", { name: "Use Ocean" }).click();
  await waitFor(async () => (await getSettings()).activeThemeId, "stockOcean");
  const before = await getSettings();
  assert.equal(await options.locator("#galleryUndo").isVisible(), false);
  await options.locator("#gallerySurprise").click();
  await options.locator("#galleryUndo").waitFor();
  const after = await waitFor(async () => { const x = await getSettings(); return x.activeThemeId !== "stockOcean" ? x : null; }, "never");
  assert.notEqual(after.activeThemeId, "stockOcean");
  assert.match(await options.locator("#themeStatus").textContent(), /is on\. Undo puts your last look back\.$/);
  await options.locator("#galleryUndo").click();
  const back = await waitFor(async () => { const x = await getSettings(); return x.activeThemeId === "stockOcean" ? x : null; }, "never");
  assert.deepEqual(
    [back.theme, back.appearance.preset, back.look.gradient, back.look.font],
    [before.theme, before.appearance.preset, before.look.gradient, before.look.font],
  );
  assert.equal(await options.locator("#galleryUndo").isVisible(), false);
  assert.equal(await options.evaluate(() => document.activeElement.id), "gallerySurprise");
  await options.close();
});
