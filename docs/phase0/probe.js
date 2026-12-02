/*
 * probe.js: a one off diagnostic for Phase 0. It is NOT part of the extension.
 * Do not use this file directly. Use probeAll.js, which is selectors.draft.js plus this file.
 *
 * It is read only. It looks at the page and makes three GET requests to your own Canvas.
 * It reports field NAMES only. It never reports your grades, names, course ids or school address.
 */
(async () => {
  const S = globalThis.CO && globalThis.CO.selectors;
  if (!S) return console.error("The selector list was not pasted first.");

  // Report which kind of page this is, not the address itself.
  const route = (S.routes.find((r) => new RegExp(r.test).test(location.pathname)) || {}).id || "unknown";
  // The shape of the address only: ids masked, cut after three parts, never the school domain.
  const parts = location.pathname.replace(/\d{3,}/g, "N").split("/").filter(Boolean);
  const path = "/" + parts.slice(0, 3).join("/") + (parts.length > 3 ? "/..." : "");

  const elements = Object.entries(S.elements)
    .filter(([, e]) => e.css)
    .map(([key, e]) => ({ key, selector: e.css, found: document.querySelectorAll(e.css).length }));

  // getPropertyValue works even when the stylesheet is cross origin, so no CORS trouble here.
  const cs = getComputedStyle(document.documentElement);
  const brand = Object.entries(S.brandVars).map(([key, v]) => ({
    key,
    name: v.name,
    value: cs.getPropertyValue(v.name).trim() || "(not set)",
  }));

  // One request at a time, like the real client will do.
  async function peek(path) {
    try {
      const res = await fetch(path, {
        credentials: "same-origin",
        headers: { Accept: "application/json+canvas-string-ids" },
      });
      const text = await res.text();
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
        path: path.split("?")[0],
        status: res.status,
        hasWhile1Prefix: /^while\(1\);/.test(text),
        rateRemaining: res.headers.get("X-Rate-Limit-Remaining"),
        requestCost: res.headers.get("X-Request-Cost"),
        linkRels: (res.headers.get("Link") || "")
          .split(",").map((s) => (s.match(/rel="([^"]+)"/) || [])[1]).filter(Boolean).join(" "),
        shape,
      };
    } catch (err) {
      return { path: path.split("?")[0], error: String(err) };
    }
  }

  // The planner item shape is not confirmed yet. This lists field NAMES of
  // the first item and of its nested parts, never their values.
  async function plannerShape() {
    try {
      const res = await fetch("/api/v1/planner/items?per_page=2", {
        credentials: "same-origin",
        headers: { Accept: "application/json+canvas-string-ids" },
      });
      const json = JSON.parse((await res.text()).replace(/^while\(1\);/, ""));
      const first = Array.isArray(json) ? json[0] : null;
      const keysOf = (v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.keys(v).join(", ") : typeof v);
      return {
        path: "/api/v1/planner/items",
        status: res.status,
        count: Array.isArray(json) ? json.length : "not a list",
        item: keysOf(first),
        plannable: first ? keysOf(first.plannable) : "",
        submissions: first ? keysOf(first.submissions) : "",
        planner_override: first ? keysOf(first.planner_override) : "",
      };
    } catch (err) {
      return { path: "/api/v1/planner/items", error: String(err) };
    }
  }

  const api = [];
  api.push(await peek("/api/v1/users/self/colors"));
  api.push(await peek("/api/v1/courses?per_page=2&include[]=total_scores&enrollment_state=active"));
  const planner = await plannerShape();

  console.table(elements);
  console.table(brand);
  console.table(api);
  console.table([planner]);

  const report = JSON.stringify({ route, path, day: new Date().toISOString().slice(0, 10), elements, brand, api, planner });
  // copy() is a DevTools helper. If it is missing, print the text so it can be copied by hand.
  if (typeof copy === "function") {
    copy(report);
    console.log("DONE. The report is copied. Paste it into the chat with Ctrl+V (Cmd+V on Mac).");
  } else {
    console.log(report);
    console.log("DONE. Copy the long line above and paste it into the chat.");
  }
})();
