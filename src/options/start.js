/*
 * start.js: loads the settings page's scripts, in order.
 *
 * The page ships under two names. options.html is the settings page as its
 * own tab or window; it is not web accessible, so no website can open or
 * frame it. embed.html is the same file, written by the build, and the only
 * page Canvas may load: it is the in page Customise panel. Anyone can try
 * to load that name, so it stays blank and loads nothing (no settings are
 * read, no control exists to click) unless it is inside a frame and the
 * service worker accepts the one use nonce in its address, made for this
 * very tab moments ago. Opened at the top of a window, or with a bad or
 * used nonce, it stays blank for good.
 */
(function () {
  const CO = globalThis.CO;
  const SCRIPTS = [
    "../core/colour.js",
    "../config/selectors.js",
    "../core/tokens.js",
    "galleryThemes.js",
    "../core/darkPresets.js",
    "../core/schedule.js",
    "../core/gradient.js",
    "../core/keys.js",
    "../config/schema.js",
    "../core/themes.js",
    "../core/themeLib.js",
    "gallery.js",
    "themeMaker.js",
    "../core/storage.js",
    "../core/profiles.js",
    "profileStore.js",
    "../core/safeMode.js",
    "../background/domains.js",
    "../core/palette.js",
    "../core/netlog.js",
    "options.js",
    "shareCodes.js",
    "themesPanel.js",
    "miniPage.js",
    "galleryPanel.js",
    "makerPanel.js",
    "../look/background.js",
    "../look/fonts.js",
    "fontCss.js",
    "../look/courseAccent.js",
    "fontsFetch.js",
    "lookPanel.js",
    "patterns.js",
    "patternsPanel.js",
    "netlogPanel.js",
    "../grades/data.js",
    "gradesPanel.js",
    "../widgets/util.js",
    "../background/feeds.js",
    "feedsPanel.js",
    "layoutPanel.js",
    "../widgets/registry.js",
    "../widgets/visuals.js",
    "../widgets/styles.js",
    "../widgets/looks.js",
    "lookFiles.js",
    "../widgets/progress.js",
    "widgetLookPanel.js",
    "../core/customCss.js",
    "customCssCheck.js",
    "editors.js",
    "../background/userScripts.js",
    "jsPanel.js",
    "profilesPanel.js",
    "coursePictures.js",
    "courseMapPanel.js",
    "resetPanel.js",
    "quickSetup.js",
    "embed.js",
  ];

  // These only drive data-full-only sections, which the panel's page does
  // not have (the build leaves them out), so the panel never loads them.
  const FULL_ONLY = ["netlogPanel.js", "feedsPanel.js", "editors.js", "jsPanel.js", "resetPanel.js"];

  function load() {
    for (const src of SCRIPTS) {
      if (CO.embed && FULL_ONLY.includes(src)) continue;
      const s = document.createElement("script");
      s.src = src;
      // Dynamic scripts run as soon as they arrive unless told otherwise;
      // the page needs them in this order, like plain script tags.
      s.async = false;
      document.body.appendChild(s);
    }
  }

  let framed = true;
  try {
    framed = window.top !== window;
  } catch (_) {
    framed = true;
  }
  const panel = /\/embed\.html$/.test(location.pathname);
  if (!panel && !framed) {
    load();
    return;
  }

  const root = document.documentElement;
  root.style.display = "none";
  // The settings page is never framed, and the panel never stands alone.
  if (!panel || !framed) return;
  const nonce = new URLSearchParams(location.search).get("nonce");
  if (!nonce || !CO || !CO.ext || !CO.ext.runtime) return;
  // Who framed this page, as Chrome saw it, so the worker can check the
  // frame sits right inside the Canvas page the nonce was made for.
  // Firefox has no ancestorOrigins and sends null.
  const ancestors = location.ancestorOrigins ? Array.from(location.ancestorOrigins) : null;
  Promise.resolve(CO.ext.runtime.sendMessage({ type: "customise:claim", nonce, ancestors })).then((r) => {
    if (!r || r.ok !== true || typeof r.parentOrigin !== "string") return;
    CO.embed = Object.freeze({ parentOrigin: r.parentOrigin });
    root.classList.add("embed");
    root.style.display = "";
    load();
  }, () => {});
})();
