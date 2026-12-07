/*
 * embed.js: the settings page as the in page Customise panel. Loaded last,
 * and only does anything when start.js has had the nonce accepted (CO.embed).
 *
 * It turns the long page into six tabs built from the sections that are
 * already there: each section, or part of one, says which tab it belongs
 * to with data-tab, so no control is written twice and the full page keeps
 * its own order. It tells the drawer outside "ready" once, and "close" when
 * the student presses Escape, and it listens to nothing from outside:
 * whatever the Canvas page posts to this frame is ignored.
 */
(function () {
  const CO = globalThis.CO;
  if (!CO || !CO.embed || CO.embedTabs) return;

  const TABS = [
    ["themes", "Themes"], ["look", "Look"], ["widgets", "Widgets"],
    ["layout", "Layout"], ["courses", "Courses"], ["other", "Other"],
  ];

  const parentOrigin = CO.embed.parentOrigin;

  // Only these two words ever leave, to the exact Canvas origin the
  // service worker recorded for this tab, never to "*".
  function tell(type) {
    try {
      window.parent.postMessage({ easel: "customise", type }, parentOrigin);
    } catch (_) {
      // The drawer may be gone; nothing to tell.
    }
  }

  const main = document.querySelector("main");
  const bar = document.createElement("div");
  bar.className = "embedTabs";
  bar.setAttribute("role", "tablist");
  bar.setAttribute("aria-label", "Settings");
  main.id = main.id || "settingsMain";
  const buttons = TABS.map(([id, label]) => {
    const b = document.createElement("button");
    b.type = "button";
    b.id = "tab_" + id;
    b.textContent = label;
    b.setAttribute("role", "tab");
    b.setAttribute("aria-controls", main.id);
    b.dataset.tab = id;
    bar.appendChild(b);
    return b;
  });
  // Anything that can run code, reach a new site, import, reset or ask
  // for a permission (data-full-only in options.html) is not in the drawer
  // at all: the build leaves those sections out of embed.html, and start.js
  // does not load their scripts here. A Canvas page can lay things over the
  // drawer, so it must never be able to steer a click onto one of those.
  // They stay one click away in the full settings tab, which no page can
  // show or cover. Should a marked section ever reach this page anyway, it
  // is hidden, so it is not drawn and cannot take focus, and inert as well.
  for (const el of document.querySelectorAll("[data-full-only]")) {
    el.hidden = true;
    el.inert = true;
  }
  const more = document.createElement("div");
  more.className = "embedMore";
  const note = document.createElement("p");
  note.className = "help";
  note.textContent = "Custom code, school domains, calendar feeds, Google fonts, backup, the network log and Reset everything live in the full settings.";
  const full = document.createElement("button");
  full.type = "button";
  full.className = "embedFull";
  full.textContent = "Open full settings";
  full.addEventListener("click", () => {
    Promise.resolve(CO.ext.runtime.openOptionsPage()).catch(() => {});
  });
  more.append(note, full);
  main.before(bar);
  main.after(more);

  function show(id, focus) {
    for (const b of buttons) {
      const on = b.dataset.tab === id;
      b.setAttribute("aria-selected", String(on));
      b.tabIndex = on ? 0 : -1;
      if (on && focus) b.focus();
    }
    for (const el of document.querySelectorAll("main [data-tab]")) {
      el.classList.toggle("tabOff", !el.dataset.tab.split(" ").includes(id));
    }
    main.setAttribute("aria-labelledby", "tab_" + id);
    main.setAttribute("role", "tabpanel");
    window.scrollTo(0, 0);
  }

  bar.addEventListener("click", (e) => {
    const b = e.target.closest("[role=tab]");
    if (b) show(b.dataset.tab, false);
  });
  // Arrow keys, Home and End move between tabs, as a tab list promises.
  bar.addEventListener("keydown", (e) => {
    const i = buttons.indexOf(document.activeElement);
    if (i < 0) return;
    const n = buttons.length;
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1 + n, Home: 0, End: n - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    show(buttons[to % n].dataset.tab, true);
  });

  // Escape closes the drawer, unless it is closing something smaller first
  // (an open select or a dialog the browser handles itself).
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !e.defaultPrevented) tell("close");
  });

  // The page follows Canvas's own dark mode rather than the system's, so
  // the drawer matches the page around it. Worked out from the settings
  // here; nothing is read from the Canvas page.
  const deviceDark = window.matchMedia("(prefers-color-scheme: dark)");
  async function followCanvas() {
    const { settings } = await CO.getStore().load();
    const dark = CO.schedule.isDark(settings.appearance, new Date(), deviceDark.matches);
    document.documentElement.dataset.scheme = dark ? "dark" : "light";
  }
  const follow = () => followCanvas().catch(() => {});
  CO.ext.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes[CO.KEYS.settings]) follow();
  });
  deviceDark.addEventListener("change", follow);

  show("themes", false);
  CO.embedTabs = { TABS, show };
  // Ready only once the colours are right, so the drawer never flashes the
  // wrong scheme.
  follow().then(() => tell("ready"));
})();
