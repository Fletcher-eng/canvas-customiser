"use strict";
// The Customise panel's page is the settings page without its data-full-only
// sections. These tests pin the rule that writes it.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..", "..");
const load = () => import(path.join(ROOT, "tools/embedPage.mjs"));
const settingsHtml = () => fs.readFileSync(path.join(ROOT, "src/options/options.html"), "utf8");

// Every marked element in the real page, found by a plain line walk: each
// marked start tag sits on its own line and its end tag is the first line
// back at the same indent.
function markedLines(html) {
  const lines = html.split("\n");
  const gone = new Set();
  for (let i = 0; i < lines.length; i++) {
    const m = /^(\s*)<(section|div)\b[^>]*data-full-only/.exec(lines[i]);
    if (!m) continue;
    let j = i;
    while (lines[j] !== m[1] + "</" + m[2] + ">") j++;
    for (let k = i; k <= j; k++) gone.add(k);
  }
  return { lines, gone };
}

test("the panel page is the settings page minus exactly its data-full-only sections", async () => {
  const { embedPage } = await load();
  const html = settingsHtml();
  const out = embedPage(html);
  const { lines, gone } = markedLines(html);
  assert.ok(gone.size > 80, "the marked sections were found");
  assert.equal(out, lines.filter((_, i) => !gone.has(i)).join("\n"));
  assert.equal(out.includes("data-full-only"), false);
  // Not one control from those sections is left.
  for (const id of ["customCssEnabled", "customJsEnabled", "exportCustomCode", "customImportFile", "domainInput", "addDomain",
    "feedUrl", "addFeed", "exportSettings", "importFile", "resetAll", "masterReset", "netlogList", "googleFont", "fontDownload"]) {
    assert.equal(out.includes('id="' + id + '"'), false, id);
  }
  // Everything else is still there, the font size and safe mode among them.
  for (const id of ["fontFamily", "fontSize", "fontRemove", "safeMode", "colourRows", "status"]) assert.ok(out.includes('id="' + id + '"'), id);
});

test("the rule counts nested tags, keeps unmarked ones, and fails loudly on what it cannot match", async () => {
  const { embedPage } = await load();
  const page = "<main>\n  <section data-tab=\"a\">\n    <p>keep</p>\n  </section>\n  <section data-full-only data-tab=\"b\">\n"
    + "    <div><div>inner</div></div>\n  </section>\n  <div class=\"x\" data-full-only>\n    <div>also</div>\n  </div>\n"
    + "  <div data-full-only-ish=\"1\">kept, a different attribute</div>\n</main>\n";
  assert.equal(embedPage(page.replace("data-full-only-ish", "data-other")),
    "<main>\n  <section data-tab=\"a\">\n    <p>keep</p>\n  </section>\n  <div data-other=\"1\">kept, a different attribute</div>\n</main>\n");
  // A look alike attribute is never taken for the mark, so the page is refused.
  assert.throws(() => embedPage(page), /something other than a section or a div/);
  assert.throws(() => embedPage("<section data-full-only>\n<div></div>\n"), /no end tag/);
  assert.throws(() => embedPage("<p data-full-only>x</p>"), /something other than a section or a div/);
  assert.equal(embedPage("<div>nothing marked</div>"), "<div>nothing marked</div>");
});

test("the build writes the panel page with this rule and fails when it cannot", () => {
  const src = fs.readFileSync(path.join(ROOT, "tools/build.mjs"), "utf8");
  assert.match(src, /writeFileSync\(join\(OUT, "options\/embed\.html"\), embedPage\(readFileSync\(settingsPage, "utf8"\)\)\)/);
  assert.match(src, /catch \(err\) \{\n\s*problems\.push\(err\.message\);/);
});
