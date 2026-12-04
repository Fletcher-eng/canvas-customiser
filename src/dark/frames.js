/*
 * frames.js: dark mode for iframes. A same origin frame (the rich text
 * editor, about:blank and srcdoc frames) is its own document, so the top
 * page's sheet never reaches it; it gets a small sheet of its own. A cross
 * origin tool frame cannot be styled from outside, so a known tool frame
 * can be inverted as a whole instead, which the student can switch off.
 */
(function () {
  const CO = globalThis.CO;
  CO.dark = CO.dark || {};
  if (CO.dark.createFrames) return;

  const VAR_ROLES = ["bg", "surface", "surfaceRaised", "text", "textMuted", "border", "link", "accent"];

  function hostOf(src, hostname) {
    if (src === null || src === undefined || src === "" || src === "about:blank" || src === "about:srcdoc") {
      return { ok: true, host: hostname || "" };
    }
    try {
      return { ok: true, host: new URL(String(src), "https://" + (hostname || "invalid.invalid") + "/").hostname };
    } catch (_) {
      return { ok: false, host: "" };
    }
  }

  // The rule cannot be checked from css, so this runs before any frame is
  // styled or marked. A source we cannot read is refused, not guessed.
  function frameAllowed(src, hostname) {
    const h = hostOf(src, hostname);
    if (!h.ok) return false;
    const host = h.host.toLowerCase();
    const list = (CO.selectors.frames && CO.selectors.frames.neverTouchFrameHosts.hosts) || ["quiz"];
    return !list.some((part) => host.includes(part));
  }

  // A launch frame that starts as about:blank, or posts a form to a Canvas
  // path, can turn into a quiz whose host is never readable from here. Only
  // a frame whose src already names another, non quiz host may be inverted.
  function toolInvertAllowed(src, hostname) {
    if (typeof src !== "string" || !/^https?:\/\//i.test(src.trim())) return false;
    let host = "";
    try {
      host = new URL(src.trim()).hostname.toLowerCase();
    } catch (_) {
      return false;
    }
    if (!host || host === String(hostname || "").toLowerCase()) return false;
    return frameAllowed(src, hostname);
  }

  function frameBaseCss(palette) {
    const p = palette || {};
    let vars = "";
    for (const role of VAR_ROLES) {
      const c = CO.colour.normalise(p[role]);
      if (c) vars += CO.tokens.cssVar(role) + ":" + c + ";";
    }
    return [
      "html{" + vars + "color-scheme:dark}",
      "html,body{background:var(--co-bg,#1b1f23) !important;color:var(--co-text,#e6e9ec) !important}",
      "a{color:var(--co-link) !important}",
      "table,td,th{border-color:var(--co-border) !important}",
    ].join("\n");
  }

  function matches(el, css) {
    try {
      return typeof css === "string" && el.matches(css);
    } catch (_) {
      return false;
    }
  }

  function createFrames(env) {
    const doc = env.doc;
    const win = env.win;
    let settings = env.settings;
    const S = CO.selectors;
    const styled = new Map();
    const watched = new Set();
    let observer = null;
    let running = false;
    let css = "";

    function readPalette() {
      const out = {};
      try {
        const cs = win.getComputedStyle(doc.documentElement);
        for (const role of VAR_ROLES) out[role] = cs.getPropertyValue(CO.tokens.cssVar(role)).trim();
      } catch (_) {
        // Fallback colours in the frame css still make it dark.
      }
      return out;
    }

    function frameDoc(frame) {
      try {
        const d = frame.contentDocument;
        // A document of another origin reads as null, or throws in some browsers.
        return d && d.documentElement ? d : null;
      } catch (_) {
        return null;
      }
    }

    function unstyle(frame) {
      const rec = styled.get(frame);
      if (!rec) return;
      styled.delete(frame);
      try {
        if (rec.sheet) rec.doc.adoptedStyleSheets = rec.doc.adoptedStyleSheets.filter((s) => s !== rec.sheet);
        if (rec.el) rec.el.remove();
      } catch (_) {
        // The frame document may be gone already, which removes the style too.
      }
    }

    function style(frame, fdoc) {
      const rec = styled.get(frame);
      if (rec && rec.doc === fdoc) {
        if (rec.sheet) rec.sheet.replaceSync(css);
        else if (rec.el) rec.el.textContent = css;
        return;
      }
      if (rec) unstyle(frame);
      const fwin = fdoc.defaultView;
      if (fwin && typeof fwin.CSSStyleSheet === "function" && "adoptedStyleSheets" in fdoc) {
        // The sheet must be made by the frame's own window to be adopted there.
        const sheet = new fwin.CSSStyleSheet();
        sheet.replaceSync(css);
        fdoc.adoptedStyleSheets = [...fdoc.adoptedStyleSheets, sheet];
        styled.set(frame, { doc: fdoc, sheet });
      } else {
        const el = fdoc.createElement("style");
        el.setAttribute("data-co-frame", "");
        el.textContent = css;
        (fdoc.head || fdoc.documentElement).appendChild(el);
        styled.set(frame, { doc: fdoc, el });
      }
    }

    function isInternal(frame) {
      const internal = S.elements.internalFrames;
      return Boolean(internal) && matches(frame, internal.css);
    }

    function handle(frame) {
      if (!running || !frame.isConnected) return;
      if (isInternal(frame) || !frameAllowed(frame.getAttribute("src"), win.location.hostname)) {
        unstyle(frame);
        frame.removeAttribute("data-co-tool");
        return;
      }
      const src = frame.getAttribute("src");
      const launch = S.elements.toolLaunchFrames && matches(frame, S.elements.toolLaunchFrames.css);
      const fdoc = launch ? null : frameDoc(frame);
      let ok = Boolean(fdoc);
      if (ok) {
        let path = "";
        try {
          path = fdoc.location ? fdoc.location.pathname : "";
        } catch (_) {
          ok = false;
        }
        if (ok && CO.route.detect(path, S.routes).neverTouch) ok = false;
      }
      if (ok) {
        frame.removeAttribute("data-co-tool");
        style(frame, fdoc);
        return;
      }
      unstyle(frame);
      // A launch frame is never styled from inside, even while it is still
      // about:blank, because the tool is about to replace that document.
      const tool = !frameDoc(frame) && settings.appearance.darkenTools !== false
        && matches(frame, S.frames.toolFrames.css) && toolInvertAllowed(src, win.location.hostname);
      if (tool) frame.setAttribute("data-co-tool", "1");
      else frame.removeAttribute("data-co-tool");
    }

    const onLoad = CO.guard((e) => handle(e.currentTarget), "frame load");

    function watch(frame) {
      if (watched.has(frame)) return;
      watched.add(frame);
      frame.addEventListener("load", onLoad);
    }

    function scanAll() {
      for (const frame of doc.querySelectorAll("iframe")) {
        watch(frame);
        CO.guard(handle, "frame")(frame);
      }
    }

    function onMutations(records) {
      for (const rec of records) {
        for (const n of rec.addedNodes) {
          if (n.nodeType !== 1) continue;
          const list = n.localName === "iframe" ? [n] : n.querySelectorAll ? n.querySelectorAll("iframe") : [];
          for (const frame of list) {
            watch(frame);
            CO.guard(handle, "frame")(frame);
          }
        }
        // Canvas closes editors and dialogs by removing a wrapper, so frames
        // inside it are let go too, or their documents stay in memory.
        for (const n of rec.removedNodes) {
          if (n.nodeType !== 1) continue;
          for (const f of n.localName === "iframe" ? [n] : n.querySelectorAll ? n.querySelectorAll("iframe") : []) {
            if (f.isConnected) continue;
            unstyle(f);
            watched.delete(f);
            f.removeEventListener("load", onLoad);
          }
        }
        // A changed src is a new frame for our purposes.
        if (rec.type === "attributes" && rec.target.localName === "iframe") CO.guard(handle, "frame")(rec.target);
      }
    }

    function start() {
      if (running) return;
      running = true;
      css = frameBaseCss(readPalette());
      observer = new win.MutationObserver(CO.guard(onMutations, "frames observer"));
      observer.observe(doc.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["src", "srcdoc"] });
      scanAll();
    }

    function stop() {
      running = false;
      if (observer) observer.disconnect();
      observer = null;
      for (const frame of [...styled.keys()]) unstyle(frame);
      for (const frame of watched) frame.removeEventListener("load", onLoad);
      watched.clear();
      for (const frame of doc.querySelectorAll("iframe[data-co-tool]")) frame.removeAttribute("data-co-tool");
    }

    function update(next) {
      settings = next;
      if (!running) return;
      css = frameBaseCss(readPalette());
      scanAll();
    }

    return { start, stop, update };
  }

  CO.dark.frameAllowed = frameAllowed;
  CO.dark.toolInvertAllowed = toolInvertAllowed;
  CO.dark.frameBaseCss = frameBaseCss;
  CO.dark.createFrames = createFrames;
})();
