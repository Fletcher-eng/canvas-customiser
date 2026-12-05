/*
 * ns.js: the shared CO namespace. Content scripts, the service worker and the
 * extension pages all load classic scripts into one global, so CO is how the
 * small files find each other without a bundler.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});

  // Firefox exposes browser, Chromium exposes chrome. Reading both here keeps
  // every other file free of browser checks.
  CO.ext = globalThis.browser ?? globalThis.chrome;

  CO.KEYS = Object.freeze({
    settings: "settings",
    backups: "backups",
    themeCache: "themeCache",
    safeMode: "safeMode",
    health: "health",
    layoutCheck: "layoutCheck",
    widgetData: "widgetData",
    themeLibrary: "themeLibrary",
    backgroundImage: "backgroundImage",
    coursePictures: "coursePictures",
    fonts: "fonts",
    networkLog: "networkLog",
    feedSecrets: "feedSecrets",
    feedEvents: "feedEvents",
    gradeHistory: "gradeHistory",
    customCss: "customCss",
    userScriptsData: "userScriptsData",
    userScriptErrors: "userScriptErrors",
    profiles: "profiles",
  });

  // Closed roots keep Canvas page scripts and session recorders out of
  // notes, grades and feed events. Only the test build opens them, so tests
  // can look inside. Our own code finds a root through rootOf.
  const roots = new WeakMap();
  CO.attachRoot = (host) => {
    const r = host.attachShadow({ mode: CO.openRoots === true ? "open" : "closed" });
    roots.set(host, r);
    return r;
  };
  CO.rootOf = (el) => el.shadowRoot || roots.get(el) || null;
  CO.deepActive = (doc) => {
    let a = doc.activeElement;
    for (let r; a && (r = CO.rootOf(a)) && r.activeElement;) a = r.activeElement;
    return a;
  };

  // Timers are injectable so tests can drive time without waiting.
  CO.debounce = function debounce(fn, ms, timers) {
    const t = timers || globalThis;
    let id = null;
    let lastArgs = null;
    function run() {
      id = null;
      const args = lastArgs;
      lastArgs = null;
      return fn(...args);
    }
    function debounced(...args) {
      lastArgs = args;
      if (id !== null) t.clearTimeout(id);
      id = t.setTimeout(run, ms);
    }
    debounced.cancel = function () {
      if (id !== null) t.clearTimeout(id);
      id = null;
      lastArgs = null;
    };
    debounced.flush = function () {
      if (id === null) return undefined;
      t.clearTimeout(id);
      return run();
    };
    return debounced;
  };

  // After the extension reloads, every API call in an old tab throws
  // "Extension context invalidated". Canvas must never see those as page
  // errors, so risky entry points run through guard. One log per label keeps
  // the console readable when a listener fires many times.
  const logged = new Set();
  function report(label, err) {
    if (logged.has(label)) return;
    logged.add(label);
    try {
      console.debug("[Easel] " + label + " stopped:", err && err.message ? err.message : err);
    } catch (_) {
      // console can be replaced by the page; nothing more to do.
    }
  }
  CO.guard = function guard(fn, label) {
    return function guarded(...args) {
      try {
        const result = fn.apply(this, args);
        if (result && typeof result.then === "function") {
          return result.then(undefined, (err) => { report(label, err); return undefined; });
        }
        return result;
      } catch (err) {
        report(label, err);
        return undefined;
      }
    };
  };
})();
