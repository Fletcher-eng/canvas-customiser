/*
 * boot.js: the last file of the widgets module. It decides whether widgets
 * may run on this page, builds the overlay, and tears it all down at once
 * when safe mode turns on or widgets are switched off.
 */
(function () {
  const CO = globalThis.CO;
  const W = CO.widgets;
  if (W.start) return;

  function readSettings(raw) {
    const m = CO.schema.migrate(raw);
    return m.invalid || m.tooNew ? CO.schema.defaults() : CO.schema.validate(m.value).value;
  }

  async function start(env) {
    const { doc, win } = env;
    if (win.top !== win || W.started) return;
    const rootEl = doc.documentElement;
    if (rootEl.dataset.coState !== "on") return;
    W.started = true;

    const ext = CO.ext;
    const K = CO.KEYS;
    const store = CO.getStore();
    W.data = W.data || W.createDataStore(ext.storage.local);
    const got = (await ext.storage.local.get([K.settings, K.safeMode])) || {};
    let settings = readSettings(got[K.settings]);
    let safe = got[K.safeMode] === true;
    await store.load();
    await W.data.load();

    let overlay = null;
    let pet = null;

    function allowed() {
      const route = CO.route.detect(win.location.pathname, CO.selectors.routes);
      return settings.widgets.enabled && !safe && !route.neverTouch && rootEl.dataset.coState !== "notCanvas";
    }

    function syncPet() {
      const want = overlay && CO.pets && W.petShows(settings.pet, overlay.routeId());
      if (pet && (!want || pet.settingsSig !== JSON.stringify(settings.pet))) {
        pet.stop();
        pet = null;
      }
      if (want && !pet) {
        pet = CO.pets.start(overlay.root, settings, { doc, win });
        pet.settingsSig = JSON.stringify(settings.pet);
      }
    }

    // Only grades are marked inside widgets, so the grade switch decides.
    function syncPrivacy() {
      const p = settings.privacy;
      const on = Boolean(p && p.enabled && p.blurGrades);
      if (on) overlay.host.setAttribute("data-privacy", "1");
      else overlay.host.removeAttribute("data-privacy");
      CO.wutil.setPrivacy(overlay.root, on);
    }

    function teardown() {
      if (pet) pet.stop();
      pet = null;
      if (overlay) overlay.destroy();
      overlay = null;
      delete rootEl.dataset.coWidgets;
    }

    function sync() {
      if (!allowed()) {
        teardown();
        return;
      }
      if (!overlay) {
        overlay = W.createOverlay({ doc, win, store, data: W.data, settings, onRoute: () => sync() });
        rootEl.dataset.coWidgets = "on";
      } else {
        overlay.update(settings);
      }
      syncPrivacy();
      syncPet();
    }

    ext.storage.onChanged.addListener(CO.guard((changes, areaName) => {
      if (areaName !== "local") return;
      if (changes[K.widgetData]) W.data.applyExternal(changes[K.widgetData].newValue);
      let relevant = false;
      if (changes[K.settings]) {
        settings = readSettings(changes[K.settings].newValue);
        relevant = true;
      }
      if (changes[K.safeMode]) {
        safe = changes[K.safeMode].newValue === true;
        relevant = true;
      }
      if (relevant) sync();
    }, "widgets storage"));

    ext.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (!message || message.type !== "widgets:edit" || !sender || sender.id !== ext.runtime.id) return false;
      const ok = Boolean(overlay && W.edit);
      if (ok) CO.guard(() => W.edit.toggle(), "widgets edit")();
      sendResponse({ ok });
      return false;
    });

    // The injector says when the page moves in page into or out of a quiz.
    // The overlay's own route poll dies with the overlay, so resume is the
    // only way widgets come back after a quiz visit.
    doc.addEventListener("co:teardown", CO.guard(() => {
      W.data.flush().catch(() => {});
      teardown();
    }, "widgets teardown"));
    doc.addEventListener("co:resume", CO.guard(() => sync(), "widgets resume"));

    // Typed note text must reach storage before the page goes away.
    win.addEventListener("pagehide", () => { W.data.flush().catch(() => {}); });

    sync();
  }

  W.start = start;
  CO.guard(start, "widgets")({ doc: document, win: window });
})();
