/*
 * courseAccent.js: a course page's links and accent take its widget dot
 * colour; the school's menu and logo keep theirs.
 */
(function () {
  const CO = globalThis.CO;
  const C = CO.colour;
  const courseId = (path) => (/^\/courses\/(\d{1,20})(\/|$)/.exec(path) || [])[1] || null;

  // Moved only as far as 4.5 to 1 needs; text on it is the page colour,
  // black or white, whichever reads first.
  function readable(colour, surface) {
    const to = C.luminance(surface) > 0.18 ? "#000000" : "#ffffff";
    let c = colour;
    for (let i = 1; i <= 20 && !(C.contrast(c, surface) >= 4.5); i++) c = C.mix(colour, to, i / 20);
    return [c, [to === "#000000" ? "#ffffff" : surface, "#000000", "#ffffff"].find((x) => C.contrast(x, c) >= 4.5)];
  }

  // Set on the wrapper, which holds all but the menu, so the menu keeps the
  // theme's own; its paint rules are reused, minus the menu badges.
  function cssText([c, on], keepButtons, S) {
    const pairs = [["link", c], ["accent", c], ["onAccent", on], ["button", c], ["onButton", on]].slice(0, keepButtons ? 3 : 5);
    if (!pairs.every(([, x]) => /^#[0-9a-f]{6}$/.test(x))) return "";
    const out = CO.themes.buildCss({ colours: Object.fromEntries(pairs) }, S).split("\n");
    out[0] = S.elements.wrapper.css + "{" + pairs.map(([r, x]) => CO.tokens.cssVar(r) + ":" + x).join(";") + "}";
    return out.filter((l) => !l.startsWith(S.elements.navBadges.css)).join("\n");
  }

  function apply(doc, win, settings, id, map) {
    doc.querySelectorAll('style[data-co="courseAccent"]').forEach((el) => el.remove());
    if (!id) return;
    const bg = (C.normalise(win.getComputedStyle(doc.documentElement).getPropertyValue("--co-surface")) || "#ffffff").slice(0, 7);
    const el = doc.createElement("style");
    el.dataset.co = "courseAccent";
    el.textContent = cssText(readable(CO.wutil.courseColour({ id }, map).slice(0, 7), bg), CO.themes.keepsSchool(settings), CO.selectors);
    doc.head.append(el);
  }

  CO.look.courseAccent = { courseId, readable, cssText, apply };
})();
