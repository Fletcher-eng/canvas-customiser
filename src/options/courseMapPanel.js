/*
 * courseMapPanel.js: the Per course section. A course can use one of the
 * saved profiles instead of the main look, have a name of the student's
 * own (shown on Easel's cards, widgets and search, never sent to Canvas),
 * and a picture for its card in the Courses widget. Course names come from
 * the course list a Canvas tab cached; without it, a course number is typed.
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
  // Canvas's own nicknames, read only, shown as the hint in Show as.
  let canvasNicks = {};
  const area = ext.storage.local;
  const PICS = CO.KEYS.coursePictures;
  const MAX_NAME = 40;

  function say(text) {
    statusEl.textContent = text;
  }

  let chain = Promise.resolve();
  function update(change, message, whole) {
    chain = chain.then(async () => {
      const { settings } = await store.load();
      change(whole ? settings : settings.profile.courseMap);
      await store.save(settings);
      if (message) say(message);
    }).catch((err) => say(err.message));
    return chain;
  }

  // One name at a time on settings.courses.names, which core stores as a
  // small plain object; control characters and extra length go here.
  function setNick(id, text) {
    const clean = String(text).replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, MAX_NAME).trim();
    const label = names[id] || "Course " + id;
    return update((s) => {
      const c = s.courses && typeof s.courses === "object" ? s.courses : {};
      const n = c.names && typeof c.names === "object" && !Array.isArray(c.names) ? c.names : {};
      if (clean) n[id] = clean;
      else delete n[id];
      c.names = n;
      s.courses = c;
    }, clean ? label + " shows as " + clean + " in Easel." : label + " uses its own name again.", true);
  }

  async function readPics() {
    const got = (await area.get([PICS])) || {};
    return CO.coursePictures.clean(got[PICS]);
  }

  async function choosePicture(id, file) {
    const label = names[id] || "Course " + id;
    say("Getting the picture ready...");
    try {
      const pic = await CO.coursePictures.prepare(file);
      const all = await readPics();
      if (!CO.coursePictures.fits(all, id, pic.bytes)) {
        say("Course pictures are full (400 KB in all). Remove one first.");
        return;
      }
      all[id] = pic;
      await area.set({ [PICS]: all });
      say(label + " has a new picture on its card in the Courses widget.");
    } catch (err) {
      say(err.message);
    }
  }

  async function removePicture(id) {
    const all = await readPics();
    delete all[id];
    await area.set({ [PICS]: all });
    say((names[id] || "Course " + id) + " has no picture now.");
  }

  // A new element with its properties set, in the order given.
  const mk = (tag, props) => Object.assign(document.createElement(tag), props);

  function profileSelect(list, value, course) {
    const sel = mk("select");
    sel.dataset.course = course;
    sel.setAttribute("aria-label", "Look for " + (names[course] || "course " + course));
    sel.append(mk("option", { value: "", textContent: "Use main look" }));
    for (const p of list) sel.append(mk("option", { value: p.id, textContent: p.name }));
    sel.value = list.some((p) => p.id === value) ? value : "";
    return sel;
  }

  function nickBox(id, value) {
    const box = mk("input", { type: "text", maxLength: MAX_NAME, autocomplete: "off" });
    box.dataset.nick = id;
    box.value = value || "";
    box.placeholder = canvasNicks[id] || "";
    box.setAttribute("aria-label", "Show " + (names[id] || "course " + id) + " as");
    box.addEventListener("change", () => setNick(id, box.value));
    return box;
  }

  function pictureCell(id, pic) {
    const cell = mk("td", { className: "picCell" });
    const label = names[id] || "course " + id;
    if (pic) cell.append(mk("img", { className: "picThumb", src: pic.dataUrl, alt: "Picture for " + label }));
    const input = mk("input", { type: "file", accept: "image/png,image/jpeg,image/webp,image/gif", className: "visuallyHidden", id: "pic_" + id });
    input.dataset.pic = id;
    const choose = mk("label", { className: "button", htmlFor: input.id, textContent: pic ? "Change" : "Choose a picture" });
    choose.setAttribute("aria-label", (pic ? "Change the picture for " : "Choose a picture for ") + label);
    input.addEventListener("change", () => {
      const file = input.files && input.files[0];
      input.value = "";
      if (file) choosePicture(id, file);
    });
    cell.append(input, choose);
    if (pic) {
      const rm = mk("button", { type: "button", textContent: "Remove" });
      rm.setAttribute("aria-label", "Remove the picture for " + label);
      rm.addEventListener("click", () => removePicture(id).catch((err) => say(err.message)));
      cell.append(rm);
    }
    return cell;
  }

  async function render() {
    const [{ settings }, list, pics] = await Promise.all([store.load(), CO.profiles.createStore(ext.storage.local, async () => ({}), async () => {}).list(), readPics()]);
    const keep = profileBox.value;
    profileBox.replaceChildren();
    for (const p of list) profileBox.append(mk("option", { value: p.id, textContent: p.name }));
    if (keep) profileBox.value = keep;
    const map = settings.profile.courseMap;
    const nicks = CO.wutil.nicknames(settings.courses);
    const ids = [...new Set([...Object.keys(names), ...Object.keys(map), ...Object.keys(nicks), ...Object.keys(pics)])];
    const usedKb = Math.round(CO.coursePictures.used(pics) / 1024);
    $("coursePicUse").textContent = usedKb ? "Pictures use " + usedKb + " KB of 400 KB." : "";
    rowsEl.replaceChildren();
    if (!ids.length) {
      const tr = mk("tr");
      tr.append(mk("td", { colSpan: 4, textContent: "Open your Canvas dashboard once and your courses appear here, or type a course number below." }));
      rowsEl.append(tr);
      return;
    }
    for (const id of ids) {
      const tr = mk("tr");
      const name = mk("td", { textContent: names[id] || "Course " + id });
      const nick = mk("td");
      nick.append(nickBox(id, nicks[id]));
      const cell = mk("td");
      const sel = profileSelect(list, map[id], id);
      sel.addEventListener("change", () => update((m) => {
        if (sel.value) m[id] = sel.value;
        else delete m[id];
      }, sel.value ? "Saved." : (names[id] || "Course " + id) + " uses the main look again."));
      cell.append(sel);
      tr.append(name, nick, cell, pictureCell(id, pics[id]));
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
        if (found[id] && typeof c.friendly_name === "string" && c.friendly_name.trim()) canvasNicks[id] = c.friendly_name.trim().slice(0, 80);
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
    if (areaName === "local" && (changes[CO.KEYS.settings] || changes[CO.KEYS.profiles] || changes[PICS])) render().catch(() => {});
  });

  loadNames().then(render).catch(() => {});
})();
