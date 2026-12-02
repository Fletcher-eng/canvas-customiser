# Phase 2 report: widgets

Phase 2 is built. Easel can now put floating widgets on your Canvas dashboard: a clock, notes, a countdown, your courses and a to do list. You can add, move, resize and remove them in edit mode. There is also a small cat that walks along the bottom of the page.

## What was built

* Settings version 2. Your old settings move over by themselves, and old export files still import.
* Exports now carry what your widgets hold (note text, ticked tasks).
* A loader that only brings in the widget code on pages that need it, so other Canvas pages stay as fast as before.
* A small Canvas data reader. It only reads, only from your own Canvas, one request at a time, and keeps answers for five minutes so Canvas is asked less.
* The widget layer, the dock (bottom right) and edit mode, with mouse and keyboard moving.
* Five widgets and the cat.
* Widget and pet settings in the options page, and an Edit widgets button and a Show widgets switch in the popup.

## How to load it

1. Run `npm run build`.
2. Go to `chrome://extensions` and click the reload arrow on Easel (or Load unpacked and pick `dist/chrome` again).
3. Open your Canvas dashboard.
4. Click "Add a starter set" in the dock at the bottom right. Or click the Easel icon, then Edit widgets.

## How to try each part

* Edit mode: click Edit widgets in the dock. Drag a widget by its move button, drag the corner to resize. With the move button focused, arrow keys move it and Shift plus arrows resize it. Escape leaves edit mode.
* Add widget: in edit mode, click Add widget and pick one.
* Widget settings: in edit mode, click the gear on a widget. "Show on" lets a widget show on every Canvas page.
* Clock: try the 12 hour, seconds and date boxes in its settings.
* Notes: click Edit, type, then click Done. Markdown works: `# heading`, `* list`, `* [ ] box`, `**bold**`, links that start with https.
* Countdown: pick a date in its settings.
* Courses: shows your active courses with their colours, nicknames and grades. Grades your teacher hides say Hidden.
* To do: shows what is due from the Canvas planner, overdue first. Ticking one only hides it in Easel. Canvas is never changed. You can add your own tasks too.
* Cat: Open settings, then Widgets and pet, then Show the cat. Click the cat to make it happy.
* Hide widgets in the dock hides them in this tab only.

## Test results

From this build, on 2026-12-02:

* `npm test`: 148 passed, 0 failed.
* `npm run test:int`: 46 passed, 0 failed on the final run. One earlier full run had 1 failure, see "What could break".
* `npm run build`: package 188.0 KB of 1 MB, core scripts 56.3 KB of 150 KB, lazy modules 94.6 KB of 120 KB.

## What could break

* The shape of a planner item from Canvas has not been checked on a real Canvas yet. The to do widget reads each field from the places it is most likely to be, and skips anything odd. Run the updated probe (`docs/phase0/probeAll.js`) on your Canvas: it now also prints the field names of one planner item, never their values. Send that back so the reader can be confirmed.
* The widget layer sits at z index 1000. Canvas pop ups that use a lower number would show under the widgets.
* Widgets float over the dashboard, so they can cover Canvas content. Move them to free space.
* The new dashboard can change pages without a reload. Easel only notices that with a check once a second. A page you reach that way from a page where Easel had nothing to show does not get widgets until you reload.
* Course caching uses `storage.session`, which needs a Chrome feature older versions lack. Without it the cache stays in the page only, which just means a few more requests.
* The Phase 1 "no flash" browser test is flaky on this container: it failed in about 2 to 3 of 6 runs, both on this branch and on the Phase 1 commit itself, so Phase 2 did not cause it. It checks timing at the first frame, which depends on machine speed.

## Known gaps

No recurring tasks, priority tags, progress rings, drag to reorder course cards, countdown to the next assignment, other pets, custom pet art, planner write back, and grades have not been compared with Canvas's own grades page yet.

## Decisions the builder made

* A saved widget field that is not a number gets a fixed value (x and y 0.05, width 240, height 160, opacity 1) and is reported, because a widget cannot be kept without a place.
* Imports accept export versions 1 and 2 only, and refuse a `data` part that is not an object.
* The page asks for the widget code before the page health check, not after, because that check can wait 6 seconds and widgets do not need Canvas markup. It also listens for widgets being switched on, or safe mode off, so they arrive without a reload.
* The service worker remembers which page already got the widget code, and every widget file also returns early if it already ran, so asking twice is harmless.
* The build has a `--src` option, used by a test that builds a broken copy of the source.
* `storage.session` access is set each time the service worker wakes, not only on install, because Chrome forgets it after a restart.
* A server error is retried once after 1 second. A page of results that is not a list counts as a parse error. The cache keeps only the paging and rate headers.
* The test that checks for network code now allows `fetch(` only in `src/api/canvasApi.js`, and checks that file never sends POST, PUT, DELETE or PATCH.
* A countdown shows Done at the exact target time. Grades sent as text numbers like "93.456" are read as numbers.
* Note text is capped at 18000 characters, not 20000, so it still fits the 20000 character limit once saved (each new line takes two characters when saved). Notes also save while typing, half a second after the last key.
* The dock and the palette live in `editMode.js`. The per tab hide flag is stored as `easelWidgetsHidden` in the page's session storage, with our prefix so it cannot clash with Canvas.
* A widget added away from the dashboard shows on every page, otherwise it would vanish as soon as it was added.
* "Add a starter set" only shows when there are no widgets at all.
* After a rate limit, a widget tries again by itself once after 30 seconds. After a sign in problem it waits for you to click Try again.
* Ticked custom tasks stay visible, crossed out, so they can still be removed. Canvas items with no date go last under "No date". At most 300 ticked Canvas items are remembered.
* The cat: a sleepy cat (no mouse movement for 2 minutes) sleeps on a high first draw; otherwise it sleeps on a draw under 0.15, sits under 0.45, else walks. With less than 80 px of room it sits. "Above the dock" was read as never walking under the dock.
* Reset widgets in the options page asks first and also clears widget data, because notes of deleted widgets would use up the 30 slots.
* The popup's Show widgets switch saves through the same settings store as the options page.
* Links in the to do list are refused if they contain a back slash or a control character, since a browser reads `/\host` as a link to another site.

## Notes on the tests

* Tasks 6 to 11 had their browser tests written alongside the code. The edit mode tests were seen failing first (the palette, gear, starter and popup tests failed until their widgets and the popup existed). The notes, course card, to do and pet browser tests were written right after their widget code, so they were not seen failing first.
* Two test side fixes: the to do test clicks a checkbox instead of using Playwright's check, because the row disappears once ticked; the "no tab" lazy loader case is tested with an extension page in a tab, which Chrome does give a tab, so it is refused by the address check instead.
* The lazy loader tests send messages from the real content script world through the Chrome debugging protocol, so the sender looks exactly like Easel's own page script.

## Next step

Phase 3: themes and dark mode.
