/*
 * todo.js: what is due soon, from the Canvas planner, plus the student's own
 * tasks. Ticking a Canvas item only hides it here; nothing is ever written
 * back to Canvas.
 *
 * Rows are grouped Overdue, Today, Tomorrow, This week and Later, each
 * with a count, and can be shown as a list, as cards or as chips. Hovering
 * or focusing a row shows a preview card built from what the widget
 * already holds, so it never asks Canvas for more.
 *
 * Above the list an optional strip shows each class's progress (done out
 * of total in a timeframe) in the shape the student picks, and a streak
 * chip. Both are off in the calm look; the rules live in progress.js.
 */
(function () {
  const CO = globalThis.CO;
  const W = CO.widgets;
  if (W.get("todo")) return;

  const { isoDate, shiftDays } = CO.wutil;
  const P = CO.progress;
  const MAX_TASKS = 100;
  const MAX_TASK_TEXT = 120;
  const MAX_DONE_KEYS = 300;
  const BADGE = { overdue: "Overdue", today: "Today", soon: "Soon", later: "Later" };
  const GROUPS = [["overdue", "Overdue"], ["today", "Today"], ["tomorrow", "Tomorrow"], ["week", "This week"], ["later", "Later"], ["none", "No date"]];
  const KIND_WORDS = { assignment: "Assignment", quiz: "Quiz", discussion: "Discussion", page: "Page", event: "Event", note: "Note", feed: "Calendar" };
  const KIND_ICON = { assignment: "assignment", quiz: "quiz", discussion: "discussion", page: "page", event: "event", note: "note", feed: "event" };

  // Data saved by an older or broken build is cleaned before use, so a bad
  // entry cannot break the list.
  function readData(raw) {
    const tasks = Array.isArray(raw.tasks) ? raw.tasks : [];
    const clean = [];
    for (const t of tasks) {
      if (clean.length >= MAX_TASKS) break;
      if (!t || typeof t.text !== "string" || typeof t.id !== "string") continue;
      const task = { id: t.id.slice(0, 16), text: t.text.slice(0, MAX_TASK_TEXT), done: t.done === true };
      if (task.done && Number.isFinite(t.doneAt)) task.doneAt = t.doneAt;
      clean.push(task);
    }
    const doneKeys = {};
    if (raw.doneKeys && typeof raw.doneKeys === "object" && !Array.isArray(raw.doneKeys)) {
      // A tick is true (from before Stage 10) or the time it was made.
      for (const k of Object.keys(raw.doneKeys)) {
        const v = raw.doneKeys[k];
        if ((v === true || Number.isFinite(v)) && k !== "__proto__") doneKeys[k] = v;
      }
    }
    // The streak is a count and a day number, nothing more.
    const st = raw.streak;
    const out = { tasks: clean, doneKeys };
    if (st && Number.isInteger(st.days) && Number.isInteger(st.through)) out.streak = { days: Math.max(0, Math.min(9999, st.days)), through: st.through };
    return out;
  }

  // With "hide completed after a day" on, a tick older than a day (or
  // one from before ticks had a time) is left out.
  const DAY = 86400000;
  function stale(at, now) {
    return W.look().hideDone === true && !(Number.isFinite(at) && now - at < DAY);
  }

  function pointsText(n) {
    return n === null || n === undefined ? "" : (Math.round(n * 100) / 100) + (n === 1 ? " pt" : " pts");
  }

  W.register("todo", {
    label: "To do",
    size: { cols: 4, rows: 4 }, min: { cols: 3, rows: 3 },
    defaults: { showCanvas: true, showFeeds: true, daysAhead: 14, showDone: false, view: "list", check: "circle", ...P.DEFAULTS },
    fields: [
      { key: "view", label: "Show as", kind: "select", options: [{ value: "list", label: "List" }, { value: "cards", label: "Cards" }, { value: "chips", label: "Chips" }] },
      { key: "check", label: "Check box", kind: "select", options: [{ value: "circle", label: "Circle" }, { value: "rounded", label: "Rounded square" }, { value: "square", label: "Square" }] },
      { key: "showCanvas", label: "Show Canvas items", kind: "checkbox" },
      { key: "showFeeds", label: "Show calendar feeds", kind: "checkbox" },
      { key: "daysAhead", label: "Days ahead", kind: "number", min: 1, max: 30, step: 1 },
      { key: "showDone", label: "Show done items", kind: "checkbox" },
      ...P.FIELDS,
    ],
    create(ctx) {
      const doc = ctx.doc;
      const make = (tag, cls, text) => CO.wutil.make(doc, tag, cls, text);
      const el = make("div", "todo");
      const strip = make("div", "progStrip");
      strip.hidden = true;
      const mine = make("div");
      const canvas = make("div");
      const addRow = make("form", "addRow");
      const input = make("input");
      input.type = "text";
      input.maxLength = MAX_TASK_TEXT;
      input.placeholder = "New task";
      input.setAttribute("aria-label", "New task");
      const add = make("button", "btn", "Add");
      add.type = "submit";
      addRow.append(input, add);
      el.append(strip, mine, canvas, addRow);
      let config = ctx.config;
      let state = { loading: true };
      let feed = { events: [] };
      const timeFmt = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
      const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: "short" });
      const dateFmt = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });
      const fullFmt = new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });
      const relFmt = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
      // The class the strip is filtering the list to, if any.
      let only = null;
      // What each ring showed last time, so a redraw glides from there.
      const shares = new Map();

      const data = () => readData(ctx.data.get());
      const save = (d) => ctx.data.set(d);

      function look() {
        el.dataset.view = config.view;
        el.dataset.check = config.check;
        el.dataset.urgent = config.urgent ? "1" : "0";
      }

      const progressOn = () => config.progress === "on" || (config.progress === "look" && W.look().progress === true);
      const name = (item) => (item.courseId ? W.courseName(item.courseId, item.courseName) : item.courseName);

      // The due time in a few words: the time today and tomorrow, the day
      // name this week, the date after that.
      function whenText(item, group) {
        const ms = Date.parse(item.dueAt);
        if (!Number.isFinite(ms)) return "";
        const d = new Date(ms);
        if (config.dueFormat === "relative") {
          const now = Date.now();
          const min = Math.round((ms - now) / 60000);
          const days = CO.wutil.dayIndex(ms) - CO.wutil.dayIndex(now);
          return Math.abs(min) < 60 ? relFmt.format(min, "minute") : days === 0 ? relFmt.format(Math.round(min / 60), "hour") : relFmt.format(days, "day");
        }
        if (group === "class" || group === "all") return dateFmt.format(d) + " " + timeFmt.format(d);
        if (group === "today" || group === "tomorrow" || group === "overdue" && CO.wutil.dayIndex(ms) === CO.wutil.dayIndex(Date.now())) return timeFmt.format(d);
        if (group === "week") return dayFmt.format(d) + " " + timeFmt.format(d);
        return dateFmt.format(d);
      }

      function check(label, checked, onChange) {
        const wrap = make("span", "cb");
        const box = make("input");
        box.type = "checkbox";
        box.checked = checked;
        box.setAttribute("aria-label", label);
        const tick = W.svgEl(doc, "svg", { viewBox: "0 0 20 20", "aria-hidden": "true", focusable: "false" });
        tick.appendChild(W.svgEl(doc, "path", { d: "M5.5 10.5l3 3 6-7" }));
        wrap.append(box, tick);
        // The tick pops and the title is struck through before the list
        // changes, so the student sees it happen. Motion off saves at once.
        box.addEventListener("change", () => {
          const li = box.closest("li");
          if (li) li.classList.toggle("done", box.checked);
          const wait = W.motion() === "off" ? 0 : 320;
          if (!wait) onChange(box.checked);
          else setTimeout(CO.guard(() => onChange(box.checked), "todo tick"), wait);
        });
        return wrap;
      }

      function drawMine() {
        const d = data();
        mine.replaceChildren();
        if (!d.tasks.length) {
          countOpen();
          return;
        }
        const ul = make("ul");
        const now = Date.now();
        for (const t of d.tasks) {
          if (t.done && stale(t.doneAt, now)) continue;
          const li = make("li", "todoRow" + (t.done ? " done" : ""));
          const main = make("div", "todoMain");
          // The words sit in their own inline span so the strike line
          // follows each wrapped line while the title box clamps to two.
          const words = make("span", "todoTitle");
          words.appendChild(make("span", "todoText", t.text));
          main.appendChild(words);
          const remove = make("button", "btn", "Remove");
          remove.type = "button";
          remove.setAttribute("aria-label", "Remove " + t.text);
          remove.addEventListener("click", () => {
            const next = data();
            next.tasks = next.tasks.filter((x) => x.id !== t.id);
            save(next);
            drawMine();
          });
          li.append(check("Done: " + t.text, t.done, (on) => {
            const next = data();
            const hit = next.tasks.find((x) => x.id === t.id);
            if (hit) {
              hit.done = on;
              if (on) hit.doneAt = Date.now();
              else delete hit.doneAt;
            }
            save(next);
            drawMine();
          }), main, remove);
          ul.appendChild(li);
        }
        mine.append(heading("mine", "My tasks", d.tasks.filter((t) => !t.done).length), ul);
        countOpen();
      }

      function heading(key, words, n) {
        const h = make("h3", "g-" + key);
        h.appendChild(make("span", "groupName", words));
        if (n) h.appendChild(make("span", "chip", String(n)));
        return h;
      }

      // The header chip counts what is still open, own tasks included.
      function countOpen() {
        const n = el.querySelectorAll(".todoRow:not(.done)").length;
        if (typeof ctx.setBadge === "function") ctx.setBadge(n ? n + " open" : "");
      }

      // Feed events become rows ticked with the same doneKeys scheme. Past
      // events are left out, because a class that already happened is not
      // something left to do.
      function feedItems(now) {
        if (!config.showFeeds) return [];
        const until = shiftDays(config.daysAhead + 1).getTime();
        const out = [];
        for (const e of feed.events) {
          const over = e.end && e.end > e.start ? e.end : e.start + (e.allDay ? 86400000 : 0);
          if (over < now - 3600000 || e.start >= until) continue;
          const s = new Date(e.start);
          const due = e.allDay ? new Date(s.getFullYear(), s.getMonth(), s.getDate(), 23, 59) : s;
          out.push({
            key: "feed:" + e.feedId + ":" + e.uid + ":" + e.start,
            title: e.title, courseId: null, courseName: e.feedName, dueAt: due.toISOString(),
            kind: "feed", points: null, path: null, calendar: true,
          });
        }
        return out;
      }

      // The preview card. One per widget, put on the box so the body's
      // scrolling never clips it, beside the widget on the side with room.
      let peek = null;
      let peekFor = null;
      let hideTimer = null;
      function showPeek(li, item, group) {
        clearTimeout(hideTimer);
        // One preview on the page at a time, whichever To do it came from.
        if (W.openPeek && W.openPeek !== hidePeek) W.openPeek(true);
        W.openPeek = hidePeek;
        const box = el.closest(".box");
        if (!box) return;
        if (!peek) {
          peek = make("div", "peek");
          peek.dataset.co = "peek";
          // The same words are in the row itself; this is a closer look.
          peek.setAttribute("aria-hidden", "true");
          peek.addEventListener("pointerenter", () => clearTimeout(hideTimer));
          peek.addEventListener("pointerleave", () => hidePeek());
        }
        if (peekFor !== item.key) {
          peekFor = item.key;
          const kind = make("div", "peekKind");
          kind.append(W.icon(doc, KIND_ICON[item.kind] || "todo"), make("span", "", KIND_WORDS[item.kind] || "To do"));
          const parts = [kind, make("div", "peekTitle", item.title)];
          if (item.courseName) {
            const c = make("div", "peekRow");
            const dot = make("span", "todoDot");
            dot.style.setProperty("--dot", item.courseId ? W.colourFor(item.courseId) : "var(--co-accent, #0374b5)");
            c.append(dot, make("span", "", name(item)));
            parts.push(c);
          }
          const ms = Date.parse(item.dueAt);
          parts.push(make("div", "peekRow", Number.isFinite(ms) ? "Due " + fullFmt.format(new Date(ms)) : "No due date"));
          if (item.points !== null && item.points !== undefined) parts.push(make("div", "peekRow", pointsText(item.points)));
          const u = CO.wutil.urgency(item.dueAt, Date.now());
          if (BADGE[u]) {
            const b = make("span", "badge", group === "week" ? "This week" : group === "tomorrow" ? "Tomorrow" : BADGE[u]);
            const wrap = make("div", "urgency-" + u);
            wrap.appendChild(b);
            parts.push(wrap);
          }
          peek.replaceChildren(...parts);
        }
        peek.hidden = false;
        if (peek.parentNode !== box) box.appendChild(peek);
        box.classList.add("peeking");
        const b = box.getBoundingClientRect();
        const r = li.getBoundingClientRect();
        const vw = doc.documentElement.clientWidth || 1280;
        const onLeft = b.right + 256 > vw && b.left > 256;
        peek.style.left = onLeft ? "-252px" : b.width + 12 + "px";
        peek.style.top = Math.max(0, Math.round(r.top - b.top - 6)) + "px";
      }
      function hidePeek(now) {
        clearTimeout(hideTimer);
        const go = () => {
          if (W.openPeek === hidePeek) W.openPeek = null;
          if (!peek) return;
          peek.hidden = true;
          const box = peek.parentNode;
          if (box && box.classList) box.classList.remove("peeking");
        };
        if (now) go();
        else hideTimer = setTimeout(go, 160);
      }
      // Escape closes the preview, so it never sits over what is under it.
      el.addEventListener("keydown", (e) => { if (e.key === "Escape" && peek && !peek.hidden) hidePeek(true); });

      function row(item, done, now, group) {
        const u = CO.wutil.urgency(item.dueAt, now);
        const li = make("li", "todoRow urgency-" + u + (done ? " done" : ""));
        li.dataset.key = item.key;
        li.style.setProperty("--dot", item.courseId ? W.colourFor(item.courseId) : "var(--co-accent, #0374b5)");
        const main = make("div", "todoMain");
        const title = make(item.path ? "a" : "span", "todoTitle");
        title.appendChild(make("span", "todoText", item.title));
        if (item.path) title.href = item.path;
        const kind = make("span", "todoKind");
        kind.appendChild(W.icon(doc, KIND_ICON[item.kind] || "todo"));
        kind.title = KIND_WORDS[item.kind] || "To do";
        const meta = make("div", "todoMeta");
        if (item.courseName) {
          const dot = make("span", "todoDot");
          dot.setAttribute("aria-hidden", "true");
          meta.append(dot, make("span", "todoCourse", name(item)));
        }
        const when = whenText(item, group);
        if (when) meta.appendChild(make("span", "todoWhen", (item.courseName ? "· " : "") + when));
        // Chips have no meta line, so the dot sits by the title there.
        if (config.view === "chips") {
          const dot = make("span", "todoDot");
          dot.setAttribute("aria-hidden", "true");
          main.appendChild(dot);
        }
        main.append(title, meta);
        li.append(check("Done: " + item.title, done, (on) => {
          const next = data();
          if (on) next.doneKeys[item.key] = Date.now();
          else delete next.doneKeys[item.key];
          const keys = Object.keys(next.doneKeys);
          // Old ticks for items that left the list are dropped first.
          if (keys.length > MAX_DONE_KEYS) {
            const live = new Set([...(state.value || []), ...feedItems(Date.now())].map((i) => i.key));
            for (const k of keys) if (Object.keys(next.doneKeys).length > MAX_DONE_KEYS && !live.has(k)) delete next.doneKeys[k];
          }
          save(next);
          hidePeek(true);
          drawCanvas();
        }), kind, main);
        const side = make("div", "todoSide");
        if (item.calendar) side.appendChild(make("span", "badge tagCalendar", "Calendar"));
        if (BADGE[u]) side.appendChild(make("span", "badge", BADGE[u]));
        if (item.points !== null && item.points !== undefined) side.appendChild(make("span", "todoPts", pointsText(item.points)));
        if (side.childNodes.length) li.appendChild(side);
        const open = () => showPeek(li, item, group);
        li.addEventListener("pointerenter", open);
        li.addEventListener("pointerleave", () => hidePeek());
        li.addEventListener("focusin", open);
        li.addEventListener("focusout", () => hidePeek());
        return li;
      }

      // The progress strip and the streak chip. Every Canvas item the
      // planner returned counts, done ones included; ticks made here count
      // as done too. Feed events and own tasks belong to no class.
      function drawStrip(all, doneKeys, now) {
        const on = progressOn();
        strip.hidden = !on && !config.streak;
        if (strip.hidden) {
          strip.replaceChildren();
          only = null;
          return;
        }
        const items = all.map((i) => ({ ...i, courseName: name(i), done: i.canvasDone || doneKeys[i.key] !== undefined }));
        const parts = [];
        const tip = make("p", "progTip");
        tip.setAttribute("aria-hidden", "true");
        if (on) {
          const list = P.count(items, { now, timeframe: config.timeframe, count: config.count, missing: config.missing, showFor: config.showFor, names: W.known });
          const kind = config.shape === "look" ? W.look().ringShape || "ring" : config.shape;
          const row = make("div", "progList");
          row.dataset.shape = kind;
          row.setAttribute("role", "group");
          row.setAttribute("aria-label", "Class progress, pick a class to show only its tasks");
          if (only && !list.some((c) => c.courseId === only)) only = null;
          const rings = kind === "rings" ? P.ringsOf(list) : null;
          // Classes folded into the grey Other ring get a grey key too.
          const merged = new Set(rings ? list.filter((c) => !rings.rings.includes(c)).map((c) => c.courseId) : []);
          if (rings && list.length) parts.push(donutOf(rings));
          let done = 0;
          let total = 0;
          for (const c of list) {
            done += c.done;
            total += c.total;
            const words = P.label(c, config.timeframe);
            const b = make("button", "prog");
            b.type = "button";
            b.title = words;
            b.setAttribute("aria-label", words);
            b.setAttribute("aria-pressed", String(only === c.courseId));
            if (!merged.has(c.courseId)) b.style.setProperty("--dot", W.colourFor(c.courseId));
            const s = P.build(doc, P.shape(kind, c.done, c.total));
            if (s) b.appendChild(s);
            const nm = make("span", "progName", c.name);
            const num = make("span", "progNum", rings ? c.done + " of " + c.total : c.done + "/" + c.total);
            nm.setAttribute("aria-hidden", "true");
            num.setAttribute("aria-hidden", "true");
            b.append(nm, num);
            b.addEventListener("click", () => {
              only = only === c.courseId ? null : c.courseId;
              drawCanvas();
            });
            const say = () => { tip.textContent = words; };
            b.addEventListener("pointerenter", say);
            b.addEventListener("focus", say);
            row.appendChild(b);
          }
          const when = P.WORDS[config.timeframe] || P.WORDS.week;
          const sum = list.length ? done + " of " + total + " done " + when : "No class has open tasks " + when;
          tip.textContent = sum;
          const back = () => { tip.textContent = sum; };
          row.addEventListener("pointerleave", back);
          row.addEventListener("focusout", back);
          if (list.length) parts.push(row);
          parts.push(tip);
        }
        if (config.streak) {
          const d = data();
          const r = P.streak(d.streak, items, now);
          if (!d.streak || d.streak.days !== r.state.days || d.streak.through !== r.state.through) {
            d.streak = r.state;
            save(d);
          }
          const chip = make("div", "streak");
          chip.appendChild(make("span", "streakText", "Streak: " + P.streakText(r.shown)));
          const reset = make("button", "btn streakReset", "Reset");
          reset.type = "button";
          reset.setAttribute("aria-label", "Reset streak");
          reset.addEventListener("click", () => {
            const next = data();
            next.streak = { days: 0, through: Math.round(shiftDays(0).getTime() / 86400000) - 1 };
            save(next);
          });
          // Nothing to reset at zero, so the button only comes with a streak.
          if (r.shown > 0) chip.appendChild(reset);
          parts.push(chip);
        }
        strip.replaceChildren(...parts);
      }

      // One donut, a thin ring per class, with a text alternative that
      // names every ring. Rings glide from their last share only when the
      // look's ring animation is on and the system allows motion.
      function donutOf(rings) {
        const wrap = make("div", "pDonutWrap");
        wrap.setAttribute("role", "img");
        wrap.setAttribute("aria-label", P.donutLabel(rings, config.timeframe));
        const svg = P.build(doc, P.donut(rings, rings.rings.map((r) => (r.other ? "" : W.colourFor(r.courseId)))));
        wrap.appendChild(svg);
        const win = doc.defaultView;
        const still = !W.anim("ringAnim") || !win || !win.matchMedia || win.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const fills = [...svg.querySelectorAll(".pFill")];
        const keys = rings.rings.map((r) => (r.other ? "other" : r.courseId));
        fills.forEach((f, i) => {
          const to = f.getAttribute("data-share");
          const from = shares.has(keys[i]) ? shares.get(keys[i]) : "0";
          shares.set(keys[i], to);
          if (still || from === to) return;
          f.setAttribute("stroke-dasharray", from + " 100");
          win.requestAnimationFrame(() => win.requestAnimationFrame(() => f.setAttribute("stroke-dasharray", to + " 100")));
        });
        return wrap;
      }

      // The groups the list is cut into: by day (the default), by class,
      // or one plain list.
      function groupOf(item, now) {
        if (config.groupBy === "class") return name(item) || "Other";
        if (config.groupBy === "none") return "all";
        return CO.wutil.todoGroup(item.dueAt, now);
      }

      function drawCanvas() {
        const now = Date.now();
        const extra = feedItems(now);
        if (!config.showCanvas && !extra.length) {
          strip.hidden = true;
          canvas.replaceChildren();
          countOpen();
          return;
        }
        if (config.showCanvas && state.loading && !state.value && !extra.length) {
          canvas.replaceChildren(W.skeleton(doc, 4, "tasks"));
          return;
        }
        if (config.showCanvas && state.error && !extra.length) {
          canvas.replaceChildren(W.errorBox(doc, W.apiMessage(state.error, "tasks"), () => {
            if (loader && !loader.isBusy()) loader.load();
          }));
          return;
        }
        const { doneKeys } = data();
        const all = config.showCanvas ? state.value || [] : [];
        drawStrip(all, doneKeys, now);
        // The planner may have been asked for a wider window for progress;
        // the list itself keeps to a week back and the days ahead.
        const from = shiftDays(-7).getTime();
        const until = shiftDays(config.daysAhead + 1).getTime();
        const groups = new Map(config.groupBy === "day" ? GROUPS.map(([k]) => [k, []]) : []);
        for (const item of [...all.filter((i) => !i.canvasDone), ...extra]) {
          const due = Date.parse(item.dueAt);
          if (Number.isFinite(due) && (due < from || due >= until)) continue;
          if (only && item.courseId !== only) continue;
          if (!config.missing && Number.isFinite(due) && due < now) continue;
          const done = doneKeys[item.key] !== undefined;
          if (done && (!config.showDone || stale(doneKeys[item.key], now))) continue;
          const g = groupOf(item, now);
          if (!groups.has(g)) groups.set(g, []);
          groups.get(g).push({ item, done });
        }
        const frag = doc.createDocumentFragment();
        let any = false;
        const at = (x) => Date.parse(x.item.dueAt) || 0;
        const order = config.groupBy === "day" ? GROUPS : [...groups.keys()].sort((a, b) => (a === "Other") - (b === "Other") || a.localeCompare(b)).map((k) => [k, k]);
        for (const [key, words] of order) {
          const list = groups.get(key);
          if (!list || !list.length) continue;
          any = true;
          // Soonest first inside each group, so the next thing is on top.
          list.sort((a, b) => at(a) - at(b) || a.item.title.localeCompare(b.item.title));
          const ul = make("ul");
          const kind = config.groupBy === "day" ? key : config.groupBy === "class" ? "class" : "all";
          for (const { item, done } of list) ul.appendChild(row(item, done, now, kind));
          if (key !== "all") frag.appendChild(heading(config.groupBy === "day" ? key : "class", words, list.filter((x) => !x.done).length));
          frag.appendChild(ul);
        }
        if (!any) frag.appendChild(W.allClear(doc, only ? "Nothing open for this class" : "Nothing due. Nice work"));
        hidePeek(true);
        peekFor = null;
        canvas.replaceChildren(frag);
        countOpen();
      }

      let loader = null;
      let asked = "";
      // How far back and ahead the one planner request reaches: a week
      // back and the days ahead, wider only when progress needs it.
      function span() {
        return progressOn() || config.streak ? P.range(config.timeframe, config.daysAhead, Date.now()) : { back: 7, ahead: config.daysAhead };
      }
      function startLoader() {
        if (loader) loader.stop();
        loader = null;
        state = { loading: true };
        const s = span();
        asked = config.showCanvas + ":" + s.back + ":" + s.ahead;
        if (!config.showCanvas) return;
        loader = W.loader(doc, async () => {
          const raw = await ctx.api.planner({ startDate: isoDate(shiftDays(-s.back)), endDate: isoDate(shiftDays(s.ahead)) });
          const origin = ctx.doc.location ? ctx.doc.location.origin : "";
          // Done items stay, because progress counts them; the list
          // leaves them out.
          return (Array.isArray(raw) ? raw : []).map((r) => CO.wutil.normalisePlannerItem(r, origin)).filter(Boolean);
        }, (next) => {
          if (next.loading && state.value) return;
          state = next;
          drawCanvas();
        });
        loader.load();
      }

      addRow.addEventListener("submit", (e) => {
        e.preventDefault();
        const text = input.value.trim().slice(0, MAX_TASK_TEXT);
        if (!text) return;
        const next = data();
        if (next.tasks.length >= MAX_TASKS) return;
        next.tasks.push({ id: CO.wutil.newId(), text, done: false });
        if (save(next)) input.value = "";
        drawMine();
      });

      const unsubscribe = ctx.data.subscribe(() => {
        drawMine();
        drawCanvas();
      });
      const stopFeeds = W.feedData.follow(doc, (f) => {
        feed = f;
        drawCanvas();
      });
      // Course colours arrive when the Courses widget loads them.
      const stopColours = W.watchColours(() => drawCanvas());
      look();
      drawMine();
      drawCanvas();
      startLoader();
      return {
        el,
        update(next) {
          config = next;
          look();
          const s = span();
          if (asked !== config.showCanvas + ":" + s.back + ":" + s.ahead) startLoader();
          drawCanvas();
        },
        destroy() {
          if (loader) loader.stop();
          clearTimeout(hideTimer);
          if (peek) peek.remove();
          unsubscribe();
          stopFeeds();
          stopColours();
        },
      };
    },
  });
})();
