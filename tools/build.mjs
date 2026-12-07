// node tools/build.mjs [--test | --firefox] [--zip] [--out dir] [--dist dir] [--src dir]
// Copies src into dist, adjusts the manifest for the chosen build, checks the
// result and prints the size budget. --zip builds Chrome and Firefox and
// writes dist/easelChrome.zip and dist/easelFirefox.zip. Exits 1 when a
// check fails.
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, appendFileSync, mkdirSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateRawSync } from "node:zlib";
import { tmpdir } from "node:os";
import { audit, formatFinding } from "./audit.mjs";
import { MARKER, outProblem, valueProblem } from "./outGuard.mjs";
import { embedPage } from "./embedPage.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PACKAGE_LIMIT = 1024 * 1024;
const CORE_LIMIT = 150 * 1024;
// All lazy modules together, not each one.
const LAZY_LIMIT = 420 * 1024;
const TEST_MATCH = "http://127.0.0.1/*";
const TEST_HOST_PERMISSION = "https://canvas.myschool.test/*";
// The mock calendar feed host, so the test build never needs a prompt.
const TEST_FEED_PERMISSION = "https://feeds.myschool.test/*";

// An id is required for Firefox storage and permissions to survive a
// restart. The users.noreply address form needs no domain of our own.
const GECKO = Object.freeze({
  id: "easel@users.noreply.github.com",
  strict_min_version: "128.0",
  data_collection_permissions: { required: ["none"] },
});
// Keys Firefox does not understand. They only cause warnings today, but a
// clean manifest keeps a store review simple.
const CHROME_ONLY_KEYS = ["minimum_chrome_version", "key", "update_url", "side_panel", "offline_enabled"];

const args = process.argv.slice(2);
const isTest = args.includes("--test");
const isFirefox = args.includes("--firefox");
const isZip = args.includes("--zip");
function option(name) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
}
// --src lets the build tests point at a broken copy of the source.
const SRC = option("--src") || join(ROOT, "src");
const DIST = option("--dist") || join(ROOT, "dist");

// The marker only tells a later build the folder is its own; it is never
// measured or packaged.
function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.name === MARKER) continue;
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

function namedFiles(manifest) {
  const named = new Set();
  for (const f of Object.values(manifest.icons || {})) named.add(f);
  if (manifest.action && manifest.action.default_popup) named.add(manifest.action.default_popup);
  if (manifest.options_ui) named.add(manifest.options_ui.page);
  if (manifest.background.service_worker) named.add(manifest.background.service_worker);
  for (const f of manifest.background.scripts || []) named.add(f);
  return named;
}

// Chrome 121 and later warns about background.scripts in a version 3
// manifest, so the source manifest only names the service worker and the
// Firefox build adds the page list from DEPS, the list the worker imports.
function backgroundScripts(src) {
  const sw = readFileSync(join(src, "background/serviceWorker.js"), "utf8");
  const m = /const DEPS = (\[[^\]]*\]);/.exec(sw);
  return m ? [...JSON.parse(m[1]), "background/serviceWorker.js"] : null;
}

function firefoxManifest(manifest, scripts) {
  const m = { ...manifest, background: { ...manifest.background, scripts: [...scripts] } };
  for (const k of CHROME_ONLY_KEYS) delete m[k];
  m.browser_specific_settings = { gecko: { ...GECKO, data_collection_permissions: { required: [...GECKO.data_collection_permissions.required] } } };
  return m;
}

// Each Firefox check is listed so the output says exactly what was looked
// at without a browser.
function firefoxChecks(manifest, out) {
  const results = [];
  const check = (label, ok) => results.push({ label, ok });
  check("manifest_version is 3", manifest.manifest_version === 3);
  check("no Chrome only keys (" + CHROME_ONLY_KEYS.join(", ") + ")", CHROME_ONLY_KEYS.every((k) => !(k in manifest)));
  const g = manifest.browser_specific_settings && manifest.browser_specific_settings.gecko;
  check("gecko id is " + GECKO.id, Boolean(g) && g.id === GECKO.id);
  check("gecko strict_min_version is " + GECKO.strict_min_version, Boolean(g) && g.strict_min_version === GECKO.strict_min_version);
  check("gecko data_collection_permissions says none", Boolean(g) && JSON.stringify(g.data_collection_permissions) === '{"required":["none"]}');
  check("background.scripts is a list (Firefox starts the page from it)", Array.isArray(manifest.background.scripts) && manifest.background.scripts.length > 0);
  check("background.scripts matches DEPS in serviceWorker.js", JSON.stringify(manifest.background.scripts) === JSON.stringify(backgroundScripts(SRC)));
  check("background.service_worker kept for Chrome", typeof manifest.background.service_worker === "string");
  check("userScripts is not a required permission", !(manifest.permissions || []).includes("userScripts"));
  check("userScripts, if listed, is only optional", !(manifest.optional_permissions || []).length
    || (manifest.optional_permissions || []).every((p) => p === "userScripts"));
  check("every file the manifest names exists", [...namedFiles(manifest)].every((f) => existsSync(join(out, f))));
  return results;
}

function buildOne(target, OUT) {
  const problems = [];
  const lines = [];
  const refused = outProblem(OUT, { root: ROOT, src: SRC, tmp: tmpdir() });
  if (refused) return { problems: [refused], lines: [] };
  rmSync(OUT, { recursive: true, force: true });
  cpSync(SRC, OUT, { recursive: true });
  writeFileSync(join(OUT, MARKER), "Written by tools/build.mjs. This folder is replaced by the next build.\n");
  // The Customise panel's frame is the settings page under a second name,
  // and only that name is web accessible. start.js runs it only inside a
  // frame whose nonce the service worker accepts, so a website can never
  // open the real settings page, nor this copy at the top of a window.
  // The copy leaves out every data-full-only section (see embedPage.mjs).
  const settingsPage = join(OUT, "options/options.html");
  if (existsSync(settingsPage)) {
    try {
      writeFileSync(join(OUT, "options/embed.html"), embedPage(readFileSync(settingsPage, "utf8")));
    } catch (err) {
      problems.push(err.message);
    }
  }

  const manifestPath = join(OUT, "manifest.json");
  let manifest = JSON.parse(readFileSync(manifestPath, "utf8"));

  if (target === "test") {
    manifest.name += " (TEST BUILD)";
    manifest.host_permissions = [...(manifest.host_permissions || []), TEST_HOST_PERMISSION, TEST_FEED_PERMISSION, TEST_MATCH];
    // The Customise panel's frame must load on the local test host too.
    for (const war of manifest.web_accessible_resources || []) war.matches = [...war.matches, TEST_MATCH];
    for (const cs of manifest.content_scripts) {
      cs.matches.push(TEST_MATCH);
      // Mirror the quiz exclusion for plain http so the test build behaves like the real one.
      cs.exclude_matches = [...(cs.exclude_matches || []), "http://*/courses/*/quizzes/*/take*"];
    }
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
    // Lets the injector paint the local test server, which no real settings can allow.
    // openRoots lets the tests look inside Easel's shadow roots, which the
    // release build closes.
    appendFileSync(join(OUT, "core/ns.js"), '\nglobalThis.CO.testHosts = ["127.0.0.1"];\nglobalThis.CO.openRoots = true;\n');
  }
  // One source of truth for the background file list.
  const deps = backgroundScripts(SRC);
  if (!deps) problems.push("serviceWorker.js has no DEPS array");
  if (target === "firefox" && deps) {
    manifest = firefoxManifest(manifest, deps);
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
  } else if (target !== "firefox" && manifest.background.scripts) {
    problems.push("The Chrome manifest must not list background.scripts (Chrome warns about it); the Firefox build adds it from DEPS");
  }

  // Every file the manifest names must exist.
  const named = namedFiles(manifest);
  const core = new Set();
  for (const cs of manifest.content_scripts) {
    for (const f of [...(cs.js || []), ...(cs.css || [])]) {
      named.add(f);
      core.add(f);
    }
  }
  for (const war of manifest.web_accessible_resources || []) for (const f of war.resources || []) named.add(f);
  for (const f of named) if (!existsSync(join(OUT, f))) problems.push("Missing file named in the manifest: " + f);
  // The worker imports DEPS at run time, so every build must ship them even
  // where the manifest does not name them.
  for (const f of deps || []) if (!existsSync(join(OUT, f))) problems.push("Missing file named in DEPS: " + f);

  // Lazy modules: parsed the same way as DEPS, and every file must exist.
  const lazySizeFiles = new Set();
  const lazySource = readFileSync(join(SRC, "background/lazy.js"), "utf8");
  const modulesMatch = /const MODULES = (\{.*\});/.exec(lazySource);
  if (!modulesMatch) {
    problems.push("lazy.js has no MODULES object");
  } else {
    let modules = {};
    try {
      modules = JSON.parse(modulesMatch[1]);
    } catch (_) {
      problems.push("MODULES in lazy.js is not JSON");
    }
    for (const [name, files] of Object.entries(modules)) {
      if (!Array.isArray(files)) {
        problems.push("Lazy module " + name + " is not a list");
        continue;
      }
      for (const f of files) {
        if (!existsSync(join(OUT, f))) problems.push("Missing file named in lazy module " + name + ": " + f);
        else lazySizeFiles.add(f);
      }
    }
  }

  // Code safety scans run on the source, so a problem names the file to fix.
  // Budgets are left to the checks below, which measure the built folder.
  for (const f of audit(SRC).findings) if (f.rule !== "budget") problems.push(formatFinding(f));

  const total = walk(OUT).reduce((sum, f) => sum + statSync(f).size, 0);
  const coreSize = [...core].reduce((sum, f) => sum + (existsSync(join(OUT, f)) ? statSync(join(OUT, f)).size : 0), 0);
  const lazySize = [...lazySizeFiles].reduce((sum, f) => sum + statSync(join(OUT, f)).size, 0);
  const kb = (n) => (n / 1024).toFixed(1) + " KB";

  lines.push("Built " + relative(ROOT, OUT) + (target === "test" ? " (test build)" : target === "firefox" ? " (Firefox build)" : ""));
  lines.push("Package size: " + kb(total) + " of " + kb(PACKAGE_LIMIT));
  lines.push("Core scripts: " + kb(coreSize) + " of " + kb(CORE_LIMIT));
  lines.push("Lazy modules: " + kb(lazySize) + " of " + kb(LAZY_LIMIT));
  if (lazySize > LAZY_LIMIT) problems.push("Lazy modules are over 420 KB");
  if (total > PACKAGE_LIMIT) problems.push("Package is over 1 MB");
  if (coreSize > CORE_LIMIT) problems.push("Core scripts are over 150 KB");

  if (target === "firefox") {
    lines.push("Checked statically (no browser):");
    for (const r of firefoxChecks(manifest, OUT)) {
      lines.push("  " + (r.ok ? "ok    " : "FAILED") + " " + r.label);
      if (!r.ok) problems.push("Firefox check failed: " + r.label);
    }
  }
  return { problems, lines };
}

// CRC32 by table, because zlib.crc32 is missing from older Node versions.
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// A plain zip writer: deflate per file, a central directory, no zip64
// (the package is far below 4 GB). A fixed date keeps the zip the same for
// the same files, which makes two release builds easy to compare.
function writeZip(dir, zipPath) {
  const DOS_TIME = 0;
  const DOS_DATE = (0 << 9) | (1 << 5) | 1;
  const files = walk(dir).map((f) => relative(dir, f).split(sep).join("/")).sort();
  const parts = [];
  const central = [];
  let offset = 0;
  for (const name of files) {
    const data = readFileSync(join(dir, name));
    const deflated = deflateRawSync(data, { level: 9 });
    const useDeflate = deflated.length < data.length;
    const body = useDeflate ? deflated : data;
    const nameBuf = Buffer.from(name, "utf8");
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(useDeflate ? 8 : 0, 8);
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    parts.push(local, nameBuf, body);
    const head = Buffer.alloc(46);
    head.writeUInt32LE(0x02014b50, 0);
    head.writeUInt16LE(20, 4);
    head.writeUInt16LE(20, 6);
    head.writeUInt16LE(0x0800, 8);
    head.writeUInt16LE(useDeflate ? 8 : 0, 10);
    head.writeUInt16LE(DOS_TIME, 12);
    head.writeUInt16LE(DOS_DATE, 14);
    head.writeUInt32LE(crc, 16);
    head.writeUInt32LE(body.length, 20);
    head.writeUInt32LE(data.length, 24);
    head.writeUInt16LE(nameBuf.length, 28);
    head.writeUInt32LE(offset, 42);
    central.push(head, nameBuf);
    offset += local.length + nameBuf.length + body.length;
  }
  const centralBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  mkdirSync(dirname(zipPath), { recursive: true });
  writeFileSync(zipPath, Buffer.concat([...parts, centralBuf, end]));
  return statSync(zipPath).size;
}

const problems = [];
const badValue = ["--out", "--dist", "--src"].map((n) => valueProblem(args, n)).find(Boolean);
if (badValue) {
  problems.push(badValue);
} else if (isTest && (isFirefox || isZip)) {
  problems.push("--test cannot be used with --firefox or --zip");
} else if (isZip && option("--out")) {
  problems.push("--zip builds two folders, so use --dist instead of --out");
} else {
  const targets = isZip ? ["chrome", "firefox"] : [isTest ? "test" : isFirefox ? "firefox" : "chrome"];
  const folder = { chrome: "chrome", test: "chromeTest", firefox: "firefox" };
  const zipName = { chrome: "easelChrome.zip", firefox: "easelFirefox.zip" };
  for (const target of targets) {
    const out = option("--out") || join(DIST, folder[target]);
    const r = buildOne(target, out);
    for (const line of r.lines) console.log(line);
    problems.push(...r.problems);
    if (isZip && !r.problems.length) {
      const zipPath = join(DIST, zipName[target]);
      console.log("Wrote " + relative(ROOT, zipPath) + " (" + (writeZip(out, zipPath) / 1024).toFixed(1) + " KB)");
    }
  }
}

if (problems.length) {
  for (const p of problems) console.error("Problem: " + p);
  process.exit(1);
}
console.log("All checks passed");
if (isFirefox || isZip) console.log("Firefox build not run in a browser here");
