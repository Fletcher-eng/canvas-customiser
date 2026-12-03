/*
 * userScripts.js: the student's own scripts, run only by the browser's
 * userScripts API in its USER_SCRIPT world. Easel never evaluates the code
 * itself; it wraps it with a route guard and an error reporter and hands
 * the text to the browser. Only the service worker registers scripts.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});
  const PREFIX = "coUser:";
  const ID_RE = /^[a-z0-9]{8}$/;
  const MAX_SCRIPTS = 10;
  const MAX_CODE = 60000;
  const MAX_ERRORS = 30;
  const MAX_MESSAGE = 300;
  const DEFAULT_MATCHES = ["https://*.instructure.com/*"];
  const EXCLUDE = ["https://*/courses/*/quizzes/*/take*"];
  // Only the test build pages are plain http, on this one address.
  const TEST_MATCH = "http://127.0.0.1/*";
  const TEST_EXCLUDE = "http://127.0.0.1/courses/*/quizzes/*/take*";

  function chromeMajor(userAgent) {
    const m = /(?:Chrome|Chromium)\/(\d+)/.exec(String(userAgent || ""));
    return m ? Number(m[1]) : null;
  }

  // Reading ext.userScripts can itself throw in older Chrome without
  // developer mode, so every touch of it is wrapped.
  function api(ext) {
    try {
      return ext.userScripts || null;
    } catch (_) {
      return null;
    }
  }

  async function availability(ext, userAgent) {
    const major = chromeMajor(userAgent);
    const us = api(ext);
    let defined = true;
    try {
      defined = ext.userScripts !== undefined;
    } catch (_) {
      defined = true;
    }
    if (!defined && (major === null || major < 120)) return { state: "unsupported", chromeMajor: major };
    let granted = false;
    try {
      granted = Boolean(await ext.permissions.contains({ permissions: ["userScripts"] }));
    } catch (_) {
      granted = false;
    }
    if (!granted) return { state: "noPermission", chromeMajor: major };
    if (!us) return { state: "switchOff", chromeMajor: major };
    try {
      await us.getScripts();
    } catch (_) {
      return { state: "switchOff", chromeMajor: major };
    }
    return { state: "ready", chromeMajor: major };
  }

  function pagesToRegex(pages, routes) {
    if (!Array.isArray(pages) || pages.includes("*")) return null;
    return (routes || []).filter((r) => !r.neverTouch && pages.includes(r.id)).map((r) => r.test);
  }

  function cleanName(name) {
    return String(name || "").replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ").slice(0, 40);
  }

  // Every value is embedded with JSON.stringify. The author's code goes in
  // after a new line, and is followed by one, so a trailing // comment
  // cannot swallow the closing code.
  function wrap(script, quizPattern, pageRegexes, selectors) {
    const S = selectors || CO.selectors;
    const coursePath = (S.integrity && S.integrity.coursePath) || "^/courses/[^/]+(/|$)";
    const toolCss = (S.elements.toolLaunchFrames && S.elements.toolLaunchFrames.css) || "iframe#tool_content";
    const quizParts = (S.frames && S.frames.neverTouchFrameHosts && S.frames.neverTouchFrameHosts.hosts) || ["quiz"];
    const lines = [
      "// Easel custom script: " + cleanName(script && script.name),
      "(function () {",
      "  var easelId = " + JSON.stringify(String(script && script.id)) + ";",
      "  var easelPath = String(location.pathname);",
      "  if (new RegExp(" + JSON.stringify(String(quizPattern)) + ").test(easelPath)) return;",
    ];
    if (pageRegexes !== null && pageRegexes !== undefined) {
      lines.push("  var easelPages = " + JSON.stringify(pageRegexes.map(String)) + ";",
        "  if (!easelPages.some(function (p) { return new RegExp(p).test(easelPath); })) return;");
    }
    lines.push(
      "  if (new RegExp(" + JSON.stringify(coursePath) + ").test(easelPath)) {",
      "    try {",
      "      if (document.querySelector(" + JSON.stringify(toolCss) + ")) return;",
      "      var easelParts = " + JSON.stringify(quizParts) + ";",
      "      var easelFrames = document.querySelectorAll(\"iframe\");",
      "      for (var i = 0; i < easelFrames.length; i++) {",
      "        var m = /^[a-z][a-z0-9+.-]*:\\/\\/([^\\/?#]*)/i.exec(String(easelFrames[i].getAttribute(\"src\") || \"\"));",
      "        var h = m ? m[1].toLowerCase() : \"\";",
      "        if (h && easelParts.some(function (p) { return h.indexOf(p) >= 0; })) return;",
      "      }",
      "    } catch (e) { return; }",
      "  }",
      "  function easelReport(e) {",
      "    try {",
      "      var msg = String(e && e.message ? e.message : e).slice(0, " + MAX_MESSAGE + ");",
      "      (typeof browser !== \"undefined\" ? browser : chrome).runtime.sendMessage({ type: \"userScript:error\", id: easelId, message: msg });",
      "    } catch (_) {}",
      "  }",
      "  try {",
      String((script && script.code) || ""),
      "  } catch (e) { easelReport(e); }",
      "})();",
      "");
    return lines.join("\n");
  }

  function validateScripts(raw, opts = {}) {
    const errors = [];
    const value = [];
    if (!Array.isArray(raw)) return { ok: false, errors: ["userScriptsData"], value };
    const known = CO.selectors.routes.filter((r) => !r.neverTouch).map((r) => r.id);
    raw.forEach((item, i) => {
      const where = "userScriptsData[" + i + "]";
      if (!item || typeof item !== "object" || Array.isArray(item) || typeof item.id !== "string" || !ID_RE.test(item.id)
        || value.some((x) => x.id === item.id)) {
        errors.push(where);
        return;
      }
      if (value.length >= MAX_SCRIPTS) {
        errors.push("userScriptsData");
        return;
      }
      let bad = typeof item.code !== "string" || !Array.isArray(item.pages);
      const name = typeof item.name === "string" ? item.name.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 40) : "";
      const pages = [];
      for (const p of Array.isArray(item.pages) ? item.pages : []) {
        if ((p === "*" || known.includes(p)) && !pages.includes(p)) pages.push(p);
        else bad = true;
      }
      let code = typeof item.code === "string" ? item.code : "";
      if (code.length > MAX_CODE) {
        code = code.slice(0, MAX_CODE);
        bad = true;
      }
      if (bad) errors.push(where);
      value.push({ id: item.id, name: name || "Script", enabled: item.enabled === true && !bad && opts.forceDisabled !== true, pages, code });
    });
    return { ok: errors.length === 0, errors, value };
  }

  // Only the test build defines testHosts.
  function testBuild() {
    return Array.isArray(CO.testHosts) && CO.testHosts.includes("127.0.0.1");
  }

  function matchesFor(settings) {
    const out = DEFAULT_MATCHES.slice();
    for (const d of (settings && settings.domains) || []) if (CO.schema.parseHost(d).ok) out.push("https://" + d + "/*");
    if (testBuild()) out.push(TEST_MATCH);
    return out;
  }

  async function ours(us) {
    const list = (await us.getScripts()) || [];
    return list.map((r) => r.id).filter((id) => typeof id === "string" && id.startsWith(PREFIX));
  }

  async function sync(ext, deps) {
    const { settings } = await deps.store.load();
    const got = (await deps.area.get([CO.KEYS.safeMode, CO.KEYS.userScriptsData])) || {};
    const avail = await availability(ext, deps.userAgent);
    const us = api(ext);
    const existing = avail.state === "ready" ? await ours(us) : [];
    const on = avail.state === "ready" && settings.custom.jsEnabled === true && got[CO.KEYS.safeMode] !== true;
    if (!on) {
      if (existing.length) await us.unregister({ ids: existing });
      return { registered: 0, removed: existing.length, state: avail.state };
    }
    await us.configureWorld({ messaging: true });
    const quiz = CO.selectors.routes.find((r) => r.neverTouch).test;
    const wanted = validateScripts(got[CO.KEYS.userScriptsData] || []).value.filter((s) => s.enabled && s.code.trim() !== "");
    const matches = matchesFor(settings);
    const regs = wanted.map((s) => ({
      id: PREFIX + s.id,
      matches,
      excludeMatches: testBuild() ? [...EXCLUDE, TEST_EXCLUDE] : EXCLUDE.slice(),
      js: [{ code: wrap(s, quiz, pagesToRegex(s.pages, CO.selectors.routes)) }],
      runAt: "document_idle",
      world: "USER_SCRIPT",
    }));
    // Replacing every one of ours keeps the code, pages and hosts current.
    if (existing.length) await us.unregister({ ids: existing });
    if (regs.length) await us.register(regs);
    const keep = new Set(regs.map((r) => r.id));
    return { registered: regs.length, removed: existing.filter((id) => !keep.has(id)).length, state: avail.state };
  }

  async function recordError(area, { id, message }, now = () => Date.now()) {
    if (typeof id !== "string" || !ID_RE.test(id) || typeof message !== "string") return false;
    const got = (await area.get([CO.KEYS.userScriptErrors])) || {};
    const list = Array.isArray(got[CO.KEYS.userScriptErrors]) ? got[CO.KEYS.userScriptErrors] : [];
    list.unshift({ id, t: now(), message: message.slice(0, MAX_MESSAGE) });
    await area.set({ [CO.KEYS.userScriptErrors]: list.slice(0, MAX_ERRORS) });
    return true;
  }

  CO.userScripts = { availability, pagesToRegex, wrap, validateScripts, sync, recordError, chromeMajor, PREFIX, MAX_SCRIPTS, MAX_CODE, ID_RE };
})();
