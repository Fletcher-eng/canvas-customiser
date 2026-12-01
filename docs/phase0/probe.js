/*
 * probe.js: a one off diagnostic for Phase 0. It is NOT part of the extension.
 *
 * How to use (about 5 minutes, on your own Canvas, logged in):
 *   1. Open the page you want to check (start with the dashboard).
 *   2. Open DevTools, Console tab.
 *   3. Paste the whole of selectors.draft.js, press Enter.
 *   4. Paste this whole file, press Enter.
 *   5. Copy the tables it prints and send them to me. Repeat on a course page and the grades page.
 *
 * It is read only. It looks at the DOM and makes two GET requests to your own Canvas.
 * It prints field NAMES and header names only, never your grades, names or course ids.
 */
(async () => {
  const S = globalThis.CO && globalThis.CO.selectors;
  if (!S) return console.error("Paste selectors.draft.js first.");

  console.log("Page path:", location.pathname);

  console.table(
    Object.entries(S.elements)
      .filter(([, e]) => e.css)
      .map(([key, e]) => ({ key, selector: e.css, found: document.querySelectorAll(e.css).length }))
  );

  // getPropertyValue works even when the stylesheet is cross origin, so no CORS trouble here.
  const cs = getComputedStyle(document.documentElement);
  console.table(
    Object.entries(S.brandVars).map(([key, v]) => ({
      key,
      name: v.name,
      value: cs.getPropertyValue(v.name).trim() || "(not set)",
    }))
  );

  // One request at a time, like the real client will do.
  async function peek(path) {
    const res = await fetch(path, {
      credentials: "same-origin",
      headers: { Accept: "application/json+canvas-string-ids" },
    });
    const text = await res.text();
    const hasPrefix = /^while\(1\);/.test(text);
    let shape = "not JSON";
    try {
      const json = JSON.parse(text.replace(/^while\(1\);/, ""));
      const first = Array.isArray(json) ? json[0] : json;
      shape = (Array.isArray(json) ? "array of " + json.length + "; " : "") +
        "keys: " + Object.keys(first || {}).join(", ");
      const enr = first && first.enrollments && first.enrollments[0];
      if (enr) shape += " | enrollment keys: " + Object.keys(enr).join(", ");
    } catch (e) {}
    return {
      path,
      status: res.status,
      hasWhile1Prefix: hasPrefix,
      rateRemaining: res.headers.get("X-Rate-Limit-Remaining"),
      requestCost: res.headers.get("X-Request-Cost"),
      linkRels: (res.headers.get("Link") || "")
        .split(",").map((s) => (s.match(/rel="([^"]+)"/) || [])[1]).filter(Boolean).join(" "),
      shape,
    };
  }

  const rows = [];
  rows.push(await peek("/api/v1/users/self/colors"));
  rows.push(await peek("/api/v1/courses?per_page=2&include[]=total_scores&enrollment_state=active"));
  console.table(rows);
})();
