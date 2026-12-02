/*
 * schedule.js: decides whether dark mode is on right now, and when that will
 * next change. Pure functions of the settings and a Date, so every edge case
 * (midnight, daylight saving, polar summer) is a unit test, not a guess.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});

  const DEFAULT_FROM = 19 * 60;
  const DEFAULT_TO = 7 * 60;
  const RAD = Math.PI / 180;
  const DAY_MS = 86400000;

  function parseTime(text) {
    if (typeof text !== "string") return null;
    const m = /^(\d{1,2}):(\d{2})$/.exec(text);
    if (!m) return null;
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h > 23 || min > 59) return null;
    return h * 60 + min;
  }

  function validCoords(lat, lon) {
    return typeof lat === "number" && typeof lon === "number" && Number.isFinite(lat) && Number.isFinite(lon)
      && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
  }

  // Bad stored times use the defaults as a pair, so a half broken schedule
  // cannot turn into a strange one sided window.
  function timeWindow(schedule) {
    const from = parseTime(schedule && schedule.from);
    const to = parseTime(schedule && schedule.to);
    if (from === null || to === null) return { from: DEFAULT_FROM, to: DEFAULT_TO };
    return { from, to };
  }

  function minutesOf(date) {
    return date.getHours() * 60 + date.getMinutes();
  }

  function darkByHours(schedule, date) {
    const { from, to } = timeWindow(schedule);
    if (from === to) return false;
    const now = minutesOf(date);
    return from < to ? now >= from && now < to : now >= from || now < to;
  }

  // Building the local wall time from parts lets Date settle daylight saving.
  // A wall time that does not exist (the hour clocks skip) moves forward.
  function localAt(date, dayOffset, minutes) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + dayOffset,
      Math.floor(minutes / 60), minutes % 60).getTime();
  }

  function nextByHours(schedule, date) {
    const { from, to } = timeWindow(schedule);
    if (from === to) return null;
    const now = date.getTime();
    let best = null;
    for (const m of [from, to]) {
      for (const day of [0, 1, 2]) {
        const t = localAt(date, day, m);
        if (t > now) {
          if (best === null || t < best) best = t;
          break;
        }
      }
    }
    return best;
  }

  // The NOAA general solar position equations, with the usual 90.833 degree
  // zenith for refraction and the size of the sun. Good to a few minutes
  // away from the poles, which is all a colour switch needs.
  function sunTimes(date, lat, lon) {
    const y = date.getFullYear();
    const dayOfYear = Math.round((Date.UTC(y, date.getMonth(), date.getDate()) - Date.UTC(y, 0, 1)) / DAY_MS) + 1;
    const g = (2 * Math.PI / 365) * (dayOfYear - 1);
    const eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g)
      - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
    const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g)
      + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
    const cosHa = Math.cos(90.833 * RAD) / (Math.cos(lat * RAD) * Math.cos(decl)) - Math.tan(lat * RAD) * Math.tan(decl);
    if (cosHa < -1) return { polar: "day" };
    if (cosHa > 1) return { polar: "night" };
    const ha = Math.acos(cosHa) / RAD;
    const base = Date.UTC(y, date.getMonth(), date.getDate());
    const sunrise = new Date(base + (720 - 4 * (lon + ha) - eqTime) * 60000);
    const sunset = new Date(base + (720 - 4 * (lon - ha) - eqTime) * 60000);
    return { sunrise, sunset };
  }

  function sunState(schedule, date) {
    const t = sunTimes(date, schedule.lat, schedule.lon);
    const now = date.getTime();
    if (t.polar) return { dark: t.polar === "night", next: localAt(date, 1, 0) };
    const rise = t.sunrise.getTime();
    const set = t.sunset.getTime();
    if (now < rise) return { dark: true, next: rise };
    if (now < set) return { dark: false, next: set };
    const tomorrow = sunTimes(new Date(localAt(date, 1, 12 * 60)), schedule.lat, schedule.lon);
    return { dark: true, next: tomorrow.polar ? localAt(date, 1, 0) : tomorrow.sunrise.getTime() };
  }

  function useSun(schedule) {
    return schedule.kind === "sunset" && validCoords(schedule.lat, schedule.lon);
  }

  function isDark(appearance, date, deviceDark) {
    if (!appearance || typeof appearance !== "object") return false;
    if (appearance.mode === "on") return true;
    if (appearance.mode !== "schedule") return false;
    const schedule = appearance.schedule || {};
    if (schedule.kind === "device") return deviceDark === true;
    if (useSun(schedule)) return sunState(schedule, date).dark;
    return darkByHours(schedule, date);
  }

  function nextChange(appearance, date, deviceDark) {
    if (!appearance || appearance.mode !== "schedule") return null;
    const schedule = appearance.schedule || {};
    if (schedule.kind === "device") return null;
    if (useSun(schedule)) return sunState(schedule, date).next;
    return nextByHours(schedule, date);
  }

  CO.schedule = { isDark, nextChange, sunTimes, parseTime, validCoords };
})();
