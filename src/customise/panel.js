/*
 * panel.js: the lazy "customise" module. A drawer over Canvas, on the right,
 * that shows Easel's own settings page in a frame, so every control is the
 * one the settings page already has and each change paints Canvas at once
 * through storage, the way it always does.
 *
 * Built to be reviewed for safety:
 * - It only opens in the top window of a page whose gate is open
 *   (data-co-state "on", CO.integrity not suspended), never on quiz or tool
 *   pages, and closes on safe mode, on co:teardown and when the gate shuts.
 * - Its host sits on <html> with a closed shadow root, so Canvas's scripts
 *   cannot reach into it. The frame's address, with its one use nonce, is
 *   only ever in that closed root.
 * - The frame and this file talk with postMessage. Nothing is sent into the
 *   frame at all. From the frame only two words are accepted, "ready" and
 *   "close", and only when the message comes from the frame's own window
 *   and from the extension's exact origin. The page's scripts can see those
 *   two words but cannot send them, and they carry nothing.
 * - If the frame is blocked (a strict page policy, or anything else) and
 *   says nothing within two seconds, the settings open in a small window
 *   instead. Schools on their own domains go straight to that window,
 *   because the manifest cannot list their addresses.
 */
(function () {
  const CO = globalThis.CO;
  if (!CO || CO.customise) return;

  // A new random id each time, so a page script cannot style or find the
  // drawer by a name it knew in advance.
  function newHostId() {
    const b = new Uint8Array(6);
    globalThis.crypto.getRandomValues(b);
    return "co" + Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  }
  const READY_MS = 2000;
  const TYPES = ["ready", "close"];

  const SURFACE = "var(--co-surface, #ffffff)";
  const TEXT = "var(--co-text, #273540)";
  const MUTED = "var(--co-text-muted, #6b7780)";
  const BORDER = "var(--co-border, #c7cdd1)";
  const ACCENT = "var(--co-accent, #0374b5)";
  const FONT = "system-ui,-apple-system,'Segoe UI',Roboto,sans-serif";
  const STYLE = [
    ":host{all:initial}",
    "*{box-sizing:border-box}",
    // Not modal: Canvas stays usable beside the drawer, so there is no
    // backdrop and nothing else on the page is made inert.
    ".drawer{position:fixed;top:0;right:0;bottom:0;width:min(420px,100vw);display:flex;flex-direction:column;font:14px/1.4 " + FONT + ";color:" + TEXT + ";"
      + "background:" + SURFACE + ";border-left:1px solid color-mix(in srgb," + BORDER + " 70%,transparent);box-shadow:-8px 0 32px -12px rgba(16,24,40,.28)}",
    "@media (max-width:639px){.drawer{width:100vw;border-left:0}}",
    ".head{display:flex;align-items:center;gap:6px;padding:10px 10px 10px 18px;border-bottom:1px solid color-mix(in srgb," + BORDER + " 55%,transparent)}",
    "h2{flex:1;margin:0;font-size:15px;font-weight:650;letter-spacing:.01em}",
    "h2:focus{outline:none}",
    "button{font:inherit;font-size:13px;font-weight:550;color:" + TEXT + ";background:transparent;border:1px solid transparent;border-radius:8px;padding:6px 10px;cursor:pointer}",
    "button:hover{background:color-mix(in srgb," + TEXT + " 7%,transparent)}",
    "button[aria-pressed=true]{background:color-mix(in srgb," + ACCENT + " 14%," + SURFACE + ")}",
    "button:focus-visible,h2:focus-visible{outline:2px solid " + ACCENT + ";outline-offset:2px}",
    ".body{position:relative;flex:1;min-height:0}",
    "iframe{display:block;width:100%;height:100%;border:0;background:" + SURFACE + "}",
    ".msg{margin:24px 18px;color:" + MUTED + "}",
    ".msg[hidden]{display:none}",
    // Hide to preview: the drawer steps aside and leaves a thin tab, so
    // the student sees Canvas with the change and comes back in one click.
    ".drawer.away{transform:translateX(100%);visibility:hidden}",
    ".tab{position:fixed;right:0;top:50%;transform:translateY(-50%);writing-mode:vertical-rl;padding:14px 8px;border-radius:10px 0 0 10px;"
      + "font:600 13px/1 " + FONT + ";color:" + TEXT + ";background:" + SURFACE + ";border:1px solid color-mix(in srgb," + BORDER + " 70%,transparent);border-right:0;box-shadow:-4px 0 16px -8px rgba(16,24,40,.3)}",
    ".tab[hidden]{display:none}",
    // The system setting always wins: without it the drawer slides, with
    // reduced motion it simply appears.
    "@media (prefers-reduced-motion: no-preference){.drawer{transition:transform .2s cubic-bezier(.2,.8,.2,1),visibility .2s}.drawer.enter{transform:translateX(24px);opacity:0}}",
    "@media print{:host{display:none}}",
  ].join("\n");

  // The message rule, on its own so it has tests: the frame's own window,
  // the extension's exact origin, a plain object of exactly two keys and
  // one of the known words. Anything else is ignored.
  function readMessage(event, frameWindow, extOrigin) {
    if (!event || !frameWindow || event.source !== frameWindow) return null;
    if (typeof extOrigin !== "string" || event.origin !== extOrigin) return null;
    const d = event.data;
    if (!d || typeof d !== "object" || Array.isArray(d)) return null;
    // Exactly two own keys, read as own values, so nothing inherited or
    // extra can ride along.
    const keys = Object.keys(d).sort().join(",");
    if (keys !== "easel,type" || d.easel !== "customise" || typeof d.type !== "string" || !TYPES.includes(d.type)) return null;
    return d.type;
  }

  function mayOpen(doc, win) {
    if (!win || win.top !== win) return false;
    if (doc.documentElement.dataset.coState !== "on") return false;
    return !CO.integrity.current(doc).suspended;
  }

  let current = null;

  function create(doc, win, opener) {
    const ext = CO.ext;
    const host = doc.createElement("div");
    host.id = newHostId();
    // The test build marks the host so the tests can find it; the release
    // build has no fixed name at all.
    if (CO.openRoots) host.dataset.coTest = "customise";
    // Inline and important, so a page rule cannot make the drawer see
    // through, move it, blur it, clip it or let clicks pass to something
    // laid over it (click redress). A page script could still change this
    // attribute, which is why the drawer holds no dangerous controls.
    host.style.cssText = "position:fixed!important;top:0!important;right:0!important;width:0!important;height:0!important;z-index:2147483000!important;"
      + "display:block!important;margin:0!important;padding:0!important;border:0!important;"
      + "opacity:1!important;transform:none!important;filter:none!important;clip-path:none!important;visibility:visible!important;"
      + "pointer-events:auto!important;contain:none!important;";
    const root = CO.attachRoot(host);
    const sheet = doc.createElement("style");
    sheet.textContent = STYLE;
    try {
      const s = new win.CSSStyleSheet();
      s.replaceSync(STYLE);
      root.adoptedStyleSheets = [s];
    } catch (_) {
      root.appendChild(sheet);
    }
    const make = (tag, cls, text) => {
      const e = doc.createElement(tag);
      if (cls) e.className = cls;
      if (text !== undefined) e.textContent = text;
      return e;
    };
    const drawer = make("div", "drawer enter");
    drawer.setAttribute("role", "dialog");
    drawer.setAttribute("aria-label", "Customise Canvas");
    const head = make("div", "head");
    const title = make("h2", "", "Customise");
    title.tabIndex = -1;
    const peek = make("button", "peek", "Hide to preview");
    peek.type = "button";
    peek.setAttribute("aria-pressed", "false");
    const close = make("button", "close", "Close");
    close.type = "button";
    close.setAttribute("aria-label", "Close Customise");
    head.append(title, peek, close);
    const body = make("div", "body");
    const msg = make("p", "msg", "Opening settings");
    msg.setAttribute("role", "status");
    body.append(msg);
    drawer.append(head, body);
    const tab = make("button", "tab", "Customise");
    tab.type = "button";
    tab.hidden = true;
    tab.setAttribute("aria-label", "Show Customise again");
    root.append(drawer, tab);
    doc.documentElement.appendChild(host);

    let frame = null;
    let extOrigin = "";
    let ready = false;
    let timer = null;
    let loads = 0;
    let closed = false;

    function say(text) {
      msg.textContent = text;
      msg.hidden = false;
    }

    function removeFrame() {
      if (frame) frame.remove();
      frame = null;
    }

    // The fallback window. The drawer says so in plain words and stays
    // until the student closes it.
    function toWindow(text) {
      removeFrame();
      say(text);
      Promise.resolve(ext.runtime.sendMessage({ type: "customise:window" })).catch(() => {
        say("Settings could not open here. Open them from the Easel button in the toolbar.");
      });
    }

    function onMessage(event) {
      const type = readMessage(event, frame && frame.contentWindow, extOrigin);
      if (!type) return;
      if (type === "ready" && !ready) {
        ready = true;
        win.clearTimeout(timer);
        msg.hidden = true;
        frame.style.visibility = "visible";
      } else if (type === "close") {
        api.close();
      }
    }

    function setAway(away) {
      drawer.classList.toggle("away", away);
      peek.setAttribute("aria-pressed", String(away));
      tab.hidden = !away;
      (away ? tab : peek).focus();
    }

    function onKey(e) {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      api.close();
    }

    const onTeardown = CO.guard(() => api.close(), "customise teardown");
    const onStorage = CO.guard((changes, areaName) => {
      if (areaName === "local" && changes[CO.KEYS.safeMode] && changes[CO.KEYS.safeMode].newValue === true) api.close();
    }, "customise safe mode");
    // Closes when the gate shuts, and when a page script removes the host,
    // so nothing is left half open and Customise can open again.
    const gate = new win.MutationObserver(CO.guard(() => {
      if (!host.isConnected || !mayOpen(doc, win)) api.close();
    }, "customise gate"));

    const api = {
      host,
      close() {
        if (closed) return;
        closed = true;
        win.clearTimeout(timer);
        win.removeEventListener("message", onMessage);
        doc.removeEventListener("co:teardown", onTeardown);
        ext.storage.onChanged.removeListener(onStorage);
        gate.disconnect();
        removeFrame();
        host.remove();
        current = null;
        if (opener && opener.isConnected) opener.focus();
      },
      async start() {
        win.addEventListener("message", onMessage);
        doc.addEventListener("co:teardown", onTeardown);
        ext.storage.onChanged.addListener(onStorage);
        gate.observe(doc.documentElement, { attributes: true, attributeFilter: ["data-co-state"], childList: true });
        drawer.addEventListener("keydown", onKey);
        tab.addEventListener("keydown", onKey);
        close.addEventListener("click", () => api.close());
        peek.addEventListener("click", () => setAway(peek.getAttribute("aria-pressed") !== "true"));
        tab.addEventListener("click", () => setAway(false));
        win.requestAnimationFrame(() => drawer.classList.remove("enter"));
        title.focus();
        let r = null;
        try {
          r = await ext.runtime.sendMessage({ type: "customise:mint" });
        } catch (_) {
          r = null;
        }
        if (closed) return;
        if (!r || !r.ok) {
          say("Settings cannot open on this page.");
          return;
        }
        if (r.mode !== "frame") {
          toWindow("Your school's address cannot show settings inside the page, so they open in a new window.");
          return;
        }
        extOrigin = r.origin;
        frame = doc.createElement("iframe");
        frame.title = "Easel settings";
        // Hidden until the page inside says it is ready, so a blocked
        // frame never shows the browser's error page in the drawer.
        frame.style.visibility = "hidden";
        // The settings page never moves itself, so a second load means
        // something else sent the frame elsewhere: it is closed at once.
        frame.addEventListener("load", () => {
          loads += 1;
          if (loads > 1) {
            ready = false;
            removeFrame();
            say("Settings were closed because the page tried to change them. Open Customise again.");
          }
        });
        frame.src = r.url;
        body.insertBefore(frame, msg);
        timer = win.setTimeout(() => {
          if (!ready && !closed) toWindow("Opening Settings in a new window, because this page does not allow them inside it.");
        }, READY_MS);
      },
    };
    return api;
  }

  // Opens the drawer, or brings it back if it is already open. Returns
  // false where it may not open.
  function open(opts = {}) {
    const doc = globalThis.document;
    const win = globalThis.window;
    if (!doc || !mayOpen(doc, win)) return false;
    if (current && !current.host.isConnected) current.close();
    if (current) {
      const t = CO.rootOf(current.host);
      const away = t && t.querySelector(".drawer.away");
      if (away) t.querySelector(".tab").click();
      else if (t) t.querySelector("h2").focus();
      return true;
    }
    current = create(doc, win, opts.opener || null);
    CO.guard(() => current && current.start(), "customise start")();
    return true;
  }

  function close() {
    if (current) current.close();
  }

  CO.customise = { READY_MS, TYPES, readMessage, mayOpen, open, close, isOpen: () => Boolean(current) };
})();
