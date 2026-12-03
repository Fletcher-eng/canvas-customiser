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
* **Widgets:** clock, notes (simple markdown), countdown, course cards, to do, agenda, GPA, What if grades, grade trend, Next due, Quick links, and a cat that walks along the page. Drag, resize and set each one in edit mode.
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

From the final commit (see the end of this file):

* `npm test`: 518 passed, 0 failed.
* `npm run test:int`: 229 passed, 0 failed (run once on the final code, as the author asked; 215 before this stage).
* `node tools/audit.mjs`: 0 findings.
* Sizes (`npm run build`): core scripts 145.9 KB of 150 KB, lazy modules 228.4 KB of 300 KB, package 608.5 KB of 1 MB. The zips are about 210 KB each.
* Accessibility: `KNOWN_PROBLEMS` is empty. Seven problems found by reading the code are still open (see `docs/A11Y_FINDINGS.md`, items 8 and 10 to 15).

## Check these first on your real Canvas (riskiest first)

Do them in this order. For each one, if it goes wrong, send back a screenshot (with Privacy mode on) and the health report from the popup ("Copy health report"). The probe from Phase 0 helps too if a page looks very wrong.

1. **A New Quiz.** Open a New Quiz assignment (and a classic quiz). Easel must do nothing at all: no colours, no widgets, no cat, Ctrl+K and Alt+F do nothing. *Failure looks like:* the quiz frame looks inverted or coloured, or a widget sits on top. Send: the address shape (replace numbers with N), a screenshot, and whether the quiz frame is inside an iframe.
2. **A course whose address has `~` or `sis_course_id:`** (if your school has any). Same as above.
3. **Dark mode on the dashboard, a course page, a discussion and the grades page.** *Failure:* white boxes, unreadable text, black on black. Send screenshots and the health report.
4. **The theme first paint.** Reload the dashboard a few times. *Failure:* a white flash before the colours, or colours that stay old after a change.
5. **Layout switches** (slim menu, hide right side, focus mode, compact). *Failure:* content under the menu, cut off text, a page that cannot scroll. Focus mode must always leave with the Exit button or Escape.
6. **Privacy mode on the grades page.** Look at the Total line in the right column, the score cells and your name and picture. *Failure:* anything sharp. Note exactly which part.
7. **Course cards, GPA and What if** with your real courses. *Failure:* empty cards, wrong scores, or the What if widget warning that its number differs from Canvas. Send the course's group weights and drop rules (no names).
8. **Next due, To do and Agenda.** Compare with your Canvas planner. *Failure:* missing or doubled items, wrong times.
9. **A calendar feed** (your Canvas calendar link or a Google one). *Failure:* "another address" for a link that works in a calendar app.
10. **Search** (Ctrl+K) for an assignment in a course. *Failure:* nothing found that Canvas's own search finds.
11. **Custom scripts** (if you want them): save `document.title = "Easel test";`, turn it on, reload. *Failure:* the title does not change, or the panel never says ready. Send the panel text and your Chrome version.
12. **Firefox** (only if you want a Firefox version later).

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
* Keyboard shortcuts on Windows with Alt (Alt+F can open the browser menu), on Macs, and on other keyboard layouts.

## What was left out on purpose

* No account, sync, server, analytics or remote code.
* No background picture from a web address, no animated backgrounds, only Latin font subsets.
* No writing back to Canvas, no grading periods, no yearly repeating calendar events.
* Custom scripts cannot be stopped once running; a script can call `easel.onSuspend(fn)` to stop itself when Easel steps back.

## Skipped or not finished in this stage

* **Task 2 (cross feature safety tests):** only the most important one was written (`tests/integration/safety.test.js`: with every feature on, quiz pages and suspended tool pages get nothing). Not written: the safe mode trace count test, the "features off leave the page unchanged" style comparison, the extension reload test and the missing module console check.
* **Task 5 (the whole product tour test):** skipped, with its load time measurement.
* **Accessibility audit:** not extended screen by screen for the Stage 6 editors, profiles and master reset (they are covered by the settings page walk only). Items 8 and 10 to 15 in `docs/A11Y_FINDINGS.md` are still open.
* **Review items not fixed:** Part 1 W4 (frame records kept after a wrapper is removed), W6 (Reset everything keeps saved feed links; Master reset removes them), W7 (Canvas cache not keyed by user), W8 (open shadow roots), W10 (the page copy holds the school address list); Part 1 minors; Part 2 minors M1 to M7; Part 3 W6 (never drop with one droppable item, needs a real course to confirm), M1 to M8 (except M7, the configureWorld fallback, which was done). Each needs either a real Canvas to confirm or more core space than was left.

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

## Commit

The hash of the last commit is in the hand over message.
