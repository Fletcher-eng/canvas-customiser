/*
 * boot.js: runs at document_idle, after the page has mostly loaded. It runs
 * the health check for the popup, then asks the service worker for feature
 * modules this page needs, so their code never loads on pages without them.
 */
(function () {
  const CO = globalThis.CO;
  if (!CO || !CO.ext || !CO.ext.storage || typeof document === "undefined") return;

  const asked = new Map();
  // Resolves to false instead of throwing, because a missing service worker
  // or a reloaded extension must never break the Canvas page.
  CO.lazyLoad = function lazyLoad(module) {
    if (!asked.has(module)) {
      const p = Promise.resolve()
        .then(() => CO.ext.runtime.sendMessage({ type: "lazy:load", module }))
        .then((r) => Boolean(r && r.ok), () => false);
      asked.set(module, p);
      p.then((ok) => { if (!ok) asked.delete(module); });
    }
    return asked.get(module);
  };

  function wantsWidgets(settings, routeId) {
    const w = settings.widgets;
    if (!w || !w.enabled) return false;
    if (routeId === "dashboard") return true;
    if (w.items.some((item) => item.showOn === "everywhere")) return true;
    return Boolean(settings.pet && settings.pet.enabled && settings.pet.showOn !== "dashboard");
  }

  const readSettings = CO.schema.read;

  // Back to top is on by default, so fetching it on every page would make
  // short pages pay for it. It is asked for only once the page has really
  // scrolled; the module keeps the 600 px rule itself after that.
  let scrollWatch = null;
  function waitForLongScroll() {
    if (scrollWatch) return;
    scrollWatch = CO.guard(() => {
      const el = document.scrollingElement || document.documentElement;
      if (el.scrollTop <= 600) return;
      window.removeEventListener("scroll", scrollWatch);
      CO.lazyLoad("layout").then((ok) => { if (!ok) scrollWatch = null; });
    }, "backToTop watch");
    window.addEventListener("scroll", scrollWatch, { passive: true });
    scrollWatch();
  }

  // Asks for the modules the current route wants. The route is read fresh
  // each time because Canvas can change pages in page without a reload.
  async function loadWanted() {
    const root = document.documentElement;
    const route = CO.route.detect(location.pathname, CO.selectors.routes);
    if (route.neverTouch || window.top !== window || CO.integrity.current(document).suspended) return;
    const got = (await CO.ext.storage.local.get([CO.KEYS.settings, CO.KEYS.safeMode])) || {};
    const settings = readSettings(got[CO.KEYS.settings]);
    const decision = CO.injector.decide({
      hostname: location.hostname, pathname: location.pathname, settings, safe: got[CO.KEYS.safeMode] === true,
    });
    if (!decision.apply || root.dataset.coState === "notCanvas") return;
    // The injector owns the dark decision and marks it; this only fetches
    // the code that follows the mark.
    if (root.getAttribute("data-co-dark") === "1" && CO.injector.wantsDarkModule(settings)) CO.lazyLoad("dark");
    if (CO.injector.wantsLookModule(settings, location.pathname)) CO.lazyLoad("look");
    if (settings.layout && settings.layout.backToTop) waitForLongScroll();
    if (settings.custom.jsEnabled && root.dataset.coState === "on") CO.lazyLoad("userScripts");
    if (root.dataset.coWidgets !== "on" && wantsWidgets(settings, route.id)) await CO.lazyLoad("widgets");
  }

  // Widgets can be switched on, or safe mode off, while the page is open,
  // and the page can move to the dashboard in page. Listening for both means
  // the module still arrives without a reload.
  function watchForWidgets() {
    CO.ext.storage.onChanged.addListener(CO.guard((changes, areaName) => {
      if (areaName !== "local" || !(changes[CO.KEYS.settings] || changes[CO.KEYS.safeMode])) return undefined;
      return loadWanted();
    }, "widgetWatch"));
    document.addEventListener("co:route", CO.guard(() => loadWanted(), "routeWatch"));
  }

  async function boot() {
    const ext = CO.ext;
    const K = CO.KEYS;
    const route = CO.route.detect(location.pathname, CO.selectors.routes);
    if (route.neverTouch || CO.integrity.current(document).suspended) return;
    const root = document.documentElement;
    if (root.dataset.coState === "notCanvas") return;

    const got = (await ext.storage.local.get([K.settings, K.safeMode])) || {};
    const settings = readSettings(got[K.settings]);
    // Only the top frame gets widgets; frames still get the health check.
    if (window.top === window) watchForWidgets();
    const decision = CO.injector.decide({
      hostname: location.hostname,
      pathname: location.pathname,
      settings,
      safe: got[K.safeMode] === true,
    });
    if (!decision.apply) return;

    // Widgets and dark mode need no Canvas markup, so they do not wait for
    // the health check, which can take six seconds when an element is missing.
    CO.guard(loadWanted, "loadWanted")();
    const ctx = { routeId: route.id, layoutId: CO.route.layout(document, CO.selectors) };
    const health = await CO.health.run(CO.selectors, ctx, document);
    await ext.storage.local.set({ [K.health]: { ts: Date.now(), ...health } });
  }

  // The popup's Customise Canvas, sent by the worker to this frame 0 page.
  // Quiz pages have no Easel, so nothing answers there.
  CO.ext.runtime.onMessage.addListener((m, sender, reply) => {
    if (!m || m.type !== "customise:open" || sender.tab || window.top !== window || CO.integrity.current(document).suspended) return;
    CO.lazyLoad("customise").then((ok) => reply({ ok: Boolean(ok && CO.customise.open()) }), () => reply({ ok: false }));
    return true;
  });

  CO.guard(boot, "boot")();
})();
