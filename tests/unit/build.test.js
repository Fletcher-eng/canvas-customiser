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

function depsList() {
  const sw = fs.readFileSync(path.join(ROOT, "src/background/serviceWorker.js"), "utf8");
  return [...JSON.parse(/const DEPS = (\[[^\]]*\]);/.exec(sw)[1]), "background/serviceWorker.js"];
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
  // Stage 9A: Chrome 121 and later warns about background.scripts.
  assert.deepEqual(m.background, { service_worker: "background/serviceWorker.js" });
  for (const f of depsList()) assert.ok(fs.existsSync(path.join(b.out, f)), f);
  for (const f of manifestFiles(m)) assert.ok(fs.existsSync(path.join(b.out, f)), f);
  for (const cs of m.content_scripts) assert.ok(!cs.matches.includes("http://127.0.0.1/*"));
  // Stage 6: userScripts is optional only, asked for inside a click.
  assert.deepEqual(m.optional_permissions, ["userScripts"]);
  assert.ok(!m.permissions.includes("userScripts"));
  assert.ok(!fs.readFileSync(path.join(b.out, "core/ns.js"), "utf8").includes("testHosts"));
  assert.deepEqual(m.host_permissions, ["https://*.instructure.com/*"]);
  // Shadow roots stay closed: only the test build opens them.
  assert.ok(!/openRoots\s*=\s*true/.test(fs.readFileSync(path.join(b.out, "core/ns.js"), "utf8")));
  assert.match(b.stdout, /Lazy modules: [0-9.]+ KB of 410\.0 KB/);
});

// Review Part 2 M7: a stray file in src must never reach the store zip.
test("the build fails on a stray file in src", () => {
  for (const stray of [".DS_Store", "core/injector.js.bak", "widgets/notes.test.js~"]) {
    const src = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "easelSrc")), "src");
    fs.cpSync(path.join(ROOT, "src"), src, { recursive: true });
    fs.writeFileSync(path.join(src, stray), "x");
    const b = build(["--src", src]);
    assert.equal(b.code, 1, stray);
    assert.ok((b.stderr + b.stdout).includes(stray), stray + ": " + b.stderr);
  }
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
  assert.ok(!("scripts" in m.background), "the test build loads like the Chrome build");
  assert.match(fs.readFileSync(path.join(b.out, "core/ns.js"), "utf8"), /CO\.openRoots = true;/);
  for (const f of manifestFiles(m)) assert.ok(fs.existsSync(path.join(b.out, f)), f);
});

// A small zip reader, written apart from the build's zip writer so a bug in
// one is not hidden by the same bug in the other.
function readZip(file) {
  const zlib = require("node:zlib");
  const buf = fs.readFileSync(file);
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  assert.ok(eocd >= 0, "no end of central directory");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const entries = new Map();
  for (let n = 0; n < count; n++) {
    assert.equal(buf.readUInt32LE(p), 0x02014b50, "bad central header");
    const method = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16);
    const compSize = buf.readUInt32LE(p + 20);
    const size = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    assert.equal(buf.readUInt32LE(local), 0x04034b50, "bad local header " + name);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + compSize);
    const data = method === 8 ? zlib.inflateRawSync(raw) : Buffer.from(raw);
    assert.equal(data.length, size, name);
    assert.equal(testCrc(data), crc, "crc " + name);
    entries.set(name, data);
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

// Bit by bit CRC32, written apart from the build's table version, so the
// check works on Node versions without zlib.crc32 and cannot compare a
// stored value with itself (review part 2 W6).
function testCrc(buf) {
  let c = 0xffffffff;
  for (const byte of buf) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}

// The build's own marker file (see outGuard.mjs) is never shipped.
function relFiles(dir) {
  return walk(dir).map((f) => path.relative(dir, f).split(path.sep).join("/")).filter((f) => f !== ".easelBuild").sort();
}

test("firefox build adjusts the manifest and keeps every file", () => {
  const b = build(["--firefox"]);
  assert.equal(b.code, 0, b.stderr + b.stdout);
  const m = JSON.parse(fs.readFileSync(path.join(b.out, "manifest.json"), "utf8"));
  assert.ok(!("minimum_chrome_version" in m));
  assert.deepEqual(m.browser_specific_settings, { gecko: { id: "easel@users.noreply.github.com", strict_min_version: "128.0",
    data_collection_permissions: { required: ["none"] } } });
  // Firefox 121 and later starts the page from scripts, Chrome uses the worker.
  assert.equal(m.background.service_worker, "background/serviceWorker.js");
  assert.deepEqual(m.background.scripts, depsList(), "built from DEPS, in the same order");
  assert.ok(!(m.permissions || []).includes("userScripts"), "userScripts must never be a required permission");
  assert.deepEqual(m.host_permissions, ["https://*.instructure.com/*"]);
  assert.deepEqual(m.optional_host_permissions, ["https://*/*"]);
  for (const f of manifestFiles(m)) assert.ok(fs.existsSync(path.join(b.out, f)), f);
  // Nothing else changes: the source manifest plus the three edits.
  const src = JSON.parse(fs.readFileSync(path.join(ROOT, "src/manifest.json"), "utf8"));
  delete src.minimum_chrome_version;
  src.browser_specific_settings = m.browser_specific_settings;
  src.background.scripts = depsList();
  assert.deepEqual(m, src);
  assert.match(b.stdout, /Checked statically/);
  assert.match(b.stdout.trim(), /Firefox build not run in a browser here$/);
  assert.ok(!fs.readFileSync(path.join(b.out, "core/ns.js"), "utf8").includes("testHosts"));
});

test("firefox build refuses userScripts as a required permission", () => {
  const src = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "easelSrc")), "src");
  fs.cpSync(path.join(ROOT, "src"), src, { recursive: true });
  const file = path.join(src, "manifest.json");
  const m = JSON.parse(fs.readFileSync(file, "utf8"));
  m.permissions.push("userScripts");
  fs.writeFileSync(file, JSON.stringify(m, null, 2));
  const b = build(["--firefox", "--src", src]);
  assert.equal(b.code, 1);
  assert.match(b.stderr, /userScripts/);
});

test("the Chrome build refuses background.scripts in the source manifest", () => {
  const src = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "easelSrc")), "src");
  fs.cpSync(path.join(ROOT, "src"), src, { recursive: true });
  const file = path.join(src, "manifest.json");
  const m = JSON.parse(fs.readFileSync(file, "utf8"));
  m.background.scripts = depsList();
  fs.writeFileSync(file, JSON.stringify(m, null, 2));
  const b = build(["--src", src]);
  assert.equal(b.code, 1);
  assert.match(b.stderr, /background\.scripts/);
});

test("every build fails when a DEPS file is missing", () => {
  const src = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "easelSrc")), "src");
  fs.cpSync(path.join(ROOT, "src"), src, { recursive: true });
  fs.rmSync(path.join(src, "background/feeds.js"));
  for (const args of [[], ["--firefox"]]) {
    const b = build(["--src", src, ...args]);
    assert.equal(b.code, 1, args.join(" "));
    assert.match(b.stderr, /DEPS: background\/feeds\.js/, args.join(" "));
  }
});

test("firefox and test builds cannot be mixed", () => {
  const b = build(["--firefox", "--test"]);
  assert.equal(b.code, 1);
  assert.match(b.stderr, /--firefox/);
});

test("zip writes both packages with manifest.json at the root, and the chrome build is unchanged", () => {
  const plainBuild = build([]);
  assert.equal(plainBuild.code, 0, plainBuild.stderr);
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), "easelDist"));
  const r = spawnSync(process.execPath, [path.join(ROOT, "tools/build.mjs"), "--zip", "--dist", dist], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.match(r.stdout, /Firefox build not run in a browser here/);
  // Same files, same bytes, whether --zip was given or not.
  const chromeDir = path.join(dist, "chrome");
  assert.deepEqual(relFiles(chromeDir), relFiles(plainBuild.out));
  for (const f of relFiles(plainBuild.out)) {
    assert.ok(fs.readFileSync(path.join(chromeDir, f)).equals(fs.readFileSync(path.join(plainBuild.out, f))), f);
  }
  for (const [zipName, dir] of [["easelChrome.zip", chromeDir], ["easelFirefox.zip", path.join(dist, "firefox")]]) {
    const entries = readZip(path.join(dist, zipName));
    assert.ok(entries.has("manifest.json"), zipName);
    assert.deepEqual([...entries.keys()].sort(), relFiles(dir), zipName);
    for (const [name, data] of entries) assert.ok(data.equals(fs.readFileSync(path.join(dir, name))), zipName + " " + name);
  }
  const fx = JSON.parse(readZip(path.join(dist, "easelFirefox.zip")).get("manifest.json").toString("utf8"));
  assert.equal(fx.browser_specific_settings.gecko.id, "easel@users.noreply.github.com");
  const ch = JSON.parse(readZip(path.join(dist, "easelChrome.zip")).get("manifest.json").toString("utf8"));
  assert.equal(ch.minimum_chrome_version, "121");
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
  // The feed download names no host of its own, sends no cookies, checks
  // where a followed redirect ended (Stage 7B plan), and has one fetch.
  const feeds = fs.readFileSync(FEED_FETCH, "utf8");
  assert.deepEqual(feeds.match(/https?:\/\/[a-z0-9.-]+/gi) || [], []);
  assert.ok(feeds.includes('credentials: "omit"'));
  assert.ok(feeds.includes('redirect: "follow"'));
  assert.ok(feeds.includes("end.hostname.toLowerCase() !== host"));
  assert.equal((feeds.match(/globalThis\.fetch\(/g) || []).length, 1);
  const api = fs.readFileSync(FETCH_ALLOWED, "utf8");
  assert.ok(!/method:\s*"(POST|PUT|DELETE|PATCH)"/.test(api));
});
