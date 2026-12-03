/*
 * userScripts.js: the student's own scripts, run only by the browser's
 * userScripts API in its USER_SCRIPT world. Easel never evaluates the code
 * itself. Nothing is registered for the browser to run on its own: the
 * page's content script asks once the integrity gate is open, and only then
 * is the code sent to that one document with userScripts.execute. So code
 * that steps outside its wrapper still never reaches a quiz or tool page.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});
  const PREFIX = "coUser:";
  const ID_RE = /^[a-z0-9]{8}$/;
  const MAX_SCRIPTS = 10;
  const MAX_CODE = 60000;
  const MAX_ERRORS = 30;
  const MAX_MESSAGE = 300;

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
    // execute arrived in Chrome 135; without it code would have to guard
    // itself, which the author's own code can break out of.
    if (typeof us.execute !== "function") return { state: "unsupported", chromeMajor: major };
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
      // The injector's mark already folds in safe mode, the off switch, the
      // host and the integrity gate.
      "  if (document.documentElement.dataset.coState !== \"on\") return;",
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
      "        var h = \"\";",
      "        try { h = new URL(String(easelFrames[i].getAttribute(\"src\") || \"\"), location.href).hostname.toLowerCase(); } catch (e) {}",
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
      // Easel cannot stop a running script, so a script that keeps timers or
      // boxes is told when the page turns into a quiz or safe mode turns on.
      "  var easel = { onSuspend: function (fn) { document.addEventListener(\"co:teardown\", function () { try { fn(); } catch (e) { easelReport(e); } }); } };",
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

  async function ours(us) {
    const list = (await us.getScripts()) || [];
    return list.map((r) => r.id).filter((id) => typeof id === "string" && id.startsWith(PREFIX));
  }

  // Removes scripts an older Easel registered; nothing new is registered.
  async function sync(ext, deps) {
    const avail = await availability(ext, deps.userAgent);
    const us = api(ext);
    let existing = [];
    try {
      existing = us ? await ours(us) : [];
      if (existing.length) await us.unregister({ ids: existing });
    } catch (_) {
      existing = [];
    }
    return { registered: 0, removed: existing.length, state: avail.state };
  }

  // Messaging arrived after the API itself, so an older browser that does
  // not know the option still gets a world, without error reports.
  async function configure(us) {
    try {
      await us.configureWorld({ messaging: true });
    } catch (_) {
      await us.configureWorld({});
    }
  }

  // Called when a page's content script says its gate is open. The page is
  // checked again here, and the code goes to that document only.
  async function runFor(ext, { sender, settings, area, userAgent, done, testHosts }) {
    if (!sender || !sender.tab || typeof sender.tab.id !== "number" || sender.frameId !== 0) throw new Error("Only a top frame tab may ask");
    const docId = sender.documentId;
    if (typeof docId !== "string" || docId === "") throw new Error("No document id");
    const url = new URL(sender.url);
    const route = CO.route.detect(url.pathname, CO.selectors.routes);
    if (route.neverTouch) throw new Error("Never on a quiz page");
    if (!CO.lazy.hostOk(url.hostname, settings, testHosts)) throw new Error("Not a Canvas address");
    const got = (await area.get([CO.KEYS.safeMode, CO.KEYS.userScriptsData])) || {};
    if (settings.custom.jsEnabled !== true || got[CO.KEYS.safeMode] === true) return { ran: 0 };
    if ((await availability(ext, userAgent)).state !== "ready") return { ran: 0 };
    if (done.has(docId)) return { ran: 0 };
    if (done.size > 500) done.clear();
    done.add(docId);
    const us = api(ext);
    const quiz = CO.selectors.routes.find((r) => r.neverTouch).test;
    const wanted = validateScripts(got[CO.KEYS.userScriptsData] || []).value
      .filter((s) => s.enabled && s.code.trim() !== "" && (s.pages.includes("*") || s.pages.includes(route.id)));
    if (wanted.length) await configure(us);
    for (const s of wanted) {
      await us.execute({
        target: { tabId: sender.tab.id, documentIds: [docId] },
        js: [{ code: wrap(s, quiz, pagesToRegex(s.pages, CO.selectors.routes)) }],
        world: "USER_SCRIPT",
      });
    }
    return { ran: wanted.length };
  }

  async function recordError(area, { id, message }, now = () => Date.now()) {
    if (typeof id !== "string" || !ID_RE.test(id) || typeof message !== "string") return false;
    const got = (await area.get([CO.KEYS.userScriptErrors])) || {};
    const list = Array.isArray(got[CO.KEYS.userScriptErrors]) ? got[CO.KEYS.userScriptErrors] : [];
    list.unshift({ id, t: now(), message: message.slice(0, MAX_MESSAGE) });
    await area.set({ [CO.KEYS.userScriptErrors]: list.slice(0, MAX_ERRORS) });
    return true;
  }

  CO.userScripts = { availability, pagesToRegex, wrap, validateScripts, sync, runFor, recordError, chromeMajor, PREFIX, MAX_SCRIPTS, MAX_CODE, ID_RE };
})();
