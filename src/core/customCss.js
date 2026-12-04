/*
 * customCss.js: the student's own CSS snippets, as the injector needs them
 * at first paint. Nothing may make the page fetch a stylesheet through
 * Easel, so imports are removed here as well as when saving.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});
  const C = (CO.customCss = CO.customCss || {});

  // Comments go first, so "@im/**/port" cannot survive. An at rule whose
  // name is import, or is written with an escape (which could spell
  // import), is dropped up to its ";" or the end of its block.
  function stripImports(css) {
    if (typeof css !== "string") return "";
    const s = css.replace(/\/\*[\s\S]*?(\*\/|$)/g, "");
    let out = "";
    let i = 0;
    while (i < s.length) {
      const ch = s[i];
      if (ch === '"' || ch === "'") {
        let j = i + 1;
        while (j < s.length && s[j] !== ch && !/[\n\r\f]/.test(s[j])) j += s[j] === "\\" ? 2 : 1;
        out += s.slice(i, j + 1);
        i = j + 1;
        continue;
      }
      if (ch === "@") {
        const name = /^@[\w\\-]*/.exec(s.slice(i))[0];
        if (name.toLowerCase() === "@import" || name.includes("\\")) {
          let j = i + name.length;
          let depth = 0;
          let q = null;
          for (; j < s.length; j++) {
            const c = s[j];
            if (q) {
              if (c === "\\") j++;
              else if (c === q) q = null;
            } else if (c === '"' || c === "'") q = c;
            else if (c === "{") depth++;
            else if (c === "}") {
              if (--depth <= 0) break;
            } else if (c === ";" && depth === 0) break;
          }
          i = j + 1;
          continue;
        }
      }
      out += ch;
      i++;
    }
    return out;
  }

  // Stored snippets are read defensively, because storage can hold anything.
  function forRoute(list, routeId) {
    if (!Array.isArray(list) || routeId === "quizTake") return "";
    const parts = [];
    for (const s of list) {
      if (!s || s.enabled !== true || !Array.isArray(s.pages) || typeof s.css !== "string") continue;
      if (!s.pages.includes("*") && !s.pages.includes(routeId)) continue;
      const name = String(s.name || "").replace(/[^A-Za-z0-9 ]/g, "").trim().slice(0, 40);
      parts.push("/* " + name + " */\n" + stripImports(s.css));
    }
    return parts.join("\n");
  }

  C.stripImports = stripImports;
  C.forRoute = forRoute;
})();
