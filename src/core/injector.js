/*
 * injector.js: runs at document_start on Canvas pages and paints the theme.
 * It decides, adopts one stylesheet, then keeps it in step with storage.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});

  function hostAllowed(hostname, domains) {
    if (CO.schema.isDefaultHost(hostname)) return true;
    // Only the test build defines testHosts, so local test pages can be painted.
    if (Array.isArray(CO.testHosts) && CO.testHosts.includes(hostname)) return true;
    return Array.isArray(domains) && domains.includes(hostname);
  }

  function decide({ hostname, pathname, settings, safe }) {
    if (CO.route.detect(pathname, CO.selectors.routes).neverTouch) return { apply: false, reason: "neverTouch" };
    if (!hostAllowed(hostname, settings && settings.domains)) return { apply: false, reason: "host" };
    if (safe) return { apply: false, reason: "safe" };
    if (!settings || settings.enabled === false) return { apply: false, reason: "disabled" };
    return { apply: true, reason: "ok" };
  }

  function createSheet(doc) {
    const canAdopt = "adoptedStyleSheets" in doc && typeof CSSStyleSheet === "function"
      && typeof CSSStyleSheet.prototype.replaceSync === "function";
    if (canAdopt) {
      const sheet = new CSSStyleSheet();
      return {
        set(css) {
          sheet.replaceSync(css);
          if (!doc.adoptedStyleSheets.includes(sheet)) doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];
        },
        clear() {
          if (doc.adoptedStyleSheets.includes(sheet)) {
            doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter((s) => s !== sheet);
          }
        },
      };
    }
    let el = null;
    return {
      set(css) {
        if (!el) {
          el = doc.createElement("style");
          el.setAttribute("data-co", "");
        }
        el.textContent = css;
        if (!el.isConnected) doc.documentElement.appendChild(el);
      },
      clear() {
        if (el && el.isConnected) el.remove();
      },
    };
  }

  function loadSettings(raw) {
    const m = CO.schema.migrate(raw);
    if (m.invalid || m.tooNew) return CO.schema.defaults();
    return CO.schema.validate(m.value).value;
  }

  async function start({ ext, doc, loc }) {
    // Step 1 is synchronous on purpose: quiz pages must not even see a storage read.
    const route = CO.route.detect(loc.pathname, CO.selectors.routes);
    if (route.neverTouch) return;

    const area = ext.storage.local;
    const K = CO.KEYS;
    const param = CO.safeMode.parseParam(loc.search);
    if (param !== null) await CO.safeMode.set(area, param);

    const got = (await area.get([K.themeCache, K.safeMode, K.settings])) || {};
    const sheet = createSheet(doc);
    const root = doc.documentElement;
    let safe = param !== null ? param : got[K.safeMode] === true;
    let rawSettings = got[K.settings];
    let cached = got[K.themeCache];
    let applied = null;
    let notCanvas = false;

    function setState(state) {
      if (root && root.dataset) root.dataset.coState = state;
    }

    function paint(css) {
      if (css !== applied) {
        sheet.set(css);
        applied = css;
      }
    }

    function clear() {
      sheet.clear();
      applied = null;
    }

    // The cached CSS goes on first, straight from the single storage read,
    // because validating settings and rebuilding CSS takes long enough that
    // Canvas could paint once without our colours. The full rebuild below
    // then corrects the cache if anything changed.
    function fastPath() {
      if (safe || notCanvas) return;
      const domains = rawSettings && typeof rawSettings === "object" ? rawSettings.domains : undefined;
      if (cached && cached.v === CO.themes.BUILD_VERSION && typeof cached.css === "string"
        && hostAllowed(loc.hostname, domains)) {
        paint(cached.css);
        try {
          performance.mark("co:applied");
        } catch (_) {
          // performance can be missing in odd frames; painting already happened.
        }
      }
    }

    function refresh() {
      if (notCanvas) return;
      if (safe) {
        clear();
        setState("safe");
        return;
      }
      const settings = loadSettings(rawSettings);
      const decision = decide({ hostname: loc.hostname, pathname: loc.pathname, settings, safe });
      if (!decision.apply) {
        clear();
        setState(decision.reason);
        return;
      }
      const css = CO.themes.cssFor(settings, CO.selectors);
      paint(css);
      setState("on");
      if (!cached || cached.v !== CO.themes.BUILD_VERSION || cached.css !== css) {
        cached = { v: CO.themes.BUILD_VERSION, css };
        Promise.resolve(area.set({ [K.themeCache]: cached })).catch(() => {});
      }
    }

    fastPath();
    refresh();

    const checkCanvas = CO.guard(() => {
      if (!CO.route.isCanvasDocument(doc, CO.selectors)) {
        notCanvas = true;
        clear();
        setState("notCanvas");
      }
    }, "canvasCheck");
    if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", checkCanvas, { once: true });
    else checkCanvas();

    ext.storage.onChanged.addListener(CO.guard((changes, areaName) => {
      if (areaName !== "local") return;
      let relevant = false;
      if (changes[K.settings]) {
        rawSettings = changes[K.settings].newValue;
        relevant = true;
      }
      if (changes[K.safeMode]) {
        safe = changes[K.safeMode].newValue === true;
        relevant = true;
      }
      if (relevant) refresh();
    }, "liveUpdate"));
  }

  CO.injector = { decide, createSheet, start };

  if (CO.ext && CO.ext.storage && typeof document !== "undefined" && typeof location !== "undefined") {
    CO.guard(start, "injector")({ ext: CO.ext, doc: document, loc: location });
  }
})();
