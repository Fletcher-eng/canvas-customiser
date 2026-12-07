# Easel: final report (MVP)

This is the last report. It says what Easel does, how to put it on your computer, what was tested, and, most important, what to check first on your real Canvas.

Three honest warnings first:

* **Nothing was checked on a real Canvas.** Every test ran on fake Canvas pages made from memory and from your probe.
* **Firefox was never run.** It is not installed on the build machine. The Firefox build was only checked by reading it.
* **Custom scripts were never run in a real browser.** The test browser cannot switch on the user scripts feature, so a stand in was used.

## What Easel does, one line each

* **Themes:** your own colours, stock themes, a theme library you can save, share and import.
* **Dark mode:** on, off or on a schedule (times or sunset), four dark presets, a pass that darkens hard coded white boxes, and darker tool frames.
* **Look:** gradients (also moving), a background picture, Google fonts (after you agree), text size.
* **New in Stage 11:** class progress (a ring, donut, square, bar or dots per class) and an optional streak in the To do widget; hide Canvas's own To Do while an Easel To do shows; theme and look codes to share by copy and paste; your own course names ("Show as"); card pictures from a file in the Courses widget; the grade on cards always, on pointing or never; and a one screen Quick setup.
* **New in Stage 12:** a theme gallery of thirty themes (search, tags, favourites, Surprise me with Undo, Use, Remix, Share code); concentric class rings in the To do widget; and a Customise drawer that opens Easel's settings on the Canvas page itself, in tabs, following Canvas's dark mode.
* **New in Stage 14:** course colours on course pages, off by default: links in a course's page take that course's colour (the same as its dot in the Courses widget), made readable in light and dark; the menu and logo never change.
* **New in Stage 15:** a Focus timer widget (focus, short and long breaks, one dot per session today, an optional chime, no notifications), and a size trim of the lazy code and the package with no change to what you see.
* **New in Stage 13:** sixty gallery themes, most in light and dark pairs that follow the device; Make your own theme from one colour, a mood and a menu choice, readable in light and dark, with Start from this on any theme; and twelve patterns and eight soft washes for the page background, drawn on the device from the theme colours.
* **Widgets:** clock, notes (simple markdown), countdown, course cards, to do, agenda, GPA, What if grades, grade trend, Next due, Quick links, a Focus timer, and a cat that walks along the page. They sit on a 12 column grid at the top of the dashboard and push Canvas's own content down. Customise widgets lets you drag them by the header, resize them in whole cells, use the keyboard, add more, or start from a ready made layout. A right rail beside the dashboard holds widgets too (it stays in view as you scroll), and every widget can have sharp, soft, round or pill corners and a flat, outlined, raised, glass or gradient style. The To do widget groups items into Overdue, Today, Tomorrow, This week and Later, shows as a list, cards or chips, and gives a preview when you point at a row.
* **Grades:** GPA with your scale, credits and Honors or AP; What if scores and a target finder; an optional daily grade history.
* **Calendar feeds:** any iCal link (for example Google Classroom) in the Agenda and To do widgets.
* **Layout:** slim main menu, hide the logo, Help, right side panel or breadcrumbs; focus mode with an exit button and Escape; compact mode; back to top.
* **Privacy mode:** blurs your name, picture and grades on the pages Easel knows, for screenshots.
* **Search:** Ctrl or Cmd plus K finds courses, menu items, bookmarks and the open course's assignments and pages.
* **Shortcuts:** you can change them; browser keys like Ctrl+C are refused.
* **Custom CSS:** your own CSS per page.
* **Custom JavaScript:** your own scripts, off by default, Chrome 135 or newer.
* **Profiles:** save whole looks and switch with one click; give one course its own look.
* **Safety:** safe mode, master reset, a health report you can copy, a Network log.
* **Academic integrity:** Easel switches itself off on quiz pages and on course pages that hold a quiz or another tool (New Quizzes start that way).

## How to get it onto your computer

1. Install Node (version 22 was used). Nothing else is needed.
2. In the project folder run `node tools/build.mjs --zip`. You get `dist/easelChrome.zip` and `dist/easelFirefox.zip`, and the unzipped folders `dist/chrome` and `dist/firefox`.
3. **Chrome, Edge, Brave, Vivaldi, Opera, Arc:** open `chrome://extensions` (or `edge://extensions` and so on), turn on Developer mode, click Load unpacked and pick the `dist/chrome` folder. Only Chromium was tested; the others should work the same.
4. **Firefox (never tested):** open `about:debugging`, This Firefox, Load Temporary Add-on, and pick `dist/firefox/manifest.json`. Expect problems; write down what you see.
5. For custom scripts: Chrome 135 or newer. In Chrome 138 and newer also turn on "Allow User Scripts" on Easel's Details page.

## Real numbers

After Stage 15: `npm test` 711 passed, 0 failed; `npm run test:int` 397 passed, 0 failed; `node tools/audit.mjs` 0 findings; core scripts 148.3 KB of 150 KB (not grown, no core file touched); lazy modules 415.7 KB of 420 KB (12.3 KB freed by the trim, 8.0 KB spent on the Focus timer, 4.3 KB free); package 969.98 KB, under the stage's 970 KB limit (15.1 KB freed by the trim, then 1.2 KB more from the settings page and the popup to make room for the timer). The zipped Chrome package did not get smaller from the trim (it grew by 62 bytes), because zip already squeezed the repeated code. `KNOWN_PROBLEMS` is still empty.

After Stage 14: `npm test` 698 passed, 0 failed; `npm run test:int` 378 passed, 0 failed; `node tools/audit.mjs` 0 findings; core scripts 148.3 KB of 150 KB (1.6 KB lower than Stage 13: 1821 bytes freed, 167 spent), lazy modules 419.9 KB of 420 KB (not raised), package 978.1 KB of 1 MB (6.2 KB for the stage). `KNOWN_PROBLEMS` is still empty.

After Stage 13: `npm test` 683 passed, 0 failed; `npm run test:int` 361 passed, 0 failed; `node tools/audit.mjs` 0 findings; core scripts 149.9 KB of 150 KB (not grown), lazy modules 416.4 KB of 420 KB (not raised), package 971.9 KB of 1 MB (45.5 KB for the stage, including about 1 KB for the polish pass). `KNOWN_PROBLEMS` is still empty.

After Stage 12: `npm test` 659 passed, 0 failed; `npm run test:int` 349 passed, 0 failed; `node tools/audit.mjs` 0 findings; core scripts 149.9 KB of 150 KB, lazy modules 415.6 KB of 420 KB (the limit was 410 KB before this stage), package 926.4 KB of 1 MB. `KNOWN_PROBLEMS` is still empty.

After Stage 11: `npm test` 621 passed, 0 failed; `npm run test:int` 324 passed, 0 failed; `node tools/audit.mjs` 0 findings; core scripts 149.8 KB of 150 KB, lazy modules 397.8 KB of 410 KB (the limit was 380 KB before this stage), package 841.6 KB of 1 MB. `KNOWN_PROBLEMS` is still empty.

After Stage 10: `npm test` 597 passed, 0 failed; `npm run test:int` 308 passed, 0 failed; `node tools/audit.mjs` 0 findings; core scripts 149.0 KB of 150 KB, lazy modules 369.8 KB of 380 KB (the limit was 340 KB before this stage), package 776.2 KB of 1 MB. `KNOWN_PROBLEMS` is still empty.

After Stage 9C: `npm test` 580 passed, 0 failed; `npm run test:int` 284 passed, 0 failed; `node tools/audit.mjs` 0 findings; core scripts 149.5 KB of 150 KB, lazy modules 329.2 KB of 340 KB (the limit was 300 KB before this stage), package 723.3 KB of 1 MB. `KNOWN_PROBLEMS` is still empty.

After Stage 9B: `npm test` 569 passed, 0 failed; `npm run test:int` 268 passed, 0 failed; `node tools/audit.mjs` 0 findings; core scripts 149.0 KB of 150 KB, lazy modules 294.6 KB of 300 KB, package 681.9 KB of 1 MB. `KNOWN_PROBLEMS` is still empty.

From the final commit of Stage 8 (see the end of this file):

* `npm test`: 533 passed, 0 failed (518 before Stage 8).
* `npm run test:int`: 252 passed, 0 failed (229 before Stage 8). One full run before that had one timing failure in a new test (the Delete all calendar links message was read before it showed); the test now waits for it, and the next full run passed.
* `node tools/audit.mjs`: 0 findings.
* Sizes (`npm run build`): core scripts 146.7 KB of 150 KB, lazy modules 232.4 KB of 300 KB, package 615.7 KB of 1 MB. The core limit was not raised; about 3.3 KB of core is still free.
* Accessibility: `KNOWN_PROBLEMS` is empty and every problem in `docs/A11Y_FINDINGS.md` is fixed (15, the cat, needs no fix). No real screen reader was run.
* The product tour measures the dashboard load event with everything on against the same page with no Easel: about 45 to 50 ms against about 20 ms in the test machine (the limit in the test is 1.5 seconds more).

## Check these first on your real Canvas (riskiest first)

Do them in this order. For each one, if it goes wrong, send back a screenshot (with Privacy mode on) and the health report from the popup ("Copy health report"). The probe from Phase 0 helps too if a page looks very wrong.

1. **A New Quiz.** Open a New Quiz assignment (and a classic quiz). Easel must do nothing at all: no colours, no widgets, no cat, Ctrl+K and Alt+F do nothing. *Failure looks like:* the quiz frame looks inverted or coloured, or a widget sits on top. Send: the address shape (replace numbers with N), a screenshot, and whether the quiz frame is inside an iframe.
2. **A course whose address has `~` or `sis_course_id:`** (if your school has any). Same as above.
3. **Dark mode on the dashboard, a course page, a discussion and the grades page.** *Failure:* white boxes, unreadable text, black on black. Send screenshots and the health report.
4. **The theme first paint.** Reload the dashboard a few times. *Failure:* a white flash before the colours, or colours that stay old after a change.
5. **Layout switches** (slim menu, hide right side, focus mode, compact). *Failure:* content under the menu, cut off text, a page that cannot scroll. Focus mode must always leave with the Exit button or Escape.
6. **Privacy mode on the grades page.** Look at the Total line in the right column, the score cells and your name and picture. *Failure:* anything sharp. Note exactly which part.
7. **Course cards, GPA and What if** with your real courses. *Failure:* empty cards, wrong scores, or the What if widget warning that its number differs from Canvas. Send the course's group weights and drop rules (no names). Then log out and log in as someone else on the same browser (a parent's account is fine): their own courses must show, never yours.
8. **Next due, To do and Agenda.** Compare with your Canvas planner. *Failure:* missing or doubled items, wrong times.
9. **A calendar feed** (your Canvas calendar link or a Google one). *Failure:* "another address" for a link that works in a calendar app.
10. **Widgets above your dashboard (Stage 9B).** Add the starter layout and look at the top of your dashboard. The Dashboard heading and your cards must start just below the widgets, with nothing hidden under them. Collapse the main menu, switch the dashboard between card and list view, and make the window narrow. *Failure:* widgets on top of the heading or cards, widgets off to one side of the content, or a gap that does not close when you remove widgets. Send a screenshot and the health report; the report says "Widgets above the dashboard" is missing if `#content` was not found, and then the widgets float without pushing anything.
10. **The right rail (Stage 9C).** Open Customise widgets, choose Starter layouts, Right rail. Next due and To do must sit in a column at the right of the dashboard, beside Canvas's own content and not on top of it; the dashboard cards must make room on their right. Scroll down: the rail must stay in view and stop at the end of the content. Try it with Canvas's right side panel shown and hidden (the Layout setting "Hide the right side panel"), and make the window narrower than 1000 px: the rail widgets must move into the band at the top. *Failure:* the rail covers the cards or the right side panel, a gap that stays when the rail is gone, or a rail that jumps while scrolling. Send a screenshot and the health report.
10. **Search** (Ctrl+K) for an assignment in a course. *Failure:* nothing found that Canvas's own search finds.
11. **Custom scripts** (if you want them): save `document.title = "Easel test";`, turn it on, reload. *Failure:* the title does not change, or the panel never says ready. Send the panel text and your Chrome version.
12. **Class progress and Canvas's To Do (Stage 11).** In the To do widget's gear press "Add class progress" and compare each class's "3 of 5 done" with your planner. Then switch on Layout, "Hide Canvas's own To Do list". *Failure:* counts that do not match what you handed in, or Canvas's To Do still showing (the popup then says "Could not find Canvas's To Do"). Send the layout report and a screenshot.
13. **The Customise drawer (Stage 12).** On the dashboard press Customise, and also try it from the popup. The settings must show in a drawer on the right within about 2 seconds, and a colour change must paint the page behind it. *Failure:* a small window opens instead (your Canvas blocked the frame; note it, the window still works), the drawer is blank, or it opens on a quiz page. Send the health report and a screenshot.
14. **Course colours (Stage 14).** In Settings, Look, switch on "Use each course's colour on its pages" and open two courses you gave different colours in Canvas. Links in the page content must take each course's colour; the main menu, its icons and badges, the logo and the breadcrumbs must not change. *Failure:* nothing changes (the content link selector missed), or something in the menu changes colour. Send a screenshot and the health report (it should say "Course colour used").
15. **Firefox** (only if you want a Firefox version later).

Everything else is in `docs/TEST_CHECKLIST.md`, section by section.

## Everything known to be unverified

* Every Canvas selector marked `unverified` in `src/config/selectors.js` (most of them). They were worked out, not seen.
* The New Quizzes launch frame shape, and which tool frames suspend a page.
* Layout CSS (margins, widths) and which element scrolls (Back to top reads `document.scrollingElement`).
* Planner, assignment group and submission shapes from the Canvas API.
* The grade rules: weights over 100, drop lowest and drop highest picking the best set, never drop with one droppable item, `pending_review` scores.
* The privacy blur targets, including the grades Total line, the all courses grades table and the submission score (added as guesses).
* Calendar feed redirects on real calendar sites.
* `userScripts.execute`, its error messages, and the Allow User Scripts flow.
* Everything about Firefox, including whether it sends a document id and has `userScripts.execute`.
* The `/api/v1/users/self` answer on your Canvas, which Easel now asks once per page to keep one student's cached grades away from another.
* Closed shadow roots: the test build keeps them open so the tests can look inside, so the closed ones were only tried in one test (the search box) and in Node.
* Stage 11: Canvas's To Do markup that "Hide Canvas's own To Do" targets; whether the planner's `submissions` carry `submitted` and `missing` on your Canvas (class progress counts from them); `CompressionStream` and `OffscreenCanvas` WebP saving in Firefox.
* Stage 14: whether course page links and primary buttons on your Canvas match `#content a` and `.Button--primary, .btn-primary` inside `#wrapper.ic-Layout-wrapper`, and whether the Courses API's `course_color` ever differs from your own course colours.
* Keyboard shortcuts on Windows with Alt (Alt+F can open the browser menu), on Macs, and on other keyboard layouts.

## What was left out on purpose

* No account, sync, server, analytics or remote code.
* No background picture from a web address, no animated backgrounds, only Latin font subsets.
* No writing back to Canvas, no grading periods, no yearly repeating calendar events.
* Custom scripts cannot be stopped once running; a script can call `easel.onSuspend(fn)` to stop itself when Easel steps back.

## Done in Stage 8 (the clean up)

* **Review fixes, privacy first.** The Canvas data cache is filed under a hash of who is signed in and dropped when someone else signs in or Canvas says you are signed out (Part 1 W7). Easel's panels on Canvas pages use closed shadow roots, so page scripts cannot read your notes or grades (W8). The page copy keeps only a yes or no for its own site, not your list of school addresses (W10). Frames inside a removed Canvas editor let go of their documents (W4). Reset everything now deletes calendar links too and says so, and a new "Delete all calendar links" button deletes every link, also hidden ones (W6).
* **Small review fixes:** custom CSS strings end at a carriage return or form feed (Part 3 M3); a selector marked missing is never used (Part 2 M5); Escape while typing in a box keeps focus mode on (Part 2 M4); course search results that stop matching drop out (Part 2 M1, first half); the search "dark mode" action is hidden while a schedule is set (Part 2 M2); the shortcut recorder stops when its button loses focus (Part 2 M3); a stray file in `src` stops the build (Part 2 M7, already done by the audit, now tested); the popup names changed sections in plain words (Part 3 M6); importing settings asks before replacing your profiles (Part 3 M5); the grade trend comment matches the code (Part 1 M6); a dashboard only cat no longer loads the widgets everywhere (Part 1 M10); the first paint never applies custom CSS on a course page (Part 3 M2).
* **Safety tests** from the Stage 7B plan, Task 2, all written: moving into a quiz page in place and back, safe mode leaves no trace and stops watching, features switched off leave every computed style as on a page without Easel, no console message in any world says a module is missing, and an extension reload with a tab open throws nothing.
* **Accessibility:** findings 8 and 10 to 14 fixed, each with a new check or test that failed first; the audit now covers the Stage 6 screens with content in them, the popup's profile list, the pet and two widgets of one type.
* **The whole product tour test** (`tests/integration/tour.test.js`), with the load time comparison.

## Still not done

* **Review items left open, with the reason:** Part 1 M1 (WKST in weekly repeats), M2 (unsupported repeat rules shown as one event), M7 (a total work limit for one feed) and M8 (unknown keys in an imported file): each needs more work than a clean up stage, and none is a privacy or safety problem. Part 1 M4 (`?easel_safe=1` stays on for every page): left as it is, because it only turns safe mode on, and the checklist says so. Part 1 M9 and Part 3 W6 (grade rules): need a real course to check. Part 2 M1, second half (the search box reads the course from the page once), M6 (Back to top may cover the menu's collapse button): need a real Canvas to see. Part 3 M1 (course looks in the page copy are not dropped oldest first) and M4 (the custom script error channel): would cost core space or touch code that was never run in a real browser. Part 3 M8 is a store review note, handled in the documents.

## When something looks broken

1. Turn on **Safe mode**: the popup switch, or press **Alt+Shift+S** on a Canvas page, or add **`?easel_safe=1`** to the address. Easel then does nothing on any page until you switch safe mode off again.
2. Reload. If the page is fine now, it was Easel. Switch features back on one by one (dark mode, layout, widgets, custom CSS) to find which.
3. Copy the health report from the popup and send it with a screenshot (Privacy mode on).
4. If settings are in a bad state: Settings, Backups, or Master reset (download a backup first).

## Next steps toward a store release

1. Work through the list above and `docs/TEST_CHECKLIST.md` on your Canvas, and fix what breaks (most fixes are a selector in `src/config/selectors.js`).
2. Fill the placeholders: contact address in `docs/PRIVACY.md`, privacy policy link and screenshots in `docs/STORE_LISTING.md`. Check the store name is free.
3. Publish the privacy policy somewhere public and paste its address in the store form.
4. Read every question on the real Chrome Web Store form against `docs/STORE_LISTING.md` and `docs/PERMISSIONS.md`.
5. Upload `dist/easelChrome.zip`.

## Decisions the builder made

### Stage 15: a size trim, and a Focus timer

What changed:

* **The trim (Task 1, commit 1cbe753).** Lazy code went from 430025 to 417453 bytes (12572 freed) and the package from 1001664 to 986234 bytes (15430 freed), with no minifying and no comments stripped. Most of it is repeated code moved into small shared helpers, and code the settings page alone needs moved out of the lazy files. Bytes freed per file (a minus is a file that grew because it took on shared code):

  | File | Freed |
  | --- | --- |
  | `widgets/looks.js` | 3079 (look export, import and apply moved to `options/lookFiles.js`, which only the settings pages load) |
  | `widgets/styles.js` | 1889 |
  | `look/fonts.js` | 1681 (font CSS parsing moved to `options/fontCss.js`) |
  | `search/ui.js` | 1021 |
  | `widgets/editMode.js` | 988 |
  | `widgets/overlay.js` | 985 |
  | `customise/panel.js` | 880 |
  | `widgets/types/todo.js` | 765 |
  | `widgets/types/whatIf.js` | 600 |
  | `options/courseMapPanel.js` | 536 |
  | `options/options.js` | 467 |
  | `layout/backToTop.js` | 429 |
  | `widgets/types/courseCards.js` | 383 |
  | `widgets/types/bookmarks.js` | 349 |
  | `options/layoutPanel.js` | 342 |
  | `widgets/types/gradeTrend.js` | 236 |
  | `options/gradesPanel.js` | 210 |
  | `widgets/types/notes.js` | 178 |
  | `api/canvasApi.js` | 149 |
  | `widgets/types/nextDue.js` | 135 |
  | `widgets/types/clock.js` | 126 |
  | `options/themesPanel.js` | 111 |
  | `options/lookPanel.js` | 108 |
  | `widgets/types/agenda.js` | 101 |
  | `widgets/types/countdown.js` | 57 |
  | `widgets/progress.js` | 53 |
  | `background/lazy.js` | -57 |
  | `options/embed.js` | -167 |
  | `options/start.js` | -347 |
  | `widgets/util.js` | -1512 (shared helpers, now in more lazy groups but counted once) |
  | `options/fontCss.js` (new) | -2236 |
  | `options/lookFiles.js` (new) | -3879 |
  | built `options/embed.html` | 7770 (the build now leaves out the sections marked full page only) |

  Proof: differential harnesses in node:vm (the CSS text of every changed style file is byte identical; the moved look and font functions gave the same answers on fuzzed input), the unit and integration suites unchanged apart from loader lists, and 92 plus 36 screenshots pixel identical between the old and new trees. The reviewer repeated the CSS and fuzz checks and compared a serialised shadow DOM of all 11 widget types.
* **Room for the timer (Task 2).** The package then had about 1.2 KB too little room, so the settings page and popup, which are not lazy code, got a small element helper and one id lookup helper: `popup.js` 527, `options.js` 398, `feedsPanel.js` 143, `netlogPanel.js` 137 and `profilesPanel.js` 68 bytes freed. The full suites passed unchanged.
* **The Focus timer (Task 2).** `src/widgets/types/focusTimer.js` (7.0 KB) in the widgets group, the label "Focus timer", a stopwatch icon and its styles. It shows a ring with the time, the phase (Focus, Short break, Long break, Ready, or "Focus done" after a phase ends), Start or Pause, Reset and Skip, and one dot per focus session done today. Settings: Label, Focus minutes (25, 1 to 180), Short break minutes (5, 1 to 60), Long break minutes (15, 1 to 60), Rounds before a long break (4, 2 to 8), Chime when a phase ends (off) and Start the next phase by itself (off). The time is the saved end time minus `Date.now()`, checked by the shared ticker once a second (which sleeps in hidden tabs), so it stays right after a reload or a sleeping tab. All saved values are clamped and an end time is accepted only as a whole number within 24 hours of now, then cut to the phase's length (so a timer started at 180 minutes and then set to 25 shows at most 25:00); anything odd reads as Ready. When a phase ends it shows as done (a focus phase counts one session) and the next phase waits for Start, or starts by itself. On a page load, a phase that ended 10 minutes ago or more, or a finished phase still waiting 10 minutes after it finished, quietly resets to Ready and counts nothing. Coming back to a tab that stayed open always counts, however long it slept. The count starts again on a new local day; a session seen just after midnight counts toward the new day. The chime is a short Web Audio tone; an audio context is made only on Start with the chime on, and closed when the chime is switched off. Because the ticker sleeps in a hidden tab, a phase that ends while you are in another tab finishes, and chimes, when you come back to the tab. No notifications, no page title changes, no network.
* Size: the timer's file, styles and icon cost 8190 bytes of lazy code (8192 allowed); with the `announce` hook in `overlay.js` and its line in `lazy.js` the stage spent 8270 bytes on it. Lazy ends at 425723 bytes, 4357 under 420 KB. The package ends at 993261 bytes (969.98 KB).

Deviations from the plan:

* **Playwright's fake clock does not reach content scripts.** `page.clock` changes the page's own `Date`, but Easel runs in its own world with its own `Date` (checked: with the clock set to 2020 the Clock widget still showed the real time). So the browser tests move time through the saved end time instead (a few seconds ahead, 5 minutes ago, 30 minutes ago, yesterday's date) and wait for the real clock. The phase maths is also tested in Node with chosen times, plus a 2000 case fuzz of junk saved values.
* **`widgets/util.js` now keeps its first copy** (`if (CO.wutil) return;`). The trim commit said "no behaviour change", but this is one: before, each lazy module that brought `util.js` replaced `CO.wutil` and reset privacy mode's screen reader state, so a grade marked after a second load (What if, GPA) was not hidden from screen readers while privacy mode was on. Now the state holds. It is a fix, found by the reviewer, and a unit test loads `util.js` twice to prove it.
* `overlay.js` (lazy, not core) gives each widget an `announce` function, the same polite live region edit mode already used, so the timer needs no live region of its own.
* In a widget box under 150 pixels wide (2 by 2 on a dashboard with Canvas's side column) Skip is left out and the other two buttons use 11 pixel text, so pausing and resetting still work there; Skip comes back when the box is wider. In a short box the ring is hidden. Without this the buttons wrapped and the box scrolled.
* A widget's settings change does not reach it while the keyboard focus is inside it (existing behaviour that keeps typing safe), so a test moves the focus out before changing the chime setting.
* Skip does nothing in Ready, and never counts a session.
* The 10 minute rule applies on a page load only (the reviewer's finding): applied on every tick, it reset a session that ended while the student studied in another tab, because the ticker sleeps there. No second timer was added, as the plan asks for the shared ticker only, so the chime waits until the tab is shown again.
* A finished phase saves when it finished (`at`), so a reload hours later no longer shows "Focus done".
* The timer compares the state it read with the saved one field by field. Comparing JSON text made each real write cause one or two writes of the same value (storage hands keys back in its own order), and a change from another tab could lose that race.
* The Clock widget, at 2 by 2 on the dashboard with Canvas's side column, scrolls; this is older than this stage and was left alone.
* Tests changed only because names moved: loader lists gained `options/lookFiles.js` and `options/fontCss.js`, the lazy group count is 30, and the Customise drawer tests check that the full page only sections are absent from `embed.html`.

Unverified: a real Canvas, Firefox, a real screen reader, and a real 25 minute session (the longest real wait in the tests is a few seconds).

### Stage 14: course colours on course pages, and a core diet

What changed:

* **Core diet (Task 1).** Core went from 153499 to 151678 bytes (1821 freed, no comments removed, nothing minified). `schema.js` got three small helpers (`notObject`, `bools`, `number`) for its repeated validation blocks and one `step` helper for migrations 1 to 10; `injector.js` loops over its root marks, reuses `routeId()` and reads settings with `CO.schema.read` directly. The full suites passed unchanged.
* **The setting (Task 2).** `appearance.courseAccent`, default false, in the appearance switch list. No schema version bump: a missing key takes the default, as every older stage's new switches did. `wantsLookModule` also asks for the look module when it is on and the address is a course (`/courses/<digits>`). It cost 167 bytes of core.
* **The module (Task 3).** `src/look/courseAccent.js` (2011 bytes) in the `look` group. On a course page it reads the course id (digits only), takes the colour from `CO.wutil.courseColour` with the student's custom colours from the existing `colours()` call, so it equals the widget dot, then moves it toward black or white only as far as 4.5 to 1 against the page colour Easel paints now (`--co-surface`). It adds one `<style data-co="courseAccent">` with two rules: content links, and primary buttons when Keep my school's colours is off, both scoped to `#wrapper.ic-Layout-wrapper`. Text on a course coloured button is the page colour, black or white, whichever reads first. It follows route changes, the switch, dark mode, safe mode, teardown and course profiles. The colours call is made once per page and never retried; when it fails the widgets' steady colour is used. The health report says "Course colour used" or "Course colour: using a steady colour for this course".
* **The switch (Task 4).** Look section, settings page and drawer: "Use each course's colour on its pages", a help line and a fixed sample of three courses (no network).

Deviations from the plan:

* The plan said to override `--co-accent`, `--co-link` and the button variables on `:root`. On stock Canvas that changes nothing: the theme only writes paint rules for roles the student chose, so variables alone paint nothing. The module writes its own two rules instead, with checked hex values.
* Breadcrumbs, the focus ring and menu badges are left alone (the reviewer found that breadcrumbs sit on the header colour, which can be dark, and that the focus ring rule reached the menu). So "the header accent" in the plan is not changed.
* The help line was changed from the plan's text, which promised the accent and "needs no sign in"; it now says what happens: links, and buttons only with Keep my school's colours off.
* The colours call goes through the existing client, which also asks `/api/v1/users/self` once per page to know who is signed in (as the widgets do).
* The Courses API's `course_color` is not fetched on course pages (that would be a second call). `courseColour` gets the student's own colours and the course id, so a course with a `course_color` but no custom colour would show the steady colour on its page while its dot shows `course_color`. On Canvas both should come from the colour the student picks, so they should agree; this is unverified.
* `look/boot.js` writes the health line into the stored report, because the page check writes its report first and the colours answer comes later.
* About 0.4 KB of lazy code was trimmed first (shared date and base64 helpers in `agenda.js`, `fonts.js`, `background.js` and `courseCards.js`), to fit under 420 KB.
* A course profile can switch course colours off for its course, live. A profile cannot switch it on when the main setting is off, unless the look module is loaded for another reason (a background picture or a Google font), because core decides from the main settings.

Unverified: a real Canvas (whether `#content a` and `.Button--primary` inside `#wrapper.ic-Layout-wrapper` are what a student sees as links and buttons, and whether Canvas's own CSS beats ours anywhere) and Firefox.

### Stage 13: theme maker, patterns and sixty themes

What changed:

* **Design nits (Task 1).** The Courses widget's cards now grow to fill the widget (no blank band under them), and the rail starter's To do is one row shorter so it fits its content. The gallery inside the Customise drawer is two columns with smaller previews (a container query, so the full page keeps its layout). The blank band between "Themes" and "Gallery" was the empty status line: it now takes no space while empty and stays a live region.
* **Theme maker (Task 2).** "Make your own theme" is a closed disclosure under the gallery. One main colour (eight starting colours and Pick for me), a mood (Light, Soft, Dark, Black), an optional page tint and a menu choice (Match my school, Tinted by my colour, Neutral) make a full light and a full dark theme with the gallery's own readable by construction rules (`CO.galleryThemes.derive`, one additive export). A one line note says when the colour had to be deepened or lightened. The preview is the gallery's own mini Canvas drawing, moved to `src/options/miniPage.js` so both share it. Use now, Save to My themes and Fine tune every colour. Start from this on gallery cards and in My themes reads a theme's roles back into the maker (`src/options/themeMaker.js`); nothing new is stored and the schema did not change. In the maker only, the light header follows the deepened accent, and on a black page the dark menu is lifted slightly so it separates from the page.
* **Patterns and washes (Task 3).** "Or pick a pattern" under Background picture: twelve tiles (dots, grid, lines, paper grain, waves, topographic, blueprint, checks, stars, confetti, diamonds, plain tint) and eight soft washes, as one radio group of small previews. Each is drawn at pick time on the options page (SVG drawn to a canvas, `src/options/patterns.js`) as a see through picture (the accent at a low alpha over nothing), saved as a WebP of at most 20 KB through the existing background image store, and shown by the existing backdrop on the page colour Canvas has now, so a pattern picked by day is right at night and under another theme. A new theme repaints the pattern in its accent while the settings page is open and keeps the student's strength, blur and fit. If a pattern replaces the student's own photo, "Bring my picture back" undoes it for that visit. Use theme colours (on by default) and Strength (Subtle, Medium, Bold, mapped to the overlay opacity). Remove image and Reset everything clear it.
* **Sixty themes (Task 4, a helper agent).** Thirty new themes, each a light and dark pair, and four new tags (Cosy, Bold, Seasonal, Accessible). The first thirty are unchanged.

Deviations from the plan:

* The picture path had no readability note to reuse, so patterns got their own one line note in the same style as the gradient note.
* The backdrop draws one picture to cover the page rather than tiling it, so each pattern is pre tiled into a 960 by 600 picture.
* The plan said nothing new runs on Canvas pages. One small change does: the existing backdrop (`src/look/background.js`, lazy, about 0.5 KB with its comments) puts a pattern on `var(--co-bg)` instead of a fixed colour. Without it a pattern picked in light mode stayed bright when Canvas turned dark (the reviewer found this). Core did not change.
* Washes are saved at 480 by 300 (a smooth blend scales up cleanly); patterns at 960 by 600, lossless when that fits. Topographic lines are drawn crisp, because smoothed see through curves did not fit in 20 KB.
* The maker's name box is labelled "Name this new theme", so the pet's "Name" box stays unique; one older test now asks for the exact label.
* Dark and Black moods make a theme that is dark in both modes, like the gallery's dark only themes, so the Light and Dark preview toggle hides for them.
* On gallery cards the visible button text is now "Share" (its name is still "Share code for ..."), so four buttons fit on a card in the drawer.

Polish pass after review: Daylight (now a fresh green), Hearth (a browner dark page), Clear purple (a plain violet) and Reading nook (teal) were changed so no new theme looks like another in light or dark; a unit test now fails when two themes have close pages and close accents in either mode. The Accessible themes' comment no longer claims the Clear themes stay distinct for colour blind readers; danger and success are still red and green (see `docs/A11Y_FINDINGS.md`). The gallery's first screen is a fixed mix of nine themes, five of them new, and a New chip shows the thirty added in this stage. The maker's Menu colour is a pill group like Mood, and its name box ("Name this new theme") sits by its Save button, apart from My themes' "Name for the look you have now".

Unverified: a real Canvas (patterns behind real Canvas wrappers, as for a picture) and Firefox (`OffscreenCanvas.convertToBlob` with WebP is needed to make patterns; if the browser cannot make a WebP, the picker says the pattern could not be made small enough and nothing is saved).

### Stage 12: gallery, rings and the Customise drawer

What changed:

* **Space (Task 1).** About 2.9 KB of lazy code and 0.1 KB of core freed by trimming repeated code and comments, before anything new was added.
* **Concentric rings (Task 2).** A new class progress shape, Rings: one ring per class (up to six; past that the smallest classes share one ring), the overall percent in the centre, and each class still its own button with the whole sentence as its name.
* **Theme gallery (Task 3).** The eight stock themes became a gallery of thirty (`src/options/galleryThemes.js`, written by a helper agent): a small drawn preview per card, search, tag chips, Favourites (kept on the device, removed by Reset everything), a count line, nine cards first and then Show all, Surprise me with Undo, and Use, Remix and Share code on every card. The old `stockThemes.json` moved to the test fixtures.
* **Customise drawer (Task 4 and 4b).** A Customise button in the widget dock and in the popup opens Easel's settings in a drawer on the Canvas page, in tabs (Themes, Look, Widgets, Layout, Courses, Other). Settings that run code, reach a new site, import, reset or ask for a permission stay in the full settings tab, with one line and an "Open full settings" button. The drawer follows Canvas's dark mode. It uses a single use code per open, checked by the service worker; `docs/CUSTOMISE_PANEL_SECURITY.md` lists every threat and check. If the frame cannot load in 2 seconds, or on a school's own domain, the settings open in a small window instead.
* **Store images (Task 5).** `docs/store/` holds five screenshots in light and dark, a promo tile, a marquee and a before and after pair, all of the mock Canvas. They are stand ins: the real submission needs real Canvas shots with names and grades covered.

Deviations from the plan:

* The settings page ships a second time as `options/embed.html` (about 30 KB of package), the only web accessible file, so `options.html` itself is never web accessible. The reasons are in the security notes.
* The plan's `size` message from the frame was dropped; the drawer has a fixed size.
* The gallery shows nine cards, then Show all, so the page stays short.
* The drawer follows Canvas's dark mode setting, which the plan did not ask for, because a white drawer over a dark Canvas looked wrong.
* The lazy limit was raised from 410 KB to 420 KB for the gallery and the drawer. The core limit was not raised.

Unverified: a real Canvas (including whether its Content Security Policy lets the frame through; Chrome let it through `frame-src 'none'` in tests, and the window takes over if not), Firefox (no `ancestorOrigins`, `sender.tab` and `event.source` behaviour), and Resource Timing exposure of the frame address.

### Stage 11: class progress, hide Canvas's To Do, sharing, per course extras and Quick setup

What changed:

* **Class progress (Task 1).** `src/widgets/progress.js` (lazy, new) counts done out of total per class for a timeframe (today, the next 3 days, this week from Monday, the next 2 weeks, this month from the 1st) and draws one of six shapes as inline SVG or plain elements in the shadow root: ring, donut (with the number inside), square (fills from the bottom), bar, dots (one per item, a bar above ten) and none. The To do widget shows them in a strip above the list. Each class is a button named with the whole sentence ("Biology: 3 of 5 done this week, 1 missing"); clicking one shows only that class's tasks. The new options (Show for, Count toward progress, Timeframe, Due format, Highlight urgent, Show missing items, Group by, Streak) sit in two groups in the gear form, with an "Add class progress" button at the top of the form. "Done" is what the widget already knew: the planner's submitted state and planner completion, plus Easel's own ticks; missing comes from the planner's `submissions.missing`. No new Canvas request; the widget only asks the planner for a longer span when a timeframe needs it.
* **Looks.** Two new look fields, `progress` and `ringShape`. Calm has no class progress, Minimal draws bars, Cosy donuts, Vivid turns progress on with rings. "Class progress" defaults to "As the look says", so changing the look changes it.
* **Streak.** Days in a row with everything due that day done; a day with nothing due keeps the streak without adding to it. Stored with the widget's own data, never sent anywhere. Off by default in every look. At zero it says "0 days, start fresh any time" and has no Reset button; Reset shows once there is a streak. It costs about 2.3 KB of source with its comments and styles, a little over the 1.5 KB the plan set; it was kept because it adds nothing to the data store beyond one small object per widget, and it can be dropped by removing the streak field and its block in `todo.js`.
* **Hide Canvas's To Do (Task 2).** A Layout switch next to "Hide the right side panel". A new core selector `canvasTodo` (status `unverified`) is only matched while the page has `data-co-todo`, which the widget overlay sets only while an Easel To do widget is on the page, so nothing is hidden without one. The layout check records whether the target was hidden or not found; the popup says "Could not find Canvas's To Do" and the layout report has a "Canvas To Do:" line.
* **Theme and look codes (Task 3).** "Share with a code" in Themes and in Widget look: Copy, a paste box, Check code, then a preview that says what would change and asks ("Use this theme" or Cancel). A code is the checked theme or look JSON, squeezed with the browser's own `CompressionStream` (deflate) when it exists, in URL safe base64 after `easel1:` or `easelLook1:`. Pasting is as strict as importing a file, with a 4 KB cap after decoding that is enforced while inflating, so a tiny code that inflates to megabytes is refused early. A unit test proves codes hold no course names, ids, nicknames or grades.
* **Nicknames.** "Show as" in Per course (40 characters at most) is used by the Courses widget, the class progress strip, the Next due widget, the grade widgets and Ctrl+K search. Easel's name wins, then Canvas's own nickname, then the course name. Stored in `settings.courses.names`, so it is in export and Reset everything clears it.
* **Card pictures.** "Choose a picture" in Per course: the file is decoded, cut to 16 by 9 from the centre, made at most 480 by 270 and about 40 KB (WebP), and kept under its own storage key `coursePictures`, 400 KB in all, with a usage line and a Remove button. The Courses widget draws it on a canvas in the card's coloured band (not condensed cards), and follows changes live.
* **Show grade.** The Courses widget's "Show grade" is now Always, When you point at a card (also on keyboard focus) or Never. Old settings (true or false) keep working. Privacy blur still applies.
* **Quick setup (Task 4).** A quiet banner at the top of Settings until it is used or put away, and a one screen Quick setup with a live sample of each look, dark mode (Off, On, Follow my device), a starting layout (Top band, Right rail, or Nothing yet, which says "Keep what I have" when widgets exist) and school colours, then Apply or Not now. Starters go below any widgets already there. Completion is `settings.setup.done`, so Reset everything brings the banner back. The popup has a "Set up Easel" button that opens it.

Decisions and deviations:

* **The four tasks landed in one code commit**, then separate commits for tests and documents, because they share the same core files (schema, overlay, styles, the options page) and splitting them would have left commits that do not build.
* **Lazy limit raised from 380 KB to 410 KB** in `tools/build.mjs` and `tools/audit.mjs` (the plan allowed 420 KB); the build and audit tests expect 410 KB. Little was trimmed first: the starter layouts moved from `editMode.js` into `looks.js` so Quick setup can share them, and the class progress options are one list shared by the widget and its tests.
* **Core grew by about 0.8 KB** (149.0 to 149.8 KB, limit 150 KB, not raised): the `hideCanvasTodo` flag and its selector, and two capped free form objects in settings (`courses` and `setup`) that core only caps at 4000 characters and passes through; the lazy code checks every field when it reads them.
* **Card pictures show in the Courses widget only, not on Canvas's own dashboard cards.** No verified selector maps a Canvas card to its course id, and the classic dashboard cards are not something Easel paints.
* **The Agenda widget has no course names**, so nicknames do not change it. The To do strip uses the planner's own course name when Canvas's nickname is not known on that page (the Courses widget teaches it Canvas's nicknames when both are on the dashboard).
* **The To Do selector targets the right side panel's To Do** (`#right-side .Sidebar__TodoListContainer`, `.todo-list-header`, `.todo-list`), worked out from the tested mock, not from a real Canvas. On the new dashboard where To Do is a tab, it finds nothing and says so.
* **Quick setup's look samples** are real widget boxes drawn with the widget styles in a small shadow root, at 90 percent size.
* **Changed tests**, because the behaviour changed on purpose: the lazy module list (29 modules, progress before todo), the registry test loads `progress.js`, the storage key list (19 keys with `coursePictures`), layout defaults and CSS flags include `hideCanvasTodo`, the planner item has `missing`, the build and audit tests expect 410 KB, and the safety test's "every feature on" now includes class progress, a streak, a nickname and hiding Canvas's To Do.
* Stage 13 screenshots, scale 1, light and dark: `docs/screens/s13*.png` (gallery of sixty, maker closed and open, patterns, the drawer with the gallery, maker and patterns, a light and dark pair, an Accessible theme and a pattern on the mock Canvas); `s10band.png` and `s10rail.png` were taken again for the nit fixes; `s12gallery*.png` were removed. Before and after shots of the nits were looked at in scale 2.
* Screenshots of the mock Canvas: `docs/screens/s11*.png` (scale 1, light and dark), and `lookVivid.png` and `lookVividDark.png` taken again because Vivid now shows class progress. They were looked at three times at scale 2 and fixed in between: a dot on an empty ring, a long streak line with a big Reset button, the bar shape before the class name, the summary line under the streak and out of line with it, cramped Quick setup samples, a course card with a picture taller than its neighbours (all bands now match when one card has a picture), and a Per course table whose picture buttons wrapped.

* Custom scripts are no longer registered with the browser. The page asks once its integrity gate is open, and the service worker sends them with `userScripts.execute` to that one page. This needs Chrome 135; older browsers show "cannot run custom scripts". A script that is already running is told through `easel.onSuspend` when Easel steps back, but cannot be forced to stop.
* Course and item ids in route patterns now accept any path part (`[^/]+`), so shard and SIS ids are gated too.
* A course profile never changes privacy mode, focus mode or the main switch, because the popup, the shortcuts and the exit button change the main settings.
* Delayed saves now write only what that page changed since it last read settings, on top of the stored settings, so two pages no longer undo each other. Master reset cancels a pending save in its own page. A settings import never changes the custom scripts switch.
* Calendar feeds follow redirects and refuse when the final address is on another host; nothing is stored then.
* `build.mjs --out` only writes inside `dist/` or the system temp folder, never into or above the source or the repo, and only replaces a folder that holds its `.easelBuild` marker (or an older build with a `manifest.json` in `dist`). The marker is never packaged.
* Without a document id (Firefox), a lazy module is loaded into the top frame only after the page itself confirms it is still the Canvas page that asked, with its gate open.
* Shortcuts follow the typed letter first; the physical key is used only when the typed character is not a letter or digit. Ctrl or Cmd plus C, V, X, A, Z, Y, W, T, N, R (also with Shift), F5, Alt+F4 and Alt+Shift+S are refused.
* Search has its own Canvas client with a memory only cache.
* Exports carry widget data only for widgets that exist, and never What if scores.
* The dark pass page limit now applies to its first pass only.
* The W2 and W3 shortcut fixes share one commit, and the feed redirect build test update landed in the privacy blur commit.
* Five existing tests were changed because the behaviour they described was changed on purpose: the feed redirect unit test, the build test's feed check, the lazy loader "no document id" test, the export tests that exported data of widgets that did not exist, and the reset and user script tests that expected registration. The zip test's CRC check now uses its own code.

### Stage 8 decisions

* To know who is signed in, every page that reads Canvas data asks `/api/v1/users/self` once, uncached. Only a SHA 256 hash of the site and the id (first 24 characters) is used in cache keys. When that answer has no id, nothing is cached on that page. Tests that listed the exact Canvas requests a widget makes now include this one, and three Agenda and To do tests now wait for Canvas rows as well as feed rows, since Canvas data arrives one request later.
* Shadow roots are closed unless the test build sets `CO.openRoots` (added next to `CO.testHosts`), because a build test checks that the release `ns.js` never mentions `testHosts`. Easel finds focus inside its own roots through `CO.deepActive`.
* The page copy's `domains` list became `ok` (a yes or no). An older copy with the list is not trusted, so the very first load after the update can miss the fast first paint once.
* Reset everything deletes calendar links (with the confirm text saying so) rather than only warning, because a link with no row is a secret nobody can see or delete.
* In the accessibility walk, a code box whose hint (through `aria-describedby`) says to press Escape is left with Escape then Tab, as the hint tells a person to.
* The extension reload test checks the open tab only: in this test browser an unpacked extension does not come back after `runtime.reload`, so the new worker could not be tested.
* "Features off leave the page unchanged" and the tour's load time compare with the same page on `localhost`, where no Easel script runs, instead of a second browser with Easel switched off.
* The mock server's rate limit switch skips the "who is signed in" request, so the rate limit test still slows down the request it means.

### Stage 9B: widget grid, Customise mode and motion

What changed:

* Widgets live on a 12 column grid inside the page, at the top of Canvas's `#content`. A spacer (a `::before` on `#content`, or extra top padding when `#content` is not a block) pushes the dashboard down by the band's height plus 20 px, so the page grows as widgets are added. The spacer is removed on safe mode, when widgets are off, on teardown and never exists on quiz or tool pages. Without `#content` the band sits beside or below the main menu, pushes nothing, and the health report shows "Widgets above the dashboard" as missing.
* Settings version 9: each widget has `col`, `row`, `cols` and `rows` cells. Old pixel layouts are moved into cells (a 1280 by 800 screen, 80 px rows). `widgets.grid` is gone; 4, 8 and 16 became the densities Cosy, Comfortable and Roomy. New: `widgets.density`, `widgets.motion` (Full, Calm, Off) and `widgets.pushPage`. The options page has Widget density, Widget motion and Push Canvas content below widgets.
* Customise mode: drag by the header with a ghost target cell and neighbours that slide away; resize from the corner grip in cells with a "4 by 3" label and each widget's smallest size; arrow keys move one cell, Shift and arrows resize; Escape during a drag puts the widget back. An Add widget tile, an empty dashboard card, and a Starter layout (clock, Next due, To do, Courses). Below 1000 px the grid has 6 columns and below 640 px one column; narrow positions are only a view and are never saved. One column has no dragging and shows up and down buttons.
* Look and motion: line icons for every widget, accent stripes and soft gradients from the theme colours, rings for Next due and the countdown, a GPA gauge that counts up once, a trend line that draws itself, skeleton bars while loading, an "All clear" state, a day bar on the clock, a now marker in the agenda, link chips, and an optional paper tint for notes. Everything moves only with Full or Calm motion and when the system does not ask for reduced motion; loops are capped at 8 and pause while the tab is hidden.
* Screenshots of the mock dashboard (not the real Canvas) are in `docs/screens`.

Decisions and deviations:

* The plan's "unread" dot on course cards was not added: the course data Easel reads has no unread count.
* The dock and palette now sit above the band as their own layers, and tinted controls with words use opaque tints and the text colour, because the accessibility check (now able to read `color-mix` colours) found low contrast there.
* The lazy limit was not raised: lazy modules are 294.6 KB of 300 KB. The next stage will likely need the 340 KB the plan allows. (Stage 9C did raise it to 340 KB.)
* Changed tests, because the behaviour changed on purpose: every widget test now places widgets by cell; the edit mode drag, key and grid tests measure cells instead of 8 pixel steps; the hostile layout test checks no overlaps inside the grid instead of "inside the window", since the page now grows; tests that tick a to do row wait for its short strike through; the GPA test reads the number once it has counted up; the trend test waits for its data and looks for the chart by its role, since the header icons are SVGs too; the options test uses the three new controls.
* The product tour's load event with everything on is now about 30 to 35 ms against 15 to 20 ms without Easel in the test machine.

### Stage 9C: right rail, widget shapes and a better To do

What changed:

* Settings version 10. Each widget has a `rail` flag; new `widgets.railWidth` (240 to 420 px, 320 by default), `widgets.railSticky`, `widgets.radius` (sharp, soft, round, pill) and `widgets.style` (flat, outlined, raised, glass, gradient). Older settings get the defaults; nothing moves to the rail by itself.
* The right rail is a one column grid at the right of `#content`. Easel adds the rail's width to the right padding of `#content` so Canvas's content makes room, or the rail floats over it when "Push Canvas content below widgets" is off. Below 1000 px the rail widgets fold into the band, two across; that is only a view and is never saved. The rail follows the page while you scroll when it fits the window, and never in Customise mode.
* Customise mode: the rail shows as a dashed column with its own Add tile. Drag a widget across to move it between the band and the rail (it takes the width of the side it is over), or use the "Move to rail" and "Move to main area" buttons on each widget. Two starter layouts: Top band and Right rail.
* Shapes: the options page has a Widget shapes group with a live sample, and a Right rail group with the width and the sticky switch. Each widget's gear has a Look part (Corners and Style) that can differ from the rest; "Match the rest" is the default. Glass falls back to a solid surface when the browser has no blur or the system asks for less transparency.
* To do: groups Overdue, Today, Tomorrow, This week and Later with a count; each row has a round, rounded or square tick box, a course colour dot, an icon for the kind, the points and a due chip. Show as list, cards or chips. Pointing at a row or tabbing to it shows a preview card built only from what the widget already has; no new Canvas request is made.

Decisions and deviations:

* The lazy limit was raised from 300 KB to 340 KB in `tools/build.mjs` and `tools/audit.mjs`, as the plan allows. Core stayed under 150 KB.
* An empty rail is not shown in Customise mode while there are widgets in the band, because showing it would narrow the band and move every widget under the pointer. The Right rail starter, "Move to rail" and the palette's Right rail layout make the rail appear.
* The per widget Look is stored inside the widget's own options (`config.look`), so it needed no core code.
* Course dots use the colours the Courses widget already loaded; without them each course gets a steady colour made from its id.
* The gradient style uses the theme's gradient or accent colour, not the course colours.
* Changed tests, because the behaviour changed on purpose: the To do group headings now carry a count and Tomorrow and This week are their own groups; the request list check sorts the addresses; the schema tests expect version 10 and the `rail` flag; the build and audit tests expect 340 KB.
* Screenshots of the mock Canvas were in `docs/screens`; Stage 10 replaced them with its own set.

### Stage 10: calm by default, very customisable, and a self checking layout

What changed:

* A design critique from screenshots came first (`docs/DESIGN_CRITIQUE.md`): urgency said three times, busy To do rows, loud headers, four surface effects at once, uppercase labels and motion that never rests. The section "What changed" there lists each fix.
* Calm defaults: title only headers with a muted line icon, no stripe, one soft shadow, 12 pixel corners, sentence case, colour only for overdue and due today, a short fade and no loops. The default motion level is now Calm.
* Five looks: Calm (default), Minimal (outlined, small, no icons), Cosy (pill corners, roomy, tinted, large text), Vivid (the richer 9C look: chips, stripes, rings, full motion) and Glass (see through with a blur). Picking a look writes the whole bundle; changing one field after that shows Custom.
* Fine tune, in eight collapsed sections: Header (style, icon, stripe), Surface (corners, style, shadow, border, opacity, blur, soft gradient, tint, density), Colour (accent from theme, school or your own colour, rings, due style), Text (size), To do (due chips, points, course dots, kind icons, group counts, hide completed after a day), Clock (12 hour, seconds, greeting, date style), Rail (side, width, sticky, push content) and Motion (level plus four switches). Looks export and import as small files (4 KB at most, unknown keys dropped). Each widget's gear adds its own title, a hidden title and its own accent colour.
* The layout self check (`src/widgets/layoutCheck.js`) measures, after each layout, route change, resize or late content, whether the band or rail covers the first block of Canvas's content, whether anything runs past the window and whether the spacer really moved the content. It fixes what it can in bounded steps: more room (three times at most), then a padding spacer, then a top margin on the content area, then overlay mode. Checks are spaced 250 ms apart, at most 30 a minute, paused in a hidden tab. Anchors are tried in order: `#content`, `[role=main]`, `main`, `#wrapper`, `#main`.
* The popup has a Layout check line (Widgets fit, Adjusted spacing, Using overlay mode, Could not find Canvas's content area) and a Copy layout report button. The report has selector names and numbers only.
* Screenshots of the mock Canvas, scale 1: `docs/screens/look{Calm,Minimal,Cosy,Vivid,Glass}.png` and their `Dark` versions, `optionsLook.png`, `optionsFineTune.png`, `optionsLookDark.png`, `railStarter.png`, `railStarterDark.png` and `customiseDark.png`.

Decisions and deviations:

* The lazy limit was raised from 340 KB to 380 KB in `tools/build.mjs` and `tools/audit.mjs`, as the plan allows; the build and audit tests expect 380 KB. Core stayed under 150 KB because all new settings live in one object, `widgets.look`, which core only caps and passes through; `src/widgets/looks.js` (lazy) checks every field each time it is used.
* No settings version bump. Settings from before Stage 10 have no look name: if corners, style and motion are still the old or new defaults the student never chose anything and gets Calm; otherwise their corners, style and motion are kept, the new fields start calm and the options page offers "Try the calm look".
* Round corners are 12 pixels (were 16).
* In the quiet due style the To do row chips are hidden, because the group heading already says how soon.
* A top margin step was added before overlay, because neither spacer moves a heading Canvas positions absolutely inside the content area.
* Changed tests, because the behaviour changed on purpose: schema defaults (calm motion, `look: {}`), 12 pixel round corners and 16 pixel glass blur, the options shape test now reads the new sample, the options page test opens the Fine tune sections, the narrow To do test asks for coloured chips, and the glass fallback test changes motion to Full to force a redraw.

## Commit

The hash of the last commit is in the hand over message.
