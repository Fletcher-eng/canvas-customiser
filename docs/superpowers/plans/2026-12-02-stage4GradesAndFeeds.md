# Stage 4: Grade Tools and Calendar Feeds Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task by task. The author wants the build done by an Opus model. Steps use checkbox syntax (`* [ ]`) for tracking.

**Goal:** Grade tools (GPA calculator with scales and cutoffs, a what if score tool, a target grade simulator, a grade trend chart) and calendar feeds (any iCal link, including the private link Google Calendar gives for Google Classroom) with an agenda widget and feed events in the to do widget.

**Architecture:** Pure maths and parsers (`grades/calc.js`, `core/ics.js`) with heavy unit tests; thin widgets on the existing widget platform; feed downloads happen only in the service worker after an explicit permission click and are written to the Network log. Grade data stays in memory or `storage.session` except an opt in daily history.

**Tech Stack:** Unchanged. Zero npm dependencies. Playwright for browser tests.

**Spec:** `docs/PLAN.md`, features D (grades) and calendar feeds in section 12. Read `docs/PHASE3A_REPORT.md` and `docs/PHASE3B_REPORT.md` first; their reports win over their plans where they differ.

## Global Constraints

Earlier plans still apply. Changed or new:

* Core scripts under 150 KB, all lazy modules together under 300 KB (raise the limit in `tools/build.mjs` from whatever it is now and say so), package under 1 MB.
* Settings schema moves to version 5 through a real migration. Older settings and exports must still import.
* Grade data (scores, grades, assignment names) is never written to `storage.local`, never exported and never logged. The only exception is the opt in grade history below, which holds one percentage per course per day and no names.
* Canvas requests stay GET only and go through the existing client one at a time. Assignment data is fetched **only for the course the author picks** in the what if tool, never for all courses at once.
* A calendar feed URL is a secret. It is stored only in `storage.local` under `feedSecrets`, never in settings, never in exports, never in the Network log, never in error messages, never in the DOM, never in console output. Feed requests are made only by the service worker, only after the author grants permission for that feed's host in a click, with `credentials: "omit"`, a 15 second timeout and a 2 MB cap.
* Every outside request is written to the Network log (host and purpose only).
* All feed and Canvas text reaches the page through `textContent`.
* No em or en dashes anywhere. Avoid hyphens in prose and UI text. camelCase file names.
* Commit after every task. Follow harness attribution rules. Branch `claude/upbeat-fermat-3rie3e`. Push after Tasks 3, 6 and 10.

## Review Focus

1. Wrong grade maths: weighted groups where some groups have no graded work, drop lowest and drop highest, excused work, ungraded work, extra credit (zero possible points), a group with weight but no assignments, weights that do not add to 100, scores above possible, null scores, and the unweighted case. The tool must show a visible warning when its baseline disagrees with Canvas's own computed score by more than 0.5 percentage points. (Tasks 2, 5)
2. Secret leakage: the feed URL must not appear in settings, an export file, the Network log, a thrown error, a widget, a console message, or a test snapshot. (Tasks 1, 8, 10)
3. Hostile or odd calendar text: `<script>` and `<img onerror>` in SUMMARY, escaped commas and newlines, folded long lines, CRLF and LF, a missing END line, a 3 MB feed, 5000 events, an event with no DTSTART, a cancelled event, an all day event, a TZID zone around a daylight saving change, a weekly repeat with BYDAY, COUNT and UNTIL, an EXDATE. Expect safe text, correct local times, caps respected, no hang. (Task 7)
4. Permission and network failures: permission denied, host unreachable, HTTP 404 or 403, an HTML page instead of ICS, a redirect to another host, a slow server. Expect a calm message per case, no stored half result, no repeated retry loop. (Task 8)
5. Time: events near midnight, all day events shown on the right local date, a laptop in another time zone, an agenda opened across a daylight saving change, stale feed data older than the refresh window. (Tasks 7, 9)

## Facts from earlier stages (use them)

* Course cards and the to do widget already call `CO.api.courses()`, `colours()`, `planner()`. The client is `CO.api.getClient()` with `get`, `getAll`, strictly one request at a time, retries on throttling, `ApiError` kinds `auth`, `rateLimit`, `server`, `network`, `parse`, `badRequest`.
* Verified on a real Canvas: course objects carry `apply_assignment_group_weights`, `hide_final_grades`, and `enrollments[]` with `computed_current_score`, `computed_final_score`, `computed_current_grade`, `computed_final_grade`. The assignment group and submission shapes are documented but **not verified on the author's Canvas**: read them defensively and say so in the report.
* The widget registry, `CO.widgets.register`, field kinds (`text`, `checkbox`, `number`, `select`, `datetime`), `ctx.data`, edit mode, and the options page patterns are in place. The Network log writer `CO.netlog.createLog(area)` and the Options "Network log" section exist from Stage 3B.
* The service worker has the `lazy:load` handler and domain sync; permissions requested from options must be the first await in the click handler.

## File Map

```
src/config/schema.js            (modify) version 5: grades, feeds
src/grades/calc.js              pure grade maths (lazy module "grades")
src/grades/data.js              assignment group loading and course picking helpers
src/core/ics.js                 ICS parser (used by the service worker and tests)
src/background/feeds.js         feed fetch, secrets, refresh, caching
src/background/serviceWorker.js (modify) messages feeds:refresh, feeds:list
src/widgets/types/gpa.js whatIf.js gradeTrend.js agenda.js
src/widgets/types/todo.js       (modify) feed events
src/background/lazy.js          (modify) module "grades"
src/options/*                   (modify) Grades and Calendar feeds sections
tests/...                       unit tests, mock assignment groups, mock ICS server
docs/PHASE4_REPORT.md
```

## Shared Types

```
Settings v5 adds:
  grades: { scale: "standard4" | "plusminus433" | "five" | "custom" (default "standard4"),
            cutoffs: { "A+": 97, "A": 93, "A-": 90, "B+": 87, "B": 83, "B-": 80, "C+": 77, "C": 73, "C-": 70,
                       "D+": 67, "D": 63, "D-": 60, "F": 0 }   // each 0..120, strictly non increasing in this order
            customPoints: { [letter]: number 0..10 }          // used when scale is "custom"
            courseOverrides: { [courseId digits]: { credits: 0.5..10, kind: "regular"|"honors"|"ap" } }  // max 40
            recordHistory: false }
  feeds: [{ id: /^[a-z0-9]{8}$/, name: string (1..40), enabled: boolean }]   // max 10, NO url here
Storage keys added: feedSecrets { [feedId]: url }, feedEvents { [feedId]: { t: epochMs, events: Event[] } },
                    gradeHistory { [courseId]: [{ d: "YYYY-MM-DD", s: number }] } (max 180 per course, 40 courses)
Event = { uid: string, title: string, start: epochMs, end: epochMs | null, allDay: boolean, location: string | null }
Grade input from Canvas (read defensively):
  group = { id, name, group_weight: number|null, rules: { drop_lowest?: n, drop_highest?: n, never_drop?: id[] }|null,
            assignments: [{ id, name, points_possible: number|null, omit_from_final_grade?: boolean,
                            submission?: { score: number|null, excused?: boolean, workflow_state?: string } | null }] }
```

---

### Task 1: Schema version 5, secrets and exports

**Files:** Modify `src/config/schema.js`, `src/core/storage.js`. Test: `tests/unit/schema.test.js`, `tests/unit/storage.test.js` (extend).

**Interfaces:** `VERSION = 5` with a real `MIGRATIONS[5]`; `defaults()` and `validate` for `grades` and `feeds` per Shared Types (cutoffs must be numbers in range and non increasing else the default plus an error; `courseOverrides` keys digits only, max 40; a `feeds` entry with an extra `url` field has the field dropped and the error `feeds[i].url`; max 10 feeds). Export includes `grades` and `feeds` (names only) through settings; `feedSecrets`, `feedEvents`, `gradeHistory` are **never** in an export; an import of a settings file never writes those keys.

* [ ] **Step 1: Write failing tests.** v4 migrates to v5 keeping everything; a feed with a `url` field loses it with the error; export JSON text contains none of a fake secret URL stored in `feedSecrets` (Review Focus 2); cutoffs out of order fall back; 41 overrides truncate.
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.**
* [ ] **Step 4: Run `npm test` and `npm run test:int`; confirm PASS.**
* [ ] **Step 5: Commit** `Add settings version 5 with grade and feed settings`.

### Task 2: Grade maths

**Files:** Create `src/grades/calc.js`. Test: `tests/unit/gradeCalc.test.js`.

**Interfaces (all pure):**
* `CO.grades.calcCourse(groups, opts: { weighted: boolean, whatIf?: { [assignmentId]: number | null }, treatUngradedAsZero?: boolean }): { percent: number | null, earned: number, possible: number, groups: { id, name, percent: number | null, weight: number | null, counted: number }[] }`.
  * Rules (Canvas style): an assignment counts when it has a numeric score (from `whatIf` when present, else `submission.score`), is not excused, and does not have `omit_from_final_grade`. With `treatUngradedAsZero` (the "final" view) ungraded non excused assignments count as 0. Drop rules apply per group on the counted assignments by score divided by points possible (lowest first for `drop_lowest`, highest first for `drop_highest`), never dropping ids in `never_drop`. Group percent is earned over possible, with extra credit (`points_possible` 0 or null) adding to earned only. Unweighted: sum earned over sum possible across all groups. Weighted: sum of `group percent * weight` over groups that have at least one counted assignment, divided by the sum of those groups' weights (when that sum is not 0). `percent` is null when nothing counts. Scores above possible are allowed.
* `CO.grades.letter(percent: number, cutoffs): string` highest letter whose cutoff is at most the percent (rounded to 2 decimals), `"F"` below the lowest, null for a null percent.
* `CO.grades.points(letter: string, scale: string, customPoints?): number | null` per the tables below.
* `CO.grades.gpa(courses: { percent: number|null, credits: number, kind: string }[], settings.grades): { gpa: number | null, credits: number, rows: { letter, points }[] }` skips null percents and zero credits, adds 0.5 (honors) or 1.0 (ap) to points for non F letters when `scale` is not `custom`, and rounds the GPA to 2 decimals.
* `CO.grades.neededAverage(groups, opts, target: number, courseId?): { needed: number | null, remainingPoints: number, possible: boolean, message: string }` returns the average percentage the author must score on all **ungraded, non excused** assignments to end at `target` percent (using the same rules and weights, searching with bisection between 0 and 200), `possible: false` when even 200 percent is not enough, and plain sentences for `message` ("You need an average of 84.2% on the 3 assignments still to be graded.").
* Tables: `standard4` A 4.0, A- 3.7, B+ 3.3, B 3.0, B- 2.7, C+ 2.3, C 2.0, C- 1.7, D+ 1.3, D 1.0, D- 0.7, F 0 (A+ counts as A). `plusminus433` A+ 4.33, A 4.0, A- 3.67, B+ 3.33, B 3.0, B- 2.67, C+ 2.33, C 2.0, C- 1.67, D+ 1.33, D 1.0, D- 0.67, F 0. `five` letter without sign: A 5, B 4, C 3, D 2, F 0.

* [ ] **Step 1: Write failing tests** with hand computed fixtures: unweighted two groups (earned 45 of 50 and 30 of 40 gives 80.0 percent... compute exactly in the test); weighted 40 and 60 with a third group of weight 0 and a fourth empty group of weight 20 (the empty one is ignored and the others are rescaled); drop lowest 1 in a group of four; drop highest; `never_drop` honoured; excused ignored; extra credit raises a group above 100; an ungraded assignment ignored in current and zero in final; `omit_from_final_grade` ignored; null score and null possible do not throw; what if scores change the result and the original input is not mutated; `letter(89.995)` rounds to 90.00 and gives A-; `points` for each scale; `gpa` with honors and ap and an F; `neededAverage` hits the target within 0.05 when possible and reports impossible when not (Review Focus 1).
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.**
* [ ] **Step 4: Run `npm test`, confirm PASS.**
* [ ] **Step 5: Commit** `Add pure grade maths`.

### Task 3: Assignment data and the GPA widget

**Files:** Create `src/grades/data.js`, `src/widgets/types/gpa.js`. Modify `src/api/canvasApi.js`, `src/background/lazy.js`, `src/options/*` (Grades section). Test: `tests/unit/gradeData.test.js`, `tests/integration/gpa.test.js`, mock server fixtures.

**Interfaces:**
* `CO.api.assignmentGroups(courseId: string)` calls `/api/v1/courses/<id>/assignment_groups` with `include[]=assignments`, `include[]=submission`, `per_page=50` through `getAll` (the id must be digits only). `CO.grades.normaliseGroups(raw: any[]): group[]` (pure, defensive: drops entries without an id, coerces numbers, ignores unknown fields).
* Lazy module `grades` lists `grades/calc.js`, `grades/data.js` and the three grade widgets; the widgets module and options load it as needed (widgets that need it call `CO.lazyLoad("grades")` first, or add its files to the widgets list if that is simpler; record the choice).
* `gpa` widget: label "GPA", size 300 by 260, defaults `{ scale: "", gradeType: "current" }` (empty scale means use `settings.grades.scale`), fields `gradeType` (select current or final). Shows the GPA, credits, and a row per course (display name, percent, letter, points) built from `CO.api.courses()` and the enrollment scores (no per course assignment calls), applying `courseOverrides` for credits and kind and the cutoffs. Hidden or missing grades are listed as "No grade" and left out of the GPA.
* Options "Grades" section: scale select (the three tables and Custom), cutoff number inputs (13 rows, validation message when out of order), custom points inputs shown only for Custom, a per course table (names come from the cached course list if available else "Course <id>") with credits and kind selects, "Reset grade settings" using `store.reset("grades")`.

* [ ] **Step 1: Write failing tests.** Unit: `normaliseGroups` on a messy fixture (string numbers, missing submission, extra fields). Integration with a mock `assignment_groups` API: the GPA widget shows the expected GPA for the mock courses under each scale; honors adds 0.5; a hidden grade course is excluded and labelled; changing the scale in options changes the widget live; `maxInFlight` stays 1.
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.**
* [ ] **Step 4: Run `npm test` and `npm run test:int`; confirm PASS.**
* [ ] **Step 5: Commit** `Add assignment data, GPA widget and grade settings`, then push the branch.

### Task 4: What if and target grade widget

**Files:** Create `src/widgets/types/whatIf.js`. Test: `tests/integration/whatIf.test.js`.

**Interfaces:** `whatIf` widget: label "What if", size 380 by 380, defaults `{ courseId: "" }`, `ctx.data` stores `{ courseId, scores: { [assignmentId]: number } }` (the what if scores are local only and never uploaded). A course select (from `CO.api.courses()`), loads that course's groups only when chosen. Shows the current percent (from the maths and from Canvas's own `computed_current_score`), an alert row when they differ by more than 0.5 ("Our number is 86.2 and Canvas says 87.0. Your school may use rules we do not handle."), then groups with assignments, each with a number input prefilled by the real score or empty when ungraded; typing changes the projected percent and letter at once; "Reset what ifs" clears them. A "Target" row: a number input for the target percent and a result sentence from `neededAverage`, and the same for the target letter via the cutoff.

* [ ] **Step 1: Write failing integration tests.** Choosing a course loads exactly one `assignment_groups` request chain; typing 100 into an ungraded assignment raises the projected percent to the value the maths gives; the mismatch alert shows for a mock course whose Canvas score differs and is absent when it matches (Review Focus 1); the target sentence for a reachable target names the needed average, and for an impossible target says so; what ifs survive a reload and "Reset what ifs" clears them; no request other than `/api/v1/courses` and `/api/v1/courses/<id>/assignment_groups` is made.
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.**
* [ ] **Step 4: Run `npm test` and `npm run test:int`; confirm PASS.**
* [ ] **Step 5: Commit** `Add what if and target grade widget`.

### Task 5: Grade trend widget and opt in history

**Files:** Create `src/widgets/types/gradeTrend.js`. Modify `src/grades/data.js`, `src/options/*`. Test: `tests/unit/gradeHistory.test.js`, `tests/integration/trend.test.js`.

**Interfaces:**
* `CO.grades.history.record(area, days: {[courseId]: number}, now: () => number): Promise<void>` (only when `settings.grades.recordHistory`): writes at most one point per course per local date, keeps 180 points per course and 40 courses, ignores non finite numbers. `list(area)` and `clear(area)`. Called by the course cards widget and the GPA widget after they load percentages.
* `gradeTrend` widget: label "Grade trend", size 340 by 220, defaults `{ courseId: "" }`, draws an inline SVG line chart (`createElementNS`, an axis, up to 180 points, a title and `aria-label` summarising start and end) for the chosen course or the average of all courses; with history off it shows "Turn on grade history in settings to see a trend. It saves one percentage per course per day on this device."
* Options Grades section: switch "Save a daily grade history on this device", "Delete grade history" button with `confirm`. History is never exported and never sent anywhere.

* [ ] **Step 1: Write failing tests.** Unit: two `record` calls the same date keep one point (the later value wins), 200 days keep 180, a `NaN` is ignored, `clear` empties. Integration: with history on and mock grades, one point is stored per course after the course cards load, none when off, none contains a course name; the widget draws a polyline with the expected number of points; "Delete grade history" empties it; an export file never contains `gradeHistory`.
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.**
* [ ] **Step 4: Run `npm test` and `npm run test:int`; confirm PASS.**
* [ ] **Step 5: Commit** `Add grade trend widget with opt in history`.

### Task 6: The ICS parser

**Files:** Create `src/core/ics.js`. Test: `tests/unit/ics.test.js` with fixture files.

**Interfaces:** `CO.ics.parse(text: string, opts: { fromMs: number, toMs: number, maxEvents?: number (default 2000), tzOffset?: (tzid: string, localMs: number) => number | null }): { events: Event[], truncated: boolean }`.
* Unfolds lines (a line starting with a space or tab continues the previous), accepts CRLF or LF, unescapes `\n`, `\N`, `\,`, `\;`, `\\`, reads only `VEVENT` blocks (an unterminated block at the end of the text is ignored), skips `STATUS:CANCELLED` and events without a usable `DTSTART`.
* `DTSTART` forms: UTC `...Z`, floating local `YYYYMMDDTHHMMSS`, `;TZID=Zone:` (resolved by `opts.tzOffset`, which the service worker supplies using `Intl.DateTimeFormat` for the zone; an unknown zone falls back to floating), and `;VALUE=DATE` for all day (start at local midnight, `allDay: true`). `DTEND` or `DURATION` give `end`; all day end dates are exclusive in iCal and must be returned as the exclusive end.
* `RRULE` support: `FREQ` of DAILY, WEEKLY (with `BYDAY`), MONTHLY (same day number), with `INTERVAL`, `COUNT`, `UNTIL`, and `EXDATE`; occurrences are expanded only inside `[fromMs, toMs]`; other `FREQ` values or `BYSETPOS` and similar are treated as a single event. Events sorted by `start`. `title` is the unescaped `SUMMARY` cut to 200 characters, `location` cut to 200. At most `maxEvents` are returned, `truncated` says if more existed.
* `CO.ics.tzOffsetFromIntl(tzid, localMs): number | null` (in the same file, using `Intl.DateTimeFormat` with `timeZone`, returning null for an invalid zone).

* [ ] **Step 1: Write failing tests** with fixtures for every item in Review Focus 3: a Google Classroom style single event; a folded long SUMMARY; CRLF and LF; `\,` and `\n` escapes; `<script>` in SUMMARY stays as plain text in the result; a cancelled event skipped; an all day event with exclusive end; a TZID `America/New_York` event across the March daylight saving change giving the right UTC instants; a weekly BYDAY `MO,WE` rule with COUNT 5, another with UNTIL, and one with an EXDATE; a monthly rule; an unknown FREQ giving one event; 5000 events truncated at 2000 with `truncated: true` in under 500 ms; a block with no END and an event without DTSTART ignored; a 3 MB string returns without hanging (the caller caps size, but the parser must not be quadratic).
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.**
* [ ] **Step 4: Run `npm test`, confirm PASS.**
* [ ] **Step 5: Commit** `Add ICS parser`, then push the branch.

### Task 7: Feed fetching in the service worker

**Files:** Create `src/background/feeds.js`. Modify `src/background/serviceWorker.js`, `src/manifest.json` if needed, `tests/helpers/server.js`. Test: `tests/unit/feeds.test.js`.

**Interfaces:** `CO.feeds.parseFeedUrl(text): { ok: true, url: string, host: string } | { ok: false, reason: string }` accepts only `https` URLs (an `webcal://` prefix is rewritten to `https://`), no credentials in the URL, host with a dot, total length at most 2000, and rejects local or IP hosts. `CO.feeds.refresh(ext, id, deps)` loads the secret, checks `ext.permissions.contains` for the host (else `{ ok: false, reason: "needs permission" }`), fetches with `credentials: "omit"`, `redirect: "manual"` (a redirect to another host is refused with a clear reason, a same host redirect is followed once), a 15 second abort, a 2 MB cap read as a stream, requires the text to contain `BEGIN:VCALENDAR`, parses with `CO.ics.parse` for the window from 7 days ago to 60 days ahead using `tzOffsetFromIntl`, stores `feedEvents[id] = { t, events }`, and writes a Network log entry (host and purpose `calendar feed`) before the request. Errors return `{ ok: false, reason }` with fixed plain sentences that never contain the URL. The service worker adds messages `{type: "feeds:refresh", id}` (replies with the result, never the URL) and `{type: "feeds:list"}` (replies with `{id, name, enabled, host, lastOk: epochMs|null}` per feed, host only), accepted only from this extension. The refresh is skipped when `feedEvents[id].t` is under 30 minutes old unless `force` is true. Add `core/ics.js` and `background/feeds.js` to the service worker `DEPS` and the manifest background list.

* [ ] **Step 1: Write failing tests.** `parseFeedUrl`: `webcal://` rewrite, `http://` rejected, URL with `user:pw@` rejected, an IP host rejected, 2500 characters rejected. `refresh` with injected fake `fetch`: HTML body gives "not a calendar"; 404 gives a fixed sentence; a redirect to another host is refused; a stream over 2 MB stops and reports too big; a thrown error never contains the secret URL (assert on the returned reason and every console call, Review Focus 2); a good feed stores events and the netlog entry has only the host; a fresh cache under 30 minutes makes no fetch.
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.**
* [ ] **Step 4: Run `npm test` and `npm run test:int`; confirm PASS.**
* [ ] **Step 5: Commit** `Fetch calendar feeds in the service worker`.

### Task 8: Calendar feeds in options

**Files:** Modify `src/options/*`. Test: `tests/integration/feeds.test.js` (part).

**Interfaces:** Options section "Calendar feeds": a short explanation of how to find the private iCal address in Google Calendar (Settings, the class calendar, Integrate calendar, Secret address in iCal format) and that Google Classroom assignments appear on that calendar; fields for a name and the link (type `password` so it is not shown on screen), an "Add feed" button whose click handler calls `parseFeedUrl` first and then `ext.permissions.request({ origins: [ "https://" + host + "/*" ] })` as its first await, then stores the secret in `feedSecrets` and the feed in `settings.feeds` (random id from `CO.wutil.newId`), then triggers `feeds:refresh` with `force`, and shows the result ("12 events found" or the reason). A list of feeds with name, host, last refresh time, an enable switch, "Refresh now", and "Remove" (removes the secret, the cached events and the settings entry, and calls `ext.permissions.remove` for the host when no other feed uses it). The link is never shown again after saving. In the test build the mock feed host is covered by test `host_permissions`.

* [ ] **Step 1: Write failing integration tests** against a mock ICS server route `/feed.ics` (served from `tests/fixtures/feed.ics` with a Classroom style event, a weekly event, an all day event and a `<script>` title): adding a feed stores the secret only under `feedSecrets`; the settings key, an export file and the Network log contain no part of the URL path or token (Review Focus 2); the list shows the host only; refresh updates `feedEvents`; a feed pointing at a 404 shows the reason and stores nothing; removing clears the secret, events and entry.
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.**
* [ ] **Step 4: Run `npm test` and `npm run test:int`; confirm PASS.**
* [ ] **Step 5: Commit** `Add calendar feed settings`.

### Task 9: Agenda widget and feed events in the to do list

**Files:** Create `src/widgets/types/agenda.js`. Modify `src/widgets/types/todo.js`. Test: `tests/integration/agenda.test.js`.

**Interfaces:** `agenda` widget: label "Agenda", size 320 by 300, defaults `{ days: 7, showCanvas: true, showFeeds: true, hour12: true }`, fields for each. Reads `feedEvents` from `storage.local` (through `ctx` or `CO.ext`), asks the service worker `feeds:refresh` (not forced) for each enabled feed when the widget starts and every 30 minutes while visible, merges feed events with Canvas planner items (when `showCanvas`), groups by local date with "Today" and "Tomorrow" labels, shows times in the browser's local zone (all day events say "All day"), colour badge per source, and hides past events earlier today unless within the last hour. The `todo` widget gains a `showFeeds` field (default true) that adds feed events as rows tagged "Calendar", ticked locally with the same `doneKeys` scheme (key `feed:<id>:<uid>:<start>`).

* [ ] **Step 1: Write failing integration tests.** With the mock feed the agenda shows today's and tomorrow's events under the right headings; the all day event reads "All day" on the right date; the weekly event appears on each matching day in the window; times follow the browser time zone (run one case with the context's timezone set to `Asia/Tokyo` and one to `America/Los_Angeles` and compare); the `<script>` title is plain text and `window.__pwned` is undefined; turning `showFeeds` off removes them; the to do widget lists feed events and ticking one survives reload; stale data older than the refresh window triggers one `feeds:refresh` (count messages) (Review Focus 5).
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.**
* [ ] **Step 4: Run `npm test` and `npm run test:int`; confirm PASS.**
* [ ] **Step 5: Commit** `Add agenda widget and feed events in to do`.

### Task 10: Report and final checks

**Files:** Create `docs/PHASE4_REPORT.md`. Modify `README.md` (one line).

* [ ] **Step 1: Run `npm test`, `npm run test:int` twice and `npm run build`; keep the real outputs.**
* [ ] **Step 2: Write `docs/PHASE4_REPORT.md`:** what was built and how to use each tool; how to get the private iCal address for Google Classroom; real test counts and the three size numbers; what could break (assignment group shapes unverified, grading schemes beyond points and weights such as late penalties or school custom rules, the mismatch alert, feeds that redirect or expire, Google changing its calendar links); known gaps (no feed write back, no Canvas planner overrides, no drag order of courses, no grading period selection); decisions the builder made; the exact commit hash. No dashes.
* [ ] **Step 3: Commit** `Add Stage 4 report`, push, and stop. Do not start the next stage.

---

## Self Review (done when writing)

* **Spec coverage:** GPA calculator with scales and adjustable cutoffs (Tasks 2, 3), what if and target simulator (Tasks 2, 4), trend chart (Task 5), Canvas style weighted and dropped grade rules with a visible mismatch check against Canvas (Tasks 2, 4), Google Classroom and other calendars through private iCal links without sign in, network log, secret handling (Tasks 6 to 9). Real Google sign in stays out of scope as agreed.
* **Type consistency:** `CO.grades.calcCourse/letter/points/gpa/neededAverage/normaliseGroups/history`, `CO.api.assignmentGroups`, `CO.ics.parse/tzOffsetFromIntl`, `CO.feeds.parseFeedUrl/refresh`, the storage keys and message names are each defined once and spelled the same in later tasks.
* **Proportion:** signatures, exact values and assertions per task; bodies left to the implementer.
