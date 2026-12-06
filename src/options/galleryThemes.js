/*
 * galleryThemes.js: the ready made themes for the gallery. Each new theme is
 * stored as a few seed colours and the 16 roles are worked out here, so sixty
 * themes cost a few kilobytes. The eight original stock themes are stored
 * role by role, unchanged, so a saved choice keeps its look.
 * Needs core/colour.js and core/tokens.js loaded first.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});

  const TAGS = Object.freeze(["Minimal", "Dark", "Nature", "Warm", "Cool", "Pastel", "Retro", "Study", "High contrast", "Classic",
    "Cosy", "Bold", "Seasonal", "Accessible"]);
  const PRESETS = ["dark", "dim", "amoled", "pastel"];
  const WHITE = "#ffffff";
  const BLACK = "#000000";

  // One line per theme: id|name|tags|preset|light|dark|extra
  //  tags:   one character each, an index into TAGS in base 36, so 0 to 9
  //          stay as they were and a to d reach the four newer tags.
  //  preset: a digit, an index into PRESETS.
  //  light:  either 96 hex digits, the 16 roles in CO.tokens.ROLES order
  //          (the original stock themes), or four seeds: page, accent,
  //          menu, text. Empty means "dark seeds for light mode too".
  //  dark:   two seeds, page and accent; "=" means the same as light;
  //          empty means none (dark mode then uses the preset).
  //  extra:  g1 or g2 for the original gradients, f for a book font.
  const DATA = [
    "classicCanvas|Classic Canvas|9|0|||",
    "paper|Paper|07|1|faf8f3fffffff2eee41a1a1a555049d6d0c21a4f8b1a4f8bffffff2b2b2bfaf8f33a3a3a1a4f8bffffffa4161a2d6a4f||f0",
    "chalk|Chalk|0|1|f5f5f2,4a6a82,2f3b44,1f262b|17191b,9db7cc|",
    "mono|Mono|0|0|ffffff,3d3d3d,1c1c1c,111111|121212,cfcfcf|",
    "ink|Ink|07|0|fbfbfa,33408f,1e2340,1b1d2a|14161f,9aa6f0|",
    "midnight|Midnight|14|0|0d1b2a1b263b243247e0e6eda9b4c23a4a607fb8ff4c9aff0d1b2a0a1420e0e6ed1b263b4c9aff0d1b2aff7b7256d364|=|",
    "graphite|Graphite|1|0||1a1b1e,a3b1c2|",
    "fjord|Fjord|14|1||2b303b,88c0d0|",
    "pureBlack|Pure black|10|2||000000,7aa7e0|",
    "dusk|Dusk|13|3||231c24,e0a3b8|",
    "forest|Forest|2|0|f3f7f2ffffffe6efe41d2b1f4d5e50b9cbb61f6b332e7d32ffffff1b4d2bf3f7f22e7d322e7d32ffffffb3261e1f6b33||",
    "moss|Moss|2|0|f4f5ee,5b6e2e,3a4520,22281a|171a12,a9bf7a|",
    "ocean|Ocean|24|1|f0f9fbffffffdff1f50f2a333f5d66a9d3dd006d7a007c87ffffff004d57ffffff006d7a00737effffffb3261e2e7d32||g2",
    "desert|Desert|23|1|faf5ec,a0522d,6b4a2b,2e2418|1e1912,e0a777|",
    "sage|Sage|25|1|f2f5f1,5e8a6e,4a6b56,1f2a23|161b18,9cc7aa|",
    "sunset|Sunset|3|3|fff7f0ffffffffeadb2b1a126b4a3af0c9b0b23a12c2410cffffff7a2e0effffffc2410cc2410cffffffb3261e2e7d32||g1",
    "rose|Rose|3|3|fcf5f6,b03a5b,6e2a3d,2d1a20|1f1518,f0a0b8|",
    "terracotta|Terracotta|3|0|fbf4ef,b5543a,7a3a28,2e1c15|1f1612,eb9a7f|",
    "coffee|Coffee|37|0|f6f1ea,7b5236,4a3326,2a1f18|1c1713,d4a982|",
    "arctic|Arctic|40|1|f4f8fb,2f6f9f,23435c,15232e|121a21,8cc4ec|",
    "lavender|Lavender|45|3|f7f4fcffffffede6f72a22385c5170d3c7e66a3fb57c4dccffffff4b2c83ffffff6a3fb56a3fb5ffffffb3261e2e7d32||",
    "mint|Mint|4|1|f1faf7,1f8a70,17594a,112a24|111c19,7fd6bd|",
    "peach|Peach|53|3|fff6f0,c86f4a,e9b49a,3a2a22|211a17,f3b598|",
    "sky|Sky|54|1|f3f8fd,4f86c6,a9cbec,1d2b3a|151b23,9fc6f0|",
    "lilac|Lilac|5|3|f8f5fc,8e6bbf,cdbbe8,2b2338|1c1824,c9b2f0|",
    "vintage|Vintage|63|0|f5eedc,2f6f6a,3d5a57,2d2a22|1d1b16,d9b36c|",
    "synth|Synth|61|3||1d1830,d98ad0|",
    "library|Library|79|0|f7f3ea,7a2e2e,2f3b2f,1f1b16|1a1714,d99a8a|f",
    "focus|Focus|70|0|f7f7f7,4058a8,2b2f3a,1c1f26|16181d,9fb0ec|",
    "highContrast|High contrast|8|2|000000000000111111ffffffffff00ffff00ffff00ffff00000000000000ffff00000000ffff00000000ff606000ff7f|=|",
    // Stage 13. Every theme below has light and dark seeds, so it follows
    // the device. The hues are spread round the wheel on purpose, so the
    // gallery never turns into a row of near identical blues.
    // Cosy study: warm, soft pages with gentle accents.
    "hearth|Hearth|a3|1|fbf3ec,9c3b30,4a2620,2b1c17|2b1d16,e59a8a|",
    "honeyTea|Honey tea|a3|1|fcf7e8,9a6212,6b4a1c,2a2216|1c1810,e6b860|",
    "knit|Knit|a5|3|faf4f6,8c4f78,5b3a52,2a1f27|1d171b,d9a5c8|",
    "readingNook|Reading nook|a7|1|f6f3ea,2f6b5a,3b3a28,23221a|1a1a14,9fcfb8|",
    "oatmeal|Oatmeal|a0|1|f7f3ec,7a6a58,4a4036,2a2520|1c1a17,cbb8a0|",
    // Clean and bright: near white pages and one clear accent.
    "freshLinen|Fresh linen|0|0|fbfbf9,2f6db5,2b3440,1b2129|14181d,8fb8ea|",
    "iris|Iris|04|0|f8f7fd,5a4fcf,2e2a4f,1d1b2c|16151f,aaa4f5|",
    "daylight|Daylight|0|3|fbfdf6,4d7c0f,2b3320,1d2216|141a10,b5d97a|",
    "pebble|Pebble|07|1|f5f4f2,4d6b6b,2f3434,1c2020|171a1a,a9c4c2|",
    // Dark and calm: low glow dark pages, with a matching light side.
    "deepSea|Deep sea|14|0|f0f5f7,1f5f7a,1b3540,132228|0e1a20,6fb3c9|",
    "nightGarden|Night garden|12|0|f2f6f1,3f7a4a,24382a,17221a|111813,8fcf9a|",
    "starlight|Starlight|17|0|f5f4ee,7d5f12,1f2640,1a1d2a|12162a,e3c27a|",
    "aubergine|Aubergine|1|0|f8f4f8,6d3b74,3a2340,241a28|1b1420,c8a2e0|",
    // Bold and colourful: saturated accents, softened for dark mode.
    "poppy|Poppy|b3|0|fff6f3,c8302a,3a1414,2a1513|1c1212,f58f84|",
    "jungle|Jungle|b2|0|f1f8f0,0a7a3a,0f3d20,0f2416|0e1a12,6fcf8f|",
    "cobalt|Cobalt|b4|0|f3f6ff,1f4fd1,14214d,121a33|10152a,9cb0f2|",
    "magenta|Magenta|b|3|fdf3fc,9c1a9c,421640,2a1229|1c101c,eb8fe6|",
    "marigold|Marigold|b|0|fffaeb,c27c00,3d2c05,2a2210|1b170c,f5c04a|",
    // Seasonal: autumn, winter, spring, summer, then two festive palettes
    // made of lights and colour rather than any one celebration.
    "maple|Maple|c3|1|fbf2ea,c0561a,4a2a1a,2d1d12|1d1510,f0a060|",
    "snowfall|Snowfall|c4|1|f6f8f9,2f6b62,23353a,172326|111a1c,8fc8bd|",
    "blossom|Blossom|c5|3|fdf6f8,b04a7a,3f5a3a,2a1f24|1d161a,eea6c8|",
    "seaside|Seaside|c4|1|fff9ef,0a7d8c,0d4f5a,1d2a2c|0f1a1d,6fd3dd|",
    "lantern|Lantern|c|0|fcf4ea,9e1b32,5a1020,2b1a1a|1f1214,e8b04a|",
    "fireworks|Fireworks|c|0|f4f5fa,b8316a,1b1d3a,171a2e|0f1226,f59ac0|",
    // Accessible. Clear contrast and Warm contrast are stronger contrast for
    // anyone who finds soft greys hard to read. Clear blue and Clear orange
    // take their accents from the Okabe Ito palette and Clear purple is a
    // plain violet; none of the three accents is red or green. They do not
    // make status colours safe: danger and success are red and green in
    // every theme, and with red green colour blindness Clear orange's accent,
    // danger and success can look alike (docs/A11Y_FINDINGS.md). Low glare
    // swaps bright white for a soft page and a plain grey dark side, for
    // anyone who finds a bright screen tiring.
    "clearContrast|Clear contrast|d8|2|ffffff,0039a6,000000,000000|000000,ffd84d|",
    "warmContrast|Warm contrast|d8|2|fffdf5,5a2d00,1a1100,0f0a00|0d0b07,ffc266|",
    "clearBlue|Clear blue|d4|0|f6f9fc,0068b0,1f2f40,141c24|10161d,56b4e9|",
    "clearOrange|Clear orange|d3|0|fffaf3,b35900,3a2a14,23190e|1a150e,e69f00|",
    "clearPurple|Clear purple|d|0|fbf6f9,8a3aa8,3a2236,241822|1b141a,d6a6ee|",
    "lowGlare|Low glare|d|1|f2f1ea,6a5232,2f2d2a,141414|1a1a1a,f0e2b6|",
  ];

  // The original gradients and fonts, kept exactly as the stock file has them.
  const EXTRA = {
    g1: { gradient: { enabled: true, target: "nav", angle: 90, speed: 0, stops: [{ colour: "#7a2e0e", pos: 0 }, { colour: "#b23a12", pos: 50 }, { colour: "#9d174d", pos: 100 }] } },
    g2: { gradient: { enabled: true, target: "nav", angle: 135, speed: 0, stops: [{ colour: "#004d57", pos: 0 }, { colour: "#00606b", pos: 100 }] } },
    f0: { font: { family: "Georgia", source: "system", size: 105, weight: 0, lineHeight: 1.6 } },
    f: { font: { family: "Georgia", source: "system", size: 100, weight: 0, lineHeight: 1.6 } },
  };

  const mix = (a, b, t) => CO.colour.mix(a, b, t);
  const ratio = (a, b) => CO.colour.contrast(a, b);

  // Moves a colour toward black or white, whichever reads better on the
  // background, in small steps, so it changes no more than it has to. Pure
  // black or white always reaches 4.58 against anything, so this ends.
  function readable(fg, bg, min) {
    if (ratio(fg, bg) >= min) return fg;
    const target = ratio(WHITE, bg) >= ratio(BLACK, bg) ? WHITE : BLACK;
    for (let t = 0.02; t < 1; t += 0.02) {
      const c = mix(fg, target, t);
      if (ratio(c, bg) >= min) return c;
    }
    return target;
  }

  // Text on a coloured fill: the first choice that reads well, so light
  // themes get white on their accent and pastel fills get the theme's ink.
  function onFill(fill, choices) {
    for (const c of choices) if (ratio(c, fill) >= 4.5) return c;
    return ratio(WHITE, fill) >= ratio(BLACK, fill) ? WHITE : BLACK;
  }

  // Every pair the contrast report checks is settled here, background
  // first, so the derived themes pass by construction and the tests prove it.
  function settle(m, dark) {
    m.text = readable(readable(m.text, m.bg, 7), m.surface, 7);
    m.textMuted = readable(readable(m.textMuted, m.bg, 4.5), m.surface, 4.5);
    // In light mode the accent is deepened until white text reads on it, so
    // buttons never fall back to harsh black text on a mid tone.
    m.accent = readable(dark ? m.accent : readable(m.accent, WHITE, 4.5), m.surface, 3);
    m.button = m.accent;
    m.link = readable(m.link, m.surface, 4.5);
    m.danger = readable(m.danger, m.surface, 4.5);
    m.success = readable(m.success, m.surface, 4.5);
    const ink = dark ? [m.bg, BLACK, WHITE] : [WHITE, m.text, BLACK];
    m.onAccent = onFill(m.accent, ink);
    m.onButton = m.onAccent;
    m.onNav = onFill(m.nav, dark ? [m.text, WHITE, BLACK] : [WHITE, m.text, BLACK]);
    const out = {};
    for (const role of CO.tokens.ROLES) out[role] = m[role];
    return out;
  }

  // Light mode from page, accent, menu and text: a near white content area
  // over a lightly tinted page, borders and side panels tinted by the accent,
  // and the accent doing links and buttons, so one colour carries meaning.
  function deriveLight(page, accent, menu, text) {
    return settle({
      bg: page,
      surface: mix(page, WHITE, 0.75),
      surfaceRaised: mix(page, accent, 0.08),
      text,
      textMuted: mix(text, page, 0.4),
      border: mix(mix(page, accent, 0.2), text, 0.12),
      link: accent,
      accent,
      nav: menu,
      header: accent,
      danger: "#b3261e",
      success: "#2e7d32",
    }, false);
  }

  // Dark mode from a page and an accent: surfaces step up in lightness the
  // way the built in dark presets do, and the text carries a faint tint of
  // the accent so the theme still feels like itself.
  function deriveDark(page, accent) {
    const raised = mix(page, WHITE, 0.09);
    return settle({
      bg: page,
      surface: mix(page, WHITE, 0.045),
      surfaceRaised: raised,
      text: mix("#f2f4f6", accent, 0.06),
      textMuted: mix(mix("#f2f4f6", accent, 0.06), page, 0.38),
      border: mix(page, WHITE, 0.2),
      link: mix(accent, WHITE, 0.25),
      accent,
      nav: mix(page, BLACK, 0.35),
      header: mix(raised, accent, 0.12),
      danger: "#ff8a80",
      success: "#68d391",
    }, true);
  }

  const hex = (s) => "#" + s;

  function fromRoles(digits) {
    const out = {};
    CO.tokens.ROLES.forEach((role, i) => {
      out[role] = hex(digits.slice(i * 6, i * 6 + 6));
    });
    return out;
  }

  function nulls() {
    const out = {};
    for (const role of CO.tokens.ROLES) out[role] = null;
    return out;
  }

  function seeds(field) {
    return field.split(",").map(hex);
  }

  function build(line) {
    const [id, name, tagDigits, preset, light, dark, extra] = line.split("|");
    let colours = nulls();
    let darkColours = nulls();
    if (light.length === 96) {
      colours = fromRoles(light);
      if (dark === "=") darkColours = fromRoles(light);
    } else if (dark) {
      darkColours = deriveDark(...seeds(dark));
      colours = light ? deriveLight(...seeds(light)) : Object.assign({}, darkColours);
    }
    const theme = { app: "easel", kind: "theme", version: 1, name, colours, darkColours };
    // Classic Canvas has no preset, like the stock file, so it leaves the
    // student's own dark preset alone.
    if (id !== "classicCanvas") theme.preset = PRESETS[Number(preset)];
    if (extra) Object.assign(theme, JSON.parse(JSON.stringify(EXTRA[extra])));
    return { id, name, tags: tagDigits.split("").map((d) => TAGS[parseInt(d, 36)]), theme };
  }

  let cache = null;
  function all() {
    if (!cache) cache = DATA.map(build);
    return cache;
  }

  // Callers get copies, so a panel that edits a theme for Remix can never
  // change the gallery itself.
  function copy(item) {
    return JSON.parse(JSON.stringify(item));
  }

  function list() {
    return all().map(copy);
  }

  // The old settings page saved "stock" plus the name as the active theme,
  // so those ids still find their theme.
  function legacyId(item) {
    return "stock" + item.name.replace(/[^A-Za-z0-9]/g, "").slice(0, 35);
  }

  function find(id) {
    if (typeof id !== "string") return null;
    return all().find((t) => t.id === id || legacyId(t) === id) || null;
  }

  function get(id) {
    const item = find(id);
    return item ? copy(item) : null;
  }

  // Never the theme already on, so "Surprise me" always changes something.
  function random(excludeId, rand) {
    const pick = typeof rand === "function" ? rand : Math.random;
    const skip = find(excludeId);
    const pool = all().filter((t) => t !== skip);
    const i = Math.min(pool.length - 1, Math.max(0, Math.floor(pick() * pool.length)));
    return copy(pool[i]);
  }

  // Search matches the name or a tag, ignoring case and extra spaces; a tag
  // must match exactly; ids (for favourites) keeps only those themes. The
  // gallery's own order is kept.
  function filter(opts) {
    const o = opts || {};
    const query = typeof o.query === "string" ? o.query.trim().toLowerCase().replace(/\s+/g, " ") : "";
    const tag = typeof o.tag === "string" && TAGS.includes(o.tag) ? o.tag : null;
    const ids = Array.isArray(o.ids) ? new Set(o.ids.map((x) => (find(x) || {}).id).filter(Boolean)) : null;
    return all().filter((t) => {
      if (tag && !t.tags.includes(tag)) return false;
      if (ids && !ids.has(t.id)) return false;
      if (!query) return true;
      return t.name.toLowerCase().includes(query) || t.tags.some((g) => g.toLowerCase().includes(query));
    }).map(copy);
  }

  // derive: the same readable by construction rules, for the theme maker.
  CO.galleryThemes = Object.freeze({ TAGS, list, get, random, filter, derive: Object.freeze({ light: deriveLight, dark: deriveDark }) });
})();
