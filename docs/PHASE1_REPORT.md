# Phase 1 report: core engine

Phase 1 is built. Easel can now paint Canvas with your own colours, switch itself off with safe mode, check which parts of a page it can find, and work on your own school address.

## How to load it

1. Run `npm run build`. This makes the folder `dist/chrome`.
2. Open Chrome (or Edge, Brave, Vivaldi, Opera, Arc) and go to `chrome://extensions`.
3. Turn on Developer mode (top right).
4. Click Load unpacked and pick the `dist/chrome` folder.
5. Pin Easel from the puzzle piece icon so the popup is easy to reach.

## How to check the three done goals on your own Canvas

1. Live colour change. Open Canvas in one tab. Click the Easel icon, then Open settings. Change Page background. The Canvas tab should change within a second, with no reload.
2. No flash. Reload the Canvas tab a few times. Your colour should be there from the start, without a white blink first.
3. Your school address. If your Canvas address does not end in instructure.com, type it under School domains and click Add. Allow the permission when Chrome asks. Reload your Canvas tab. Your colours should show there too.

If anything looks broken, turn on Safe mode in the popup, or press Alt+Shift+S, or add `?easel_safe=1` to the address.

## Test results

From this build, on 2026-12-01:

* `npm test`: 82 passed, 0 failed.
* `npm run test:int`: 10 passed, 0 failed (run twice, same result).
* `npm run build`: package 72.7 KB of the 1 MB budget, core scripts 47.3 KB of the 150 KB budget.

## What could break

* Three selectors were worked out from the page outline but never checked on their own: `globalNavLinks`, `globalNavIcons` and `contentLinks`. Look at the main menu text, its icons and links in the page content first.
* Link painting may also catch some buttons that Canvas builds as links.
* Setting `fill` on the main menu icons may not beat Canvas's own icon colours.
* Parts of Canvas built with React (for example the new assignment view) are not painted yet.
* The quiz page rule matches `/courses/N/quizzes/N/take`. New Quizzes run in a different way and have not been checked.

## Known gaps

* Only seven of the sixteen colour roles are painted so far (page background, content background, side panels, text, links, main menu background, main menu text). The others show "Not painted yet" in settings.
* No sync between devices yet. Settings live on this device only; use Export settings as a backup.
* No dark mode yet. That is Phase 3.
* The popup lists page health but has no copy button for a report yet.
* A feature is not yet switched off after repeated errors, because Phase 1 has no features beyond the theme.

## Decisions the builder made

* The selector file keeps the old dashboard layout under the name `classic`, while the code reports it as `cards`.
* Imported files are migrated first and then checked. A file is refused if any part fails the check, if it has more than 20 addresses, or if it holds a key named `__proto__`, `constructor` or `prototype` anywhere.
* Resetting one setting is refused while the saved settings come from a newer version. Importing and Reset everything still work then.
* The health check delays (0, 2 and 6 seconds) count from the start, so the last check is at 6 seconds.
* The test build adds a list of test hosts (`127.0.0.1`) to the extension. Without it, the local test page could never be painted, because a school address cannot be a number. The normal build does not have this list. The test build also skips quiz pages on plain http.
* The page records its state in `data-co-state` on the `html` element: `on`, `safe`, `host`, `disabled` or `notCanvas`.
* The service worker loads its files with paths that start at the extension root, because `importScripts` would otherwise look inside the `background` folder.
* Background syncs run one at a time so two events close together cannot register the same script twice. Messages are only accepted from Easel itself.
* The icons are a blue square with a white stripe, made by `tools/makeIcons.mjs`.
* The browser tests turn off the container's network proxy (`--no-proxy-server`). Without that the test school address could not be reached. All test traffic stays on this computer.
* The browser tests ask for a domain sync from an extension page, because a service worker does not get its own messages.

## Notes on the tests

* The no flash test checks for the `co:applied` mark as well as the stylesheet count. When the fast cached step was switched off on purpose, the stylesheet count still passed (the full load is quick on a local page), and only the mark caught it.
* This headless Chromium does not record paint timings, so a real flash can only be judged by eye on your own Canvas.

## Next step

Phase 2: widgets, edit mode, a thin Canvas API client, the first widgets and one pet.
