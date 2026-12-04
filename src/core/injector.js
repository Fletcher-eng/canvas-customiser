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

  // last keeps the custom CSS sheet after the theme, so it wins ties.
  function createSheet(doc, last) {
    const canAdopt = "adoptedStyleSheets" in doc && typeof CSSStyleSheet === "function"
      && typeof CSSStyleSheet.prototype.replaceSync === "function";
    const fallback = styleElementSheet(doc);
    if (!canAdopt) return fallback;
    const sheet = new CSSStyleSheet();
    // Firefox content scripts can refuse to adopt a sheet made in their own
    // sandbox. One failure switches to the style element for good, so the
    // theme still shows instead of vanishing.
    let adoptBroken = false;
    return {
      set(css) {
        if (!adoptBroken) {
          try {
            sheet.replaceSync(css);
            const list = doc.adoptedStyleSheets;
            if (!list.includes(sheet) || (last && list[list.length - 1] !== sheet)) {
              doc.adoptedStyleSheets = [...list.filter((s) => s !== sheet), sheet];
            }
            return;
          } catch (_) {
            adoptBroken = true;
          }
        }
        fallback.set(css);
      },
      clear() {
        if (!adoptBroken && doc.adoptedStyleSheets.includes(sheet)) {
          doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter((s) => s !== sheet);
        }
        fallback.clear();
      },
    };
  }

  function styleElementSheet(doc) {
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

  // The page storage mirror. chrome.storage is async and often answers after
  // the first frame, while page localStorage answers at once, so a copy of
  // the last css there lets the theme go on before Canvas can paint white.
  // It holds colours and a yes or no for this one site only, never the list
  // of school addresses, because every script on the site can read it.
  const MIRROR_KEY = "easelBoot";
  const MIRROR_MAX = 300000;
  // Room for the base css plus up to 20 course looks.
  const MIRROR_TEXT = 1200000;
  const MAX_COURSES = 20;

  function courseOf(path) {
    const m = /^\/courses\/(\d{1,20})(\/|$)/.exec(path || "");
    return m ? m[1] : null;
  }
  const SIX_HOURS = 6 * 3600000;

  function readMirror(storage) {
    let text = null;
    try {
      text = storage ? storage.getItem(MIRROR_KEY) : null;
    } catch (_) {
      return null;
    }
    if (typeof text !== "string" || text.length > MIRROR_TEXT) return null;
    let m;
    try {
      m = JSON.parse(text);
    } catch (_) {
      return null;
    }
    if (!m || typeof m !== "object" || Array.isArray(m)) return null;
    if (m.v !== CO.themes.BUILD_VERSION || typeof m.css !== "string" || m.css.length > MIRROR_MAX) return null;
    if (typeof m.safe !== "boolean" || typeof m.ok !== "boolean") return null;
    const out = { v: m.v, css: m.css, safe: m.safe, ok: m.ok };
    // Custom CSS is mirrored for the route it was built for only.
    if (typeof m.custom === "string" && m.custom.length <= 130000 && typeof m.customRoute === "string") {
      out.custom = m.custom;
      out.customRoute = m.customRoute;
    }
    // Per course looks, so a course with its own profile starts right.
    if (m.courses && typeof m.courses === "object" && !Array.isArray(m.courses)) {
      out.courses = {};
      for (const id of Object.keys(m.courses).slice(0, MAX_COURSES)) {
        const c = m.courses[id];
        if (/^\d{1,20}$/.test(id) && c && typeof c.css === "string" && c.css.length <= MIRROR_MAX) out.courses[id] = { css: c.css };
      }
    }
    return out;
  }

  function mirrorDecision(mirror, hostname, pathname) {
    if (!mirror) return { apply: false, reason: "none" };
    if (CO.route.detect(pathname, CO.selectors.routes).neverTouch) return { apply: false, reason: "neverTouch" };
    if (mirror.safe) return { apply: false, reason: "safe" };
    if (!mirror.ok && !hostAllowed(hostname)) return { apply: false, reason: "host" };
    return { apply: true };
  }

  function writeMirror(storage, mirror) {
    try {
      if (!storage) return;
      if (mirror === null) storage.removeItem(MIRROR_KEY);
      else if (mirror.css.length > MIRROR_MAX) storage.removeItem(MIRROR_KEY);
      else {
        let text = JSON.stringify(mirror);
        // Oldest course looks go first when the copy grows too big.
        const ids = Object.keys(mirror.courses || {});
        while (text.length > MIRROR_TEXT && ids.length) {
          delete mirror.courses[ids.shift()];
          text = JSON.stringify(mirror);
        }
        storage.setItem(MIRROR_KEY, text);
      }
    } catch (_) {
      // A full or blocked page storage only costs the fast first paint.
    }
  }

  function pageStorage() {
    try {
      return globalThis.localStorage || null;
    } catch (_) {
      return null;
    }
  }

  function markApplied() {
    try {
      performance.mark("co:applied");
    } catch (_) {
      // performance can be missing in odd frames; painting already happened.
    }
  }

  function loadSettings(raw) {
    const m = CO.schema.migrate(raw);
    if (m.invalid || m.tooNew) return CO.schema.defaults();
    return CO.schema.validate(m.value).value;
  }

  // Every mark Easel leaves on Canvas elements. A quiz reached in page must
  // carry none of them, so teardown strips the lot in one pass.
  const MARK_ATTRS = ["data-co-s", "data-co-t", "data-co-b", "data-co-tool"];

  function stripMarks(doc) {
    const root = doc.documentElement;
    if (root && root.removeAttribute) {
      root.removeAttribute("data-co-dark");
      root.removeAttribute("data-co-remap");
      root.removeAttribute("data-co-remap-done");
      root.removeAttribute("data-co-look");
      root.removeAttribute("data-co-layout");
      root.removeAttribute("data-co-privacy");
    }
    if (typeof doc.querySelectorAll !== "function") return;
    const sel = MARK_ATTRS.map((a) => "[" + a + "]").join(",");
    for (const el of doc.querySelectorAll(sel)) for (const a of MARK_ATTRS) el.removeAttribute(a);
  }

  function emit(doc, type) {
    try {
      doc.dispatchEvent(new Event(type));
    } catch (_) {
      // Event can be missing outside a browser; listeners just miss it.
    }
  }

  // The look module draws the background picture and loads stored fonts;
  // everything else about the look is plain css from cssFor.
  function wantsLookModule(settings) {
    const look = settings && settings.look;
    if (!look) return false;
    return look.background.enabled === true || (look.font.source === "google" && look.font.family !== "");
  }

  function wantsDarkModule(settings) {
    const a = settings.appearance || {};
    return a.remap !== false || a.darkenTools !== false;
  }

  async function start({ ext, doc, loc, win, storage, createSheet: makeSheet }) {
    // Step 1 is synchronous on purpose: quiz pages must not even see a storage read.
    const route = CO.route.detect(loc.pathname, CO.selectors.routes);
    if (route.neverTouch) return;

    const area = ext.storage.local;
    const K = CO.KEYS;
    const param = CO.safeMode.parseParam(loc.search);
    const store = storage === undefined ? pageStorage() : storage;
    const sheet = (makeSheet || createSheet)(doc);
    const customSheet = (makeSheet || createSheet)(doc, true);
    const routeId = () => CO.route.detect(loc.pathname, CO.selectors.routes).id;
    const root = doc.documentElement;
    let applied = null;
    let lastMirror = null;
    let courses = {};

    // Nothing may be awaited before this, or the first frame can win.
    if (param !== true) {
      const mirror = readMirror(store);
      if (mirror && mirror.courses) courses = mirror.courses;
      const own = courses[courseOf(loc.pathname)];
      const first = own ? own.css : mirror && mirror.css;
      if (mirrorDecision(mirror, loc.hostname, loc.pathname).apply && first) {
        sheet.set(first);
        applied = first;
        // A course page may hold a quiz, so user CSS waits for the gate there.
        if (mirror.custom && mirror.customRoute === route.id && !/^\/courses\//.test(loc.pathname)) customSheet.set(mirror.custom);
        lastMirror = JSON.stringify(mirror);
        markApplied();
      }
    }

    if (param !== null) await CO.safeMode.set(area, param);

    const got = (await area.get([K.themeCache, K.safeMode, K.settings, K.customCss, K.profiles])) || {};
    let customList = got[K.customCss];
    let profilesData = got[K.profiles];
    let safe = param !== null ? param : got[K.safeMode] === true;
    let rawSettings = got[K.settings];
    let cached = got[K.themeCache];
    let notCanvas = false;

    function saveMirror(mirror) {
      const text = mirror === null ? null : JSON.stringify(mirror);
      if (text === lastMirror) return;
      lastMirror = text;
      writeMirror(store, mirror);
    }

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
      customSheet.clear();
      applied = null;
      setDark(false);
      setLayout(null);
      setPrivacy(false);
    }

    function setPrivacy(on) {
      if (!root || typeof root.setAttribute !== "function") return;
      if (on) root.setAttribute("data-co-privacy", "1");
      else root.removeAttribute("data-co-privacy");
    }

    // Focus mode hides every menu, so the way back must never depend on a
    // feature module: the button and Escape come from the core.
    async function exitFocus() {
      const store = CO.getStore();
      const { settings } = await store.load();
      if (!settings.layout.focusMode) return;
      settings.layout.focusMode = false;
      await store.save(settings);
    }
    const focusExit = CO.focusExit && typeof doc.createElement === "function"
      ? CO.focusExit.create(doc, CO.guard(exitFocus, "exitFocus")) : null;

    function setLayout(settings) {
      const flags = settings ? CO.themes.layoutFlags(settings, CO.selectors) : [];
      if (root && typeof root.setAttribute === "function") {
        if (flags.length) root.setAttribute("data-co-layout", flags.join(" "));
        else root.removeAttribute("data-co-layout");
      }
      if (focusExit) focusExit.sync(flags.includes("focusMode"));
    }

    function deviceDark() {
      try {
        return Boolean(win && win.matchMedia && win.matchMedia("(prefers-color-scheme: dark)").matches);
      } catch (_) {
        return false;
      }
    }

    function isDarkNow(settings) {
      return Boolean(CO.schedule) && CO.schedule.isDark(settings.appearance, new Date(), deviceDark());
    }

    function setDark(on) {
      if (!root || typeof root.setAttribute !== "function") return;
      if (on) root.setAttribute("data-co-dark", "1");
      else root.removeAttribute("data-co-dark");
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
        markApplied();
      }
    }

    // One timer for the next schedule boundary. It is capped at six hours
    // so a clock or time zone change corrects itself without a reload.
    let timer = null;
    function disarm() {
      if (timer !== null) win.clearTimeout(timer);
      timer = null;
    }
    function arm(settings) {
      if (!win || typeof win.setTimeout !== "function" || !CO.schedule) return;
      disarm();
      const now = Date.now();
      const next = CO.schedule.nextChange(settings.appearance, new Date(now), deviceDark());
      if (next === null) return;
      const delay = Math.min(Math.max(next - now + 250, 1000), SIX_HOURS);
      timer = win.setTimeout(CO.guard(refresh, "darkTimer"), delay);
    }

    function pageState() {
      const id = CO.route.detect(loc.pathname, CO.selectors.routes).id;
      return CO.integrity.pageState(doc, id, CO.selectors);
    }

    function refresh() {
      if (win && typeof win.clearTimeout === "function") disarm();
      if (notCanvas) return;
      // Checked before safe mode so a quiz always reads neverTouch, and
      // before the mirror so a quiz visit cannot wipe the saved theme. A
      // course page holding a tool or quiz frame counts as a quiz page.
      if (pageState().suspended) {
        clear();
        setState("neverTouch");
        return;
      }
      const base = loadSettings(rawSettings);
      const mirror = { v: CO.themes.BUILD_VERSION, css: "", safe, ok: hostAllowed(loc.hostname, base.domains) };
      if (safe) {
        clear();
        setState("safe");
        saveMirror(mirror);
        return;
      }
      const decision = decide({ hostname: loc.hostname, pathname: loc.pathname, settings: base, safe });
      if (!decision.apply) {
        clear();
        setState(decision.reason);
        // A host we may not paint must not keep a copy that paints it.
        saveMirror(decision.reason === "host" ? null : mirror);
        return;
      }
      // A course mapped to a profile gets that look; the base css is still
      // built for the cache and the mirror, so other pages start right.
      const cid = courseOf(loc.pathname);
      const eff = cid ? CO.profiles.effective(base, profilesData, cid) : base;
      const dark = isDarkNow(eff);
      const css = CO.themes.cssFor(eff, CO.selectors, { dark });
      const baseCss = eff === base ? css : CO.themes.cssFor(base, CO.selectors, { dark: isDarkNow(base) });
      if (cid) {
        delete courses[cid];
        if (eff !== base) courses[cid] = { css };
        const ids = Object.keys(courses);
        while (ids.length > MAX_COURSES) delete courses[ids.shift()];
      }
      const settings = eff;
      paint(css);
      setState("on");
      setDark(dark);
      setLayout(settings);
      setPrivacy(settings.privacy && settings.privacy.enabled === true);
      // Refresh is never reached on a suspended page or in safe mode.
      const custom = settings.custom.cssEnabled ? CO.customCss.forRoute(customList, routeId()) : "";
      if (custom) customSheet.set(custom);
      else customSheet.clear();
      if (custom) {
        mirror.custom = custom;
        mirror.customRoute = routeId();
      }
      arm(settings);
      if (dark && wantsDarkModule(settings) && typeof CO.lazyLoad === "function") CO.lazyLoad("dark");
      mirror.css = baseCss;
      if (Object.keys(courses).length) mirror.courses = courses;
      saveMirror(mirror);
      if (!cached || cached.v !== CO.themes.BUILD_VERSION || cached.css !== baseCss) {
        cached = { v: CO.themes.BUILD_VERSION, css: baseCss };
        Promise.resolve(area.set({ [K.themeCache]: cached })).catch(() => {});
      }
    }

    // Tracks the last integrity answer, so features hear co:teardown and
    // co:resume once per change, whether a route or a frame caused it.
    let suspended = false;
    function sync() {
      const was = suspended;
      suspended = pageState().suspended;
      refresh();
      if (suspended) {
        stripMarks(doc);
        if (!was) emit(doc, "co:teardown");
      } else if (was) {
        emit(doc, "co:resume");
      }
    }

    // New Quizzes and other tools can be added to a course page at any
    // time. Only frame changes matter, and only on course pages.
    let frameWatch = null;
    let frameCheck = null;
    function touchesFrame(n) {
      if (!n || n.nodeType !== 1) return false;
      if (n.localName === "iframe") return true;
      try {
        return typeof n.querySelector === "function" && n.querySelector("iframe") !== null;
      } catch (_) {
        return false;
      }
    }
    function onFrames(records) {
      let hit = false;
      for (const r of records) {
        if (r.type === "attributes") hit = hit || (r.target && r.target.localName === "iframe");
        else hit = hit || [...r.addedNodes].some(touchesFrame) || [...r.removedNodes].some(touchesFrame);
        if (hit) break;
      }
      if (!hit || frameCheck !== null) return;
      frameCheck = win.setTimeout(() => {
        frameCheck = null;
        CO.guard(sync, "frameCheck")();
      }, 0);
    }
    function watchFrames() {
      const Observer = win && win.MutationObserver;
      if (typeof Observer !== "function" || !doc.documentElement) return;
      const id = CO.route.detect(loc.pathname, CO.selectors.routes).id;
      const want = CO.integrity.isCoursePage(doc, id, CO.selectors);
      if (want && !frameWatch) {
        frameWatch = new Observer(CO.guard(onFrames, "frameWatch"));
        frameWatch.observe(doc.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["src"] });
      } else if (!want && frameWatch) {
        frameWatch.disconnect();
        frameWatch = null;
      }
    }

    fastPath();
    sync();
    watchFrames();

    const checkCanvas = CO.guard(() => {
      if (!CO.route.isCanvasDocument(doc, CO.selectors)) {
        notCanvas = true;
        if (frameWatch) frameWatch.disconnect();
        frameWatch = null;
        clear();
        setState("notCanvas");
        return;
      }
      sync();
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
      if (changes[K.customCss]) {
        customList = changes[K.customCss].newValue;
        relevant = true;
      }
      if (changes[K.profiles]) {
        profilesData = changes[K.profiles].newValue;
        relevant = true;
      }
      // Reset everything removes the theme cache; the mirror goes with it.
      if (changes[K.themeCache] && changes[K.themeCache].newValue === undefined) {
        cached = undefined;
        lastMirror = null;
        writeMirror(store, null);
        relevant = true;
      }
      if (relevant) sync();
    }, "liveUpdate"));

    // The device can switch between light and dark at any time, and a tab
    // left in the background may have slept through a schedule boundary.
    if (win && typeof win.matchMedia === "function") {
      try {
        const mq = win.matchMedia("(prefers-color-scheme: dark)");
        if (mq && typeof mq.addEventListener === "function") mq.addEventListener("change", CO.guard(sync, "deviceDark"));
      } catch (_) {
        // Without the query, device mode reads as light, which is safe.
      }
    }
    if (typeof doc.addEventListener === "function") {
      doc.addEventListener("visibilitychange", CO.guard(() => {
        if (!doc.hidden) sync();
      }, "visible"));
    }

    // Without a window there is no in page navigation to watch, as in tests.
    if (win && win.location && typeof win.setInterval === "function") {
      CO.route.createWatcher({
        win,
        doc,
        onChange: CO.guard(() => {
          watchFrames();
          sync();
          // Lets the idle boot script ask for modules this route wants.
          emit(doc, "co:route");
        }, "routeChange"),
      });
    }
  }

  CO.injector = { decide, createSheet, start, readMirror, mirrorDecision, stripMarks, wantsDarkModule, wantsLookModule, MIRROR_KEY };

  if (CO.ext && CO.ext.storage && typeof document !== "undefined" && typeof location !== "undefined") {
    CO.guard(start, "injector")({ ext: CO.ext, doc: document, loc: location, win: window });
  }
})();
