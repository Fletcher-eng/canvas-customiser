"use strict";
// Builds the test build and starts Chromium with it loaded. The launch flags
// come from a spike in this container: headless false plus headless=new is
// what makes extensions load.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");
const { loadCO } = require("./load.js");

const ROOT = path.join(__dirname, "..", "..");
const DIST = path.join(ROOT, "dist", "chromeTest");

const CO = loadCO(["core/ns.js", "core/colour.js", "core/tokens.js", "core/gradient.js", "core/keys.js", "config/schema.js"]);

let built = false;
function buildOnce() {
  if (built) return;
  execFileSync(process.execPath, [path.join(ROOT, "tools/build.mjs"), "--test"], { stdio: "pipe" });
  built = true;
}

// opts.timezoneId runs the browser as if the laptop were in that zone.
async function launch(opts = {}) {
  buildOnce();
  const userDir = fs.mkdtempSync(path.join(os.tmpdir(), "easelProfile"));
  const ctx = await chromium.launchPersistentContext(userDir, {
    headless: false,
    ignoreHTTPSErrors: true,
    acceptDownloads: true,
    ...(opts.timezoneId ? { timezoneId: opts.timezoneId } : {}),
    // Sharper screenshots for a person to look at (tests/helpers/screens.js).
    ...(opts.deviceScaleFactor ? { deviceScaleFactor: opts.deviceScaleFactor } : {}),
    args: [
      "--headless=new",
      "--disable-extensions-except=" + DIST,
      "--load-extension=" + DIST,
      "--host-resolver-rules=MAP canvas.myschool.test 127.0.0.1, MAP feeds.myschool.test 127.0.0.1",
      // The container sets a proxy for outside traffic; the test hosts are all local.
      "--no-proxy-server",
      // ignoreHTTPSErrors covers pages only; the service worker fetches the
      // mock calendar feed over HTTPS with the throwaway certificate.
      "--ignore-certificate-errors",
    ],
  });
  const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
  const extId = new URL(sw.url()).host;
  return {
    ctx,
    sw,
    extId,
    async close() {
      await ctx.close();
      fs.rmSync(userDir, { recursive: true, force: true });
    },
  };
}

function isObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}
function merge(base, patch) {
  for (const [k, v] of Object.entries(patch)) {
    if (isObject(v) && isObject(base[k])) merge(base[k], v);
    else base[k] = v;
  }
  return base;
}

// Writes full settings: the defaults with the patch merged on top.
async function setSettings(sw, patch = {}) {
  const settings = merge(JSON.parse(JSON.stringify(CO.schema.defaults())), patch);
  await sw.evaluate((s) => chrome.storage.local.set({ settings: s }), settings);
  return settings;
}

async function setLocal(sw, obj) {
  await sw.evaluate((o) => chrome.storage.local.set(o), obj);
}

async function getLocal(sw, key) {
  return sw.evaluate((k) => chrome.storage.local.get(k).then((r) => r[k]), key);
}

async function clearLocal(sw) {
  await sw.evaluate(() => chrome.storage.local.clear());
}

function getBg(page) {
  return page.evaluate(() => getComputedStyle(document.body).backgroundColor);
}

// Polls until fn returns the wanted value, or gives up and returns the last one.
async function waitFor(fn, wanted, ms = 2000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    last = await fn();
    if (last === wanted) return last;
    await new Promise((r) => setTimeout(r, 50));
  }
  return last;
}

module.exports = { launch, setSettings, setLocal, getLocal, clearLocal, getBg, waitFor };
