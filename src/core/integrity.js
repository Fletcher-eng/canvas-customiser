/*
 * integrity.js: the one answer to "may Easel touch this page". New Quizzes
 * and other tools run in a frame on an ordinary course address, and often
 * start as about:blank, so the address alone cannot tell. Every feature asks
 * here and does nothing while the page is suspended.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});
  const NONE = Object.freeze({ suspended: false, reason: null });

  function pathOf(doc) {
    try {
      return doc && doc.location && typeof doc.location.pathname === "string" ? doc.location.pathname : "";
    } catch (_) {
      return "";
    }
  }

  function isCoursePage(doc, routeId, selectors) {
    const S = selectors || CO.selectors;
    const ids = (S.integrity && S.integrity.courseRoutes) || [];
    if (ids.includes(routeId)) return true;
    const test = S.integrity && S.integrity.coursePath;
    return typeof test === "string" && new RegExp(test).test(pathOf(doc));
  }

  function matches(el, css) {
    try {
      return typeof el.matches === "function" && el.matches(css);
    } catch (_) {
      return false;
    }
  }

  // A src that cannot be read as an address has no host, so it is not a
  // quiz host; the launch frame rule still catches it.
  function frameHost(frame, doc) {
    const src = typeof frame.getAttribute === "function" ? frame.getAttribute("src") : null;
    if (typeof src !== "string" || src === "") return "";
    try {
      const base = doc && doc.location && doc.location.href ? doc.location.href : "https://invalid.invalid/";
      return new URL(src, base).hostname.toLowerCase();
    } catch (_) {
      return "";
    }
  }

  function pageState(doc, routeId, selectors) {
    const S = selectors || CO.selectors;
    const route = (S.routes || []).find((r) => r.id === routeId);
    if (route && route.neverTouch) return { suspended: true, reason: "quizRoute" };
    if (!doc || typeof doc.querySelectorAll !== "function" || !isCoursePage(doc, routeId, S)) return { ...NONE };
    let frames = [];
    try {
      frames = doc.querySelectorAll("iframe");
    } catch (_) {
      return { ...NONE };
    }
    const quizParts = (S.frames && S.frames.neverTouchFrameHosts && S.frames.neverTouchFrameHosts.hosts) || ["quiz"];
    const launch = S.elements.toolLaunchFrames && S.elements.toolLaunchFrames.css;
    let tool = false;
    for (const f of frames) {
      const host = frameHost(f, doc);
      if (host && quizParts.some((p) => host.includes(p))) return { suspended: true, reason: "quizFrame" };
      if (!tool && launch && matches(f, launch)) tool = true;
    }
    return tool ? { suspended: true, reason: "toolFrame" } : { ...NONE };
  }

  // The same answer for the page a feature is running in right now.
  function current(doc) {
    const id = CO.route.detect(pathOf(doc), CO.selectors.routes).id;
    return pageState(doc, id, CO.selectors);
  }

  CO.integrity = { pageState, isCoursePage, current };
})();
