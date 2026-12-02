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

  async function render() {
    const entries = await log.list();
    if (!entries.length) {
      const li = document.createElement("li");
      li.className = "help empty";
      li.textContent = "Nothing has left your device";
      list.replaceChildren(li);
      return;
    }
    list.replaceChildren(...entries.map((e) => {
      const li = document.createElement("li");
      li.className = "entry";
      const time = document.createElement("span");
      time.className = "when";
      time.textContent = when(e.t);
      const host = document.createElement("strong");
      host.className = "host";
      host.textContent = e.host;
      const purpose = document.createElement("span");
      purpose.className = "purpose";
      purpose.textContent = ", " + e.purpose;
      li.append(time, host, purpose);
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
