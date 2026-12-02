/*
 * score.js: fuzzy matching for the search dialog. A query matches when its
 * letters appear in order in the text. The best placement of those letters
 * is found exactly, so the same query always ranks the same way.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});
  const S = (CO.search = CO.search || {});
  if (S.score) return;

  const MAX_TEXT = 200;
  const START = 6;
  const WORD = 4;
  const RUN = 5;
  const NONE = -Infinity;

  function isWordStart(text, j) {
    if (j === 0) return true;
    const prev = text[j - 1];
    const ch = text[j];
    if (!/[A-Za-z0-9]/.test(prev)) return true;
    return /[a-z]/.test(prev) && /[A-Z]/.test(ch);
  }

  function score(query, text) {
    if (typeof query !== "string" || typeof text !== "string") return null;
    // Capped so a pasted paragraph cannot make each keystroke slow.
    const q = query.trim().toLowerCase().slice(0, 40);
    const t = text.slice(0, MAX_TEXT);
    const low = t.toLowerCase();
    if (q === "") return { score: 0, positions: [] };
    if (q.length > low.length) return null;
    // best[i][j]: the best score with query letter i placed at text index j.
    const best = [];
    const from = [];
    for (let i = 0; i < q.length; i++) {
      best.push(new Array(low.length).fill(NONE));
      from.push(new Array(low.length).fill(-1));
      for (let j = i; j < low.length; j++) {
        if (low[j] !== q[i]) continue;
        let bonus = 1;
        if (j === 0) bonus += START;
        if (isWordStart(t, j)) bonus += WORD;
        if (i === 0) {
          best[i][j] = bonus;
          continue;
        }
        let top = NONE;
        let at = -1;
        for (let k = i - 1; k < j; k++) {
          const prev = best[i - 1][k];
          if (prev === NONE) continue;
          const v = prev + (k === j - 1 ? RUN : 0);
          if (v > top) {
            top = v;
            at = k;
          }
        }
        if (at >= 0) {
          best[i][j] = top + bonus;
          from[i][j] = at;
        }
      }
    }
    const last = q.length - 1;
    let end = -1;
    for (let j = 0; j < low.length; j++) if (best[last][j] !== NONE && (end < 0 || best[last][j] > best[last][end])) end = j;
    if (end < 0) return null;
    const positions = [];
    for (let i = last, j = end; i >= 0; i--) {
      positions.unshift(j);
      j = from[i][j];
    }
    // Shorter texts win ties, so "Home" ranks above "Home page for the course".
    const value = Math.round((best[last][end] - low.length * 0.05) * 1000) / 1000;
    return { score: value, positions };
  }

  function compareTitles(a, b) {
    return a < b ? -1 : a > b ? 1 : 0;
  }

  function rank(query, items, limit = 12) {
    const list = Array.isArray(items) ? items.filter((x) => x && typeof x.title === "string") : [];
    const max = Number.isInteger(limit) && limit > 0 ? limit : 12;
    if (typeof query !== "string" || query.trim() === "") return list.slice(0, max).map((item) => ({ item, positions: [] }));
    const hits = [];
    for (const item of list) {
      const onTitle = score(query, item.title);
      if (onTitle) {
        hits.push({ item, positions: onTitle.positions, s: onTitle.score });
        continue;
      }
      // A course code or hint still finds the item, below title matches.
      const onHint = typeof item.hint === "string" ? score(query.replace(/\s+/g, ""), item.hint.replace(/\s+/g, "")) : null;
      if (onHint) hits.push({ item, positions: [], s: onHint.score / 2 });
    }
    hits.sort((a, b) => b.s - a.s || compareTitles(a.item.title, b.item.title));
    return hits.slice(0, max).map(({ item, positions }) => ({ item, positions }));
  }

  S.score = score;
  S.rank = rank;
})();
