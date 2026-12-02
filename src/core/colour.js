/*
 * colour.js: strict colour parsing. Colours end up inside generated CSS and
 * come from imported files, so anything we do not fully understand is refused
 * rather than passed through. Output is always lowercase hex so equal colours
 * compare equal and caches stay stable.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});

  const MAX_LEN = 64;
  const HEX = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
  const NUM = "(\\d{1,3}(?:\\.\\d+)?%?)";
  const ALPHA = "(\\d*\\.?\\d+%?)";
  const SEP = "\\s*(?:,\\s*|\\s+)";
  const ASEP = "\\s*(?:,|/)\\s*";
  const RGB = new RegExp("^rgba?\\(\\s*" + NUM + SEP + NUM + SEP + NUM + "(?:" + ASEP + ALPHA + ")?\\s*\\)$", "i");
  const HUE = "(\\d{1,3}(?:\\.\\d+)?)(?:deg)?";
  const PCT = "(\\d{1,3}(?:\\.\\d+)?)%";
  const HSL = new RegExp("^hsla?\\(\\s*" + HUE + SEP + PCT + SEP + PCT + "(?:" + ASEP + ALPHA + ")?\\s*\\)$", "i");

  function hex2(n) {
    return Math.round(n).toString(16).padStart(2, "0");
  }

  // Returns a 0 to 255 channel, or null when out of range.
  function channel(text) {
    if (text.endsWith("%")) {
      const p = parseFloat(text);
      return p >= 0 && p <= 100 ? (p * 255) / 100 : null;
    }
    if (text.includes(".")) return null;
    const v = parseInt(text, 10);
    return v >= 0 && v <= 255 ? v : null;
  }

  // Returns a 0 to 255 alpha, null when out of range, undefined when absent.
  function alpha(text) {
    if (text === undefined) return undefined;
    const p = parseFloat(text);
    const a = text.endsWith("%") ? p / 100 : p;
    return a >= 0 && a <= 1 ? a * 255 : null;
  }

  function withAlpha(rgbHex, a) {
    if (a === undefined) return rgbHex;
    if (a === null) return null;
    const ah = hex2(a);
    return ah === "ff" ? rgbHex : rgbHex + ah;
  }

  function hslToRgb(h, s, l) {
    s /= 100;
    l /= 100;
    const k = (n) => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return [f(0) * 255, f(8) * 255, f(4) * 255];
  }

  function normalise(input) {
    if (typeof input !== "string") return null;
    const s = input.trim();
    if (s.length === 0 || s.length > MAX_LEN) return null;

    let m = HEX.exec(s);
    if (m) {
      let h = m[1].toLowerCase();
      if (h.length <= 4) h = h.split("").map((c) => c + c).join("");
      return "#" + h;
    }

    m = RGB.exec(s);
    if (m) {
      const parts = [channel(m[1]), channel(m[2]), channel(m[3])];
      if (parts.some((p) => p === null)) return null;
      return withAlpha("#" + parts.map(hex2).join(""), alpha(m[4]));
    }

    m = HSL.exec(s);
    if (m) {
      const h = parseFloat(m[1]);
      const sat = parseFloat(m[2]);
      const light = parseFloat(m[3]);
      if (h > 360 || sat > 100 || light > 100) return null;
      return withAlpha("#" + hslToRgb(h, sat, light).map(hex2).join(""), alpha(m[4]));
    }

    return null;
  }

  function channels(hex) {
    const h = normalise(hex);
    if (!h) return null;
    return {
      r: parseInt(h.slice(1, 3), 16),
      g: parseInt(h.slice(3, 5), 16),
      b: parseInt(h.slice(5, 7), 16),
      a: h.length === 9 ? parseInt(h.slice(7, 9), 16) / 255 : 1,
    };
  }

  function linear(c) {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  }

  function lumOf(rgb) {
    return 0.2126 * linear(rgb.r) + 0.7152 * linear(rgb.g) + 0.0722 * linear(rgb.b);
  }

  // WCAG relative luminance. NaN for a colour we cannot read, so a broken
  // value fails every contrast rule instead of passing quietly.
  function luminance(hex) {
    const c = channels(hex);
    return c ? lumOf(c) : NaN;
  }

  function contrast(a, b) {
    const la = luminance(a);
    const lb = luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }

  function mix(a, b, t) {
    const x = channels(a);
    const y = channels(b);
    if (!x || !y) return null;
    const k = Math.min(1, Math.max(0, Number(t) || 0));
    return "#" + ["r", "g", "b"].map((ch) => hex2(x[ch] + (y[ch] - x[ch]) * k)).join("");
  }

  // Computed styles always come back as rgb() or rgba(), so this reads those
  // directly and keeps the exact alpha; anything else goes through normalise.
  const COMPUTED = /^rgba?\(\s*(\d+(?:\.\d+)?)\s*[, ]\s*(\d+(?:\.\d+)?)\s*[, ]\s*(\d+(?:\.\d+)?)\s*(?:[,/]\s*(\d*\.?\d+)\s*)?\)$/i;

  function parseToRgba(css) {
    if (typeof css !== "string") return null;
    const s = css.trim();
    const m = COMPUTED.exec(s);
    if (m) {
      const [r, g, b] = [m[1], m[2], m[3]].map(Number);
      const a = m[4] === undefined ? 1 : Number(m[4]);
      if ([r, g, b].some((v) => v > 255) || a > 1) return null;
      return { r, g, b, a };
    }
    return channels(s);
  }

  // Luminance of an already parsed colour, for the runtime pass, which has
  // channels from parseToRgba rather than hex.
  function rgbaLuminance(rgba) {
    return lumOf(rgba);
  }

  CO.colour = { normalise, luminance, contrast, mix, parseToRgba, rgbaLuminance };
})();
