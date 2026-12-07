# Stage 15: a size trim, then a Focus timer widget

Author: planner. Builder: Opus. A second Opus agent reviews commits as they land. Work on branch `claude/upbeat-fermat-3rie3e`, push after each task, never force push.

## Why

After Stage 14 the lazy modules have 54 bytes of room (419.9 KB of the 420 KB we set ourselves) and the whole package has about 46 KB left of the 1 MB hard limit. Any new feature is stuck until the code gets lighter. The author chose "size trim first, then more features".

The feature is a Focus timer widget (the classic 25 minutes on, 5 off). Students say they like small motivating tools, it needs no Canvas data at all, it works the same in every theme and it is calm. Everything stays on the device.

Licence rule unchanged: Easel is written from scratch. Do not fetch, read, copy or adapt anything from BetterCanvas, BetterCampus or any other extension.

## Budgets (they shape everything)

* Core scripts 148.3 KB of 150 KB, a hard limit. This stage must not touch core at all (0 bytes added). If something seems to need core, stop and find another way, or tell the planner.
* Lazy modules 419.9 KB of 420 KB. Do not raise the limit. Task 1 must free at least 12 KB of lazy code. Task 2 may then spend at most 8 KB of lazy code in total (the widget file, its style rules and its icon). The end of the stage must be at most 420 KB and should leave at least 4 KB free.
* Package 978.1 KB of 1024 KB, a hard limit. At the end of the stage it must be at most 970 KB.
* Rules unchanged: vanilla JS and CSS, no libraries, no new network calls, no new permissions (the Chrome manifest must come out byte for byte the same), no analytics, comments that explain why, no en dashes or em dashes anywhere (code, comments, docs, commit messages).
* Do not minify, do not strip comments, do not change how sizes are measured. Savings must come from real redundancy.

## Task 1: a size trim (no behaviour change)

Free at least 12 KB of lazy code and at least 15 KB of package, without changing what anything does. Where to look (measure first, `node tools/audit.mjs` lists every file):

* `src/widgets/styles.js` (49.6 KB of CSS held in JS strings): repeated declarations and selectors that a shared constant or a small generator can say once, per look and per shape.
* `src/widgets/editMode.js` (39.1 KB), `src/widgets/overlay.js` (36.7 KB), `src/widgets/types/todo.js` (28.3 KB), `src/search/ui.js` (14.5 KB), `src/grades/calc.js`: duplicated helpers, long repeated expressions, dead code, unused exports and constants. Some helpers already exist in `src/widgets/util.js`.
* `options/embed.html` is a build copy of `options/options.html`, so every HTML addition costs twice (30.5 KB each). Look at whether the build can write a leaner copy by leaving out the sections that carry `data-full-only` (the drawer hides them anyway). Only do this if the cut is an exact, simple, tested rule (for example a marker pair the build understands), the drawer still looks and works the same, and `docs/CUSTOMISE_PANEL_SECURITY.md` is updated to say the risky sections are no longer even present in the framed page. If it cannot be done safely and simply, skip it and say why. Never loosen any check in the drawer path to make room.

Proof that nothing changed (do these, they are the point of the task):

* Where code is pure (CSS text builders, helpers), write a differential harness like the one used for the Stage 14 schema diet: run the old and new versions side by side in `node:vm` on thousands of inputs and compare. For CSS builders compare the output text exactly for every look, shape and mode the code can produce.
* The unit suite and the full integration suite pass unchanged. If a test has to change because a name moved, say so in the report.
* Take the existing widget screenshots before and after (light and dark, a few looks) and show they are pixel identical, or explain every difference.
* Report bytes freed per file.

Commit the trim before starting Task 2, and push it.

## Task 2: the Focus timer widget

New file `src/widgets/types/focusTimer.js`, registered with `W.register("focus", ...)` like the other types, added to the `widgets` module group in `src/background/lazy.js` (and the Firefox derived list through the existing build rule), with its label in the Add widget list in `src/options/options.js` ("Focus timer") and an icon in `src/widgets/visuals.js`. Study `countdown.js` (ring, ticker), `notes.js` (per widget saved data through `ctx.data`) and `registry.js` (`ticker`, `normaliseConfig`) first and reuse them.

What the student sees: a ring that drains while the time runs, the time left in large numbers in the middle, the phase name under it ("Focus", "Short break", "Long break", "Ready"), a Start or Pause button, a Reset button and a Skip button, and a row of small dots under it, one for each focus session finished today. Calm, no confetti, no streak that can be lost, no shaming text anywhere.

Settings (gear form, existing field kinds only, nothing new in the registry): Label (text, default "Focus"), Focus minutes (number, default 25, 1 to 180), Short break minutes (default 5, 1 to 60), Long break minutes (default 15, 1 to 60), Rounds before a long break (default 4, 2 to 8), Chime when a phase ends (checkbox, default OFF), Start the next phase by itself (checkbox, default off).

Behaviour:

* Time is always worked out from a saved end timestamp and `Date.now()`, never from counting ticks, so a throttled or sleeping tab stays right. One ticker only (the shared `ticker` that sleeps in hidden tabs, one second steps), nothing else repeating. Respect the loop cap in the existing motion rules.
* State lives in widget data through `ctx.data` (phase, running or paused, end timestamp or time left, round number, and sessions done today as a local date string plus a count). It survives a full Canvas page load, and the widget can be set to show everywhere, so a timer started on the dashboard keeps showing on course pages.
* On load, an end time in the past is handled calmly: if the phase ended less than 10 minutes ago it shows as finished (and a focus phase counts as one session); if it ended longer ago it is quietly reset to Ready without counting anything. The count of sessions starts again at the first load on a new local day.
* Everything read from storage is untrusted: clamp every number, accept an end time only if it is a whole number within 24 hours either side of now, and fall back to Ready on anything odd. Fuzz this.
* Chime: off by default. When on, a short soft tone made with Web Audio (no audio files, no network), created only after the student pressed Start (so the browser allows it), low volume, at most one tone per phase end, and no audio context at all while the chime is off. If audio is unavailable, do nothing and do not complain.
* No browser notifications (that would need a new permission), and never touch the page title.
* Accessibility: every button has a name, the whole widget works from the keyboard, the time has `role="timer"` with `aria-live="off"`, and the phase changes (start, pause, finished) are announced once through the existing polite live region, never every second. Text and ring contrast at least 4.5 to 1 in every theme and look (use the existing tokens, no new colours). With reduced motion or the Calm look the ring still updates but nothing slides or pulses.
* Looks: it must work with every corner shape and widget style (flat, outlined, raised, glass, gradient), in light and dark, at its smallest size (2 by 2) and larger, and in the one column narrow layout.
* Privacy: it keeps a few numbers on the device and nothing else. It is included in export, import and Reset everything through the existing widget data paths. It makes no request of any kind.

## Task 3: tests, look at it, docs

* Unit tests: the phase math (what follows what, rounds and the long break, time left from timestamps, the new day rollover at local midnight, 25 and edge minute values), and a fuzz of the saved data validation with at least 500 junk inputs (wrong types, huge and negative numbers, `__proto__`, NaN, strings, far future and far past times) that must always end in a safe state.
* Integration tests with the mock Canvas, using Playwright's fake clock: the widget shows in the Add widget list and adds; Start drains the ring and the numbers; Pause stops it and Start continues; Reset and Skip; a focus phase ends, a break starts and one dot appears; a reload in the middle keeps the timer running with the right time left; an old finished phase is quietly reset; a very old one counts nothing; the chime creates no audio context while off; no network request is made; no console errors; keyboard only operation; safe mode and a quiz page show nothing of ours; widget looks and a 2 by 2 size do not break the layout.
* Run the existing accessibility audit over the new widget (`node tools/audit.mjs` must still say 0 findings, and the page audit tests must cover the widget with content in it).
* Screenshots with the existing helpers at device scale 2, saved under `docs/screens/` as `s15*.png`, in colour (do not shrink the palette): ready, focusing, break, small 2 by 2, light and dark, one with the gear form open. View every one with the Read tool and fix what looks wrong before reporting.
* Update `docs/MVP_REPORT.md` (a Stage 15 section: what was freed per file, the widget, deviations), `docs/TEST_CHECKLIST.md` (a real Canvas check: run one full 25 minute session and compare with a phone timer, navigate to a course page and back, close and reopen the tab), `README.md` and `docs/STORE_LISTING.md` wherever widgets are listed or counted, `docs/A11Y_FINDINGS.md`, `docs/PRIVACY.md` (a few numbers kept on the device, no requests), and `site/` only where it lists the widgets or counts them.
* Regenerate the store images only if a listing screenshot shows the widget list (`node tests/helpers/storeAssets.js`).

## Tests to run before every push and at the end

`npm test`, `npm run test:int` (about 9 minutes; use name patterns while iterating and the full suite once at the end, and do not run `npm run build` while it runs), `node tools/audit.mjs` (0 findings), `npm run build`, `node tools/build.mjs --zip`. Check: core 148.3 KB or lower, lazy at most 420 KB, package at most 970 KB, Chrome manifest identical to before the stage, no en or em dashes in any changed text file or commit message (check with Python reading UTF-8 for U+2013 and U+2014).

## Process and report

Small commits, push after each task, stage only your own files (`git commit --only <paths>`). Commit messages end with these two lines exactly:

```
Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UiUA26dPhchF9N62tPjYV2
```

The reviewer reads each commit as it lands and sends findings to the builder directly; the builder fixes them in new commits (do not rewrite pushed history). Final report, short and plain: bytes freed per file, how the trim was proven safe, what the widget does, test counts, sizes (core, lazy, package before and after), screenshots, deviations, anything skipped and why, what is unverified (a real Canvas, Firefox, a real 25 minute run), and what the author sees first.
