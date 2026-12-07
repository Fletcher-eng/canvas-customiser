/*
 * focusTimer.js: focus and breaks. Time left is the saved end minus Date.now().
 */
(function () {
  const CO = globalThis.CO;
  const W = CO.widgets;
  if (W.get("focus")) return;

  const MIN = 60000;
  const DAY = 1440 * MIN;
  const PHASES = ["ready", "focus", "short", "long"];
  const NAMES = { ready: "Ready", short: "Short break", long: "Long break" };
  const len = (p, c) => (p === "short" ? c.short : p === "long" ? c.long : c.focus) * MIN;
  const int = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : 0);
  const fresh = (s) => ({ phase: "ready", end: 0, left: 0, round: 0, day: s.day, done: s.done, fin: "", at: 0 });

  // Saved data is untrusted: clamp it; an end time must be within a day.
  function read(raw, c, now) {
    const r = raw && typeof raw === "object" ? raw : {};
    const phase = PHASES.includes(r.phase) ? r.phase : "ready";
    const s = {
      phase, end: int(r.end, now - DAY, now + DAY), left: int(r.left, 1, len(phase, c)), round: int(r.round, 0, c.rounds - 1),
      day: typeof r.day === "string" && /^\d{4}-\d\d-\d\d$/.test(r.day) ? r.day : "", done: int(r.done, 0, 99),
      fin: PHASES.indexOf(r.fin) > 0 ? r.fin : "", at: int(r.at, now - DAY, now),
    };
    return (phase === "ready" ? s.end || s.left : s.end && s.left) || ["end", "left", "at"].some((k) => r[k] && !s[k]) ? fresh(s) : s;
  }

  // Only a finished focus phase moves the round on.
  function after(s, c, counted) {
    if (s.phase === "short" || s.phase === "long") return { phase: "focus", round: s.round };
    const round = s.round + (counted ? 1 : 0);
    return round >= c.rounds ? { phase: "long", round: 0 } : { phase: "short", round };
  }

  // A new day zeroes the count. On a page load, a phase that ended (or
  // finished, at) 10 or more minutes ago resets. Returns the phase that ended.
  function settle(s, c, now, load) {
    const today = CO.wutil.isoDate(new Date(now));
    if (s.day !== today) Object.assign(s, { day: today, done: 0 });
    if (load && now - (s.end || s.at || now) >= 10 * MIN) Object.assign(s, fresh(s));
    if (!s.end || s.end > now) return "";
    const was = s.phase;
    const f = was === "focus";
    const next = after(s, c, f);
    s.done = Math.min(99, s.done + f);
    Object.assign(s, next, { left: 0, end: 0, fin: was, at: now }, c.auto && { end: now + len(next.phase, c), fin: "", at: 0 });
    return was;
  }

  const left = (s, c, now) => (s.end ? Math.max(0, s.end - now) : s.left || len(s.phase, c));
  function clockText(ms) {
    const t = Math.ceil(ms / 1000);
    const p = (n) => String(n % 60).padStart(2, "0");
    return (t >= 3600 ? Math.floor(t / 3600) + ":" + p(Math.floor(t / 60)) : Math.floor(t / 60)) + ":" + p(t);
  }
  W.focusMath = { read, after, settle, left, clockText };

  function create(ctx) {
    const make = (...a) => CO.wutil.make(ctx.doc, ...a);
    let c = ctx.config;
    let audio = null;
    let load = true;
    const el = make("div", "focus");
    const ring = W.ring(ctx.doc, 120, 8);
    const time = make("span", "focusTime", null, { role: "timer", "aria-live": "off" });
    const phase = make("div", "focusPhase");
    const face = make("div", "focusFace");
    const btns = make("div", "focusBtns");
    const dots = make("div", "focusDots", null, { role: "img" });
    const [go, reset, skip] = ["Start", "Reset", "Skip"].map((t, i) => btns.appendChild(make("button", i ? "btn" : "btn primary", t, { type: "button" })));
    face.append(ring.el, time);
    el.append(face, phase, btns, dots);

    const name = (p) => NAMES[p] || c.label || "Focus";
    const state = () => read(ctx.data.get(), c, Date.now());

    function draw(s) {
      const ms = left(s, c, Date.now());
      time.textContent = clockText(ms);
      phase.textContent = s.fin && !s.end ? name(s.fin) + " done" : name(s.phase);
      ring.set(ms / len(s.phase, c));
      go.textContent = s.end ? "Pause" : "Start";
      el.dataset.phase = s.phase;
      dots.replaceChildren(...Array.from({ length: Math.min(s.done, 12) }, () => make("span", "focusDot")));
      dots.setAttribute("aria-label", "Focus sessions today: " + s.done);
    }

    function save(s, words) {
      ctx.data.set(s);
      draw(s);
      if (words) ctx.announce(words);
    }

    // A soft tone; no audio context until Start with the chime on.
    function chime() {
      try {
        const o = audio.createOscillator();
        const g = audio.createGain();
        const t = audio.currentTime;
        g.gain.setValueAtTime(0.06, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
        o.connect(g).connect(audio.destination);
        o.start();
        o.stop(t + 0.7);
      } catch (_) {
        // Silence is fine.
      }
    }

    function tick() {
      const raw = ctx.data.get();
      const now = Date.now();
      const s = read(raw, c, now);
      const was = settle(s, c, now, load);
      load = false;
      if (was) {
        save(s, name(was) + " done. " + name(s.phase) + (s.end ? " started." : " is next."));
        if (audio) chime();
      } else if (Object.keys(s).some((k) => s[k] !== raw[k])) save(s);
      else draw(s);
    }

    btns.addEventListener("click", CO.guard((e) => {
      const s = state();
      const now = Date.now();
      settle(s, c, now);
      if (e.target === reset) save(fresh(s), "Reset. Ready.");
      else if (e.target === skip && s.phase !== "ready") save(Object.assign(s, fresh(s), after(s, c, false)), name(s.phase) + " is next.");
      else if (e.target !== go) return;
      else if (s.end) save(Object.assign(s, { left: Math.max(1000, s.end - now), end: 0 }), "Paused.");
      else {
        if (s.phase === "ready") s.phase = "focus";
        try {
          if (c.chime && !audio) audio = new globalThis.AudioContext();
        } catch (_) {
          // No sound then.
        }
        save(Object.assign(s, { end: now + (s.left || len(s.phase, c)), left: 0, fin: "", at: 0 }), name(s.phase) + " started.");
      }
    }, "focus timer"));

    const quiet = () => { if (audio) audio.close().catch(() => {}); audio = null; };
    const unsubscribe = ctx.data.subscribe(() => draw(state()));
    const stop = W.ticker(ctx.doc, 1000, tick);
    tick();
    return {
      el,
      update(next) {
        c = next;
        if (!c.chime) quiet();
        tick();
      },
      destroy() {
        stop();
        unsubscribe();
        quiet();
      },
    };
  }

  const num = (key, label, max, min = 1) => ({ key, label, kind: "number", min, max, step: 1 });
  W.register("focus", {
    label: "Focus timer",
    size: { cols: 3, rows: 3 }, min: { cols: 2, rows: 2 },
    defaults: { label: "Focus", focus: 25, short: 5, long: 15, rounds: 4, chime: false, auto: false },
    fields: [
      { key: "label", label: "Label", kind: "text", maxLength: 30 },
      num("focus", "Focus minutes", 180), num("short", "Short break minutes", 60), num("long", "Long break minutes", 60),
      num("rounds", "Rounds before a long break", 8, 2),
      { key: "chime", label: "Chime when a phase ends", kind: "checkbox" },
      { key: "auto", label: "Start the next phase by itself", kind: "checkbox" },
    ],
    create,
  });
})();
