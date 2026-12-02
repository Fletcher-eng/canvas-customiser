/*
 * pets.js: a small cat that wanders along the bottom of the page. Its
 * choices come from a pure planner, and its movement is one CSS transition
 * per walk, so it costs no JavaScript per frame and stops in hidden tabs.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});
  if (CO.pets) return;

  const MIN_WALK = 80;
  const SVG = "http://www.w3.org/2000/svg";
  const SLEEPY_AFTER_MS = 120000;

  function plan(random, state) {
    const r = random();
    const sleep = state.sleepy ? r >= 0.5 : r < 0.15;
    if (sleep) return { action: "sleep", ms: 8000 + random() * 7000 };
    const sit = state.sleepy ? r < 0.25 : r < 0.45;
    const left = Math.max(0, state.x - MIN_WALK - state.minX);
    const right = Math.max(0, state.maxX - (state.x + MIN_WALK));
    if (sit || left + right <= 0) return { action: "sit", ms: 2000 + random() * 3000 };
    const t = random() * (left + right);
    const toX = t < left ? state.minX + t : state.x + MIN_WALK + (t - left);
    const speed = state.speed > 0 ? state.speed : 1;
    return { action: "walk", toX, ms: (Math.abs(toX - state.x) / (40 * speed)) * 1000 };
  }

  function svgEl(doc, tag, attrs, parent) {
    const el = doc.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    if (parent) parent.appendChild(el);
    return el;
  }

  // An original, simple cat drawn from shapes, in the theme's text colour.
  function drawCat(doc) {
    const svg = svgEl(doc, "svg", { viewBox: "0 0 64 64", "aria-hidden": "true", focusable: "false" });
    const fig = svgEl(doc, "g", { class: "figure", fill: "var(--co-text, #3b3b3b)" }, svg);
    svgEl(doc, "path", { d: "M14 40 C4 36 4 22 10 18", fill: "none", stroke: "var(--co-text, #3b3b3b)", "stroke-width": 4, "stroke-linecap": "round" }, fig);
    svgEl(doc, "ellipse", { cx: 28, cy: 42, rx: 16, ry: 10 }, fig);
    svgEl(doc, "circle", { cx: 46, cy: 30, r: 10 }, fig);
    svgEl(doc, "polygon", { points: "38,24 40,12 46,21" }, fig);
    svgEl(doc, "polygon", { points: "47,21 53,12 55,25" }, fig);
    const legsA = svgEl(doc, "g", { class: "legA" }, fig);
    for (const x of [16, 36]) svgEl(doc, "rect", { x, y: 48, width: 4, height: 10, rx: 2 }, legsA);
    for (const x of [22, 30]) svgEl(doc, "rect", { x, y: 48, width: 4, height: 8, rx: 2 }, legsA);
    const legsB = svgEl(doc, "g", { class: "legB" }, fig);
    for (const x of [18, 34]) svgEl(doc, "rect", { x, y: 48, width: 4, height: 8, rx: 2 }, legsB);
    for (const x of [24, 28]) svgEl(doc, "rect", { x, y: 48, width: 4, height: 10, rx: 2 }, legsB);
    const open = svgEl(doc, "g", { class: "eyeOpen", fill: "var(--co-surface, #ffffff)" }, fig);
    svgEl(doc, "circle", { cx: 43, cy: 29, r: 2 }, open);
    svgEl(doc, "circle", { cx: 50, cy: 29, r: 2 }, open);
    const shut = svgEl(doc, "g", { class: "eyeShut", stroke: "var(--co-surface, #ffffff)", "stroke-width": 1.5 }, fig);
    svgEl(doc, "line", { x1: 41, y1: 30, x2: 45, y2: 30 }, shut);
    svgEl(doc, "line", { x1: 48, y1: 30, x2: 52, y2: 30 }, shut);
    svgEl(doc, "path", { class: "heart", d: "M46 8 C46 4 52 4 52 8 C52 11 46 14 46 14 C46 14 40 11 40 8 C40 4 46 4 46 8 Z", fill: "#d94c6a" }, svg);
    return svg;
  }

  function start(root, settings, env) {
    const doc = env.doc;
    const win = env.win;
    const pet = settings.pet;
    const size = pet.size;
    const el = doc.createElement("div");
    el.className = "pet";
    el.dataset.co = "pet";
    el.setAttribute("role", "img");
    el.setAttribute("aria-label", pet.name);
    el.title = pet.name;
    el.style.width = size + "px";
    el.style.height = size + "px";
    const svg = drawCat(doc);
    el.appendChild(svg);
    root.appendChild(el);

    const reduced = Boolean(win.matchMedia && win.matchMedia("(prefers-reduced-motion: reduce)").matches);
    let x = 8;
    let state = "sit";
    let timer = null;
    let happyTimer = null;
    let lastMove = Date.now();
    let pointerX = null;
    const cleanups = [];

    function setState(s) {
      state = s;
      el.dataset.state = s;
    }

    function place(ms) {
      el.style.transitionDuration = ms + "ms";
      el.style.transform = "translateX(" + Math.round(x) + "px)";
    }

    // The dock sits at the bottom right, so the pet keeps clear of it.
    function bounds() {
      const vw = doc.documentElement.clientWidth || win.innerWidth;
      const dock = root.querySelector("[data-co=dock]");
      const dockW = dock && !dock.hidden ? dock.getBoundingClientRect().width + 24 : 0;
      return { minX: 0, maxX: Math.max(0, vw - size - dockW) };
    }

    function schedule(ms) {
      if (timer !== null) win.clearTimeout(timer);
      timer = doc.hidden ? null : win.setTimeout(CO.guard(step, "pet"), ms);
    }

    function step() {
      timer = null;
      if (doc.hidden) return;
      const b = bounds();
      x = Math.min(Math.max(x, b.minX), b.maxX);
      let p;
      if (pet.followCursor && pointerX !== null && Math.abs(pointerX - size / 2 - x) > 40) {
        const toX = Math.min(Math.max(pointerX - size / 2, b.minX), b.maxX);
        p = { action: "walk", toX, ms: (Math.abs(toX - x) / (40 * pet.speed)) * 1000 };
      } else {
        p = plan(Math.random, { x, ...b, sleepy: Date.now() - lastMove > SLEEPY_AFTER_MS, speed: pet.speed });
      }
      if (p.action === "walk") {
        svg.style.transform = p.toX < x ? "scaleX(-1)" : "";
        x = p.toX;
        place(p.ms);
      }
      setState(p.action);
      schedule(p.ms + 200);
    }

    function listen(target, type, fn) {
      const g = CO.guard(fn, "pet " + type);
      target.addEventListener(type, g);
      cleanups.push(() => target.removeEventListener(type, g));
    }

    listen(el, "click", () => {
      const before = state === "happy" ? "sit" : state;
      setState("happy");
      if (happyTimer !== null) win.clearTimeout(happyTimer);
      happyTimer = win.setTimeout(() => {
        happyTimer = null;
        if (state === "happy") setState(reduced ? "still" : before);
      }, 600);
    });

    if (reduced) {
      setState("still");
      place(0);
    } else {
      setState("sit");
      place(0);
      listen(win, "pointermove", (e) => {
        lastMove = Date.now();
        pointerX = e.clientX;
      });
      listen(doc.documentElement, "pointerleave", () => { pointerX = null; });
      listen(doc, "visibilitychange", () => {
        if (doc.hidden) {
          if (timer !== null) win.clearTimeout(timer);
          timer = null;
        } else {
          schedule(500);
        }
      });
      schedule(800);
    }

    return {
      stop() {
        if (timer !== null) win.clearTimeout(timer);
        if (happyTimer !== null) win.clearTimeout(happyTimer);
        timer = null;
        for (const fn of cleanups.splice(0)) fn();
        el.remove();
      },
    };
  }

  CO.pets = { plan, start };
})();
