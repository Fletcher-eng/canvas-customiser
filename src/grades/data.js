/*
 * data.js: turns Canvas answers into the plain shapes the grade maths uses.
 * The assignment group and submission shapes are documented by Canvas but
 * not yet checked on a real school's Canvas, so every field is read
 * defensively and anything odd becomes a safe empty value.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});
  const G = (CO.grades = CO.grades || {});
  if (G.normaliseGroups) return;

  function num(v) {
    if (typeof v === "number") return Number.isFinite(v) ? v : null;
    if (typeof v === "string" && v.trim() !== "") {
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    }
    return null;
  }

  function idOf(v) {
    if (typeof v === "number" && Number.isFinite(v)) return String(v);
    if (typeof v === "string" && v.trim() !== "" && v.length <= 40) return v.trim();
    return null;
  }

  function isObj(v) {
    return v !== null && typeof v === "object" && !Array.isArray(v);
  }

  function text(v, max) {
    return typeof v === "string" ? v.slice(0, max) : "";
  }

  function count(v) {
    const n = num(v);
    return n !== null && n > 0 ? Math.floor(n) : 0;
  }

  function normaliseSubmission(raw) {
    // Some Canvas versions send a list here; the first entry is the student's.
    const s = Array.isArray(raw) ? raw[0] : raw;
    if (!isObj(s)) return null;
    return { score: num(s.score), excused: s.excused === true, workflow_state: text(s.workflow_state, 40) };
  }

  function normaliseAssignment(raw) {
    if (!isObj(raw)) return null;
    const id = idOf(raw.id);
    if (!id) return null;
    return {
      id,
      name: text(raw.name, 300),
      points_possible: num(raw.points_possible),
      omit_from_final_grade: raw.omit_from_final_grade === true,
      submission: normaliseSubmission(raw.submission),
    };
  }

  function normaliseRules(raw) {
    if (!isObj(raw)) return null;
    const neverDrop = Array.isArray(raw.never_drop) ? raw.never_drop.map(idOf).filter(Boolean) : [];
    return { drop_lowest: count(raw.drop_lowest), drop_highest: count(raw.drop_highest), never_drop: neverDrop };
  }

  function normaliseGroups(raw) {
    const out = [];
    for (const g of Array.isArray(raw) ? raw : []) {
      if (!isObj(g)) continue;
      const id = idOf(g.id);
      if (!id) continue;
      const assignments = [];
      for (const a of Array.isArray(g.assignments) ? g.assignments : []) {
        const n = normaliseAssignment(a);
        if (n) assignments.push(n);
      }
      out.push({ id, name: text(g.name, 200), group_weight: num(g.group_weight), rules: normaliseRules(g.rules), assignments });
    }
    return out;
  }

  function eligible(c) {
    return isObj(c) && c.workflow_state === "available" && c.homeroom_course !== true
      && Array.isArray(c.enrollments) && c.enrollments.some((e) => e && e.type === "student");
  }

  function displayName(c) {
    const nick = typeof c.friendly_name === "string" ? c.friendly_name.trim() : "";
    return (nick || (typeof c.name === "string" ? c.name : "Course")).slice(0, 200);
  }

  // One row per current student course, with Canvas's own computed score.
  // A course whose teacher hides grades is kept but has no percent.
  function courseRows(courses, gradeType) {
    const rows = [];
    for (const c of Array.isArray(courses) ? courses : []) {
      if (!eligible(c)) continue;
      const id = idOf(c.id);
      if (!id || !/^\d{1,20}$/.test(id)) continue;
      const e = c.enrollments.find((x) => x && x.type === "student");
      const hidden = c.hide_final_grades === true;
      const score = gradeType === "final" ? e.computed_final_score : e.computed_current_score;
      rows.push({
        id,
        name: displayName(c),
        percent: hidden ? null : num(score),
        currentScore: hidden ? null : num(e.computed_current_score),
        hidden,
        weighted: c.apply_assignment_group_weights === true,
      });
    }
    return rows.sort((a, b) => a.name.localeCompare(b.name));
  }

  function readSettings(raw) {
    const m = CO.schema.migrate(raw);
    return m.invalid || m.tooNew ? CO.schema.defaults() : CO.schema.validate(m.value).value;
  }

  // Calls fn with the settings now and after every change, so a scale
  // changed on the settings page shows at once. Returns a stop function.
  function watchSettings(fn) {
    const ext = CO.ext;
    const key = CO.KEYS.settings;
    let stopped = false;
    const onChange = CO.guard((changes, areaName) => {
      if (stopped || areaName !== "local" || !changes[key]) return;
      fn(readSettings(changes[key].newValue));
    }, "grades settings");
    ext.storage.onChanged.addListener(onChange);
    Promise.resolve(ext.storage.local.get([key])).then((got) => {
      if (!stopped) fn(readSettings(got && got[key]));
    }, () => {});
    return () => {
      stopped = true;
      ext.storage.onChanged.removeListener(onChange);
    };
  }

  Object.assign(G, { normaliseGroups, courseRows, displayName, readSettings, watchSettings });
})();
