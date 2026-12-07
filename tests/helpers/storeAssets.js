"use strict";
// node tests/helpers/storeAssets.js [outDir]
// Makes the Chrome Web Store images in docs/store: five 1280x800 screenshots
// with a caption bar (light and dark), a 440x280 promo tile, a 1400x560
// marquee and a before and after pair. Every picture is of the mock Canvas
// the tests use, with clean course names (tests/fixtures/api/store*.json),
// never a real school. Not a test and not shipped.
const fs = require("node:fs");
const path = require("node:path");
const { startServers } = require("./server.js");
const { launch, setSettings, clearLocal } = require("./harness.js");
const { loadCO, plain } = require("./load.js");

const OUT = path.resolve(process.argv[2] || path.join(__dirname, "..", "..", "docs", "store"));
const CO = loadCO(["core/ns.js", "core/colour.js", "config/selectors.js", "core/tokens.js", "core/darkPresets.js", "core/schedule.js",
  "core/gradient.js", "core/keys.js", "config/schema.js", "core/themes.js", "core/themeLib.js", "options/galleryThemes.js", "widgets/looks.js", "options/lookFiles.js"]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A gallery theme as the settings Use would save, plus anything extra.
// With no id, Easel's own default colours (the plain Calm top band).
function themed(id, extra = {}) {
  const item = id && CO.galleryThemes.get(id);
  const s = item ? plain(CO.themeLib.applyToSettings(CO.schema.defaults(), item.theme)) : plain(CO.schema.defaults());
  if (item) s.activeThemeId = CO.themeLib.stockId(item.theme);
  s.setup = { done: true };
  // Canvas's own right hand column is hidden (an Easel layout switch), so
  // the widgets have room to breathe at 1280 wide.
  s.layout = { ...s.layout, backToTop: false, hideRightSide: true };
  return { ...s, ...extra };
}
const calm = plain(CO.widgetLooks.apply({}, "calm"));
const PROG = { progress: "on", timeframe: "2weeks", showFeeds: false };
const LAYOUT = [
  { id: "store001", type: "clock", col: 0, row: 0, cols: 4, rows: 3 },
  { id: "store002", type: "nextDue", col: 4, row: 0, cols: 8, rows: 3, config: { showFeeds: false } },
  { id: "store003", type: "courseCards", col: 0, row: 3, cols: 12, rows: 3, config: { columns: 3 } },
  { id: "store004", type: "todo", col: 0, row: 0, cols: 4, rows: 9, rail: true, config: { ...PROG, shape: "rings" } },
].map((i) => ({ showOn: "dashboard", opacity: 1, config: {}, ...i }));
const widgets = (extra = {}) => ({ widgets: { ...calm, railWidth: 300, items: LAYOUT, ...extra } });
const DARK = { appearance: { mode: "on", preset: "dark" } };

const CAPTION_H = 96;
const W = 1280;
const H = 800;

function framePage(png, caption, dark) {
  const bg = dark ? "#15191d" : "#f4f5f2";
  const fg = dark ? "#eef1f3" : "#1d2733";
  const line = dark ? "#2a3138" : "#e1e3de";
  return `<!doctype html><html><head><style>
    html,body{margin:0;width:${W}px;height:${H}px;overflow:hidden;background:${bg}}
    .bar{height:${CAPTION_H}px;display:flex;align-items:center;padding:0 48px;box-sizing:border-box;border-bottom:1px solid ${line};
      font:600 30px/1.2 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;letter-spacing:-.01em;color:${fg}}
    img{display:block;width:${W}px;height:${H - CAPTION_H}px}
  </style></head><body><div class="bar">${caption}</div><img src="data:image/png;base64,${png.toString("base64")}"></body></html>`;
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const servers = await startServers();
  const env = await launch({ deviceScaleFactor: 1 });
  const base = "http://127.0.0.1:" + servers.httpPort;
  await servers.setState({ coursesFixture: "storeCourses", plannerFixture: "storePlanner", nowMs: Date.now() + 30000 });
  const page = await env.ctx.newPage();
  page.on("pageerror", (e) => console.log("page error", e.message));

  async function canvas(settings, { height = H - CAPTION_H, dark = false, before, local } = {}) {
    await clearLocal(env.sw);
    await setSettings(env.sw, settings);
    if (local) await env.sw.evaluate((o) => chrome.storage.local.set(o), local);
    await page.setViewportSize({ width: W, height });
    await page.emulateMedia({ reducedMotion: "reduce", colorScheme: dark ? "dark" : "light" });
    await page.goto(base + "/?fixture=dashboard");
    await sleep(2400);
    if (before) await before(page);
    return page.screenshot();
  }

  async function settingsPage(settings, { dark = false, scrollTo } = {}) {
    await clearLocal(env.sw);
    await setSettings(env.sw, settings);
    const op = await env.ctx.newPage();
    await op.setViewportSize({ width: W, height: H - CAPTION_H });
    await op.emulateMedia({ reducedMotion: "reduce", colorScheme: dark ? "dark" : "light" });
    await op.goto("chrome-extension://" + env.extId + "/options/options.html");
    await op.locator("#stockThemes li").first().waitFor();
    await op.evaluate((id) => document.getElementById(id).scrollIntoView(), scrollTo);
    await sleep(400);
    const png = await op.screenshot();
    await op.close();
    return png;
  }

  async function compose(html, w, h, name) {
    const p = await env.ctx.newPage();
    await p.setViewportSize({ width: w, height: h });
    await p.setContent(html);
    await sleep(150);
    const file = path.join(OUT, name + ".png");
    await p.screenshot({ path: file });
    await p.close();
    console.log("wrote", file);
  }

  const openDrawer = async (pg) => {
    await pg.locator("[data-co=customise]").click();
    await pg.waitForFunction(() => {
      const h = document.querySelector("[data-co-test=customise]");
      const f = h && h.shadowRoot && h.shadowRoot.querySelector("iframe");
      return f && f.style.visibility === "visible";
    }, null, { timeout: 6000 });
    await sleep(500);
  };

  const SHOTS = [
    // The order is the plan's: Calm top band, rail rings, gallery, the
    // Customise drawer, privacy.
    ["1calm", "A calm band of widgets above your Canvas dashboard", (dark) => canvas({ ...themed(null, widgets()), ...(dark ? DARK : {}) }, { dark })],
    ["2rings", "See what is due and how far along each class is", (dark) => canvas(dark ? themed("fjord", { ...widgets(), ...DARK }) : themed("sage", widgets()), { dark })],
    ["3gallery", "Sixty themes to search, remix, or make your own", (dark) => settingsPage({ setup: { done: true }, ...(dark ? DARK : {}) }, { dark, scrollTo: "themesHeading" })],
    ["4customise", "Change it right on the page you are looking at", (dark) => canvas({ ...themed("arctic", widgets()), ...(dark ? DARK : {}) }, { dark, before: openDrawer })],
    ["5privacy", "Blur grades in one key press when someone is looking", (dark) => canvas({ ...themed("moss", widgets()), ...(dark ? DARK : {}), privacy: { enabled: true } }, { dark })],
  ];
  const raw = {};
  for (const [name, caption, take] of SHOTS) {
    for (const dark of [false, true]) {
      const png = await take(dark);
      raw[name + (dark ? "Dark" : "")] = png;
      await compose(framePage(png, caption, dark), W, H, "screenshot" + name + (dark ? "Dark" : ""));
    }
  }

  // Before and after: the same mock dashboard with Easel in safe mode
  // (nothing changed) and with a theme and widgets.
  const plainCanvas = await canvas({}, { height: H - CAPTION_H, local: { safeMode: true } });
  await compose(framePage(plainCanvas, "Before: Canvas as it comes", false), W, H, "before");
  await compose(framePage(raw["2rings"], "After: the same page with Easel", false), W, H, "after");

  // Promo tile and marquee: the name, one line and a real screenshot.
  const img = (png) => "data:image/png;base64," + png.toString("base64");
  const promo = (w, h, shots, title, line) => `<!doctype html><html><head><style>
    html,body{margin:0;width:${w}px;height:${h}px;overflow:hidden}
    body{background:linear-gradient(135deg,#eef3ef,#dfe9e6);font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1d2733;position:relative}
    .text{position:absolute;left:${Math.round(w * 0.06)}px;top:50%;transform:translateY(-50%);width:${Math.round(w * 0.36)}px}
    h1{margin:0;font-size:${Math.round(h * 0.2)}px;font-weight:700;letter-spacing:-.02em}
    p{margin:${Math.round(h * 0.03)}px 0 0;font-size:${Math.round(h * 0.075)}px;line-height:1.3;color:#3d4b55}
    img{position:absolute;border-radius:${Math.round(h * 0.03)}px;box-shadow:0 18px 40px -18px rgba(16,24,40,.45);border:1px solid rgba(16,24,40,.08)}
  </style></head><body><div class="text"><h1>${title}</h1><p>${line}</p></div>${shots}</body></html>`;
  // At 440 wide a whole page is too small to read, so the tile shows one
  // widget, the To do with its class rings, cropped from the first shot.
  const k = 0.62;
  const crop = `<div style="position:absolute;left:232px;top:36px;width:${Math.round(300 * k)}px;height:${Math.round(352 * k)}px;overflow:hidden;`
    + `border-radius:12px;box-shadow:0 18px 40px -18px rgba(16,24,40,.45);border:1px solid rgba(16,24,40,.08);background:#fff">`
    + `<img src="${img(raw["2rings"])}" style="position:static;display:block;margin:${-Math.round(22 * k)}px 0 0 ${-Math.round(929 * k)}px;`
    + `width:${Math.round(1280 * k)}px;border:0;border-radius:0;box-shadow:none"></div>`;
  await compose(promo(440, 280, crop, "Easel", "A calm, customisable Canvas"), 440, 280, "promoTile");
  await compose(promo(1400, 560,
    `<img src="${img(raw["2ringsDark"])}" style="left:600px;top:56px;width:600px">`
    + `<img src="${img(raw["4customise"])}" style="left:770px;top:176px;width:580px">`,
    "Easel", "A calm, customisable Canvas, in your own browser."), 1400, 560, "marquee");

  await env.close();
  servers.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
