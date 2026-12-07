/*
 * util.js: pure helpers for widgets. Nothing here touches the page, so every
 * rule about grades and due dates can be tested in Node. Placement lives
 * in gridMath.js.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});
  // Several lazy modules bring this file. The first copy stays, so state
  // kept here (privacy mode) is never reset when another module loads.
  if (CO.wutil) return;

  const ID_CHARS = "abcdefghijklmnopqrstuvwxyz0123456789";
  // Muted colours for courses that have none of their own, picked so white
  // text stays readable on each.
  const FALLBACK_COLOURS = ["#4a6b8a", "#6b5b95", "#3e7c6b", "#8a5a44", "#5b7d3a", "#8a4f6e", "#4f6f8f", "#7a6a3a"];

  function newId(random = Math.random) {
    let s = "";
    for (let i = 0; i < 8; i++) s += ID_CHARS[Math.min(ID_CHARS.length - 1, Math.floor(random() * ID_CHARS.length))];
    return s;
  }

  function validColour(c) {
    return typeof c === "string" && CO.colour && typeof CO.colour.normalise === "function" ? CO.colour.normalise(c) : null;
  }

  function courseColour(course, customColours) {
    const id = String(course && course.id);
    const custom = customColours && typeof customColours === "object" ? customColours["course_" + id] : null;
    const picked = validColour(custom) || validColour(course && course.course_color);
    if (picked) return picked;
    let hash = 0;
    for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
    return FALLBACK_COLOURS[hash % FALLBACK_COLOURS.length];
  }

  function toScore(v) {
    if (typeof v === "number") return Number.isFinite(v) ? v : null;
    if (typeof v === "string" && v.trim() !== "") {
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    }
    return null;
  }

  function gradeText(course, type) {
    if (course && course.hide_final_grades === true) return { text: "Hidden", hidden: true };
    const list = course && Array.isArray(course.enrollments) ? course.enrollments : [];
    const e = list.find((x) => x && x.type === "student") || list[0];
    if (!e) return { text: "No grade", hidden: false };
    const final = type === "final";
    const score = toScore(final ? e.computed_final_score : e.computed_current_score);
    if (score === null) return { text: "No grade", hidden: false };
    const letter = final ? e.computed_final_grade : e.computed_current_grade || e.computed_current_letter_grade;
    let text = score.toFixed(1) + "%";
    if (typeof letter === "string" && letter.trim()) text += " " + letter.trim();
    return { text, hidden: false };
  }

  function dayIndex(ms) {
    const d = new Date(ms);
    return Math.round(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 86400000);
  }

  function urgency(dueIso, nowMs) {
    if (typeof dueIso !== "string" || dueIso === "") return "none";
    const due = Date.parse(dueIso);
    if (!Number.isFinite(due)) return "none";
    if (due < nowMs) return "overdue";
    const days = dayIndex(due) - dayIndex(nowMs);
    if (days <= 0) return "today";
    if (days <= 3) return "soon";
    return "later";
  }

  const KINDS = {
    assignment: "assignment",
    quiz: "quiz",
    discussion_topic: "discussion",
    discussion: "discussion",
    wiki_page: "page",
    page: "page",
    calendar_event: "event",
    planner_note: "note",
  };

  function str(v) {
    return typeof v === "string" ? v : typeof v === "number" && Number.isFinite(v) ? String(v) : "";
  }

  function digits(v) {
    const s = str(v);
    return /^\d{1,20}$/.test(s) ? s : null;
  }

  // Only a path on this Canvas, never a full link to somewhere else, so a
  // strange planner item can never send the student off site.
  // Back slashes and control characters are refused outright, because a
  // browser reads "/\\host" as "//host", a link to another site.
  function safePath(url, origin) {
    if (typeof url !== "string" || url === "" || /[\\\u0000-\u001f\u007f]/.test(url)) return null;
    const here = typeof origin === "string" && origin !== "" ? origin : "https://canvas.invalid";
    try {
      const u = new URL(url, here);
      if ((u.protocol === "https:" || u.protocol === "http:") && u.origin === here) return u.pathname + u.search + u.hash;
    } catch (_) {
      return null;
    }
    return null;
  }

  // The planner item shape has not been checked on a real Canvas yet, so
  // every field is read from the places it is most likely to be and
  // anything odd falls back instead of throwing.
  function normalisePlannerItem(raw, origin) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const p = raw.plannable && typeof raw.plannable === "object" ? raw.plannable : {};
    const title = (str(p.title) || str(p.name) || str(raw.title)).trim().slice(0, 300);
    if (!title) return null;
    const kind = KINDS[str(raw.plannable_type)] || "other";
    const due = str(p.due_at) || str(raw.plannable_date) || null;
    const subs = raw.submissions && typeof raw.submissions === "object" ? raw.submissions : {};
    const override = raw.planner_override && typeof raw.planner_override === "object" ? raw.planner_override : {};
    return {
      key: kind + ":" + (str(raw.plannable_id) || title),
      title,
      courseId: digits(raw.course_id) || digits(p.course_id),
      courseName: str(raw.context_name).slice(0, 200),
      dueAt: due,
      kind,
      points: typeof p.points_possible === "number" && Number.isFinite(p.points_possible) && p.points_possible >= 0 ? p.points_possible : null,
      path: safePath(raw.html_url, origin),
      canvasDone: override.marked_complete === true || subs.submitted === true || subs.excused === true,
      missing: subs.missing === true,
    };
  }

  // The to do list's groups: overdue, today, tomorrow, the rest of the
  // next seven days, later, and items with no date at all.
  function todoGroup(dueIso, nowMs) {
    const u = urgency(dueIso, nowMs);
    if (u === "overdue" || u === "none") return u;
    const days = dayIndex(Date.parse(dueIso)) - dayIndex(nowMs);
    return days <= 0 ? "today" : days === 1 ? "tomorrow" : days < 7 ? "week" : "later";
  }

  // A local calendar date, and the start of a day some days from now, for
  // the planner's date range.
  function isoDate(d) {
    const pad = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }
  function shiftDays(n) {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  }

  function countdownParts(targetMs, nowMs) {
    const total = Math.floor(Math.abs(targetMs - nowMs) / 1000);
    return {
      past: targetMs <= nowMs,
      days: Math.floor(total / 86400),
      hours: Math.floor((total % 86400) / 3600),
      minutes: Math.floor((total % 3600) / 60),
      seconds: total % 60,
    };
  }

  // Privacy mode blurs every element marked here. While it is on, marks
  // that a keyboard cannot reach are also hidden from screen readers; an
  // input never is, because hiding a focusable box breaks it for them.
  let privacyOn = false;
  function hideFromReaders(el, on) {
    if (el.matches && el.matches("input,select,textarea,button,a[href]")) return;
    if (on) el.setAttribute("aria-hidden", "true");
    else el.removeAttribute("aria-hidden");
  }
  function markPrivate(el) {
    el.setAttribute("data-co-private", "grade");
    hideFromReaders(el, privacyOn);
    return el;
  }
  function setPrivacy(root, on) {
    privacyOn = on === true;
    if (!root || typeof root.querySelectorAll !== "function") return;
    for (const el of root.querySelectorAll("[data-co-private]")) hideFromReaders(el, privacyOn);
  }

  // The student's own names for courses (settings.courses.names), checked
  // on every read because core only stores the object. Shown with
  // textContent everywhere, never as markup.
  const COURSE_ID = /^\d{1,20}$/;
  function nicknames(courses) {
    const raw = courses && typeof courses === "object" ? courses.names : null;
    const out = {};
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
    for (const id of Object.keys(raw)) {
      const v = typeof raw[id] === "string" ? raw[id].replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 40).trim() : "";
      if (COURSE_ID.test(id) && v) out[id] = v;
    }
    return out;
  }

  // An element with a class and text, the shape nearly every widget part
  // has, and any attributes it needs (strings only: a boolean attribute
  // such as disabled is set as a property instead). null text means none.
  function make(doc, tag, cls, text, attrs) {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    return e;
  }

  // The theme variables every Easel shadow root paints with, each with the
  // stock Canvas colour as its fallback, and the system font stack.
  const css = {
    SURFACE: "var(--co-surface, #ffffff)",
    RAISED: "var(--co-surface-raised, #f5f5f5)",
    TEXT: "var(--co-text, #273540)",
    MUTED: "var(--co-text-muted, #6b7780)",
    BORDER: "var(--co-border, #c7cdd1)",
    ACCENT: "var(--co-accent, #0374b5)",
    ON_ACCENT: "var(--co-on-accent, #ffffff)",
    FONT: "system-ui,-apple-system,'Segoe UI',Roboto,sans-serif",
  };

  // Every declaration in a style made important, for the hosts on <html>
  // that no page rule may move, hide or restyle.
  function important(text) {
    return text.replace(/;/g, "!important;");
  }

  // A stylesheet for a shadow root: adopted where the browser can, else a
  // style element inside the root.
  function adopt(root, doc, text) {
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(text);
      root.adoptedStyleSheets = [sheet];
    } catch (_) {
      root.appendChild(make(doc, "style", "", text));
    }
  }

  CO.wutil = {
    css, important, adopt,
    make, nicknames, markPrivate, setPrivacy,
    newId, courseColour, gradeText, urgency,
    normalisePlannerItem, countdownParts, safePath, dayIndex, todoGroup, isoDate, shiftDays,
  };
})();
