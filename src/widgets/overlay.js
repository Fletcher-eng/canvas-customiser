/*
 * overlay.js: the widget band. Widgets sit on a 12 column grid inside a
 * shadow root, and the band is placed at the top of Canvas's main content,
 * in the page itself, so it scrolls with the page. A stylesheet Easel owns
 * reserves the band's height above Canvas's content, so the dashboard moves
 * down and the page grows as widgets are added. Removing that one sheet puts
 * Canvas back exactly as it was.
 *
 * Widgets marked rail sit in one column at the right of the content
 * instead, beside Canvas's own content and the band, and the same sheet
 * makes room for that column with padding on the right. Under 1000 pixels
 * the rail folds into the band, below the other widgets.
 *
 * The host stays on the html element, where Canvas's React code cannot
 * remove it. Things that must stay glued to the window (the dock, the
 * picker, the pet) are position fixed inside it.
 */
(function () {
  const CO = globalThis.CO;
  const W = CO.widgets;
  const G = CO.gridMath;
  if (W.createOverlay) return;

  // Row height and gap in pixels for each density.
  const DENSITY = { cosy: { row: 56, gap: 12 }, comfortable: { row: 72, gap: 16 }, roomy: { row: 88, gap: 20 } };
  // Space left between the band and Canvas's own content below it.
  const BELOW = 20;
  const MAX_LOOPS = 8;
  const GLIDE = "cubic-bezier(.2,.8,.2,1)";
  // The rail sticks this far below the top of the window.
  const STICK = 16;

  function make(doc, tag, cls, text) {
    const el = doc.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function applyStyles(root, doc) {
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(CO.widgetStyles);
      root.adoptedStyleSheets = [sheet];
    } catch (_) {
      const style = doc.createElement("style");
      style.textContent = CO.widgetStyles;
      root.appendChild(style);
    }
  }

  function columnsFor(width) {
    return width < 640 ? 1 : width < 1000 ? 6 : 12;
  }

  function cellOf(item) {
    return { id: item.id, col: item.col, row: item.row, cols: item.cols, rows: item.rows };
  }

  // The rail is a grid of one column, so the same maths works there.
  function railCell(item) {
    return { id: item.id, col: 0, row: item.row, cols: 1, rows: item.rows };
  }

  // Rail items and band items are tidied on their own, each in its own
  // number of columns, and only the fields that grid owns are written back.
  function tidyItems(items) {
    let changed = false;
    const write = (list, cells, keys) => cells.forEach((c, i) => {
      for (const k of keys) {
        if (list[i][k] !== c[k]) changed = true;
        list[i][k] = c[k];
      }
    });
    const band = items.filter((i) => !i.rail);
    const rail = items.filter((i) => i.rail);
    write(band, G.compact(band.map(cellOf)), ["col", "row", "cols", "rows"]);
    write(rail, G.compact(rail.map(railCell), 1), ["row", "rows"]);
    return changed;
  }

  // A per widget look, saved in its config, wins over the shared one.
  function ownLook(item, key) {
    const own = item && item.config && item.config.look && item.config.look[key];
    const list = key === "radius" ? CO.schema.RADII : CO.schema.STYLES;
    return list.includes(own) ? own : "";
  }
  function lookOf(item, key, all) {
    return ownLook(item, key) || all;
  }
  // Where the band may anchor, in order: Canvas's content area, then the
  // fallbacks the layout check tries when it is missing.
  const ANCHORS = ["content", "mainRole", "mainTag", "wrapper", "mainColumns"];

  function createOverlay(env) {
    const { doc, win, store, data } = env;
    let settings = env.settings;
    const boxes = new Map();
    const cleanups = [];
    let view = [];
    let railView = [];
    let railOn = false;
    let todoShown = false;
    let folded = false;
    let columns = 12;
    let firstRender = true;
    let anchor = { mode: "none" };
    let watchContent = () => {};
    // The look worked out from the saved settings (looks.js), and what the
    // layout check decided: extra room, the spacer kind and the anchor.
    let look = CO.widgetLooks.resolve(settings.widgets);
    const fix = { extra: 0, extraRail: 0, mode: "auto" };
    let anchorKey = "";

    const host = doc.createElement("div");
    host.id = "coWidgetsHost";
    host.style.cssText = "position:absolute!important;top:0!important;left:0!important;width:100%!important;height:0!important;"
      + "overflow:visible!important;pointer-events:none!important;z-index:1000!important;display:block!important;"
      + "margin:0!important;padding:0!important;border:0!important;background:none!important;transform:none!important;";
    const root = CO.attachRoot(host);
    applyStyles(root, doc);
    const frame = make(doc, "div", "frame");
    const band = make(doc, "div", "band");
    band.dataset.co = "band";
    const grid = make(doc, "div", "grid");
    grid.dataset.co = "grid";
    band.appendChild(grid);
    // The rail: its own column of widgets at the right of the content.
    const rail = make(doc, "div", "band rail");
    rail.dataset.co = "rail";
    rail.setAttribute("aria-label", "Widget rail");
    rail.setAttribute("role", "group");
    const railGrid = make(doc, "div", "grid");
    railGrid.dataset.co = "railGrid";
    rail.appendChild(railGrid);
    rail.hidden = true;
    const live = make(doc, "div", "visuallyHidden");
    live.setAttribute("aria-live", "polite");
    live.dataset.co = "live";
    frame.append(band, rail, live);
    root.appendChild(frame);
    doc.documentElement.appendChild(host);
    // The sheet that makes room above Canvas's content. Made through the
    // core's sheet helper, which also works under a strict page CSP.
    const spacer = CO.injector.createSheet(doc);
    let spacerCss = "";

    function on(target, type, fn, opts) {
      const guarded = CO.guard(fn, "widgets " + type);
      target.addEventListener(type, guarded, opts);
      cleanups.push(() => target.removeEventListener(type, guarded, opts));
    }

    function routeId() {
      return CO.route.detect(win.location.pathname, CO.selectors.routes).id;
    }

    // clientWidth leaves out the scroll bar.
    function viewport() {
      const el = doc.documentElement;
      return { w: el.clientWidth || win.innerWidth, h: el.clientHeight || win.innerHeight };
    }

    function metrics() {
      return DENSITY[settings.widgets.density] || DENSITY.comfortable;
    }

    function findItem(id) {
      return settings.widgets.items.find((i) => i.id === id) || null;
    }

    function reducedMotion() {
      try {
        return Boolean(win.matchMedia && win.matchMedia("(prefers-reduced-motion: reduce)").matches);
      } catch (_) {
        return false;
      }
    }

    function motion() {
      return reducedMotion() ? "off" : look.motion || "calm";
    }

    // A box whose body holds the focus is never rebuilt by a re render, so
    // typing in a note survives a save from this or another tab.
    function bodyHasFocus(rec) {
      const active = root.activeElement;
      return Boolean(active && rec.body.contains(active));
    }

    function createWidget(rec, item, def) {
      const ctx = {
        id: item.id,
        config: W.normaliseConfig(def, item.config),
        // The saved config as stored, for a widget whose defaults follow
        // the shared look and need working out again when it changes.
        rawConfig: () => (findItem(item.id) || item).config,
        doc,
        data: {
          get: () => data.get(item.id),
          set: (value) => data.set(item.id, value),
          subscribe: (fn) => data.subscribe((ids) => { if (ids.has(item.id)) fn(); }),
        },
        api: CO.api,
        label: rec.label,
        requestRender: () => render(),
        // A small count in the header bar, such as how many tasks are open.
        setBadge(text) {
          if (!text) {
            if (rec.chip) rec.chip.remove();
            rec.chip = null;
            return;
          }
          if (!rec.chip) {
            rec.chip = make(doc, "span", "chip");
            rec.title.after(rec.chip);
          }
          W.roll(rec.chip, String(text));
        },
      };
      try {
        const inst = def.create(ctx);
        if (!inst || !inst.el) throw new Error("no element");
        rec.instance = inst;
        rec.body.appendChild(inst.el);
      } catch (err) {
        rec.instance = null;
        rec.body.replaceChildren(make(doc, "p", "placeholder", "This widget could not start."));
        CO.guard(() => { throw err; }, "widget " + item.type)();
      }
    }

    function buildBox(item) {
      const def = W.get(item.type);
      // Two widgets of one type need names a screen reader can tell apart:
      // the widget's own title when it has one, else a number.
      const base = def ? def.label : "Unknown widget";
      const own = item.config && typeof item.config.label === "string" ? item.config.label.trim().slice(0, 40) : "";
      const same = [...boxes.values()].filter((r) => r.type === item.type).length;
      const label = own ? base + ": " + own : same ? base + " " + (same + 1) : base;
      const el = make(doc, "section", "box");
      el.dataset.co = "widget";
      el.dataset.id = item.id;
      el.dataset.type = item.type;
      el.setAttribute("role", "region");
      el.setAttribute("aria-label", label);
      const bar = make(doc, "div", "bar");
      const badge = make(doc, "span", "typeIcon");
      badge.appendChild(W.icon(doc, def ? item.type : "unknown"));
      const title = make(doc, "span", "title", label);
      bar.append(badge, title);
      const body = make(doc, "div", "body");
      el.append(bar, body);
      const rec = { id: item.id, type: item.type, el, bar, body, title, label, def, instance: null, configSig: JSON.stringify(item.config) };
      if (def) createWidget(rec, item, def);
      else body.appendChild(make(doc, "p", "placeholder", "This widget type is not known: " + item.type));
      if (W.edit && typeof W.edit.decorate === "function") W.edit.decorate(rec, api);
      grid.appendChild(el);
      return rec;
    }

    // The title the student typed for this widget in its settings form.
    function ownTitle(item) {
      const t = item.config && item.config.look && item.config.look.title;
      return typeof t === "string" ? t.trim().slice(0, 40) : "";
    }

    function destroyBox(rec, animate) {
      boxes.delete(rec.id);
      if (rec.instance && typeof rec.instance.destroy === "function") {
        CO.guard(() => rec.instance.destroy(), "widget destroy")();
      }
      if (animate && motion() !== "off" && typeof rec.el.animate === "function" && !doc.hidden) {
        rec.el.style.pointerEvents = "none";
        rec.el.style.zIndex = "0";
        const a = rec.el.animate([{ transform: "scale(1)", opacity: 1 }, { transform: "scale(.92)", opacity: 0 }], { duration: 180, easing: "ease-in", fill: "forwards" });
        a.onfinish = () => rec.el.remove();
        win.setTimeout(() => rec.el.remove(), 400);
      } else {
        rec.el.remove();
      }
    }

    // Widgets that read the look or course nicknames redraw when those
    // change too, not only when their own settings do.
    let shared = "";
    function updateBox(rec, item) {
      const sig = JSON.stringify(item.config) + shared;
      if (sig === rec.configSig) return;
      rec.configSig = sig;
      if (rec.def && rec.instance && typeof rec.instance.update === "function") {
        CO.guard(() => rec.instance.update(W.normaliseConfig(rec.def, item.config)), "widget update")();
      }
    }

    function isHidden() {
      return Boolean(W.edit && W.edit.isHidden && W.edit.isHidden());
    }

    function editing() {
      return Boolean(W.edit && W.edit.isEditing && W.edit.isEditing());
    }

    // Saved positions are tidied once on the full list: overlaps from an old
    // layout or a hand edited file are pushed apart and gaps float up. The
    // tidy layout is saved, so this costs one write the first time only.
    function tidySaved() {
      if (tidyItems(settings.widgets.items)) save();
    }

    // Under 1000 pixels the rail folds into the band: its widgets go below
    // the others in rail order, two side by side on six columns and one
    // under another on a phone. Derived, never saved.
    function foldIn(bandCells, railItems) {
      const below = G.bottom(bandCells);
      const span = columns >= 6 ? columns / 2 : columns;
      const placed = [];
      for (const c of G.compact(railItems.map(railCell), 1).sort((a, b) => a.row - b.row)) {
        const at = G.firstFreeSlot(placed, span, c.rows, columns);
        placed.push({ id: c.id, col: at.col, row: at.row, cols: span, rows: c.rows });
      }
      return bandCells.concat(placed.map((c) => ({ ...c, row: c.row + below })));
    }

    function place(el, c) {
      el.style.gridColumn = c.col + 1 + " / span " + c.cols;
      el.style.gridRow = c.row + 1 + " / span " + c.rows;
    }

    // Glides every box from where it was to where it is now, moving only
    // transform, so nothing on the page is laid out again while it runs.
    function flip(before, ms, easing) {
      if (motion() === "off" || doc.hidden) return;
      for (const rec of boxes.values()) {
        const a = before.get(rec.id);
        if (!a || rec.dragging || typeof rec.el.animate !== "function") continue;
        const b = rec.el.getBoundingClientRect();
        const dx = a.left - b.left;
        const dy = a.top - b.top;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
        rec.el.animate([{ transform: "translate(" + dx + "px," + dy + "px)" }, { transform: "none" }], { duration: ms || 260, easing: easing || GLIDE });
      }
    }

    function rects() {
      const out = new Map();
      for (const rec of boxes.values()) out.set(rec.id, rec.el.getBoundingClientRect());
      return out;
    }

    // Shows layouts without saving them, for a drag in progress. A plain
    // list is the band; {band, rail} shows both. Each entry is in the
    // columns of its own grid on screen now.
    function show(layouts, opts = {}) {
      const before = opts.first || rects();
      const two = Array.isArray(layouts) ? { band: layouts, rail: railView } : layouts;
      for (const [zone, list] of [[grid, two.band], [railGrid, two.rail]]) {
        for (const c of list) {
          const rec = boxes.get(c.id);
          if (!rec || (opts.keep && opts.keep === rec.id)) continue;
          if (rec.el.parentNode !== zone) zone.appendChild(rec.el);
          place(rec.el, c);
        }
      }
      sizeAll(two.band, two.rail);
      flip(before, opts.ms, opts.easing);
    }

    function rowsShown(layout, isRail) {
      const used = G.bottom(layout);
      if (!editing()) return used;
      // Editing shows one more row for the Add widget tile, or a few for
      // the first widget card when there is nothing yet. An empty rail
      // shows enough rows to drop a widget into.
      return used ? used + 1 : isRail ? 4 : 3;
    }

    function heightOf(n) {
      const m = metrics();
      return n ? n * m.row + (n - 1) * m.gap : 0;
    }

    function sizeGrid(g, cols, n) {
      const m = metrics();
      g.style.gridTemplateColumns = "repeat(" + cols + ", minmax(0, 1fr))";
      g.style.gridTemplateRows = n ? "repeat(" + n + ", " + m.row + "px)" : "none";
      g.style.gap = m.gap + "px";
      g.style.height = heightOf(n) + "px";
    }

    function sizeAll(layout, rlayout) {
      const n = rowsShown(layout);
      sizeGrid(grid, columns, n);
      band.dataset.rows = String(n);
      const rn = railOn ? rowsShown(rlayout, true) : 0;
      sizeGrid(railGrid, 1, rn);
      rail.dataset.rows = String(rn);
      pushPage(heightOf(n), railOn ? heightOf(rn) : 0);
      if (W.edit && typeof W.edit.afterLayout === "function") W.edit.afterLayout(api, layout, n, rlayout, rn);
      stick();
    }

    // Canvas's content area, or the first fallback anchor that is on the
    // page. Each is a selector from the config, never guessed here.
    function contentEl() {
      for (const key of ANCHORS) {
        const e = CO.selectors.elements[key];
        let el = null;
        try {
          el = e && e.css ? doc.querySelector(e.css) : null;
        } catch (_) {
          el = null;
        }
        if (el && el.getClientRects().length) {
          anchorKey = key;
          return el;
        }
      }
      anchorKey = "";
      return null;
    }

    // Where the band goes. Read from #content each time, so a collapsing
    // main menu or a resized window moves the band with Canvas.
    function measure() {
      const el = contentEl();
      const sx = win.scrollX || 0;
      const sy = win.scrollY || 0;
      if (el && el.getClientRects().length) {
        const cs = win.getComputedStyle(el);
        const r = el.getBoundingClientRect();
        const px = (k) => parseFloat(cs[k]) || 0;
        // A block container takes the spacer as its first line; anything
        // else (flex, grid) gets extra padding instead.
        const block = /^(block|flow-root|list-item)$/.test(cs.display);
        if (anchor.el !== el || anchor.block !== block) anchor = { el, block, padTop: px("paddingTop"), marginTop: px("marginTop") - marginAdded };
        const padTop = block && fix.mode !== "padding" ? px("paddingTop") : anchor.padTop;
        // Canvas's own side padding, without the room the rail asked for.
        const left = railSide() === "left";
        const padRight = Math.max(0, px("paddingRight") - (left ? 0 : reserved));
        const padLeft = Math.max(0, px("paddingLeft") - (left ? reserved : 0));
        anchor.padRight = padRight;
        anchor.padLeft = padLeft;
        // In margin mode the band sits in the margin Easel added above
        // the content area, so it is measured from where the box was.
        const top = r.top + sy + px("borderTopWidth") + padTop - marginAdded;
        return {
          mode: "content", block: block && fix.mode !== "padding", top, key: anchorKey, el,
          left: r.left + sx + px("borderLeftWidth") + padLeft,
          width: Math.max(0, el.clientWidth - padLeft - padRight),
          bottom: r.top + sy + el.clientHeight,
        };
      }
      anchor = { mode: "none" };
      // No content area: sit beside or below Canvas's main menu, never over it.
      let left = 16;
      let top = 16;
      try {
        const nav = doc.querySelector(CO.selectors.elements.globalNav.css);
        const n = nav && nav.getBoundingClientRect();
        if (n && n.width && n.height > n.width) left = n.right + 16;
        else if (n && n.height) top = n.bottom + sy + 16;
      } catch (_) {
        // A bad selector only costs the nicer spot.
      }
      return { mode: "page", left: left + sx, top, width: Math.max(0, viewport().w - left - 16), bottom: 0 };
    }

    // The rail's width, never more than half of the room there is, so the
    // band beside it keeps a sensible size on a smaller window.
    function railSide() {
      return look.railSide === "left" ? "left" : "right";
    }

    // The left edge of the rail: beside the content on the chosen side.
    function railX(at) {
      return railSide() === "left" ? at.left : at.left + at.width - at.railW;
    }

    function railWidth(full) {
      return Math.round(Math.min(settings.widgets.railWidth || 320, Math.max(200, full / 2)));
    }

    let placed = null;
    // How much right padding the spacer sheet added to #content, so the
    // next measure can take it away again.
    let reserved = 0;
    // The top margin the layout check's margin mode added, likewise.
    let marginAdded = 0;
    function positionBand() {
      const at = measure();
      placed = at;
      const gap = metrics().gap;
      const rw = railOn ? railWidth(at.width) : 0;
      at.railW = rw;
      const leftRail = rw && railSide() === "left";
      band.style.left = Math.round(at.left + (leftRail ? rw + gap : 0)) + "px";
      band.style.top = Math.round(at.top) + "px";
      band.style.width = Math.round(Math.max(0, at.width - (rw ? rw + gap : 0))) + "px";
      band.dataset.anchor = at.mode;
      rail.hidden = !railOn;
      rail.dataset.side = railSide();
      rail.style.left = Math.round(railX(at)) + "px";
      rail.style.top = Math.round(at.top) + "px";
      rail.style.width = rw + "px";
      // The spot just changed, so a stuck rail is placed again from it.
      stuck = null;
      stick();
      return at;
    }

    function pushPage(h, rh) {
      const at = placed || positionBand();
      let css = "";
      let pad = 0;
      let margin = 0;
      // Overlay mode, chosen by the student or by the layout check when no
      // spacer works, reserves nothing.
      if (at.mode === "content" && settings.widgets.pushPage && fix.mode !== "overlay" && (h > 0 || rh > 0)) {
        const sel = CO.selectors.elements[at.key || "content"].css.split(",")[0].trim();
        css = ":root{--co-band:" + (h > 0 ? h + BELOW + fix.extra : 0) + "px}";
        if (h > 0 && fix.mode === "margin") {
          // The last spacer before overlay: the whole content area moves
          // down, with anything Canvas positioned inside it.
          margin = h + BELOW + fix.extra;
          css += sel + "{margin-top:" + (margin + (anchor.marginTop || 0)) + "px!important}";
        } else if (h > 0) {
          css += at.block
            ? sel + "::before{content:\"\"!important;display:block!important;height:var(--co-band,0px)!important;float:none!important;margin:0!important;padding:0!important}"
            : sel + "{padding-top:calc(var(--co-band,0px) + " + anchor.padTop + "px)!important}";
        }
        // The rail column: room on its side, and the content is at least
        // as tall as the rail, so the rail never runs into the footer.
        if (rh > 0) {
          pad = at.railW + metrics().gap + fix.extraRail;
          const side = railSide() === "left" ? "left" : "right";
          css += ":root{--co-rail:" + pad + "px}" + sel + "{padding-" + side + ":calc(var(--co-rail,0px) + " + (side === "left" ? anchor.padLeft : anchor.padRight) + "px)!important;min-height:" + (rh + BELOW) + "px}";
        }
      }
      if (css === spacerCss) return;
      spacerCss = css;
      reserved = pad;
      const moved = margin !== marginAdded;
      marginAdded = margin;
      if (css) spacer.set(css);
      else spacer.clear();
      // A new margin moves the content box itself, which no resize
      // observer sees, so the band is placed again from it.
      if (moved) positionBand();
    }

    // The rail follows the window once its top scrolls away, the way
    // position sticky would; sticky itself cannot work in a host anchored
    // to the document. It turns fixed while stuck, so the browser moves it
    // as smoothly as the page, and it stops at the bottom of the content.
    // A rail taller than the window, or one in Customise mode, stays put.
    let stuck = "";
    function stick() {
      const at = placed;
      let mode = "";
      let top = 0;
      if (railOn && at && settings.widgets.railSticky !== false && !editing()) {
        const h = rail.offsetHeight;
        const sy = win.scrollY || 0;
        const stop = Math.max(at.bottom, at.top + h) - h;
        if (h && h <= viewport().h - STICK * 2 && sy + STICK > at.top) {
          if (sy + STICK < stop) mode = "fixed";
          else {
            mode = "end";
            top = stop;
          }
        }
      }
      const key = mode + top + (mode === "fixed" ? (win.scrollX || 0) : "");
      if (key === stuck) return;
      stuck = key;
      rail.dataset.stuck = mode;
      if (mode === "fixed") {
        rail.style.position = "fixed";
        rail.style.top = STICK + "px";
        rail.style.left = Math.round(railX(at) - (win.scrollX || 0)) + "px";
      } else {
        rail.style.position = "";
        rail.style.top = Math.round(mode === "end" ? top : at ? at.top : 0) + "px";
        if (at) rail.style.left = Math.round(railX(at)) + "px";
      }
    }
    let stickQueued = false;
    function stickSoon() {
      if (stickQueued || !railOn) return;
      stickQueued = true;
      win.requestAnimationFrame(CO.guard(() => {
        stickQueued = false;
        stick();
      }, "widgets rail"));
    }

    // Continuous loops (pulses, shimmer, ticks) are capped, so a page full
    // of widgets never runs dozens of animations at once.
    function capLoops() {
      let n = 0;
      for (const el of root.querySelectorAll(".loop")) {
        if (n < MAX_LOOPS && !el.closest("[hidden]")) {
          el.setAttribute("data-live", "");
          n++;
        } else el.removeAttribute("data-live");
      }
    }
    let loopQueued = false;
    const loopWatch = typeof win.MutationObserver === "function" ? new win.MutationObserver(() => {
      if (loopQueued) return;
      loopQueued = true;
      win.requestAnimationFrame(CO.guard(() => {
        loopQueued = false;
        capLoops();
      }, "widget loops"));
    }) : null;
    if (loopWatch) {
      loopWatch.observe(grid, { childList: true, subtree: true });
      cleanups.push(() => loopWatch.disconnect());
    }

    // Glass needs a blur behind it. Without one, or when the system asks
    // for less transparency, glass widgets get a solid surface instead.
    function solidGlass() {
      try {
        const blur = win.CSS && (win.CSS.supports("backdrop-filter", "blur(2px)") || win.CSS.supports("-webkit-backdrop-filter", "blur(2px)"));
        return !blur || Boolean(win.matchMedia && win.matchMedia("(prefers-reduced-transparency: reduce)").matches);
      } catch (_) {
        return true;
      }
    }

    // The look on the frame: attributes for the CSS and three variables
    // (accent, surface share, blur). Animations follow the switches.
    function paintLook(lvl) {
      const L = CO.widgetLooks;
      for (const [k, v] of Object.entries(L.frameAttrs(look))) frame.dataset[k] = v;
      const a = L.anims(look, lvl);
      frame.dataset.aEnter = a.enter ? "1" : "0";
      frame.dataset.aLift = a.lift ? "1" : "0";
      frame.dataset.aCount = a.countUp ? "1" : "0";
      frame.dataset.aRing = a.ringAnim ? "1" : "0";
      const accent = L.accentCss(look);
      if (accent) frame.style.setProperty("--wa", accent);
      else frame.style.removeProperty("--wa");
      const see = look.opacity < 100;
      frame.dataset.see = see ? "1" : "0";
      frame.style.setProperty("--wop", look.opacity + "%");
      if (see && look.blur > 0) frame.style.setProperty("--wbf", "blur(" + look.blur + "px) saturate(1.5)");
      else frame.style.removeProperty("--wbf");
    }

    // One widget's own title, hidden title and accent colour.
    function paintBox(rec, item) {
      const l = (item.config && item.config.look) || {};
      rec.el.classList.toggle("noTitle", l.hideTitle === true);
      const c = typeof l.accent === "string" && CO.colour && CO.colour.normalise ? CO.colour.normalise(l.accent) : null;
      if (c) rec.el.style.setProperty("--wa", c);
      else rec.el.style.removeProperty("--wa");
      const title = ownTitle(item);
      if ((rec.ownTitle || "") !== title) {
        rec.ownTitle = title;
        rec.title.textContent = title || rec.label;
        rec.el.setAttribute("aria-label", title || rec.label);
      }
    }

    function render(opts = {}) {
      // A drag shows its own preview; a resize or a timer must not snap
      // the other widgets back to the saved layout halfway through it.
      if (W.edit && W.edit.isBusy && W.edit.isBusy()) {
        positionBand();
        return;
      }
      const rid = routeId();
      const isEditing = editing();
      look = CO.widgetLooks.resolve(settings.widgets);
      const lvl = motion();
      W.setMotion(lvl);
      W.setLook(look, CO.widgetLooks.anims(look, lvl));
      W.setCourses(settings.courses);
      shared = JSON.stringify([look.progress, look.ringShape, settings.courses]);
      frame.dataset.motion = lvl;
      frame.classList.toggle("editing", isEditing);
      frame.dataset.density = look.density;
      frame.dataset.solid = solidGlass() ? "1" : "";
      frame.dataset.radius = look.radius;
      frame.dataset.style = look.style;
      paintLook(lvl);
      tidySaved();
      const want = isHidden() && !isEditing ? [] : settings.widgets.items.filter((i) => W.shouldShow(i, rid));
      // Canvas's own To Do list hides only while one of ours shows
      // (selectors.js, canvasTodo). layoutCheck.js reports whether it was found.
      todoShown = Boolean(settings.layout && settings.layout.hideCanvasTodo) && want.some((i) => i.type === "todo");
      doc.documentElement.toggleAttribute("data-co-todo", todoShown);
      columns = columnsFor(viewport().w);
      folded = columns < 12;
      frame.dataset.columns = String(columns);
      frame.dataset.folded = folded ? "1" : "";
      const railItems = want.filter((i) => i.rail);
      // An empty rail stays hidden, even in Customise mode, so entering
      // it never squeezes the band; Move to rail starts it. With no widgets
      // at all there is nothing to squeeze, so Customise shows it empty.
      railOn = !folded && (railItems.length > 0 || (isEditing && !want.length));
      const bandCells = G.collapse(want.filter((i) => !i.rail).map(cellOf), columns);
      view = folded ? foldIn(bandCells, railItems) : bandCells;
      railView = folded ? [] : G.compact(railItems.map(railCell), 1);
      const before = firstRender ? null : opts.first || rects();
      const wantIds = new Set(want.map((i) => i.id));
      for (const rec of [...boxes.values()]) if (!wantIds.has(rec.id)) destroyBox(rec, !opts.quiet);
      const added = [];
      for (const item of want) {
        let rec = boxes.get(item.id);
        if (rec && rec.type !== item.type) {
          destroyBox(rec);
          rec = null;
        }
        if (!rec) {
          rec = buildBox(item);
          boxes.set(item.id, rec);
          added.push(rec);
        } else if (!bodyHasFocus(rec)) {
          updateBox(rec, item);
        }
        rec.el.style.opacity = String(item.opacity);
        rec.el.dataset.radius = lookOf(item, "radius", look.radius);
        rec.el.dataset.style = lookOf(item, "style", look.style);
        // data-own marks a style chosen for this widget alone, so only that
        // one overrides the look's surface.
        if (ownLook(item, "style")) rec.el.dataset.own = "1";
        else delete rec.el.dataset.own;
        paintBox(rec, item);
        rec.rail = Boolean(item.rail);
      }
      for (const [zone, list] of [[grid, view], [railGrid, railView]]) {
        for (const c of list) {
          const rec = boxes.get(c.id);
          if (!rec || rec.dragging) continue;
          if (rec.el.parentNode !== zone) zone.appendChild(rec.el);
          place(rec.el, c);
        }
      }
      positionBand();
      sizeAll(view, railView);
      // New boxes rise in, one after another in reading order, the rail last.
      const order = new Map([...view, ...railView.map((c) => ({ ...c, col: 99 }))].map((c, i) => [c.id, c.row * 100 + c.col + i / 1000]));
      added.sort((a, b) => order.get(a.id) - order.get(b.id)).forEach((rec, i) => {
        rec.el.style.setProperty("--d", Math.min(i, 12) * 40 + "ms");
        rec.el.classList.add("enter");
        on(rec.el, "animationend", (e) => { if (e.target === rec.el) rec.el.classList.remove("enter"); }, { once: true });
      });
      if (before) flip(before, opts.ms, opts.easing);
      firstRender = false;
      capLoops();
      if (W.layoutCheck) check.soon();
      if (W.edit && typeof W.edit.afterRender === "function") W.edit.afterRender(api, rid);
    }

    function update(next) {
      settings = next;
      render();
    }

    // Saves go through the settings store, which validates and coalesces
    // them, so one drag is one write.
    function save() {
      return store.saveSoon(settings).catch((err) => {
        CO.guard(() => { throw err; }, "widgets save")();
      });
    }

    // Writes layouts shown on screen back to the saved layout. A plain list
    // is the band; {band, rail} writes both and moves widgets between them.
    // On six columns each column becomes two and the saved width is kept,
    // so the arrangement survives a wider window. A folded rail widget
    // keeps its rail place, because its spot in the band is only derived.
    function commit(layouts, opts) {
      const two = Array.isArray(layouts) ? { band: layouts, rail: null } : layouts;
      const k = 12 / columns;
      for (const c of two.band) {
        const item = findItem(c.id);
        if (!item || (folded && item.rail && !(opts && opts.unrail === c.id))) continue;
        item.rail = false;
        if (k === 1) Object.assign(item, { col: c.col, row: c.row, cols: c.cols, rows: c.rows });
        else {
          const cols = opts && opts.resized === c.id ? Math.min(12, c.cols * k) : item.cols;
          Object.assign(item, { cols, col: Math.min(c.col * k, 12 - cols), row: c.row, rows: c.rows });
        }
      }
      for (const c of two.rail || []) {
        const item = findItem(c.id);
        if (item) Object.assign(item, { rail: true, row: c.row, rows: c.rows });
      }
      tidyItems(settings.widgets.items);
      render(opts);
      save();
    }

    // The layout check: measures the real page after each layout and fixes
    // what it can (layoutCheck.js). Its result goes to the health report.
    const check = W.layoutCheck ? W.layoutCheck.create({
      doc, win, band, rail, fix,
      anchor: () => (placed && placed.mode === "content" ? placed : null),
      anchorKey: () => anchorKey,
      railOn: () => railOn,
      railSide,
      pushing: () => Boolean(settings.widgets.pushPage) && spacerCss !== "",
      wanted: () => Boolean(settings.widgets.pushPage),
      canvasTodo: () => (!settings.layout || !settings.layout.hideCanvasTodo ? "off" : todoShown ? "on" : "noWidget"),
      route: routeId,
      relayout: () => {
        spacerCss = "";
        placed = null;
        render({ quiet: true });
      },
    }) : { soon() {}, stop() {}, reset() {} };
    cleanups.push(() => check.stop());

    function destroy() {
      for (const rec of [...boxes.values()]) destroyBox(rec);
      for (const fn of cleanups.splice(0)) fn();
      if (W.edit && typeof W.edit.detach === "function") W.edit.detach(api);
      spacer.clear();
      spacerCss = "";
      reserved = 0;
      marginAdded = 0;
      host.remove();
      doc.documentElement.removeAttribute("data-co-todo");
    }

    let queued = false;
    function soon() {
      if (queued) return;
      queued = true;
      win.requestAnimationFrame(CO.guard(() => {
        queued = false;
        render({ quiet: true });
      }, "widgets relayout"));
    }
    on(win, "resize", soon);
    on(win, "scroll", stickSoon, { passive: true });
    on(doc, "visibilitychange", () => {
      frame.classList.toggle("asleep", doc.hidden);
      if (!doc.hidden) render({ quiet: true });
    });
    if (typeof win.ResizeObserver === "function") {
      const ro = new win.ResizeObserver(soon);
      const watched = new Set();
      const watch = () => {
        for (const key of ["content", "wrapper"]) {
          let el = null;
          try {
            el = doc.querySelector(CO.selectors.elements[key].css);
          } catch (_) {
            el = null;
          }
          if (el && !watched.has(el)) {
            watched.add(el);
            ro.observe(el);
          }
        }
      };
      watch();
      cleanups.push(() => ro.disconnect());
      cleanups.push(() => watched.clear());
      watchContent = watch;
    }

    // The new dashboard changes pages without a reload, and Canvas mounts
    // its content late, so the path and the band's spot are checked once a
    // second while the tab is visible.
    let lastPath = win.location.pathname;
    const routeTimer = win.setInterval(CO.guard(() => {
      if (doc.hidden) return;
      watchContent();
      if (win.location.pathname !== lastPath) {
        lastPath = win.location.pathname;
        anchor = { mode: "none" };
        check.reset();
        if (typeof env.onRoute === "function") env.onRoute();
        render({ quiet: true });
        return;
      }
      const was = placed;
      const now = measure();
      if (!was || was.mode !== now.mode || Math.abs(was.left - now.left) > 0.5 || Math.abs(was.top - now.top) > 0.5 || Math.abs(was.width - now.width) > 0.5) soon();
      else if (railOn && Math.abs((was.bottom || 0) - now.bottom) > 0.5) {
        placed = { ...now, railW: was.railW };
        stick();
      }
    }, "widgets route"), 1000);
    cleanups.push(() => win.clearInterval(routeTimer));

    const api = {
      doc, win, root, frame, band, grid, rail, railGrid, host, boxes, live,
      get settings() { return settings; },
      get view() { return view; },
      get railView() { return railView; },
      get railOn() { return railOn; },
      get folded() { return folded; },
      get columns() { return columns; },
      get look() { return look; },
      metrics, data, viewport, findItem, routeId, render, update, save, destroy, on, show, commit, motion, flip, rects,
      make: (tag, cls, text) => make(doc, tag, cls, text),
      announce(text) {
        live.textContent = "";
        win.setTimeout(() => { live.textContent = text; }, 30);
      },
    };
    if (W.edit && typeof W.edit.attach === "function") W.edit.attach(api);
    render();
    return api;
  }

  W.columnsFor = columnsFor;
  W.createOverlay = createOverlay;
})();
