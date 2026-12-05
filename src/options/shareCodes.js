/*
 * shareCodes.js: themes and widget looks as short codes a student can paste
 * to a friend. A code is the same checked JSON a theme or look file holds,
 * squeezed with the browser's own deflate when it has one, then written in
 * URL safe base64 after a prefix that says what it is. Everything happens on
 * this page: a code is never sent anywhere and never holds courses, names,
 * ids or grades, because only theme and look fields go in.
 *
 * Pasting is as strict as importing a file: a wrong prefix, a code that is
 * too big, broken data, an unknown shape or a prototype key is refused, and
 * what passes is checked again by the theme or look rules before the page
 * shows what it would change and asks.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});
  if (CO.shareCodes) return;

  // A checked theme or look is far smaller; this is the cap after checks.
  const MAX_JSON = 4096;
  // Longer pasted text is refused before any decoding.
  const MAX_CODE = 12000;
  const BLOCKED = new Set(["__proto__", "constructor", "prototype"]);

  function blockedKey(v, depth = 0) {
    if (depth > 20 || v === null || typeof v !== "object") return false;
    for (const k of Object.keys(v)) if (BLOCKED.has(k) || blockedKey(v[k], depth + 1)) return true;
    return false;
  }

  function toB64(bytes) {
    let s = "";
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function fromB64(text) {
    if (!/^[A-Za-z0-9_-]*$/.test(text)) return null;
    try {
      const s = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
      const out = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
      return out;
    } catch (_) {
      return null;
    }
  }

  // Reads a stream to the end, but stops at a size cap, so a tiny code
  // that inflates to megabytes is refused instead of filling memory.
  async function readCapped(stream, cap) {
    const reader = stream.getReader();
    const parts = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > cap) {
        await reader.cancel().catch(() => {});
        return null;
      }
      parts.push(value);
    }
    const out = new Uint8Array(size);
    let at = 0;
    for (const p of parts) {
      out.set(p, at);
      at += p.length;
    }
    return out;
  }

  const canSqueeze = () => typeof CompressionStream === "function" && typeof DecompressionStream === "function";

  async function encode(prefix, value) {
    const json = JSON.stringify(value);
    if (typeof json !== "string" || json.length > MAX_JSON) throw new Error("This is too big to share as a code.");
    const bytes = new TextEncoder().encode(json);
    if (!canSqueeze()) return prefix + toB64(bytes);
    const packed = await readCapped(new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw")), MAX_CODE);
    // A "z" marks a squeezed code; plain JSON in base64 always starts with "e".
    return prefix + "z" + toB64(packed);
  }

  // Returns { ok, value } or { ok: false, error } in plain words.
  async function decode(prefix, text, what) {
    const bad = (error) => ({ ok: false, error });
    const code = typeof text === "string" ? text.replace(/\s+/g, "") : "";
    if (!code) return bad("Paste a " + what + " code first.");
    if (!code.startsWith(prefix)) return bad("That is not an Easel " + what + " code. It should start with " + prefix);
    if (code.length > MAX_CODE) return bad("That code is too long to be a " + what + " code.");
    let body = code.slice(prefix.length);
    const squeezed = body.startsWith("z");
    if (squeezed) body = body.slice(1);
    let bytes = fromB64(body);
    if (!bytes || !bytes.length) return bad("That code is broken. Copy it again in full.");
    if (squeezed) {
      if (!canSqueeze()) return bad("This browser cannot open squeezed codes.");
      try {
        bytes = await readCapped(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")), MAX_JSON);
      } catch (_) {
        bytes = undefined;
      }
      if (bytes === null) return bad("That code holds too much to be a " + what + ".");
      if (!bytes) return bad("That code is broken. Copy it again in full.");
    }
    if (bytes.length > MAX_JSON) return bad("That code holds too much to be a " + what + ".");
    let value;
    try {
      value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } catch (_) {
      return bad("That code is broken. Copy it again in full.");
    }
    if (value === null || typeof value !== "object" || Array.isArray(value)) return bad("That code is not a " + what + ".");
    if (blockedKey(value)) return bad("That code has a part that is not allowed.");
    return { ok: true, value };
  }

  // Theme codes: the theme file rules, then the 4 KB cap on what is kept.
  const THEME = "easel1:";
  const LOOK = "easelLook1:";

  async function themeCode(settings, name) {
    const r = CO.themeLib.validateTheme(CO.themeLib.fromSettings(settings, name));
    if (!r.ok) throw new Error("This theme could not be shared: " + r.errors.join(", "));
    return encode(THEME, r.value);
  }

  async function readTheme(text) {
    const d = await decode(THEME, text, "theme");
    if (!d.ok) return d;
    const r = CO.themeLib.validateTheme(d.value);
    if (!r.ok) return { ok: false, error: "That code is not a theme Easel can use (" + r.errors.slice(0, 4).join(", ") + ")." };
    if (JSON.stringify(r.value).length > MAX_JSON) return { ok: false, error: "That code holds too much to be a theme." };
    return { ok: true, theme: r.value };
  }

  // What using a theme would change, in words, for the question asked
  // before it is applied.
  function themeChanges(settings, theme) {
    const next = CO.themeLib.applyToSettings(settings, theme);
    const out = [];
    const diff = (a, b) => JSON.stringify(a) !== JSON.stringify(b);
    if (diff(settings.theme.colours, next.theme.colours)) out.push("light colours");
    if (diff(settings.theme.darkColours, next.theme.darkColours)) out.push("dark colours");
    if (diff(settings.appearance.preset, next.appearance.preset)) out.push("dark style");
    if (diff(settings.look.gradient, next.look.gradient)) out.push("header gradient");
    if (diff(settings.look.font, next.look.font)) out.push("font");
    return out;
  }

  async function lookCode(widgets) {
    return encode(LOOK, JSON.parse(CO.widgetLooks.exportLook(widgets)));
  }

  async function readLook(text) {
    const d = await decode(LOOK, text, "look");
    if (!d.ok) return d;
    const got = CO.widgetLooks.importLook(JSON.stringify(d.value));
    return got.ok ? { ok: true, look: got } : { ok: false, error: got.error.replace(/\bfile\b/g, "code") };
  }

  function lookChanges(widgets, got) {
    const L = CO.widgetLooks;
    const before = L.resolve(widgets);
    const after = L.resolve(L.applyImport(JSON.parse(JSON.stringify(widgets)), got));
    const n = [...Object.keys(L.SHARED), ...Object.keys(L.FIELDS)].filter((k) => before[k] !== after[k]).length;
    return { name: L.NAMES[after.name] || "Custom", count: n };
  }

  // The small panel both sections use: Copy, a paste box, Check, and a
  // preview that asks before anything is saved.
  function panel({ mount, what, copy, check, say }) {
    const make = (tag, props, text) => {
      const el = document.createElement(tag);
      Object.assign(el, props || {});
      if (text !== undefined) el.textContent = text;
      return el;
    };
    const id = "code_" + what;
    const row = make("div", { className: "row" });
    const copyBtn = make("button", { type: "button", id: id + "Copy" }, "Copy " + what + " code");
    row.append(copyBtn);
    const label = make("label", { htmlFor: id + "Text" }, "Paste a " + what + " code");
    const box = make("textarea", { id: id + "Text", rows: 2, spellcheck: false, className: "codeText" });
    box.setAttribute("autocomplete", "off");
    const row2 = make("div", { className: "row" });
    const checkBtn = make("button", { type: "button", id: id + "Check" }, "Check code");
    row2.append(checkBtn);
    const preview = make("div", { className: "codePreview", id: id + "Preview", hidden: true });
    preview.setAttribute("role", "group");
    preview.setAttribute("aria-label", "What this " + what + " code changes");
    const words = make("p", { id: id + "Words" });
    const use = make("button", { type: "button", id: id + "Use" }, "Use this " + what);
    const cancel = make("button", { type: "button", id: id + "Cancel" }, "Cancel");
    const acts = make("div", { className: "row" });
    acts.append(use, cancel);
    preview.append(words, acts);
    mount.append(row, label, box, row2, preview);
    let pending = null;
    copyBtn.addEventListener("click", async () => {
      try {
        const code = await copy();
        box.value = code;
        try {
          await navigator.clipboard.writeText(code);
          say("The " + what + " code was copied. It holds no courses, names or grades.");
        } catch (_) {
          box.select();
          say("The " + what + " code is in the box. Select it and copy it.");
        }
      } catch (err) {
        say(err.message);
      }
    });
    checkBtn.addEventListener("click", async () => {
      pending = null;
      preview.hidden = true;
      const r = await check(box.value);
      if (!r.ok) {
        say(r.error);
        return;
      }
      pending = r.apply;
      words.textContent = r.summary;
      preview.hidden = false;
      use.focus();
    });
    use.addEventListener("click", async () => {
      if (!pending) return;
      const run = pending;
      pending = null;
      preview.hidden = true;
      try {
        say(await run());
        box.value = "";
      } catch (err) {
        say(err.message);
      }
    });
    cancel.addEventListener("click", () => {
      pending = null;
      preview.hidden = true;
      say("Nothing was changed.");
      checkBtn.focus();
    });
  }

  CO.shareCodes = { THEME, LOOK, MAX_JSON, MAX_CODE, encode, decode, themeCode, readTheme, themeChanges, lookCode, readLook, lookChanges, panel };
})();
