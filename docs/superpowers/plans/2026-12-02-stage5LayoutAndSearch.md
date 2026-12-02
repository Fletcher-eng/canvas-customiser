# Stage 5: Layout, Navigation, Search and Privacy Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task by task. The author wants the build done by an Opus model. Steps use checkbox syntax (`* [ ]`) for tracking.

**Goal:** A minimal sidebar, hide logo and clutter switches, focus mode, compact mode, search with Ctrl or Cmd plus K (fuzzy, courses, navigation, bookmarks, and the current course's assignments and pages), rebindable shortcuts, a back to top button, deadline countdowns, bookmarks, and a privacy mode that blurs names and grades for screenshots.

**Architecture:** Layout and privacy are pure CSS decisions added to the existing stylesheet generator, so they apply at first paint and need no extra scripts. One tiny core listener matches shortcuts and loads the lazy `search` module on first use. Search scoring, key combo parsing and source collection are pure functions with unit tests.

**Tech Stack:** Unchanged. Zero npm dependencies. Playwright for browser tests.

**Spec:** `docs/PLAN.md`, feature E in the brief (items 13 to 15). Read `docs/PHASE3A_REPORT.md`, `docs/PHASE3B_REPORT.md` and `docs/PHASE4_REPORT.md` first; their reports win over their plans where they differ.

## Global Constraints

Earlier plans still apply. Changed or new:

* Core scripts under 150 KB, all lazy modules together under 300 KB (raise the limit in `tools/build.mjs` if needed and say so), package under 1 MB.
* Settings schema moves to version 6 through a real migration. Older settings and exports must still import.
* Every Canvas selector stays in `src/config/selectors.js`, new ones `unverified` with `source: "derived"`. A `missing` element must never be referenced.
* Layout rules only hide, move, resize or recolour. They never delete DOM nodes or change links, forms, quiz pages or content.
* Search never sends text anywhere except Canvas's own API on the same origin, only for the current course, debounced 300 ms, one request at a time, and only after the author has typed at least 2 characters. Results are shown with `textContent`. Bookmark URLs are `https` URLs or paths starting with `/`, at most 500 characters.
* Shortcuts never fire while focus is in an input, textarea, select, contenteditable element or an iframe, and never on quiz taking pages (nothing runs there at all).
* Privacy mode must be reachable even when the page looks broken (popup switch and shortcut).
* Everything animated honours `prefers-reduced-motion`.
* No em or en dashes anywhere. Avoid hyphens in prose and UI text. camelCase file names.
* Commit after every task. Follow harness attribution rules. Branch `claude/upbeat-fermat-3rie3e`. Push after Tasks 3, 6 and 9.

## Review Focus

1. Layout CSS that makes Canvas unusable: hiding the only way to navigate (focus mode with no way back), content pushed off screen, a hidden element the page needs to scroll. Focus mode must always show a small, labelled, keyboard reachable "Exit focus mode" control and `Escape` must exit it; the popup and shortcut always work. (Tasks 2, 8)
2. Shortcut conflicts and traps: Ctrl or Cmd plus K typed in the rich text editor, comment boxes and search fields must not open search; two actions bound to the same combo; an empty binding disabling an action; modifier only combos; a layout where the Cmd key is the Meta key; key repeat; IME composition. (Tasks 1, 4)
3. Privacy mode leaks: names in the global nav, avatars, grade numbers in the grades page, course cards widget badges, GPA and what if values, to do titles that include a person's name are not covered by default (say so). Widgets render inside shadow roots, so page CSS cannot reach them. Blur must also hide the value from screen readers when `aria-hidden` is safe, and must not blur everything by accident. (Task 3)
4. Search safety and load: typing fast must not queue requests, an HTML login page in place of JSON, 403 throttling, results with `<script>` or huge titles, a course id taken from the URL (digits only), pages that are not in a course, and the dialog under a page with a strict CSP. (Tasks 5, 6)
5. Focus and accessibility of the dialog: focus trap, `Escape`, return focus to the opener, `aria` combobox roles, a visible active result, no scroll lock bugs, reduced motion. (Task 6)

## Facts from earlier stages (use them)

* Verified elements on the author's Canvas: `#header.ic-app-header`, `#menu.ic-app-header__menu-list`, `.ic-app-header__logomark-container`, `#global_nav_help_link`, `#global_nav_dashboard_link`, `#global_nav_courses_link`, `#global_nav_profile_link`, `#left-side`, `#section-tabs`, `#right-side`, `#right-side-wrapper`, `#content`, `#wrapper.ic-Layout-wrapper`, `#main.ic-Layout-columns`, `#breadcrumbs`, `#courseMenuToggle`, `#mobile-header`. Canvas marks personal information with the class `fs-exclude` (seen on the avatar). The new dashboard's own widget markup was never captured, so hiding Canvas's own dashboard widgets is **not** in this stage.
* The widget overlay uses a shadow root; `data-co-state`, `data-co-dark`, the `co:teardown` and `co:resume` events, `CO.lazyLoad`, the lazy `MODULES` table, `CO.themes.cssFor`, the page `localStorage` mirror, options page patterns, the popup, and `CO.api.getClient()` exist. `CO.wutil.newId` makes ids.
* Canvas's own layout CSS is unknown to us: how much margin the content has beside the global nav, and which element holds the scroll, are **not verified**. Write the layout rules defensively (use `!important` margins and widths on `#wrapper`, `#main`, `#content-wrapper`) and say in the report which rules are guesses.

## File Map

```
src/config/schema.js            (modify) version 6
src/config/selectors.js         (modify) layout elements and rules
src/core/keys.js                combo parse, format, match
src/core/shortcuts.js           the single keydown listener (core)
src/core/themes.js              (modify) layout and privacy css
src/search/score.js             fuzzy scoring and highlighting data
src/search/sources.js           source collectors
src/search/ui.js                the dialog
src/search/boot.js              lazy module "search" entry
src/layout/backToTop.js         button (lazy module "layout")
src/widgets/types/nextDue.js bookmarks.js
src/background/lazy.js          (modify) modules "search" and "layout"
src/options/* src/popup/*       (modify) Layout, Privacy, Shortcuts, Bookmarks
tests/... docs/PHASE5_REPORT.md
```

## Shared Types

```
Settings v6 adds:
  layout:    { minimalNav: false, hideLogo: false, hideHelp: false, hideRightSide: false,
               hideBreadcrumbs: false, focusMode: false, compact: false, backToTop: true }
  privacy:   { enabled: false, blurNames: true, blurGrades: true, blurAmount: 6 (2..14) }
  shortcuts: { search: "Mod+K", privacy: "Alt+P", focus: "Alt+F", edit: "Alt+E", top: "" }   // "" turns one off
  bookmarks: [{ id: /^[a-z0-9]{8}$/, title: 1..60 chars, url: https URL or path starting "/" (max 500) }]   // max 50
Combo = { ctrlOrMeta: boolean, alt: boolean, shift: boolean, key: string }   // "Mod" means Ctrl on Windows and Linux, Cmd on Mac
Attributes: documentElement data-co-layout="minimalNav focus compact ..." (space separated names), data-co-privacy="1".
Widgets host gets data-privacy="1" while privacy is on.
SearchItem = { kind: "course"|"nav"|"page"|"assignment"|"bookmark"|"action", title: string, hint: string, path: string }
```

---

### Task 1: Schema version 6 and key combos

**Files:** Create `src/core/keys.js`. Modify `src/config/schema.js`. Test: `tests/unit/keys.test.js`, `tests/unit/schema.test.js` (extend).

**Interfaces:** `CO.keys.parse(text: string): Combo | null` (`"Mod+Shift+K"`, case insensitive, parts split on `+`, exactly one non modifier key, which is one letter, digit, `F1` to `F12`, or one of `/`, `.`, `,`, `;`, `[`, `]`, `Escape`, `Enter`, `Space`; modifier only combos and combos with no modifier at all return null, except `F1` to `F12`), `CO.keys.format(combo, isMac: boolean): string` (display text such as `Ctrl+K` or `Cmd+K`), `CO.keys.normalise(text): string` (canonical stored form, `""` for empty), `CO.keys.matches(combo, event: { key, ctrlKey, metaKey, altKey, shiftKey, repeat, isComposing }, isMac: boolean): boolean` (false on `repeat` and `isComposing`, compares `key` case insensitively, requires the exact modifier set, `Mod` is `metaKey` on Mac and `ctrlKey` elsewhere), `CO.keys.conflicts(shortcuts): string[][]` groups of action names bound to the same normalised combo. Schema version 6 with a real migration; `validate` normalises shortcuts (an unparsable one falls back to the default with an error, `""` is kept), drops duplicate bookmark ids, validates bookmark URLs (`https://` or leading `/`, no `javascript:` or `data:` or whitespace, at most 500 characters) and titles, clamps `blurAmount`.

* [ ] **Step 1: Write failing tests** for every rule above, including `"Mod+K"` on mac needs `metaKey` and not `ctrlKey`; `Alt+P` does not match `Alt+Shift+P`; `repeat: true` never matches; a combo `"K"` alone is rejected; `"F2"` alone is accepted; two actions with `"Mod+K"` are reported by `conflicts` (Review Focus 2); v5 migrates to v6 keeping data; a bookmark with `javascript:alert(1)` is dropped with the error `bookmarks[i]`.
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.**
* [ ] **Step 4: Run `npm test` and `npm run test:int`; confirm PASS.**
* [ ] **Step 5: Commit** `Add settings version 6, key combos and bookmarks validation`.

### Task 2: Layout rules in the stylesheet

**Files:** Modify `src/config/selectors.js`, `src/core/themes.js`, `src/core/injector.js`, `src/options/*`, `src/popup/*`. Test: `tests/unit/themes.test.js` (extend), `tests/integration/layout.test.js`.

**Interfaces:** New derived elements in the selectors config: `helpNavItem` as `#menu li:has(> #global_nav_help_link)`, `navLabels` as `#menu .menu-item__text`, `headerLogo` (reuse `globalNavLogo`), `courseNav` and `rightSideWrap` and `breadcrumbs` (exist). A new `layoutRules` list in the config, each rule `{ flag, targets: [elementKeys], css: "<declarations>" }`, so the css text lives in the config file and the generator only joins them:
* `minimalNav`: hide `navLabels`, shrink the nav column (width 56px for `#header.ic-app-header`) and set the wrapper margin and padding left to match (guess; mark unverified).
* `hideLogo`: `display:none` on `globalNavLogo`.
* `hideHelp`: `display:none` on `helpNavItem`.
* `hideRightSide`: `display:none` on `rightSideWrap`, and let `#not_right_side` take the width.
* `hideBreadcrumbs`: `display:none` on `breadcrumbs`.
* `focusMode`: hide `globalNav`, `mobileHeader`, `courseNav`, `rightSideWrap`, `breadcrumbs`, remove the wrapper margins and padding, centre `#content` with a `max-width` of 900px and 24px side padding.
* `compact`: reduce `#content` padding to 12px, table cell padding to 4px 8px, and base line height to 1.35 on the content targets.
`cssFor` appends the rules for every enabled flag, sets `data-co-layout` on `documentElement` from the injector (a space separated list of the enabled flag names), and the generated css is included in the page `localStorage` mirror like all other css. Focus mode always renders a fixed small button `Exit focus mode` (in the widgets overlay shadow root when the widgets module runs, else a minimal element created by the injector inside a shadow root on `documentElement`) and `Escape` exits it (Review Focus 1). Options page: a "Layout" section with one switch per flag. Popup: switches for focus mode and compact mode.

* [ ] **Step 1: Write failing tests.** Unit: each flag adds exactly its rules and nothing else; all targets exist and none is `missing`; with all flags off the css is identical to Stage 4 output. Integration: with a fixture shaped like Canvas, `hideLogo` makes the logo `display:none`; `minimalNav` hides the labels and narrows the nav; `focusMode` hides the nav and sidebars, centres `#content` at most 900px wide, shows `Exit focus mode`, and `Escape` or clicking it clears `layout.focusMode` in settings and restores everything; the popup toggle works with the page looking normal; `compact` reduces content padding; no layout flag changes anything on a quiz take path.
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.**
* [ ] **Step 4: Run `npm test` and `npm run test:int`; confirm PASS.**
* [ ] **Step 5: Commit** `Add layout modes: minimal nav, hide items, focus and compact`.

### Task 3: Privacy mode

**Files:** Modify `src/config/selectors.js`, `src/core/themes.js`, `src/core/injector.js`, `src/widgets/styles.js`, widget types (`courseCards`, `gpa`, `whatIf`, `gradeTrend`, `todo`), `src/options/*`, `src/popup/*`. Test: `tests/unit/themes.test.js` (extend), `tests/integration/privacy.test.js`.

**Interfaces:** New derived elements `privateNames` (`.fs-exclude`, plus `#global_nav_profile_link .menu-item-icon-container, .ic-avatar`) and `privateGrades` (`#grades_summary .grade, #grades_summary .score_holder, .student_assignment .assignment_score`, a starter list). When `privacy.enabled`, `cssFor` emits `filter:blur(<n>px) !important` and `user-select:none` for the selected groups (`blurNames` and `blurGrades`) and the injector sets `data-co-privacy="1"`. In widgets, every grade or percentage text node is wrapped in an element with `data-co-private="grade"`, and the shadow root styles use `:host([data-privacy]) [data-co-private]{filter:blur(var(--co-blur,6px))}`; `boot.js` sets or removes `data-privacy` on the host from settings. Toggled from options, the popup, and the dock (a "Privacy mode" button), and by the `privacy` shortcut (Task 4). A visible small note appears in the dock while it is on ("Privacy mode on") so the author never forgets it. Names inside to do titles are not covered, and the options text says so (Review Focus 3).

* [ ] **Step 1: Write failing tests.** Unit: privacy css contains the blur for names and grades only when each flag is on and nothing when `enabled` is false. Integration: with privacy on, `.fs-exclude` elements and the grades fixture cells have computed `filter` containing `blur`; the course cards badge and the GPA value inside the shadow root are blurred, the course names are not; turning it off removes every blur; `blurAmount` changes the radius; the dock shows the note; the popup switch works.
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.**
* [ ] **Step 4: Run `npm test` and `npm run test:int`; confirm PASS.**
* [ ] **Step 5: Commit** `Add privacy mode`, then push the branch.

### Task 4: Shortcuts: listener and rebinding

**Files:** Create `src/core/shortcuts.js`. Modify the manifest content script list, `src/core/boot.js`, `src/options/*`. Test: `tests/integration/shortcuts.test.js`.

**Interfaces:** `shortcuts.js` (a core content script at `document_idle`) registers one `keydown` listener on `document` (capture phase). It ignores events from inputs, textareas, selects, `contenteditable` elements and anything inside an iframe, and ignores `repeat`. When an event matches a configured combo it calls `preventDefault`, and runs the action: `search` loads the lazy `search` module then calls `CO.search.open()`; `privacy` flips `privacy.enabled`; `focus` flips `layout.focusMode`; `edit` calls `CO.widgets.edit.toggle()` if the widgets module is loaded, else loads it first; `top` scrolls to the top. Settings are read once and refreshed on `storage.onChanged`. Options page "Shortcuts" section: one row per action with a read only text box showing the current combo (with `Cmd` on Mac), a "Change" button that listens for the next key combo (requires one modifier, ignores bare modifiers), a "Clear" button, a message listing conflicts from `CO.keys.conflicts`, a "Reset shortcuts" button.

* [ ] **Step 1: Write failing integration tests.** Pressing the combo for `focus` toggles focus mode; the same key typed inside an `<input>`, a `<textarea>`, a `contenteditable` div and an iframe does nothing; changing a binding in options takes effect in an open tab without reload; clearing disables it; two actions bound to the same combo are flagged and the second binding is refused; `Mod+K` in the page's own text editor fixture does not open search (Review Focus 2).
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.**
* [ ] **Step 4: Run `npm test` and `npm run test:int`; confirm PASS.**
* [ ] **Step 5: Commit** `Add shortcuts with rebinding`.

### Task 5: Fuzzy search and sources (pure)

**Files:** Create `src/search/score.js`, `src/search/sources.js`. Test: `tests/unit/searchScore.test.js`, `tests/unit/searchSources.test.js`.

**Interfaces:**
* `CO.search.score(query: string, text: string): { score: number, positions: number[] } | null` subsequence match, case insensitive, ignoring surrounding spaces; null when any query character is missing in order; higher scores for consecutive matches, matches at word starts and at the start of the text, shorter texts; deterministic. `CO.search.rank(query, items: SearchItem[], limit = 12): { item, positions }[]` filters, sorts by score then title, and returns at most `limit`; an empty query returns the first `limit` items unchanged.
* `CO.search.sources`: `fromCourses(courses[]): SearchItem[]` (title is nickname or name, hint is the course code, path `/courses/<digits>`; non numeric ids dropped), `fromLinks(anchors: { text: string, href: string }[], origin: string, kind: "nav"|"page"): SearchItem[]` (same origin only, path and search kept, fragments and `javascript:` dropped, duplicates by path removed, text cut to 80), `fromBookmarks(bookmarks): SearchItem[]`, `fromActions(settings, isMac): SearchItem[]` (items for toggling focus mode, privacy mode, dark mode, edit widgets and opening settings, each with the current shortcut as the hint), `courseIdFromPath(pathname): string | null` (digits only).

* [ ] **Step 1: Write failing tests.** `score("gpa", "GPA calculator")` beats `score("gpa", "Group project assessment")`; `score("xyz", "abc")` is null; `positions` are the matched indices; ranking is stable and capped; `fromLinks` drops `https://evil.test/x` when origin differs, drops `javascript:alert(1)`, and cuts a 500 character title; `courseIdFromPath("/courses/123/assignments/9")` is `"123"`, `("/courses/abc")` and `("/")` are null; a course with id `12x` is dropped; actions include the shortcut hint with `Cmd` on mac.
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.**
* [ ] **Step 4: Run `npm test`, confirm PASS.**
* [ ] **Step 5: Commit** `Add fuzzy search scoring and sources`.

### Task 6: The search dialog

**Files:** Create `src/search/ui.js`, `src/search/boot.js`. Modify `src/background/lazy.js`, `src/api/canvasApi.js`. Test: `tests/integration/search.test.js`.

**Interfaces:**
* `CO.api.searchCourse(courseId: string, term: string)` runs, in order and never in parallel, `/api/v1/courses/<id>/assignments?search_term=<term>&per_page=10` and `/api/v1/courses/<id>/pages?search_term=<term>&per_page=10`, returns `SearchItem[]` (assignments link to their `html_url` path, pages to `/courses/<id>/pages/<url>`), and returns `[]` on an `ApiError`.
* `CO.search.open()` and `close()`. The dialog lives in its own open shadow root host `#coSearchHost`, with an input (`role="combobox"`, `aria-expanded`, `aria-controls`, `aria-activedescendant`) and a `role="listbox"` of options. On open it collects sources: courses (cached `CO.api.courses()`), current navigation (`#section-tabs a` as `page`, `#menu a` as `nav`, read at open time), bookmarks, actions; typing ranks them live; after 300 ms of quiet and at least 2 characters, when the page has a course id, it appends the course search results (one request chain at a time, a newer keystroke cancels the older pending one). Matched characters are marked by building text nodes and `<mark>` elements. Keys: Up and Down move the active option (wrapping), Enter opens it (actions run, paths navigate with `location.assign` to a same origin URL we built, bookmarks to their URL), Escape or an outside click closes and returns focus to the previously focused element, Tab stays inside. Reduced motion removes the fade. Strict CSP safe (no inline event handler attributes).
* The `search` module lists `search/score.js`, `search/sources.js`, `search/ui.js`, `search/boot.js` and runs the dialog on `CO.search.open()`.

* [ ] **Step 1: Write failing integration tests** on the Canvas shaped fixture and mock API: the shortcut opens the dialog with focus in the input; typing `gra` ranks "Grades" first among the fixture's course navigation; Enter navigates to its path; courses from the mock API appear; with a course path, typing `essay` triggers exactly one assignments request and one pages request after the debounce, never overlapping (`maxInFlight` 1), and fast typing of six characters sends at most one chain (Review Focus 4); a result title containing `<img onerror>` stays text; an HTML login page for the API gives local results only and no error banner; Escape closes and focus returns to the opener; Tab cycles inside; a bookmark appears and opens its URL; no request is made when the page has no course id; the dialog works on a page served with a strict CSP.
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.**
* [ ] **Step 4: Run `npm test` and `npm run test:int`; confirm PASS.**
* [ ] **Step 5: Commit** `Add the search dialog`, then push the branch.

### Task 7: Back to top, deadline countdown and bookmarks widgets

**Files:** Create `src/layout/backToTop.js`, `src/widgets/types/nextDue.js`, `src/widgets/types/bookmarks.js`. Modify `src/background/lazy.js`, `src/core/boot.js`, `src/options/*`. Test: `tests/integration/layoutWidgets.test.js`.

**Interfaces:**
* Lazy module `layout` (`layout/backToTop.js`): a fixed bottom left button "Back to top" inside a shadow root on `documentElement`, shown after the page scrolled more than 600 px (uses `document.scrollingElement`, `passive` scroll listener throttled to 100 ms), clicking scrolls to the top (`behavior: "smooth"` unless reduced motion), keyboard reachable, label via text and `aria-label`. Loaded when `layout.backToTop` is on. Tears down on `co:teardown`.
* `nextDue` widget: label "Next due", size 280 by 200, defaults `{ items: 3, showFeeds: true }`, fields `items` (number 1 to 8), `showFeeds` (checkbox). Lists the next items from planner (and feed events when on) each with a live countdown ("2d 4h", "3h 10m", "45m", "Overdue"), urgency colour plus text, ticking every minute while visible. Same error and retry states as the to do widget.
* `bookmarks` widget: label "Quick links", size 260 by 200, shows the settings bookmarks as links (https URLs open in the same tab, paths same origin), with an "Add link" row in edit mode only that validates through the Task 1 rules. Options page: a "Bookmarks" section to add, edit title, reorder with Up and Down buttons, and delete.

* [ ] **Step 1: Write failing integration tests.** The button appears after scrolling 700 px and not before, scrolling to top works, reduced motion uses instant scroll; `nextDue` shows the 3 nearest mock planner items with the right countdown text for a fixed mocked clock (use Playwright `page.clock`); the bookmarks widget lists settings bookmarks, rejects a `javascript:` URL typed in options, and reordering persists.
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.**
* [ ] **Step 4: Run `npm test` and `npm run test:int`; confirm PASS.**
* [ ] **Step 5: Commit** `Add back to top, next due and quick links`.

### Task 8: Whole stage browser checks

**Files:** Modify tests only, plus fixes.

* [ ] **Step 1: Add** a combined test that turns on minimal nav, focus mode, compact, privacy and dark mode together on the dashboard and on a course page and asserts: no `pageerror`, the dock and the `Exit focus mode` button are on screen, the search shortcut still opens the dialog, and turning everything off returns computed styles to the baseline values recorded at the start; plus a test that every setting added in this stage has a working per setting reset in options (`store.reset("layout")`, `"privacy"`, `"shortcuts"`, `"bookmarks"`).
* [ ] **Step 2: Run `npm test` and `npm run test:int` twice; fix the extension code, not the tests.**
* [ ] **Step 3: Commit** `Add whole stage layout checks`.

### Task 9: Report and final checks

**Files:** Create `docs/PHASE5_REPORT.md`. Modify `README.md` (one line).

* [ ] **Step 1: Run `npm test`, `npm run test:int` twice and `npm run build`; keep the real outputs.**
* [ ] **Step 2: Write `docs/PHASE5_REPORT.md`:** what was built and how to use each part (shortcut list with defaults, where privacy and focus are switched); real test counts and the three size numbers; what could break (every layout rule is a guess about Canvas's own CSS and needs a look on the real site, the `:has()` selector needs Chrome 105 or newer, names inside titles are not blurred, Canvas's own dashboard widgets are not hidden); known gaps; decisions the builder made; the exact commit hash. No dashes.
* [ ] **Step 3: Commit** `Add Stage 5 report`, push, and stop. Do not start the next stage.

---

## Self Review (done when writing)

* **Spec coverage:** minimal sidebar, hide logos and clutter, focus mode, compact mode (Task 2); fuzzy search with Ctrl or Cmd plus K over courses, navigation, bookmarks and the current course (Tasks 5, 6); rebindable shortcuts (Tasks 1, 4); back to top and deadline countdowns (Task 7); privacy mode that blurs names and grades (Task 3). Hiding Canvas's own new dashboard widgets is out of scope until we have their markup.
* **Type consistency:** `CO.keys.parse/format/normalise/matches/conflicts`, `CO.search.score/rank/sources/open/close`, `CO.api.searchCourse`, the settings keys, the DOM hooks and attribute names are each defined once and spelled the same later.
* **Proportion:** signatures, exact values and assertions per task; bodies left to the implementer.
