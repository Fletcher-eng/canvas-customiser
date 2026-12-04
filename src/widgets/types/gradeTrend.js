/*
 * gradeTrend.js: a line of the student's own saved daily percentages. It
 * draws from the opt in history on this device; the only Canvas request is
 * the course list, for names, because the history holds none.
 */
(function () {
  const CO = globalThis.CO;
  const W = CO.widgets;
  const G = CO.grades;
  if (W.get("gradeTrend")) return;

  const SVG = "http://www.w3.org/2000/svg";
  const WIDTH = 300;
  const HEIGHT = 140;
  const PAD = { left: 34, right: 8, top: 8, bottom: 18 };
  const OFF_TEXT = "Turn on grade history in settings to see a trend. It saves one percentage per course per day on this device.";

  W.register("gradeTrend", {
    label: "Grade trend",
    size: { cols: 5, rows: 3 }, min: { cols: 3, rows: 3 },
    defaults: { courseId: "" },
    fields: [],
    create(ctx) {
      const doc = ctx.doc;
      const ext = CO.ext;
      const make = (tag, cls, text) => {
        const e = doc.createElement(tag);
        if (cls) e.className = cls;
        if (text !== undefined) e.textContent = text;
        return e;
      };
      const svgEl = (tag, attrs) => {
        const e = doc.createElementNS(SVG, tag);
        for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, String(v));
        return e;
      };
      const el = make("div", "trend");
      const picker = make("select", "courseSelect");
      picker.setAttribute("aria-label", "Course");
      const chart = make("div", "trendChart");
      el.append(picker, chart);

      let on = null;
      let hist = {};
      let names = {};
      let drawnFor = null;

      function chosen() {
        const d = ctx.data.get();
        const id = typeof d.courseId === "string" && /^\d{1,20}$/.test(d.courseId) ? d.courseId : "";
        return id || (/^\d{1,20}$/.test(ctx.config.courseId) ? ctx.config.courseId : "");
      }

      function nameOf(id) {
        return id ? names[id] || "Course " + id : "Average of all courses";
      }

      function drawPicker() {
        const ids = [...new Set([...Object.keys(names), ...Object.keys(hist)])].sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
        const all = make("option", "", "Average of all courses");
        all.value = "";
        picker.replaceChildren(all, ...ids.map((id) => {
          const o = make("option", "", nameOf(id));
          o.value = id;
          return o;
        }));
        picker.value = ids.includes(chosen()) ? chosen() : "";
      }

      function drawChart() {
        picker.hidden = on !== true;
        if (on === null) {
          chart.replaceChildren(W.skeleton(doc, 3));
          return;
        }
        if (!on) {
          chart.replaceChildren(make("p", "muted", OFF_TEXT));
          return;
        }
        const id = chosen();
        const points = G.history.series(hist, id);
        if (!points.length) {
          chart.replaceChildren(make("p", "muted", "No saved grades yet. A point is added each day you open Canvas with the Courses or GPA widget."));
          return;
        }
        const first = points[0];
        const last = points[points.length - 1];
        const label = nameOf(id) + ": from " + first.s.toFixed(1) + "% on " + first.d + " to " + last.s.toFixed(1) + "% on " + last.d;
        let min = Math.min(...points.map((p) => p.s));
        let max = Math.max(...points.map((p) => p.s));
        if (max - min < 10) {
          const mid = (max + min) / 2;
          min = mid - 5;
          max = mid + 5;
        }
        const x = (i) => PAD.left + (points.length === 1 ? (WIDTH - PAD.left - PAD.right) / 2 : (i * (WIDTH - PAD.left - PAD.right)) / (points.length - 1));
        const y = (s) => PAD.top + ((max - s) * (HEIGHT - PAD.top - PAD.bottom)) / (max - min);
        const svg = svgEl("svg", { viewBox: "0 0 " + WIDTH + " " + HEIGHT, role: "img", "aria-label": label, width: "100%" });
        const title = svgEl("title");
        title.textContent = label;
        svg.appendChild(title);
        // A soft fill under the line, faded to nothing at the bottom.
        const fillId = "coTrend" + ctx.id;
        const defs = svgEl("defs");
        const grad = svgEl("linearGradient", { id: fillId, x1: 0, y1: 0, x2: 0, y2: 1 });
        grad.append(svgEl("stop", { offset: "0%", "stop-color": "var(--co-accent, #0374b5)", "stop-opacity": 0.28 }),
          svgEl("stop", { offset: "100%", "stop-color": "var(--co-accent, #0374b5)", "stop-opacity": 0 }));
        defs.appendChild(grad);
        svg.appendChild(defs);
        const midY = (PAD.top + HEIGHT - PAD.bottom) / 2;
        svg.appendChild(svgEl("line", { class: "gridLine", x1: PAD.left, y1: midY, x2: WIDTH - PAD.right, y2: midY }));
        svg.appendChild(svgEl("line", { class: "axis", x1: PAD.left, y1: PAD.top, x2: PAD.left, y2: HEIGHT - PAD.bottom }));
        svg.appendChild(svgEl("line", { class: "axis", x1: PAD.left, y1: HEIGHT - PAD.bottom, x2: WIDTH - PAD.right, y2: HEIGHT - PAD.bottom }));
        for (const [value, yy] of [[max, PAD.top + 4], [min, HEIGHT - PAD.bottom]]) {
          const t = svgEl("text", { x: PAD.left - 4, y: yy, "text-anchor": "end", class: "tick" });
          t.textContent = Math.round(value) + "%";
          svg.appendChild(t);
        }
        for (const [p, anchor, xx] of [[first, "start", PAD.left], [last, "end", WIDTH - PAD.right]]) {
          const t = svgEl("text", { x: xx, y: HEIGHT - 4, "text-anchor": anchor, class: "tick" });
          t.textContent = p.d.slice(5);
          svg.appendChild(t);
        }
        const pts = points.map((p, i) => x(i).toFixed(1) + "," + y(p.s).toFixed(1)).join(" ");
        // The line draws itself the first time it is shown for a course.
        const draw = drawnFor !== id ? " draw" : "";
        drawnFor = id;
        const xy = points.map((p, i) => [x(i), y(p.s)]);
        const base = (HEIGHT - PAD.bottom).toFixed(1);
        const area = "M" + xy[0][0].toFixed(1) + "," + base + " L" + pts.replace(/ /g, " L") + " L" + xy[xy.length - 1][0].toFixed(1) + "," + base + " Z";
        svg.appendChild(svgEl("path", { class: "area" + draw, d: area, fill: "url(#" + fillId + ")" }));
        svg.appendChild(svgEl("polyline", { class: "line" + draw, points: pts, pathLength: 1 }));
        const [lx, ly] = xy[xy.length - 1];
        svg.appendChild(svgEl("circle", { class: "halo loop", cx: lx.toFixed(1), cy: ly.toFixed(1), r: 4 }));
        svg.appendChild(svgEl("circle", { class: "last", cx: lx.toFixed(1), cy: ly.toFixed(1), r: 4 }));
        chart.replaceChildren(CO.wutil.markPrivate(svg));
      }

      async function loadHistory() {
        hist = await G.history.list(ext.storage.local);
        drawPicker();
        drawChart();
      }

      picker.addEventListener("change", () => {
        ctx.data.set({ courseId: picker.value });
        drawChart();
      });

      const onStorage = CO.guard((changes, areaName) => {
        if (areaName === "local" && changes[CO.KEYS.gradeHistory]) loadHistory();
      }, "grade trend storage");
      ext.storage.onChanged.addListener(onStorage);
      const unwatch = G.watchSettings((s) => {
        on = s.grades.recordHistory === true;
        drawChart();
      });

      loadHistory().catch(() => {});
      // Names only; a failure just leaves "Course 123" labels.
      Promise.resolve(ctx.api.courses()).then((raw) => {
        for (const r of G.courseRows(raw, "current")) names[r.id] = r.name;
        drawPicker();
        drawChart();
      }, () => {});

      drawChart();
      return {
        el,
        update() {
          drawPicker();
          drawChart();
        },
        destroy() {
          unwatch();
          ext.storage.onChanged.removeListener(onStorage);
        },
      };
    },
  });
})();
