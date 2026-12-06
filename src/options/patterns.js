/*
 * patterns.js: backgrounds without a picture. Each pattern is one small SVG
 * tile and each wash one SVG gradient, written here from the theme's page
 * and accent colours, so nothing is fetched and the same colours always
 * give the same picture. The options page paints them into a WebP and
 * saves it through the background picture store (lookPanel.js), so Canvas
 * pages draw it exactly like a picture the student chose. Pure text in,
 * text out, so it has Node tests.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});

  // The size the painted picture is saved at; Fill the screen scales it.
  const W = 960;
  const H = 600;
  const MAX_BYTES = 20 * 1024;
  // Overlay strength in the page colour: more overlay is a softer pattern.
  const STRENGTH = { subtle: 0.55, medium: 0.35, bold: 0.15 };
  const NEUTRAL = "#7d8790";
  // Friendly companions for the washes, softened toward the page.
  const PEACH = "#e8a87c";
  const SKY = "#7cb8e8";
  const MINT = "#8fd6ad";
  const LILAC = "#c3a0e8";

  const col = (c, fallback) => {
    const n = CO.colour.normalise(typeof c === "string" ? c : "");
    return n ? n.slice(0, 7) : fallback;
  };
  const mix = (a, b, t) => CO.colour.mix(a, b, t);

  // A tiny repeatable random, so grain, stars and confetti are the same
  // every time for the same colours.
  function rng(seed) {
    let x = seed || 1;
    return () => {
      x = (x * 1103515245 + 12345) & 0x7fffffff;
      return x / 0x7fffffff;
    };
  }
  const r1 = (n) => Math.round(n * 10) / 10;

  const svg = (w, h, body) => '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + " " + h + '">' + body + "</svg>";
  const rect = (fill, w, h) => '<rect width="' + w + '" height="' + h + '" fill="' + fill + '"/>';

  // Each tile: [name, size, body(page, ink, soft)]. The page is left see
  // through ("none") and ink and soft are the accent at a low alpha, so the
  // backdrop shows the pattern over whatever page colour Canvas has now,
  // light or dark, and every pattern stays quiet.
  const TILES = [
    ["dots", "Dots", 28, (p, i) => rect(p, 28, 28) + '<circle cx="14" cy="14" r="2.2" fill="' + i + '"/>'],
    ["grid", "Grid", 32, (p, i) => rect(p, 32, 32) + '<path d="M0 .5H32M.5 0V32" stroke="' + i + '" stroke-width="1"/>'],
    ["lines", "Lines", 40, (p, i) => rect(p, 40, 40) + '<path d="M-10 10L10 -10M0 40L40 0M30 50L50 30" stroke="' + i + '" stroke-width="1.5"/>'],
    ["grain", "Paper grain", 96, (p, i, s) => {
      const r = rng(7);
      let out = rect(p, 96, 96);
      for (let k = 0; k < 140; k++) out += '<rect x="' + r1(r() * 96) + '" y="' + r1(r() * 96) + '" width="1.2" height="1.2" fill="' + (k % 3 ? s : i) + '"/>';
      return out;
    }],
    ["waves", "Waves", 96, (p, i) => rect(p, 96, 48) + '<path d="M0 24Q24 12 48 24T96 24" fill="none" stroke="' + i + '" stroke-width="1.5"/>', 48],
    // Smoothed see through curves do not fit in 20 KB, so topo lines are
    // drawn crisp; the backdrop's scaling softens them again.
    ["topo", "Topographic", 160, (p, i) => {
      let out = rect(p, 160, 160);
      for (let k = 1; k <= 5; k++) {
        const a = k * 14;
        out += '<path d="M' + (80 - a) + " 80C" + (80 - a) + " " + (80 - a * 1.1) + " " + (80 + a * 0.9) + " " + (80 - a) + " " + (80 + a) + " 80S" + (80 - a * 0.8) + " " + (80 + a * 1.2) + " " + (80 - a) + ' 80" fill="none" stroke="' + i + '" stroke-width="1.2" shape-rendering="crispEdges"/>';
      }
      return out;
    }],
    ["blueprint", "Blueprint", 80, (p, i, s) => rect(p, 80, 80) + '<path d="M0 20.5H80M0 40.5H80M0 60.5H80M20.5 0V80M40.5 0V80M60.5 0V80" stroke="' + s + '" stroke-width="1"/><path d="M0 .5H80M.5 0V80" stroke="' + i + '" stroke-width="1.5"/>'],
    ["checks", "Checks", 48, (p, i, s) => rect(p, 48, 48) + '<rect width="24" height="24" fill="' + s + '"/><rect x="24" y="24" width="24" height="24" fill="' + s + '"/>'],
    ["stars", "Stars", 120, (p, i, s) => {
      const r = rng(11);
      let out = rect(p, 120, 120);
      for (let k = 0; k < 9; k++) {
        const x = r1(r() * 120);
        const y = r1(r() * 120);
        const z = k % 3 ? 1.2 : 2.6;
        out += '<path d="M' + x + " " + r1(y - z * 2) + "L" + r1(x + z * 0.6) + " " + r1(y - z * 0.6) + "L" + r1(x + z * 2) + " " + y + "L" + r1(x + z * 0.6) + " " + r1(y + z * 0.6) + "L" + x + " " + r1(y + z * 2) + "L" + r1(x - z * 0.6) + " " + r1(y + z * 0.6) + "L" + r1(x - z * 2) + " " + y + "L" + r1(x - z * 0.6) + " " + r1(y - z * 0.6) + 'Z" fill="' + (k % 2 ? i : s) + '"/>';
      }
      return out;
    }],
    ["confetti", "Confetti", 120, (p, i, s) => {
      const r = rng(5);
      let out = rect(p, 120, 120);
      for (let k = 0; k < 14; k++) {
        out += '<rect x="' + r1(r() * 116) + '" y="' + r1(r() * 116) + '" width="6" height="2.4" rx="1.2" fill="' + (k % 2 ? i : s) + '" transform="rotate(' + Math.round(r() * 180) + " " + r1(r() * 120) + " " + r1(r() * 120) + ')"/>';
      }
      return out;
    }],
    ["diamonds", "Diamonds", 64, (p, i) => rect(p, 64, 64) + '<path d="M32 10L54 32L32 54L10 32Z" fill="none" stroke="' + i + '" stroke-width="1.4"/>'],
    ["tint", "Plain tint", 8, (p, i, s) => rect(s, 8, 8)],
  ];

  // A colour at an alpha, as an 8 digit hex the SVG reads.
  const A = (c, t) => c + Math.round(t * 255).toString(16).padStart(2, "0");

  // Each wash: [name, label, stops(accent)], drawn corner to corner, or from
  // a soft glow in one corner. Each stop is a colour at a low alpha over the
  // page, so a wash follows the page into dark mode like the patterns do.
  const WASHES = [
    ["glow", "Soft glow", (a) => ["r", A(a, 0.3), A(a, 0)]],
    ["horizon", "Horizon", (a) => [180, A(a, 0), A(a, 0.25)]],
    ["dawn", "Dawn", (a) => [135, A(PEACH, 0.3), A(a, 0.2)]],
    ["sea", "Sea", (a) => [135, A(a, 0.22), A(SKY, 0.3)]],
    ["meadow", "Meadow", () => [160, A(MINT, 0.3), A(SKY, 0.2)]],
    ["dusk", "Dusk", () => [135, A(LILAC, 0.3), A(PEACH, 0.25)]],
    ["aurora", "Aurora", () => [120, A(MINT, 0.28), A(SKY, 0.22), A(LILAC, 0.28)]],
    ["ember", "Ember", (a) => ["r", A(PEACH, 0.32), A(a, 0.12)]],
  ];

  const ALL = [...TILES.map((t) => ({ id: t[0], name: t[1], kind: "pattern" })), ...WASHES.map((w) => ({ id: w[0], name: w[1], kind: "wash" }))];

  // The colours a pattern is drawn in: ink and soft as they look over this
  // page (for the readability note), and the same at an alpha for drawing.
  // With theme colours off, a neutral grey ink, so it suits any theme.
  function inks(page, accent, useTheme) {
    const p = col(page, "#f5f5f5");
    const a = useTheme === false ? NEUTRAL : col(accent, NEUTRAL);
    return { page: p, ink: mix(p, a, 0.35), soft: mix(p, a, 0.18), accent: a, inkA: A(a, 0.35), softA: A(a, 0.18) };
  }

  function gradient(stops) {
    const [how, ...cs] = stops;
    const n = cs.length - 1;
    const st = cs.map((c, k) => '<stop offset="' + Math.round((k / n) * 100) + '%" stop-color="' + c + '"/>').join("");
    if (how === "r") return '<radialGradient id="g" cx="15%" cy="10%" r="110%">' + st + "</radialGradient>";
    const rad = ((how - 90) * Math.PI) / 180;
    const dx = r1(Math.cos(rad) * 50);
    const dy = r1(Math.sin(rad) * 50);
    return '<linearGradient id="g" x1="' + (50 - dx) + '%" y1="' + (50 - dy) + '%" x2="' + (50 + dx) + '%" y2="' + (50 + dy) + '%">' + st + "</linearGradient>";
  }

  // The SVG for one pattern tile or one whole wash, and whether it repeats.
  function source(id, page, accent, useTheme) {
    const c = inks(page, accent, useTheme);
    const tile = TILES.find((t) => t[0] === id);
    if (tile) {
      const w = tile[2];
      const h = tile[4] || w;
      return { svg: svg(w, h, tile[3]("none", c.inkA, c.softA)), repeat: true, w, h };
    }
    const wash = WASHES.find((x) => x[0] === id);
    if (!wash) return null;
    return { svg: svg(W, H, "<defs>" + gradient(wash[2](c.accent)) + '</defs><rect width="' + W + '" height="' + H + '" fill="url(#g)"/>'), repeat: false, w: W, h: H };
  }

  // In the browser: the SVG becomes a picture the size of a screen, tiled
  // when it is a pattern, as a WebP no bigger than MAX_BYTES, in the shape
  // the background store already checks.
  async function paint(id, page, accent, useTheme) {
    const src = source(id, page, accent, useTheme);
    if (!src) throw new Error("That pattern is not known.");
    // The picture is the SVG text written above, as a data address: it is
    // decoded on this device and is never a request to anywhere.
    const img = document.createElement("img");
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(src.svg);
    await img.decode();
    // A wash is a smooth blend, so half the size looks the same once the
    // backdrop scales it up, at a quarter of the bytes.
    const w = src.repeat ? W : W / 2;
    const h = src.repeat ? H : H / 2;
    const canvas = new OffscreenCanvas(w, h);
    const g = canvas.getContext("2d");
    if (src.repeat) {
      g.fillStyle = g.createPattern(img, "repeat");
      g.fillRect(0, 0, w, h);
    } else {
      g.drawImage(img, 0, 0, w, h);
    }
    // Quality 1 is lossless WebP in Chrome: sharp thin lines and, for flat
    // repeated tiles, usually the smallest file too.
    for (const quality of [1, 0.8, 0.6, 0.4, 0.25]) {
      const blob = await canvas.convertToBlob({ type: "image/webp", quality });
      if (blob.type === "image/webp" && blob.size <= MAX_BYTES) {
        const dataUrl = await new Promise((resolve, reject) => {
          const fr = new FileReader();
          fr.onload = () => resolve(fr.result);
          fr.onerror = () => reject(new Error("The pattern could not be made."));
          fr.readAsDataURL(blob);
        });
        return { dataUrl, w, h, bytes: blob.size };
      }
    }
    throw new Error("The pattern could not be made small enough.");
  }

  CO.patterns = Object.freeze({ ALL, STRENGTH, MAX_BYTES, W, H, inks, source, paint });
})();
