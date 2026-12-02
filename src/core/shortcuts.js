/*
 * shortcuts.js: the one keydown listener for Easel's page shortcuts. It is
 * tiny on purpose and loads feature code (search, widgets) only when a
 * shortcut asks for it. Keys typed into anything editable are never taken,
 * so Ctrl+K in the rich text editor still makes a link.
 */
(function () {
  const CO = globalThis.CO;
  if (!CO || !CO.ext || !CO.ext.storage || typeof document === "undefined" || CO.shortcuts) return;
  if (window.top !== window) return;

  const ORDER = ["search", "privacy", "focus", "edit", "top"];
  const isMac = /Mac|iPhone|iPad|iPod/.test((navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || "");
  let combos = [];

  function readSettings(raw) {
    const m = CO.schema.migrate(raw);
    return m.invalid || m.tooNew ? CO.schema.defaults() : CO.schema.validate(m.value).value;
  }

  function setCombos(settings) {
    const s = settings.shortcuts || {};
    combos = ORDER.map((name) => ({ name, combo: CO.keys.parse(s[name]) })).filter((c) => c.combo);
  }

  function isEditable(el) {
    if (!el || el.nodeType !== 1) return false;
    const tag = el.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "IFRAME" || tag === "FRAME") return true;
    return el.isContentEditable === true;
  }

  // composedPath reaches into open shadow roots, so a box inside a widget
  // or the search dialog counts too. A focused frame owns its own keys.
  function typingTarget(e) {
    const path = typeof e.composedPath === "function" ? e.composedPath() : [e.target];
    if (path.some(isEditable)) return true;
    let active = document.activeElement;
    while (active && active.shadowRoot && active.shadowRoot.activeElement) active = active.shadowRoot.activeElement;
    return isEditable(active);
  }

  function pageAllowed() {
    if (CO.route.detect(location.pathname, CO.selectors.routes).neverTouch) return false;
    return document.documentElement.dataset.coState === "on";
  }

  let chain = Promise.resolve();
  function updateSettings(change) {
    chain = chain.then(async () => {
      const store = CO.getStore();
      const { settings } = await store.load();
      change(settings);
      await store.save(settings);
    }).catch(() => {});
    return chain;
  }

  async function openSearch() {
    if (!(CO.search && CO.search.open)) {
      const ok = await CO.lazyLoad("search");
      if (!ok) return;
    }
    if (CO.search && CO.search.open) CO.search.open();
  }

  async function toggleEdit() {
    if (!(CO.widgets && CO.widgets.edit)) {
      const ok = await CO.lazyLoad("widgets");
      if (!ok) return;
    }
    if (CO.widgets && CO.widgets.edit) CO.widgets.edit.toggle();
  }

  function scrollTop() {
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  }

  const ACTIONS = {
    search: openSearch,
    privacy: () => updateSettings((s) => { s.privacy.enabled = !s.privacy.enabled; }),
    focus: () => updateSettings((s) => { s.layout.focusMode = !s.layout.focusMode; }),
    edit: toggleEdit,
    top: scrollTop,
  };

  const onKey = CO.guard((e) => {
    if (e.repeat || e.isComposing || !combos.length || typingTarget(e) || !pageAllowed()) return;
    for (const { name, combo } of combos) {
      if (!CO.keys.matches(combo, e, isMac)) continue;
      e.preventDefault();
      CO.guard(ACTIONS[name], "shortcut " + name)();
      return;
    }
  }, "shortcuts");

  // Capture phase, so a page handler that stops the event cannot hide it.
  document.addEventListener("keydown", onKey, true);

  CO.ext.storage.onChanged.addListener(CO.guard((changes, areaName) => {
    if (areaName === "local" && changes[CO.KEYS.settings]) setCombos(readSettings(changes[CO.KEYS.settings].newValue));
  }, "shortcuts storage"));

  Promise.resolve(CO.ext.storage.local.get([CO.KEYS.settings]))
    .then((got) => setCombos(readSettings(got && got[CO.KEYS.settings])))
    .catch(() => {});

  CO.shortcuts = { isMac, ACTIONS, isEditable };
})();
