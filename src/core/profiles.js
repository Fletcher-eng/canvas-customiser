/*
 * profiles.js: a profile is a saved look, so one click can switch whole
 * setups. Addresses, feeds, the code switches and the profile links never
 * travel in a profile, because they belong to the device, not the look.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});
  const P = (CO.profiles = CO.profiles || {});
  const KEEP = ["schemaVersion", "domains", "feeds", "profile", "custom", "courses", "setup"];

  function sections() {
    return Object.keys(CO.schema.defaults()).filter((k) => !KEEP.includes(k));
  }

  function snapshot(settings) {
    const out = {};
    for (const k of sections()) if (settings && Object.prototype.hasOwnProperty.call(settings, k)) out[k] = JSON.parse(JSON.stringify(settings[k]));
    return out;
  }

  // Each section is checked by the settings rules, so a bad field falls
  // back to its default while the rest of the profile still applies.
  function apply(settings, snap) {
    const out = JSON.parse(JSON.stringify(settings));
    if (!snap || typeof snap !== "object") return out;
    const keys = sections().filter((k) => Object.prototype.hasOwnProperty.call(snap, k));
    const part = {};
    for (const k of keys) part[k] = snap[k];
    const v = CO.schema.validate(part).value;
    for (const k of keys) out[k] = v[k];
    return out;
  }

  // The look for one course: its mapped profile if that still exists.
  function effective(settings, profilesData, courseId) {
    const map = settings && settings.profile && settings.profile.courseMap;
    const id = courseId && map && Object.prototype.hasOwnProperty.call(map, courseId) ? map[courseId] : null;
    const hit = id && profilesData && Object.prototype.hasOwnProperty.call(profilesData, id) ? profilesData[id] : null;
    if (!hit || !hit.settings) return settings;
    // Privacy, focus mode and the main switch are changed by the popup and
    // the shortcuts on the main settings, so a course look never takes them
    // over; otherwise focus mode could not be left on that course.
    const out = apply(settings, hit.settings);
    out.privacy = JSON.parse(JSON.stringify(settings.privacy));
    out.layout.focusMode = settings.layout.focusMode;
    out.enabled = settings.enabled;
    return out;
  }

  Object.assign(P, { snapshot, apply, effective, sections });
})();
