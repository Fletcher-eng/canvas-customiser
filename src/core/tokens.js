/*
 * tokens.js: the 16 colour roles. Every colour Easel paints goes through one
 * of these, so a theme is just 16 values and dark mode later is just another
 * set of 16 values.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});

  const ROLES = Object.freeze([
    "bg", "surface", "surfaceRaised", "text", "textMuted", "border", "link", "accent",
    "onAccent", "nav", "onNav", "header", "button", "onButton", "danger", "success",
  ]);

  const LABELS = Object.freeze({
    bg: "Page background",
    surface: "Content background",
    surfaceRaised: "Side panels",
    text: "Text",
    textMuted: "Quiet text",
    border: "Borders",
    link: "Links",
    accent: "Accent",
    onAccent: "Text on accent",
    nav: "Main menu background",
    onNav: "Main menu text and icons",
    header: "Headings bar",
    button: "Buttons",
    onButton: "Text on buttons",
    danger: "Warnings",
    success: "Success",
  });

  // Close to stock Canvas, so turning a role on without picking a colour
  // changes as little as possible.
  const DEFAULTS = Object.freeze({
    bg: "#ffffff",
    surface: "#ffffff",
    surfaceRaised: "#f5f5f5",
    text: "#273540",
    textMuted: "#6b7780",
    border: "#c7cdd1",
    link: "#0374b5",
    accent: "#0374b5",
    onAccent: "#ffffff",
    nav: "#394b58",
    onNav: "#ffffff",
    header: "#0374b5",
    button: "#0374b5",
    onButton: "#ffffff",
    danger: "#e0061f",
    success: "#03893d",
  });

  // Role to CO.selectors.brandVars key. Seeding from these makes the first
  // look match the school's own colours.
  const BRAND_SEED = Object.freeze({
    accent: "primary",
    link: "linkColor",
    text: "fontDark",
    nav: "globalNavBg",
    onNav: "globalNavText",
    button: "buttonPrimary",
    onButton: "buttonPrimaryText",
    header: "primary",
  });

  const SAFE_VAR = /^--[A-Za-z0-9_-]+$/;

  function cssVar(role) {
    return "--co-" + role.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());
  }

  function resolve(colours, useBrandSeed, brandVars) {
    const out = {};
    const set = colours || {};
    for (const role of ROLES) {
      const own = CO.colour.normalise(set[role]);
      if (own) {
        out[role] = own;
        continue;
      }
      const seedKey = BRAND_SEED[role];
      const brand = useBrandSeed && seedKey && brandVars && brandVars[seedKey];
      if (brand && SAFE_VAR.test(brand.name)) {
        out[role] = "var(" + brand.name + "," + DEFAULTS[role] + ")";
      } else {
        out[role] = DEFAULTS[role];
      }
    }
    return out;
  }

  CO.tokens = { ROLES, LABELS, DEFAULTS, BRAND_SEED, cssVar, resolve };
})();
