/*
 * schema.js: the shape of saved settings. Stored and imported data is never
 * trusted: validate always hands back something usable, and lists what it had
 * to throw away so the options page can explain it.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});

  const VERSION = 1;
  const MAX_DOMAINS = 20;
  // Copying these keys from parsed JSON would change an object's prototype.
  const BLOCKED = new Set(["__proto__", "constructor", "prototype"]);

  function isPlainObject(v) {
    return v !== null && typeof v === "object" && !Array.isArray(v);
  }

  function own(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  // JSON round trip: plain data only, and nothing shared with the input.
  function clone(v) {
    return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  }

  function defaults() {
    const colours = {};
    for (const role of CO.tokens.ROLES) colours[role] = null;
    return {
      schemaVersion: VERSION,
      enabled: true,
      theme: { useBrandSeed: true, colours },
      domains: [],
    };
  }

  function isDefaultHost(hostname) {
    if (typeof hostname !== "string") return false;
    return hostname === "instructure.com" || hostname.endsWith(".instructure.com");
  }

  function parseHost(input) {
    if (typeof input !== "string") return { ok: false, reason: "Type a web address." };
    let s = input.trim().toLowerCase();
    if (s === "") return { ok: false, reason: "Type a web address." };
    s = s.replace(/^[a-z][a-z0-9+.]*:\/\//, "");
    s = s.split(/[/?#]/)[0];
    if (s.includes("@")) return { ok: false, reason: "Type only the address, without a user name." };
    if (s.includes("*")) return { ok: false, reason: "Wildcards are not allowed. Type one exact address." };
    if (s.startsWith("[")) return { ok: false, reason: "IP addresses are not allowed. Type the school address." };
    if (s.includes(":")) return { ok: false, reason: "Leave out the port number after the colon." };
    if (s.endsWith(".")) s = s.slice(0, -1);
    if (s === "") return { ok: false, reason: "Type a web address." };
    if (s.length > 253) return { ok: false, reason: "That address is too long." };
    if (/^[0-9.]+$/.test(s)) return { ok: false, reason: "IP addresses are not allowed. Type the school address." };
    if (!/^[a-z0-9.-]+$/.test(s)) return { ok: false, reason: "That address has characters that are not allowed." };
    if (!s.includes(".")) return { ok: false, reason: "The address needs a dot, like canvas.myschool.edu." };
    const labels = s.split(".");
    for (const label of labels) {
      if (label.length === 0) return { ok: false, reason: "The address has two dots in a row." };
      if (label.length > 63) return { ok: false, reason: "One part of the address is too long." };
      if (label.startsWith("-") || label.endsWith("-")) {
        return { ok: false, reason: "A part of the address cannot start or end with a hyphen." };
      }
    }
    if (/^[0-9]+$/.test(labels[labels.length - 1])) {
      return { ok: false, reason: "IP addresses are not allowed. Type the school address." };
    }
    return { ok: true, host: s, covered: isDefaultHost(s) };
  }

  function validate(raw) {
    const errors = [];
    const value = defaults();
    if (!isPlainObject(raw)) {
      errors.push("settings");
      return { ok: false, errors, value };
    }

    for (const key of Object.keys(raw)) {
      if (BLOCKED.has(key) || own(value, key)) continue;
      value[key] = clone(raw[key]);
    }

    if (own(raw, "schemaVersion") && raw.schemaVersion !== VERSION) errors.push("schemaVersion");

    if (own(raw, "enabled")) {
      if (typeof raw.enabled === "boolean") value.enabled = raw.enabled;
      else errors.push("enabled");
    }

    if (own(raw, "theme")) {
      const theme = raw.theme;
      if (!isPlainObject(theme)) {
        errors.push("theme");
      } else {
        if (own(theme, "useBrandSeed")) {
          if (typeof theme.useBrandSeed === "boolean") value.theme.useBrandSeed = theme.useBrandSeed;
          else errors.push("theme.useBrandSeed");
        }
        if (own(theme, "colours")) {
          const colours = theme.colours;
          if (!isPlainObject(colours)) {
            errors.push("theme.colours");
          } else {
            for (const role of CO.tokens.ROLES) {
              if (!own(colours, role) || colours[role] === null) continue;
              const c = CO.colour.normalise(colours[role]);
              if (c) value.theme.colours[role] = c;
              else errors.push("theme.colours." + role);
            }
          }
        }
      }
    }

    if (own(raw, "domains")) {
      if (!Array.isArray(raw.domains)) {
        errors.push("domains");
      } else {
        raw.domains.forEach((d, i) => {
          const r = parseHost(d);
          if (!r.ok) errors.push("domains[" + i + "]");
          else if (!value.domains.includes(r.host)) value.domains.push(r.host);
        });
        if (value.domains.length > MAX_DOMAINS) {
          value.domains = value.domains.slice(0, MAX_DOMAINS);
          errors.push("domains");
        }
      }
    }

    return { ok: errors.length === 0, errors, value };
  }

  // Recursive merge of plain objects, used so a partial legacy object keeps
  // its values while gaining every field it was missing.
  function mergeOver(base, top) {
    const out = base;
    for (const key of Object.keys(top)) {
      if (BLOCKED.has(key)) continue;
      if (isPlainObject(top[key]) && isPlainObject(out[key])) out[key] = mergeOver(out[key], top[key]);
      else out[key] = clone(top[key]);
    }
    return out;
  }

  const MIGRATIONS = Object.freeze({
    1: (raw) => ({ ...mergeOver(defaults(), raw), schemaVersion: 1 }),
  });

  function migrate(raw, migrations = MIGRATIONS, target = VERSION) {
    if (!isPlainObject(raw)) {
      return { value: defaults(), from: 0, changed: false, tooNew: false, invalid: true };
    }
    const from = Number.isInteger(raw.schemaVersion) && raw.schemaVersion >= 0 ? raw.schemaVersion : 0;
    if (from > target) return { value: raw, from, changed: false, tooNew: true, invalid: false };
    let value = raw;
    for (let v = from + 1; v <= target; v++) {
      if (typeof migrations[v] === "function") value = migrations[v](value);
    }
    return { value, from, changed: from < target, tooNew: false, invalid: false };
  }

  function resetPath(settings, path) {
    if (typeof path !== "string" || path === "" || path === "schemaVersion") {
      throw new Error("Cannot reset " + path);
    }
    const parts = path.split(".");
    let def = defaults();
    for (const p of parts) {
      if (BLOCKED.has(p) || !isPlainObject(def) || !own(def, p)) throw new Error("Unknown setting " + path);
      def = def[p];
    }
    const out = clone(settings);
    let node = out;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!isPlainObject(node[parts[i]])) node[parts[i]] = {};
      node = node[parts[i]];
    }
    node[parts[parts.length - 1]] = clone(def);
    return out;
  }

  CO.schema = { VERSION, MAX_DOMAINS, MIGRATIONS, defaults, validate, migrate, resetPath, parseHost, isDefaultHost };
})();
