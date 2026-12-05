# Stage 11: course progress rings, hide Canvas's own to do, theme codes, course nicknames and pictures, quick setup

Author: planner. Builder: Opus. Work on branch `claude/upbeat-fermat-3rie3e`, push after each task, no pull request.

## Why (from the BetterCampus research, 2026-12-05)

Haiku research agents read BetterCampus's public pages (store listing, help pages, changelog, a third party guide). Facts that matter, with the caveat that Haiku can be wrong and some claims came from search snippets:

* The right hand to do panel the author likes is a to do list with a progress ring per class. Its settings (BetterCampus help page "To-Do List"): Ring Style (the "shapes", circle by default), Show Rings For (all classes, or only classes with current tasks), Count Toward Progress, Timeframe, grouping by date, due date shown as a date or "in 2 days", Highlight Urgent Tasks, show missing tasks. Some ring visuals are reported as Pro only. When their to do is on, Canvas's own to do list is hidden. Tasks for Canvas has rings coloured by course that fill as work is done, a course filter and optional streaks.
* Students praise themes and customisation, a simple to do list, rings and streaks for motivation, and free pricing. They complain about paywalls, options that feel excessive, forced migrations and updates that break things.
* BetterCampus lists: community themes shared by "theme codes", card background pictures, renaming a course for yourself, grade on each card or on hover, widget resizing, Google and Microsoft calendar sync, a free tier limited to creating 3 themes. Easel keeps its rules: no accounts, no sign in, no network beyond what the student switches on, everything free. Calendar sync stays as calendar feed links.
* LICENCE: BetterCanvas is AGPL 3.0 with extra restrictions (no commercial use, no public redistribution). Easel is written from scratch. Do NOT fetch, read, copy or adapt any code, CSS, icons or text from BetterCanvas, BetterCampus, Canvas Refined, Tasks for Canvas or any other extension. Build from this plan and Easel's own code only.

## Budgets (they shape everything)

* Core scripts 149.0 KB of 150 KB. Do not raise. Anything in `schema.js` or `selectors.js` must be tiny; new settings go under the existing free form objects (`widgets.look`, a widget's own `config`, `theme`) validated by lazy code, as Stage 10 did.
* Lazy modules 369.8 KB of 380 KB. You may raise `LAZY_LIMIT` in `tools/build.mjs` and `tools/audit.mjs` to at most 420 KB after trimming (share CSS, merge helpers, remove dead code), updating every doc and test that quotes it. Package must stay well under 1 MB (776 KB now).
* Rules unchanged: vanilla JS and CSS, no libraries, no new network calls, quiz and tool pages untouched except through `CO.integrity.pageState`, camelCase file names, comments say why, NO em dashes or en dashes anywhere (comments, docs, UI text, test names), colours on `--co-*` variables, grades blur in privacy mode, the system reduced motion setting always wins, accessibility audit keeps KNOWN_PROBLEMS empty, update old tests rather than weakening them. Calm by default: every new thing is quiet and most of it is off or minimal in the Calm look.

## Task 1: progress rings per class in the To do widget

* In the To do widget add an optional "Class progress" strip above the list: one small indicator per class (colour from the course colour the widget already uses), showing done out of total for the chosen timeframe, with a text label for screen readers and a title like "Biology: 3 of 5 done". Hover or focus shows the same text.
* Shapes (the "Ring style" setting, a select in the widget's gear form and in the Fine tune To do section): `ring` (thin circle), `donut` (thick circle with the number inside), `square` (rounded square filling from the bottom), `bar` (short pill bar), `dots` (one dot per item, filled when done), `none`. All drawn with inline SVG or CSS in the shadow root, colours from `--co-*` and the course colour, nothing animated except a short fill transition when `widgets.look` motion allows it.
* Options (widget config fields, all with sensible defaults and normalised in lazy code): Show for = all classes / only classes with open tasks (default) ; Count toward progress = all items / only items with points; Timeframe = today / next 3 days / this week (default) / next 2 weeks / this month; Due format = date and time / "in 2 days" (default); Highlight urgent = on (default) / off; Show missing items = on / off; Group by = day (default) / class / none.
* "Done" comes from what the widget already knows: Canvas planner completion, submitted state if the planner data carries it, and Easel's own local ticks. No new API calls beyond what the widget already makes; if a needed field is not in the data, say so in the report and use only what exists.
* Default look: Calm shows no rings (strip hidden) unless the student turns "Class progress" on, because a calm list is the default; Vivid turns rings on. A one click "Add class progress" button in the To do gear form.
* Streaks: a small optional "Streak" chip (days in a row with everything due that day done), off in every look by default, stored locally with the widget's own data, never sent anywhere, with a Reset streak button and a gentle copy that never shames ("0 days, start fresh any time"). If it costs more than about 1.5 KB or complicates the data store, skip it and say so.

## Task 2: hide Canvas's own to do list when ours is on

* A layout setting (next to "Hide the right side panel") "Hide Canvas's own To Do list when an Easel To do widget is showing", default off. Uses the existing layout rule machinery in `src/config/selectors.js` (core, keep to a few lines) with selector status `unverified` and a health report line when the target is not found. On the new dashboard the To Do is a widget in the Dashboard tab and a `data-testid` is unknown, so target conservatively by the tested structure we have and degrade to doing nothing with an honest health line "could not find Canvas's To Do". Never hide anything that is not clearly the To Do list. Test with the mock page that has a right side To Do panel.

## Task 3: share a look or theme as a code, nicknames and card pictures

* Theme code: "Copy theme code" and "Paste theme code" in the Themes panel. A code is the validated theme JSON (the same validation as theme file import, 4 KB cap after validation), compressed with the built in `CompressionStream` if available else plain, base64url, prefixed with `easel1:`. Pasting runs the same validation as file import, drops unknown keys, shows what it will change and asks before applying. Do the same for widget looks (`widgets.look`) with the `easelLook1:` prefix. All local, no network. Note the code contains no personal data; add a test that proves exports hold no course names, ids or grades.
* Course nicknames: in the Per course panel add "Show as" (max 40 characters) to rename a course for yourself on the dashboard cards, in Easel widgets and in search results only. Canvas already has nicknames through its own API (read only here) so show Canvas's nickname when present and let Easel's override win. Stored locally keyed by course id (the existing per course store), included in export and reset, escaped everywhere it is shown.
* Card pictures from a file: on the Per course panel "Choose a picture" (file picker, image types only, resized client side to at most 480 by 270 and about 40 KB stored as a data URL through the same storage path as the background image, a total cap across all courses of 400 KB with a clear message when full), used as the header of that course's card in the Courses widget and as the picture on Canvas's own dashboard cards only if a verified selector exists (otherwise Courses widget only, and say so). A remove button. No pictures by web address (that would be a network call to a host the student did not choose through our consent flow).
* Grade on the card: Courses widget option "Show grade": always, on hover or focus, never (default always when a grade exists, privacy blur still applies).

## Task 4: quick setup (a gentle start, not another settings wall)

* A one page "Quick setup" in the options page, shown once after install (a calm banner at the top of the options page, dismissible, never forced, not a tab spam; opened from the popup "Set up Easel" link too). Four short steps on one screen: pick a look (Calm, Minimal, Cosy, Vivid, Glass, each a small live sample), pick dark mode (Off, On, Follow my device), pick a starter layout (Top band, Right rail, Nothing yet), pick whether to keep your school's colours on the menu and buttons. An Apply button and a "Not now" link. Then a line "Everything here can be changed later in Settings". Keyboard operable, labelled, in the existing style, no new permissions. Remember completion in settings so it never reappears; Reset everything brings it back.

## Tests

* Unit: ring shape renderers (each style, 0 of 0, 0 of 5, 5 of 5, many items), progress counting (timeframes, points only, missing), config normalisation and rejection of junk, theme code round trip and rejection (bad prefix, oversize, wrong shape, `__proto__` keys), look code, nickname escaping and caps, picture size cap logic, quick setup apply mapping.
* Integration (Playwright): the strip appears per class with correct counts and labels; each style renders; hover text; rings off in Calm by default and on in Vivid; hide Canvas's To Do removes it on the mock and does nothing and reports on a page without it; theme code copy then paste into a fresh profile reproduces the theme; picture upload shows in the Courses widget and respects caps; nickname shows in widgets and search and Canvas nickname fallback; grade modes with privacy blur; quick setup appears once, applies the four choices, never returns, Reset everything brings it back; quiz fixture still has nothing of ours; reduced motion; the a11y audit with every new control; the tour test.
* Run `npm test`, `npm run test:int`, `node tools/audit.mjs` (0 findings), `npm run build`, `node tools/build.mjs --zip`.

## Look at it (required)

Use the screenshot script. Take screenshots (device scale 2, light and dark) of: each ring style in the To do widget in Calm and Vivid; the To do widget with class progress on at 225 and 320 pixels; the Themes panel with the code box; the Per course panel with nickname and picture; the Quick setup banner and screen. Open them with the Read tool as a calm minimal product designer and fix what looks loud, cramped or inconsistent; repeat at least twice. Save the best set in `docs/screens/`, delete obsolete ones. Update `docs/MVP_REPORT.md`, `docs/TEST_CHECKLIST.md`, `README.md`, `docs/A11Y_FINDINGS.md`, `docs/PRIVACY.md` (theme codes and pictures are local only) and add a short `docs/COMPETITOR_NOTES.md` that records the findings in this plan's "Why" section with their sources (public pages only) and the licence caution.

## Process and report

Small commits, push after each, stage only your files. Commit messages end with these two lines exactly:

```
Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UiUA26dPhchF9N62tPjYV2
```

Final report, short and plain: what changed per task, test counts, sizes (core, lazy, package), screenshots, deviations, anything skipped and why (streaks, card pictures on Canvas's own cards), what is unverified (a real Canvas, Firefox), and what the author sees first.
