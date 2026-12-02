# Independent review, part 1 (Phases 1 and 2, Stages 3A, 3B and 4)

Reviewed: committed code on the current branch up to and including `88c57aa Add Stage 4 report`. Later Stage 5 commits (`a953cf8` onward) and the uncommitted `src/core/keys.js` and `tests/integration/shortcuts.test.js` changes were only read where Stage 1 to 4 code calls into them. `npm test` was run once: 385 unit tests pass. Integration tests were not run, as asked.

## Verdict

The core is careful in the places that usually go wrong: every colour, gradient value, font name and selector that reaches generated CSS is re validated at the point of use, all Canvas, feed, note and theme text reaches the DOM through `textContent` or `createElement`, the markdown renderer only emits `http(s)` links, the Canvas API client refuses anything but same origin GET to `/api/v1/`, the feed link stays in the service worker and out of replies, errors and the Network log, imports are size capped and reject prototype keys, and the service worker checks `sender.id`, `sender.tab` and `sender.frameId`. I found no XSS, no CSS injection and no remote code. The serious problems are elsewhere: quiz protection only covers classic quizzes, and New Quizzes launched as an LTI frame on an assignment page get the dark mode invert filter and any "everywhere" widget or pet; the grade maths differs from Canvas for weights that add to more than 100 and for drop rules over assignments with different point values; and removing a calendar feed can silently revoke the permission for the student's own school domain, which then drops that domain from settings. Several privacy edges (Reset everything leaving the secret feed link behind, a session API cache keyed without the user, what if scores in `storage.local` against the Stage 4 plan, open shadow roots on Canvas pages) are worth fixing before release.

## Important

### I1. New Quizzes and other quiz LTI frames are inverted, and widgets can sit on top of them

* Where: `src/dark/frames.js:28` (`frameAllowed`), `:132` (`handle`), `:156`; `src/config/selectors.js:30` (route table), `:165`.
* What is wrong: the "never touch quiz frames" rule is decided only from the iframe's `src` attribute. Canvas launches LTI tools, New Quizzes included, by rendering `iframe#tool_content` (class `tool_launch`) with `src="about:blank"` or a same origin launch path, then posting a form into it with `target="tool_content"`. `hostOf("about:blank", hostname)` returns the Canvas host, so `frameAllowed` is true; the frame is cross origin after the post, so `frameDoc` is null; `matches(frame, toolFrames.css)` is true; the frame gets `data-co-tool="1"` and `TOOL_RULE` (`filter:invert(1) hue-rotate(180deg)`) from `src/core/themes.js:84`. The load event re runs `handle`, but the `src` attribute is still `about:blank`, so the quiz host is never seen. Separately, New Quizzes are taken at `/courses/N/assignments/N`, which is route `assignment`, not `neverTouch`, so widgets with `showOn: "everywhere"` and the pet (default `showOn: "everywhere"` in `schema.js` defaults) are drawn over the quiz.
* Scenario: dark mode on with "Darken external tools" (the default), a student opens a New Quiz assignment. The quiz frame is visibly colour inverted for the whole attempt, and a pet walks across it.
* How confirmed: read `hostOf`, `frameAllowed`, `handle` and `TOOL_RULE`; traced `about:blank` through them. The Canvas launch markup (`src="about:blank"` plus form post) is from my knowledge of Canvas's `lti/_lti_message` view and is Unconfirmed on the author's Canvas; any launch whose `src` is a Canvas path (for example `/courses/1/external_tools/retrieve?...`) fails the same way. `tests/unit/frames.test.js` and the Stage 3A integration test only cover frames whose `src` already names the quiz host, so they cannot catch this. The Stage 3A report line "Frames from a quiz site are never touched" is therefore not true for real launches.
* Suggested fix: never set `data-co-tool` on a cross origin frame whose current host cannot be read; restrict the invert to frames whose `src` attribute is an absolute URL to a non quiz host, and treat `about:blank`, same origin paths and form targeted frames (`frame.name` matched by a `form[target]`) as unknown, which means untouched. Add a route or a DOM check for New Quizzes (an assignment page containing a quiz LTI frame, or `#tool_content` whose launch form action host contains `quiz`) that is handled exactly like `neverTouch`: tear down widgets, pet, remap and frame marks.

### I2. Weighted grades are rescaled when weights add to more than 100, unlike Canvas

* Where: `src/grades/calc.js:133` to `:144`.
* What is wrong: the code always divides by the sum of the weights of groups that have graded work. Canvas (canvas-lms `CourseGradeCalculator`, `combineAssignmentGroupGrades`) sums `score / possible * weight` and only rescales when the relevant weights add to less than 100. Schools often add a 5 or 10 percent extra credit group on top of 100.
* Scenario: group A weight 100 at 90 percent, group B weight 10 at 100 percent. Canvas: 90 + 10 = 100.0 percent. Easel: (90 * 100 + 100 * 10) / 110 = 90.9 percent. The What if baseline, target simulator and mismatch warning are all wrong for these courses. Also, when every weight is 0, Canvas gives no grade, while Easel falls back to the points total (tested as intended in `tests/unit/gradeCalc.test.js:54`); that half is Unconfirmed.
* How confirmed: read the code and computed the example by hand; the Canvas rule is from my knowledge of the canvas-lms source, so check it there before changing.
* Suggested fix: `if (weights > 0) percent = weights < 100 ? sum / weights : sum / 100;` and add a unit test with weights 100 plus 10.

### I3. Drop lowest and drop highest use a greedy ratio pick, which Canvas does not

* Where: `src/grades/calc.js:67` (`applyDrops`).
* What is wrong: the code drops the single worst (or best) score over possible, one at a time. Canvas picks the set of kept assignments that gives the best group grade (its `dropAssignments` search), which differs whenever points possible differ.
* Scenario: one group, drop lowest 1, scores 0 of 1, 50 of 100, 100 of 100. Easel drops 0 of 1 and shows 150 / 200 = 75.0 percent. Dropping 50 of 100 gives 100 / 101 = 99.0 percent, which is what Canvas shows. The existing tests (`FOUR()` in `gradeCalc.test.js:60`) happen to give the same answer either way, so they cannot catch this. It also breaks the monotonic claim that `neededAverage` (line 177) relies on for bisection when ties at 0 change which item is dropped.
* How confirmed: hand computed against the code. Canvas behaviour from its documented "drop the scores that give the best grade" rule and source, Unconfirmed against a live course.
* Suggested fix: for a group with drop rules, choose the kept set that maximises (for drop lowest) or minimises (for drop highest) sum score / sum possible. Group sizes are small, so an exact search over the q parameter as Canvas does, or brute force for groups under about 15 items, is fine. Add the example above as a test.

### I4. Removing a calendar feed can revoke the school domain's permission and silently drop the domain

* Where: `src/options/feedsPanel.js:121` to `:144` (`forget`), `:141`; also the reverse in `src/options/options.js:319`; consequence in `src/background/domains.js:47` (`planSync` drop) and `:85`.
* What is wrong: `forget` removes the `https://host/*` permission when no other feed uses that host, without checking `settings.domains`. The most obvious feed for a Canvas user is Canvas's own calendar feed (`https://canvas.school.edu/feeds/calendars/user_xxx.ics`). On a custom domain school, that host is also in `settings.domains`. `permissions.onRemoved` then runs `queueSync`, `planSync` sees the domain as not granted, unregisters its content scripts and saves settings without the domain. `forget` also runs automatically when a first download fails (`feedsPanel.js` add handler), so pasting a stale Canvas feed link is enough.
* Scenario: school on `canvas.school.edu`, domain added, theme works. Student pastes an old Canvas calendar link, the first download returns 404, Easel says "Nothing was saved". Easel no longer runs on `canvas.school.edu` and the domain has vanished from the list. The reverse: removing a school domain revokes the permission a feed on the same host needs, and that feed fails with "permission".
* How confirmed: read both removal paths and `planSync`; no code checks the other list.
* Suggested fix: before `permissions.remove`, check both `settings.domains` and every other feed host (and the two Google font hosts if a font is stored), and keep the permission if any still needs it. Add a unit test on a small helper that decides which origins may be returned.

## Worth fixing

### W1. Lazy modules can be injected into a quiz page after a full navigation

* Where: `src/background/serviceWorker.js:36` to `:63`.
* What is wrong: the worker awaits `store.load()` and then calls `executeScript` with `target: { tabId, frameIds: [0] }`. That targets whatever document is in the tab when the call runs, not the document that asked. It also never checks `sender.url`'s path against `neverTouch`.
* Scenario: the dashboard asks for `widgets`, the student clicks "Take the quiz" at once, the classic quiz page commits before `executeScript` runs, and 22 widget files run in the quiz page's isolated world. The modules then find no `data-co-state="on"` and draw nothing, but code that the plan says must never run there does run, and attaches storage and mutation listeners.
* How confirmed: read the handler and the three module boot files (`src/widgets/boot.js:20`, `src/dark/boot.js:21`, `src/look/boot.js:21`) to see what they do on arrival.
* Suggested fix: use `target: { tabId, documentIds: [sender.documentId] }` (Chrome 106+, the manifest already needs 121), and refuse when `CO.route.detect(new URL(sender.url).pathname, CO.selectors.routes).neverTouch`. This needs `selectors.js` in the worker, or a tiny copy of the quiz regex.

### W2. Whole settings writes from different pages overwrite each other

* Where: `src/options/options.js:44` (`saveSoon`) with the listener at `:508`; `src/widgets/overlay.js:194`; `src/core/storage.js:94` (`flushSoon` keeps the object passed in).
* What is wrong: `saveSoon` hands the store a reference to the page's current settings object, and the debounce writes that object 300 ms later. If another context writes settings in between, the storage listener replaces the page's `settings` variable with a new object, but the pending write still holds the old one and writes it back, undoing the other change. The overlay in a Canvas tab does the same with its copy.
* Scenario: on the options page, drag a colour picker, then within 300 ms click "Use" on a theme in the Themes section (`themesPanel.js` `use` does load then save). The theme is applied, then the delayed colour write lands with the old theme and reverts it. Same with dragging a widget in a Canvas tab while changing a setting in the options page.
* How confirmed: traced object identity through `CO.debounce` (`ns.js:31`), `saveSoon` and the `onChanged` handlers.
* Suggested fix: make delayed saves patches, not snapshots: keep a list of changed paths (or a mutator function) and apply them to a fresh `store.load()` result inside `flushSoon`, or flush any pending `saveSoon` before every `store.load()`/`save()` in the same page.

### W3. The dark remap pass turns itself off for good on a long session

* Where: `src/dark/remap.js:19`, `:75`, `:244`, `:271` (`onMutations`).
* What is wrong: `processed` is never reset after the first pass. Every later class or style change on an element re walks that element's whole subtree and adds to `processed`. Once the total reaches `PAGE_LIMIT` (20000) the module calls `giveUp`, which removes every tag and sets `data-co-remap="off"`, so hard coded white areas turn white again.
* Scenario: a dashboard of 3000 elements where Canvas toggles a class on `body` or the main wrapper six or seven times (menus, planner scroll, React re renders). After the seventh re walk the dark page goes back to white boxes with no message.
* How confirmed: read `work`, `onMutations` and `giveUp`; there is no other assignment to `processed` except in `start`.
* Suggested fix: apply `PAGE_LIMIT` to the first pass only (or reset it when the first pass ends), and use the existing per second limit for later work. For attribute changes, reclassify the element itself and only walk its subtree if its own background changed.

### W4. Frame records leak whole documents when a container of iframes is removed

* Where: `src/dark/frames.js:186` to `:192`, with `styled` and `watched` at `:62` to `:63`.
* What is wrong: removed nodes are only cleaned when the removed node is itself an `iframe`. Canvas removes editors and dialogs by removing a wrapper, so the inner iframe stays in `watched` and in `styled`, and `styled` keeps `rec.doc`, the frame's whole document.
* Scenario: on a discussion page, open and close the reply editor twenty times with dark mode on. Twenty detached TinyMCE frame documents stay reachable until the tab closes.
* How confirmed: read `onMutations`; `stop()` only clears `styled` and `watched` when dark mode turns off.
* Suggested fix: for every removed element, also `querySelectorAll("iframe")` inside it and clean those; or hold `styled` in a `WeakMap` and drop `watched` (the load listener can be added with `{ once: false }` and never tracked).

### W5. What if scores are written to `storage.local`, and can still reach an export

* Where: `src/widgets/types/whatIf.js` (`save = (d) => ctx.data.set(d)`), `src/widgets/data.js`, `src/core/storage.js:128`.
* What is wrong: the Stage 4 plan's global constraint says grade data is never written to `storage.local` except the opt in history. What if scores are saved in `widgetData` in `storage.local`. The export filter only removes data for whatIf items that exist in the current settings, so orphaned what if data is exported.
* Scenario: the student has a What if widget with typed scores, then imports an older settings file whose `data` block is absent (export version 1, or a file from before the widget existed). `importJson` replaces settings but leaves `widgetData`, so the old id is no longer a whatIf item, and the next export carries `data.widgetData.<oldId>.scores`.
* How confirmed: read `exportJson` and `importJson`; the PHASE4 report (line 68) describes the data as "the widget's own data" without saying it is `storage.local`.
* Suggested fix: export only `widgetData` entries whose id belongs to a current item of an allowed type (an allow list, not a deny list), and keep what if scores in `storage.session` or in memory as the plan says, or change the plan and the report to say what really happens.

### W6. Reset everything leaves the secret feed link, grades and notes behind

* Where: `src/core/storage.js:111` (`resetAll`), `src/options/options.js:366`.
* What is wrong: `resetAll` writes default settings and removes `themeCache` only. `feedSecrets`, `feedEvents`, `gradeHistory`, `widgetData` (notes and what if scores), `themeLibrary`, `fonts`, `backgroundImage`, `networkLog` and the granted feed host permissions all stay. Because `settings.feeds` is now empty, the feed rows vanish from the UI, so the student has no way to see or delete the secret link other than uninstalling.
* Scenario: a student who thinks a friend saw their screen clicks "Reset every Easel setting", sees an empty feeds list, and believes the Google secret address is gone. It is still in `storage.local` and the host permission is still granted.
* How confirmed: read `resetAll` and the button handler.
* Suggested fix: either make Reset everything clear every Easel key and give back optional permissions (and say so in the confirm text), or keep it settings only but run the same cleanup for orphaned `feedSecrets` and `feedEvents` ids that the service worker can do on every settings change.

### W7. The Canvas API cache is keyed by URL only, so it can show another user's grades

* Where: `src/api/canvasApi.js:199`, `:263` (`sessionCache`), `src/background/serviceWorker.js:84` (session access for content scripts).
* What is wrong: cached answers (course list with `total_scores`, planner items, assignment groups with submissions) live in `storage.session` for the browser session under `apiCache:` plus the URL, with a 5 minute TTL and no user id or session check. `clearCache` is never called.
* Scenario: on a shared browser profile, student A logs out of Canvas and student B logs in within 5 minutes. B's course cards, GPA and What if widget show A's courses and scores from the cache. Expired entries are also never removed, so the list grows each day as planner date ranges change.
* How confirmed: read `get`, `cacheGet` and `sessionCache`; grep found no caller of `clearCache` and no TTL other than the default.
* Suggested fix: put the user id in the cache key (the page's `ENV.current_user_id` is not readable from the isolated world, so fetch `/api/v1/users/self` uncached once per page load and key on its `id`), clear the cache when a request answers `auth`, and prune expired keys on write.

### W8. Notes, feed events and grades sit in open shadow roots on the Canvas page

* Where: `src/widgets/overlay.js:40`, `src/core/focusExit.js:30`.
* What is wrong: `attachShadow({ mode: "open" })` means any script on the Canvas origin can read `document.getElementById("coWidgetsHost").shadowRoot`, including third party analytics and session recording that some schools run inside Canvas (the selectors file itself relies on `fs-exclude`, FullStory's exclusion class, being present on Canvas). That puts private Google calendar event titles (from another origin), note text and computed GPA within reach of the Canvas origin's scripts.
* Scenario: a school runs a session replay tool that records open shadow roots; a student's notes and private calendar entries are recorded with the page. Unconfirmed for any particular school.
* How confirmed: read the overlay code; whether a given recorder captures shadow DOM was not checked.
* Suggested fix: use `mode: "closed"` (keep the reference in the closure; tests can reach it through a test only hook), and add `class="fs-exclude"` plus `data-private` style markers to the host so common recorders skip it.

### W9. A long note can be silently lost when editing ends

* Where: `src/widgets/types/notes.js:12`, `:56` to `:69`.
* What is wrong: the textarea allows 18000 characters, but the stored JSON must stay under 20000 (`schema.MAX_DATA_VALUE`, checked with `>=` in `data.js`). Every new line, tab, quote or backslash costs two characters in JSON, and control characters cost six. When `set` refuses, "Too long to save" is shown only until `finish()` calls `showView()`, which clears the counter and shows the old saved text.
* Scenario: paste a 12000 character note with 9000 line breaks (a pasted list or code). Typing seems to work, the student clicks Done, and the note shows the previous version. Nothing was saved.
* How confirmed: read `save`, `finish`, `showView` and `data.set`.
* Suggested fix: measure `JSON.stringify({ text })` length on input and stop or warn before the limit, and when the final save fails keep the textarea open with a persistent error instead of discarding it.

### W10. The page storage mirror leaks more than it needs and can paint where it should not

* Where: `src/core/injector.js:62` to `:111`, `:311`.
* What is wrong: (a) the mirror in Canvas's own `localStorage` stores `domains`, the full list of the student's custom school addresses, readable by every script on every Canvas origin the student visits, and it stays after uninstall; only a boolean is needed because the mirror is per origin. (b) It is written only by open tabs, so turning safe mode on with the keyboard command while no tab of school B is open leaves B's mirror at `safe:false`, and the next load of B paints the theme until the storage read lands. (c) On a same origin page that is not Canvas (for example the login page), the mirror paints until `DOMContentLoaded` decides `notCanvas`.
* How confirmed: read `readMirror`, `mirrorDecision` and `refresh`.
* Suggested fix: store `{ v, css, safe }` only and decide the host from `CO.schema.isDefaultHost` or the registered script (custom domains only get the script if allowed); mirror the safe flag into `storage.session` as well and check it before painting if it is readable synchronously enough, or accept (b) and document it.

## Minor

### M1. Weekly repeats with INTERVAL above 1 ignore WKST and can land on the wrong week

* Where: `src/core/ics.js:18`, `:197`.
* `WKST` is accepted but weeks always start on Sunday, while RFC 5545 defaults to Monday. Example: `DTSTART` Monday 2026-01-05, `RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,SU`. RFC gives Mon 5, Sun 11, Mon 19, Sun 25. The code gives Mon 5, Sun 18, Mon 19. Confirmed by tracing `occurrences`. Fix: compute `weekStart` from `WKST` (default `MO`).

### M2. Unsupported repeat rules silently become one event

* Where: `src/core/ics.js:131` to `:157`, `:269`.
* `YEARLY`, `BYMONTHDAY`, `BYSETPOS`, and `MONTHLY;BYDAY=2TU` (Google's "monthly on the second Tuesday") make `parseRule` return null, and `buildEvent` then pushes only the first occurrence, usually in the past, so the series disappears without a message. Fix: count such events and report "some repeating events could not be shown" in the feed status, or support `BYMONTHDAY` and ordinal `BYDAY` for `MONTHLY`.

### M3. The same host redirect code path is unreachable, and its unit test tests nothing real

* Where: `src/background/feeds.js:129` to `:146`, `tests/unit/feeds.test.js:187`.
* With `redirect: "manual"` a real fetch returns an `opaqueredirect` with status 0, so the 3xx branch never runs in Chrome. The PHASE4 report says so, but the file header ("follow no redirect to another host") and the test title ("a same host one is followed once") claim otherwise. Fix: delete the branch and the test, or fix the comment.

### M4. Any link can flip the student's persistent safe mode

* Where: `src/core/injector.js:172`, `:190`.
* Visiting `https://school.instructure.com/?easel_safe=1` (a link in a discussion post, for example) turns safe mode on for every page until the student notices, and `easel_safe=0` turns it off. Low impact. Fix: make the parameter apply to that page load only, and keep the stored flag for the popup and the shortcut.

### M5. Store description says nothing leaves the device

* Where: `src/manifest.json:5`.
* Google Fonts downloads (which send the font name to Google) and calendar feed downloads both leave the device after consent. Chrome Web Store reviewers check descriptions against behaviour. Fix: "No accounts, no tracking. Nothing is sent anywhere unless you add a calendar feed or download a font."

### M6. Grade trend average comment does not match the code

* Where: `src/grades/data.js:209` to `:222`.
* The comment says the average uses "every course that has a point on each date"; the code averages whichever courses have a point that day, so a course missing one day makes the average jump. Fix the comment or the code.

### M7. ICS work is bounded per event but not per feed

* Where: `src/core/ics.js:15`, `:166` to `:213`. Unconfirmed in practice.
* A rule with `COUNT` gets no jump, so each such event can take 10000 steps, and a 2 MB feed can hold about 10000 events: up to 100 million generator steps with object allocation in the service worker. Fix: a total step budget across the parse, returning `truncated`.

### M8. Settings validation keeps any unknown top level key

* Where: `src/config/schema.js:627` to `:629`.
* An imported file can carry up to 1 MB of arbitrary extra keys (for example `toString`), which are then stored, backed up and re exported. Not exploitable as far as I found, because the code uses `hasOwnProperty.call` everywhere. Fix: drop unknown keys on import and keep them only for settings already in storage.

### M9. `pending_review` submissions count as graded

* Where: `src/grades/data.js:42`, `src/grades/calc.js:39`. Unconfirmed.
* Canvas leaves `pending_review` submissions out of the current score; `scoreOf` uses any non null score. Check on a real course and skip them if so.

### M10. Pet enabled loads the widgets module on every page

* Where: `src/core/boot.js:26` to `:30`. `wantsWidgets` ignores `pet.showOn`, so a dashboard only pet still loads the 22 file module everywhere. Fix: check `W.petShows` rules here.

## Tests

* `tests/unit/frames.test.js` and the frames integration test only use frames whose `src` names the quiz host; none uses the `about:blank` plus form launch that Canvas uses (see I1).
* `tests/unit/gradeCalc.test.js` has no case with weights above 100 and no drop case where greedy and best set differ, so I2 and I3 pass the suite; line 54 asserts the all zero weights behaviour as correct without a Canvas reference.
* `tests/unit/feeds.test.js:187` exercises a path that cannot happen in Chrome (M3).
* No test covers the lost update in W2, the remap limit after the first pass (W3), detached iframe cleanup (W4), the orphaned what if export (W5), reset leaving `feedSecrets` (W6), or feed removal versus domains (I4).
* What I checked and found sound: XSS in markdown (link scheme filter, `createElement` only), planner and agenda links (`safePath` rejects backslashes, other origins and control characters), course card links (digits only), course colours and theme colours (normalised hex), font names (`FAMILY_RE` cannot close the quoted string), gradient and privacy numbers (clamped and rebuilt), import prototype keys (`hasBlockedKey`, `cleanClone`, `BLOCKED` in every key loop), the service worker message handlers (`sender.id`, top frame and host checks), the API client origin and path checks, feed URL parsing (https only, no user info, no IP or local names), the feed link never being returned by `feeds:list` or `feeds:refresh`, the Network log stripping paths, the schedule maths (midnight crossing via `localAt`, polar day and night, sunrise and sunset across date lines), and the in page quiz teardown path in the injector and the three module boot files.

## Not covered

* Integration tests were not run, so nothing here was confirmed in a browser.
* `src/core/palette.js`, `src/widgets/pets.js`, `src/widgets/types/gradeTrend.js`, `courseCards.js`, `countdown.js`, `clock.js` and the options panels other than feeds, grades, themes and the main page were only skimmed.
* `src/dark/remap.js` classification rules (lines 1 to 150) and `src/core/health.js` were skimmed, not reviewed in depth.
* The Phase 1 to 3B plans were checked against the code only for the quiz, frame, privacy and export requirements, not task by task.
* Stage 5 code (layout, privacy mode, shortcuts, bookmarks) was out of scope.
