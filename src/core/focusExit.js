/*
 * focusExit.js: the way out of focus mode. Focus mode hides every menu, so
 * the core always draws a small labelled button and listens for Escape
 * while it is on, even when no feature module could load. It lives in its
 * own shadow root on the html element, out of reach of Canvas CSS.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});
  if (CO.focusExit) return;

  const HOST_ID = "coFocusExitHost";
  const STYLE = [
    ":host{all:initial}",
    "button{position:fixed;top:8px;right:8px;font:13px/1.3 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;"
      + "padding:6px 12px;border-radius:16px;border:1px solid var(--co-border, #c7cdd1);background:var(--co-surface, #ffffff);"
      + "color:var(--co-text, #273540);box-shadow:0 1px 4px rgba(0,0,0,.2);cursor:pointer}",
    "button:focus-visible{outline:2px solid var(--co-accent, #0374b5);outline-offset:2px}",
    "@media print{:host{display:none}}",
  ].join("\n");

  function create(doc, onExit) {
    let host = null;
    let onKey = null;

    function build() {
      host = doc.createElement("div");
      host.id = HOST_ID;
      host.style.cssText = "position:fixed!important;top:0!important;right:0!important;width:0!important;height:0!important;"
        + "z-index:2147483000!important;display:block!important;margin:0!important;padding:0!important;border:0!important;";
      const root = CO.attachRoot(host);
      try {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(STYLE);
        root.adoptedStyleSheets = [sheet];
      } catch (_) {
        const style = doc.createElement("style");
        style.textContent = STYLE;
        root.appendChild(style);
      }
      const button = doc.createElement("button");
      button.type = "button";
      button.dataset.co = "focusExit";
      button.textContent = "Exit focus mode";
      button.setAttribute("aria-label", "Exit focus mode");
      button.addEventListener("click", CO.guard(onExit, "focusExit click"));
      root.appendChild(button);
    }

    function show() {
      if (!host) build();
      // Canvas or a page script can drop nodes it does not know.
      if (!host.isConnected && doc.documentElement) doc.documentElement.appendChild(host);
      if (!onKey) {
        // A Canvas dialog that handled Escape itself, or a text box being
        // typed in, keeps focus mode on.
        onKey = CO.guard((e) => {
          const typing = CO.shortcuts && CO.shortcuts.isEditable(CO.deepActive(doc));
          if (e.key === "Escape" && !e.defaultPrevented && !e.isComposing && !typing) onExit();
        }, "focusExit key");
        doc.addEventListener("keydown", onKey);
      }
    }

    function hide() {
      if (host && host.isConnected) host.remove();
      if (onKey) doc.removeEventListener("keydown", onKey);
      onKey = null;
    }

    return {
      sync(on) {
        if (on) show();
        else hide();
      },
      hide,
      isShown: () => Boolean(host && host.isConnected),
    };
  }

  CO.focusExit = { create, HOST_ID };
})();
