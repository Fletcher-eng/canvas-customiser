/*
 * boot.js: the last file of the look module. The injector already decides
 * whether Easel may paint this page and records it in data-co-state, so the
 * look follows that mark and never makes its own host or quiz decision.
 * It also follows data-co-dark, so a course colour is worked out again for
 * the page colour of the new mode.
 */
(function () {
  const CO = globalThis.CO;
  CO.look = CO.look || {};
  if (CO.look.started) return;
  CO.look.started = true;

  const readSettings = CO.schema.read;

  async function start(doc, win) {
    if (win.top !== win) return;
    const ext = CO.ext;
    const K = CO.KEYS;
    const root = doc.documentElement;
    const got = (await ext.storage.local.get([K.settings, K.backgroundImage, K.fonts, K.profiles])) || {};
    let settings = readSettings(got[K.settings]);
    let image = got[K.backgroundImage];
    let fonts = got[K.fonts];
    let profiles = got[K.profiles];
    let paused = false;
    let backdrop = null;
    const fontLoader = CO.fonts.createFontLoader({ doc });
    const accent = CO.look.courseAccent;
    let custom = null;
    let token = 0;
    let health = null;

    function allowed() {
      if (paused || root.dataset.coState !== "on") return false;
      return !CO.integrity.current(doc).suspended;
    }

    function sync() {
      const ok = allowed();
      if (ok) fontLoader.apply(settings.look.font, fonts);
      else fontLoader.clear();
      CO.guard(syncAccent, "course colour")(ok);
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

    async function syncAccent(ok) {
      const mine = ++token;
      // A course mapped to a profile follows that profile's switches.
      const cid = ok ? accent.courseId(win.location.pathname) : null;
      const s = cid ? CO.profiles.effective(settings, profiles, cid) : settings;
      const id = s.appearance.courseAccent ? cid : null;
      // One colours call per page, never repeated, even after a failure.
      if (id) custom = custom || CO.api.colours().catch(() => null);
      const map = id && (await custom);
      // A newer sync (a route change, a switch flipped) wins over this one.
      if (mine !== token) return;
      accent.apply(doc, win, s, id, map);
      health = !id ? null : map && CO.colour.normalise(map["course_" + id]) ? "used" : "steady";
      await mergeHealth();
    }

    // Adds the line to a report for this page kind that has none yet, so
    // two tabs can never keep rewriting each other's report.
    async function mergeHealth() {
      const h = ((await ext.storage.local.get([K.health])) || {})[K.health];
      const route = CO.route.detect(win.location.pathname, CO.selectors.routes).id;
      if (health && h && h.routeId === route && !h.courseAccent) await ext.storage.local.set({ [K.health]: { ...h, courseAccent: health } });
    }

    function stop() {
      if (backdrop) backdrop.destroy();
      backdrop = null;
      root.removeAttribute("data-co-look");
    }

    new win.MutationObserver(CO.guard(sync, "look state")).observe(root, { attributes: true, attributeFilter: ["data-co-state", "data-co-dark"] });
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
      if (changes[K.profiles]) {
        profiles = changes[K.profiles].newValue;
        relevant = true;
      }
      // The page check writes its report late, so the course colour line is added again.
      if (changes[K.health]) CO.guard(mergeHealth, "course colour health")();
      if (relevant) sync();
    }, "look storage"));
    doc.addEventListener("co:teardown", CO.guard(() => {
      paused = true;
      sync();
    }, "look teardown"));
    // Moving to or from a course page in page adds or removes its colour.
    doc.addEventListener("co:route", CO.guard(sync, "look route"));
    doc.addEventListener("co:resume", CO.guard(() => {
      paused = false;
      sync();
    }, "look resume"));
    sync();
  }

  CO.guard(start, "look")(document, window);
})();
