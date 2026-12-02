/*
 * gradesPanel.js: the Grades section of the settings page. It only edits
 * the grade settings (scale, cutoffs, credits). It never reads grades: the
 * course names come from the course list a Canvas tab already cached in
 * session storage, and are shown, never saved.
 */
(function () {
  const CO = globalThis.CO;
  const ext = CO.ext;
  const store = CO.getStore();
  const $ = (id) => document.getElementById(id);
  const LETTERS = CO.schema.LETTERS;
  const KIND_LABELS = { regular: "Regular", honors: "Honors", ap: "AP" };
  const CREDIT_STEPS = [];
  for (let c = 0.5; c <= 10; c += 0.5) CREDIT_STEPS.push(c);

  const statusEl = $("gradesStatus");
  const scaleEl = $("gradeScale");
  const cutoffRows = $("cutoffRows");
  const cutoffNote = $("cutoffNote");
  const customBox = $("customPointsBox");
  const customRows = $("customPointRows");
  const courseRows = $("courseOverrideRows");

  let settings = CO.schema.defaults();
  let names = {};
  const cutoffInputs = {};
  const pointInputs = {};

  function say(text) {
    statusEl.textContent = text;
  }

  let chain = Promise.resolve();
  function update(change) {
    chain = chain.then(async () => {
      const { settings: current } = await store.load();
      change(current);
      await store.save(current);
      settings = current;
      render();
    }).catch((err) => say(err.message));
    return chain;
  }

  function numberRow(parent, id, label, attrs) {
    const wrap = document.createElement("div");
    wrap.className = "row";
    const l = document.createElement("label");
    l.htmlFor = id;
    l.textContent = label;
    const input = document.createElement("input");
    input.type = "number";
    input.id = id;
    for (const [k, v] of Object.entries(attrs)) input.setAttribute(k, v);
    wrap.append(l, input);
    parent.append(wrap);
    return input;
  }

  // Letters like "A-" are read out as "A minus" so a screen reader says them right.
  function spoken(letter) {
    return letter.replace("+", " plus").replace("-", " minus");
  }

  for (const letter of LETTERS) {
    const input = numberRow(cutoffRows, "cutoff_" + letter.replace("+", "plus").replace("-", "minus"), spoken(letter), { min: "0", max: "120", step: "0.1" });
    input.dataset.letter = letter;
    cutoffInputs[letter] = input;
    input.addEventListener("change", () => {
      const next = {};
      for (const l of LETTERS) next[l] = Number(cutoffInputs[l].value);
      if (cutoffInputs[letter].value.trim() === "" || !CO.schema.validCutoffs(next)) {
        cutoffNote.className = "fail";
        cutoffNote.textContent = "Each cutoff must be between 0 and 120 and not higher than the letter above it. Nothing was saved.";
        return;
      }
      cutoffNote.className = "";
      cutoffNote.textContent = "";
      update((s) => { s.grades.cutoffs = next; });
    });
    const p = numberRow(customRows, "points_" + letter.replace("+", "plus").replace("-", "minus"), spoken(letter) + " points", { min: "0", max: "10", step: "0.01" });
    pointInputs[letter] = p;
    p.addEventListener("change", () => {
      const n = Number(p.value);
      if (p.value.trim() === "" || !Number.isFinite(n) || n < 0 || n > 10) {
        say("Points must be between 0 and 10.");
        return;
      }
      update((s) => { s.grades.customPoints[letter] = n; });
    });
  }

  function setIfIdle(input, value) {
    if (document.activeElement !== input) input.value = String(value);
  }

  function select(id, label, options, value, onChange) {
    const s = document.createElement("select");
    s.id = id;
    s.setAttribute("aria-label", label);
    for (const [v, text] of options) {
      const o = document.createElement("option");
      o.value = String(v);
      o.textContent = text;
      s.append(o);
    }
    s.value = String(value);
    s.addEventListener("change", () => onChange(s.value));
    return s;
  }

  function renderCourses() {
    const overrides = settings.grades.courseOverrides;
    const ids = [...new Set([...Object.keys(names), ...Object.keys(overrides)])]
      .sort((a, b) => (names[a] || "").localeCompare(names[b] || "") || a.localeCompare(b));
    courseRows.replaceChildren();
    if (!ids.length) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 3;
      td.className = "help";
      td.textContent = "Open your Canvas dashboard once and your courses appear here.";
      tr.append(td);
      courseRows.append(tr);
      return;
    }
    for (const id of ids) {
      const o = overrides[id] || { credits: 1, kind: "regular" };
      const name = names[id] || "Course " + id;
      const tr = document.createElement("tr");
      tr.dataset.course = id;
      const th = document.createElement("th");
      th.scope = "row";
      th.textContent = name;
      const credits = document.createElement("td");
      credits.append(select("credits_" + id, "Credits for " + name, CREDIT_STEPS.map((c) => [c, String(c)]), o.credits, (v) => {
        update((s) => { s.grades.courseOverrides[id] = { ...(s.grades.courseOverrides[id] || { kind: "regular" }), credits: Number(v) }; });
      }));
      const kind = document.createElement("td");
      kind.append(select("kind_" + id, "Level for " + name, Object.entries(KIND_LABELS), o.kind, (v) => {
        update((s) => { s.grades.courseOverrides[id] = { ...(s.grades.courseOverrides[id] || { credits: 1 }), kind: v }; });
      }));
      tr.append(th, credits, kind);
      courseRows.append(tr);
    }
  }

  function render() {
    const g = settings.grades;
    scaleEl.value = g.scale;
    for (const l of LETTERS) {
      setIfIdle(cutoffInputs[l], g.cutoffs[l]);
      setIfIdle(pointInputs[l], g.customPoints[l] === undefined ? "" : g.customPoints[l]);
    }
    customBox.hidden = g.scale !== "custom";
    $("gradeHistory").checked = g.recordHistory;
    renderCourses();
  }

  scaleEl.addEventListener("change", () => {
    update((s) => { s.grades.scale = scaleEl.value; });
  });

  $("gradeHistory").addEventListener("change", () => {
    const on = $("gradeHistory").checked;
    update((s) => { s.grades.recordHistory = on; });
    say(on ? "Grade history is on. A point is saved each day you open Canvas." : "Grade history is off. Nothing new is saved.");
  });

  $("deleteGradeHistory").addEventListener("click", () => {
    if (!confirm("Delete every saved grade point on this device?")) return;
    CO.grades.history.clear(ext.storage.local).then(() => say("Grade history was deleted."), (err) => say(err.message));
  });

  $("resetGrades").addEventListener("click", () => {
    store.reset("grades").then((next) => {
      settings = next;
      cutoffNote.textContent = "";
      render();
      say("Grade settings are back to normal.");
    }, (err) => say(err.message));
  });

  // Names come from the course list a Canvas tab cached for its widgets. It
  // is only read here; nothing about grades is copied into settings.
  async function loadNames() {
    const area = ext.storage.session;
    if (!area) return;
    let all = {};
    try {
      all = (await area.get(null)) || {};
    } catch (_) {
      return;
    }
    const found = {};
    for (const [key, entry] of Object.entries(all)) {
      if (!key.startsWith("apiCache:") || !/\/api\/v1\/courses\?/.test(key)) continue;
      const list = entry && Array.isArray(entry.data) ? entry.data : [];
      for (const row of CO.grades && CO.grades.courseRows ? CO.grades.courseRows(list, "current") : []) found[row.id] = row.name;
    }
    names = found;
  }

  ext.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local" || !changes[CO.KEYS.settings]) return;
    settings = CO.schema.validate(CO.schema.migrate(changes[CO.KEYS.settings].newValue).value).value;
    render();
  });

  CO.gradesPanel = { update, say, render };
  render();
  Promise.all([store.load(), loadNames()]).then(([r]) => {
    settings = r.settings;
    render();
  }, (err) => say(err.message));
})();
