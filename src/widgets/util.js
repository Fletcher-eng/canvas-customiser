/*
 * util.js: pure helpers for widgets. Nothing here touches the page, so every
 * rule about placement, grades and due dates can be tested in Node.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});

  const ID_CHARS = "abcdefghijklmnopqrstuvwxyz0123456789";
  const MIN_W = 120;
  const MIN_H = 60;
  // Muted colours for courses that have none of their own, picked so white
  // text stays readable on each.
  const FALLBACK_COLOURS = ["#4a6b8a", "#6b5b95", "#3e7c6b", "#8a5a44", "#5b7d3a", "#8a4f6e", "#4f6f8f", "#7a6a3a"];

  function newId(random = Math.random) {
    let s = "";
    for (let i = 0; i < 8; i++) s += ID_CHARS[Math.min(ID_CHARS.length - 1, Math.floor(random() * ID_CHARS.length))];
    return s;
  }

  function snap(n, grid) {
    if (!(grid > 0)) return n;
    return Math.round(n / grid) * grid;
  }

  function finite(n, fallback) {
    return typeof n === "number" && Number.isFinite(n) ? n : fallback;
  }

  function clamp(n, min, max) {
    return Math.min(max, Math.max(min, n));
  }

  function placeBox(item, viewport, grid) {
    const vw = Math.max(0, finite(viewport.w, 0));
    const vh = Math.max(0, finite(viewport.h, 0));
    const width = Math.max(MIN_W, Math.min(finite(item.w, 240), vw));
    const height = Math.max(MIN_H, Math.min(finite(item.h, 160), vh));
    const left = snap(clamp(finite(item.x, 0), 0, 1) * vw, grid);
    const top = snap(clamp(finite(item.y, 0), 0, 1) * vh, grid);
    return {
      left: clamp(left, 0, Math.max(0, vw - width)),
      top: clamp(top, 0, Math.max(0, vh - height)),
      width,
      height,
    };
  }

  function boxToFraction(box, viewport) {
    const frac = (n, size) => (size > 0 ? clamp(finite(n, 0) / size, 0, 1) : 0);
    return { x: frac(box.left, viewport.w), y: frac(box.top, viewport.h) };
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
      path: safePath(raw.html_url, origin),
      canvasDone: override.marked_complete === true || subs.submitted === true || subs.excused === true,
    };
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

  CO.wutil = {
    markPrivate, setPrivacy,
    newId, snap, placeBox, boxToFraction, courseColour, gradeText, urgency,
    normalisePlannerItem, countdownParts, safePath, dayIndex, MIN_W, MIN_H,
  };
})();
