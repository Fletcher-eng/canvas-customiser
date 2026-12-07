/*
 * lazy.js: feature code that is not part of the always loaded core. The
 * service worker injects a module's files into a tab only when a page asks,
 * so pages without widgets pay nothing. The build reads MODULES as JSON, so
 * it stays a one line, double quoted literal.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});

  const MODULES = {"widgets": ["api/canvasApi.js", "widgets/util.js", "widgets/gridMath.js", "widgets/markdown.js", "widgets/styles.js", "widgets/registry.js", "widgets/looks.js", "widgets/visuals.js", "widgets/data.js", "widgets/types/clock.js", "widgets/types/notes.js", "widgets/types/countdown.js", "widgets/types/courseCards.js", "widgets/feedData.js", "widgets/progress.js", "widgets/types/todo.js", "grades/calc.js", "grades/data.js", "widgets/types/gpa.js", "widgets/types/whatIf.js", "widgets/types/gradeTrend.js", "widgets/types/agenda.js", "widgets/types/nextDue.js", "widgets/types/bookmarks.js", "widgets/types/focusTimer.js", "widgets/pets.js", "widgets/editMode.js", "widgets/layoutCheck.js", "widgets/overlay.js", "widgets/boot.js"], "dark": ["dark/remap.js", "dark/frames.js", "dark/boot.js"], "look": ["api/canvasApi.js", "widgets/util.js", "look/background.js", "look/fonts.js", "look/courseAccent.js", "look/boot.js"], "search": ["api/canvasApi.js", "widgets/util.js", "search/score.js", "search/sources.js", "search/ui.js", "search/boot.js"], "layout": ["widgets/util.js", "layout/backToTop.js"], "customise": ["widgets/util.js", "customise/panel.js"]};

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

  // Runs inside the tab when the browser gives no document id (Firefox), to
  // make sure the top frame is still the Canvas page that asked and that
  // the page's own integrity gate lets features run there. Without a
  // document id a reload looks the same as the page before, so the page
  // itself remembers which modules it already has.
  function stillThatPage(expectedUrl, name, w = globalThis) {
    try {
      const co = w.CO;
      const ok = w.location.href === expectedUrl && w.document.documentElement.dataset.coState === "on"
        && Boolean(co && co.integrity) && !co.integrity.current(w.document).suspended;
      if (!ok) return false;
      co.lazyHave = co.lazyHave || {};
      if (co.lazyHave[name]) return "have";
      co.lazyHave[name] = true;
      return true;
    } catch (_) {
      return false;
    }
  }

  // Bound to the document that asked, not the tab: a fast navigation to a
  // quiz page must never receive a module meant for the page before it.
  // The quiz route is checked too, in case Canvas reached it in page.
  async function inject(ext, { message, sender, settings, testHosts, injected }) {
    const name = message && message.module;
    if (!sender || !sender.tab || typeof sender.tab.id !== "number" || sender.frameId !== 0) throw new Error("Only a top frame tab may ask");
    if (typeof name !== "string" || !Object.prototype.hasOwnProperty.call(MODULES, name)) throw new Error("Unknown module");
    const docId = typeof sender.documentId === "string" && sender.documentId !== "" ? sender.documentId : null;
    let url;
    try {
      url = new URL(sender.url);
    } catch (_) {
      throw new Error("Bad page address");
    }
    if (CO.route.detect(url.pathname, CO.selectors.routes).neverTouch) throw new Error("Never on a quiz page");
    if (!hostOk(url.hostname, settings, testHosts)) throw new Error("Not a Canvas address");
    const key = name + ":" + docId;
    if (docId && injected.has(key)) return;
    if (injected.size > 500) injected.clear();
    if (docId) injected.add(key);
    try {
      const target = docId ? { tabId: sender.tab.id, documentIds: [docId] } : { tabId: sender.tab.id, frameIds: [0] };
      if (!docId) {
        const [answer] = (await ext.scripting.executeScript({ target, func: stillThatPage, args: [sender.url, name], world: "ISOLATED" })) || [];
        if (answer && answer.result === "have") return;
        if (!answer || answer.result !== true) throw new Error("The page changed before the module could load");
      }
      await ext.scripting.executeScript({
        target,
        files: MODULES[name],
        world: "ISOLATED",
      });
    } catch (err) {
      injected.delete(key);
      throw err;
    }
  }

  CO.lazy = { MODULES, hostOk, inject };
})();
