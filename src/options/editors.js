/*
 * editors.js: the Custom CSS and Custom JavaScript editors. Code lives in
 * its own storage keys, never in settings, so a normal settings export or
 * a theme file can never carry it. Both editors share one list builder.
 */
(function () {
  const CO = globalThis.CO;
  const ext = CO.ext;
  const area = ext.storage.local;
  const store = CO.getStore();
  const $ = (id) => document.getElementById(id);

  const PAGE_NAMES = { dashboard: "Dashboard", courseHome: "Course home", assignment: "Assignment", grades: "Grades", inbox: "Inbox", calendar: "Calendar" };
  const MAX_FILE = 800000;

  function el(tag, props = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === "text") n.textContent = v;
      else if (k === "class") n.className = v;
      else if (k in n) n[k] = v;
      else n.setAttribute(k, v);
    }
    n.append(...kids);
    return n;
  }

  // Tab types two spaces so code can be indented. Escape first lets the
  // next Tab leave the box, so keyboard users are never trapped.
  function codeBox(textarea) {
    let escaped = false;
    textarea.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        escaped = true;
        return;
      }
      if (e.key === "Tab" && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && !escaped) {
        e.preventDefault();
        const s = textarea.selectionStart;
        const end = textarea.selectionEnd;
        textarea.value = textarea.value.slice(0, s) + "  " + textarea.value.slice(end);
        textarea.selectionStart = textarea.selectionEnd = s + 2;
        textarea.dispatchEvent(new Event("input"));
        return;
      }
      escaped = false;
    });
  }

  // One editor list. kind is "css" or "js"; check validates a whole list.
  function createList(opts) {
    const { kind, key, listEl, statusEl, check, codeLabel, codeField, maxItems, describe } = opts;
    let items = [];
    // Unsaved text per row, so redrawing after any write keeps it.
    const drafts = new Map();

    function say(text) {
      statusEl.textContent = text;
    }

    async function read() {
      const got = (await area.get([key])) || {};
      items = check(got[key] === undefined ? [] : got[key]).value;
      return items;
    }

    // forId names the item being saved: if the checks would cut it, switch
    // it off or drop it, nothing is stored and the reason is shown.
    async function write(next, message, forId) {
      const v = check(next);
      if (forId) {
        const want = next.find((x) => x.id === forId);
        const got = v.value.find((x) => x.id === forId);
        const len = want ? String(want[codeField]).length : 0;
        let why = null;
        if (!got) why = want.name + " does not fit: all your code together is too long.";
        else if (String(got[codeField]).length < len) why = want.name + " is too long (" + len + " characters).";
        else if (got.enabled !== want.enabled) why = want.name + " has a problem, so it cannot be switched on.";
        if (why) {
          say(why + " Nothing was saved.");
          return;
        }
      }
      await area.set({ [key]: v.value });
      items = v.value;
      render();
      if (message) say(message);
    }

    function row(item) {
      const box = el("fieldset", { class: "codeItem" });
      box.dataset.id = item.id;
      const legend = el("legend", { text: item.name });
      const nameId = kind + "Name_" + item.id;
      const name = el("input", { type: "text", id: nameId, maxLength: 40, value: item.name, autocomplete: "off" });
      const on = el("input", { type: "checkbox", id: kind + "On_" + item.id, checked: item.enabled });
      on.setAttribute("role", "switch");
      on.setAttribute("aria-label", "Switch on " + item.name);
      on.addEventListener("change", () => {
        const next = items.map((x) => (x.id === item.id ? { ...x, enabled: on.checked } : x));
        write(next, item.name + (on.checked ? " is on." : " is off."), item.id).catch((err) => say(err.message));
      });
      const pages = el("fieldset", { class: "pageList" }, el("legend", { text: "Pages" }));
      const pageBoxes = {};
      for (const [id, label] of [["*", "Every page"], ...CO.customCss.pageIds().map((p) => [p, PAGE_NAMES[p] || p])]) {
        const b = el("input", { type: "checkbox", id: kind + "Page_" + item.id + "_" + id.replace("*", "all"), checked: item.pages.includes(id) });
        pageBoxes[id] = b;
        pages.append(el("label", {}, b, document.createTextNode(" " + label)));
      }
      const codeId = kind + "Code_" + item.id;
      const draft = drafts.get(item.id);
      if (draft) name.value = draft.name;
      const code = el("textarea", { id: codeId, class: "code", spellcheck: false, rows: 8, value: draft ? draft.code : item[codeField] });
      const keep = () => drafts.set(item.id, { name: name.value, code: code.value });
      code.addEventListener("input", keep);
      name.addEventListener("input", keep);
      code.setAttribute("aria-describedby", kind + "Hint");
      codeBox(code);
      const info = el("p", { class: "help", role: "status" });
      const showInfo = () => { info.textContent = describe(code.value); };
      code.addEventListener("input", showInfo);
      showInfo();
      const save = el("button", { type: "button", text: "Save" });
      save.setAttribute("aria-label", "Save " + item.name);
      save.addEventListener("click", () => {
        const chosen = Object.keys(pageBoxes).filter((p) => pageBoxes[p].checked);
        const next = items.map((x) => (x.id === item.id
          ? { ...x, name: name.value.trim() || x.name, pages: chosen, [codeField]: code.value } : x));
        const saved = drafts.get(item.id);
        drafts.delete(item.id);
        write(next, (name.value.trim() || item.name) + " was saved.", item.id).then(() => {
          if (saved && items.find((x) => x.id === item.id && x[codeField] !== saved.code)) drafts.set(item.id, saved);
        }, (err) => say(err.message));
      });
      const del = el("button", { type: "button", text: "Delete" });
      del.setAttribute("aria-label", "Delete " + item.name);
      del.addEventListener("click", () => {
        if (!window.confirm("Delete " + item.name + "? This cannot be undone.")) return;
        drafts.delete(item.id);
        write(items.filter((x) => x.id !== item.id), item.name + " was deleted.").catch((err) => say(err.message));
      });
      box.append(legend,
        el("div", { class: "row" }, el("label", { htmlFor: nameId, text: "Code title" }), name),
        el("div", { class: "row" }, el("label", { htmlFor: on.id, text: "On" }), on),
        pages,
        el("label", { htmlFor: codeId, text: codeLabel }), code, info,
        el("div", { class: "row" }, save, del));
      return box;
    }

    function render() {
      listEl.replaceChildren();
      if (!items.length) listEl.append(el("p", { class: "help", text: kind === "css" ? "No CSS snippets yet." : "No scripts yet." }));
      for (const item of items) listEl.append(row(item));
    }

    async function add() {
      await read();
      if (items.length >= maxItems) {
        say("You can keep up to " + maxItems + ". Delete one first.");
        return;
      }
      const item = { id: CO.wutil.newId(), name: kind === "css" ? "New snippet" : "New script", enabled: kind === "css", pages: ["*"], [codeField]: "" };
      await write([...items, item], "Added " + item.name + ".");
      const box = listEl.querySelector('[data-id="' + item.id + '"] textarea');
      if (box) box.focus();
    }

    // Imported code is always saved switched off, so the student reads it
    // before it can run. Clashing ids get new ones.
    async function addImported(list) {
      await read();
      const incoming = check(list, { forceDisabled: true }).value.map((x) => ({ ...x, enabled: false }));
      const ids = new Set(items.map((x) => x.id));
      for (const x of incoming) {
        while (ids.has(x.id)) x.id = CO.wutil.newId();
        ids.add(x.id);
      }
      const merged = [...items, ...incoming].slice(0, maxItems);
      await write(merged);
      return incoming.length;
    }

    // A change from another page redraws; unsaved text comes back from
    // drafts, so it is never wiped.
    function external(raw) {
      const next = check(raw === undefined ? [] : raw).value;
      if (JSON.stringify(next) === JSON.stringify(items)) return;
      items = next;
      render();
    }

    return { read, render, add, addImported, external, items: () => items, say };
  }

  const cssList = createList({
    kind: "css",
    key: CO.KEYS.customCss,
    listEl: $("cssList"),
    statusEl: $("customStatus"),
    check: (raw, o) => CO.customCss.validateList(raw, o),
    codeLabel: "CSS code",
    codeField: "css",
    maxItems: CO.customCss.MAX_ITEMS,
    describe(text) {
      const st = CO.customCss.stats(text);
      let out = st.rules + (st.rules === 1 ? " rule." : " rules.");
      if (st.hasUrl) out += " Careful: url( makes the page ask that address for a file.";
      return out;
    },
  });
  const lists = { css: cssList };
  CO.editors = { createList, lists, codeBox, el };

  // Master switches live in settings.custom, written one change at a time.
  let chain = Promise.resolve();
  function updateSettings(change) {
    chain = chain.then(async () => {
      const { settings } = await store.load();
      change(settings);
      await store.save(settings);
    }).catch((err) => cssList.say(err.message));
    return chain;
  }

  const cssOn = $("customCssEnabled");
  cssOn.addEventListener("change", () => updateSettings((s) => { s.custom.cssEnabled = cssOn.checked; }));
  $("newCssSnippet").addEventListener("click", () => cssList.add().catch((err) => cssList.say(err.message)));

  // The code export is separate from the settings export, and says what it is.
  $("exportCustomCode").addEventListener("click", async () => {
    const ok = window.confirm("This file holds code. Only share it with people you trust, and never open code files from people you do not know.");
    if (!ok) return;
    const data = { app: "easel", kind: "customCode", version: 1, exportedAt: new Date().toISOString() };
    for (const [name, list] of Object.entries(lists)) data[name === "css" ? "customCss" : "userScripts"] = await list.read();
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const a = el("a", { href: url, download: "easelCustomCode.json" });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    cssList.say("Custom code exported.");
  });

  const importBox = $("customImportFile");
  importBox.addEventListener("change", async () => {
    const file = importBox.files && importBox.files[0];
    importBox.value = "";
    if (!file) return;
    try {
      if (file.size > MAX_FILE) throw new Error("The file is too big to be an Easel code file.");
      let parsed;
      try {
        parsed = JSON.parse(await file.text());
      } catch (_) {
        throw new Error("The file is not an Easel code file.");
      }
      if (!parsed || parsed.app !== "easel" || parsed.kind !== "customCode") throw new Error("The file is not an Easel code file.");
      const ok = window.confirm("This file holds code. It will be saved switched off, so you can read it first. Only turn on code you wrote or fully trust.");
      if (!ok) return;
      let count = 0;
      if (Array.isArray(parsed.customCss)) count += await cssList.addImported(parsed.customCss);
      if (lists.js && Array.isArray(parsed.userScripts)) count += await lists.js.addImported(parsed.userScripts);
      cssList.say(count + (count === 1 ? " item was" : " items were") + " imported, all switched off.");
    } catch (err) {
      cssList.say(err.message);
    }
  });

  ext.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    if (changes[CO.KEYS.customCss]) cssList.external(changes[CO.KEYS.customCss].newValue);
    if (changes[CO.KEYS.settings]) store.load().then(({ settings }) => { cssOn.checked = settings.custom.cssEnabled; }).catch(() => {});
  });

  store.load().then(({ settings }) => { cssOn.checked = settings.custom.cssEnabled; }).catch(() => {});
  cssList.read().then(() => cssList.render()).catch(() => {});
})();
