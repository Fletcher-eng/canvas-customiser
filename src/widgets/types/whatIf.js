/*
 * whatIf.js: try scores before they happen. Assignment data is loaded for
 * the one course the student picks, never for every course. What if scores
 * stay in this widget's local data and are never sent to Canvas.
 */
(function () {
  const CO = globalThis.CO;
  const W = CO.widgets;
  const G = CO.grades;
  if (W.get("whatIf")) return;

  const MISMATCH = 0.5;
  const MAX_SCORES = 400;

  function pct(n) {
    return n === null || n === undefined ? "No grade yet" : n.toFixed(1) + "%";
  }

  // Saved data is cleaned on read, so a broken entry cannot break the tool.
  function readData(raw) {
    const courseId = typeof raw.courseId === "string" && /^\d{1,20}$/.test(raw.courseId) ? raw.courseId : "";
    const scores = {};
    if (raw.scores && typeof raw.scores === "object" && !Array.isArray(raw.scores)) {
      for (const k of Object.keys(raw.scores)) {
        if (Object.keys(scores).length >= MAX_SCORES) break;
        const v = raw.scores[k];
        if (/^[A-Za-z0-9_]{1,40}$/.test(k) && typeof v === "number" && Number.isFinite(v)) scores[k] = v;
      }
    }
    return { courseId, scores };
  }

  W.register("whatIf", {
    label: "What if",
    size: { cols: 5, rows: 5 }, min: { cols: 4, rows: 4 },
    defaults: { courseId: "" },
    fields: [],
    create(ctx) {
      const doc = ctx.doc;
      const make = (tag, cls, text) => {
        const e = doc.createElement(tag);
        if (cls) e.className = cls;
        if (text !== undefined) e.textContent = text;
        return e;
      };
      const el = make("div", "whatIf");
      const picker = make("select", "courseSelect");
      picker.setAttribute("aria-label", "Course");
      const summary = CO.wutil.markPrivate(make("div", "wiSummary"));
      summary.setAttribute("aria-live", "polite");
      const target = make("div", "wiTarget");
      const list = make("div", "wiGroups");
      el.append(picker, summary, target, list);

      let courses = { loading: true };
      let groups = { idle: true };
      let cutoffs = CO.schema.defaults().grades.cutoffs;
      let loadToken = 0;

      const data = () => readData(ctx.data.get());
      const save = (d) => ctx.data.set(d);

      function row() {
        const id = data().courseId;
        return (courses.value || []).find((r) => r.id === id) || null;
      }

      function whatIf() {
        return data().scores;
      }

      function drawPicker() {
        const keep = data().courseId;
        const first = make("option", "", courses.loading ? "Loading courses" : "Pick a course");
        first.value = "";
        picker.replaceChildren(first);
        for (const r of courses.value || []) {
          const o = make("option", "", r.name);
          o.value = r.id;
          picker.appendChild(o);
        }
        picker.value = (courses.value || []).some((r) => r.id === keep) ? keep : "";
      }

      function drawSummary() {
        const r = row();
        if (!r || !groups.value) {
          summary.replaceChildren();
          return;
        }
        const base = G.calcCourse(groups.value, { weighted: r.weighted });
        const now = make("p", "wiNow");
        now.textContent = "Now: " + pct(base.percent) + (r.currentScore === null ? "" : ". Canvas says " + pct(r.currentScore) + ".");
        const parts = [now];
        if (base.percent !== null && r.currentScore !== null && Math.abs(base.percent - r.currentScore) > MISMATCH) {
          const alert = make("p", "alert", "Our number is " + base.percent.toFixed(1) + " and Canvas says " + r.currentScore.toFixed(1)
            + ". Your school may use rules we do not handle.");
          alert.setAttribute("role", "alert");
          parts.push(alert);
        }
        const projected = G.calcCourse(groups.value, { weighted: r.weighted, whatIf: whatIf() });
        const letter = G.letter(projected.percent, cutoffs);
        parts.push(make("p", "wiProjected", "With what ifs: " + pct(projected.percent) + (letter ? " " + letter : "")));
        summary.replaceChildren(...parts);
      }

      const targetInput = make("input", "wiTargetInput");
      targetInput.type = "number";
      targetInput.min = "0";
      targetInput.max = "200";
      targetInput.step = "0.1";
      targetInput.setAttribute("aria-label", "Target percent");
      const targetResult = CO.wutil.markPrivate(make("p", "wiTargetResult"));
      const letterSelect = make("select", "wiLetter");
      letterSelect.setAttribute("aria-label", "Target letter");
      const letterResult = CO.wutil.markPrivate(make("p", "wiLetterResult"));
      {
        const none = make("option", "", "Pick a letter");
        none.value = "";
        letterSelect.appendChild(none);
        for (const l of CO.schema.LETTERS) {
          if (l === "F") continue;
          const o = make("option", "", l);
          o.value = l;
          letterSelect.appendChild(o);
        }
        const l1 = make("label", "row", "Target ");
        l1.appendChild(targetInput);
        const l2 = make("label", "row", "Target letter ");
        l2.appendChild(letterSelect);
        target.append(l1, targetResult, l2, letterResult);
      }

      function drawTarget() {
        const r = row();
        target.hidden = !r || !groups.value;
        if (target.hidden) return;
        const opts = { weighted: r.weighted, whatIf: whatIf() };
        const t = targetInput.value.trim();
        targetResult.textContent = t === "" ? "" : G.neededAverage(groups.value, opts, Number(t)).message;
        const l = letterSelect.value;
        letterResult.textContent = l && Number.isFinite(cutoffs[l]) ? G.neededAverage(groups.value, opts, cutoffs[l]).message : "";
      }

      function scoreInput(a) {
        const input = CO.wutil.markPrivate(make("input", "score"));
        input.type = "number";
        input.step = "any";
        input.min = "0";
        input.setAttribute("aria-label", "Score for " + (a.name || "assignment " + a.id));
        const s = whatIf();
        const real = a.submission ? a.submission.score : null;
        const value = Object.prototype.hasOwnProperty.call(s, a.id) ? s[a.id] : real;
        input.value = value === null || value === undefined ? "" : String(value);
        input.placeholder = "Not graded";
        input.addEventListener("input", () => {
          const next = data();
          const v = input.value.trim();
          const n = Number(v);
          if (v === "" || !Number.isFinite(n)) delete next.scores[a.id];
          else next.scores[a.id] = n;
          save(next);
          drawSummary();
          drawTarget();
        });
        return input;
      }

      function drawGroups() {
        if (!row()) {
          list.replaceChildren(make("p", "muted", courses.value ? "Pick a course to try scores." : ""));
          return;
        }
        if (groups.loading) {
          list.replaceChildren(make("p", "muted", "Loading assignments"));
          return;
        }
        if (groups.error) {
          list.replaceChildren(W.errorBox(doc, W.apiMessage(groups.error, "assignments"), () => loadGroups()));
          return;
        }
        if (!groups.value) {
          list.replaceChildren();
          return;
        }
        const frag = doc.createDocumentFragment();
        for (const g of groups.value) {
          const shown = g.assignments.filter((a) => !a.omit_from_final_grade);
          if (!shown.length) continue;
          const weight = row().weighted && g.group_weight !== null ? " (" + g.group_weight + "%)" : "";
          frag.appendChild(make("h3", "", g.name + weight));
          const ul = make("ul", "wiList");
          for (const a of shown) {
            const li = make("li", "wiRow");
            li.appendChild(make("span", "wiName", a.name || "Assignment"));
            if (a.submission && a.submission.excused) {
              li.appendChild(make("span", "muted", "Excused"));
            } else {
              li.appendChild(scoreInput(a));
              li.appendChild(make("span", "muted", "of " + (a.points_possible === null ? 0 : a.points_possible)));
            }
            ul.appendChild(li);
          }
          frag.appendChild(ul);
        }
        const reset = make("button", "btn", "Reset what ifs");
        reset.type = "button";
        reset.addEventListener("click", () => {
          const next = data();
          next.scores = {};
          save(next);
          drawAll();
        });
        frag.appendChild(reset);
        list.replaceChildren(frag);
      }

      function drawAll() {
        drawSummary();
        drawTarget();
        drawGroups();
      }

      async function loadGroups() {
        const r = row();
        const token = ++loadToken;
        if (!r) {
          groups = { idle: true };
          drawAll();
          return;
        }
        groups = { loading: true };
        drawAll();
        try {
          const raw = await ctx.api.assignmentGroups(r.id);
          if (token !== loadToken) return;
          groups = { value: G.normaliseGroups(raw) };
        } catch (err) {
          if (token !== loadToken) return;
          groups = { error: err };
        }
        drawAll();
      }

      picker.addEventListener("change", () => {
        // What ifs belong to one course, so picking another starts fresh.
        save({ courseId: picker.value, scores: {} });
        loadGroups();
      });
      targetInput.addEventListener("input", drawTarget);
      letterSelect.addEventListener("change", drawTarget);

      async function loadCourses() {
        courses = { loading: true };
        drawPicker();
        try {
          const raw = await ctx.api.courses();
          courses = { value: G.courseRows(raw, "current") };
        } catch (err) {
          courses = { error: err, value: [] };
        }
        drawPicker();
        if (courses.error) {
          list.replaceChildren(W.errorBox(doc, W.apiMessage(courses.error, "courses"), () => loadCourses()));
          return;
        }
        loadGroups();
      }

      const unwatch = G.watchSettings((s) => {
        cutoffs = s.grades.cutoffs;
        drawSummary();
        drawTarget();
      });
      drawAll();
      loadCourses();
      return {
        el,
        update() {},
        destroy() {
          loadToken++;
          unwatch();
        },
      };
    },
  });
})();
