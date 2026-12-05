/*
 * gpa.js: a grade point average from the course list Canvas already sends
 * (one request for all courses, no per course assignment calls). Credits
 * and honors or AP come from the student's own settings, because Canvas
 * does not know them.
 */
(function () {
  const CO = globalThis.CO;
  const W = CO.widgets;
  const G = CO.grades;
  if (W.get("gpa")) return;

  const SCALE_LABELS = { standard4: "4.0 scale", plusminus433: "4.33 scale", five: "5 point scale", custom: "Custom scale" };

  // Shared with the trend and what if widgets: one place reads overrides.
  G.courseInputs = function courseInputs(rows, grades) {
    const overrides = (grades && grades.courseOverrides) || {};
    return rows.map((r) => {
      const o = Object.prototype.hasOwnProperty.call(overrides, r.id) ? overrides[r.id] : null;
      return { percent: r.percent, credits: o ? o.credits : 1, kind: o ? o.kind : "regular" };
    });
  };

  W.register("gpa", {
    label: "GPA",
    size: { cols: 4, rows: 4 }, min: { cols: 3, rows: 3 },
    defaults: { scale: "", gradeType: "current" },
    fields: [
      {
        key: "scale", label: "Scale", kind: "select", options: [
          { value: "", label: "Use my grade settings" },
          { value: "standard4", label: SCALE_LABELS.standard4 },
          { value: "plusminus433", label: SCALE_LABELS.plusminus433 },
          { value: "five", label: SCALE_LABELS.five },
          { value: "custom", label: SCALE_LABELS.custom },
        ],
      },
      { key: "gradeType", label: "Grade", kind: "select", options: [{ value: "current", label: "Current" }, { value: "final", label: "Final" }] },
    ],
    create(ctx) {
      const doc = ctx.doc;
      const el = doc.createElement("div");
      el.className = "gpa";
      let config = ctx.config;
      let grades = null;
      let last = { loading: true };
      let counted = false;

      function cell(tag, cls, text) {
        const c = doc.createElement(tag);
        if (cls) c.className = cls;
        c.textContent = text;
        return c;
      }

      function draw() {
        if (!grades || (last.loading && !last.value)) {
          el.replaceChildren(W.skeleton(doc, 4, "grades"));
          return;
        }
        if (last.error) {
          el.replaceChildren(W.errorBox(doc, W.apiMessage(last.error, "grades"), () => { if (!loader.isBusy()) loader.load(); }));
          return;
        }
        const rows = G.courseRows(last.value, config.gradeType);
        if (!rows.length) {
          el.replaceChildren(cell("p", "muted", "No active courses"));
          return;
        }
        const g = { ...grades, scale: config.scale || grades.scale };
        const result = G.gpa(G.courseInputs(rows, g), g);
        const head = doc.createElement("div");
        head.className = "gpaHead";
        // A gauge filled to the share of the scale's top, the number counting
        // up once inside it. The ring shows a grade too, so it blurs as well.
        const gauge = CO.wutil.markPrivate(cell("div", "gauge", ""));
        const ring = W.ring(doc, 72, 7);
        const top = g.scale === "five" ? 5 : g.scale === "plusminus433" ? 4.33
          : g.scale === "custom" ? Math.max(1, ...Object.values(g.customPoints || {}).filter(Number.isFinite)) : 4;
        ring.set(result.gpa === null ? 0 : result.gpa / top);
        const value = CO.wutil.markPrivate(cell("span", "gpaValue", ""));
        if (result.gpa === null) value.textContent = "No GPA yet";
        else if (counted) value.textContent = result.gpa.toFixed(2);
        else {
          counted = true;
          W.countUp(value, result.gpa, (v) => v.toFixed(2));
        }
        if (result.gpa === null) head.appendChild(value);
        else {
          gauge.append(ring.el, value);
          head.appendChild(gauge);
        }
        const meta = cell("div", "gpaMeta", "");
        meta.append(cell("strong", "", "Grade point average"), cell("span", "muted gpaCredits", result.credits + (result.credits === 1 ? " credit, " : " credits, ") + SCALE_LABELS[g.scale]));
        if (result.gpa !== null) {
          const bar = W.thinBar(doc);
          bar.set(result.gpa / top);
          meta.appendChild(CO.wutil.markPrivate(bar.el));
        }
        head.appendChild(meta);
        const table = doc.createElement("table");
        table.className = "gradeTable";
        const tbody = doc.createElement("tbody");
        rows.forEach((r, i) => {
          const tr = doc.createElement("tr");
          tr.dataset.course = r.id;
          const p = result.rows[i];
          tr.appendChild(cell("td", "gName", r.name));
          if (r.percent === null) {
            const td = cell("td", "muted gNone", "No grade");
            td.colSpan = 3;
            tr.appendChild(td);
          } else {
            tr.append(
              CO.wutil.markPrivate(cell("td", "gPct", r.percent.toFixed(1) + "%")),
              CO.wutil.markPrivate(cell("td", "gLetter", p.letter || "")),
              CO.wutil.markPrivate(cell("td", "gPoints", p.points === null ? "" : p.points.toFixed(2))),
            );
          }
          tbody.appendChild(tr);
        });
        table.appendChild(tbody);
        el.replaceChildren(head, table);
      }

      const loader = W.loader(doc, async () => {
        const courses = await ctx.api.courses();
        const list = Array.isArray(courses) ? courses : [];
        G.history.recordRows(G.courseRows(list, "current"));
        return list;
      }, (state) => {
        if (state.loading && last.value) return;
        last = state;
        draw();
      });

      const unwatch = G.watchSettings((s) => {
        grades = s.grades;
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
        destroy() {
          loader.stop();
          unwatch();
        },
      };
    },
  });
})();
