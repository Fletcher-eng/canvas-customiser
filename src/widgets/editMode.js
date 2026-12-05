/*
 * editMode.js: the dock and Customise mode. Widgets only move while
 * Customise mode is on, so a stray click on the dashboard never drags one.
 * The header bar is the drag handle; the widget lifts, a ghost shows the
 * cell it will land in, and the others glide out of the way. A widget can
 * be dragged between the band and the rail, or moved there with a button
 * on its tool row. Every gesture ends in one settings write, through the
 * same store as the options page.
 */
(function () {
  const CO = globalThis.CO;
  const W = CO.widgets;
  const G = CO.gridMath;
  if (W.edit) return;

  // Per tab on purpose: hiding widgets for one lesson should not hide them
  // in every other tab, so this never goes into settings.
  const HIDDEN_KEY = "easelWidgetsHidden";
  // The two ready made layouts live in looks.js, which the settings page
  // also loads, so Quick setup adds exactly the same widgets.
  const STARTERS = CO.widgetLooks.STARTERS;
  const STARTER_SIZE = 4;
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
  let railCells = [];
  let addTile = null;
  let railTile = null;
  let paletteZone = "band";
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

  // The grid a widget is shown in now: the band, or the one column rail.
  function zoneOf(id) {
    return api.railView.some((c) => c.id === id)
      ? { name: "rail", grid: api.railGrid, view: api.railView, columns: 1 }
      : { name: "band", grid: api.grid, view: api.view, columns: api.columns };
  }

  function where(rec, c, zone) {
    if (zone === "rail") return rec.label + ", rail, row " + (c.row + 1);
    return rec.label + ", column " + (c.col + 1) + ", row " + (c.row + 1);
  }

  // The smallest size, counted in the columns of the grid it is in.
  function minIn(rec, columns = api.columns) {
    const m = W.sizeOf(rec.def).min;
    const k = 12 / columns;
    return { cols: columns === 1 ? 1 : Math.max(1, Math.ceil(m.cols / k)), rows: m.rows };
  }

  function pitch(g0 = api.grid, n = api.columns) {
    const g = g0.getBoundingClientRect();
    const m = api.metrics();
    return { g, x: (g.width + m.gap) / n, y: m.row + m.gap, gap: m.gap, colW: (g.width - m.gap * (n - 1)) / n };
  }

  function copyAll(list) {
    return list.map((c) => ({ ...c }));
  }

  function showGhost(c, label, into = api.grid) {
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
    if (ghost.parentNode !== into) into.appendChild(ghost);
  }

  function hideGhost() {
    if (ghost) ghost.remove();
    api.rail.classList.remove("dropTarget");
    api.band.classList.remove("dropTarget");
  }

  // One pointer gesture on the header bar (move) or the corner grip
  // (resize). Nothing is written until the pointer is let go, and a gesture
  // that ends where it started writes nothing at all. A move that ends over
  // the rail column puts the widget in the rail, and the other way round.
  function startGesture(rec, e, kind) {
    if (!editing || e.button !== 0 || gesture) return;
    if (kind === "move" && (api.columns === 1 || (e.target.closest && e.target.closest("button:not([data-co=handle]),input,select,textarea,a,label")))) return;
    // A folded rail widget only has a derived spot in the band.
    if (api.folded && rec.rail) return;
    const from = zoneOf(rec.id);
    const bases = { band: copyAll(api.view), rail: copyAll(api.railView) };
    const me = cellOf(bases[from.name], rec.id);
    if (!me) return;
    e.preventDefault();
    const target = e.currentTarget;
    try {
      target.setPointerCapture(e.pointerId);
    } catch (_) {
      // Capture can fail for synthetic events; dragging still works.
    }
    const p = pitch(from.grid, from.columns);
    const r0 = rec.el.getBoundingClientRect();
    const start = { x: e.clientX, y: e.clientY, w: rec.el.offsetWidth, h: rec.el.offsetHeight, left: r0.left, top: r0.top };
    const item = api.findItem(rec.id);
    // The width it takes in the band: its saved width when it comes from the rail.
    const bandCols = from.name === "band" ? me.cols
      : Math.min(api.columns, Math.max(minIn(rec).cols, Math.round(((item && item.cols) || 4) * api.columns / 12)));
    let preview = bases;
    let lastKey = "";
    let lastX = e.clientX;
    let tilt = 0;
    let to = from.name;
    rec.dragging = true;
    rec.el.classList.add(kind === "move" ? "lifted" : "sizing");
    // The zone being dragged from paints above the other, so the widget
    // never passes under the rail on its way there.
    from.grid.parentNode.classList.add("dragFrom");
    showGhost(me, kind === "resize" ? me.cols + " by " + me.rows : "", from.grid);
    const move = CO.guard((ev) => {
      const dx = ev.clientX - start.x;
      const dy = ev.clientY - start.y;
      let next;
      if (kind === "move") {
        // The tilt follows how fast the pointer moves sideways, and fades.
        if (api.motion() === "full") tilt = clamp(tilt * 0.7 + (ev.clientX - lastX) * 0.25, -4, 4);
        lastX = ev.clientX;
        rec.el.style.transform = "translate(" + dx + "px," + dy + "px) rotate(" + tilt.toFixed(2) + "deg)";
        if (api.railOn) {
          const rr = api.rail.getBoundingClientRect();
          to = ev.clientX >= rr.left - 12 ? "rail" : "band";
        }
        const z = to === "rail" ? { grid: api.railGrid, columns: 1 } : { grid: api.grid, columns: api.columns };
        const q = to === from.name ? p : pitch(z.grid, z.columns);
        const cols = to === "rail" ? 1 : bandCols;
        // Over the other grid the widget takes the width it will have
        // there, so the drop shows what it will look like.
        rec.el.style.width = to === from.name ? "" : (to === "rail" ? q.g.width : cols * q.x - q.gap) + "px";
        next = {
          col: to === "rail" ? 0 : clamp(Math.round((start.left + dx - q.g.left) / q.x), 0, api.columns - cols),
          row: Math.max(0, Math.round((start.top + dy - q.g.top) / q.y)), cols, rows: me.rows,
        };
      } else {
        const m = minIn(rec, from.columns);
        const w = Math.max(start.w + dx, m.cols * p.colW);
        const h = Math.max(start.h + dy, m.rows * api.metrics().row);
        if (from.name === "band") rec.el.style.width = w + "px";
        rec.el.style.height = h + "px";
        next = {
          col: me.col, row: me.row,
          cols: clamp(Math.round((w + p.gap) / p.x), m.cols, from.columns - me.col),
          rows: clamp(Math.round((h + p.gap) / p.y), m.rows, G.MAX_ROWS),
        };
      }
      const key = to + "," + next.col + "," + next.row + "," + next.cols + "," + next.rows;
      if (key === lastKey) return;
      lastKey = key;
      const cols = (z) => (z === "rail" ? 1 : api.columns);
      if (kind === "resize") preview = { ...bases, [from.name]: G.resize(bases[from.name], rec.id, next.cols, next.rows, minIn(rec, from.columns), from.columns) };
      else if (to === from.name) preview = { ...bases, [to]: G.place(bases[to], rec.id, next.col, next.row, cols(to)) };
      else {
        preview = {
          [from.name]: G.compact(bases[from.name].filter((c) => c.id !== rec.id), cols(from.name)),
          [to]: G.place([...bases[to], { id: rec.id, ...next }], rec.id, next.col, next.row, cols(to)),
        };
      }
      const mine = cellOf(preview[to], rec.id);
      api.show(preview, { keep: rec.id });
      api.rail.classList.toggle("dropTarget", kind === "move" && to === "rail" && from.name !== "rail");
      api.band.classList.toggle("dropTarget", kind === "move" && to === "band" && from.name !== "band");
      showGhost(mine, kind === "resize" ? mine.cols + " by " + mine.rows : "", to === "rail" ? api.railGrid : api.grid);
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
      from.grid.parentNode.classList.remove("dragFrom");
      rec.el.style.transform = "";
      rec.el.style.width = "";
      rec.el.style.height = "";
      hideGhost();
      if (cancel || (G.same(preview.band, bases.band) && G.same(preview.rail, bases.rail))) {
        api.render({ first });
        return;
      }
      api.commit(preview, { first, ms: 380, easing: SPRING, resized: kind === "resize" ? rec.id : null });
      const z = zoneOf(rec.id);
      const now = cellOf(z.view, rec.id);
      if (!now) return;
      if (kind === "resize") api.announce(rec.label + ", " + (z.name === "rail" ? now.rows + " rows" : now.cols + " by " + now.rows));
      else api.announce((z.name !== from.name ? (z.name === "rail" ? "Moved to the rail. " : "Moved to the main area. ") : "") + where(rec, now, z.name));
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
    const z = zoneOf(rec.id);
    const base = copyAll(z.view);
    const me = cellOf(base, rec.id);
    if (!me) return;
    if (api.columns === 1 || (api.folded && rec.rail)) {
      if (dy) swapInOrder(rec, dy);
      return;
    }
    if (dx) {
      const out = z.name === "rail" ? base : G.place(base, rec.id, me.col + dx, me.row, z.columns);
      if (!G.same(out, base)) apply(rec, out, z.name);
      else api.announce(where(rec, me, z.name));
      return;
    }
    const limit = G.bottom(base) + 1;
    for (let k = 1; k <= limit; k++) {
      const out = G.place(base, rec.id, me.col, me.row + dy * k, z.columns);
      const now = cellOf(out, rec.id);
      if (now.row !== me.row || now.col !== me.col) {
        apply(rec, out, z.name);
        return;
      }
    }
    api.announce(where(rec, me, z.name));
  }

  function both(out, zone) {
    return zone === "rail" ? { band: api.view, rail: out } : out;
  }

  // In the rail only the height can change, so left and right say so.
  function stepSize(rec, dx, dy) {
    const z = zoneOf(rec.id);
    const base = copyAll(z.view);
    const me = cellOf(base, rec.id);
    if (!me) return;
    const out = G.resize(base, rec.id, me.cols + dx, me.rows + dy, minIn(rec, z.columns), z.columns);
    const say = (c) => api.announce(rec.label + ", " + (z.name === "rail" ? c.rows + " rows" : c.cols + " by " + c.rows));
    if (G.same(out, base)) {
      say(me);
      return;
    }
    api.commit(both(out, z.name), { resized: rec.id });
    const now = cellOf(zoneOf(rec.id).view, rec.id);
    if (now) say(now);
  }

  function apply(rec, out, zone) {
    api.commit(both(out, zone), {});
    const now = cellOf(zoneOf(rec.id).view, rec.id);
    if (now) api.announce(where(rec, now, zone));
  }

  // The keyboard way between the band and the rail, and the same button
  // for touch users who would rather not drag that far. A rail widget goes
  // back to the first free spot in the band at its saved width.
  function toggleRail(rec) {
    const item = api.findItem(rec.id);
    if (!item) return;
    const items = api.settings.widgets.items;
    if (item.rail) {
      const slot = G.firstFreeSlot(items.filter((i) => !i.rail && i.id !== item.id).map(cell12), item.cols, item.rows);
      Object.assign(item, { rail: false, col: slot.col, row: slot.row });
    } else {
      Object.assign(item, { rail: true, row: G.bottom(items.filter((i) => i.rail && i.id !== item.id).map(cell12)) });
    }
    api.render();
    api.save();
    // Moving the widget to the other grid took the focus with it.
    if (rec.railBtn && rec.railBtn.isConnected) rec.railBtn.focus();
    const z = zoneOf(rec.id);
    const now = cellOf(z.view, rec.id);
    const words = item.rail ? "Moved to the rail" : "Moved to the main area";
    api.announce(now ? words + ". " + where(rec, now, z.name) : words);
  }

  function railLabel(rec) {
    const t = rec.rail ? "Move " + rec.label + " to main area" : "Move " + rec.label + " to rail";
    rec.railBtn.setAttribute("aria-label", t);
    rec.railBtn.title = t;
    rec.railBtn.replaceChildren(W.icon(api.doc, rec.rail ? "toBand" : "toRail"));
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
    // A band widget and a rail widget have places in different grids, so
    // passing one swaps only the order the rail folds in.
    if (a.rail !== b.rail) {
      const keepRail = a.rail;
      a.rail = b.rail;
      b.rail = keepRail;
    }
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
    // Fields with a group sit in a closed section, so a widget with many
    // settings still opens to a short form.
    const groups = {};
    const holder = (f) => {
      if (!f.group) return form;
      if (!groups[f.group]) {
        const det = api.make("details", "formGroup");
        det.appendChild(api.make("summary", "", f.group));
        form.appendChild(det);
        groups[f.group] = det;
      }
      return groups[f.group];
    };
    for (const f of (def && def.fields) || []) {
      let control;
      if (f.quick && config[f.key] !== f.quick.value) {
        // A one click way to the setting most people want from the group.
        const b = api.make("button", "btn", f.quick.label);
        b.type = "button";
        b.addEventListener("click", () => {
          setConfig(f.key, f.quick.value);
          const sel = form.querySelector('[data-key="' + f.key + '"]');
          if (sel) sel.value = String(f.quick.value);
          b.remove();
        });
        form.appendChild(b);
      }
      if (f.kind === "checkbox") {
        control = api.make("input");
        control.type = "checkbox";
        control.checked = Boolean(config[f.key]);
        control.addEventListener("change", () => setConfig(f.key, control.checked));
        field(holder(f), f.label, control, true);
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
        control.dataset.key = f.key;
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
      field(holder(f), f.label, control, false);
    }
    // Look: this widget's own corners and style, or the shared ones.
    form.appendChild(api.make("p", "formHead", "Look"));
    for (const [key, words, list] of [["radius", "Corners", CO.schema.RADII], ["style", "Style", CO.schema.STYLES]]) {
      const sel = api.make("select");
      sel.dataset.look = key;
      for (const v of ["", ...list]) {
        const opt = api.make("option", "", v ? v[0].toUpperCase() + v.slice(1) : "Match the rest");
        opt.value = v;
        sel.appendChild(opt);
      }
      sel.value = (config.look && config.look[key]) || "";
      sel.addEventListener("change", () => {
        const it = api.findItem(rec.id);
        if (!it) return;
        const look = { ...((it.config && it.config.look) || {}), [key]: sel.value };
        commitConfig(rec.id, { config: def ? W.normaliseConfig(def, { ...it.config, look }) : { ...it.config, look } });
      });
      field(form, words, sel, false);
    }
    // Its own title, a hidden title and its own accent colour. Empty or
    // off means "match the rest".
    const setLook = (patch) => {
      const it = api.findItem(rec.id);
      if (!it) return;
      const look = { ...((it.config && it.config.look) || {}), ...patch };
      for (const k of Object.keys(patch)) if (patch[k] === "" || patch[k] === false) delete look[k];
      commitConfig(rec.id, { config: def ? W.normaliseConfig(def, { ...it.config, look }) : { ...it.config, look } });
    };
    const own = config.look || {};
    const titleBox = api.make("input");
    titleBox.type = "text";
    titleBox.maxLength = 40;
    titleBox.dataset.look = "title";
    titleBox.placeholder = def ? def.label : "";
    titleBox.value = own.title || "";
    titleBox.addEventListener("input", () => setLook({ title: titleBox.value }));
    field(form, "Title", titleBox, false);
    const hideTitle = api.make("input");
    hideTitle.type = "checkbox";
    hideTitle.dataset.look = "hideTitle";
    hideTitle.checked = own.hideTitle === true;
    hideTitle.addEventListener("change", () => setLook({ hideTitle: hideTitle.checked }));
    field(form, "Hide the title", hideTitle, true);
    const ownAccent = api.make("input");
    ownAccent.type = "checkbox";
    ownAccent.dataset.look = "ownAccent";
    ownAccent.checked = Boolean(own.accent);
    const accent = api.make("input");
    accent.type = "color";
    accent.dataset.look = "accent";
    accent.value = own.accent || "#0374b5";
    accent.disabled = !own.accent;
    ownAccent.addEventListener("change", () => {
      accent.disabled = !ownAccent.checked;
      setLook({ accent: ownAccent.checked ? accent.value : "" });
    });
    accent.addEventListener("input", () => { if (ownAccent.checked) setLook({ accent: accent.value }); });
    field(form, "Own accent colour", ownAccent, true);
    field(form, "Accent colour", accent, false);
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
    // Band first, then the rail, the order a keyboard user meets them.
    const order = [...api.view].sort((a, b) => a.row - b.row || a.col - b.col).map((c) => c.id)
      .concat(api.railView.map((c) => c.id));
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
    rec.railBtn = tool(rec, "railMove", "", "toRail");
    railLabel(rec);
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
    rec.railBtn.addEventListener("click", CO.guard(() => toggleRail(rec), "widget rail"));
    rec.gear.addEventListener("click", CO.guard(() => openForm(rec), "widget form"));
    del.addEventListener("click", CO.guard(() => removeWidget(rec), "widget delete"));
  }

  function newItem(type, at, showOn, config, rail) {
    const def = W.get(type);
    if (!def) return null;
    const s = api.settings;
    const ids = new Set(s.widgets.items.map((i) => i.id));
    let id = CO.wutil.newId();
    while (ids.has(id)) id = CO.wutil.newId();
    const size = W.sizeOf(def);
    return {
      id, type, col: at.col, row: at.row, cols: at.cols || size.cols, rows: at.rows || size.rows, rail: Boolean(rail), showOn, opacity: 1,
      config: W.normaliseConfig(def, { ...def.defaults, ...(config || {}) }),
    };
  }

  function cell12(i) {
    return { id: i.id, col: i.rail ? 0 : i.col, row: i.row, cols: i.rail ? 1 : i.cols, rows: i.rows };
  }

  // The saved cells of one grid: the band, or the rail.
  function cells12(rail) {
    return api.settings.widgets.items.filter((i) => Boolean(i.rail) === Boolean(rail)).map(cell12);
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

  // The palette opened from the rail's Add widget tile adds to the rail.
  function addWidget(type) {
    const def = W.get(type);
    if (!def) return;
    const size = W.sizeOf(def);
    const rail = paletteZone === "rail";
    const slot = rail ? { col: 0, row: G.bottom(cells12(true)) } : G.firstFreeSlot(cells12(), size.cols, size.rows);
    const [it] = addItems([newItem(type, slot, showOnHere(), null, rail)]);
    closePalette();
    if (it) {
      api.announce(def.label + " added, " + (rail ? "rail, row " + (slot.row + 1) : "column " + (slot.col + 1) + ", row " + (slot.row + 1)));
      focusBox(it.id);
    }
  }

  function addStarter(kind) {
    const below = { band: G.bottom(cells12()), rail: G.bottom(cells12(true)) };
    const list = STARTERS[kind === "rail" ? "rail" : "band"];
    const added = addItems(list.map((s) => newItem(s.type, { ...s, row: s.row + below[s.rail ? "rail" : "band"] }, showOnHere(), s.config, s.rail)));
    closePalette();
    api.announce((kind === "rail" ? "Right rail" : "Top band") + " layout added");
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
    paletteZone = "band";
    if (dock) dock.add.setAttribute("aria-expanded", "false");
  }

  function paletteButton(text, iconName, cls) {
    const b = api.make("button", cls || "");
    b.type = "button";
    b.append(W.icon(api.doc, iconName), api.make("span", "", text));
    palette.appendChild(b);
    return b;
  }

  function togglePalette(zone) {
    if (palette) {
      closePalette();
      return;
    }
    paletteZone = zone === "rail" ? "rail" : "band";
    palette = api.make("div", "palette");
    palette.dataset.co = "palette";
    palette.setAttribute("role", "group");
    const title = paletteZone === "rail" ? "Add widget to the rail" : "Add widget";
    palette.setAttribute("aria-label", title);
    palette.appendChild(api.make("p", "paletteTitle", title));
    const full = api.settings.widgets.items.length >= CO.schema.MAX_WIDGETS;
    if (full) palette.appendChild(api.make("p", "muted", "You have 30 widgets, the most there can be."));
    for (const { type, label } of W.list()) {
      const b = paletteButton(label, type);
      b.dataset.type = type;
      b.disabled = full;
      b.addEventListener("click", CO.guard(() => addWidget(type), "widget add"));
    }
    palette.appendChild(api.make("p", "paletteTitle starterTitle", "Starter layouts"));
    for (const [kind, text, co, ico] of [["band", "Top band", "starterLayout", "sparkle"], ["rail", "Right rail", "starterRail", "toRail"]]) {
      const starter = paletteButton(text, ico, "starterChoice");
      starter.dataset.co = co;
      starter.disabled = api.settings.widgets.items.length + STARTER_SIZE > CO.schema.MAX_WIDGETS;
      starter.addEventListener("click", CO.guard(() => addStarter(kind), "widget starter"));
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
    dock.custom = dockButton("customise", "Customise");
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
    dock.starter.addEventListener("click", CO.guard(() => addStarter("band"), "widget starter"));
    dock.add.addEventListener("click", CO.guard(() => togglePalette("band"), "widget palette"));
    dock.hide.addEventListener("click", CO.guard(() => {
      writeHidden(!hidden);
      api.render();
    }, "widget hide"));
    dock.edit.addEventListener("click", CO.guard(toggle, "widget edit"));
    // The in page settings drawer is its own small module, fetched on the
    // first click so pages that never open it pay nothing.
    dock.custom.addEventListener("click", CO.guard(() => CO.lazyLoad("customise").then((ok) => {
      if (ok && CO.customise) CO.customise.open({ opener: dock && dock.custom });
    }), "customise open"));
    api.frame.appendChild(dock.el);
  }

  // Dashed cells under a grid, one per cell, only while editing.
  function fillCells(list, into, cols, n) {
    while (list.length > n) list.pop().remove();
    for (let i = list.length; i < n; i++) {
      const c = api.make("div", "cell");
      c.setAttribute("aria-hidden", "true");
      list.push(c);
      into.insertBefore(c, into.firstChild);
    }
    list.forEach((c, i) => {
      c.style.gridColumn = String((i % cols) + 1);
      c.style.gridRow = String(Math.floor(i / cols) + 1);
    });
  }

  function tileButton(co, words, onClick) {
    const b = api.make("button", "addTile");
    b.type = "button";
    b.dataset.co = co;
    b.append(W.icon(api.doc, "plus"), api.make("span", "", words));
    b.addEventListener("click", CO.guard(onClick, "widget add tile"));
    return b;
  }

  // The soft dashed tiles, the Add widget tiles and the first widget card.
  // They are only in the page while editing.
  function afterLayout(a, layout, rows, rlayout, rrows) {
    if (api !== a) return;
    fillCells(cells, a.grid, a.columns, editing ? Math.min(MAX_CELLS, a.columns * rows) : 0);
    fillCells(railCells, a.railGrid, 1, editing && a.railOn ? rrows || 0 : 0);
    const rused = G.bottom(rlayout || []);
    const showRail = editing && a.railOn;
    if (showRail && !railTile) {
      railTile = tileButton("railTile", "Add widget", () => { if (!palette) togglePalette("rail"); });
      railTile.setAttribute("aria-label", "Add widget to the rail");
    }
    if (railTile) {
      if (showRail) {
        // An empty rail gets a taller tile that says a widget can be dropped there.
        railTile.style.gridRow = rused + 1 + " / span " + (rused ? 1 : 2);
        railTile.classList.toggle("railEmpty", !rused);
        if (!railTile.isConnected) a.railGrid.appendChild(railTile);
      } else railTile.remove();
    }
    const used = G.bottom(layout);
    const showAdd = editing && used > 0;
    if (showAdd && !addTile) addTile = tileButton("addTile", "Add widget", () => { if (!palette) togglePalette("band"); });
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
      const p = a.make("p", "muted", "Widgets sit above your dashboard or in a column on the right, and the page grows as you add more. Start with a ready made layout or pick your own.");
      const row = a.make("div", "emptyActions");
      const btn = (cls, words, co, fn) => {
        const b = a.make("button", cls, words);
        b.type = "button";
        b.dataset.co = co;
        b.addEventListener("click", CO.guard(fn, "widget starter"));
        row.appendChild(b);
      };
      btn("btn primary", "Top band", "emptyStarter", () => addStarter("band"));
      btn("btn primary", "Right rail", "emptyRail", () => addStarter("rail"));
      btn("btn", "Add widget", "emptyAdd", () => { if (!palette) togglePalette("band"); });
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
    dock.custom.hidden = editing;
    const privacyOn = Boolean(s.privacy && s.privacy.enabled);
    dock.privacy.setAttribute("aria-pressed", String(privacyOn));
    dock.note.hidden = !privacyOn;
    const onDash = routeId === "dashboard";
    dock.starter.hidden = editing || !onDash || s.widgets.items.length > 0;
    for (const rec of a.boxes.values()) if (rec.railBtn) railLabel(rec);
    if (!editing) {
      closePalette();
      for (const rec of a.boxes.values()) closeForm(rec);
    }
  }

  function attach(a) {
    api = a;
    editing = false;
    cells = [];
    railCells = [];
    addTile = null;
    railTile = null;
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
