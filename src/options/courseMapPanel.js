/*
 * courseMapPanel.js: the Per course section. A course can use one of the
 * saved profiles instead of the main look. Course names come from the
 * course list a Canvas tab cached; without it, a course number is typed.
 */
(function () {
  const CO = globalThis.CO;
  const ext = CO.ext;
  const store = CO.getStore();
  const $ = (id) => document.getElementById(id);
  const rowsEl = $("courseMapRows");
  const statusEl = $("courseMapStatus");
  const profileBox = $("courseMapProfile");
  let names = {};

  function say(text) {
    statusEl.textContent = text;
  }

  let chain = Promise.resolve();
  function update(change, message) {
    chain = chain.then(async () => {
      const { settings } = await store.load();
      change(settings.profile.courseMap);
      await store.save(settings);
      if (message) say(message);
    }).catch((err) => say(err.message));
    return chain;
  }

  function profileSelect(list, value, course) {
    const sel = document.createElement("select");
    sel.dataset.course = course;
    sel.setAttribute("aria-label", "Look for " + (names[course] || "course " + course));
    const main = document.createElement("option");
    main.value = "";
    main.textContent = "Use main look";
    sel.append(main);
    for (const p of list) {
      const o = document.createElement("option");
      o.value = p.id;
      o.textContent = p.name;
      sel.append(o);
    }
    sel.value = list.some((p) => p.id === value) ? value : "";
    return sel;
  }

  async function render() {
    const [{ settings }, list] = await Promise.all([store.load(), CO.profiles.createStore(ext.storage.local, async () => ({}), async () => {}).list()]);
    const keep = profileBox.value;
    profileBox.replaceChildren();
    for (const p of list) {
      const o = document.createElement("option");
      o.value = p.id;
      o.textContent = p.name;
      profileBox.append(o);
    }
    if (keep) profileBox.value = keep;
    const map = settings.profile.courseMap;
    const ids = [...new Set([...Object.keys(names), ...Object.keys(map)])];
    rowsEl.replaceChildren();
    if (!ids.length) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 2;
      td.textContent = "Open your Canvas dashboard once and your courses appear here, or type a course number below.";
      tr.append(td);
      rowsEl.append(tr);
      return;
    }
    for (const id of ids) {
      const tr = document.createElement("tr");
      const name = document.createElement("td");
      name.textContent = names[id] || "Course " + id;
      const cell = document.createElement("td");
      const sel = profileSelect(list, map[id], id);
      sel.addEventListener("change", () => update((m) => {
        if (sel.value) m[id] = sel.value;
        else delete m[id];
      }, sel.value ? "Saved." : (names[id] || "Course " + id) + " uses the main look again."));
      cell.append(sel);
      tr.append(name, cell);
      rowsEl.append(tr);
    }
  }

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
      for (const c of entry && Array.isArray(entry.data) ? entry.data : []) {
        const id = c && c.id !== undefined ? String(c.id) : "";
        if (/^\d{1,20}$/.test(id) && typeof c.name === "string") found[id] = c.name.slice(0, 80);
      }
    }
    names = found;
  }

  $("addCourseMap").addEventListener("click", () => {
    const id = $("courseMapId").value.trim();
    if (!/^\d{1,20}$/.test(id)) {
      say("Type the course number from its address, like 12345 in /courses/12345.");
      return;
    }
    if (!profileBox.value) {
      say("Save a profile first, then pick it here.");
      return;
    }
    update((m) => { m[id] = profileBox.value; }, "Course " + id + " now has its own look.");
  });

  ext.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "local" && (changes[CO.KEYS.settings] || changes[CO.KEYS.profiles])) render().catch(() => {});
  });

  loadNames().then(render).catch(() => {});
})();
