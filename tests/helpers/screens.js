"use strict";
// node tests/helpers/screens.js [outDir] [names] [scale]
// Takes screenshots of the widgets on the mock Canvas dashboard (not the real
// Canvas) at device scale 2 (or 1), for a person to look at. Not a test and not
// shipped: it lives under tests so the package never sees it.
const fs = require("node:fs");
const path = require("node:path");
const { startServers } = require("./server.js");
const { launch, setSettings, clearLocal } = require("./harness.js");

const OUT = path.resolve(process.argv[2] || path.join(__dirname, "..", "..", "dist", "screens"));
const ONLY = process.argv[3] && process.argv[3] !== "all" ? new Set(process.argv[3].split(",")) : null;
// Scale 1 gives small files for docs/screens; 2 is sharper for looking.
const SCALE = Number(process.argv[4]) === 1 ? 1 : 2;

const STARTER = [
  { id: "shot0001", type: "clock", col: 0, row: 0, cols: 3, rows: 3 },
  { id: "shot0002", type: "nextDue", col: 3, row: 0, cols: 5, rows: 3, config: { showFeeds: false } },
  { id: "shot0003", type: "todo", col: 8, row: 0, cols: 4, rows: 6, config: { showFeeds: false } },
  { id: "shot0004", type: "courseCards", col: 0, row: 3, cols: 8, rows: 3, config: { columns: 3 } },
];
const RICH = [
  ...STARTER,
  { id: "shot0005", type: "gpa", col: 0, row: 6, cols: 4, rows: 4 },
  { id: "shot0006", type: "notes", col: 4, row: 6, cols: 4, rows: 4 },
  { id: "shot0007", type: "bookmarks", col: 8, row: 6, cols: 4, rows: 2 },
  { id: "shot0008", type: "countdown", col: 8, row: 8, cols: 4, rows: 2, config: { label: "Biology exam", target: "" } },
];
// The Right rail starter: a wide clock over the courses, Next due and To do in the rail.
const RAIL = [
  { id: "shot0011", type: "clock", col: 0, row: 0, cols: 12, rows: 2 },
  { id: "shot0012", type: "courseCards", col: 0, row: 2, cols: 12, rows: 3, config: { columns: 3 } },
  { id: "shot0013", type: "nextDue", col: 0, row: 0, cols: 4, rows: 3, rail: true, config: { showFeeds: false } },
  { id: "shot0014", type: "todo", col: 0, row: 3, cols: 4, rows: 7, rail: true, config: { showFeeds: false } },
];
const RADII = ["sharp", "soft", "round", "pill"];
const STYLES = ["flat", "outlined", "raised", "glass", "gradient"];
const lookItems = (key, list) => list.map((v, i) => ({ id: "look" + String(i).padStart(4, "0"), type: "nextDue", col: (i % 3) * 4, row: Math.floor(i / 3) * 3, cols: 4, rows: 3, config: { showFeeds: false, label: v, look: { [key]: v } } }));
const VIEWS = ["list", "cards", "chips"].map((view, i) => ({ id: "view" + String(i).padStart(4, "0"), type: "todo", col: i * 4, row: 0, cols: 4, rows: 8, config: { showFeeds: false, view, check: ["circle", "rounded", "square"][i] } }));
const items = (list) => list.map((i) => ({ showOn: "dashboard", opacity: 1, config: {}, ...i }));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const servers = await startServers();
  const env = await launch({ deviceScaleFactor: SCALE });
  const base = "http://127.0.0.1:" + servers.httpPort;
  const now = Date.now() + 30000;
  await servers.setState({ plannerFixture: "plannerNext", nowMs: now });
  const page = await env.ctx.newPage();
  page.on("pageerror", (e) => console.log("page error", e.message));
  page.on("console", (m) => { if (/Easel/.test(m.text())) console.log("console", m.text()); });

  async function shot(name, patch, { width = 1280, height = 900, edit = false, full = false, before, motion = "reduce" } = {}) {
    if (ONLY && !ONLY.has(name)) return;
    // Small docs copies: one screen, a little narrower, never full page.
    if (SCALE === 1) {
      width = Math.min(width, 1180);
      height = Math.min(height, 760);
      full = false;
    }
    await clearLocal(env.sw);
    const later = new Date(now + 5 * 86400000);
    const pad = (n) => String(n).padStart(2, "0");
    const target = later.getFullYear() + "-" + pad(later.getMonth() + 1) + "-" + pad(later.getDate()) + "T09:00";
    const p = JSON.parse(JSON.stringify(patch).replace(/"target":""/g, '"target":"' + target + '"'));
    await setSettings(env.sw, { layout: { backToTop: false }, ...p });
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: motion });
    await page.goto(base + "/?fixture=dashboard");
    await page.waitForFunction(() => document.getElementById("coWidgetsHost"), null, { timeout: 8000 });
    await sleep(2200);
    if (edit) {
      await page.locator("[data-co=edit]").click();
      await sleep(400);
    }
    if (before) await before(page);
    const file = path.join(OUT, name + ".png");
    await page.screenshot({ path: file, fullPage: full });
    console.log("wrote", file);
  }

  await shot("light", { widgets: { items: items(RICH) } }, { full: true });
  await shot("dark", { widgets: { items: items(RICH) }, appearance: { mode: "on", preset: "dark" } }, { full: true });
  for (const preset of ["dim", "amoled", "pastel"]) {
    await shot("dark_" + preset, { widgets: { items: items(STARTER) }, appearance: { mode: "on", preset } }, { height: 700 });
  }
  await shot("edit", { widgets: { items: items(STARTER) } }, {
    edit: true, height: 900,
    before: async (pg) => {
      const bar = pg.locator('[data-id="shot0001"] .bar');
      const b = await bar.boundingBox();
      await pg.mouse.move(b.x + 60, b.y + 15);
      await pg.mouse.down();
      for (let i = 1; i <= 10; i++) await pg.mouse.move(b.x + 60 + i * 30, b.y + 15 + i * 22);
      await sleep(300);
    },
  });
  await shot("empty", { widgets: { items: [] } }, { edit: true, height: 700 });
  await shot("narrow900", { widgets: { items: items(STARTER) } }, { width: 900, height: 1000, full: true });
  await shot("narrow500", { widgets: { items: items(STARTER) } }, { width: 500, height: 1000, full: true });
  await shot("palette", { widgets: { items: items(STARTER) } }, {
    edit: true,
    before: async (pg) => {
      await pg.locator("[data-co=add]").click();
      await sleep(300);
    },
  });
  await shot("rail", { widgets: { items: items(RAIL) } }, { full: true });
  await shot("railDark", { widgets: { items: items(RAIL) }, appearance: { mode: "on", preset: "dark" } }, { full: true });
  await shot("railScrolled", { widgets: { items: items(RAIL) } }, { height: 700, before: async (pg) => { await pg.mouse.wheel(0, 400); await sleep(400); } });
  await shot("radius", { widgets: { items: items(lookItems("radius", RADII)) } }, { height: 560 });
  await shot("style", { widgets: { items: items(lookItems("style", STYLES)) } }, { height: 560 });
  await shot("styleDark", { widgets: { items: items(lookItems("style", STYLES)) }, appearance: { mode: "on", preset: "dark" } }, { height: 560 });
  await shot("todoViews", { widgets: { items: items(VIEWS) } }, { height: 760 });
  await shot("todoPeek", { widgets: { items: items(RAIL) } }, {
    height: 800,
    before: async (pg) => {
      await pg.locator('[data-id="shot0014"] .todoRow').nth(2).hover();
      await sleep(400);
    },
  });
  await shot("railEdit", { widgets: { items: items(RAIL) } }, {
    edit: true, height: 900,
    before: async (pg) => {
      const bar = pg.locator('[data-id="shot0011"] .bar');
      const b = await bar.boundingBox();
      const rail = await pg.locator('[data-id="shot0014"]').boundingBox();
      await pg.mouse.move(b.x + 60, b.y + 15);
      await pg.mouse.down();
      const tx = rail.x + 40 - (b.x + 60);
      const ty = rail.y + 60 - (b.y + 15);
      for (let i = 1; i <= 12; i++) await pg.mouse.move(b.x + 60 + (tx * i) / 12, b.y + 15 + (ty * i) / 12);
      await sleep(400);
    },
  });
  await shot("rail900", { widgets: { items: items(RAIL) } }, { width: 900, height: 1000, full: true });
  await shot("railEmpty", { widgets: { items: [] } }, { edit: true, height: 700 });
  await env.close();
  servers.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
