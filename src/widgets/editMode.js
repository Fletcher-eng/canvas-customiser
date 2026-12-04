/*
 * editMode.js: the dock and Customise mode. Widgets only move while
 * Customise mode is on, so a stray click on the dashboard never drags one.
 * The header bar is the drag handle; the widget lifts, a ghost shows the
 * cell it will land in, and the others glide out of the way. Every gesture
 * ends in one settings write, through the same store as the options page.
 */
(function () {
  const CO = globalThis.CO;
  const W = CO.widgets;
  const G = CO.gridMath;
  if (W.edit) return;

  // Per tab on purpose: hiding widgets for one lesson should not hide them
  // in every other tab, so this never goes into settings.
  const HIDDEN_KEY = "easelWidgetsHidden";
  // Clock and Next due across the top, To do down the right, courses under.
  const STARTER = [
    { type: "clock", col: 0, row: 0, cols: 3, rows: 3 },
    { type: "nextDue", col: 3, row: 0, cols: 5, rows: 3 },
    { type: "todo", col: 8, row: 0, cols: 4, rows: 6 },
    { type: "courseCards", col: 0, row: 3, cols: 8, rows: 3, config: { columns: 3 } },
  ];
  const SPRING = "cubic-bezier(.34,1.45,.64,1)";
  const MAX_CELLS = 12 * 60;
  const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

  let api = null;
  let editing = false;
  let dock = null;
  let palette = null;
  let removeKeys = null;
  let ghost = null;
  let cells = [];
  let addTile = null;
  let empty = null;
  let gesture = null;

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

  function commitConfig(id, patch) {
    const item = api && api.findItem(id);
    if (!item) return;
    Object.assign(item, patch);
    api.render();
    api.save();
  }

  function cellOf(view, id) {
    return view.find((c) => c.id === id) || null;
  }

  function where(rec, c) {
    return rec.label + ", column " + (c.col + 1) + ", row " + (c.row + 1);
  }

  // The smallest size, counted in the columns on screen now.
  function minIn(rec) {
    const m = W.sizeOf(rec.def).min;
    const k = 12 / api.columns;
    return { cols: Math.max(1, Math.ceil(m.cols / k)), rows: m.rows };
  }

  function pitch() {
    const g = api.grid.getBoundingClientRect();
    const m = api.metrics();
    const n = api.columns;
    return { x: (g.width + m.gap) / n, y: m.row + m.gap, gap: m.gap, colW: (g.width - m.gap * (n - 1)) / n };
  }

  function showGhost(c, label) {
    if (!ghost) {
      ghost = api.make("div", "ghost");
      ghost.dataset.co = "ghost";
      ghost.setAttribute("aria-hidden", "true");
      ghost.appendChild(api.make("span", "ghostLabel"));
    }
    ghost.style.gridColumn = c.col + 1 + " / span " + c.cols;
    ghost.style.gridRow = c.row + 1 + " / span " + c.rows;
    ghost.firstChild.textContent = label || "";
    ghost.firstChild.hidden = !label;
    if (!ghost.isConnected) api.grid.appendChild(ghost);
  }

  function hideGhost() {
    if (ghost) ghost.remove();
  }

  // One pointer gesture on the header bar (move) or the corner grip
  // (resize). Nothing is written until the pointer is let go, and a gesture
  // that ends where it started writes nothing at all.
  function startGesture(rec, e, kind) {
    if (!editing || e.button !== 0 || gesture) return;
    if (kind === "move" && (api.columns === 1 || (e.target.closest && e.target.closest("button:not([data-co=handle]),input,select,textarea,a,label")))) return;
    const base = api.view.map((c) => ({ ...c }));
    const me = cellOf(base, rec.id);
    if (!me) return;
    e.preventDefault();
    const target = e.currentTarget;
    try {
      target.setPointerCapture(e.pointerId);
    } catch (_) {
      // Capture can fail for synthetic events; dragging still works.
    }
    const p = pitch();
    const start = { x: e.clientX, y: e.clientY, w: rec.el.offsetWidth, h: rec.el.offsetHeight };
    let preview = base;
    let lastKey = me.col + "," + me.row + "," + me.cols + "," + me.rows;
    let lastX = e.clientX;
    let tilt = 0;
    rec.dragging = true;
    rec.el.classList.add(kind === "move" ? "lifted" : "sizing");
    showGhost(me, kind === "resize" ? me.cols + " by " + me.rows : "");
    const move = CO.guard((ev) => {
      const dx = ev.clientX - start.x;
      const dy = ev.clientY - start.y;
      let next;
      if (kind === "move") {
        // The tilt follows how fast the pointer moves sideways, and fades.
        if (api.motion() === "full") tilt = clamp(tilt * 0.7 + (ev.clientX - lastX) * 0.25, -4, 4);
        lastX = ev.clientX;
        rec.el.style.transform = "translate(" + dx + "px," + dy + "px) rotate(" + tilt.toFixed(2) + "deg)";
        const col = clamp(Math.round(me.col + dx / p.x), 0, api.columns - me.cols);
        const row = Math.max(0, Math.round(me.row + dy / p.y));
        next = { col, row, cols: me.cols, rows: me.rows };
      } else {
        const m = minIn(rec);
        const w = Math.max(start.w + dx, m.cols * p.colW);
        const h = Math.max(start.h + dy, m.rows * api.metrics().row);
        rec.el.style.width = w + "px";
        rec.el.style.height = h + "px";
        next = {
          col: me.col, row: me.row,
          cols: clamp(Math.round((w + p.gap) / p.x), m.cols, api.columns - me.col),
          rows: clamp(Math.round((h + p.gap) / p.y), m.rows, G.MAX_ROWS),
        };
      }
      const key = next.col + "," + next.row + "," + next.cols + "," + next.rows;
      if (key === lastKey) return;
      lastKey = key;
      preview = kind === "move"
        ? G.place(base, rec.id, next.col, next.row, api.columns)
        : G.resize(base, rec.id, next.cols, next.rows, minIn(rec), api.columns);
      const mine = cellOf(preview, rec.id);
      api.show(preview, { keep: rec.id });
      showGhost(mine, kind === "resize" ? mine.cols + " by " + mine.rows : "");
    }, "widget drag");
    const finish = (cancel) => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", up);
      target.removeEventListener("pointercancel", cancelled);
      api.win.removeEventListener("keydown", onEsc, true);
      gesture = null;
      const first = api.rects();
      rec.dragging = false;
      rec.el.classList.remove("lifted", "sizing");
      rec.el.style.transform = "";
      rec.el.style.width = "";
      rec.el.style.height = "";
      hideGhost();
      if (cancel || G.same(preview, base)) {
        api.render({ first });
        return;
      }
      api.commit(preview, { first, ms: 380, easing: SPRING, resized: kind === "resize" ? rec.id : null });
      const now = cellOf(api.view, rec.id);
      if (now) api.announce(kind === "move" ? where(rec, now) : rec.label + ", " + now.cols + " by " + now.rows);
    };
    const up = CO.guard(() => finish(false), "widget drop");
    const cancelled = CO.guard(() => finish(true), "widget drop");
    // Escape puts the widget back. Caught on the window, before the
    // document listener that would leave Customise mode.
    const onEsc = CO.guard((ev) => {
      if (ev.key !== "Escape") return;
      ev.stopPropagation();
      ev.preventDefault();
      finish(true);
    }, "widget drag escape");
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", up);
    target.addEventListener("pointercancel", cancelled);
    api.win.addEventListener("keydown", onEsc, true);
    gesture = { rec, finish };
  }

  // A move up or down under compaction can need more than one row to pass
  // the neighbour, so it tries further until the widget really moves.
  function stepMove(rec, dx, dy) {
    const base = api.view.map((c) => ({ ...c }));
    const me = cellOf(base, rec.id);
    if (!me) return;
    if (api.columns === 1) {
      if (dy) swapInOrder(rec, dy);
      return;
    }
    if (dx) {
      const out = G.place(base, rec.id, me.col + dx, me.row, api.columns);
      if (!G.same(out, base)) apply(rec, out);
      return;
    }
    const limit = G.bottom(base) + 1;
    for (let k = 1; k <= limit; k++) {
      const out = G.place(base, rec.id, me.col, me.row + dy * k, api.columns);
      const now = cellOf(out, rec.id);
      if (now.row !== me.row || now.col !== me.col) {
        apply(rec, out);
        return;
      }
    }
    api.announce(where(rec, me));
  }

  function stepSize(rec, dx, dy) {
    const base = api.view.map((c) => ({ ...c }));
    const me = cellOf(base, rec.id);
    if (!me) return;
    const out = G.resize(base, rec.id, me.cols + dx, me.rows + dy, minIn(rec), api.columns);
    if (G.same(out, base)) {
      api.announce(rec.label + ", " + me.cols + " by " + me.rows);
      return;
    }
    api.commit(out, { resized: rec.id });
    const now = cellOf(api.view, rec.id);
    if (now) api.announce(rec.label + ", " + now.cols + " by " + now.rows);
  }

  function apply(rec, out) {
    api.commit(out, {});
    const now = cellOf(api.view, rec.id);
    if (now) api.announce(where(rec, now));
  }

  // One column shows the widgets in reading order, so up and down swap a
  // widget with its neighbour in that order, on the saved 12 column layout.
  function swapInOrder(rec, dir) {
    const order = [...api.view].sort((a, b) => a.row - b.row || a.col - b.col);
    const at = order.findIndex((c) => c.id === rec.id);
    const other = order[at + dir];
    if (at < 0 || !other) {
      api.announce(rec.label + (dir < 0 ? " is first" : " is last"));
      return;
    }
    const a = api.findItem(rec.id);
    const b = api.findItem(other.id);
    if (!a || !b) return;
    const keep = { col: a.col, row: a.row };
    Object.assign(a, { col: b.col, row: b.row });
    Object.assign(b, keep);
    if (dir < 0) a.row = Math.min(a.row, b.row);
    else b.row = Math.min(a.row, b.row);
    const tidy = G.compact(api.settings.widgets.items.map((i) => ({ id: i.id, col: i.col, row: i.row, cols: i.cols, rows: i.rows })), 12, dir < 0 ? a.id : b.id);
    tidy.forEach((c, i) => Object.assign(api.settings.widgets.items[i], { col: c.col, row: c.row }));
    api.render();
    api.save();
    api.announce(rec.label + ", " + (at + dir + 1) + " of " + order.length);
  }

  function keyboard(rec, handle) {
    handle.addEventListener("keydown", CO.guard((e) => {
      const dir = ARROWS[e.key];
      if (!editing || !dir) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.shiftKey) {
        if (api.columns > 1) stepSize(rec, dir[0], dir[1]);
      } else stepMove(rec, dir[0], dir[1]);
    }, "widget keys"));
  }

  function tool(rec, co, label, iconName) {
    const b = api.make("button", "tool");
    b.type = "button";
    b.dataset.co = co;
    b.setAttribute("aria-label", label);
    b.title = label;
    b.appendChild(W.icon(api.doc, iconName));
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
      commitConfig(rec.id, { config: W.normaliseConfig(def, { ...it.config, [key]: value }) });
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
    showOn.addEventListener("change", () => commitConfig(rec.id, { showOn: showOn.value }));
    field(form, "Show on", showOn, false);
    const opacity = api.make("input");
    opacity.type = "range";
    opacity.min = "0.2";
    opacity.max = "1";
    opacity.step = "0.05";
    opacity.value = String(item.opacity);
    opacity.addEventListener("input", () => commitConfig(rec.id, { opacity: Number(opacity.value) }));
    field(form, "Opacity", opacity, false);
    const done = api.make("button", "btn primary", "Done");
    done.type = "button";
    done.addEventListener("click", () => closeForm(rec, true));
    form.appendChild(done);
    const r = rec.el.getBoundingClientRect();
    if (r.top > api.viewport().h / 2) form.classList.add("above");
    if (r.left > api.viewport().w / 2) form.classList.add("right");
    rec.form = form;
    rec.el.classList.add("formOpen");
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
    rec.el.classList.remove("formOpen");
    if (rec.gear) rec.gear.setAttribute("aria-expanded", "false");
    if (refocus && rec.gear && rec.gear.isConnected) rec.gear.focus();
  }

  function removeWidget(rec) {
    const held = api.data.get(rec.id);
    if (Object.keys(held).length && !api.win.confirm("Delete this " + rec.label + " widget and what it holds?")) return;
    const s = api.settings;
    const order = [...api.view].sort((a, b) => a.row - b.row || a.col - b.col).map((c) => c.id);
    const at = order.indexOf(rec.id);
    s.widgets.items = s.widgets.items.filter((i) => i.id !== rec.id);
    api.data.remove(rec.id);
    api.render();
    api.save();
    api.announce(rec.label + " deleted");
    focusBox(order[at + 1] || order[at - 1]);
  }

  function decorate(rec) {
    const handle = tool(rec, "handle", "Move " + rec.label, "grip");
    // The keys are said, not a secret: the title becomes the description.
    handle.title = "Move " + rec.label + ". Arrow keys move it, Shift and arrow keys change its size";
    handle.setAttribute("aria-keyshortcuts", "ArrowUp ArrowDown ArrowLeft ArrowRight Shift+ArrowUp Shift+ArrowDown Shift+ArrowLeft Shift+ArrowRight");
    // On one column there is nothing to drag to, so up and down buttons
    // stand in for it. They only show there.
    const upB = tool(rec, "up", "Move " + rec.label + " up", "up");
    const downB = tool(rec, "down", "Move " + rec.label + " down", "down");
    upB.classList.add("narrowOnly");
    downB.classList.add("narrowOnly");
    rec.gear = tool(rec, "gear", rec.label + " settings", "gear");
    rec.gear.setAttribute("aria-expanded", "false");
    const del = tool(rec, "delete", "Delete " + rec.label, "close");
    const grip = api.make("div", "resize");
    grip.dataset.co = "resize";
    grip.setAttribute("aria-hidden", "true");
    rec.el.appendChild(grip);
    rec.bar.addEventListener("pointerdown", CO.guard((e) => startGesture(rec, e, "move"), "widget grab"));
    grip.addEventListener("pointerdown", CO.guard((e) => startGesture(rec, e, "resize"), "widget grab"));
    keyboard(rec, handle);
    upB.addEventListener("click", CO.guard(() => swapInOrder(rec, -1), "widget up"));
    downB.addEventListener("click", CO.guard(() => swapInOrder(rec, 1), "widget down"));
    rec.gear.addEventListener("click", CO.guard(() => openForm(rec), "widget form"));
    del.addEventListener("click", CO.guard(() => removeWidget(rec), "widget delete"));
  }

  function newItem(type, at, showOn, config) {
    const def = W.get(type);
    if (!def) return null;
    const s = api.settings;
    const ids = new Set(s.widgets.items.map((i) => i.id));
    let id = CO.wutil.newId();
    while (ids.has(id)) id = CO.wutil.newId();
    const size = W.sizeOf(def);
    return {
      id, type, col: at.col, row: at.row, cols: at.cols || size.cols, rows: at.rows || size.rows, showOn, opacity: 1,
      config: W.normaliseConfig(def, { ...def.defaults, ...(config || {}) }),
    };
  }

  function cells12() {
    return api.settings.widgets.items.map((i) => ({ id: i.id, col: i.col, row: i.row, cols: i.cols, rows: i.rows }));
  }

  function addItems(list) {
    const s = api.settings;
    const added = [];
    for (const it of list) {
      if (it && s.widgets.items.length < CO.schema.MAX_WIDGETS) {
        s.widgets.items.push(it);
        added.push(it);
      }
    }
    api.render();
    api.save();
    return added;
  }

  // Added away from the dashboard, a dashboard only widget would vanish at once.
  function showOnHere() {
    return api.routeId() === "dashboard" ? "dashboard" : "everywhere";
  }

  function addWidget(type) {
    const def = W.get(type);
    if (!def) return;
    const size = W.sizeOf(def);
    const slot = G.firstFreeSlot(cells12(), size.cols, size.rows);
    const [it] = addItems([newItem(type, slot, showOnHere())]);
    closePalette();
    if (it) {
      api.announce(def.label + " added, column " + (slot.col + 1) + ", row " + (slot.row + 1));
      focusBox(it.id);
    }
  }

  function addStarter() {
    const below = G.bottom(cells12());
    const added = addItems(STARTER.map((s) => newItem(s.type, { ...s, row: s.row + below }, showOnHere(), s.config)));
    closePalette();
    api.announce("Starter layout added");
    if (added[0]) focusBox(added[0].id);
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

  function paletteButton(text, iconName, cls) {
    const b = api.make("button", cls || "");
    b.type = "button";
    b.append(W.icon(api.doc, iconName), api.make("span", "", text));
    palette.appendChild(b);
    return b;
  }

  function togglePalette() {
    if (palette) {
      closePalette();
      return;
    }
    palette = api.make("div", "palette");
    palette.dataset.co = "palette";
    palette.setAttribute("role", "group");
    palette.setAttribute("aria-label", "Add widget");
    palette.appendChild(api.make("p", "paletteTitle", "Add widget"));
    const full = api.settings.widgets.items.length >= CO.schema.MAX_WIDGETS;
    if (full) palette.appendChild(api.make("p", "muted", "You have 30 widgets, the most there can be."));
    for (const { type, label } of W.list()) {
      const b = paletteButton(label, type);
      b.dataset.type = type;
      b.disabled = full;
      b.addEventListener("click", CO.guard(() => addWidget(type), "widget add"));
    }
    const starter = paletteButton("Starter layout", "sparkle", "starterChoice");
    starter.dataset.co = "starterLayout";
    starter.disabled = api.settings.widgets.items.length + STARTER.length > CO.schema.MAX_WIDGETS;
    starter.addEventListener("click", CO.guard(addStarter, "widget starter"));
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
    dock.edit = dockButton("edit", "Customise widgets");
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
    dock.starter.addEventListener("click", CO.guard(addStarter, "widget starter"));
    dock.add.addEventListener("click", CO.guard(togglePalette, "widget palette"));
    dock.hide.addEventListener("click", CO.guard(() => {
      writeHidden(!hidden);
      api.render();
    }, "widget hide"));
    dock.edit.addEventListener("click", CO.guard(toggle, "widget edit"));
    api.frame.appendChild(dock.el);
  }

  // The soft dashed tiles, the Add widget tile and the first widget card.
  // They are only in the page while editing.
  function afterLayout(a, layout, rows) {
    if (api !== a) return;
    const n = editing ? Math.min(MAX_CELLS, a.columns * rows) : 0;
    while (cells.length > n) cells.pop().remove();
    for (let i = cells.length; i < n; i++) {
      const c = a.make("div", "cell");
      c.setAttribute("aria-hidden", "true");
      cells.push(c);
      a.grid.insertBefore(c, a.grid.firstChild);
    }
    cells.forEach((c, i) => {
      c.style.gridColumn = String((i % a.columns) + 1);
      c.style.gridRow = String(Math.floor(i / a.columns) + 1);
    });
    const used = G.bottom(layout);
    const showAdd = editing && used > 0;
    if (showAdd && !addTile) {
      addTile = a.make("button", "addTile");
      addTile.type = "button";
      addTile.dataset.co = "addTile";
      addTile.append(W.icon(a.doc, "plus"), a.make("span", "", "Add widget"));
      addTile.addEventListener("click", CO.guard(() => {
        if (!palette) togglePalette();
      }, "widget add tile"));
    }
    if (addTile) {
      if (showAdd) {
        addTile.style.gridRow = String(used + 1);
        if (!addTile.isConnected) a.grid.appendChild(addTile);
      } else addTile.remove();
    }
    const showEmpty = editing && used === 0;
    if (showEmpty && !empty) {
      empty = a.make("div", "emptyCard");
      empty.dataset.co = "empty";
      const art = a.make("div", "emptyArt");
      art.appendChild(W.icon(a.doc, "sparkle"));
      const h = a.make("p", "emptyTitle", "Add your first widget");
      const p = a.make("p", "muted", "Widgets sit above your dashboard and the page grows as you add more. Start with a ready made layout or pick your own.");
      const row = a.make("div", "emptyActions");
      const starter = a.make("button", "btn primary", "Starter layout");
      starter.type = "button";
      starter.dataset.co = "emptyStarter";
      starter.addEventListener("click", CO.guard(addStarter, "widget starter"));
      const pick = a.make("button", "btn", "Add widget");
      pick.type = "button";
      pick.dataset.co = "emptyAdd";
      pick.addEventListener("click", CO.guard(() => {
        if (!palette) togglePalette();
      }, "widget add"));
      row.append(starter, pick);
      empty.append(art, h, p, row);
    }
    if (empty) {
      if (showEmpty) {
        if (!empty.isConnected) a.grid.appendChild(empty);
      } else empty.remove();
    }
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
    cells = [];
    addTile = null;
    empty = null;
    ghost = null;
    gesture = null;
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
      } else if (palette && palette.contains(CO.deepActive(api.doc))) {
        e.stopPropagation();
        closePalette();
        dock.add.focus();
      } else exit();
    }, "widget escape");
    api.doc.addEventListener("keydown", onKey, true);
    removeKeys = () => api && api.doc.removeEventListener("keydown", onKey, true);
    api.render();
  }

  function exit() {
    if (!api || !editing) return;
    if (gesture) gesture.finish(true);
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
    attach, detach, decorate, afterRender, afterLayout, enter, exit, toggle,
    isEditing: () => editing,
    isBusy: () => Boolean(gesture),
    isHidden: () => hidden,
  };
})();
