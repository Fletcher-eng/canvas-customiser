/*
 * todo.js: what is due soon, from the Canvas planner, plus the student's own
 * tasks. Ticking a Canvas item only hides it here; nothing is ever written
 * back to Canvas.
 */
(function () {
  const CO = globalThis.CO;
  const W = CO.widgets;
  if (W.get("todo")) return;

  const MAX_TASKS = 100;
  const MAX_TASK_TEXT = 120;
  const MAX_DONE_KEYS = 300;
  const BADGE = { overdue: "Overdue", today: "Today", soon: "Soon", later: "Later" };

  function isoDate(d) {
    const pad = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  function shiftDays(n) {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  }

  // Data saved by an older or broken build is cleaned before use, so a bad
  // entry cannot break the list.
  function readData(raw) {
    const tasks = Array.isArray(raw.tasks) ? raw.tasks : [];
    const clean = [];
    for (const t of tasks) {
      if (clean.length >= MAX_TASKS) break;
      if (!t || typeof t.text !== "string" || typeof t.id !== "string") continue;
      clean.push({ id: t.id.slice(0, 16), text: t.text.slice(0, MAX_TASK_TEXT), done: t.done === true });
    }
    const doneKeys = {};
    if (raw.doneKeys && typeof raw.doneKeys === "object" && !Array.isArray(raw.doneKeys)) {
      for (const k of Object.keys(raw.doneKeys)) if (raw.doneKeys[k] === true && k !== "__proto__") doneKeys[k] = true;
    }
    return { tasks: clean, doneKeys };
  }

  function groupLabel(dayKey, today, fmt) {
    if (dayKey === "overdue") return "Overdue";
    if (dayKey === "none") return "No date";
    const diff = CO.wutil.dayIndex(Date.parse(dayKey + "T12:00:00")) - today;
    if (diff === 0) return "Today";
    if (diff === 1) return "Tomorrow";
    return fmt.format(new Date(dayKey + "T12:00:00"));
  }

  W.register("todo", {
    label: "To do",
    size: { cols: 4, rows: 4 }, min: { cols: 3, rows: 3 },
    defaults: { showCanvas: true, showFeeds: true, daysAhead: 14, showDone: false },
    fields: [
      { key: "showCanvas", label: "Show Canvas items", kind: "checkbox" },
      { key: "showFeeds", label: "Show calendar feeds", kind: "checkbox" },
      { key: "daysAhead", label: "Days ahead", kind: "number", min: 1, max: 30, step: 1 },
      { key: "showDone", label: "Show done items", kind: "checkbox" },
    ],
    create(ctx) {
      const doc = ctx.doc;
      const el = doc.createElement("div");
      el.className = "todo";
      const mine = doc.createElement("div");
      const canvas = doc.createElement("div");
      const addRow = doc.createElement("form");
      addRow.className = "addRow";
      const input = doc.createElement("input");
      input.type = "text";
      input.maxLength = MAX_TASK_TEXT;
      input.placeholder = "New task";
      input.setAttribute("aria-label", "New task");
      const add = doc.createElement("button");
      add.type = "submit";
      add.className = "btn";
      add.textContent = "Add";
      addRow.append(input, add);
      el.append(mine, canvas, addRow);
      let config = ctx.config;
      let state = { loading: true };
      let feed = { events: [] };
      const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short" });

      const data = () => readData(ctx.data.get());
      const save = (d) => ctx.data.set(d);

      function check(label, checked, onChange) {
        const box = doc.createElement("input");
        box.type = "checkbox";
        box.checked = checked;
        box.setAttribute("aria-label", label);
        // The tick pops and the title is struck through before the list
        // changes, so the student sees it happen. Motion off saves at once.
        box.addEventListener("change", () => {
          const li = box.closest("li");
          if (li) li.classList.toggle("done", box.checked);
          const wait = W.motion() === "off" ? 0 : 320;
          if (!wait) onChange(box.checked);
          else setTimeout(CO.guard(() => onChange(box.checked), "todo tick"), wait);
        });
        return box;
      }

      function drawMine() {
        const d = data();
        mine.replaceChildren();
        if (!d.tasks.length) {
          countOpen();
          return;
        }
        const h = doc.createElement("h3");
        h.textContent = "My tasks";
        const ul = doc.createElement("ul");
        for (const t of d.tasks) {
          const li = doc.createElement("li");
          li.className = "todoRow" + (t.done ? " done" : "");
          const main = doc.createElement("span");
          main.className = "todoMain todoTitle";
          main.textContent = t.text;
          const remove = doc.createElement("button");
          remove.type = "button";
          remove.className = "btn";
          remove.textContent = "Remove";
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
            if (hit) hit.done = on;
            save(next);
            drawMine();
          }), main, remove);
          ul.appendChild(li);
        }
        mine.append(h, ul);
        countOpen();
      }

      // The header chip counts what is still open, own tasks included.
      function countOpen() {
        const n = el.querySelectorAll(".todoRow:not(.done)").length;
        if (typeof ctx.setBadge === "function") ctx.setBadge(n ? n + " open" : "");
      }

      function make(text, cls) {
        const span = doc.createElement("span");
        span.className = cls;
        span.textContent = text;
        return span;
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
          const due = e.allDay ? new Date(new Date(e.start).getFullYear(), new Date(e.start).getMonth(), new Date(e.start).getDate(), 23, 59) : new Date(e.start);
          out.push({
            key: "feed:" + e.feedId + ":" + e.uid + ":" + e.start,
            title: e.title,
            courseId: null,
            courseName: e.feedName,
            dueAt: due.toISOString(),
            kind: "feed",
            path: null,
            calendar: true,
          });
        }
        return out;
      }

      function row(item, done, now) {
        const li = doc.createElement("li");
        const u = CO.wutil.urgency(item.dueAt, now);
        li.className = "todoRow urgency-" + u + (done ? " done" : "");
        li.dataset.key = item.key;
        const main = doc.createElement("div");
        main.className = "todoMain";
        const title = doc.createElement(item.path ? "a" : "span");
        title.className = "todoTitle";
        if (item.path) title.href = item.path;
        title.textContent = item.title;
        main.appendChild(title);
        if (item.courseName) {
          const course = doc.createElement("div");
          course.className = "todoCourse";
          course.textContent = item.courseName;
          main.appendChild(course);
        }
        li.append(check("Done: " + item.title, done, (on) => {
          const next = data();
          if (on) next.doneKeys[item.key] = true;
          else delete next.doneKeys[item.key];
          const keys = Object.keys(next.doneKeys);
          // Old ticks for items that left the list are dropped first.
          if (keys.length > MAX_DONE_KEYS) {
            const live = new Set([...(state.value || []), ...feedItems(Date.now())].map((i) => i.key));
            for (const k of keys) if (Object.keys(next.doneKeys).length > MAX_DONE_KEYS && !live.has(k)) delete next.doneKeys[k];
          }
          save(next);
          drawCanvas();
        }), main);
        if (item.calendar) li.appendChild(make("Calendar", "badge tagCalendar"));
        if (BADGE[u]) {
          const badge = doc.createElement("span");
          badge.className = "badge";
          badge.textContent = BADGE[u];
          li.appendChild(badge);
        }
        return li;
      }

      function drawCanvas() {
        const now = Date.now();
        const extra = feedItems(now);
        if (!config.showCanvas && !extra.length) {
          canvas.replaceChildren();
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
        const today = CO.wutil.dayIndex(now);
        const { doneKeys } = data();
        const groups = new Map([["overdue", []]]);
        for (const item of [...(config.showCanvas ? state.value || [] : []), ...extra]) {
          const done = doneKeys[item.key] === true;
          if (done && !config.showDone) continue;
          const u = CO.wutil.urgency(item.dueAt, now);
          const key = u === "overdue" ? "overdue" : u === "none" ? "none" : isoDate(new Date(Date.parse(item.dueAt)));
          if (!groups.has(key)) groups.set(key, []);
          groups.get(key).push({ item, done });
        }
        const order = [...groups.keys()].filter((k) => k !== "overdue" && k !== "none").sort();
        if (groups.has("none")) order.push("none");
        order.unshift("overdue");
        const frag = doc.createDocumentFragment();
        let any = false;
        for (const key of order) {
          const list = groups.get(key);
          if (!list.length) continue;
          any = true;
          list.sort((a, b) => a.item.courseName.localeCompare(b.item.courseName) || String(a.item.dueAt).localeCompare(String(b.item.dueAt)));
          const h = doc.createElement("h3");
          h.textContent = groupLabel(key, today, dayFmt);
          const ul = doc.createElement("ul");
          for (const { item, done } of list) ul.appendChild(row(item, done, now));
          frag.append(h, ul);
        }
        if (!any) frag.appendChild(W.allClear(doc, "Nothing due. Nice work"));
        canvas.replaceChildren(frag);
        countOpen();
      }

      let loader = null;
      function startLoader() {
        if (loader) loader.stop();
        loader = null;
        state = { loading: true };
        if (!config.showCanvas) return;
        const days = config.daysAhead;
        loader = W.loader(doc, async () => {
          const raw = await ctx.api.planner({ startDate: isoDate(shiftDays(-7)), endDate: isoDate(shiftDays(days)) });
          const origin = ctx.doc.location ? ctx.doc.location.origin : "";
          return (Array.isArray(raw) ? raw : [])
            .map((r) => CO.wutil.normalisePlannerItem(r, origin))
            .filter((i) => i && !i.canvasDone);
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
      async function loadFeeds() {
        try {
          feed = await W.feedData.load();
        } catch (_) {
          feed = { events: [] };
        }
        drawCanvas();
      }
      const unsubscribeFeeds = W.feedData.subscribe(() => loadFeeds());
      const stopFresh = W.feedData.keepFresh(doc);
      loadFeeds();
      drawMine();
      drawCanvas();
      startLoader();
      return {
        el,
        update(next) {
          const reload = next.showCanvas !== config.showCanvas || next.daysAhead !== config.daysAhead;
          config = next;
          if (reload) startLoader();
          drawCanvas();
        },
        destroy() {
          if (loader) loader.stop();
          unsubscribe();
          unsubscribeFeeds();
          stopFresh();
        },
      };
    },
  });
})();
