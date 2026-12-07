"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/colour.js", "core/tokens.js", "core/gradient.js", "core/keys.js", "config/schema.js", "look/fonts.js", "options/fontCss.js"], { URL });
const F = CO.fonts;

// Written to look like a real Google Fonts reply: Cyrillic, Latin
// extended and Latin blocks for two weights.
const GOOGLE_CSS = `/* cyrillic */
@font-face {
  font-family: 'Open Sans';
  font-style: normal;
  font-weight: 400;
  font-stretch: 100%;
  font-display: swap;
  src: url(https://fonts.gstatic.com/s/opensans/v40/memvYaGs-cyr.woff2) format('woff2');
  unicode-range: U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116;
}
/* latin-ext */
@font-face {
  font-family: 'Open Sans';
  font-style: normal;
  font-weight: 400;
  src: url(https://fonts.gstatic.com/s/opensans/v40/memvYaGs-ext.woff2) format('woff2');
  unicode-range: U+0100-02BA, U+02BD-02C5, U+1E00-1EFF;
}
/* latin */
@font-face {
  font-family: 'Open Sans';
  font-style: normal;
  font-weight: 400;
  src: url(https://fonts.gstatic.com/s/opensans/v40/memvYaGs-lat400.woff2) format('woff2');
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308;
}
/* cyrillic */
@font-face {
  font-family: 'Open Sans';
  font-style: normal;
  font-weight: 700;
  src: url(https://fonts.gstatic.com/s/opensans/v40/memvYaGs-cyr700.woff2) format('woff2');
  unicode-range: U+0400-045F;
}
/* latin */
@font-face {
  font-family: 'Open Sans';
  font-style: normal;
  font-weight: 700;
  src: url(https://fonts.gstatic.com/s/opensans/v40/memvYaGs-lat700.woff2) format('woff2');
  unicode-range: U+0000-00FF, U+0131;
}
/* latin from somewhere else */
@font-face {
  font-family: 'Open Sans';
  font-style: italic;
  font-weight: 400;
  src: url(https://evil.example/x.woff2) format('woff2');
  unicode-range: U+0000-00FF;
}`;

test("parseFontCss keeps only latin files from fonts.gstatic.com", () => {
  const r = plain(F.parseFontCss(GOOGLE_CSS));
  assert.equal(r.family, "Open Sans");
  assert.deepEqual(r.files, [
    { weight: 400, style: "normal", url: "https://fonts.gstatic.com/s/opensans/v40/memvYaGs-lat400.woff2" },
    { weight: 700, style: "normal", url: "https://fonts.gstatic.com/s/opensans/v40/memvYaGs-lat700.woff2" },
  ]);
  for (const f of r.files) assert.equal(new URL(f.url).host, "fonts.gstatic.com");
});

test("parseFontCss drops other hosts, plain http, other files and junk", () => {
  const block = (src, range = "U+0000-00FF") => "@font-face { font-family: 'X'; font-weight: 400; src: url(" + src + "); unicode-range: " + range + "; }";
  assert.deepEqual(plain(F.parseFontCss(block("https://evil.example/a.woff2")).files), []);
  assert.deepEqual(plain(F.parseFontCss(block("http://fonts.gstatic.com/a.woff2")).files), []);
  assert.deepEqual(plain(F.parseFontCss(block("https://fonts.gstatic.com/a.ttf")).files), []);
  assert.deepEqual(plain(F.parseFontCss(block("https://fonts.gstatic.com.evil.example/a.woff2")).files), []);
  assert.deepEqual(plain(F.parseFontCss("not css at all")).files, []);
  assert.deepEqual(plain(F.parseFontCss(null)).files, []);
  const noRange = "@font-face { font-family: 'X'; src: url('https://fonts.gstatic.com/a.woff2') format('woff2'); }";
  assert.equal(F.parseFontCss(noRange).files.length, 1);
  assert.equal(F.parseFontCss(noRange).files[0].weight, 400);
});

test("parseFontCss returns at most 4 files", () => {
  const many = Array.from({ length: 9 }, (_, i) => "@font-face { font-family: 'X'; font-weight: " + (100 + i * 100)
    + "; src: url(https://fonts.gstatic.com/" + i + ".woff2); }").join("\n");
  assert.equal(F.parseFontCss(many).files.length, 4);
});

test("parseFontCss can be pointed at the test origin only by name", () => {
  const css = "@font-face { font-family: 'Mock Sans'; src: url(http://127.0.0.1:4000/fontfile/a.woff2); }";
  assert.equal(F.parseFontCss(css).files.length, 0);
  assert.equal(F.parseFontCss(css, { fileOrigin: "http://127.0.0.1:4000" }).files.length, 1);
});

test("validFamily accepts short plain names only", () => {
  assert.equal(F.validFamily("Open Sans"), true);
  assert.equal(F.validFamily("Roboto"), true);
  assert.equal(F.validFamily("a;b"), false);
  assert.equal(F.validFamily('x" y'), false);
  assert.equal(F.validFamily("one two three four"), false);
  assert.equal(F.validFamily(""), false);
  assert.equal(F.validFamily("   "), false);
  assert.equal(F.validFamily(7), false);
});

test("familyKey is stable and plain", () => {
  assert.equal(F.familyKey("Open Sans"), "opensans");
  assert.equal(F.familyKey("Mock Sans"), "mocksans");
});

test("stored font entries are checked before use", () => {
  const ok = { family: "Mock Sans", files: [{ weight: 400, style: "normal", base64: "AAAA" }], bytes: 3 };
  assert.equal(F.validEntry(ok), true);
  for (const bad of [null, {}, { ...ok, family: "a;b" }, { ...ok, files: [] }, { ...ok, files: [{ weight: 400, style: "x", base64: "AAAA" }] },
    { ...ok, files: [{ weight: 400, style: "normal", base64: "AA!A" }] }]) {
    assert.equal(F.validEntry(bad), false, JSON.stringify(bad));
  }
});
