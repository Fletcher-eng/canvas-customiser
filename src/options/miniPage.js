/*
 * miniPage.js: a tiny Canvas page drawn with plain boxes in a theme's own
 * colours, shared by the gallery cards and the theme maker's live preview,
 * so both always draw the same picture. Nothing is fetched.
 */
(function () {
  const CO = globalThis.CO;

  function make(tag, cls) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    return e;
  }

  // The theme's colours worked out the way Canvas would get them, so the
  // little page matches what Use paints. Dark mode fills what the theme
  // leaves to the school from the plain defaults, as a settings page cannot
  // know the school's colours.
  function palette(theme, dark) {
    const s = CO.themeLib.applyToSettings(CO.schema.defaults(), theme);
    if (!dark) return CO.themes.lightPalette(s);
    const out = CO.themes.effectiveColours(s, true);
    for (const role of CO.tokens.ROLES) out[role] = out[role] || CO.tokens.DEFAULTS[role];
    return out;
  }

  // The menu on the left, a header, two cards with a coloured top and a few
  // lines of text, and one button. It is a picture, so screen readers skip
  // it; whatever holds it says what it is.
  function draw(p, into) {
    const m = into || make("div", "mini");
    m.setAttribute("aria-hidden", "true");
    const vars = { bg: p.bg, surface: p.surface, nav: p.nav, onNav: p.onNav, accent: p.accent, text: p.text, muted: p.textMuted, border: p.border, header: p.header };
    for (const [k, v] of Object.entries(vars)) m.style.setProperty("--m-" + k, v);
    if (m.firstChild) return m;
    const nav = make("div", "mNav");
    for (let i = 0; i < 4; i++) nav.append(make("i"));
    const body = make("div", "mBody");
    const head = make("div", "mHead");
    head.append(make("b"), make("span", "mBtn"));
    const cards = make("div", "mCards");
    for (let i = 0; i < 2; i++) {
      const c = make("div", "mCard");
      c.append(make("i", "mTop"), make("i", "mLine"), make("i", "mLine short"));
      cards.append(c);
    }
    body.append(head, cards);
    m.append(nav, body);
    return m;
  }

  CO.miniPage = Object.freeze({ palette, draw });
})();
