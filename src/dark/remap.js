/*
 * remap.js: the runtime pass of dark mode. Canvas has many boxes with a white
 * background or dark text written straight into its own CSS, which no
 * selector list can keep up with. This pass reads each element's computed
 * colours once and leaves a small mark (data-co-s, data-co-t, data-co-b) that
 * the generated stylesheet recolours. It only ever adds or removes those
 * marks, so a page's content and behaviour never change.
 */
(function () {
  const CO = globalThis.CO;
  CO.dark = CO.dark || {};
  if (CO.dark.createRemap) return;

  const ATTRS = ["data-co-s", "data-co-t", "data-co-b"];
  const SKIP = "svg, img, picture, video, canvas, iframe, script, style, noscript, link, meta, #coWidgetsHost, [data-co-skip]";
  const SKIP_TAGS = new Set(["svg", "img", "picture", "video", "canvas", "iframe", "script", "style", "noscript", "link", "meta"]);
  const CHUNK_MS = 8;
  const PER_SECOND = 1500;
  const PAGE_LIMIT = 20000;
  const ROLES = ["bg", "surface", "surface-raised", "text", "text-muted", "border", "link", "accent", "on-accent",
    "nav", "on-nav", "header", "button", "on-button", "danger", "success"];
  const KEPT = ["nav", "on-nav", "button", "on-button"];

  function rgba(v) {
    if (v && typeof v === "object") return v;
    return CO.colour.parseToRgba(v);
  }

  function lum(c) {
    return CO.colour.rgbaLuminance(c);
  }

  function spread(c) {
    return Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);
  }

  // Pure, so the thresholds can be tested as a table. bgOurs means the
  // background already is a palette colour from our own stylesheet; such a
  // box is dark already, and its text still needs to turn light.
  function classify({ bg, color, tag, hasText, border, parentSurface, parentDark, bgOurs }) {
    const B = rgba(bg);
    const C = rgba(color);
    const D = rgba(border);
    const opaque = Boolean(B) && B.a >= 0.6;
    const bl = opaque ? lum(B) : null;
    let s = null;
    if (opaque && !bgOurs && bl >= 0.72) s = bl < 0.92 && parentSurface ? "raised" : "surface";
    // Text picked for an original dark box (a button, a banner) stays as is.
    const darkBehind = opaque ? !bgOurs && bl < 0.72 : parentDark === true;
    let t = null;
    if (C && hasText && !darkBehind && C.a > 0) {
      const cl = lum(C);
      if (tag === "a" && cl <= 0.4) t = "link";
      else if (cl <= 0.35) t = cl > 0.18 && spread(C) < 24 ? "muted" : "text";
    }
    const b = D && D.a > 0 && lum(D) >= 0.7 ? "border" : null;
    return { s, t, b };
  }

  function createRemap(env) {
    const doc = env.doc;
    const win = env.win;
    const now = env.now || (() => (win.performance ? win.performance.now() : Date.now()));
    // Parts left in the school's colours (the menu bar, primary buttons).
    // Their text is paired with the school's colour, so marking it would
    // put light text on a light school menu.
    const keep = typeof env.keep === "string" && env.keep ? env.keep : "";
    const skipSel = keep ? SKIP + ", " + keep : SKIP;
    const root = doc.documentElement;
    const backdrop = new WeakMap();
    const ownColour = new WeakMap();
    let walkers = [];
    const pendingRoots = new Set();
    let palette = new Set();
    let observer = null;
    let handle = null;
    let handleKind = null;
    let running = false;
    let firstPass = true;
    let startedAt = 0;
    let processed = 0;
    let windowStart = 0;
    let windowCount = 0;

    function readPalette() {
      const out = new Set();
      try {
        const cs = win.getComputedStyle(root);
        for (const r of ROLES) {
          // A kept role is the school's colour, which says nothing about
          // whether a box elsewhere is already ours.
          if (keep && KEPT.includes(r)) continue;
          const c = CO.colour.parseToRgba(cs.getPropertyValue("--co-" + r).trim());
          if (c) out.add(c.r + "," + c.g + "," + c.b);
        }
      } catch (_) {
        // A root we cannot read just means nothing counts as ours.
      }
      palette = out;
    }

    function cancel() {
      if (handle === null) return;
      if (handleKind === "idle" && typeof win.cancelIdleCallback === "function") win.cancelIdleCallback(handle);
      else win.clearTimeout(handle);
      handle = null;
    }

    function schedule(delay) {
      if (!running || handle !== null) return;
      if (!delay && typeof win.requestIdleCallback === "function") {
        handleKind = "idle";
        handle = win.requestIdleCallback(work, { timeout: 60 });
      } else {
        handleKind = "timeout";
        handle = win.setTimeout(work, delay || 0);
      }
    }

    function clearTags(el) {
      for (const a of ATTRS) if (el.hasAttribute(a)) el.removeAttribute(a);
    }

    function setTag(el, name, value) {
      if (value) el.setAttribute(name, value);
    }

    function hasDirectText(el) {
      for (let n = el.firstChild; n; n = n.nextSibling) {
        if (n.nodeType === 3 && /\S/.test(n.nodeValue)) return true;
      }
      return false;
    }

    function borderOf(cs) {
      for (const side of ["Top", "Right", "Bottom", "Left"]) {
        if (parseFloat(cs["border" + side + "Width"]) > 0 && cs["border" + side + "Style"] !== "none") {
          return cs["border" + side + "Color"];
        }
      }
      return null;
    }

    function processEl(el) {
      // Our own marks change the computed colours, so they come off first
      // and the element is judged on what Canvas gave it.
      clearTags(el);
      const cs = win.getComputedStyle(el);
      const bg = CO.colour.parseToRgba(cs.backgroundColor);
      const color = cs.color;
      const parent = el.parentElement;
      const bgOurs = Boolean(bg) && palette.has(bg.r + "," + bg.g + "," + bg.b);
      const parentDark = parent ? backdrop.get(parent) === "dark" : false;
      const tag = el.localName;
      let hasText = hasDirectText(el);
      if (tag === "a" && !hasText) hasText = /\S/.test(el.textContent || "");
      // A child that only inherits the colour of a marked parent follows the
      // parent already; marking it too would only add work.
      const inherits = parent && ownColour.get(parent) === color && parent.hasAttribute("data-co-t");
      const r = classify({
        bg, color, tag, hasText: hasText && !inherits, border: borderOf(cs),
        parentSurface: Boolean(parent && parent.closest("[data-co-s]")), parentDark, bgOurs,
      });
      setTag(el, "data-co-s", r.s);
      setTag(el, "data-co-t", r.t);
      setTag(el, "data-co-b", r.b);
      const opaque = Boolean(bg) && bg.a >= 0.6;
      backdrop.set(el, opaque ? (r.s || bgOurs || CO.colour.rgbaLuminance(bg) >= 0.72 ? "palette" : "dark") : (parentDark ? "dark" : "palette"));
      ownColour.set(el, color);
    }

    function skipped(el) {
      if (!el || el.nodeType !== 1 || !el.isConnected) return true;
      try {
        return el.closest(skipSel) !== null;
      } catch (_) {
        return true;
      }
    }

    function walkerFor(start) {
      const filter = {
        acceptNode(n) {
          if (SKIP_TAGS.has(n.localName) || n.id === "coWidgetsHost" || n.hasAttribute("data-co-skip") || (keep && n.matches(keep))) return 2;
          return 1;
        },
      };
      const w = doc.createTreeWalker(start, 1, filter);
      return { w, first: start };
    }

    function flushRoots() {
      if (pendingRoots.size === 0) return;
      const roots = new Set(pendingRoots);
      pendingRoots.clear();
      for (const el of roots) {
        if (skipped(el)) continue;
        let covered = false;
        for (let p = el.parentElement; p; p = p.parentElement) {
          if (roots.has(p)) {
            covered = true;
            break;
          }
        }
        if (!covered) walkers.push(walkerFor(el));
      }
    }

    function giveUp() {
      stop();
      try {
        console.debug("Easel: remap stopped, page too large");
      } catch (_) {
        // The page can replace console.
      }
      root.setAttribute("data-co-remap", "off");
    }

    function work() {
      handle = null;
      if (!running) return;
      readPalette();
      flushRoots();
      const t0 = now();
      while (walkers.length) {
        if (now() - t0 >= CHUNK_MS) break;
        if (!firstPass) {
          const t = now();
          if (t - windowStart >= 1000) {
            windowStart = t;
            windowCount = 0;
          }
          if (windowCount >= PER_SECOND) {
            schedule(Math.max(1, 1000 - (t - windowStart)));
            return;
          }
        }
        const job = walkers[0];
        let el;
        if (job.first) {
          el = job.first;
          job.first = null;
        } else {
          el = job.w.nextNode();
        }
        if (!el) {
          walkers.shift();
          continue;
        }
        processEl(el);
        processed++;
        windowCount++;
        // The limit is for the first pass; later work is held to PER_SECOND.
        if (firstPass && processed >= PAGE_LIMIT) {
          giveUp();
          return;
        }
      }
      if (walkers.length || pendingRoots.size) {
        schedule();
        return;
      }
      if (firstPass) {
        firstPass = false;
        windowStart = now();
        windowCount = 0;
        root.setAttribute("data-co-remap-done", String(Math.round(now() - startedAt)));
      }
    }

    function onMutations(records) {
      for (const rec of records) {
        if (rec.type === "attributes") {
          if (rec.attributeName && rec.attributeName.startsWith("data-co-")) continue;
          pendingRoots.add(rec.target);
        } else {
          for (const n of rec.addedNodes) {
            if (n.nodeType === 1) pendingRoots.add(n);
            else if (n.nodeType === 3 && rec.target.nodeType === 1) pendingRoots.add(rec.target);
          }
        }
      }
      if (pendingRoots.size) schedule();
    }

    function start() {
      if (running || !doc.body) return;
      running = true;
      firstPass = true;
      processed = 0;
      startedAt = now();
      root.removeAttribute("data-co-remap");
      walkers = [walkerFor(doc.body)];
      observer = new win.MutationObserver(CO.guard(onMutations, "remap observer"));
      observer.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style"] });
      schedule();
    }

    function stop() {
      running = false;
      cancel();
      if (observer) observer.disconnect();
      observer = null;
      walkers = [];
      pendingRoots.clear();
      root.removeAttribute("data-co-remap-done");
      const sel = ATTRS.map((a) => "[" + a + "]").join(",");
      for (const el of doc.querySelectorAll(sel)) clearTags(el);
    }

    function scan(el) {
      if (!running || skipped(el)) return;
      pendingRoots.add(el);
      schedule();
    }

    return { start, stop, scan, keep, isRunning: () => running };
  }

  CO.dark.classify = classify;
  CO.dark.createRemap = createRemap;
})();
