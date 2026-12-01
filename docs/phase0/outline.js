/*
 * outline.js: a one off, privacy safe sketch of a page's structure. NOT part of the extension.
 * Paste the whole file into the console (or a Snippet) on the page you want to sketch.
 *
 * It records only tag names, ids, class names, data-testid and role.
 * It records NO text, links, images, aria labels or form values.
 * Runs of three or more digits are replaced with N, so course ids never appear.
 * Repeated siblings (like 12 identical cards) are folded into one line with a count.
 * Generated class names like css-1yv5rps-view become css*-view, because the hash changes every build.
 */
(() => {
  const MAX_DEPTH = 30;
  const MAX_LINES = 800;
  const MAX_CHARS = 50000;
  // We list these tags but never look inside them.
  const OPAQUE = new Set(["script", "style", "svg", "iframe", "canvas", "video", "noscript", "img"]);

  const mask = (s) => String(s).replace(/\d{3,}/g, "N");

  function describe(el) {
    const tag = el.tagName.toLowerCase();
    const id = el.id ? "#" + mask(el.id).slice(0, 60) : "";
    const cls = typeof el.className === "string"
      ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 5)
          .map((c) => "." + mask(c).replace(/^css-[A-Za-z0-9]{4,8}-/, "css*-").slice(0, 50)).join("")
      : "";
    const testId = el.getAttribute("data-testid");
    const role = el.getAttribute("role");
    return tag + id + cls +
      (testId ? "[testid=" + mask(testId).slice(0, 50) + "]" : "") +
      (role ? "[role=" + role + "]" : "");
  }

  const lines = [];
  let cut = false;

  function walk(el, depth) {
    // Fold neighbours that look identical into one line with a count.
    const groups = [];
    for (const child of el.children) {
      const d = describe(child);
      const last = groups[groups.length - 1];
      if (last && last.d === d) last.n++;
      else groups.push({ el: child, d, n: 1 });
    }
    for (const g of groups) {
      if (lines.length >= MAX_LINES) { cut = true; return; }
      lines.push("  ".repeat(depth) + g.d + (g.n > 1 ? " x" + g.n : ""));
      const tag = g.el.tagName.toLowerCase();
      if (depth < MAX_DEPTH && !OPAQUE.has(tag)) walk(g.el, depth + 1);
      if (cut) return;
    }
  }

  const root = document.querySelector("#application") || document.body;
  lines.push("ROOT " + describe(root));
  walk(root, 1);
  if (cut) lines.push("... cut off at " + MAX_LINES + " lines");

  let text = lines.join("\n");
  if (text.length > MAX_CHARS) text = text.slice(0, MAX_CHARS) + "\n... cut off at " + MAX_CHARS + " characters";

  console.log(text);
  console.log("Lines: " + lines.length + ", characters: " + text.length);
  // copy() is a DevTools helper. If it is missing, copy the text printed above by hand.
  if (typeof copy === "function") {
    copy(text);
    console.log("DONE. The outline is copied. Paste it into the chat with Ctrl+V (Cmd+V on Mac).");
  } else {
    console.log("DONE. Select the outline printed above and copy it by hand.");
  }
})();
