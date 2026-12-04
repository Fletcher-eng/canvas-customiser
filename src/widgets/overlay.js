/*
 * overlay.js: one fixed layer, inside a shadow root, that holds every widget
 * box. It sits on the html element rather than body, so Canvas's React code
 * cannot remove it, and the shadow root keeps Canvas CSS out of the widgets.
 */
(function () {
  const CO = globalThis.CO;
  const W = CO.widgets;
  if (W.createOverlay) return;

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

  function createOverlay(env) {
    const { doc, win, store, data } = env;
    let settings = env.settings;
    const boxes = new Map();
    const cleanups = [];

    const host = doc.createElement("div");
    host.id = "coWidgetsHost";
    host.style.cssText = "position:fixed!important;inset:0!important;pointer-events:none!important;z-index:1000!important;"
      + "display:block!important;margin:0!important;padding:0!important;border:0!important;background:none!important;";
    const root = CO.attachRoot(host);
    applyStyles(root, doc);
    const frame = make(doc, "div", "frame");
    const grid = make(doc, "div", "grid");
    const layer = make(doc, "div", "layer");
    frame.append(grid, layer);
    root.appendChild(frame);
    doc.documentElement.appendChild(host);

    function on(target, type, fn, opts) {
      const guarded = CO.guard(fn, "widgets " + type);
      target.addEventListener(type, guarded, opts);
      cleanups.push(() => target.removeEventListener(type, guarded, opts));
    }

    function routeId() {
      return CO.route.detect(win.location.pathname, CO.selectors.routes).id;
    }

    // clientWidth leaves out the scroll bar, so a box is never hidden under it.
    function viewport() {
      const el = doc.documentElement;
      return { w: el.clientWidth || win.innerWidth, h: el.clientHeight || win.innerHeight };
    }

    function gridSize() {
      return settings.widgets.grid;
    }

    function findItem(id) {
      return settings.widgets.items.find((i) => i.id === id) || null;
    }

    // A box whose body holds the focus is never touched by a re render, so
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
      const title = make(doc, "span", "title", label);
      bar.appendChild(title);
      const body = make(doc, "div", "body");
      el.append(bar, body);
      const rec = { id: item.id, type: item.type, el, bar, body, title, label, def, instance: null, configSig: JSON.stringify(item.config) };
      if (def) createWidget(rec, item, def);
      else body.appendChild(make(doc, "p", "placeholder", "This widget type is not known: " + item.type));
      if (W.edit && typeof W.edit.decorate === "function") W.edit.decorate(rec, api);
      layer.appendChild(el);
      return rec;
    }

    function destroyBox(rec) {
      if (rec.instance && typeof rec.instance.destroy === "function") {
        CO.guard(() => rec.instance.destroy(), "widget destroy")();
      }
      rec.el.remove();
      boxes.delete(rec.id);
    }

    function position(rec, item, vp) {
      if (rec.dragging) return;
      const b = CO.wutil.placeBox(item, vp, gridSize());
      const s = rec.el.style;
      s.left = b.left + "px";
      s.top = b.top + "px";
      s.width = b.width + "px";
      s.height = b.height + "px";
      s.opacity = String(item.opacity);
      rec.box = b;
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

    function render() {
      const rid = routeId();
      const vp = viewport();
      const editing = Boolean(W.edit && W.edit.isEditing && W.edit.isEditing());
      frame.classList.toggle("editing", editing);
      grid.style.backgroundSize = gridSize() + "px " + gridSize() + "px";
      const want = isHidden() && !editing ? [] : settings.widgets.items.filter((i) => W.shouldShow(i, rid));
      const wantIds = new Set(want.map((i) => i.id));
      for (const rec of [...boxes.values()]) if (!wantIds.has(rec.id)) destroyBox(rec);
      for (const item of want) {
        let rec = boxes.get(item.id);
        if (rec && bodyHasFocus(rec)) continue;
        if (rec && rec.type !== item.type) {
          destroyBox(rec);
          rec = null;
        }
        if (!rec) {
          rec = buildBox(item);
          boxes.set(item.id, rec);
        } else {
          updateBox(rec, item);
        }
        position(rec, item, vp);
      }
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

    function destroy() {
      for (const rec of [...boxes.values()]) destroyBox(rec);
      for (const fn of cleanups.splice(0)) fn();
      if (W.edit && typeof W.edit.detach === "function") W.edit.detach(api);
      host.remove();
    }

    let resizeQueued = false;
    on(win, "resize", () => {
      if (resizeQueued) return;
      resizeQueued = true;
      win.requestAnimationFrame(() => {
        resizeQueued = false;
        render();
      });
    });
    on(doc, "visibilitychange", () => { if (!doc.hidden) render(); });

    // The new dashboard changes pages without a reload, so the path is
    // checked once a second while the tab is visible.
    let lastPath = win.location.pathname;
    const routeTimer = win.setInterval(CO.guard(() => {
      if (doc.hidden || win.location.pathname === lastPath) return;
      lastPath = win.location.pathname;
      if (typeof env.onRoute === "function") env.onRoute();
      render();
    }, "widgets route"), 1000);
    cleanups.push(() => win.clearInterval(routeTimer));

    const api = {
      doc, win, root, frame, layer, host, boxes,
      get settings() { return settings; },
      data, viewport, gridSize, findItem, routeId, render, update, save, destroy, on, make: (tag, cls, text) => make(doc, tag, cls, text),
    };
    if (W.edit && typeof W.edit.attach === "function") W.edit.attach(api);
    render();
    return api;
  }

  W.createOverlay = createOverlay;
})();
