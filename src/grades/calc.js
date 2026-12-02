/*
 * calc.js: grade maths, kept pure so every rule can be checked in Node with
 * hand worked numbers. The rules copy how Canvas describes its own grade
 * book (points, group weights, drop rules), but schools can add rules of
 * their own, which is why the widgets compare our number with Canvas's.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});
  const G = (CO.grades = CO.grades || {});
  if (G.calcCourse) return;

  const LETTERS = ["A+", "A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D+", "D", "D-", "F"];
  const TABLES = {
    standard4: { "A+": 4, A: 4, "A-": 3.7, "B+": 3.3, B: 3, "B-": 2.7, "C+": 2.3, C: 2, "C-": 1.7, "D+": 1.3, D: 1, "D-": 0.7, F: 0 },
    plusminus433: { "A+": 4.33, A: 4, "A-": 3.67, "B+": 3.33, B: 3, "B-": 2.67, "C+": 2.33, C: 2, "C-": 1.67, "D+": 1.33, D: 1, "D-": 0.67, F: 0 },
  };
  const FIVE = { A: 5, B: 4, C: 3, D: 2, F: 0 };
  const BONUS = { honors: 0.5, ap: 1 };

  function num(v) {
    if (typeof v === "number") return Number.isFinite(v) ? v : null;
    if (typeof v === "string" && v.trim() !== "") {
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    }
    return null;
  }

  function own(obj, key) {
    return obj !== null && typeof obj === "object" && Object.prototype.hasOwnProperty.call(obj, key);
  }

  function list(v) {
    return Array.isArray(v) ? v : [];
  }

  // The score Canvas would use for one assignment, or null when it is not
  // graded yet. A what if value wins, and a null what if means "ungraded".
  function scoreOf(asg, whatIf) {
    const id = String(asg.id);
    if (own(whatIf, id)) return num(whatIf[id]);
    const sub = asg.submission && typeof asg.submission === "object" ? asg.submission : null;
    return sub ? num(sub.score) : null;
  }

  function isExcused(asg) {
    return Boolean(asg.submission && typeof asg.submission === "object" && asg.submission.excused === true);
  }

  function countable(asg) {
    return asg && typeof asg === "object" && asg.id !== undefined && asg.id !== null
      && asg.omit_from_final_grade !== true && !isExcused(asg);
  }

  function possibleOf(asg) {
    const p = num(asg.points_possible);
    return p !== null && p > 0 ? p : 0;
  }

  function wholeCount(v) {
    const n = num(v);
    return n !== null && n > 0 ? Math.floor(n) : 0;
  }

  // Drops by score over possible. Extra credit (no possible points) is never
  // a candidate, and at least one assignment always stays.
  function applyDrops(items, rules) {
    if (!rules || typeof rules !== "object") return items;
    const lowest = wholeCount(rules.drop_lowest);
    const highest = wholeCount(rules.drop_highest);
    if (!lowest && !highest) return items;
    const keep = new Set(list(rules.never_drop).map(String));
    let kept = items.slice();
    const dropSome = (n, worstFirst) => {
      for (let i = 0; i < n; i++) {
        if (kept.length <= 1) return;
        let pick = -1;
        for (let j = 0; j < kept.length; j++) {
          const it = kept[j];
          if (keep.has(it.id) || it.possible <= 0) continue;
          if (pick < 0) {
            pick = j;
            continue;
          }
          const r = it.score / it.possible;
          const best = kept[pick].score / kept[pick].possible;
          if (worstFirst ? r < best : r > best) pick = j;
        }
        if (pick < 0) return;
        kept.splice(pick, 1);
      }
    };
    dropSome(lowest, true);
    dropSome(highest, false);
    return kept;
  }

  function calcCourse(groups, opts) {
    const o = opts && typeof opts === "object" ? opts : {};
    const whatIf = o.whatIf && typeof o.whatIf === "object" ? o.whatIf : null;
    const out = [];
    let earned = 0;
    let possible = 0;
    let anyCounted = false;
    for (const g of list(groups)) {
      if (!g || typeof g !== "object") continue;
      const items = [];
      for (const asg of list(g.assignments)) {
        if (!countable(asg)) continue;
        let score = scoreOf(asg, whatIf);
        if (score === null) {
          if (!o.treatUngradedAsZero) continue;
          score = 0;
        }
        items.push({ id: String(asg.id), score, possible: possibleOf(asg) });
      }
      const kept = applyDrops(items, g.rules);
      const ge = kept.reduce((s, it) => s + it.score, 0);
      const gp = kept.reduce((s, it) => s + it.possible, 0);
      if (kept.length) anyCounted = true;
      earned += ge;
      possible += gp;
      out.push({
        id: g.id === undefined || g.id === null ? "" : String(g.id),
        name: typeof g.name === "string" ? g.name : "",
        percent: kept.length && gp > 0 ? (ge / gp) * 100 : null,
        weight: num(g.group_weight),
        counted: kept.length,
      });
    }
    let percent = anyCounted && possible > 0 ? (earned / possible) * 100 : null;
    if (o.weighted && anyCounted) {
      let sum = 0;
      let weights = 0;
      for (const g of out) {
        if (!g.counted || g.percent === null) continue;
        const w = g.weight !== null && g.weight > 0 ? g.weight : 0;
        sum += g.percent * w;
        weights += w;
      }
      // With every weight at zero Canvas has nothing to scale by, so the
      // plain points total is the fairest answer.
      if (weights > 0) percent = sum / weights;
    }
    return { percent, earned, possible, groups: out };
  }

  function letter(percent, cutoffs) {
    const p = num(percent);
    if (p === null) return null;
    const rounded = Math.round(p * 100) / 100;
    const c = cutoffs && typeof cutoffs === "object" ? cutoffs : {};
    for (const l of LETTERS) {
      const min = num(c[l]);
      if (min !== null && min <= rounded) return l;
    }
    return "F";
  }

  function points(l, scale, customPoints) {
    if (typeof l !== "string" || !LETTERS.includes(l)) return null;
    if (scale === "five") return FIVE[l[0]];
    if (scale === "custom") return own(customPoints, l) ? num(customPoints[l]) : null;
    if (own(TABLES, scale)) return TABLES[scale][l];
    return null;
  }

  function round2(n) {
    return Math.round(n * 100) / 100;
  }

  function gpa(courses, settings) {
    const g = settings && typeof settings === "object" ? settings : {};
    const rows = [];
    let total = 0;
    let credits = 0;
    for (const c of list(courses)) {
      const percent = c ? num(c.percent) : null;
      const cr = c ? num(c.credits) : null;
      if (percent === null || cr === null || cr <= 0) {
        rows.push({ letter: null, points: null });
        continue;
      }
      const l = letter(percent, g.cutoffs);
      let p = points(l, g.scale, g.customPoints);
      if (p === null) {
        rows.push({ letter: l, points: null });
        continue;
      }
      if (g.scale !== "custom" && l !== "F" && own(BONUS, c.kind)) p += BONUS[c.kind];
      p = round2(p);
      rows.push({ letter: l, points: p });
      total += p * cr;
      credits += cr;
    }
    return { gpa: credits > 0 ? round2(total / credits) : null, credits, rows };
  }

  function plural(n) {
    return n + (n === 1 ? " assignment" : " assignments");
  }

  function fmt(n) {
    return (Math.round(n * 10) / 10).toFixed(1) + "%";
  }

  // Bisection works because a higher score on the remaining work can never
  // lower the course percent, even with drop rules.
  function neededAverage(groups, opts, target) {
    const o = opts && typeof opts === "object" ? opts : {};
    const base = o.whatIf && typeof o.whatIf === "object" ? o.whatIf : {};
    const goal = num(target);
    const left = [];
    for (const g of list(groups)) {
      if (!g || typeof g !== "object") continue;
      for (const asg of list(g.assignments)) {
        if (!countable(asg) || possibleOf(asg) <= 0 || scoreOf(asg, base) !== null) continue;
        left.push({ id: String(asg.id), possible: possibleOf(asg) });
      }
    }
    const remainingPoints = left.reduce((s, x) => s + x.possible, 0);
    const at = (x) => {
      const whatIf = { ...base };
      for (const it of left) whatIf[it.id] = (x / 100) * it.possible;
      return calcCourse(groups, { weighted: o.weighted, whatIf }).percent;
    };
    if (goal === null) return { needed: null, remainingPoints, possible: false, message: "Type a target percentage." };
    if (!left.length) {
      const now = at(0);
      const reached = now !== null && now >= goal;
      const tail = now === null ? "" : " Your grade is " + fmt(now) + ".";
      return { needed: null, remainingPoints, possible: reached, message: "There is nothing left to grade." + tail };
    }
    const low = at(0);
    if (low !== null && low >= goal) {
      return { needed: 0, remainingPoints, possible: true, message: "You will reach " + fmt(goal) + " even with 0% on the " + plural(left.length) + " still to be graded." };
    }
    const high = at(200);
    if (high === null || high < goal) {
      return { needed: null, remainingPoints, possible: false, message: "Even 200% on the " + plural(left.length) + " still to be graded is not enough to reach " + fmt(goal) + "." };
    }
    let lo = 0;
    let hi = 200;
    for (let i = 0; i < 60 && hi - lo > 1e-6; i++) {
      const mid = (lo + hi) / 2;
      const v = at(mid);
      if (v !== null && v >= goal) hi = mid;
      else lo = mid;
    }
    return { needed: hi, remainingPoints, possible: true, message: "You need an average of " + fmt(hi) + " on the " + plural(left.length) + " still to be graded." };
  }

  Object.assign(G, { LETTERS, TABLES, calcCourse, letter, points, gpa, neededAverage });
})();
