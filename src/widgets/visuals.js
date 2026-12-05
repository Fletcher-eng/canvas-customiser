/*
 * visuals.js: small drawing helpers every widget shares. Line icons for the
 * header bars, a progress ring, a loading skeleton, numbers that count up
 * once and text that rolls when it changes. Each one asks W.motion() first,
 * so reduced motion and the "off" setting always give a still picture.
 */
(function () {
  const CO = globalThis.CO;
  const W = CO.widgets;
  if (W.icon) return;

  const SVG = "http://www.w3.org/2000/svg";

  // 16 pixel line icons drawn for Easel, one path each, stroked in the
  // current text colour so every theme colours them.
  const ICONS = {
    clock: "M8 1.75a6.25 6.25 0 1 0 0 12.5a6.25 6.25 0 1 0 0-12.5M8 4.5V8l2.5 1.5",
    countdown: "M4 2h8M4 14h8M5 2v1.5c0 2 6 2.5 6 4.5s-6 2.5-6 4.5V14M11 2v1.5c0 2-6 2.5-6 4.5s6 2.5 6 4.5V14",
    nextDue: "M4 11V7a4 4 0 0 1 8 0v4l1 1.5H3zM6.5 14h3",
    courseCards: "M2.5 2.5h4.5v4.5H2.5zM9 2.5h4.5v4.5H9zM2.5 9h4.5v4.5H2.5zM9 9h4.5v4.5H9z",
    todo: "M3 2.5h10l.5.5v10l-.5.5H3l-.5-.5V3zM5 8l2 2 4-4",
    gpa: "M2.5 11.5a5.5 5.5 0 0 1 11 0M8 11.5l2.5-3.5M8 4v1M3.8 6.2l.7.7M12.2 6.2l-.7.7",
    whatIf: "M3 4h4M10 4h3M3 12h7M13 12h0M8.5 2.5v3M11.5 10.5v3M3 8h10",
    gradeTrend: "M2 12.5l3.5-4 3 2.5L14 4.5M10.5 4.5H14V8",
    agenda: "M2.5 4h11v9.5h-11zM2.5 7h11M5.5 2.5v3M10.5 2.5v3",
    notes: "M3.5 2.5h6l3 3v8h-9zM9.5 2.5v3h3M5.5 9h5M5.5 11.5h3",
    bookmarks: "M6.5 9.5l3-3M7 4.5l1-1a2.5 2.5 0 0 1 3.5 3.5l-1 1M9 11.5l-1 1a2.5 2.5 0 0 1-3.5-3.5l1-1",
    unknown: "M8 1.75a6.25 6.25 0 1 0 0 12.5a6.25 6.25 0 1 0 0-12.5M6.2 6.2a1.9 1.9 0 1 1 2.6 1.8c-.5.2-.8.6-.8 1.1v.4M8 11.5v.01",
    grip: "M6 4h.01M10 4h.01M6 8h.01M10 8h.01M6 12h.01M10 12h.01",
    gear: "M8 5.75a2.25 2.25 0 1 0 0 4.5a2.25 2.25 0 1 0 0-4.5M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4",
    close: "M4.5 4.5l7 7M11.5 4.5l-7 7",
    plus: "M8 3v10M3 8h10",
    up: "M8 12.5v-9M4.5 7L8 3.5L11.5 7",
    down: "M8 3.5v9M4.5 9L8 12.5L11.5 9",
    sparkle: "M8 2v3M8 11v3M2 8h3M11 8h3M4 4l1.5 1.5M10.5 10.5L12 12M4 12l1.5-1.5M10.5 5.5L12 4",
    toRail: "M2.5 3h11v10h-11zM10 3v10M4.5 8h3.5M6.5 6l2 2-2 2",
    toBand: "M2.5 3h11v10h-11zM2.5 6.5h11M8 13V9M6 11l2-2 2 2",
    assignment: "M4 2.5h5.5l2.5 2.5v8.5H4zM9.5 2.5V5H12M6 8.5h4M6 11h2.5",
    quiz: "M3 2.5h10v11H3zM5.5 6l1 1 2-2M5.5 10.5l1 1 2-2M10 6.5h1M10 11h1",
    discussion: "M2.5 3.5h8v6h-4l-2.5 2v-2h-1.5zM10.5 6h3v5.5H12v1.5l-2-1.5H7",
    page: "M4 2.5h8v11H4zM6 5.5h4M6 8h4M6 10.5h2.5",
    event: "M2.5 4h11v9.5h-11zM2.5 7h11M5.5 2.5v3M10.5 2.5v3M5.5 10h2",
    note: "M3 3h10v6.5L9.5 13H3zM9.5 13V9.5H13",
  };

  function svg(doc, tag, attrs) {
    const el = doc.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, String(v));
    return el;
  }

  function icon(doc, name, cls) {
    const s = svg(doc, "svg", { viewBox: "0 0 16 16", width: 16, height: 16, class: "icon" + (cls ? " " + cls : ""), "aria-hidden": "true", focusable: "false" });
    s.appendChild(svg(doc, "path", { d: ICONS[name] || ICONS.unknown }));
    return s;
  }

  // The level the overlay worked out: the operating system's reduced motion
  // wins, then the student's own setting.
  let level = "full";
  function motion() {
    return level;
  }
  function setMotion(v) {
    level = v === "calm" || v === "off" ? v : "full";
  }
  // The resolved look and which animations may run, for widgets that read
  // a preference (the clock format) or start an animation in script.
  let lookNow = null;
  let animNow = { enter: true, lift: true, countUp: true, ringAnim: true };
  function setLook(l, a) {
    lookNow = l;
    animNow = a || animNow;
  }
  function look() {
    return lookNow || (CO.widgetLooks ? CO.widgetLooks.LOOKS.calm : {});
  }
  function anim(name) {
    return level !== "off" && animNow[name] === true;
  }

  // A ring drawn with a 100 unit path length, so a fraction is a dash.
  function ring(doc, size, width, cls) {
    const r = (size - width) / 2;
    const el = svg(doc, "svg", { viewBox: "0 0 " + size + " " + size, width: size, height: size, class: "ring" + (cls ? " " + cls : ""), "aria-hidden": "true", focusable: "false" });
    const c = size / 2;
    const track = svg(doc, "circle", { cx: c, cy: c, r, class: "ringTrack", "stroke-width": width });
    const arc = svg(doc, "circle", { cx: c, cy: c, r, class: "ringArc", "stroke-width": width, pathLength: 100, transform: "rotate(-90 " + c + " " + c + ")" });
    el.append(track, arc);
    return {
      el,
      set(f) {
        const v = Math.max(0, Math.min(1, Number(f) || 0)) * 100;
        arc.setAttribute("stroke-dasharray", v.toFixed(2) + " 100");
      },
    };
  }

  // The quiet stand in for a ring: a thin bar, shown when rings are off.
  function thinBar(doc) {
    const el = doc.createElement("span");
    el.className = "thinBar";
    el.setAttribute("aria-hidden", "true");
    const fill = doc.createElement("span");
    el.appendChild(fill);
    return {
      el,
      set(f) {
        fill.style.transform = "scaleX(" + Math.max(0, Math.min(1, Number(f) || 0)).toFixed(3) + ")";
      },
    };
  }

  // Grey bars that shimmer while data loads. The words are still there for
  // screen readers and for anyone who reads "Loading" in a test.
  function skeleton(doc, lines, what) {
    const box = doc.createElement("div");
    box.className = "skeleton";
    box.setAttribute("role", "status");
    const text = doc.createElement("span");
    text.className = "visuallyHidden";
    text.textContent = "Loading" + (what ? " " + what : "");
    box.appendChild(text);
    const widths = [92, 70, 84, 56, 76, 64];
    for (let i = 0; i < (lines || 3); i++) {
      const bar = doc.createElement("span");
      bar.className = "skLine loop";
      bar.setAttribute("aria-hidden", "true");
      bar.style.width = widths[i % widths.length] + "%";
      box.appendChild(bar);
    }
    return box;
  }

  // Counts up from zero the first time a number is shown, then just sets it.
  function countUp(el, value, format) {
    const doc = el.ownerDocument;
    const win = doc && doc.defaultView;
    // "counting" marks the numbers in between, so nothing (a test, a copy)
    // mistakes one of them for the real value.
    const done = () => {
      el.classList.remove("counting");
      el.textContent = format(value);
    };
    if (el.dataset.counted === "1" || !anim("countUp") || !win || doc.hidden || !Number.isFinite(value)) {
      el.dataset.counted = "1";
      done();
      return;
    }
    el.dataset.counted = "1";
    const start = win.performance.now();
    const ms = 700;
    const step = CO.guard((t) => {
      const k = Math.min(1, (t - start) / ms);
      if (doc.hidden || k >= 1) {
        done();
        return;
      }
      el.textContent = format(value * (1 - Math.pow(1 - k, 3)));
      win.requestAnimationFrame(step);
    }, "count up");
    el.classList.add("counting");
    el.textContent = format(0);
    win.requestAnimationFrame(step);
  }

  // Text that slides in from below when it changes, like a flip counter.
  function roll(el, text) {
    if (el.textContent === text) return;
    const had = el.textContent !== "";
    el.textContent = text;
    if (!had || level === "off") return;
    el.classList.remove("roll");
    void el.offsetWidth;
    el.classList.add("roll");
  }

  // The friendly empty state for lists: a soft circle with a tick.
  function allClear(doc, words) {
    const box = doc.createElement("div");
    box.className = "allClear";
    const art = svg(doc, "svg", { viewBox: "0 0 56 56", "aria-hidden": "true", focusable: "false" });
    art.append(svg(doc, "circle", { cx: 28, cy: 28, r: 26, class: "acBack" }), svg(doc, "path", { d: "M18 29l7 7 13-15", class: "acTick" }));
    const title = doc.createElement("strong");
    title.textContent = "All clear";
    const p = doc.createElement("span");
    p.className = "muted";
    p.textContent = words;
    box.append(art, title, p);
    return box;
  }

  // Course colours the Courses widget already loaded, so other widgets can
  // show them without asking Canvas again. Until then a steady colour made
  // from the course id stands in.
  const colours = new Map();
  const colourWatch = new Set();
  function shareColours(courses, custom) {
    for (const c of courses) {
      if (!c || c.id === undefined) continue;
      colours.set(String(c.id), CO.wutil.courseColour(c, custom));
      if (typeof c.friendly_name === "string" && c.friendly_name.trim()) friendly.set(String(c.id), c.friendly_name.trim().slice(0, 80));
    }
    for (const fn of colourWatch) CO.guard(fn, "widget colours")();
  }
  // Names to show for a course: the student's own name from Easel first,
  // then Canvas's nickname, then whatever the caller already had.
  let nicks = {};
  const friendly = new Map();
  W.known = [];
  function setCourses(courses) {
    nicks = CO.wutil.nicknames(courses);
  }
  function courseName(id, fallback) {
    const k = String(id);
    return nicks[k] || friendly.get(k) || fallback;
  }
  function colourFor(id) {
    return colours.get(String(id)) || CO.wutil.courseColour({ id: String(id) }, null);
  }
  function watchColours(fn) {
    colourWatch.add(fn);
    return () => colourWatch.delete(fn);
  }

  Object.assign(W, { setCourses, courseName, shareColours, colourFor, watchColours, allClear, icon, ICONS, motion, setMotion, setLook, look, anim, ring, thinBar, skeleton, countUp, roll, svgEl: svg });
})();
