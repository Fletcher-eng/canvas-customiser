// node tools/build.mjs [--test] [--out dir]
// Copies src into dist, adjusts the manifest for the test build, checks the
// result and prints the size budget. Exits 1 when a check fails.
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, appendFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PACKAGE_LIMIT = 1024 * 1024;
const CORE_LIMIT = 150 * 1024;
// All lazy modules together, not each one.
const LAZY_LIMIT = 300 * 1024;
const TEST_MATCH = "http://127.0.0.1/*";
const TEST_HOST_PERMISSION = "https://canvas.myschool.test/*";
// The mock calendar feed host, so the test build never needs a prompt.
const TEST_FEED_PERMISSION = "https://feeds.myschool.test/*";

const args = process.argv.slice(2);
const isTest = args.includes("--test");
const outIndex = args.indexOf("--out");
// --src lets the build tests point at a broken copy of the source.
const srcIndex = args.indexOf("--src");
const SRC = srcIndex >= 0 ? args[srcIndex + 1] : join(ROOT, "src");
const OUT = outIndex >= 0 ? args[outIndex + 1] : join(ROOT, "dist", isTest ? "chromeTest" : "chrome");

const problems = [];

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

rmSync(OUT, { recursive: true, force: true });
cpSync(SRC, OUT, { recursive: true });

const manifestPath = join(OUT, "manifest.json");
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));

if (isTest) {
  manifest.name += " (TEST BUILD)";
  manifest.host_permissions = [...(manifest.host_permissions || []), TEST_HOST_PERMISSION, TEST_FEED_PERMISSION, TEST_MATCH];
  for (const cs of manifest.content_scripts) {
    cs.matches.push(TEST_MATCH);
    // Mirror the quiz exclusion for plain http so the test build behaves like the real one.
    cs.exclude_matches = [...(cs.exclude_matches || []), "http://*/courses/*/quizzes/*/take*"];
  }
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
  // Lets the injector paint the local test server, which no real settings can allow.
  appendFileSync(join(OUT, "core/ns.js"), '\nglobalThis.CO.testHosts = ["127.0.0.1"];\n');
}

// Every file the manifest names must exist.
const named = new Set();
for (const f of Object.values(manifest.icons || {})) named.add(f);
if (manifest.action && manifest.action.default_popup) named.add(manifest.action.default_popup);
if (manifest.options_ui) named.add(manifest.options_ui.page);
if (manifest.background.service_worker) named.add(manifest.background.service_worker);
for (const f of manifest.background.scripts || []) named.add(f);
const core = new Set();
for (const cs of manifest.content_scripts) {
  for (const f of [...(cs.js || []), ...(cs.css || [])]) {
    named.add(f);
    core.add(f);
  }
}
for (const f of named) if (!existsSync(join(OUT, f))) problems.push("Missing file named in the manifest: " + f);

// One source of truth for the background file list.
const sw = readFileSync(join(SRC, "background/serviceWorker.js"), "utf8");
const depsMatch = /const DEPS = (\[[^\]]*\]);/.exec(sw);
if (!depsMatch) {
  problems.push("serviceWorker.js has no DEPS array");
} else {
  const expected = [...JSON.parse(depsMatch[1]), "background/serviceWorker.js"];
  if (JSON.stringify(expected) !== JSON.stringify(manifest.background.scripts)) {
    problems.push("background.scripts does not match DEPS in serviceWorker.js");
  }
}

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

// Code safety checks on the source.
const LITERAL_ASSIGN = /\.innerHTML\s*=\s*("[^"$\\]*"|'[^'$\\]*'|`[^`$\\]*`)\s*;/;
for (const file of walk(SRC)) {
  if (!file.endsWith(".js")) continue;
  const text = readFileSync(file, "utf8");
  const rel = relative(ROOT, file);
  if (/\beval\s*\(/.test(text)) problems.push(rel + " uses eval");
  if (/new\s+Function\b/.test(text)) problems.push(rel + " uses new Function");
  for (const line of text.split("\n")) {
    if (/\.innerHTML\s*=/.test(line) && !LITERAL_ASSIGN.test(line)) problems.push(rel + " assigns innerHTML from a value");
  }
}

const total = walk(OUT).reduce((sum, f) => sum + statSync(f).size, 0);
const coreSize = [...core].reduce((sum, f) => sum + (existsSync(join(OUT, f)) ? statSync(join(OUT, f)).size : 0), 0);
const lazySize = [...lazySizeFiles].reduce((sum, f) => sum + statSync(join(OUT, f)).size, 0);
const kb = (n) => (n / 1024).toFixed(1) + " KB";

console.log("Built " + relative(ROOT, OUT) + (isTest ? " (test build)" : ""));
console.log("Package size: " + kb(total) + " of " + kb(PACKAGE_LIMIT));
console.log("Core scripts: " + kb(coreSize) + " of " + kb(CORE_LIMIT));
console.log("Lazy modules: " + kb(lazySize) + " of " + kb(LAZY_LIMIT));
if (lazySize > LAZY_LIMIT) problems.push("Lazy modules are over 300 KB");
if (total > PACKAGE_LIMIT) problems.push("Package is over 1 MB");
if (coreSize > CORE_LIMIT) problems.push("Core scripts are over 150 KB");

if (problems.length) {
  for (const p of problems) console.error("Problem: " + p);
  process.exit(1);
}
console.log("All checks passed");
