/*
 * boot.js: the last file of the look module. The injector already decides
 * whether Easel may paint this page and records it in data-co-state, so the
 * look follows that mark and never makes its own host or quiz decision.
 */
(function () {
  const CO = globalThis.CO;
  CO.look = CO.look || {};
  if (CO.look.started) return;
  CO.look.started = true;

  function readSettings(raw) {
    const m = CO.schema.migrate(raw);
    return m.invalid || m.tooNew ? CO.schema.defaults() : CO.schema.validate(m.value).value;
  }

  async function start(doc, win) {
    if (win.top !== win) return;
    const ext = CO.ext;
    const K = CO.KEYS;
    const root = doc.documentElement;
    const got = (await ext.storage.local.get([K.settings, K.backgroundImage, K.fonts])) || {};
    let settings = readSettings(got[K.settings]);
    let image = got[K.backgroundImage];
    let fonts = got[K.fonts];
    let paused = false;
    let backdrop = null;
    const fontLoader = CO.fonts.createFontLoader({ doc });

    function allowed() {
      if (paused || root.dataset.coState !== "on") return false;
      return !CO.route.detect(win.location.pathname, CO.selectors.routes).neverTouch;
    }

    function sync() {
      const ok = allowed();
      if (ok) fontLoader.apply(settings.look.font, fonts);
      else fontLoader.clear();
      const bg = settings.look.background;
      const want = ok && bg.enabled && CO.look.validImage(image);
      if (want) {
        if (!backdrop) backdrop = CO.look.createBackdrop({ doc, win });
        root.setAttribute("data-co-look", "1");
        const draw = backdrop.update(image, bg);
        Promise.resolve(draw).catch(CO.guard(() => stop(), "backdrop"));
      } else {
        stop();
      }
    }

    function stop() {
      if (backdrop) backdrop.destroy();
      backdrop = null;
      root.removeAttribute("data-co-look");
    }

    new win.MutationObserver(CO.guard(sync, "look state")).observe(root, { attributes: true, attributeFilter: ["data-co-state"] });
    ext.storage.onChanged.addListener(CO.guard((changes, areaName) => {
      if (areaName !== "local") return;
      let relevant = false;
      if (changes[K.settings]) {
        settings = readSettings(changes[K.settings].newValue);
        relevant = true;
      }
      if (changes[K.backgroundImage]) {
        image = changes[K.backgroundImage].newValue;
        relevant = true;
      }
      if (changes[K.fonts]) {
        fonts = changes[K.fonts].newValue;
        relevant = true;
      }
      if (relevant) sync();
    }, "look storage"));
    doc.addEventListener("co:teardown", CO.guard(() => {
      paused = true;
      sync();
    }, "look teardown"));
    doc.addEventListener("co:resume", CO.guard(() => {
      paused = false;
      sync();
    }, "look resume"));
    sync();
  }

  CO.guard(start, "look")(document, window);
})();
