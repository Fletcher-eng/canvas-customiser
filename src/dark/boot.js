/*
 * boot.js: the last file of the dark module. The injector decides whether
 * dark mode is on and marks it with data-co-dark on the html element; this
 * file only follows that mark, so there is one source of truth for dark.
 */
(function () {
  const CO = globalThis.CO;
  CO.dark = CO.dark || {};
  if (CO.dark.started) return;
  CO.dark.started = true;

  function readSettings(raw) {
    const m = CO.schema.migrate(raw);
    return m.invalid || m.tooNew ? CO.schema.defaults() : CO.schema.validate(m.value).value;
  }

  async function start(doc, win) {
    if (win.top !== win) return;
    const ext = CO.ext;
    const K = CO.KEYS;
    const root = doc.documentElement;
    const got = (await ext.storage.local.get([K.settings])) || {};
    let settings = readSettings(got[K.settings]);
    let paused = false;
    let remap = null;
    let frames = null;

    function darkOn() {
      if (paused || root.getAttribute("data-co-dark") !== "1") return false;
      return !CO.integrity.current(doc).suspended;
    }

    // The selector list the remap must leave alone. It changes with the
    // keep school colours switch, which restarts the remap below.
    function keepSelector() {
      if (!CO.themes.keepsSchool(settings)) return "";
      const els = CO.selectors.elements;
      return ["globalNav", "mobileHeader", "primaryButtons"].map((k) => els[k] && els[k].status !== "missing" ? els[k].css : "").filter(Boolean).join(", ");
    }

    function sync() {
      const on = darkOn();
      const wantRemap = on && settings.appearance.remap !== false;
      const keep = keepSelector();
      if (remap && remap.keep !== keep) {
        remap.stop();
        remap = null;
      }
      if (wantRemap && !remap) {
        remap = CO.dark.createRemap({ doc, win, keep });
        remap.start();
      } else if (!wantRemap && remap) {
        remap.stop();
        remap = null;
      }
      if (CO.dark.createFrames) {
        if (on && !frames) {
          frames = CO.dark.createFrames({ doc, win, settings });
          frames.start();
        } else if (!on && frames) {
          frames.stop();
          frames = null;
        } else if (frames) {
          frames.update(settings);
        }
      }
    }

    new win.MutationObserver(CO.guard(sync, "dark state")).observe(root, { attributes: true, attributeFilter: ["data-co-dark"] });
    ext.storage.onChanged.addListener(CO.guard((changes, areaName) => {
      if (areaName !== "local" || !changes[K.settings]) return;
      settings = readSettings(changes[K.settings].newValue);
      sync();
    }, "dark storage"));
    doc.addEventListener("co:teardown", CO.guard(() => {
      paused = true;
      sync();
    }, "dark teardown"));
    doc.addEventListener("co:resume", CO.guard(() => {
      paused = false;
      sync();
    }, "dark resume"));
    sync();
  }

  CO.guard(start, "dark")(document, window);
})();
