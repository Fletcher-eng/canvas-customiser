/*
 * themeMaker.js: the rules behind "Make your own theme". One colour, a mood
 * and a menu choice become a whole theme, light and dark, through the same
 * derive rules the gallery uses (galleryThemes.js), so every pair the
 * contrast report checks passes by construction. Kept apart from the page
 * so it has Node tests. Nothing here is stored except the theme it makes.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});

  const MOODS = ["light", "soft", "dark", "black"];
  const MENUS = ["school", "tinted", "neutral"];
  // Eight friendly starting colours, all readable as an accent on white.
  const STARTERS = ["#2f6fb0", "#1f7a6d", "#3f7d3a", "#b4542f", "#a83c5a", "#6a4fb3", "#8a6a12", "#3c4a5c"];
  const FALLBACK = "#2f6fb0";
  const WHITE = "#ffffff";
  // Where each mood starts before the accent or page tint is mixed in.
  const BASE = { light: "#ffffff", soft: "#f8f3ea", dark: "#15181c", black: "#000000" };
  const TEXT = { light: "#1f2933", soft: "#2d2620" };
  const DARK_OF = { light: "dark", soft: "dark", dark: "dark", black: "black" };
  const SOFT_DARK = "#1b1815";

  const norm = (c) => {
    const n = CO.colour.normalise(typeof c === "string" ? c : "");
    return n ? n.slice(0, 7) : null;
  };
  const mix = (a, b, t) => CO.colour.mix(a, b, t);
  const lum = (c) => CO.colour.luminance(c);

  // A page colour the student chose is kept when it already suits the mood,
  // and otherwise moved toward the mood's own page until it does, so a
  // bright pink tint becomes a soft pink page and never a loud one.
  function pageFor(mood, tint, accent) {
    const base = BASE[mood];
    const light = mood === "light" || mood === "soft";
    if (!tint) return mix(base, accent, light ? 0.04 : mood === "black" ? 0 : 0.07);
    let t = 0;
    let page = tint;
    while (t < 1 && (light ? lum(page) < 0.82 : lum(page) > 0.025)) {
      t += 0.05;
      page = mix(tint, base, t);
    }
    return page;
  }

  // Text on the menu: white or black, whichever reads better.
  function onMenu(nav) {
    return CO.colour.contrast(WHITE, nav) >= CO.colour.contrast("#000000", nav) ? WHITE : "#000000";
  }

  function setMenu(colours, menu, nav) {
    if (menu === "school") {
      colours.nav = null;
      colours.onNav = null;
    } else if (nav) {
      colours.nav = nav;
      colours.onNav = onMenu(nav);
    }
    return colours;
  }

  function clean(seeds) {
    const s = seeds && typeof seeds === "object" ? seeds : {};
    return {
      accent: norm(s.accent) || FALLBACK,
      tint: norm(s.tint),
      mood: MOODS.includes(s.mood) ? s.mood : "light",
      menu: MENUS.includes(s.menu) ? s.menu : "tinted",
    };
  }

  // The whole theme from the seeds. Light and soft moods follow the device:
  // their dark colours are the matching dark page. Dark and black are dark
  // on purpose, so they stay dark when the device is light, like the dark
  // themes in the gallery.
  function make(seeds, name) {
    const s = clean(seeds);
    const D = CO.galleryThemes.derive;
    const darkMood = DARK_OF[s.mood];
    // The dark page of a light mood carries a little of its tint or accent.
    let darkPage;
    if (s.mood === "light") darkPage = mix(BASE.dark, s.tint || s.accent, s.tint ? 0.1 : 0.07);
    else if (s.mood === "soft") darkPage = mix(SOFT_DARK, s.tint || s.accent, 0.05);
    else darkPage = pageFor(s.mood, s.tint, s.accent);
    const dark = D.dark(darkPage, s.accent);
    let darkNav = s.menu === "tinted" ? mix(darkPage, s.accent, 0.16) : dark.nav;
    // On a true black page the derived menu is black too; lift it a little
    // so the menu still stands apart from the page.
    if (CO.colour.contrast(darkNav, darkPage) < 1.05) darkNav = mix(darkNav, WHITE, 0.1);
    setMenu(dark, s.menu, darkNav);
    let light;
    if (darkMood === s.mood) {
      light = Object.assign({}, dark);
    } else {
      const page = pageFor(s.mood, s.tint, s.accent);
      const nav = s.menu === "neutral" ? "#2b2f33" : mix(s.accent, "#111418", 0.55);
      light = setMenu(D.light(page, s.accent, nav, mix(TEXT[s.mood], s.accent, 0.08)), s.menu, nav);
      // The derive rules deepen the accent for white text on buttons but
      // leave the header on the raw colour; the maker keeps them one shade.
      light.header = light.accent;
    }
    const theme = {
      app: "easel", kind: "theme", version: 1,
      name: typeof name === "string" && name.trim() ? CO.themeLib.validateTheme({ name }).value.name : "My theme",
      colours: light, darkColours: dark, preset: s.mood === "black" ? "amoled" : "dark",
    };
    return { theme, note: note(s, light, dark) };
  }

  // A plain line when readability changed the student's colour, so they
  // know why the button is not quite the shade they picked.
  function distance(a, b) {
    const x = CO.colour.parseToRgba(a);
    const y = CO.colour.parseToRgba(b);
    return Math.abs(x.r - y.r) + Math.abs(x.g - y.g) + Math.abs(x.b - y.b);
  }
  function note(s, light, dark) {
    const used = s.mood === "dark" || s.mood === "black" ? dark.accent : light.accent;
    if (distance(used, s.accent) < 24) return "";
    return lum(used) < lum(s.accent)
      ? "Your colour was deepened so text stays readable."
      : "Your colour was lightened so it stays readable on the dark page.";
  }

  // Seeds back from any theme's 16 roles, for "Start from this". Nothing is
  // stored in the theme for this, so it works on every theme there is.
  function seedsFrom(theme) {
    const t = theme || {};
    const c = t.colours || {};
    const d = t.darkColours || {};
    const accent = norm(c.accent) || norm(d.accent) || FALLBACK;
    const page = norm(c.bg) || norm(d.bg);
    let mood = "light";
    if (page && lum(page) < 0.2) mood = lum(page) < 0.004 ? "black" : "dark";
    else if (page) {
      const p = CO.colour.parseToRgba(page);
      // Warm off white: red and green both above blue, like paper.
      if (p.r - p.b >= 6 && p.g - p.b >= 3) mood = "soft";
    }
    const nav = norm(c.nav) || norm(d.nav);
    const out = { accent, tint: page, mood, menu: "school" };
    // The menu choice whose made menu is closest to this theme's own.
    if (nav) {
      const near = (menu) => {
        const t = make({ ...out, menu }).theme;
        return distance(t.colours.nav || t.darkColours.nav, nav);
      };
      out.menu = near("neutral") < near("tinted") ? "neutral" : "tinted";
    }
    return out;
  }

  // A pleasing colour that is never the one just shown: a fresh hue, with
  // saturation and lightness kept in a range that reads well as an accent.
  function pick(previous, rand) {
    const r = typeof rand === "function" ? rand : Math.random;
    const prev = norm(previous);
    for (let i = 0; i < 20; i++) {
      const h = Math.floor(r() * 360);
      const c = norm("hsl(" + h + ", " + Math.round(45 + r() * 25) + "%, " + Math.round(36 + r() * 14) + "%)");
      if (c && c !== prev && (!prev || distance(c, prev) > 90)) return c;
    }
    return STARTERS.find((c) => c !== prev);
  }

  CO.themeMaker = Object.freeze({ MOODS, MENUS, STARTERS, clean, make, seedsFrom, pick });
})();
