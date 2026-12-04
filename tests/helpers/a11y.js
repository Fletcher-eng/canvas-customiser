"use strict";
// A small accessibility checker for the browser tests. It has no
// dependencies on purpose: the rules are the few that matter most for a
// keyboard or screen reader user of Easel's own interface, and every one of
// them can be read straight from the DOM and computed styles.
//
// audit(page, { roots, scope, extensionPage, rules, start, maxTabs })
//   roots: CSS selectors. A match that is a shadow host is checked inside
//     its open shadow root too. Defaults to the whole document.
//   scope: a short name for the screen, used at the front of every id, so
//     the same element on two screens gives two ids.
//   extensionPage: also check html lang and heading levels.
//   rules: only run these rules (for example ["contrast"] for a theme pass).
//   start: where the keyboard walk begins. "top" (default) starts before
//     the first thing in body, "current" keeps the focus where it is, and
//     { before: selector } starts just before that element.
// Resolves to { problems: [{ id, rule, where, detail }] }.
const fs = require("node:fs");
const path = require("node:path");

const COLOUR_SRC = fs.readFileSync(path.join(__dirname, "..", "..", "src", "core", "colour.js"), "utf8");
const ALL_RULES = ["name", "label", "img", "role", "tabindex", "keyboard", "focusVisible", "trap", "target", "heading", "lang", "contrast",
  "live", "ariaLabel", "toolbar", "regionName"];

// Runs inside the page. It must not use anything from this file's scope,
// because it is sent to the page as text.
function inPage(cfg, colour) {
  const VALID_ROLES = new Set(("alert alertdialog application article banner blockquote button caption cell checkbox code "
    + "columnheader combobox complementary contentinfo definition deletion dialog directory document emphasis feed figure "
    + "form generic grid gridcell group heading img insertion link list listbox listitem log main marquee math menu menubar "
    + "menuitem menuitemcheckbox menuitemradio meter navigation none note option paragraph presentation progressbar radio "
    + "radiogroup region row rowgroup rowheader scrollbar search searchbox separator slider spinbutton status strong "
    + "subscript superscript switch tab table tablist tabpanel term textbox time timer toolbar tooltip tree treegrid treeitem").split(" "));
  const NAMED = "button, a[href], input:not([type=hidden]), select, textarea, [role=button]";
  const FOCUSABLE = NAMED + ", summary, [tabindex], [contenteditable=''], [contenteditable=true]";
  const LABEL_EXEMPT = new Set(["button", "submit", "reset", "image", "hidden"]);
  const doc = document;

  // Every root plus every open shadow root below it, so one querySelectorAll
  // per tree finds everything.
  function treesOf(start) {
    const out = [];
    const visit = (node) => {
      out.push(node);
      const all = node.querySelectorAll ? node.querySelectorAll("*") : [];
      for (const el of all) if (el.shadowRoot) visit(el.shadowRoot);
    };
    if (start.shadowRoot) visit(start.shadowRoot);
    visit(start);
    return out;
  }

  function rootElements() {
    const sels = cfg.roots && cfg.roots.length ? cfg.roots : ["html"];
    const out = [];
    for (const s of sels) for (const el of doc.querySelectorAll(s)) out.push(el);
    return out;
  }

  function all(selector) {
    const seen = new Set();
    const out = [];
    for (const r of rootElements()) {
      for (const tree of treesOf(r)) {
        const list = tree.nodeType === 1 && tree.matches(selector) ? [tree] : [];
        for (const el of [...list, ...tree.querySelectorAll(selector)]) {
          if (!seen.has(el)) {
            seen.add(el);
            out.push(el);
          }
        }
      }
    }
    return out;
  }

  // Parent that steps out of a shadow root onto its host.
  function up(el) {
    if (el.parentElement) return el.parentElement;
    const r = el.getRootNode && el.getRootNode();
    return r && r.host ? r.host : null;
  }

  function closestUp(el, selector) {
    for (let e = el; e; e = up(e)) if (e.matches && e.matches(selector)) return e;
    return null;
  }

  function shown(el) {
    if (!el.isConnected) return false;
    if (el.checkVisibility && !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
    if (closestUp(el, "[inert]")) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 || r.height > 0;
  }

  // Clipped to a pixel, like a file input under its styled label.
  function tiny(el) {
    if (el.checkVisibility && !el.checkVisibility({ checkVisibilityCSS: true })) return false;
    if (closestUp(el, "[hidden]")) return false;
    const r = el.getBoundingClientRect();
    return r.width <= 1 && r.height <= 1;
  }

  function ariaHidden(el) {
    return Boolean(closestUp(el, "[aria-hidden=true]"));
  }

  function clean(text) {
    return String(text || "").replace(/\s+/g, " ").trim();
  }

  // Text a screen reader would read for the inside of an element.
  function innerName(el) {
    let out = "";
    for (const n of el.childNodes) {
      if (n.nodeType === 3) out += n.textContent;
      else if (n.nodeType === 1) {
        if (n.getAttribute("aria-hidden") === "true") continue;
        if (n.matches("script, style, template")) continue;
        if (n.getAttribute("aria-label")) out += " " + n.getAttribute("aria-label") + " ";
        else if (n.tagName === "IMG") out += " " + (n.getAttribute("alt") || "") + " ";
        else out += " " + innerName(n) + " ";
      }
    }
    return clean(out);
  }

  function byIds(el, attr) {
    const ids = clean(el.getAttribute(attr)).split(" ").filter(Boolean);
    if (!ids.length) return "";
    const root = el.getRootNode();
    return clean(ids.map((id) => {
      const t = root.getElementById ? root.getElementById(id) : null;
      return t ? (t.getAttribute("aria-label") || innerName(t)) : "";
    }).join(" "));
  }

  function labelText(el) {
    const viaBy = byIds(el, "aria-labelledby");
    if (viaBy) return viaBy;
    const aria = clean(el.getAttribute("aria-label"));
    if (aria) return aria;
    if (el.labels && el.labels.length) {
      const t = clean([...el.labels].map((l) => innerName(l)).join(" "));
      if (t) return t;
    }
    return "";
  }

  function nameOf(el) {
    const label = labelText(el);
    if (label) return label;
    const tag = el.tagName.toLowerCase();
    const type = (el.getAttribute("type") || "").toLowerCase();
    if (tag === "input" && ["button", "submit", "reset"].includes(type)) return clean(el.value);
    if (tag === "input" && type === "image") return clean(el.getAttribute("alt"));
    if (tag !== "input" && tag !== "select" && tag !== "textarea") {
      const inner = innerName(el);
      if (inner) return inner;
    }
    return clean(el.getAttribute("title")) || clean(el.getAttribute("placeholder"));
  }

  // A readable, stable name for an element: where it is plus what it is.
  // Digits are dropped, because widget ids, counters and clocks change.
  function where(el, noText) {
    const ctx = [];
    for (let e = el; e && ctx.length < 2; e = up(e)) {
      if (!e.matches) continue;
      let label = "";
      if (e.matches("[data-co=widget]")) label = "widget " + e.dataset.type;
      else if (e.matches("[data-co=palette]")) label = "palette";
      else if (e.matches("[data-co=dock]")) label = "dock";
      else if (e.matches(".form[role=group]")) label = "gear form";
      else if (e.matches("[role=dialog]")) label = "dialog";
      else if (e.id === "coFocusExitHost") label = "focus exit";
      else if (e.id === "coBackToTopHost") label = "back to top";
      else if (e.matches("section[aria-labelledby]")) label = "section " + byIds(e, "aria-labelledby");
      if (label && !ctx.includes(label)) ctx.push(label);
    }
    const tag = el.tagName.toLowerCase();
    let what = tag;
    if (el.id) what += "#" + el.id;
    if (el.dataset && el.dataset.co) what += "[co=" + el.dataset.co + "]";
    if (el.getAttribute("role")) what += "[role=" + el.getAttribute("role") + "]";
    if (tag === "input") what += "[" + (el.getAttribute("type") || "text") + "]";
    const cls = typeof el.className === "string" ? el.className.trim().split(/\s+/)[0] : "";
    if (cls) what += "." + cls;
    // Text is left out when the caller asks and a class already says which
    // element it is, so rows of one list (styled alike) give one id.
    const text = noText && cls ? "" : clean(nameOf(el) || el.textContent).slice(0, 32);
    if (text) what += ' "' + text + '"';
    return clean((ctx.reverse().join(" > ") + " " + what).replace(/\d+/g, ""));
  }

  const problems = [];
  const want = new Set(cfg.rules && cfg.rules.length ? cfg.rules : cfg.allRules);
  function report(rule, el, detail) {
    if (!want.has(rule)) return;
    // Contrast comes from the styles, not the words, so rows of one list
    // are one problem.
    const w = el ? where(el, rule === "contrast") : "page";
    problems.push({ id: clean((cfg.scope + " | " + rule + " | " + w).replace(/\d+/g, "")), rule, where: w, detail });
  }

  // Names and labels.
  for (const el of all(NAMED)) {
    if (!shown(el) && !tiny(el)) continue;
    if (ariaHidden(el)) continue;
    const tag = el.tagName.toLowerCase();
    const type = (el.getAttribute("type") || "text").toLowerCase();
    if (!nameOf(el)) report("name", el, "This control has no accessible name, so a screen reader only says its role.");
    const isField = (tag === "input" && !LABEL_EXEMPT.has(type)) || tag === "select" || tag === "textarea";
    if (isField && !labelText(el)) {
      report("label", el, "This form field has no label element, aria-label or aria-labelledby. A placeholder or title is not a label.");
    }
  }

  // Images.
  for (const el of all("img")) {
    if (!shown(el) || ariaHidden(el)) continue;
    const role = el.getAttribute("role");
    if (!el.hasAttribute("alt") && role !== "none" && role !== "presentation") report("img", el, "Image without alt text.");
  }
  for (const el of all("svg")) {
    if (!shown(el) || ariaHidden(el) || closestUp(up(el) || el, "svg")) continue;
    const named = el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || el.querySelector(":scope > title");
    const role = el.getAttribute("role");
    if (role === "none" || role === "presentation") continue;
    // A picture inside a named button or link is read through that control.
    const control = closestUp(el, "a[href], button, [role=button]");
    if (control && nameOf(control)) continue;
    if (!named) report("img", el, "Drawing (svg) with no text alternative and not hidden from screen readers.");
  }

  // Roles and tab order.
  for (const el of all("[role]")) {
    const roles = clean(el.getAttribute("role")).split(" ").filter(Boolean);
    if (!roles.length || !VALID_ROLES.has(roles[0])) report("role", el, "Role " + JSON.stringify(el.getAttribute("role")) + " is not a WAI ARIA role.");
  }
  for (const el of all("[tabindex]")) {
    if (Number(el.getAttribute("tabindex")) > 0) report("tabindex", el, "tabindex above 0 changes the natural tab order.");
    // A plain div that takes focus is announced as nothing at all.
    const native = el.matches("a[href], button, input, select, textarea, summary, iframe");
    if (!native && el.tabIndex >= 0 && !el.hasAttribute("role") && shown(el) && !ariaHidden(el)) {
      report("role", el, "Takes keyboard focus but has no role, so a screen reader cannot say what it is or what it does.");
    }
  }

  // Live regions: a whole widget read aloud on every refresh is noise. A
  // live region should be a short message, not a list.
  for (const el of all("[aria-live]:not([aria-live=off]), [role=status], [role=alert], [role=log]")) {
    if (ariaHidden(el)) continue;
    const big = el.querySelectorAll("li, a[href], button, input, select, textarea, section, article").length;
    if (big > 2 || clean(el.textContent).length > 160) {
      report("live", el, "A live region holds " + big + " items or controls, so a screen reader reads all of it aloud on every change. Announce a short message instead.");
    }
  }
  // aria-label on a plain span, div or p with no role is ignored by most
  // screen readers.
  for (const el of all("span[aria-label], div[aria-label], p[aria-label], b[aria-label], i[aria-label]")) {
    if (el.hasAttribute("role") || ariaHidden(el) || !shown(el)) continue;
    if (el.matches(FOCUSABLE)) continue;
    report("ariaLabel", el, "aria-label on an element with no role is not read by most screen readers. Use visually hidden text.");
  }
  // A toolbar promises arrow keys; Easel's panels only use Tab.
  for (const el of all("[role=toolbar]")) {
    if (el.dataset.arrowKeys === "1") continue;
    report("toolbar", el, "role toolbar tells a screen reader to use the arrow keys, but only Tab moves here. Use role group.");
  }
  // Two regions or landmarks with the same name cannot be told apart.
  const named = new Map();
  for (const el of all("section[aria-label], [role=region], [role=group][aria-label], nav[aria-label], aside[aria-label]")) {
    if (!shown(el) || ariaHidden(el)) continue;
    const n = (el.getAttribute("role") || el.tagName.toLowerCase()) + ":" + clean(el.getAttribute("aria-label") || byIds(el, "aria-labelledby"));
    if (named.has(n)) report("regionName", el, "Another region has the same name, so a screen reader user cannot tell them apart.");
    else named.set(n, el);
  }

  // The things a keyboard walk must reach.
  function tabbable(el) {
    if (el.disabled || el.getAttribute("tabindex") === "-1") return false;
    if (el.tagName === "A" && !el.hasAttribute("href")) return el.hasAttribute("tabindex");
    if (el.tagName === "INPUT" && el.type === "hidden") return false;
    if (!shown(el) && !tiny(el)) return false;
    // A div with role button but no tabindex stays in the list, so the
    // walk reports that the keyboard can never reach it.
    return !tiny(el) || Boolean(el.labels && el.labels.length);
  }
  const targets = all(FOCUSABLE).filter(tabbable);

  // Target size, with the WCAG 2.5.8 spacing exception and inline links in
  // a sentence left out.
  function targetBox(el) {
    if (tiny(el) && el.labels && el.labels.length) return el.labels[0].getBoundingClientRect();
    return el.getBoundingClientRect();
  }
  function inSentence(el) {
    if (el.tagName !== "A" || getComputedStyle(el).display !== "inline") return false;
    const parent = el.parentElement;
    return Boolean(parent && clean(parent.textContent).length > clean(el.textContent).length);
  }
  // A target scrolled out of sight inside a scrolling box (a widget body,
  // say) cannot be pointed at, so it is not measured against what is
  // drawn over that spot.
  function clippedAway(el, r) {
    for (let n = el.parentNode; n; n = n.parentNode || n.host) {
      if (n.nodeType !== 1) continue;
      if (getComputedStyle(n).overflowY === "visible") continue;
      const c = n.getBoundingClientRect();
      if (r.bottom <= c.top || r.top >= c.bottom || r.right <= c.left || r.left >= c.right) return true;
    }
    return false;
  }
  const boxes = targets.map((el) => ({ el, r: targetBox(el) }))
    .filter((b) => b.r.width > 0 && b.r.height > 0 && !clippedAway(b.el, b.r));
  const distToRect = (x, y, r) => Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
  for (const b of boxes) {
    const { el, r } = b;
    if (r.width >= 24 && r.height >= 24) continue;
    if (inSentence(el)) continue;
    const cx = (r.left + r.right) / 2;
    const cy = (r.top + r.bottom) / 2;
    const crowded = boxes.some((o) => {
      if (o === b || o.r === r) return false;
      if (o.el.contains(el) || el.contains(o.el)) return false;
      const small = o.r.width < 24 || o.r.height < 24;
      const ox = (o.r.left + o.r.right) / 2;
      const oy = (o.r.top + o.r.bottom) / 2;
      return distToRect(cx, cy, o.r) < 12 || (small && Math.hypot(cx - ox, cy - oy) < 24);
    });
    if (crowded) {
      report("target", el, "Target is " + Math.round(r.width) + " by " + Math.round(r.height) + " px, under 24 by 24, and too close to another target.");
    }
  }

  // Extension pages only: lang and heading levels.
  if (cfg.extensionPage) {
    if (!clean(doc.documentElement.getAttribute("lang"))) report("lang", null, "The html element has no lang attribute.");
    let last = 0;
    for (const h of all("h1, h2, h3, h4, h5, h6, [role=heading]")) {
      if (!shown(h)) continue;
      const level = h.matches("[role=heading]") ? Number(h.getAttribute("aria-level")) || 2 : Number(h.tagName[1]);
      if (level > last + 1) report("heading", h, "Heading level " + level + " follows level " + last + ", which skips a level.");
      last = level;
    }
  }

  // Chromium gives color-mix() results back as color(srgb r g b / a) with
  // channels from 0 to 1. Without this they read as unknown and the check
  // would wrongly fall through to the white page behind them.
  const SRGB = /^color\(srgb\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)$/i;
  const readColour = (css) => {
    const m = typeof css === "string" && SRGB.exec(css.trim());
    if (!m) return colour.parseToRgba(css);
    const ch = (v) => Math.min(255, Math.max(0, Number(v) * 255));
    return { r: ch(m[1]), g: ch(m[2]), b: ch(m[3]), a: m[4] === undefined ? 1 : Number(m[4]) };
  };
  // Contrast of every visible text node against what is painted behind it.
  const over = (top, under) => {
    const a = top.a + under.a * (1 - top.a);
    if (a === 0) return { r: 0, g: 0, b: 0, a: 0 };
    const mixc = (k) => (top[k] * top.a + under[k] * under.a * (1 - top.a)) / a;
    return { r: mixc("r"), g: mixc("g"), b: mixc("b"), a };
  };
  const hex = (c) => "#" + [c.r, c.g, c.b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("");
  function background(el) {
    const layers = [];
    for (let e = el; e; e = up(e)) {
      const cs = getComputedStyle(e);
      if (cs.backgroundImage && cs.backgroundImage !== "none") return null;
      const c = readColour(cs.backgroundColor);
      if (c && c.a > 0) {
        layers.push(c);
        if (c.a >= 1) break;
      }
    }
    let result = { r: 255, g: 255, b: 255, a: 1 };
    for (const layer of layers.reverse()) result = over(layer, result);
    return result;
  }
  let skippedImage = 0;
  if (want.has("contrast")) {
    const seen = new Set();
    for (const r of rootElements()) {
      for (const tree of treesOf(r)) {
        const walker = doc.createTreeWalker(tree, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const el = n.parentElement;
          if (!el || seen.has(el) || !clean(n.textContent)) continue;
          seen.add(el);
          if (el.closest("script, style, template, option, title, noscript")) continue;
          if (!shown(el) || tiny(el)) continue;
          if (closestUp(el, ":disabled, [aria-disabled=true]")) continue;
          const cs = getComputedStyle(el);
          const inSvg = Boolean(el.closest("svg"));
          const fg = readColour(inSvg ? cs.fill : cs.color);
          const bg = background(el);
          if (!bg) {
            skippedImage++;
            continue;
          }
          if (!fg) continue;
          const text = over(fg, bg);
          const ratio = colour.contrast(hex(text), hex(bg));
          const size = parseFloat(cs.fontSize);
          const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700);
          const need = large ? 3 : 4.5;
          if (!(ratio >= need)) {
            report("contrast", el, "Contrast " + ratio.toFixed(2) + " is under " + need + " (text " + hex(text) + " on " + hex(bg) + ", " + size + " px).");
          }
        }
      }
    }
  }

  // Set up the keyboard walk: the list of what must be reached, and a way
  // to read the focused element across shadow roots.
  const deepActive = () => {
    let a = doc.activeElement;
    while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement;
    return a;
  };
  function focusShown(el) {
    const ring = (e) => {
      const cs = getComputedStyle(e);
      const outline = cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0;
      return outline || (cs.boxShadow && cs.boxShadow !== "none");
    };
    if (ring(el)) return true;
    if (tiny(el) && el.labels) return [...el.labels].some(ring);
    return false;
  }
  const state = { targets, prev: null, startEl: null };
  globalThis.__easelA11y = {
    begin(start) {
      if (start === "current") return;
      const mark = doc.createElement("span");
      mark.tabIndex = -1;
      mark.setAttribute("data-a11y-start", "");
      let anchor = start && start.before ? doc.querySelector(start.before) : null;
      if (anchor) anchor.parentNode.insertBefore(mark, anchor);
      else doc.body.insertBefore(mark, doc.body.firstChild);
      mark.focus({ preventScroll: true });
      state.startEl = mark;
    },
    // After each Tab: which target holds the focus, and whether it shows.
    step() {
      if (state.startEl) {
        state.startEl.remove();
        state.startEl = null;
      }
      const a = deepActive();
      if (!a || a === doc.body || a === doc.documentElement) return { key: -1 };
      let key = state.targets.indexOf(a);
      const inRoots = key >= 0 || rootElements().some((r) => {
        for (let e = a; e; e = up(e)) if (e === r) return true;
        return false;
      });
      if (key < 0 && inRoots) {
        state.targets.push(a);
        key = state.targets.length - 1;
      }
      if (key < 0) return { key: -2 };
      // Tab visits one radio per group and the arrows move inside it, so
      // reaching one radio reaches the whole group.
      let keys = [key];
      if (a.type === "radio" && a.name) {
        keys = state.targets.map((t, i) => (t.type === "radio" && t.name === a.name && t.getRootNode() === a.getRootNode() ? i : -1)).filter((i) => i >= 0);
      }
      // Date and time fields have a stop for each part (hours, minutes and
      // so on), so Tab staying on one for a few presses is normal there.
      const parts = a.tagName === "INPUT" && /^(date|time|datetime-local|month|week)$/.test(a.type) ? 8 : 0;
      // A code box where Tab types spaces, and that says (through
      // aria-describedby) that Escape lets the next Tab leave, is not a
      // trap: the walk presses Escape there, as the hint tells a person to.
      const said = a.tagName === "TEXTAREA" ? byIds(a, "aria-describedby") : "";
      return { key, keys, parts, visible: focusShown(a), escapeLeaves: /Escape/.test(said) };
    },
    count: () => state.targets.length,
    describe: (k) => where(state.targets[k]),
  };

  return { problems, skippedImage, targetCount: targets.length };
}

function script(cfg) {
  // colour.js writes to globalThis.CO; a private object keeps the page's own
  // CO (and the page's globals) untouched.
  const colour = "(function (globalThis) {\n" + COLOUR_SRC + "\n;return globalThis.CO.colour;\n})({})";
  return "(" + inPage.toString() + ")(" + JSON.stringify(cfg) + ", " + colour + ")";
}

async function audit(page, opts = {}) {
  const cfg = {
    roots: opts.roots || ["html"],
    scope: opts.scope || "page",
    extensionPage: Boolean(opts.extensionPage),
    rules: opts.rules || null,
    allRules: ALL_RULES,
  };
  const want = new Set(cfg.rules || ALL_RULES);
  const result = await page.evaluate(script(cfg));
  const problems = result.problems;
  const report = (rule, w, detail) => {
    if (!want.has(rule)) return;
    problems.push({ id: (cfg.scope + " | " + rule + " | " + w).replace(/\d+/g, "").replace(/\s+/g, " ").trim(), rule, where: w, detail });
  };

  if (want.has("keyboard") || want.has("focusVisible") || want.has("trap")) {
    const maxTabs = opts.maxTabs || 200;
    await page.evaluate((s) => globalThis.__easelA11y.begin(s), opts.start || "top");
    const reached = new Set();
    const visible = new Set();
    if (opts.start === "current") {
      const first = await page.evaluate(() => globalThis.__easelA11y.step());
      if (first.key >= 0) {
        for (const k of first.keys) reached.add(k);
        if (first.visible) for (const k of first.keys) visible.add(k);
      }
    }
    let last = null;
    let same = 0;
    let extra = 0;
    let escapeNext = false;
    for (let i = 0; i < maxTabs; i++) {
      if (escapeNext) await page.keyboard.press("Escape");
      await page.keyboard.press("Tab");
      const s = await page.evaluate(() => globalThis.__easelA11y.step());
      escapeNext = Boolean(s.escapeLeaves);
      if (s.key >= 0) {
        for (const k of s.keys) reached.add(k);
        if (s.visible) for (const k of s.keys) visible.add(k);
      }
      same = s.key >= 0 && s.key === last ? same + 1 : 0;
      last = s.key;
      if (same >= 2 + (s.parts || 0)) {
        // Three presses in a row and the focus has not moved.
        report("trap", await page.evaluate((k) => globalThis.__easelA11y.describe(k), s.key), "Focus stayed on this element for 3 Tab presses, so a keyboard user cannot move on.");
        break;
      }
      const count = await page.evaluate(() => globalThis.__easelA11y.count());
      if (reached.size >= count && ++extra > 3) break;
    }
    const count = await page.evaluate(() => globalThis.__easelA11y.count());
    for (let k = 0; k < count; k++) {
      const w = await page.evaluate((x) => globalThis.__easelA11y.describe(x), k);
      if (!reached.has(k)) report("keyboard", w, "Never received focus in " + maxTabs + " Tab presses.");
      else if (!visible.has(k)) report("focusVisible", w, "Received focus with no outline or box shadow, so a keyboard user cannot see where they are.");
    }
  }

  // One entry per id: lists of the same control (for example eight Use
  // buttons) are one problem.
  const unique = new Map();
  for (const p of problems) if (!unique.has(p.id)) unique.set(p.id, p);
  return { problems: [...unique.values()], skippedImage: result.skippedImage };
}

module.exports = { audit, ALL_RULES };
