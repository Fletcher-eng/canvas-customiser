# Stage 5 report: layout, search, shortcuts and privacy

Stage 5 is built. Easel can now slim down Canvas's menus, hide clutter, give you a focus mode and a compact mode, blur names and grades for screenshots, search Canvas with Ctrl or Cmd plus K, run shortcuts you can change, and show a Back to top button and two new widgets, Next due and Quick links.

## What was built and how to use it

* **Settings version 6.** New blocks `layout`, `privacy`, `shortcuts` and `bookmarks`. Older settings and older export files still load, through a real migration.
* **Layout** (Settings, Layout): Slim main menu (icons only), Hide the school logo, Hide the Help menu item, Hide the right side panel, Hide the breadcrumb trail, Focus mode, Compact mode, Back to top button. Focus mode and compact mode are also switches in the popup.
* **Focus mode** hides the menus and centres the page content. A small "Exit focus mode" button sits at the top right, and Escape also leaves focus mode.
* **Privacy mode** blurs names, pictures and grades, so you can take a screenshot. Switch it in the popup, with Alt+P, or in Settings, Privacy. You can choose names, grades and how strong the blur is.
* **Search**: press Ctrl+K (Cmd+K on a Mac) on any Canvas page. It finds your courses, the main menu pages, your bookmarks and some actions. Inside a course it also asks Canvas for that course's assignments and pages, after you type 2 letters.
* **Shortcuts** (Settings, Shortcuts). Defaults:
  * Search: Ctrl+K (Cmd+K on a Mac)
  * Privacy mode: Alt+P
  * Focus mode: Alt+F
  * Edit widgets: Alt+E
  * Back to top: off until you set one
  * Safe mode stays Alt+Shift+S, set by the browser.
  Click Change and press new keys, or Clear to turn one off. Shortcuts never fire while you type in a box or the editor, and never on quiz pages.
* **Back to top**: a button at the bottom left that shows once a page has scrolled more than 600 px. It is on by default.
* **Next due widget**: the next few things due (3 by default, up to 8), each with a live countdown such as "2d 4h", "3h 10m", "45m" or "Overdue". It can include calendar feed events.
* **Quick links widget** and **Bookmarks** (Settings, Bookmarks): your own links, either `https://` addresses or Canvas paths that start with `/`. Add, rename, move up and down, and delete in settings, or add from the widget in edit mode. Search shows them too.

## Real test results

On the final code, 2026-12-03:

* `npm test`: 431 passed, 0 failed.
* `npm run test:int`: 160 passed, 0 failed. Run twice, same result both times.
* `npm run build`: package 517.5 KB of 1024 KB, core scripts 126.3 KB of 150 KB, lazy modules 223.2 KB of 300 KB. The audit found 0 problems.

## What could break

* **Every layout rule is a guess.** How Canvas spaces its content beside the main menu, and which element scrolls, were never checked on a real Canvas. The margins, widths and paddings in `layoutRules` in `src/config/selectors.js` use `!important` and need a look on the real site first. The test page only proves the rules reach their targets.
* **Back to top reads `document.scrollingElement`.** If Canvas scrolls an inner element instead, the button never shows.
* The Help item is found with `:has()`, which needs Chrome 105 or newer (Easel already needs 121).
* Every new Stage 5 selector is `unverified` with `source: "derived"`.
* Privacy mode does not blur names inside titles (for example a to do item called "Email Ms Smith"). The list of grade elements is a starter, not complete.
* Canvas's own new dashboard widgets are not hidden. Their markup was never captured.
* Course search results come from Canvas's own search and depend on its answer.

## Known gaps

* No check on a real Canvas for any of this stage.
* The Next due test checks countdowns against a mock planner set 30 seconds ahead of real time, not a frozen clock (see decisions).
* The fixes from `docs/REVIEW_PART1.md` are for Stage 6 and were not made here, apart from keeping the new Back to top button off tool frame pages.
* The Quick links widget and the settings page each save the whole settings object, like the rest of Easel. Two pages saving at the same moment can still undo each other (review item W2).

## Decisions the builder made

* Shift alone is not a shortcut modifier. A shortcut needs Ctrl (or Cmd), Alt, or is an F key, because Shift+K just types K.
* Shortcut matching also reads the physical key, so Option+P on a Mac still matches Alt+P.
* Bookmark addresses are checked by a strict pattern: `https://` plus a host, or a path starting with `/` but not `//`, with no back slash, spaces or control characters, at most 500 characters. Unknown shortcut names are dropped with an error.
* The Help item rule is `#menu li:has(#global_nav_help_link)`, because the selector safety rules refuse `>`.
* The Exit focus mode button lives in a core file with its own shadow root, so it works even when no module loads. Escape leaves focus mode unless a page dialog already used the key.
* A layout rule may carry a media query. The slim menu only shifts the page at 768 px and wider, so phones are not pushed sideways.
* Grade blur marks go on the element that holds the text, and `aria-hidden` is only set where nothing can be focused (never on the What if inputs). The widgets get `data-privacy` only when privacy and grade blur are both on. The settings label is "Blur people and pictures".
* Shortcuts only run when Easel is on for the page (not in safe mode, not on quiz pages). A focused frame, or anything editable on the focus path, shadow roots included, blocks them.
* Removing a calendar feed now deletes its secret link before the settings entry, which is also safer.
* Search also matches a result's hint (so "BIO 10" finds the course), caps the query at 40 letters and texts at 200, and shows old courses too. Course results from Canvas come after the local results, up to 8. A link that is not on this site is rebuilt as a course assignment path; page names must match a safe pattern.
* The search and widget modules share one request queue to Canvas.
* "Open Easel settings" in search asks the service worker, because a page cannot open the settings page itself. The dialog has a Close button, and no scroll lock is used.
* The Next due browser test does not use Playwright's fake clock, because that clock only changes the page's own scripts and Easel runs in a separate content script world. The mock planner is set 30 seconds ahead of real time instead, and countdowns round down, so the text is still checked exactly.
* The Back to top module is only fetched once a page has scrolled past 600 px, by a tiny watcher in the core. It is on by default, so fetching it on every page would make short pages pay for it, and two earlier tests require pages that need nothing to ask for nothing.
* The Back to top button stays hidden on any page with a tool frame, because a New Quiz runs in one on an assignment page and its site often cannot be read. This follows review item I1. The cost is no button on any tool page.
* The whole stage reset test first failed only because stored objects come back with sorted keys. The test was wrong and now compares with sorted keys. No extension change was needed for Task 8.
* The Stage 5 Task 7 work was started by an earlier builder and saved as a WIP commit. Its code and tests were checked, kept, and each part was broken once on purpose to see its test fail.

## Commit

The last code commit before this report is `ed14808`. The hash of the commit that adds this report is given in the hand over message.
