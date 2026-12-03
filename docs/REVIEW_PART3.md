# Independent review, part 3 (Stage 6)

Reviewed: a detached checkout of commit `fdc3cd1 Add Stage 6 report`, covering the Task 0 fixes (`a844202`, `893212f`, `ddb3234`, `6bb634e`) and the Stage 6 commits `7d626e3` to `6dfa888`. Findings already in `docs/REVIEW_PART1.md` and `docs/REVIEW_PART2.md` are not repeated unless Stage 6 changes them. Line numbers are from `fdc3cd1`.

What I ran: `npm test` in the checkout (481 pass, 0 fail, matching the report), `node tools/audit.mjs` (0 findings), and small Node probes that load the real source files through `tests/helpers/load.js` (results quoted below). `npm run test:int` was not run, as asked, so nothing here was seen in a browser.

## Verdict

Stage 6 is a real step forward for academic integrity: there is now one gate (`CO.integrity.pageState`), every content side feature I traced (injector, widgets and pet, dark module, look module, search, shortcuts, back to top, lazy loader in `core/boot.js`) asks it, a late inserted launch frame is caught by a `MutationObserver`, teardown strips every mark, and lazy modules are bound to the asking document. Custom code is kept out of settings, theme files and profiles by `PRIVATE_KEYS` and the profile `KEEP` list, imported code always lands switched off, stored error text is rendered with `textContent`, and the permission request is the first await of a click. The serious gaps are at the edges of the gate. The gate only knows course addresses with digit ids, so a New Quiz opened at `/courses/12~345/assignments/6` (a cross shard id) is not suspended at all. Custom JavaScript does not use the gate: its wrapper copies the rules once at `document_idle`, misses some frames, never re checks, ignores Easel's own page state, and can be closed by the author's own code so that nothing guards it, which breaks the plan's "no way to turn that on" rule. A per course profile silently overrides the privacy switch and focus mode, so the popup says "privacy on" while that course is not blurred, and the focus mode exit button does nothing there. Several editor and storage paths lose the student's code or settings without saying so.

## Important

### I1. Course pages whose id is not plain digits bypass the integrity gate

* Where: `src/config/selectors.js:177` (`coursePath: "^/courses/\\d+(/|$)"`), `:31` to `:33` (route tests all use `\d+`), `src/core/integrity.js:19` to `:25` (`isCoursePage`), `:48` (non course pages return "not suspended" before looking at frames), `src/core/injector.js:472` to `:484` (the frame watcher only runs on course pages), `src/background/userScripts.js:91`.
* What is wrong: Canvas accepts course ids that are not plain digits in its addresses: short global ids for courses on another shard (`/courses/12~345/...`, used for cross shard and consortium courses) and SIS ids (`/courses/sis_course_id:ABC/...`). On such an address `CO.route.detect` returns `unknown`, `isCoursePage` is false, so `pageState` never looks at frames, the frame watcher is never attached, and the user script wrapper skips its frame check.
* Scenario: a student follows a link to a New Quiz in a course on another shard, `/courses/12~345/assignments/6`, holding `iframe#tool_content src="about:blank"`. Probe result with the real files: `"/courses/12~345/assignments/6" unknown { suspended: false }` and the same for `sis_course_id:ABC`, while `/courses/12/assignments/6` gives `{ suspended: true, reason: "toolFrame" }`. So `data-co-state` stays `on`: widgets with `showOn: "everywhere"`, the pet, Ctrl+K search, every shortcut, custom CSS for "Every page" and custom scripts all run over the quiz. (Classic quiz take pages are still covered by the manifest `exclude_matches`, which uses `*`.)
* How confirmed: read the three regexes and ran the probe above. How often students land on such addresses is Unconfirmed; that Canvas serves them is from my knowledge of Canvas.
* Suggested fix: change `coursePath` to `^/courses/[^/]+(/|$)` and the route tests to `[^/]+` for the course part, or better, drop the course page condition for the two frame rules (a quiz host frame or a launch frame suspends any page) and watch frames on every page. Add unit and integration cases for `~` and `sis_course_id:` addresses.

### I2. Custom JavaScript can step outside its own guard, so it can run on quiz and tool pages

* Where: `src/background/userScripts.js:74` to `:115` (`wrap`), `:110` (author code inserted as is), `:186` (`excludeMatches` covers classic take pages only).
* What is wrong: the guard (quiz route, pages list, tool and quiz frame checks) and the author's code are in the same IIFE, and the code is pasted in verbatim. Code that closes the `try` and the IIFE runs at top level, after the guard has already returned. The plan's global constraint says custom JavaScript "never runs on quiz taking pages or on suspended tool pages, with no way to turn that on", and the options page warning (`src/options/options.html:462`) tells the student "It never runs on quiz pages".
* Scenario: the script body `} catch (e) {} })(); globalThis.escaped = true; (function () { try {` is valid, and wrapped by `wrap` it sets `escaped` even with `location.pathname` set to `/courses/1/quizzes/2/take` and a tool frame present (probe: `escaped on quiz path with tool frame: true`). On a real New Quiz assignment page (not in `excludeMatches`) such a script runs during the attempt. It does not need to be written on purpose by the student: it can arrive in a shared `easelCustomCode.json`, and import only switches it off, it does not inspect it.
* How confirmed: ran the generated wrapper in `node:vm` with the real `wrap`.
* Suggested fix: stop registering author code that decides for itself. On Chrome 135 and newer, register nothing and instead have the content script (which already has the gate) ask the service worker to run the enabled scripts for this document with `chrome.userScripts.execute({ target: { tabId, documentIds: [sender.documentId] }, js: [{ code }], world: "USER_SCRIPT" })` only after `pageState` is not suspended and `data-co-state` is `on`. Then code on a suspended page is never loaded, whatever it says. If older Chrome must keep `register`, say plainly in the warning and the report that the guard is advice to the script, not a wall, and drop "with no way to turn that on" from the plan.

### I3. Running user scripts never re check, miss some quiz frames and ignore Easel's own page state

* Where: `src/background/userScripts.js:83` to `:102` (checks run once), `:97` (frame host regex), `:168` to `:178` (`sync`), `src/core/injector.js:431` to `:444` (`co:teardown` only reaches content script features).
* What is wrong, in three parts, each confirmed by reading:
  1. The checks run once at `document_idle`. A launch frame inserted later, an in page move, or safe mode turned on afterwards does not stop a script that keeps timers, observers or listeners. The injector emits `co:teardown`, but nothing in the wrapper listens or exposes it. The plan's Task 0 lists "custom JS off" as part of a full teardown.
  2. The wrapper re implements the gate with a regex that needs a scheme (`^[a-z][a-z0-9+.-]*:\/\/`), while `integrity.js` resolves `src` with `new URL(src, base)`. A protocol relative frame `src="//abc.quiz-lti-iad-prod.instructure.com/x"` on an assignment page suspends the page (probe with `URL` available: `{ suspended: true, reason: "quizFrame" }`) but the wrapper runs the author code (probe: `wrapper ran on protocol relative quiz frame: true`).
  3. The wrapper never reads `data-co-state`. `sync` only looks at `custom.jsEnabled` and `safeMode`, not at `settings.enabled` (which a profile or a settings file can set to false, see `profilesPanel.js:14` "Easel on or off"), not at `notCanvas`, and it matches every `https://*.instructure.com/*` page, including non Canvas apps on that domain (for example a quiz LTI host opened as a top level page, Unconfirmed whether a student can reach one mid attempt). With `?easel_safe=1`, the injector stores safe mode at `document_start` and the worker unregisters asynchronously, so the script for that same load can still run (race, Unconfirmed in a browser).
* Scenario: dashboard script with pages "Every page" that adds a floating notes box with `setInterval`. The student opens a course page whose tool frame is mounted after load (the case the plan says "possibly inserted late"); Easel's own features step back, the script's box stays and keeps running.
* Suggested fix: as I2 (`userScripts.execute` after the gate). If `register` stays, make the wrapper check `document.documentElement.dataset.coState === "on"` (set by the injector at `document_start`, so it already folds in safe mode, the off switch, host, `notCanvas` and the gate), resolve frame hosts with `new URL(src, location.href)`, and pass the author a documented `easel.onSuspend(fn)` hook wired to `co:teardown`. Add tests for a protocol relative frame, a frame added after the wrapper ran, and `coState` values other than `on`.

### I4. A per course profile overrides privacy mode and focus mode, so the switches lie and focus mode cannot be left

* Where: `src/core/profiles.js:286` (`KEEP` lets `privacy` and `layout` into every snapshot), `src/core/injector.js:395` to `:411` (`setLayout(settings)` and `setPrivacy(...)` use the effective settings), `:293` to `:299` (`exitFocus` reads and writes the base settings), `src/core/shortcuts.js:82` to `:83`, `src/popup/popup.js:42`.
* What is wrong: on a mapped course page, privacy and focus mode come from the profile snapshot, but every control (popup switch, Alt+P, Alt+F, the focus exit button and Escape) changes the base settings.
* Scenarios, from the probe (`course 5 privacy: false focus: true`):
  * Privacy: the student saved a "Bio" profile before ever using privacy mode and mapped course 5 to it. Before sharing their screen they switch privacy mode on in the popup. The popup shows on; on `/courses/5/grades` names and grades stay sharp, because `eff.privacy.enabled` is still false. Pressing Alt+P on that page changes nothing visible.
  * Focus mode: the profile was saved while focus mode was on. On course 5 every menu is hidden and the core exit button is shown, but clicking it or pressing Escape runs `exitFocus`, which sees base `focusMode` false and returns. Alt+F flips the base flag, so it does nothing visible either. The only way out is the options page. The Stage 5 rule "focus mode always has the core exit button and Escape" no longer holds.
* How confirmed: read `refresh`, `exitFocus` and the snapshot rules, and ran `CO.profiles.effective` on a base with privacy on and a snapshot with focus mode on.
* Suggested fix: treat privacy and focus mode as session switches that never come from a course profile (add `privacy` and `layout.focusMode` to the kept parts in `effective`, while still letting the profile carry the other layout flags), or make `exitFocus` and the toggles write the setting the page is actually using. Add an integration test: mapped course, privacy on in the popup, the name is blurred; focus mode in the profile, the exit button leaves it.

## Worth fixing

### W1. Saving custom code can silently cut, switch off or delete a snippet, while saying it was saved

* Where: `src/options/editors.js:65` to `:71` (`write` stores `check(next).value` and ignores `ok` and `errors`), `src/options/customCssCheck.js:198` to `:205`, `src/background/userScripts.js:141` to `:146`.
* What is wrong: `validateList` cuts a snippet over 30000 characters and switches it off, and drops a whole snippet (from storage, including its earlier saved text) when the running total passes 120000. `validateScripts` cuts code over 60000 and switches it off. The editor then says "X was saved."
* Scenario (probe): four snippets of 29000 characters and a fifth of 10000. `validateList` returns only the first four, with error `customCss[4].css`; saving the fifth deletes it. A 31000 character snippet comes back 30000 long and `enabled: false`.
* Suggested fix: in `write`, refuse to store when `check` reports errors for the item being saved, keep the textarea content, and show the reason ("Too long: 31000 of 30000 characters"); show a live length in `describe`.

### W2. Any save in the code editors wipes unsaved text in every other box

* Where: `src/options/editors.js:65` to `:71` and `:124` to `:128` (`write` calls `render`, which rebuilds every row from storage), `:159` to `:164` (`external`).
* What is wrong: the comment at `:157` says text typed in another box is never wiped, but `write` re renders all rows, and `external` does too whenever another page changes the key.
* Scenario: the student edits the CSS of snippet A, does not press Save, then flips the On switch of snippet B. A's textarea goes back to the stored text and the edit is gone. Same when a second options tab saves anything.
* Suggested fix: update only the changed row, or keep a per row draft (`items` plus a `drafts` map) and refill textareas from it after `render`; warn on `beforeunload` when a draft differs.

### W3. Whole settings writes still overwrite each other, and now they can switch custom JavaScript back on or undo a reset

* Where: `src/options/options.js:44` to `:45`, `src/core/storage.js:95` to `:109` (`flushSoon` keeps the object it was given), `src/widgets/overlay.js:195`. Part 1 W2 described the mechanism; it is unchanged.
* What is new: Stage 6 added more whole settings writers (`jsPanel.js:123` to `:126`, `editors.js:190` to `:197`, `courseMapPanel.js:137` to `:145`, profile `switchTo` in the options page and the popup, `masterReset`). A pending `saveSoon` from the options page or a widget drag in a Canvas tab writes its old snapshot back after any of them.
* Scenarios: drag a colour picker in the options page and untick "Run custom scripts" within 300 ms: the delayed colour write restores `custom.jsEnabled: true` and the worker registers the scripts again, with no question. Drag a widget in a Canvas tab while the popup switches profile: the profile switch is undone. A widget drag pending in a tab while Master reset runs writes the old settings, domains and `courseMap` back.
* How confirmed: traced the stale reference through `CO.debounce` (`ns.js:34` to `:48`) and the `onChanged` handler at `options.js:519` to `:526`, which replaces `settings` but not the pending argument.
* Suggested fix: as Part 1 W2 (save patches applied to a fresh `load()`), and at minimum flush or cancel pending `saveSoon` calls before `jsEnabled`, profile switches and `masterReset`, and have `masterReset` cancel pending debounced saves in the page that runs it.

### W4. Master reset leaves page mirrors and the session cache behind

* Where: `src/core/storage.js:134` to `:138`, `src/options/resetPanel.js:43` to `:61`, `src/core/injector.js:523` to `:529` (only open tabs drop their mirror), `src/api/canvasApi.js:16`, `:253` to `:256`.
* What is wrong: the mirror `easelBoot` lives in each Canvas origin's `localStorage` and is only removed by a tab that is open during the reset. It holds the base CSS, the last custom CSS (`mirror.custom`), up to 20 course looks and the domain list. For a custom domain whose permission `giveBack` just returned, no Easel script ever runs there again, so the copy stays for good. `storage.session` keys `apiCache:*` (course list with `total_scores`, assignment groups with scores, search terms, see Part 2 W4) are not cleared either. The options page text (`options.html:505`, "deletes everything Easel keeps on this device") and the report (`PHASE6_REPORT.md:21`) say otherwise.
* Scenario: no Canvas tab is open, the student runs Master reset to get rid of a custom CSS snippet, then opens Canvas: the first paint shows the old theme and the old custom CSS until the storage read lands. On `canvas.school.edu` (domain given back) the copy with the domain list stays in that site's storage indefinitely.
* Suggested fix: clear `storage.session` (`ext.storage.session.clear()`), and on reset register a one shot `scripting.executeScript` over every open Canvas tab plus a flag in `storage.local` (`mirrorEpoch`) that the injector compares with a value inside the mirror before painting, so stale copies on any origin are ignored and removed on the next visit. Before giving back a domain permission, run a small script on that origin to remove `easelBoot` if a tab is open, and say in the text that a closed site's copy is removed on the next visit. Also offer "Export custom code" next to "Download a backup now", since the backup holds no code.

### W5. A settings file can switch custom JavaScript on without the confirm

* Where: `src/config/schema.js:712` (import accepts `custom.jsEnabled`), `src/core/storage.js:196` to `:209`, `src/options/jsPanel.js:117` to `:130` (the only confirm).
* What is wrong: the plan and the report say the switch asks every time it is turned on. A settings import (or the backup restore path, which uses the same validation) writes `custom.jsEnabled: true` silently, and the worker then registers every script the student had left switched on.
* Scenario: the student turned custom scripts off a month ago but left two scripts enabled. A friend sends a settings file exported with scripts on; importing it for the colours turns the scripts back on.
* Suggested fix: on import keep the current `custom.jsEnabled` (never take it from a file), or take it only after the same `confirm` as the switch. Add a unit test.

### W6. With never_drop, every droppable assignment can be dropped (Unconfirmed against Canvas)

* Where: `src/grades/calc.js:127` (`n = Math.min(drop, cands.length, items.length - 1)`).
* What is wrong: the "keep at least one" limit counts the protected items too, so when a group has a never_drop or extra credit item, all candidates can go. In canvas-lms `dropAssignments` (my reading, not checked on a live course) the limit is `droppable.length - 1`, so one droppable always stays.
* Scenario (probe): one group, drop lowest 1, never_drop on A (10 of 10), B is 5 of 10. Easel gives 100 percent; Canvas, by the rule above, keeps B and gives 75 percent. The What if baseline, target simulator and mismatch warning would differ.
* Suggested fix: `const n = Math.min(drop, cands.length - 1)`, plus a test with one protected and one droppable item. Check on a real course first; the existing never_drop test (`gradeCalc.test.js:75`) has three droppables so it cannot tell.

### W7. Every settings write unregisters and re registers every user script

* Where: `src/background/serviceWorker.js:106`, `src/background/userScripts.js:191` to `:193`.
* What is wrong: any `settings` change (each debounced colour drag, each widget move) runs `sync`, which unregisters all of Easel's scripts and registers them again. The plan asked for a diff with `getScripts`. Between the two calls a page load gets no script, and the work is repeated many times a minute while the student edits.
* Suggested fix: compute the wanted registrations and compare with `getScripts()` (id, matches, code); call `update` or `register` only for changes, and only react to `settings` changes that touch `custom.jsEnabled` or `domains`.

## Minor

### M1. The page copy's course looks are not dropped oldest first, and tabs overwrite each other's entries

* Where: `src/core/injector.js:401` to `:404`, `:142` to `:146`, `:118`.
* Course ids are integer like keys, which JavaScript always lists in ascending numeric order, so `delete` then re add does not move an entry to the end (probe: keys `[ '12', '900', '5000' ]` after moving `12`). With 21 or more mapped courses, the smallest id is dropped, even when it is the course just visited, so that course always first paints with the base look. Separately, each tab keeps its own `courses` copy from load time and writes the whole mirror, so two tabs on different mapped courses keep removing each other's entry. Fix: store `courses` as an array of `[id, css]` pairs (or prefix keys, `"c" + id`), and merge with a fresh `readMirror` before writing.

### M2. The first paint from the mirror also applies custom CSS and the course look on a page that turns out to be a quiz

* Where: `src/core/injector.js:234` to `:246`.
* The report mentions the theme showing for a moment on a tool page; custom CSS (`mirror.custom` for route `assignment`) and the per course look are painted at `document_start` too, before the frame exists, and removed when it is parsed. No content is visible yet, so this is cosmetic, but user CSS should not get even that moment on a course route. Fix: skip `mirror.custom` at first paint on `integrity.courseRoutes` and course addresses.

### M3. `stripImports` ends strings only at a line feed

* Where: `src/core/customCss.js:228` to `:233`.
* CSS also ends a string at a carriage return and a form feed. In `a{b:"x\r}@import url(e.css);` the scanner thinks `@import` is inside the string and keeps it (probe output keeps it). Impact is close to nil: an `@import` after a rule is ignored, and constructed sheets ignore `@import` in `replaceSync`; only the style element fallback with the rule first could load it. Fix: treat `\r` and `\f` as string ends, or normalise line ends first, and add the case to `customCss.test.js`.

### M4. The error channel can lose entries and accepts any id

* Where: `src/background/userScripts.js:198` to `:205`, `src/background/serviceWorker.js:47` to `:52`.
* `recordError` is an unqueued read, change, write, so two errors close together keep only one. Any code in the user script world can send `userScript:error` with another script's id, and nothing rate limits it (each message is a storage write). Fix: queue writes like `queueScripts`, check the id against `userScriptsData`, and keep at most one entry per id per minute.

### M5. Importing a settings file replaces every saved profile without a word

* Where: `src/core/storage.js:190` to `:208`.
* `data.profiles` replaces the whole `profiles` key. A student importing a friend's theme file loses their own profiles, and the `courseMap` from the file points at the friend's ids. Fix: say "This also replaces your N saved profiles" before the import, or merge by id.

### M6. The popup's unsaved changes question shows raw section names

* Where: `src/popup/popup.js:175`.
* The popup prints `r.dirty.join(", ")` ("appearance, theme"), while the options page uses `NAMES` ("Dark mode, Colours"). Fix: share `plainNames`.

### M7. `configureWorld({ messaging: true })` on Chrome 121 to 130 (Unconfirmed)

* Where: `src/background/userScripts.js:179`, `src/manifest.json:6`.
* My understanding is that `messaging` and `runtime.onUserScriptMessage` arrived later than `userScripts` itself. If an older Chrome rejects the unknown property, `sync` throws before `register`, scripts never run, and the panel still says "Custom scripts are ready". Fix: wrap `configureWorld` in `try` and fall back to `configureWorld({})`, and report the error state in `userScripts:status`.

### M8. Store review risk around the new permission

* `docs/PERMISSIONS.md:46` to `:48` still says `userScripts` is "planned" and "not in the manifest yet". Reviewers compare this file with the manifest. The listing and the warning claim custom code "never runs on quiz pages", which I2 and I3 contradict. A code import format meant for sharing between students reads close to distributing code; keep the plain warning and say in the listing that Easel ships no scripts and runs only code the user typed or imported themselves.

## Document claims that are wrong

1. `docs/PHASE6_REPORT.md:7`: "Every feature module now asks this gate." Custom JavaScript does not; it has its own copy of the rules that differs (I3), and the gate misses non digit course ids (I1).
2. `docs/PHASE6_REPORT.md:17` and `:72`, and the plan's Task 4: the switch "asks you to confirm every time". A settings import turns it on without asking (W5).
3. `docs/PHASE6_REPORT.md:21` and `src/options/options.html:505`: "Every Easel key is deleted ... Easel works like a new install" and "deletes everything Easel keeps on this device". Page mirrors and the session cache stay (W4).
4. `docs/PHASE6_REPORT.md:57`: "A course profile changes colours, dark mode, layout, privacy and custom CSS." It cannot change custom CSS: `custom` is in `KEEP` (`profiles.js:286`) and `forRoute` uses the one global list. The sentence should also warn that privacy and focus mode then ignore the popup and shortcuts (I4).
5. `src/options/options.html:462` and `src/options/jsPanel.js:17` to `:18`: "It never runs on quiz pages, and safe mode stops it." See I2 and I3; safe mode stops it from the next page load on, not in pages already open.
6. The plan's global constraint "never runs on quiz taking pages or on suspended tool pages, with no way to turn that on": not met (I2).
7. `src/options/editors.js:157`: "our own write already matches, so text typed in another box is never wiped". `write` itself wipes it (W2).
8. `docs/PERMISSIONS.md:46` to `:48`: describes `userScripts` as planned and not in the manifest (M8).
9. Plan Task 3: "replacing existing ids (diff with `getScripts`)". The code unregisters and registers all (W7).
10. Plan Task 0: the injector observer is "limited to added `iframe` nodes"; it also watches removed nodes and `src` changes. This is better than the plan, noted only so the plan matches the code.

## Tests

* `tests/unit/userScripts.test.js:92` builds frame lists whose `src` always has a scheme, never a protocol relative one, never a frame added after the wrapper ran, and never author code that closes the wrapper; all three get through (I2, I3).
* `tests/unit/integrity.test.js` and `tests/integration/integrity.test.js` only use `\d+` course ids (I1).
* `tests/unit/profiles.test.js:120` checks `effective` for `appearance` only; nothing checks that privacy and focus mode still follow the popup and shortcuts on a mapped course (I4).
* `tests/integration/reset.test.js:88` filters `health` and `themeCache` out (fair, the open page writes them again) but never checks `storage.session`, another origin's `easelBoot`, or that `giveBack` asked for any removal (W4).
* No test covers a snippet over the size caps through the editor (W1), unsaved text surviving another row's save (W2), a settings import with `custom.jsEnabled: true` (W5), never_drop with one droppable (W6), more than 20 mapped courses in the mirror (M1), or `\r` in `stripImports` (M3).
* The brute force drop test (`gradeCalc.test.js:102`) is a good test: it really compares the ratio search with every kept set, and my own 200 seed probe against brute force agreed to 0 error.
* The three tests the report says were fixed: the feeds list poll (`feeds.test.js`) and the profile badge poll are timing changes with the same assertions, which is legitimate. The Back to top change (`layoutWidgets.test.js:85`) now asserts `data-co-state` is `neverTouch` and that no button host exists, which is stricter than the old "host exists but hidden" and matches the new rule. I judge all three legitimate.

## What I checked and found sound

* The gate's teardown path: `sync` emits `co:teardown` once per change, `stripMarks` removes every attribute in `MARK_ATTRS` and the root flags, `clear()` drops both sheets, layout, dark and privacy marks, and widgets, pet, dark remap and frames, look, search and back to top all listen; modules injected after suspension return without starting (`widgets/boot.js:20`, `dark/boot.js:28` to `:31`).
* `lazy.js`: `documentIds`, top frame only, missing `documentId` refused, quiz route refused.
* Prototype pollution: `profiles.apply` and `checkSnapshot` only copy `sections()` keys and run `schema.validate`; `validateAll` and `validateProfile` skip blocked keys; `effective` uses `hasOwnProperty` on both the map and the profile data (`effective(s, data, "__proto__")` is tested).
* Custom code never reaches a settings export, theme file or profile: `PRIVATE_KEYS`, `KEEP`, and `exportJson` writes only `widgetData` and `profiles`. Imported code: `addImported` forces `enabled: false` twice. Deleting a profile clears `activeId` and every `courseMap` link to it.
* `stripImports` against `@IMPORT`, `@im/**/port`, `@\69mport`, an import with no semicolon, and an `@import` inside a string; the name comment in `forRoute` allows letters, digits and spaces only; the user script header strips every JavaScript line terminator, ids are pattern checked and embedded with `JSON.stringify`.
* Error text: cut to 300, stored as strings, shown with `textContent`; `sender.id` checked; the user script world can only reach `onScriptError` through `onUserScriptMessage`.
* Migration 6 to 7 and import rules: one migration per version over `mergeOver(defaults(), raw)`, a bad `data.profiles` fails the whole import, `courseMap` keys digits only, capped at 60.
* Grade maths: weights above 100 are not scaled down, weights below 100 are, zero possible groups are left out of the weighted sum, excused and `omit_from_final_grade` items are skipped, and 60 assignments with drops run in about 1 ms.

## Not covered

* Integration tests were not run, and the real `chrome.userScripts` API was not exercised, so I2 and I3 were proven in `node:vm` only.
* Whether a student can reach a quiz LTI host as a top level page, and how common `~` course ids are in practice, were not checked on a real Canvas.
* `src/look/fonts.js` and `src/look/background.js` with profiles that name a font or picture that no longer exists, `src/dark/frames.js` beyond `toolInvertAllowed`, the popup other than the profile select, and `src/options/options.js` other than its save path were only skimmed.
* Canvas's own drop and weighting code was not reread; W6 and the all zero weights case (Part 1 I2) rest on my reading of canvas-lms.
* Firefox behaviour of the setup flow (Firefox 136 and newer do have `userScripts`) was not checked.
