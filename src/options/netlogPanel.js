/*
 * netlogPanel.js: shows the Network log on the settings page and keeps it
 * current while the page is open, since a font download writes to it.
 */
(function () {
  const CO = globalThis.CO;
  const ext = CO.ext;
  const log = CO.netlog.createLog(ext.storage.local);
  const list = document.getElementById("netlogList");

  function when(t) {
    try {
      return new Date(t).toLocaleString();
    } catch (_) {
      return "";
    }
  }

  // A new element with its properties set, in the order given.
  const mk = (tag, props) => Object.assign(document.createElement(tag), props);

  async function render() {
    const entries = await log.list();
    if (!entries.length) {
      list.replaceChildren(mk("li", { className: "help empty", textContent: "Nothing has left your device" }));
      return;
    }
    list.replaceChildren(...entries.map((e) => {
      const li = mk("li", { className: "entry" });
      li.append(mk("span", { className: "when", textContent: when(e.t) }), mk("strong", { className: "host", textContent: e.host }),
        mk("span", { className: "purpose", textContent: ", " + e.purpose }));
      return li;
    }));
  }

  document.getElementById("netlogClear").addEventListener("click", () => {
    log.clear().then(render, () => {});
  });

  ext.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "local" && changes[CO.KEYS.networkLog]) render().catch(() => {});
  });

  CO.netlogPanel = { log, render };
  render().catch(() => {});
})();
