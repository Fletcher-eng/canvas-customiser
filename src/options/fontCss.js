/*
 * fontCss.js: reads the CSS a Google font download returns, on the settings
 * page only. It was in look/fonts.js, which every Canvas page with a font
 * loads, where no font is ever downloaded. Only latin .woff2 files from the
 * one font host survive.
 */
(function () {
  const CO = globalThis.CO;
  const F = CO.fonts;
  if (F.parseFontCss) return;
  const { MAX_FILES, GOOGLE_FILES, STYLES, validFamily } = F;
  const MAX_CSS = 100000;
  const LATIN = "U+0000-00FF";

  function prop(block, name) {
    const m = new RegExp("(?:^|[;{\\s])" + name + "\\s*:\\s*([^;]+)", "i").exec(block);
    return m ? m[1].trim() : null;
  }

  // Only files from the one font host, over https, ending in .woff2 are
  // kept. The test build may name a local origin instead.
  function fileUrl(src, origin) {
    const m = /url\(\s*(['"]?)([^'")\s]+)\1\s*\)/i.exec(src || "");
    if (!m) return null;
    let u;
    try {
      u = new URL(m[2]);
    } catch (_) {
      return null;
    }
    if (u.origin !== origin || u.username || u.password) return null;
    if (!u.pathname.endsWith(".woff2")) return null;
    return u.origin + u.pathname;
  }

  function parseFontCss(cssText, opts = {}) {
    const out = { family: "", files: [] };
    if (typeof cssText !== "string" || cssText.length > MAX_CSS) return out;
    const origin = opts.fileOrigin || GOOGLE_FILES;
    const blocks = cssText.match(/@font-face\s*\{[^}]*\}/gi) || [];
    for (const block of blocks) {
      if (out.files.length >= MAX_FILES) break;
      const range = prop(block, "unicode-range");
      if (range !== null && !range.toUpperCase().split(/\s*,\s*/).includes(LATIN)) continue;
      const url = fileUrl(prop(block, "src"), origin);
      if (!url) continue;
      const family = (prop(block, "font-family") || "").replace(/^['"]|['"]$/g, "");
      if (!out.family && validFamily(family)) out.family = family;
      const w = Number(prop(block, "font-weight"));
      const weight = Number.isInteger(w) && w >= 100 && w <= 900 ? w : 400;
      const s = (prop(block, "font-style") || "normal").toLowerCase();
      out.files.push({ weight, style: STYLES.includes(s) ? s : "normal", url });
    }
    return out;
  }

  F.parseFontCss = parseFontCss;
})();
