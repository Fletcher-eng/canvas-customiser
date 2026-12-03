/*
 * keys.js: keyboard shortcut combos as plain data. Settings, the options
 * page and the page listener all read combos through here, so a stored
 * combo means the same thing everywhere.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});
  if (CO.keys) return;

  // Ctrl and Cmd both mean "Mod", so one stored combo works on every computer.
  const MOD_WORDS = new Set(["mod", "ctrl", "control", "cmd", "command", "meta"]);
  const ALT_WORDS = new Set(["alt", "option", "opt"]);
  const NAMED = { escape: "Escape", esc: "Escape", enter: "Enter", return: "Enter", space: "Space" };
  const PUNCT = new Set(["/", ".", ",", ";", "[", "]"]);
  // What event.code says for keys whose character a modifier can change,
  // such as Option+P giving "π" on a Mac.
  const CODE_PUNCT = { Slash: "/", Period: ".", Comma: ",", Semicolon: ";", BracketLeft: "[", BracketRight: "]" };

  function keyName(part) {
    const low = part.toLowerCase();
    if (/^[a-z0-9]$/.test(low)) return low.toUpperCase();
    if (/^f([1-9]|1[0-2])$/.test(low)) return "F" + low.slice(1);
    if (PUNCT.has(part)) return part;
    return Object.prototype.hasOwnProperty.call(NAMED, low) ? NAMED[low] : null;
  }

  // Keys the browser keeps for itself (so the shortcut would never fire) or
  // that pages need (copy, paste, undo), and the safe mode command.
  function why(c) {
    if (c.alt && c.shift && !c.ctrlOrMeta && c.key === "S") return "That combo turns safe mode on and off.";
    if ((c.ctrlOrMeta && !c.alt && /^[CVXAZYWTNR]$/.test(c.key)) || c.key === "F5" || (c.alt && c.key === "F4")) return "That combo belongs to the browser.";
    return null;
  }

  function parse(text) {
    const c = read(text);
    return c && !why(c) ? c : null;
  }

  function reserved(text) {
    const c = read(text);
    return c ? why(c) : null;
  }

  function read(text) {
    if (typeof text !== "string" || text.length > 40) return null;
    const parts = text.split("+").map((p) => p.trim());
    const combo = { ctrlOrMeta: false, alt: false, shift: false, key: "" };
    for (const part of parts) {
      if (part === "") return null;
      const low = part.toLowerCase();
      let flag = null;
      if (MOD_WORDS.has(low)) flag = "ctrlOrMeta";
      else if (ALT_WORDS.has(low)) flag = "alt";
      else if (low === "shift") flag = "shift";
      if (flag) {
        if (combo[flag]) return null;
        combo[flag] = true;
        continue;
      }
      const key = keyName(part);
      if (!key || combo.key) return null;
      combo.key = key;
    }
    if (!combo.key) return null;
    // Shift alone only types a capital letter, so a real shortcut needs Mod
    // or Alt. F keys type nothing, so they may stand alone.
    if (!combo.ctrlOrMeta && !combo.alt && !/^F\d/.test(combo.key)) return null;
    return combo;
  }

  function join(combo, words) {
    const out = [];
    if (combo.ctrlOrMeta) out.push(words.mod);
    if (combo.alt) out.push(words.alt);
    if (combo.shift) out.push("Shift");
    out.push(combo.key);
    return out.join("+");
  }

  function normalise(text) {
    if (typeof text === "string" && text.trim() === "") return "";
    const combo = parse(text);
    return combo ? join(combo, { mod: "Mod", alt: "Alt" }) : null;
  }

  function format(combo, isMac) {
    if (!combo || !combo.key) return "";
    return join(combo, isMac ? { mod: "Cmd", alt: "Option" } : { mod: "Ctrl", alt: "Alt" });
  }

  function keyFromEvent(e) {
    if (typeof e.key !== "string") return null;
    if (e.key === " ") return "Space";
    return keyName(e.key);
  }

  function keyFromCode(code) {
    if (typeof code !== "string") return null;
    let m = /^Key([A-Z])$/.exec(code);
    if (m) return m[1];
    m = /^Digit([0-9])$/.exec(code);
    if (m) return m[1];
    if (code === "Space") return "Space";
    return Object.prototype.hasOwnProperty.call(CODE_PUNCT, code) ? CODE_PUNCT[code] : null;
  }

  function matches(combo, e, isMac) {
    if (!combo || !e || e.repeat || e.isComposing || e.key === "Process") return false;
    const mod = isMac ? Boolean(e.metaKey) : Boolean(e.ctrlKey);
    const other = isMac ? Boolean(e.ctrlKey) : Boolean(e.metaKey);
    if (other || mod !== combo.ctrlOrMeta || Boolean(e.altKey) !== combo.alt || Boolean(e.shiftKey) !== combo.shift) return false;
    const want = combo.key.toUpperCase();
    // The typed letter decides when there is one, so on Dvorak or AZERTY a
    // key never also fires the shortcut of the QWERTY key in its place.
    const byKey = keyFromEvent(e);
    if (byKey && /^[A-Z0-9]$/.test(byKey)) return byKey === want;
    if (byKey && byKey.toUpperCase() === want) return true;
    const byCode = keyFromCode(e.code);
    return Boolean(byCode) && byCode.toUpperCase() === want;
  }

  // The options page records a new combo from a real key press, as the
  // same letter matches reads: typed letter first, else the physical key.
  function eventText(e, isMac) {
    if (!e || typeof e.key !== "string" || ["Shift", "Control", "Alt", "Meta", "AltGraph", "OS"].includes(e.key)) return null;
    const typed = keyFromEvent(e);
    const key = (typed && /^[A-Z0-9]$/.test(typed) ? typed : null) || keyFromCode(e.code) || typed;
    if (!key) return null;
    const parts = [];
    if (isMac ? e.metaKey : e.ctrlKey) parts.push("Mod");
    if (e.altKey) parts.push("Alt");
    if (e.shiftKey) parts.push("Shift");
    parts.push(key);
    return parts.join("+");
  }

  function fromEvent(e, isMac) {
    const t = eventText(e, isMac);
    return t ? normalise(t) : null;
  }

  function conflicts(shortcuts) {
    if (!shortcuts || typeof shortcuts !== "object") return [];
    const groups = new Map();
    for (const name of Object.keys(shortcuts)) {
      const n = normalise(shortcuts[name]);
      if (!n) continue;
      if (!groups.has(n)) groups.set(n, []);
      groups.get(n).push(name);
    }
    return [...groups.values()].filter((g) => g.length > 1);
  }

  CO.keys = { parse, reserved, format, normalise, matches, conflicts, fromEvent, eventText };
})();
