// node tools/audit.mjs [--src dir]
// Size table and safety scans over the extension source. It reads src, not
// dist, so a finding points at the file to fix. Exits 1 on any finding.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

export const LIMITS = Object.freeze({ core: 150 * 1024, lazy: 420 * 1024, package: 1024 * 1024 });

// The only files allowed to reach the network: the Canvas data client, the
// calendar feed download and the Google font download.
const FETCH_FILES = new Set(["api/canvasApi.js", "background/feeds.js", "options/fontsFetch.js"]);
// Reading a file packaged in the extension is not a network request.
const PACKAGED_FETCH = /\bfetch\s*\(\s*ext\.runtime\.getURL\s*\(/g;
// The local test host, and the SVG namespace, which is a name, not an address.
const HTTP_ALLOWED = ["http://127.0.0.1", "http://www.w3.org/2000/svg"];
const DASHES = new RegExp("[" + String.fromCharCode(0x2013) + String.fromCharCode(0x2014) + "]");
const TEXT_EXT = /\.(js|mjs|cjs|css|html|json|md|txt|svg)$/i;
// Anything else in src would ship in the store zip unchecked.
const BINARY_EXT = /\.(png)$/i;

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    out.push({ full, isDir: entry.isDirectory() });
    if (entry.isDirectory()) walk(full, out);
  }
  return out;
}

// Blanks out JavaScript comments and keeps strings, template text and regex
// literals, so a rule never fires on prose and never misses code hidden
// behind a "//" inside a string. Newlines stay, so line numbers still match.
export function stripJsComments(text) {
  let out = "";
  let i = 0;
  const n = text.length;
  const blank = (s) => s.replace(/[^\n]/g, " ");
  const regexBefore = /[(,=:[!&|?{};+\-*%<>~^]/;
  while (i < n) {
    const c = text[i];
    const d = text[i + 1];
    if (c === "/" && d === "/") {
      let j = text.indexOf("\n", i);
      if (j < 0) j = n;
      out += blank(text.slice(i, j));
      i = j;
      continue;
    }
    if (c === "/" && d === "*") {
      let j = text.indexOf("*/", i + 2);
      j = j < 0 ? n : j + 2;
      out += blank(text.slice(i, j));
      i = j;
      continue;
    }
    if (c === "\"" || c === "'" || c === "`") {
      let j = i + 1;
      while (j < n && text[j] !== c) {
        if (text[j] === "\\") j++;
        else if (c !== "`" && text[j] === "\n") break;
        j++;
      }
      out += text.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    if (c === "/") {
      const before = out.replace(/\s+$/, "");
      const prev = before[before.length - 1] || "";
      const word = /([A-Za-z_$]+)$/.exec(before);
      if (prev === "" || regexBefore.test(prev) || (word && /^(return|typeof|case|in|of|void|delete|new)$/.test(word[1]))) {
        let j = i + 1;
        let inClass = false;
        while (j < n && text[j] !== "\n") {
          if (text[j] === "\\") j++;
          else if (text[j] === "[") inClass = true;
          else if (text[j] === "]") inClass = false;
          else if (text[j] === "/" && !inClass) break;
          j++;
        }
        out += text.slice(i, j + 1);
        i = j + 1;
        continue;
      }
    }
    out += c;
    i++;
  }
  return out;
}

function stripOtherComments(text, ext) {
  const blank = (m) => m.replace(/[^\n]/g, " ");
  if (ext === "css") return text.replace(/\/\*[\s\S]*?\*\//g, blank);
  if (ext === "html" || ext === "svg") return text.replace(/<!--[\s\S]*?-->/g, blank);
  return text;
}

function parseManifest(src) {
  return JSON.parse(readFileSync(join(src, "manifest.json"), "utf8"));
}

function parseModules(src) {
  try {
    const text = readFileSync(join(src, "background/lazy.js"), "utf8");
    const m = /const MODULES = (\{.*\});/.exec(text);
    return m ? JSON.parse(m[1]) : {};
  } catch (_) {
    return {};
  }
}

function parseDeps(src) {
  try {
    const m = /const DEPS = (\[[^\]]*\]);/.exec(readFileSync(join(src, "background/serviceWorker.js"), "utf8"));
    return m ? JSON.parse(m[1]) : [];
  } catch (_) {
    return [];
  }
}

// Each file gets exactly one group, first match wins, so the totals add up.
function groupsFor(src) {
  const manifest = parseManifest(src);
  const groups = new Map();
  for (const cs of manifest.content_scripts || []) {
    for (const f of [...(cs.js || []), ...(cs.css || [])]) if (!groups.has(f)) groups.set(f, "core");
  }
  for (const [name, files] of Object.entries(parseModules(src))) {
    for (const f of Array.isArray(files) ? files : []) if (!groups.has(f)) groups.set(f, "lazy " + name);
  }
  // The background list lives in DEPS, not the manifest (Chrome warns about
  // background.scripts), so it is read from the worker the same way.
  for (const f of [...parseDeps(src), manifest.background && manifest.background.service_worker]) if (f && !groups.has(f)) groups.set(f, "background");
  // Shared helpers that only the popup or the settings page load count as
  // pages, read from the script and style tags of those pages.
  for (const page of [manifest.action && manifest.action.default_popup, manifest.options_ui && manifest.options_ui.page]) {
    if (!page) continue;
    let html = "";
    try {
      html = readFileSync(join(src, page), "utf8");
    } catch (_) {
      continue;
    }
    for (const m of html.matchAll(/\b(?:src|href)="([^"#?]+)"/g)) {
      const rel = new URL(m[1], "https://x.invalid/" + page).pathname.slice(1);
      if (!groups.has(rel)) groups.set(rel, "pages");
    }
    // The settings page loads most of its scripts from a list in start.js,
    // so it can stay blank inside a frame until its nonce is checked.
    let list = "";
    try {
      list = readFileSync(join(src, dirname(page), "start.js"), "utf8");
    } catch (_) {
      list = "";
    }
    const m = /const SCRIPTS = \[([^\]]*)\]/.exec(list);
    for (const s of m ? m[1].matchAll(/"([^"]+)"/g) : []) {
      const rel = new URL(s[1], "https://x.invalid/" + page).pathname.slice(1);
      if (!groups.has(rel)) groups.set(rel, "pages");
    }
  }
  return groups;
}

function groupOf(rel, groups) {
  if (groups.has(rel)) return groups.get(rel);
  if (rel.startsWith("popup/") || rel.startsWith("options/")) return "pages";
  if (rel.startsWith("icons/") || rel === "manifest.json") return "icons and config";
  return "other";
}

function scanText(rel, text, findings) {
  const add = (rule, line, what) => findings.push({ rule, file: rel, line, what });
  const lineOf = (s, index) => s.slice(0, index).split("\n").length;
  const ext = (/\.([a-z]+)$/i.exec(rel) || ["", ""])[1].toLowerCase();

  const dash = DASHES.exec(text);
  if (dash) add("dash", lineOf(text, dash.index), "an en or em dash");

  const isJs = ext === "js" || ext === "mjs" || ext === "cjs";
  const code = isJs ? stripJsComments(text) : stripOtherComments(text, ext);

  for (const m of code.matchAll(/http:\/\/[^\s"'`)<>]*/g)) {
    if (HTTP_ALLOWED.some((ok) => m[0] === ok || m[0].startsWith(ok + "/"))) continue;
    add("http", lineOf(code, m.index), m[0]);
  }
  if (!isJs) return;

  const lines = code.split("\n");
  lines.forEach((line, idx) => {
    const n = idx + 1;
    // A bare word catches direct, indirect ((0, eval)) and bracket
    // (window["eval"]) calls alike, since strings are kept in the code.
    if (/\beval\b/.test(line)) add("eval", n, "eval");
    if (/\bnew\s+Function\b/.test(line)) add("newFunction", n, "new Function");
    else if (/(^|[^.\w$])Function\s*\(/.test(line)) add("function", n, "Function(");
    if (/\bdocument\s*\.\s*write(ln)?\s*\(/.test(line)) add("documentWrite", n, "document.write");
    if (rel !== "core/ns.js" && /\bchrome\s*\./.test(line)) add("chrome", n, "chrome. outside core/ns.js, use CO.ext");
    if (!FETCH_FILES.has(rel) && /\bfetch\s*(\(|\.\s*(call|apply|bind)\b)/.test(line.replace(PACKAGED_FETCH, ""))) add("fetch", n, "fetch outside the three network files");
    const assign = /(?:\.(innerHTML|outerHTML)|\[\s*["'`](innerHTML|outerHTML)["'`]\s*\])\s*(\+?=)(?!=)\s*(.*)$/.exec(line);
    if (assign && (assign[3] === "+=" || !/^("[^"\\]*"|'[^'\\]*'|`[^`\\$]*`)\s*;?\s*$/.test(assign[4]))) add("innerHTML", n, (assign[1] || assign[2]) + " from a value");
    if (/\.insertAdjacentHTML\s*\(/.test(line)) add("innerHTML", n, "insertAdjacentHTML");
    if (/\.srcdoc\s*=(?!=)|setAttribute\s*\(\s*["'`]srcdoc/.test(line)) add("innerHTML", n, "srcdoc");
    if (/\b(setHTMLUnsafe|createContextualFragment|DOMParser)\b/.test(line)) add("innerHTML", n, "HTML parsing");
    if (/\b(XMLHttpRequest|WebSocket|EventSource|sendBeacon)\b|\bnew\s+Image\b/.test(line)) add("network", n, "a request outside fetch");
    if (/\bset(Timeout|Interval)\s*\(\s*["'`]/.test(line)) add("stringTimer", n, "a timer that runs a string");
    if (/(^|[^.\w$])import\s*\(/.test(line)) add("import", n, "dynamic import(");
  });
}

export function audit(src) {
  const groups = groupsFor(src);
  const files = [];
  const findings = [];
  for (const { full, isDir } of walk(src)) {
    const rel = relative(src, full).split(sep).join("/");
    const base = rel.split("/").pop();
    if (base.includes("-")) findings.push({ rule: "hyphenName", file: rel, line: 0, what: "a hyphen in a " + (isDir ? "folder" : "file") + " name" });
    if (isDir) continue;
    const size = statSync(full).size;
    files.push({ rel, size, group: groupOf(rel, groups) });
    if (TEXT_EXT.test(rel)) scanText(rel, readFileSync(full, "utf8"), findings);
    else if (!BINARY_EXT.test(rel)) findings.push({ rule: "fileType", file: rel, line: 0, what: "a file type the audit cannot check" });
  }
  // The build writes options/embed.html as a copy of the settings page, so
  // the package holds that page twice even though the source holds it once.
  const settingsPage = files.find((f) => f.rel === "options/options.html");
  if (settingsPage && !files.some((f) => f.rel === "options/embed.html")) files.push({ rel: "options/embed.html", size: settingsPage.size, group: settingsPage.group });
  files.sort((a, b) => (a.group === b.group ? a.rel.localeCompare(b.rel) : a.group.localeCompare(b.group)));
  const sum = (pick) => files.filter(pick).reduce((s, f) => s + f.size, 0);
  const totals = {
    core: sum((f) => f.group === "core"),
    lazy: sum((f) => f.group.startsWith("lazy ")),
    package: sum(() => true),
  };
  for (const [key, label] of [["core", "Core scripts"], ["lazy", "Lazy modules"], ["package", "Package"]]) {
    if (totals[key] > LIMITS[key]) findings.push({ rule: "budget", file: "", line: 0, what: label + " over " + kb(LIMITS[key]) });
  }
  return { files, totals, findings };
}

function kb(n) {
  return (n / 1024).toFixed(1) + " KB";
}

export function formatFinding(f) {
  return "[" + f.rule + "] " + (f.file ? f.file + (f.line ? ":" + f.line : "") + ": " : "") + f.what;
}

function main() {
  const args = process.argv.slice(2);
  const i = args.indexOf("--src");
  const src = i >= 0 ? args[i + 1] : join(ROOT, "src");
  const { files, totals, findings } = audit(src);
  const width = Math.max(...files.map((f) => f.group.length), 5);
  console.log("Group".padEnd(width) + "  " + "Size".padStart(9) + "  File");
  for (const f of files) console.log(f.group.padEnd(width) + "  " + kb(f.size).padStart(9) + "  " + f.rel);
  console.log("");
  console.log("Core scripts: " + kb(totals.core) + " of " + kb(LIMITS.core));
  console.log("Lazy modules: " + kb(totals.lazy) + " of " + kb(LIMITS.lazy));
  console.log("Package: " + kb(totals.package) + " of " + kb(LIMITS.package));
  console.log("");
  console.log("Ten largest files:");
  for (const f of [...files].sort((a, b) => b.size - a.size).slice(0, 10)) console.log("  " + kb(f.size).padStart(9) + "  " + f.rel);
  console.log("");
  for (const f of findings) console.error("Finding " + formatFinding(f));
  console.log(findings.length + " findings");
  if (findings.length) process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
