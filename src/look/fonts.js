/*
 * fonts.js: Google fonts kept on this device. The settings page downloads a
 * font once (see options/fontsFetch.js); Canvas pages only ever load the
 * stored bytes with FontFace, so no request leaves a Canvas page and the
 * page's CSP font rules do not apply.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});
  if (CO.fonts) return;

  const MAX_FILES = 4;
  const MAX_CSS = 100000;
  const GOOGLE_FILES = "https://fonts.gstatic.com";
  const LATIN = "U+0000-00FF";
  const STYLES = ["normal", "italic"];
  const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

  function validFamily(name) {
    if (typeof name !== "string") return false;
    const t = name.trim();
    if (t === "" || t !== name) return false;
    const ok = CO.schema ? CO.schema.validFamily(t) : /^[A-Za-z0-9 ._']{1,60}$/.test(t);
    return ok && t.split(/\s+/).length <= 3;
  }

  function familyKey(name) {
    return String(name).toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 60);
  }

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

  function validEntry(e) {
    if (!e || typeof e !== "object" || !validFamily(e.family) || !Array.isArray(e.files)) return false;
    if (e.files.length === 0 || e.files.length > MAX_FILES) return false;
    return e.files.every((f) => f && Number.isInteger(f.weight) && f.weight >= 100 && f.weight <= 900
      && STYLES.includes(f.style) && typeof f.base64 === "string" && BASE64_RE.test(f.base64));
  }

  function toBuffer(base64) {
    const text = atob(base64);
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
    return bytes.buffer;
  }

  // Adds the chosen stored font to the page, and takes it away again when
  // the choice changes or the page is torn down. Calling it twice with the
  // same font does nothing.
  function createFontLoader({ doc }) {
    let faces = [];
    let current = null;

    function clear() {
      for (const f of faces) {
        try {
          doc.fonts.delete(f);
        } catch (_) {
          // A face the page already dropped needs no removal.
        }
      }
      faces = [];
      current = null;
    }

    function apply(font, stored) {
      const key = font && font.source === "google" && font.family ? familyKey(font.family) : null;
      const entry = key && stored && typeof stored === "object" && Object.prototype.hasOwnProperty.call(stored, key) ? stored[key] : null;
      const ok = entry && validEntry(entry) && entry.family === font.family;
      const sig = ok ? key + ":" + entry.bytes + ":" + entry.files.length : null;
      if (sig === current) return;
      clear();
      if (!ok || typeof FontFace !== "function") return;
      current = sig;
      for (const file of entry.files) {
        try {
          const face = new FontFace(entry.family, toBuffer(file.base64), { weight: String(file.weight), style: file.style });
          doc.fonts.add(face);
          faces.push(face);
          face.load().catch(() => {});
        } catch (_) {
          // A broken file only costs that one weight.
        }
      }
    }

    return { apply, clear };
  }

  CO.fonts = { MAX_FILES, GOOGLE_FILES, parseFontCss, validFamily, familyKey, validEntry, createFontLoader };
})();
