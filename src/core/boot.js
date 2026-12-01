/*
 * boot.js: runs at document_idle, after the page has mostly loaded. For now it
 * only runs the health check and saves the result for the popup. Later phases
 * start features from here, each one gated by that result.
 */
(function () {
  const CO = globalThis.CO;
  if (!CO || !CO.ext || !CO.ext.storage || typeof document === "undefined") return;

  async function boot() {
    const ext = CO.ext;
    const K = CO.KEYS;
    const route = CO.route.detect(location.pathname, CO.selectors.routes);
    if (route.neverTouch) return;
    const root = document.documentElement;
    if (root.dataset.coState === "notCanvas") return;

    const got = (await ext.storage.local.get([K.settings, K.safeMode])) || {};
    const m = CO.schema.migrate(got[K.settings]);
    const settings = m.invalid || m.tooNew ? CO.schema.defaults() : CO.schema.validate(m.value).value;
    const decision = CO.injector.decide({
      hostname: location.hostname,
      pathname: location.pathname,
      settings,
      safe: got[K.safeMode] === true,
    });
    if (!decision.apply) return;

    const ctx = { routeId: route.id, layoutId: CO.route.layout(document, CO.selectors) };
    const health = await CO.health.run(CO.selectors, ctx, document);
    await ext.storage.local.set({ [K.health]: { ts: Date.now(), ...health } });
  }

  CO.guard(boot, "boot")();
})();
