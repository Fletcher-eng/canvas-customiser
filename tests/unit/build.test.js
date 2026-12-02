"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..", "..");
const DASHES = new RegExp("[" + String.fromCharCode(0x2013) + String.fromCharCode(0x2014) + "]");

function build(args) {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "easelBuild")), "out");
  const r = spawnSync(process.execPath, [path.join(ROOT, "tools/build.mjs"), "--out", out, ...args], { encoding: "utf8" });
  return { out, code: r.status, stdout: r.stdout, stderr: r.stderr };
}

function manifestFiles(m) {
  const files = [];
  files.push(...Object.values(m.icons || {}));
  if (m.action && m.action.default_popup) files.push(m.action.default_popup);
  if (m.options_ui) files.push(m.options_ui.page);
  if (m.background.service_worker) files.push(m.background.service_worker);
  files.push(...(m.background.scripts || []));
  for (const cs of m.content_scripts) files.push(...(cs.js || []), ...(cs.css || []));
  return files;
}

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".git") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

test("normal build succeeds with a valid manifest", () => {
  const b = build([]);
  assert.equal(b.code, 0, b.stderr + b.stdout);
  assert.match(b.stdout, /Package size/);
  const m = JSON.parse(fs.readFileSync(path.join(b.out, "manifest.json"), "utf8"));
  assert.equal(m.manifest_version, 3);
  assert.equal(m.minimum_chrome_version, "121");
  for (const f of manifestFiles(m)) assert.ok(fs.existsSync(path.join(b.out, f)), f);
  for (const cs of m.content_scripts) assert.ok(!cs.matches.includes("http://127.0.0.1/*"));
  assert.ok(!("optional_permissions" in m));
  assert.ok(!fs.readFileSync(path.join(b.out, "core/ns.js"), "utf8").includes("testHosts"));
  assert.deepEqual(m.host_permissions, ["https://*.instructure.com/*"]);
  assert.match(b.stdout, /Lazy modules: [0-9.]+ KB of 300\.0 KB/);
});

test("the build fails when a lazy module file is missing", () => {
  const src = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "easelSrc")), "src");
  fs.cpSync(path.join(ROOT, "src"), src, { recursive: true });
  const lazyFile = path.join(src, "background/lazy.js");
  const text = fs.readFileSync(lazyFile, "utf8").replace('"widgets/boot.js"', '"widgets/missing.js"');
  fs.writeFileSync(lazyFile, text);
  const b = build(["--src", src]);
  assert.equal(b.code, 1);
  assert.match(b.stderr, /widgets\/missing\.js/);
});

test("test build adds the local test hosts", () => {
  const b = build(["--test"]);
  assert.equal(b.code, 0, b.stderr + b.stdout);
  const m = JSON.parse(fs.readFileSync(path.join(b.out, "manifest.json"), "utf8"));
  for (const cs of m.content_scripts) assert.ok(cs.matches.includes("http://127.0.0.1/*"));
  assert.deepEqual(m.host_permissions, ["https://*.instructure.com/*", "https://canvas.myschool.test/*", "https://feeds.myschool.test/*", "http://127.0.0.1/*"]);
  assert.match(m.name, /\(TEST BUILD\)$/);
  for (const f of manifestFiles(m)) assert.ok(fs.existsSync(path.join(b.out, f)), f);
});

test("no en or em dashes anywhere in the project text", () => {
  const files = [...walk(path.join(ROOT, "src")), ...walk(path.join(ROOT, "docs")), ...walk(path.join(ROOT, "tools")),
    ...walk(path.join(ROOT, "tests")), path.join(ROOT, "README.md")];
  for (const f of files) {
    if (/\.(png|ico)$/.test(f)) continue;
    assert.ok(!DASHES.test(fs.readFileSync(f, "utf8")), f);
  }
});

// The Canvas data client is the one file allowed to fetch, and it limits
// itself to same origin /api/v1/ GET requests (tested in canvasApi.test.js).
const FETCH_ALLOWED = path.join(ROOT, "src", "api", "canvasApi.js");
// The Google font download, checked on its own below once it exists.
const FONT_FETCH = path.join(ROOT, "src", "options", "fontsFetch.js");
const STOCK_READER = path.join(ROOT, "src", "options", "themesPanel.js");
// Calendar feeds, fetched only in the service worker, checked on its own below.
const FEED_FETCH = path.join(ROOT, "src", "background", "feeds.js");

test("no network APIs in src outside the Canvas data client", () => {
  for (const f of walk(path.join(ROOT, "src"))) {
    if (!f.endsWith(".js")) continue;
    const text = fs.readFileSync(f, "utf8");
    for (const bad of ["XMLHttpRequest", "WebSocket", "sendBeacon", "EventSource", "importScripts(\"http"]) {
      assert.ok(!text.includes(bad), f + " " + bad);
    }
    if (f === FETCH_ALLOWED || f === FONT_FETCH || f === FEED_FETCH) continue;
    if (f === STOCK_READER) {
      // Only the packaged stock theme file, read from inside the extension.
      const calls = text.match(/fetch\([^)]*\)/g) || [];
      assert.deepEqual(calls, ['fetch(ext.runtime.getURL("options/stockThemes.json")'], f);
      continue;
    }
    assert.ok(!text.includes("fetch("), f + " fetch(");
  }
  // The font download names only the two Google font hosts and sends no
  // cookies; the local test origin is only read when CO.testHosts exists.
  const fonts = fs.readFileSync(FONT_FETCH, "utf8");
  const hosts = [...new Set(fonts.match(/https?:\/\/[a-z0-9.-]+/gi))].sort();
  assert.deepEqual(hosts, ["http://127.0.0.1", "https://fonts.googleapis.com", "https://fonts.gstatic.com"]);
  assert.ok(fonts.includes('credentials: "omit"'));
  assert.ok(/if \(Array\.isArray\(CO\.testHosts\)\)/.test(fonts));
  assert.equal((fonts.match(/fetch\(/g) || []).length, 1);
  // The feed download names no host of its own, sends no cookies, follows
  // no redirect by itself, and has exactly one fetch.
  const feeds = fs.readFileSync(FEED_FETCH, "utf8");
  assert.deepEqual(feeds.match(/https?:\/\/[a-z0-9.-]+/gi) || [], []);
  assert.ok(feeds.includes('credentials: "omit"'));
  assert.ok(feeds.includes('redirect: "manual"'));
  assert.equal((feeds.match(/globalThis\.fetch\(/g) || []).length, 1);
  const api = fs.readFileSync(FETCH_ALLOWED, "utf8");
  assert.ok(!/method:\s*"(POST|PUT|DELETE|PATCH)"/.test(api));
});
