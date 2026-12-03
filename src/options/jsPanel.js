/*
 * jsPanel.js: the Custom JavaScript section. Scripts run only through the
 * browser's userScripts API, which needs a permission and, in Chrome 138
 * and newer, the "Allow User Scripts" switch for Easel. Every state gets a
 * plain sentence and the next step, so the panel is never blank.
 */
(function () {
  const CO = globalThis.CO;
  const ext = CO.ext;
  const area = ext.storage.local;
  const store = CO.getStore();
  const E = CO.editors;
  const el = E.el;
  const $ = (id) => document.getElementById(id);
  const panel = $("jsSetup");

  const WARNING = "Custom code can read everything on the page, including your grades and messages. "
    + "Only use code you wrote yourself or fully trust. Easel only starts it on pages it may touch, never on a quiz or tool page, "
    + "but a script that is already running keeps running until you reload, unless it listens for easel.onSuspend.\n\nTurn on custom scripts?";

  const list = E.createList({
    kind: "js",
    key: CO.KEYS.userScriptsData,
    listEl: $("jsList"),
    statusEl: $("customStatus"),
    check: (raw, o) => CO.userScripts.validateScripts(raw, o),
    codeLabel: "JavaScript code",
    codeField: "code",
    maxItems: CO.userScripts.MAX_SCRIPTS,
    describe(text) {
      const n = text === "" ? 0 : text.split("\n").length;
      return n + (n === 1 ? " line." : " lines.");
    },
  });
  E.lists.js = list;

  function send(message) {
    return Promise.resolve().then(() => ext.runtime.sendMessage(message)).catch(() => null);
  }

  function button(text, onClick) {
    const b = el("button", { type: "button", text });
    b.addEventListener("click", onClick);
    return b;
  }

  // The permission prompt only opens while the click is being handled, so
  // the request is the first thing awaited.
  async function allow() {
    let granted = false;
    try {
      granted = await ext.permissions.request({ permissions: ["userScripts"] });
    } catch (_) {
      granted = false;
    }
    if (!granted) panel.append(el("p", { text: "Chrome did not allow it. You can try again at any time." }));
    await send({ type: "userScripts:sync" });
    await refresh();
  }

  function show(reply) {
    panel.replaceChildren();
    const state = reply && reply.ok && reply.availability ? reply.availability.state : null;
    if (state === "unsupported") {
      panel.append(el("p", { text: "This browser cannot run custom scripts. They need Chrome 135 or newer. Custom CSS still works." }));
    } else if (state === "noPermission") {
      panel.append(el("p", { text: "Easel needs your permission to run custom scripts. Chrome will ask you once." }),
        button("Allow custom scripts", allow));
    } else if (state === "switchOff") {
      const address = el("input", { type: "text", id: "jsExtensionsAddress", readOnly: true, value: "chrome://extensions/?id=" + ext.runtime.id });
      panel.append(el("p", { text: "One more step: Chrome needs the \"Allow User Scripts\" switch for Easel." }),
        el("ol", {},
          el("li", { text: "Copy this address and open it in a new tab (Chrome blocks links to it):" }),
          el("li", { text: "Turn on \"Allow User Scripts\" on Easel's page." }),
          el("li", { text: "Come back here and press Check again." })),
        el("label", { htmlFor: "jsExtensionsAddress", text: "Extensions page address" }), address,
        el("p", { class: "help", text: "Older Chrome versions (before 138) have no such switch. Turn on Developer mode at the top right of the extensions page instead." }),
        button("Check again", () => { send({ type: "userScripts:sync" }).then(refresh); }));
    } else if (state === "ready") {
      const c = reply.counts || {};
      const total = Number(c.scripts) || 0;
      const on = Number(c.enabled) || 0;
      panel.append(el("p", { text: "Custom scripts are ready. " + on + " of " + total + (total === 1 ? " script is on." : " scripts are on.") }));
    } else {
      panel.append(el("p", { text: "Easel could not check whether custom scripts can run." }),
        button("Check again", () => { refresh(); }));
    }
  }

  async function refresh() {
    show(await send({ type: "userScripts:status" }));
  }

  // Errors are shown as text only; a message can hold anything.
  async function showErrors(raw) {
    const errorsEl = $("jsErrors");
    const errors = Array.isArray(raw) ? raw : ((await area.get([CO.KEYS.userScriptErrors])) || {})[CO.KEYS.userScriptErrors];
    const names = Object.fromEntries(list.items().map((s) => [s.id, s.name]));
    errorsEl.replaceChildren();
    const rows = Array.isArray(errors) ? errors : [];
    if (!rows.length) {
      errorsEl.append(el("li", { class: "help", text: "No errors." }));
      return;
    }
    for (const e of rows.slice(0, 30)) {
      if (!e || typeof e !== "object") continue;
      let when = "";
      try {
        when = new Date(Number(e.t)).toLocaleString();
      } catch (_) {
        when = "";
      }
      const name = names[e.id] || "A deleted script";
      errorsEl.append(el("li", { text: when + ". " + name + ": " + String(e.message).slice(0, 300) }));
    }
  }

  const master = $("customJsEnabled");
  master.addEventListener("change", async () => {
    if (master.checked && !window.confirm(WARNING)) {
      master.checked = false;
      return;
    }
    try {
      const { settings } = await store.load();
      settings.custom.jsEnabled = master.checked;
      await store.save(settings);
    } catch (err) {
      list.say(err.message);
    }
  });

  $("newJsScript").addEventListener("click", () => list.add().catch((err) => list.say(err.message)));
  $("clearJsErrors").addEventListener("click", () => {
    area.set({ [CO.KEYS.userScriptErrors]: [] }).then(() => showErrors([])).catch((err) => list.say(err.message));
  });

  ext.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    if (changes[CO.KEYS.userScriptsData]) {
      list.external(changes[CO.KEYS.userScriptsData].newValue);
      refresh();
    }
    if (changes[CO.KEYS.userScriptErrors]) showErrors(changes[CO.KEYS.userScriptErrors].newValue || []);
    if (changes[CO.KEYS.settings]) store.load().then(({ settings }) => { master.checked = settings.custom.jsEnabled; }).catch(() => {});
  });

  CO.jsPanel = { refresh, show };
  store.load().then(({ settings }) => { master.checked = settings.custom.jsEnabled; }).catch(() => {});
  list.read().then(() => {
    list.render();
    return showErrors();
  }).catch(() => {});
  refresh();
})();
