/*
 * fontsFetch.js: downloads one Google font, on the settings page only, and
 * only after the student asks and Chrome grants access to the two font
 * hosts. Every request is written to the Network log before it is made.
 * Canvas pages never fetch fonts; they load the stored copy.
 */
(function () {
  const CO = globalThis.CO;
  const ext = CO.ext;
  const area = ext.storage.local;
  const log = CO.netlog.createLog(area);

  const CSS_ORIGIN = "https://fonts.googleapis.com";
  const FILE_ORIGIN = "https://fonts.gstatic.com";
  const GOOGLE_ORIGINS = [CSS_ORIGIN + "/*", FILE_ORIGIN + "/*"];
  const MAX_FAMILY = 500 * 1024;
  const MAX_ALL = 3 * 1024 * 1024;
  const MAX_CSS = 100000;
  const TEST_ORIGIN_RE = /^http:\/\/127\.0\.0\.1:\d{1,5}$/;

  // The test build swaps in a local mock of the font hosts. It is read once
  // at page load, because the click must reach the permission request
  // without waiting on anything else.
  let testOrigin = null;
  if (Array.isArray(CO.testHosts)) {
    Promise.resolve(area.get(["testFontOrigin"])).then((got) => {
      const o = got && got.testFontOrigin;
      if (typeof o === "string" && TEST_ORIGIN_RE.test(o)) testOrigin = o;
    }, () => {});
  }

  class FontError extends Error {}

  function toBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    let text = "";
    for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(text);
  }

  async function get(url, purpose) {
    // Logged first, so even a request that fails is on the list.
    await log.add({ host: new URL(url).hostname, purpose });
    let res;
    try {
      res = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store", redirect: "error" });
    } catch (_) {
      throw new FontError("The font could not be downloaded. Check your internet connection and try again.");
    }
    return res;
  }

  async function storedTotal() {
    const got = (await area.get([CO.KEYS.fonts, CO.KEYS.backgroundImage])) || {};
    const fonts = got[CO.KEYS.fonts] && typeof got[CO.KEYS.fonts] === "object" ? got[CO.KEYS.fonts] : {};
    const image = got[CO.KEYS.backgroundImage];
    return { fonts, imageBytes: image && typeof image.bytes === "number" ? image.bytes : 0 };
  }

  // Resolves to { ok, message, family }. It never throws, so the button
  // handler can always show a calm message.
  async function download(rawName) {
    const name = typeof rawName === "string" ? rawName.trim().replace(/\s+/g, " ") : "";
    if (!CO.fonts.validFamily(name)) {
      return { ok: false, message: "Font names can only use letters, numbers and spaces, up to three words." };
    }
    const cssOrigin = testOrigin || CSS_ORIGIN;
    const fileOrigin = testOrigin || FILE_ORIGIN;
    let granted = false;
    try {
      // The first await of the click, because Chrome only shows the
      // permission prompt while the click is still being handled.
      granted = await ext.permissions.request({ origins: testOrigin ? ["http://127.0.0.1/*"] : GOOGLE_ORIGINS });
    } catch (_) {
      granted = false;
    }
    if (!granted) return { ok: false, message: "No problem. Nothing was downloaded. You can still use the fonts already on your computer." };
    try {
      const query = "family=" + encodeURIComponent(name).replace(/%20/g, "+") + ":wght@400;700&display=swap";
      const res = await get(cssOrigin + "/css2?" + query, "font css");
      if (!res.ok) throw new FontError("Google Fonts has no font called " + name + ". Check the spelling.");
      const css = await res.text();
      if (css.length > MAX_CSS) throw new FontError("That font has no files Easel can use, so nothing was saved.");
      const parsed = CO.fonts.parseFontCss(css, { fileOrigin });
      if (!parsed.files.length) throw new FontError("That font has no files Easel can use, so nothing was saved.");
      const files = [];
      let bytes = 0;
      for (const f of parsed.files) {
        const r = await get(f.url, "font file");
        if (!r.ok) throw new FontError("The font could not be downloaded. Try again later.");
        const buf = await r.arrayBuffer();
        bytes += buf.byteLength;
        if (bytes > MAX_FAMILY) throw new FontError("That font is too big to keep on this device, so nothing was saved.");
        files.push({ weight: f.weight, style: f.style, base64: toBase64(buf) });
      }
      const entry = { family: name, files, bytes };
      if (!CO.fonts.validEntry(entry)) throw new FontError("That font has no files Easel can use, so nothing was saved.");
      const { fonts, imageBytes } = await storedTotal();
      const key = CO.fonts.familyKey(name);
      const next = { ...fonts, [key]: entry };
      const all = Object.values(next).reduce((sum, e) => sum + (e && typeof e.bytes === "number" ? e.bytes : 0), 0);
      if (all > MAX_ALL || all + imageBytes > CO.look.MAX_TOTAL) {
        throw new FontError("There is no room for another font. Remove downloaded fonts or the background picture first.");
      }
      // The font is stored before the setting points at it, so a page never
      // asks for a font that is only half saved.
      await area.set({ [CO.KEYS.fonts]: next });
      return { ok: true, message: name + " is downloaded and in use. Canvas pages load it from this device.", family: name };
    } catch (err) {
      if (err instanceof FontError) return { ok: false, message: err.message };
      return { ok: false, message: "The font could not be downloaded. Try again later." };
    }
  }

  async function removeAll() {
    await area.remove(CO.KEYS.fonts);
  }

  CO.fontsFetch = { download, removeAll };
})();
