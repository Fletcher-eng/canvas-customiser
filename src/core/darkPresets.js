/*
 * darkPresets.js: the four built in dark palettes, each a full set of the 16
 * colour roles. A full set means dark mode never falls back to a light
 * Canvas default for a role the student did not pick. The values were tuned
 * against the contrast rules in tests/unit/darkPresets.test.js.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});

  const dark = Object.freeze({
    bg: "#15191d", surface: "#1d2328", surfaceRaised: "#262d33", text: "#e6e9ec", textMuted: "#a3adb6",
    border: "#3d4750", link: "#6cb6ff", accent: "#4f9fe8", onAccent: "#0b1014", nav: "#0f1316",
    onNav: "#e6e9ec", header: "#22303c", button: "#3d8fd9", onButton: "#0b1014", danger: "#ff7b72", success: "#56d364",
  });

  // The softest: a blue grey page, for rooms that are not fully dark.
  const dim = Object.freeze({
    bg: "#1f2933", surface: "#27333e", surfaceRaised: "#303d49", text: "#e8edf2", textMuted: "#aab6c2",
    border: "#46535f", link: "#7cc4ff", accent: "#63b3ed", onAccent: "#0f1720", nav: "#18212a",
    onNav: "#e8edf2", header: "#2b3a48", button: "#5aa9e6", onButton: "#0f1720", danger: "#ff8a80", success: "#68d391",
  });

  // Pure black saves power on OLED screens, where black pixels are off.
  const amoled = Object.freeze({
    bg: "#000000", surface: "#0a0a0a", surfaceRaised: "#161616", text: "#e8e8e8", textMuted: "#a0a0a0",
    border: "#333333", link: "#6cb6ff", accent: "#4f9fe8", onAccent: "#000000", nav: "#000000",
    onNav: "#e8e8e8", header: "#111111", button: "#3d8fd9", onButton: "#000000", danger: "#ff6b6b", success: "#4ade80",
  });

  const pastel = Object.freeze({
    bg: "#1e1b26", surface: "#262233", surfaceRaised: "#2f2a3f", text: "#ece8f5", textMuted: "#b4aac8",
    border: "#4a4360", link: "#a5c8ff", accent: "#c3a6ff", onAccent: "#1e1b26", nav: "#191621",
    onNav: "#ece8f5", header: "#2f2a3f", button: "#b8a3f5", onButton: "#1e1b26", danger: "#ffa3a3", success: "#9ee6b8",
  });

  const LABELS = Object.freeze({ dark: "Dark", dim: "Dim", amoled: "AMOLED black", pastel: "Pastel dark" });

  CO.darkPresets = Object.freeze({ dark, dim, amoled, pastel, LABELS, NAMES: Object.freeze(["dark", "dim", "amoled", "pastel"]) });
})();
