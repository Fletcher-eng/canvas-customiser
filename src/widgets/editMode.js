/*
 * editMode.js: the dock and edit mode. Widgets are only movable while edit
 * mode is on, so a stray click on the dashboard never drags a box. Every
 * gesture ends in one settings write, through the same store as the options
 * page.
 */
(function () {
  const CO = globalThis.CO;
  const W = CO.widgets;
  if (W.edit) return;

  // Per tab on purpose: hiding widgets for one lesson should not hide them
  // in every other tab, so this never goes into settings.
  const HIDDEN_KEY = "easelWidgetsHidden";
  const STARTER = [
    { type: "clock", x: 0.05, y: 0.05 },
    { type: "courseCards", x: 0.25, y: 0.05 },
    { type: "todo", x: 0.55, y: 0.05 },
    { type: "notes", x: 0.05, y: 0.3 },
  ];

  let api = null;
  let editing = false;
  let dock = null;
  let palette = null;
  let removeKeys = null;

  function readHidden() {
    try {
      return window.sessionStorage.getItem(HIDDEN_KEY) === "1";
    } catch (_) {
      return false;
    }
  }
  let hidden = readHidden();

  function writeHidden(v) {
    hidden = v;
    try {
      if (v) window.sessionStorage.setItem(HIDDEN_KEY, "1");
      else window.sessionStorage.removeItem(HIDDEN_KEY);
    } catch (_) {
      // Storage can be blocked; the toggle then lasts until the page reloads.
    }
  }

  function clamp(n, min, max) {
    return Math.min(Math.max(min, max), Math.max(min, n));
  }

  function commit(id, patch) {
    const item = api && api.findItem(id);
    if (!item) return;
    Object.assign(item, patch);
    api.render();
    api.save();
  }

  function setFraction(rec, left, top) {
    const vp = api.viewport();
    const g = api.gridSize();
    const l = clamp(CO.wutil.snap(left, g), 0, vp.w - rec.box.width);
    const t = clamp(CO.wutil.snap(top, g), 0, vp.h - rec.box.height);
    commit(rec.id, CO.wutil.boxToFraction({ left: l, top: t }, vp));
  }

  function setSize(rec, width, height) {
    const vp = api.viewport();
    const g = api.gridSize();
    const w = clamp(CO.wutil.snap(width, g), CO.wutil.MIN_W, Math.min(800, vp.w - rec.box.left));
    const h = clamp(CO.wutil.snap(height, g), CO.wutil.MIN_H, Math.min(800, vp.h - rec.box.top));
    commit(rec.id, { w, h });
  }

  // One pointer gesture: the box follows the pointer with no writes, and the
  // final spot is saved once on release.
  function gesture(rec, grip, kind) {
    grip.addEventListener("pointerdown", CO.guard((e) => {
      if (!editing || e.button !== 0 || !rec.box) return;
      e.preventDefault();
      try {
        grip.setPointerCapture(e.pointerId);
      } catch (_) {
        // Capture can fail for synthetic events; dragging still works.
      }
      const start = { x: e.clientX, y: e.clientY, ...rec.box };
      let now = { left: start.left, top: start.top, width: start.width, height: start.height };
      rec.dragging = true;
      const move = CO.guard((ev) => {
        const vp = api.viewport();
        const dx = ev.clientX - start.x;
        const dy = ev.clientY - start.y;
        if (kind === "move") {
          now.left = clamp(start.left + dx, 0, vp.w - start.width);
          now.top = clamp(start.top + dy, 0, vp.h - start.height);
          rec.el.style.left = now.left + "px";
          rec.el.style.top = now.top + "px";
        } else {
          now.width = clamp(start.width + dx, CO.wutil.MIN_W, Math.min(800, vp.w - start.left));
          now.height = clamp(start.height + dy, CO.wutil.MIN_H, Math.min(800, vp.h - start.top));
          rec.el.style.width = now.width + "px";
          rec.el.style.height = now.height + "px";
        }
      }, "widget drag");
      const end = CO.guard((ev) => {
        grip.removeEventListener("pointermove", move);
        grip.removeEventListener("pointerup", end);
        grip.removeEventListener("pointercancel", end);
        rec.dragging = false;
        if (ev.type === "pointercancel") {
          api.render();
          return;
        }
        if (kind === "move") setFraction(rec, now.left, now.top);
        else setSize(rec, now.width, now.height);
      }, "widget drop");
      grip.addEventListener("pointermove", move);
      grip.addEventListener("pointerup", end);
      grip.addEventListener("pointercancel", end);
    }, "widget grab"));
  }

  const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

  function keyboard(rec, handle) {
    handle.addEventListener("keydown", CO.guard((e) => {
      const dir = ARROWS[e.key];
      if (!editing || !dir || !rec.box) return;
      e.preventDefault();
      e.stopPropagation();
      const g = api.gridSize();
      if (e.shiftKey) setSize(rec, rec.box.width + dir[0] * g, rec.box.height + dir[1] * g);
      else setFraction(rec, rec.box.left + dir[0] * g, rec.box.top + dir[1] * g);
    }, "widget keys"));
  }

  function tool(rec, co, label, text) {
    const b = api.make("button", "tool", text);
    b.type = "button";
    b.dataset.co = co;
    b.setAttribute("aria-label", label);
    b.title = label;
    rec.bar.appendChild(b);
    return b;
  }

  function field(form, labelText, control, check) {
    const label = api.make("label", check ? "check" : "");
    const span = api.make("span", "", labelText);
    if (check) label.append(control, span);
    else label.append(span, control);
    form.appendChild(label);
    return control;
  }

  // The form is built once when opened and never rebuilt by a re render,
  // so typing in it keeps focus while each change saves live.
  function openForm(rec) {
    if (rec.form) {
      closeForm(rec);
      return;
    }
    const item = api.findItem(rec.id);
    if (!item) return;
    const def = rec.def;
    const form = api.make("div", "form");
    form.setAttribute("role", "group");
    form.setAttribute("aria-label", rec.label + " settings");
    const config = def ? W.normaliseConfig(def, item.config) : {};
    const setConfig = (key, value) => {
      const it = api.findItem(rec.id);
      if (!it) return;
      commit(rec.id, { config: W.normaliseConfig(def, { ...it.config, [key]: value }) });
    };
    for (const f of (def && def.fields) || []) {
      let control;
      if (f.kind === "checkbox") {
        control = api.make("input");
        control.type = "checkbox";
        control.checked = Boolean(config[f.key]);
        control.addEventListener("change", () => setConfig(f.key, control.checked));
        field(form, f.label, control, true);
        continue;
      }
      if (f.kind === "select") {
        control = api.make("select");
        for (const o of f.options || []) {
          const opt = api.make("option", "", o.label);
          opt.value = String(o.value);
          control.appendChild(opt);
        }
        control.value = String(config[f.key]);
        control.addEventListener("change", () => setConfig(f.key, control.value));
      } else {
        control = api.make("input");
        control.type = f.kind === "number" ? "number" : f.kind === "datetime" ? "datetime-local" : "text";
        if (f.kind === "number") {
          if (typeof f.min === "number") control.min = String(f.min);
          if (typeof f.max === "number") control.max = String(f.max);
          if (f.step) control.step = String(f.step);
        }
        if (f.kind === "text") control.maxLength = f.maxLength || 80;
        control.value = config[f.key] === undefined ? "" : String(config[f.key]);
        control.addEventListener(f.kind === "text" ? "input" : "change", () => setConfig(f.key, control.value));
      }
      field(form, f.label, control, false);
    }
    const showOn = api.make("select");
    for (const [value, text] of [["dashboard", "Dashboard only"], ["everywhere", "Every Canvas page"]]) {
      const opt = api.make("option", "", text);
      opt.value = value;
      showOn.appendChild(opt);
    }
    showOn.value = item.showOn;
    showOn.addEventListener("change", () => commit(rec.id, { showOn: showOn.value }));
    field(form, "Show on", showOn, false);
    const opacity = api.make("input");
    opacity.type = "range";
    opacity.min = "0.2";
    opacity.max = "1";
    opacity.step = "0.05";
    opacity.value = String(item.opacity);
    opacity.addEventListener("input", () => commit(rec.id, { opacity: Number(opacity.value) }));
    field(form, "Opacity", opacity, false);
    const done = api.make("button", "btn", "Done");
    done.type = "button";
    done.addEventListener("click", () => closeForm(rec, true));
    form.appendChild(done);
    if (rec.box && rec.box.top > api.viewport().h / 2) form.classList.add("above");
    rec.form = form;
    rec.el.appendChild(form);
    rec.gear.setAttribute("aria-expanded", "true");
    const first = form.querySelector("input,select");
    if (first) first.focus();
  }

  // The focus goes back to the gear that opened the form, so a keyboard
  // user is not thrown to the top of the page.
  function closeForm(rec, refocus) {
    if (!rec.form) return;
    rec.form.remove();
    rec.form = null;
    if (rec.gear) rec.gear.setAttribute("aria-expanded", "false");
    if (refocus && rec.gear && rec.gear.isConnected) rec.gear.focus();
  }

  function removeWidget(rec) {
    const held = api.data.get(rec.id);
    if (Object.keys(held).length && !api.win.confirm("Delete this " + rec.label + " widget and what it holds?")) return;
    const s = api.settings;
    const ids = s.widgets.items.map((i) => i.id);
    const at = ids.indexOf(rec.id);
    s.widgets.items = s.widgets.items.filter((i) => i.id !== rec.id);
    api.data.remove(rec.id);
    api.render();
    api.save();
    focusBox(ids[at + 1] || ids[at - 1]);
  }

  function decorate(rec) {
    const handle = tool(rec, "handle", "Move " + rec.label, "✥");
    // The keys are said, not a secret: the title becomes the description.
    handle.title = "Move " + rec.label + ". Arrow keys move it, Shift and arrow keys change its size";
    handle.setAttribute("aria-keyshortcuts", "ArrowUp ArrowDown ArrowLeft ArrowRight Shift+ArrowUp Shift+ArrowDown Shift+ArrowLeft Shift+ArrowRight");
    rec.gear = tool(rec, "gear", rec.label + " settings", "⚙");
    rec.gear.setAttribute("aria-expanded", "false");
    const del = tool(rec, "delete", "Delete " + rec.label, "✕");
    const grip = api.make("div", "resize");
    grip.dataset.co = "resize";
    grip.setAttribute("aria-hidden", "true");
    rec.el.appendChild(grip);
    gesture(rec, handle, "move");
    gesture(rec, grip, "resize");
    keyboard(rec, handle);
    rec.gear.addEventListener("click", CO.guard(() => openForm(rec), "widget form"));
    del.addEventListener("click", CO.guard(() => removeWidget(rec), "widget delete"));
  }

  function newItem(type, x, y, showOn) {
    const def = W.get(type);
    if (!def) return null;
    const s = api.settings;
    const ids = new Set(s.widgets.items.map((i) => i.id));
    let id = CO.wutil.newId();
    while (ids.has(id)) id = CO.wutil.newId();
    return {
      id, type, x, y, w: def.size.w, h: def.size.h, showOn, opacity: 1,
      config: W.normaliseConfig(def, def.defaults),
    };
  }

  function addItems(list) {
    const s = api.settings;
    for (const it of list) if (it && s.widgets.items.length < CO.schema.MAX_WIDGETS) s.widgets.items.push(it);
    api.render();
    api.save();
  }

  function addWidget(type) {
    const n = api.settings.widgets.items.length;
    const step = 0.03 * (n % 8);
    // Added away from the dashboard, a dashboard only widget would vanish at once.
    const showOn = api.routeId() === "dashboard" ? "dashboard" : "everywhere";
    const it = newItem(type, 0.1 + step, 0.1 + step, showOn);
    addItems([it]);
    closePalette();
    focusBox(it.id);
  }

  // Keeps the keyboard near the widgets after one is added or deleted.
  function focusBox(id) {
    const rec = id ? api.boxes.get(id) : null;
    const target = rec && rec.el.querySelector("[data-co=handle]");
    if (target) target.focus();
    else if (dock) dock.add.focus();
  }

  function closePalette() {
    if (palette) palette.remove();
    palette = null;
    if (dock) dock.add.setAttribute("aria-expanded", "false");
  }

  function togglePalette() {
    if (palette) {
      closePalette();
      return;
    }
    palette = api.make("div", "palette");
    palette.dataset.co = "palette";
    palette.setAttribute("role", "group");
    palette.setAttribute("aria-label", "Choose a widget");
    const full = api.settings.widgets.items.length >= CO.schema.MAX_WIDGETS;
    if (full) palette.appendChild(api.make("p", "muted", "You have 30 widgets, the most there can be."));
    for (const { type, label } of W.list()) {
      const b = api.make("button", "", label);
      b.type = "button";
      b.dataset.type = type;
      b.disabled = full;
      b.addEventListener("click", CO.guard(() => addWidget(type), "widget add"));
      palette.appendChild(b);
    }
    api.frame.appendChild(palette);
    dock.add.setAttribute("aria-expanded", "true");
    const first = palette.querySelector("button:not([disabled])");
    if (first) first.focus();
  }

  function dockButton(co, text) {
    const b = api.make("button", "", text);
    b.type = "button";
    if (co) b.dataset.co = co;
    b.setAttribute("aria-label", text);
    dock.el.appendChild(b);
    return b;
  }

  function buildDock() {
    dock = { el: api.make("div", "dock") };
    dock.el.dataset.co = "dock";
    // group, not toolbar: a toolbar promises arrow keys, and only Tab moves here.
    dock.el.setAttribute("role", "group");
    dock.el.setAttribute("aria-label", "Easel widgets");
    dock.starter = dockButton("starter", "Add a starter set");
    dock.add = dockButton("add", "Add widget");
    dock.add.setAttribute("aria-expanded", "false");
    dock.hide = dockButton("hide", "Hide widgets");
    dock.edit = dockButton("edit", "Edit widgets");
    dock.privacy = dockButton("privacy", "Privacy mode");
    // Visible on purpose so a screenshot never goes out with it left on by
    // mistake, or a forgotten blur is never mistaken for a broken page.
    dock.note = api.make("span", "privacyNote", "Privacy mode on");
    dock.note.dataset.co = "privacyNote";
    dock.el.insertBefore(dock.note, dock.el.firstChild);
    dock.privacy.addEventListener("click", CO.guard(() => {
      const p = api.settings.privacy;
      p.enabled = !p.enabled;
      api.render();
      api.save();
    }, "widget privacy"));
    dock.starter.addEventListener("click", CO.guard(() => {
      addItems(STARTER.map((s) => newItem(s.type, s.x, s.y, "dashboard")));
    }, "widget starter"));
    dock.add.addEventListener("click", CO.guard(togglePalette, "widget palette"));
    dock.hide.addEventListener("click", CO.guard(() => {
      writeHidden(!hidden);
      api.render();
    }, "widget hide"));
    dock.edit.addEventListener("click", CO.guard(toggle, "widget edit"));
    api.frame.appendChild(dock.el);
  }

  function afterRender(a, routeId) {
    if (!dock) return;
    const s = a.settings;
    dock.el.hidden = !(editing || W.dockVisible(routeId, s));
    dock.edit.setAttribute("aria-pressed", String(editing));
    dock.add.hidden = !editing;
    dock.hide.setAttribute("aria-pressed", String(hidden));
    dock.hide.hidden = editing;
    const privacyOn = Boolean(s.privacy && s.privacy.enabled);
    dock.privacy.setAttribute("aria-pressed", String(privacyOn));
    dock.note.hidden = !privacyOn;
    const onDash = routeId === "dashboard";
    dock.starter.hidden = editing || !onDash || s.widgets.items.length > 0;
    if (!editing) {
      closePalette();
      for (const rec of a.boxes.values()) closeForm(rec);
    }
  }

  function attach(a) {
    api = a;
    editing = false;
    buildDock();
  }

  function detach(a) {
    if (api !== a) return;
    if (removeKeys) removeKeys();
    removeKeys = null;
    editing = false;
    palette = null;
    dock = null;
    api = null;
  }

  function enter() {
    if (!api || editing) return;
    editing = true;
    // Escape inside an open gear form closes just that form. The root is
    // closed, so the focused element is asked, not the event path.
    const onKey = CO.guard((e) => {
      if (e.key !== "Escape") return;
      const open = [...api.boxes.values()].find((r) => r.form && r.form.contains(CO.deepActive(api.doc)));
      if (open) {
        e.stopPropagation();
        closeForm(open, true);
      } else exit();
    }, "widget escape");
    api.doc.addEventListener("keydown", onKey, true);
    removeKeys = () => api && api.doc.removeEventListener("keydown", onKey, true);
    api.render();
  }

  function exit() {
    if (!api || !editing) return;
    editing = false;
    if (removeKeys) removeKeys();
    removeKeys = null;
    api.render();
  }

  function toggle() {
    if (editing) exit();
    else enter();
  }

  W.edit = {
    attach, detach, decorate, afterRender, enter, exit, toggle,
    isEditing: () => editing,
    isHidden: () => hidden,
  };
})();
