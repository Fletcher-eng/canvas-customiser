/*
 * courseCards.js: the student's current courses as cards, from the Canvas
 * API rather than the dashboard markup, so it works on any dashboard layout.
 */
(function () {
  const CO = globalThis.CO;
  const W = CO.widgets;
  if (W.get("courseCards")) return;

  const REFRESH_MS = 600000;

  // Messages shared with the to do widget, one per kind of API failure.
  W.apiMessage = function apiMessage(err, what) {
    const kind = err && err.kind;
    if (kind === "auth") return "Sign in to Canvas to see your " + what;
    if (kind === "rateLimit") return "Canvas asked us to slow down. Trying again soon";
    return "Could not load " + what;
  };

  // A loader that never runs twice at once and retries once by itself after
  // a rate limit, so a busy button or a timer cannot start a request storm.
  W.loader = function loader(doc, fetchAll, onState) {
    let busy = false;
    let retryTimer = null;
    async function load() {
      if (busy) return;
      busy = true;
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = null;
      onState({ loading: true });
      try {
        const value = await fetchAll();
        busy = false;
        onState({ value });
      } catch (err) {
        busy = false;
        if (err && err.kind === "rateLimit") retryTimer = setTimeout(CO.guard(load, "widget retry"), 30000);
        onState({ error: err });
      }
    }
    const stop = W.ticker(doc, REFRESH_MS, load);
    return {
      load,
      isBusy: () => busy,
      stop() {
        stop();
        if (retryTimer) clearTimeout(retryTimer);
      },
    };
  };

  W.errorBox = function errorBox(doc, text, retry) {
    const box = doc.createElement("div");
    const p = doc.createElement("p");
    p.className = "muted";
    p.textContent = text;
    const b = doc.createElement("button");
    b.type = "button";
    b.className = "btn";
    b.textContent = "Try again";
    b.addEventListener("click", retry);
    box.append(p, b);
    return box;
  };

  function eligible(c) {
    return c && c.workflow_state === "available" && c.homeroom_course !== true
      && Array.isArray(c.enrollments) && c.enrollments.some((e) => e && e.type === "student");
  }

  function displayName(c) {
    const nick = typeof c.friendly_name === "string" ? c.friendly_name.trim() : "";
    return nick || (typeof c.name === "string" ? c.name : "Course");
  }

  W.register("courseCards", {
    label: "Courses",
    size: { cols: 6, rows: 4 }, min: { cols: 3, rows: 3 },
    defaults: { showGrades: true, gradeType: "current", columns: 2, condensed: false },
    fields: [
      { key: "showGrades", label: "Show grades", kind: "checkbox" },
      { key: "gradeType", label: "Grade", kind: "select", options: [{ value: "current", label: "Current" }, { value: "final", label: "Final" }] },
      { key: "columns", label: "Columns", kind: "number", min: 1, max: 4, step: 1 },
      { key: "condensed", label: "Small cards", kind: "checkbox" },
    ],
    create(ctx) {
      const doc = ctx.doc;
      const el = doc.createElement("div");
      let config = ctx.config;
      let last = { loading: true };

      function card(c, colours) {
        const id = String(c.id);
        const link = /^\d+$/.test(id);
        const a = doc.createElement(link ? "a" : "div");
        a.className = "card";
        if (link) a.href = "/courses/" + id;
        const swatch = doc.createElement("div");
        swatch.className = "swatch";
        // The course colour under a soft light and shade, like a card header.
        swatch.style.backgroundColor = CO.wutil.courseColour(c, colours);
        swatch.setAttribute("aria-hidden", "true");
        const text = doc.createElement("div");
        text.className = "cardText";
        const name = doc.createElement("span");
        name.className = "cardName";
        name.textContent = displayName(c);
        text.appendChild(name);
        if (typeof c.course_code === "string" && c.course_code) {
          const code = doc.createElement("span");
          code.className = "cardCode";
          code.textContent = c.course_code;
          text.appendChild(code);
        }
        if (config.showGrades) {
          const g = CO.wutil.gradeText(c, config.gradeType);
          const badge = CO.wutil.markPrivate(doc.createElement("span"));
          badge.className = "badge";
          badge.textContent = g.text;
          text.appendChild(badge);
        }
        a.append(swatch, text);
        return a;
      }

      function draw() {
        if (last.loading && !last.value) {
          el.replaceChildren(W.skeleton(doc, 4, "courses"));
          return;
        }
        if (last.error) {
          el.replaceChildren(W.errorBox(doc, W.apiMessage(last.error, "courses"), () => { if (!loader.isBusy()) loader.load(); }));
          return;
        }
        const { courses, colours } = last.value || { courses: [], colours: {} };
        const list = courses.filter(eligible).sort((a, b) => displayName(a).localeCompare(displayName(b)));
        if (!list.length) {
          const p = doc.createElement("p");
          p.className = "muted";
          p.textContent = "No active courses";
          el.replaceChildren(p);
          return;
        }
        const grid = doc.createElement("div");
        grid.className = "cards" + (config.condensed ? " condensed" : "");
        // A variable and not an inline grid template, so a narrow widget can
        // still step down to two columns in CSS.
        grid.style.setProperty("--cols", String(config.columns));
        grid.dataset.cols = String(config.columns);
        for (const c of list) grid.appendChild(card(c, colours));
        el.replaceChildren(grid);
      }

      const loader = W.loader(doc, async () => {
        const courses = await ctx.api.courses();
        let colours = {};
        try {
          colours = await ctx.api.colours();
        } catch (_) {
          // Cards still work with Canvas's own course colours.
        }
        const list = Array.isArray(courses) ? courses : [];
        W.shareColours(list, colours);
        // The opt in grade history; it checks the setting itself.
        if (CO.grades && CO.grades.history) CO.grades.history.recordRows(CO.grades.courseRows(list, "current"));
        return { courses: list, colours };
      }, (state) => {
        // Keep showing the old cards while a refresh is loading.
        if (state.loading && last.value) return;
        last = state;
        draw();
      });

      draw();
      loader.load();
      return {
        el,
        update(next) {
          config = next;
          draw();
        },
        destroy: () => loader.stop(),
      };
    },
  });
})();
