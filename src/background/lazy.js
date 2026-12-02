/*
 * lazy.js: feature code that is not part of the always loaded core. The
 * service worker injects a module's files into a tab only when a page asks,
 * so pages without widgets pay nothing. The build reads MODULES as JSON, so
 * it stays a one line, double quoted literal.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});

  const MODULES = {"widgets": ["api/canvasApi.js", "widgets/util.js", "widgets/markdown.js", "widgets/styles.js", "widgets/registry.js", "widgets/data.js", "widgets/types/clock.js", "widgets/types/notes.js", "widgets/types/countdown.js", "widgets/types/courseCards.js", "widgets/feedData.js", "widgets/types/todo.js", "grades/calc.js", "grades/data.js", "widgets/types/gpa.js", "widgets/types/whatIf.js", "widgets/types/gradeTrend.js", "widgets/types/agenda.js", "widgets/types/nextDue.js", "widgets/types/bookmarks.js", "widgets/pets.js", "widgets/editMode.js", "widgets/overlay.js", "widgets/boot.js"], "dark": ["dark/remap.js", "dark/frames.js", "dark/boot.js"], "look": ["look/background.js", "look/fonts.js", "look/boot.js"], "search": ["api/canvasApi.js", "search/score.js", "search/sources.js", "search/ui.js", "search/boot.js"], "layout": ["layout/backToTop.js"]};

  // The same host rule as the injector, checked again here because a message
  // can come from any tab our content scripts run in, including custom
  // domains the student later removed.
  function hostOk(hostname, settings, testHosts) {
    if (typeof hostname !== "string" || hostname === "") return false;
    if (CO.schema.isDefaultHost(hostname)) return true;
    if (Array.isArray(testHosts) && testHosts.includes(hostname)) return true;
    const domains = settings && Array.isArray(settings.domains) ? settings.domains : [];
    return domains.includes(hostname);
  }

  CO.lazy = { MODULES, hostOk };
})();
