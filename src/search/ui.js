/*
 * ui.js: the search dialog. It lives in its own shadow root so Canvas CSS
 * cannot reach it, builds every result from text nodes, and only ever
 * navigates to a path on this site or to a saved https bookmark.
 */
(function () {
  const CO = globalThis.CO;
  const S = (CO.search = CO.search || {});
  if (S.open) return;

  const HOST_ID = "coSearchHost";
  const LIST_ID = "coSearchList";
  const DEBOUNCE_MS = 300;
  const MIN_REMOTE = 2;
  const LOCAL_LIMIT = 12;
  const REMOTE_LIMIT = 8;
  const KIND_LABELS = { course: "Course", nav: "Menu", page: "Page", assignment: "Assignment", bookmark: "Quick link", action: "Action" };

  const SURFACE = "var(--co-surface, #ffffff)";
  const RAISED = "var(--co-surface-raised, #f5f5f5)";
  const TEXT = "var(--co-text, #273540)";
  const MUTED = "var(--co-text-muted, #6b7780)";
  const BORDER = "var(--co-border, #c7cdd1)";
  const ACCENT = "var(--co-accent, #0374b5)";
  const ON_ACCENT = "var(--co-on-accent, #ffffff)";
  const STYLE = [
    ":host{all:initial}",
    "*{box-sizing:border-box}",
    ".backdrop{position:fixed;inset:0;background:rgba(0,0,0,.35)}",
    ".dialog{position:fixed;top:12vh;left:50%;transform:translateX(-50%);width:min(640px,calc(100vw - 24px));max-height:70vh;display:flex;flex-direction:column;"
      + "background:" + SURFACE + ";color:" + TEXT + ";border:1px solid " + BORDER + ";border-radius:10px;box-shadow:0 8px 32px rgba(0,0,0,.3);"
      + "font:14px/1.4 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}",
    "@media (prefers-reduced-motion: no-preference){.dialog{animation:coFade .12s ease-out}@keyframes coFade{from{opacity:0}to{opacity:1}}}",
    ".top{display:flex;gap:6px;padding:10px;border-bottom:1px solid " + BORDER + "}",
    "input{flex:1;min-width:0;font:inherit;font-size:16px;padding:6px 8px;color:" + TEXT + ";background:" + SURFACE + ";border:1px solid " + BORDER + ";border-radius:6px}",
    "button{font:inherit;color:" + TEXT + ";background:" + RAISED + ";border:1px solid " + BORDER + ";border-radius:6px;padding:4px 10px;cursor:pointer}",
    "input:focus-visible,button:focus-visible{outline:2px solid " + ACCENT + ";outline-offset:1px}",
    "ul{list-style:none;margin:0;padding:4px;overflow:auto}",
    "li{display:flex;align-items:baseline;gap:8px;padding:6px 8px;border-radius:6px;cursor:pointer}",
    "li[aria-selected=true]{background:" + ACCENT + ";color:" + ON_ACCENT + "}",
    "li[aria-selected=true] .hint,li[aria-selected=true] .kind{color:inherit}",
    ".kind{flex:none;font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:" + MUTED + ";min-width:6.5em}",
    ".title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
    ".hint{flex:none;font-size:12px;color:" + MUTED + "}",
    "mark{background:transparent;color:inherit;font-weight:700;text-decoration:underline}",
    ".status{margin:0;padding:6px 12px;font-size:12px;color:" + MUTED + ";border-top:1px solid " + BORDER + "}",
    ".status:empty{display:none}",
    "@media print{:host{display:none}}",
  ].join("\n");

  let state = null;

  function make(doc, tag, cls, text) {
    const el = doc.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  const deepActive = CO.deepActive;

  function readSettings(raw) {
    const m = CO.schema.migrate(raw);
    return m.invalid || m.tooNew ? CO.schema.defaults() : CO.schema.validate(m.value).value;
  }

  // Matched letters become <mark> elements between plain text nodes, so a
  // title is never parsed as markup.
  function highlighted(doc, text, positions) {
    const span = make(doc, "span", "title");
    const marks = new Set(positions);
    let run = "";
    let inMark = false;
    const flush = () => {
      if (!run) return;
      if (inMark) span.appendChild(make(doc, "mark", "", run));
      else span.appendChild(doc.createTextNode(run));
      run = "";
    };
    for (let i = 0; i < text.length; i++) {
      const m = marks.has(i);
      if (m !== inMark) {
        flush();
        inMark = m;
      }
      run += text[i];
    }
    flush();
    return span;
  }

  function linksIn(doc, key) {
    const el = CO.selectors.elements[key];
    if (!el || el.status === "missing") return [];
    let found = [];
    try {
      found = [...doc.querySelectorAll(el.css + " a[href]")];
    } catch (_) {
      return [];
    }
    return found.map((a) => ({ text: a.textContent, href: a.href }));
  }

  // Paths are checked again here, right before leaving the page.
  function go(win, item) {
    const p = item.path;
    if (item.kind === "bookmark" && /^https:\/\//i.test(p) && CO.schema.validBookmarkUrl(p)) {
      win.location.assign(p);
      return;
    }
    if (typeof p !== "string" || !p.startsWith("/") || p.startsWith("//") || p.includes("\\")) return;
    const url = new URL(p, win.location.origin);
    if (url.origin === win.location.origin) win.location.assign(url.href);
  }

  function runAction(name) {
    const toggle = (change) => {
      const store = CO.getStore();
      return store.load().then(({ settings }) => {
        change(settings);
        return store.save(settings);
      });
    };
    if (name === "focus") return toggle((s) => { s.layout.focusMode = !s.layout.focusMode; });
    if (name === "privacy") return toggle((s) => { s.privacy.enabled = !s.privacy.enabled; });
    if (name === "dark") return toggle((s) => { s.appearance.mode = s.appearance.mode === "on" ? "off" : "on"; });
    if (name === "edit" && CO.shortcuts && CO.shortcuts.ACTIONS) return CO.shortcuts.ACTIONS.edit();
    // Content scripts cannot open the options page themselves.
    if (name === "settings") return CO.ext.runtime.sendMessage({ type: "options:open" });
    return undefined;
  }

  function open() {
    const doc = document;
    const win = window;
    if (win.top !== win || doc.documentElement.dataset.coState !== "on") return;
    if (CO.integrity.current(doc).suspended) return;
    if (state) {
      state.input.focus();
      return;
    }
    const opener = deepActive(doc);
    const host = doc.createElement("div");
    host.id = HOST_ID;
    host.style.cssText = "position:fixed!important;inset:0!important;z-index:2147483001!important;display:block!important;"
      + "margin:0!important;padding:0!important;border:0!important;background:none!important;";
    const root = CO.attachRoot(host);
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(STYLE);
      root.adoptedStyleSheets = [sheet];
    } catch (_) {
      root.appendChild(make(doc, "style", "", STYLE));
    }
    const backdrop = make(doc, "div", "backdrop");
    const dialog = make(doc, "div", "dialog");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-label", "Search Easel and this course");
    const top = make(doc, "div", "top");
    const input = make(doc, "input");
    input.type = "text";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.maxLength = 100;
    input.placeholder = "Search courses, pages and actions";
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-label", "Search");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-controls", LIST_ID);
    input.setAttribute("aria-expanded", "false");
    const closeBtn = make(doc, "button", "", "Close");
    closeBtn.type = "button";
    closeBtn.setAttribute("aria-label", "Close search");
    top.append(input, closeBtn);
    const list = make(doc, "ul");
    list.id = LIST_ID;
    list.setAttribute("role", "listbox");
    list.setAttribute("aria-label", "Results");
    const status = make(doc, "p", "status");
    status.setAttribute("role", "status");
    dialog.append(top, list, status);
    root.append(backdrop, dialog);
    doc.documentElement.appendChild(host);

    const isMac = Boolean(CO.shortcuts && CO.shortcuts.isMac);
    const courseId = S.sources.courseIdFromPath(win.location.pathname);
    let settings = CO.schema.defaults();
    let courses = [];
    let shown = [];
    let active = 0;
    let remote = { term: "", items: [] };
    let timer = null;
    let busy = false;
    let pending = null;

    function localItems() {
      return [
        ...S.sources.fromLinks(linksIn(doc, "sectionTabs"), win.location.origin, "page"),
        ...S.sources.fromCourses(courses, settings.courses),
        ...S.sources.fromLinks(linksIn(doc, "globalNavList"), win.location.origin, "nav"),
        ...S.sources.fromBookmarks(settings.bookmarks),
        ...S.sources.fromActions(settings, isMac),
      ];
    }

    function term() {
      return input.value.trim();
    }

    function setActive(i) {
      const opts = list.children;
      if (!opts.length) {
        input.removeAttribute("aria-activedescendant");
        return;
      }
      active = (i + opts.length) % opts.length;
      for (let k = 0; k < opts.length; k++) opts[k].setAttribute("aria-selected", String(k === active));
      input.setAttribute("aria-activedescendant", opts[active].id);
      opts[active].scrollIntoView({ block: "nearest" });
    }

    function render() {
      const q = term();
      const local = S.rank(q, localItems(), LOCAL_LIMIT);
      const seen = new Set(local.map((r) => r.item.path));
      const extra = [];
      if (remote.term && q.toLowerCase().startsWith(remote.term.toLowerCase())) {
        for (const item of remote.items) {
          if (extra.length >= REMOTE_LIMIT || seen.has(item.path)) continue;
          seen.add(item.path);
          const s = S.score(q, item.title);
          // Answers for a shorter word stay only while they still match.
          if (!s) continue;
          extra.push({ item, positions: s.positions });
        }
      }
      shown = [...local, ...extra];
      list.replaceChildren(...shown.map((r, i) => {
        const li = make(doc, "li");
        li.id = "coOpt" + i;
        li.setAttribute("role", "option");
        li.setAttribute("aria-selected", "false");
        li.append(make(doc, "span", "kind", KIND_LABELS[r.item.kind] || ""), highlighted(doc, r.item.title, r.positions));
        if (r.item.hint) li.appendChild(make(doc, "span", "hint", r.item.hint));
        return li;
      }));
      input.setAttribute("aria-expanded", String(shown.length > 0));
      // The count tells a screen reader user the list changed. A course
      // search still running keeps its own message.
      if (!shown.length) status.textContent = q ? "Nothing found" : "";
      else if (!busy) status.textContent = shown.length + (shown.length === 1 ? " result" : " results");
      setActive(0);
    }

    // One course search at a time. A newer term replaces any term still
    // waiting, so fast typing can never queue requests.
    async function runRemote(t) {
      busy = true;
      status.textContent = "Searching this course";
      let items = [];
      try {
        items = await CO.api.searchCourse(courseId, t);
      } catch (_) {
        items = [];
      }
      busy = false;
      if (!state) return;
      status.textContent = "";
      if (t === term()) {
        remote = { term: t, items };
        render();
      }
      const next = pending;
      pending = null;
      if (next && next !== t && next === term()) runRemote(next);
    }

    function scheduleRemote() {
      if (timer) win.clearTimeout(timer);
      timer = null;
      const t = term();
      if (!courseId || t.length < MIN_REMOTE || !CO.api || typeof CO.api.searchCourse !== "function") return;
      timer = win.setTimeout(CO.guard(() => {
        timer = null;
        if (t !== term() || t === remote.term) return;
        if (busy) pending = t;
        else runRemote(t);
      }, "search remote"), DEBOUNCE_MS);
    }

    function activate(i) {
      const r = shown[i];
      if (!r) return;
      const item = r.item;
      close();
      if (item.kind === "action") CO.guard(() => runAction(item.path.slice(7)), "search action")();
      else go(win, item);
    }

    function close() {
      if (!state) return;
      if (timer) win.clearTimeout(timer);
      timer = null;
      state = null;
      host.remove();
      if (opener && opener.isConnected && typeof opener.focus === "function") {
        try {
          opener.focus();
        } catch (_) {
          // An element that cannot take focus just leaves it on the page.
        }
      }
    }

    input.addEventListener("input", CO.guard(() => {
      render();
      scheduleRemote();
    }, "search input"));

    // Keys stop here, so Canvas, edit mode and focus mode never see them.
    dialog.addEventListener("keydown", CO.guard((e) => {
      e.stopPropagation();
      if (e.isComposing) return;
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      } else if (e.key === "ArrowDown" && e.target === input) {
        e.preventDefault();
        setActive(active + 1);
      } else if (e.key === "ArrowUp" && e.target === input) {
        e.preventDefault();
        setActive(active - 1);
      } else if (e.key === "Enter" && e.target === input) {
        e.preventDefault();
        activate(active);
      } else if (e.key === "Tab") {
        e.preventDefault();
        (root.activeElement === input ? closeBtn : input).focus();
      }
    }, "search keys"));
    dialog.addEventListener("keyup", (e) => e.stopPropagation());
    dialog.addEventListener("keypress", (e) => e.stopPropagation());

    list.addEventListener("click", CO.guard((e) => {
      const li = e.target && e.target.closest ? e.target.closest("[role=option]") : null;
      if (li) activate([...list.children].indexOf(li));
    }, "search click"));
    list.addEventListener("mousemove", CO.guard((e) => {
      const li = e.target && e.target.closest ? e.target.closest("[role=option]") : null;
      const i = li ? [...list.children].indexOf(li) : -1;
      if (i >= 0 && i !== active) setActive(i);
    }, "search hover"));
    // Keeps focus in the input while a result is clicked.
    list.addEventListener("mousedown", (e) => e.preventDefault());
    backdrop.addEventListener("click", CO.guard(close, "search outside"));
    closeBtn.addEventListener("click", CO.guard(close, "search close"));

    state = { host, input, close };
    render();
    input.focus();

    Promise.resolve(CO.ext.storage.local.get([CO.KEYS.settings])).then((got) => {
      if (!state) return;
      settings = readSettings(got && got[CO.KEYS.settings]);
      render();
    }, () => {});
    if (CO.api && typeof CO.api.courses === "function") {
      Promise.resolve(CO.api.courses()).then((list) => {
        if (!state) return;
        courses = Array.isArray(list) ? list : [];
        render();
      }, () => {});
    }
  }

  function close() {
    if (state) state.close();
  }

  S.open = open;
  S.close = close;
  S.isOpen = () => Boolean(state);
})();
