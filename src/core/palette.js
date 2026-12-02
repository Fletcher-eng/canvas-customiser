/*
 * palette.js: turns a pasted list of hex codes into the 16 colour roles.
 * Palettes from the web are picked to look nice together, not to be read,
 * so every pair that carries text is corrected until it is readable.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});

  const MAX = 12;
  // Only these three token shapes; the look ahead stops "#12345" from
  // counting as "#123" and "#1234567" from counting as "#123456".
  const TOKEN = /#([0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3})(?![0-9a-z])/gi;
  const WHITE = "#ffffff";
  const NEAR_BLACK = "#111111";
  const BLACK = "#000000";

  // Foreground, background, minimum. Order matters: accent is settled
  // before the text that sits on it. Text aims for 7 so the result also
  // passes the stricter contrast report on the settings page.
  const PAIRS = [
    ["text", "bg", 7], ["text", "surface", 7], ["textMuted", "bg", 4.5], ["textMuted", "surface", 4.5],
    ["link", "surface", 4.5], ["accent", "surface", 3],
    ["onAccent", "accent", 4.5], ["onNav", "nav", 4.5], ["onButton", "button", 4.5],
  ];

  function parse(text) {
    if (typeof text !== "string") return [];
    const out = [];
    for (const m of text.matchAll(TOKEN)) {
      const c = CO.colour.normalise(m[0]);
      if (c && !out.includes(c)) out.push(c);
      if (out.length >= MAX) break;
    }
    return out;
  }

  const lum = (c) => CO.colour.luminance(c);

  function chroma(hex) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
  }

  function hue(hex) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b);
    const d = max - Math.min(r, g, b);
    if (d === 0) return 0;
    let h;
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    return (h * 60 + 360) % 360;
  }

  function better(bg) {
    return CO.colour.contrast(WHITE, bg) >= CO.colour.contrast(NEAR_BLACK, bg) ? WHITE : NEAR_BLACK;
  }

  // Pure black or white always reaches at least 4.58 against any colour,
  // so moving toward the better one always ends.
  function readable(fg, bg, min) {
    if (CO.colour.contrast(fg, bg) >= min) return fg;
    const target = CO.colour.contrast(WHITE, bg) >= CO.colour.contrast(BLACK, bg) ? WHITE : BLACK;
    for (let t = 0.05; t < 1; t += 0.05) {
      const c = CO.colour.mix(fg, target, t);
      if (CO.colour.contrast(c, bg) >= min) return c;
    }
    return target;
  }

  function pushTo(c, target, test) {
    let out = c;
    for (let t = 0.1; t <= 1 && !test(out); t += 0.1) out = CO.colour.mix(c, target, t);
    return test(out) ? out : target;
  }

  // A palette colour close to red or green is used for warnings and success
  // so they match; otherwise fixed colours that read well are kept.
  function nearHue(cols, want) {
    return cols.find((c) => chroma(c) > 0.4 && Math.min(Math.abs(hue(c) - want), 360 - Math.abs(hue(c) - want)) < 20) || null;
  }

  function build(cols, sat, dark) {
    const byLum = cols.slice().sort((a, b) => lum(a) - lum(b));
    const lightest = byLum[byLum.length - 1];
    const darkest = byLum[0];
    const m = {};
    if (!dark) {
      m.bg = pushTo(lightest, WHITE, (c) => lum(c) >= 0.3);
      const second = byLum[byLum.length - 2];
      m.surface = lum(second) >= 0.3 ? second : CO.colour.mix(m.bg, WHITE, 0.5);
      m.text = darkest;
    } else {
      m.bg = pushTo(darkest, BLACK, (c) => lum(c) <= 0.05);
      const second = byLum[1];
      m.surface = lum(second) <= 0.05 ? second : CO.colour.mix(m.bg, WHITE, 0.06);
      m.text = lightest;
    }
    m.surfaceRaised = CO.colour.mix(m.surface, m.text, 0.06);
    m.accent = sat[0];
    m.button = sat[0];
    m.nav = sat[0];
    m.link = sat[1] || sat[0];
    m.header = sat[1] || sat[0];
    m.onAccent = better(m.accent);
    m.onNav = better(m.nav);
    m.onButton = better(m.button);
    m.border = CO.colour.mix(m.bg, m.text, 0.2);
    m.textMuted = CO.colour.mix(m.text, m.bg, 0.35);
    m.danger = nearHue(cols, 0) || (dark ? "#ff7b72" : "#c62828");
    m.success = nearHue(cols, 125) || (dark ? "#56d364" : "#2e7d32");
    // Two rounds, because fixing text against the surface can only move it
    // further from the background, never back.
    for (let round = 0; round < 2; round++) {
      for (const [fg, bg, min] of PAIRS) m[fg] = readable(m[fg], m[bg], min);
    }
    const out = {};
    for (const role of CO.tokens.ROLES) out[role] = m[role];
    return out;
  }

  function assign(hexes) {
    const none = { colours: null, darkColours: null };
    if (!Array.isArray(hexes)) return none;
    const cols = [];
    for (const h of hexes) {
      const c = CO.colour.normalise(h);
      // Roles are painted solid, so any alpha is dropped.
      const six = c ? c.slice(0, 7) : null;
      if (six && !cols.includes(six)) cols.push(six);
    }
    if (cols.length < 2) return none;
    const sat = cols.slice().sort((a, b) => chroma(b) - chroma(a));
    return { colours: build(cols, sat, false), darkColours: build(cols, sat, true) };
  }

  CO.palette = { MAX, parse, assign };
})();
