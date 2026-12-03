/*
 * customCssCheck.js: checks for saved and imported CSS snippets, and the
 * live rule count in the editor. Only the settings page needs these.
 */
(function () {
  const CO = globalThis.CO;
  const C = CO.customCss;
  const ID_RE = /^[a-z0-9]{8}$/;
  const MAX_ITEMS = 20;
  const MAX_CSS = 30000;
  const MAX_TOTAL = 120000;

  // "*" or a route id; never the quiz route, whatever a file says.
  function pageIds() {
    return CO.selectors.routes.filter((r) => !r.neverTouch).map((r) => r.id);
  }

  function validateList(raw, opts = {}) {
    const errors = [];
    const value = [];
    if (!Array.isArray(raw)) return { ok: false, errors: ["customCss"], value };
    const known = pageIds();
    let total = 0;
    raw.forEach((item, i) => {
      const where = "customCss[" + i + "]";
      if (!item || typeof item !== "object" || Array.isArray(item) || typeof item.id !== "string" || !ID_RE.test(item.id)) {
        errors.push(where);
        return;
      }
      if (value.some((x) => x.id === item.id)) {
        errors.push(where + ".id");
        return;
      }
      if (value.length >= MAX_ITEMS) {
        errors.push("customCss");
        return;
      }
      let bad = false;
      let name = typeof item.name === "string" ? item.name.replace(/[\u0000-\u001f\u007f]/g, "").trim() : "";
      if (!name) {
        name = "Snippet";
        bad = true;
      }
      const pages = [];
      for (const p of Array.isArray(item.pages) ? item.pages : []) {
        if ((p === "*" || known.includes(p)) && !pages.includes(p)) pages.push(p);
        else bad = true;
      }
      if (!Array.isArray(item.pages)) bad = true;
      let css = C.stripImports(typeof item.css === "string" ? item.css : "");
      if (typeof item.css !== "string") bad = true;
      if (css.length > MAX_CSS) {
        css = css.slice(0, MAX_CSS);
        bad = true;
      }
      if (total + css.length > MAX_TOTAL) {
        errors.push(where + ".css");
        return;
      }
      total += css.length;
      if (bad) errors.push(where);
      const enabled = item.enabled === true && !bad && opts.forceDisabled !== true;
      value.push({ id: item.id, name: name.slice(0, 40), enabled, pages, css });
    });
    return { ok: errors.length === 0, errors, value };
  }

  // A rough rule count for the editor: every "{" outside strings and
  // comments opens a rule or a block.
  function stats(css) {
    const s = String(css || "").replace(/\/\*[\s\S]*?(\*\/|$)/g, "");
    let rules = 0;
    let q = null;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) {
        if (c === "\\") i++;
        else if (c === q) q = null;
      } else if (c === '"' || c === "'") q = c;
      else if (c === "{") rules++;
    }
    return { rules, hasUrl: /url\(/i.test(s) };
  }

  Object.assign(C, { validateList, stats, pageIds, MAX_ITEMS, MAX_CSS, MAX_TOTAL, ID_RE });
})();
