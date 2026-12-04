/*
 * overlay.js: the widget band. Widgets sit on a 12 column grid inside a
 * shadow root, and the band is placed at the top of Canvas's main content,
 * in the page itself, so it scrolls with the page. A stylesheet Easel owns
 * reserves the band's height above Canvas's content, so the dashboard moves
 * down and the page grows as widgets are added. Removing that one sheet puts
 * Canvas back exactly as it was.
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

  function createOverlay(env) {
    const { doc, win, store, data } = env;
    let settings = env.settings;
    const boxes = new Map();
    const cleanups = [];
    let view = [];
    let columns = 12;
    let firstRender = true;
    let anchor = { mode: "none" };
    let watchContent = () => {};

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
    const live = make(doc, "div", "visuallyHidden");
    live.setAttribute("aria-live", "polite");
    live.dataset.co = "live";
    frame.append(band, live);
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
      return reducedMotion() ? "off" : settings.widgets.motion || "full";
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

    function updateBox(rec, item) {
      const sig = JSON.stringify(item.config);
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
      const items = settings.widgets.items;
      const tidy = G.compact(items.map(cellOf));
      if (G.same(tidy, items.map(cellOf))) return;
      tidy.forEach((c, i) => Object.assign(items[i], { col: c.col, row: c.row, cols: c.cols, rows: c.rows }));
      save();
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

    // Shows a layout without saving it, for a drag in progress. Each entry
    // is in the columns on screen now.
    function show(layout, opts = {}) {
      const before = opts.first || rects();
      const byId = new Map(layout.map((c) => [c.id, c]));
      for (const rec of boxes.values()) {
        const c = byId.get(rec.id);
        if (c && !(opts.keep && opts.keep === rec.id)) place(rec.el, c);
      }
      sizeBand(layout);
      flip(before, opts.ms, opts.easing);
    }

    function rowsShown(layout) {
      const used = G.bottom(layout);
      if (!editing()) return used;
      // Editing shows one more row for the Add widget tile, or a few for
      // the first widget card when there is nothing yet.
      return used ? used + 1 : 3;
    }

    function bandHeight(layout) {
      const m = metrics();
      const n = rowsShown(layout);
      return n ? n * m.row + (n - 1) * m.gap : 0;
    }

    function sizeBand(layout) {
      const m = metrics();
      const n = rowsShown(layout);
      grid.style.gridTemplateColumns = "repeat(" + columns + ", minmax(0, 1fr))";
      grid.style.gridTemplateRows = n ? "repeat(" + n + ", " + m.row + "px)" : "none";
      grid.style.gap = m.gap + "px";
      const h = bandHeight(layout);
      grid.style.height = h + "px";
      band.dataset.rows = String(n);
      pushPage(h);
      if (W.edit && typeof W.edit.afterLayout === "function") W.edit.afterLayout(api, layout, n);
    }

    function contentEl() {
      try {
        return doc.querySelector(CO.selectors.elements.content.css);
      } catch (_) {
        return null;
      }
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
        if (anchor.el !== el || anchor.block !== block) anchor = { el, block, padTop: px("paddingTop") };
        const padTop = block ? px("paddingTop") : anchor.padTop;
        return {
          mode: "content", block,
          left: r.left + sx + px("borderLeftWidth") + px("paddingLeft"),
          top: r.top + sy + px("borderTopWidth") + padTop,
          width: Math.max(0, el.clientWidth - px("paddingLeft") - px("paddingRight")),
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
      return { mode: "page", left: left + sx, top, width: Math.max(0, viewport().w - left - 16) };
    }

    let placed = null;
    function positionBand() {
      const at = measure();
      placed = at;
      band.style.left = Math.round(at.left) + "px";
      band.style.top = Math.round(at.top) + "px";
      band.style.width = Math.round(at.width) + "px";
      band.dataset.anchor = at.mode;
      return at;
    }

    function pushPage(h) {
      const at = placed || positionBand();
      let css = "";
      if (h > 0 && at.mode === "content" && settings.widgets.pushPage) {
        const sel = CO.selectors.elements.content.css.split(",")[0].trim();
        const total = h + BELOW;
        css = ":root{--co-band:" + total + "px}"
          + (at.block
            ? sel + "::before{content:\"\"!important;display:block!important;height:var(--co-band,0px)!important;float:none!important;margin:0!important;padding:0!important}"
            : sel + "{padding-top:calc(var(--co-band,0px) + " + anchor.padTop + "px)!important}");
      }
      if (css === spacerCss) return;
      spacerCss = css;
      if (css) spacer.set(css);
      else spacer.clear();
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

    function render(opts = {}) {
      // A drag shows its own preview; a resize or a timer must not snap
      // the other widgets back to the saved layout halfway through it.
      if (W.edit && W.edit.isBusy && W.edit.isBusy()) {
        positionBand();
        return;
      }
      const rid = routeId();
      const isEditing = editing();
      const lvl = motion();
      W.setMotion(lvl);
      frame.dataset.motion = lvl;
      frame.classList.toggle("editing", isEditing);
      frame.dataset.density = settings.widgets.density;
      tidySaved();
      const want = isHidden() && !isEditing ? [] : settings.widgets.items.filter((i) => W.shouldShow(i, rid));
      columns = columnsFor(viewport().w);
      frame.dataset.columns = String(columns);
      view = G.collapse(want.map(cellOf), columns);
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
      }
      for (const c of view) {
        const rec = boxes.get(c.id);
        if (rec && !rec.dragging) place(rec.el, c);
      }
      positionBand();
      sizeBand(view);
      // New boxes rise in, one after another in reading order.
      const order = new Map(view.map((c, i) => [c.id, c.row * 100 + c.col + i / 1000]));
      added.sort((a, b) => order.get(a.id) - order.get(b.id)).forEach((rec, i) => {
        rec.el.style.setProperty("--d", Math.min(i, 12) * 40 + "ms");
        rec.el.classList.add("enter");
        on(rec.el, "animationend", (e) => { if (e.target === rec.el) rec.el.classList.remove("enter"); }, { once: true });
      });
      if (before) flip(before, opts.ms, opts.easing);
      firstRender = false;
      capLoops();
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

    // Writes a layout shown in the columns on screen back to the saved
    // 12 column layout. On six columns each column becomes two and the
    // saved width is kept, so the arrangement survives a wider window.
    function commit(layout, opts) {
      const k = 12 / columns;
      for (const c of layout) {
        const item = findItem(c.id);
        if (!item) continue;
        if (k === 1) Object.assign(item, { col: c.col, row: c.row, cols: c.cols, rows: c.rows });
        else {
          const cols = opts && opts.resized === c.id ? Math.min(12, c.cols * k) : item.cols;
          Object.assign(item, { cols, col: Math.min(c.col * k, 12 - cols), row: c.row, rows: c.rows });
        }
      }
      const tidy = G.compact(settings.widgets.items.map(cellOf));
      tidy.forEach((c, i) => Object.assign(settings.widgets.items[i], { row: c.row, col: c.col }));
      render(opts);
      save();
    }

    function destroy() {
      for (const rec of [...boxes.values()]) destroyBox(rec);
      for (const fn of cleanups.splice(0)) fn();
      if (W.edit && typeof W.edit.detach === "function") W.edit.detach(api);
      spacer.clear();
      spacerCss = "";
      host.remove();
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
        if (typeof env.onRoute === "function") env.onRoute();
        render({ quiet: true });
        return;
      }
      const was = placed;
      const now = measure();
      if (!was || was.mode !== now.mode || Math.abs(was.left - now.left) > 0.5 || Math.abs(was.top - now.top) > 0.5 || Math.abs(was.width - now.width) > 0.5) soon();
    }, "widgets route"), 1000);
    cleanups.push(() => win.clearInterval(routeTimer));

    const api = {
      doc, win, root, frame, band, grid, host, boxes, live,
      get settings() { return settings; },
      get view() { return view; },
      get columns() { return columns; },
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
