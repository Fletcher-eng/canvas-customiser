/*
 * backToTop.js: the lazy "layout" module. A small Back to top button that
 * appears once the page has scrolled a long way. It reads the scroll of
 * document.scrollingElement, which is a guess for Canvas: if Canvas scrolls
 * an inner element instead, the button simply never shows.
 */
(function () {
  const CO = globalThis.CO;
  if (!CO || CO.backToTop) return;

  const HOST_ID = "coBackToTopHost";
  const SHOW_AFTER = 600;
  const THROTTLE_MS = 100;
  const { css, important, adopt, make } = CO.wutil;
  const STYLE = [
    ":host{all:initial}",
    "button{position:fixed;left:12px;bottom:12px;font:13px/1.3 " + css.FONT + ";padding:6px 12px;"
      + "border-radius:16px;border:1px solid " + css.BORDER + ";background:" + css.SURFACE + ";color:" + css.TEXT + ";"
      + "box-shadow:0 1px 4px rgba(0,0,0,.2);cursor:pointer}",
    "button[hidden]{display:none}",
    "button:focus-visible{outline:2px solid " + css.ACCENT + ";outline-offset:2px}",
    "@media print{:host{display:none}}",
  ].join("\n");

  const readSettings = CO.schema.read;

  function create(doc, win) {
    let host = null;
    let button = null;
    let last = 0;
    let queued = null;

    function scroller() {
      return doc.scrollingElement || doc.documentElement;
    }

    function update() {
      queued = null;
      last = Date.now();
      // A tool frame may be a New Quiz whose host we cannot read, and the
      // quiz rule says hands off, so the button never sits over one.
      const tool = doc.querySelector(CO.selectors.frames.toolFrames.css);
      if (button) button.hidden = Boolean(tool) || scroller().scrollTop <= SHOW_AFTER;
    }

    // At most one check every 100 ms, plus one at the end of a burst.
    const onScroll = CO.guard(() => {
      if (queued) return;
      const wait = Math.max(0, THROTTLE_MS - (Date.now() - last));
      queued = win.setTimeout(CO.guard(update, "backToTop update"), wait);
    }, "backToTop scroll");

    function show() {
      if (host) return;
      host = doc.createElement("div");
      host.id = HOST_ID;
      host.style.cssText = important("position:fixed;left:0;bottom:0;width:0;height:0;z-index:999;display:block;margin:0;padding:0;border:0;");
      const root = CO.attachRoot(host);
      adopt(root, doc, STYLE);
      button = make(doc, "button", "", "Back to top", { type: "button", "aria-label": "Back to top" });
      button.hidden = true;
      button.addEventListener("click", CO.guard(() => {
        const reduce = win.matchMedia && win.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const behavior = reduce ? "auto" : "smooth";
        host.setAttribute("data-scroll", behavior);
        scroller().scrollTo({ top: 0, behavior });
        // The button hides at the top, so the focus moves to the page heading
        // instead of falling to the body.
        const top = doc.querySelector("#content h1") || doc.querySelector("h1") || doc.querySelector("[role=main]");
        if (top) {
          if (!top.hasAttribute("tabindex")) {
            top.setAttribute("tabindex", "-1");
            top.addEventListener("blur", () => top.removeAttribute("tabindex"), { once: true });
          }
          top.focus({ preventScroll: true });
        }
      }, "backToTop click"));
      root.appendChild(button);
      doc.documentElement.appendChild(host);
      win.addEventListener("scroll", onScroll, { passive: true });
      update();
    }

    function hide() {
      if (!host) return;
      win.removeEventListener("scroll", onScroll);
      if (queued) win.clearTimeout(queued);
      queued = null;
      host.remove();
      host = null;
      button = null;
    }

    return { show, hide, isShown: () => Boolean(host) };
  }

  const doc = document;
  const win = window;
  if (win.top !== win) return;
  const ctl = create(doc, win);

  function allowed(settings, safe) {
    return !CO.integrity.current(doc).suspended && !safe && doc.documentElement.dataset.coState === "on" && settings.layout.backToTop === true;
  }

  let settings = CO.schema.defaults();
  let safe = false;
  function sync() {
    if (allowed(settings, safe)) ctl.show();
    else ctl.hide();
  }

  CO.ext.storage.onChanged.addListener(CO.guard((changes, areaName) => {
    if (areaName !== "local") return;
    if (changes[CO.KEYS.settings]) settings = readSettings(changes[CO.KEYS.settings].newValue);
    if (changes[CO.KEYS.safeMode]) safe = changes[CO.KEYS.safeMode].newValue === true;
    if (changes[CO.KEYS.settings] || changes[CO.KEYS.safeMode]) sync();
  }, "backToTop storage"));
  doc.addEventListener("co:teardown", CO.guard(() => ctl.hide(), "backToTop teardown"));
  doc.addEventListener("co:resume", CO.guard(sync, "backToTop resume"));

  CO.backToTop = { create, sync };
  Promise.resolve(CO.ext.storage.local.get([CO.KEYS.settings, CO.KEYS.safeMode])).then((got) => {
    settings = readSettings(got && got[CO.KEYS.settings]);
    safe = Boolean(got && got[CO.KEYS.safeMode] === true);
    sync();
  }, () => {});
})();
