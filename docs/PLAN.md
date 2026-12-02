# Plan: a free, light Canvas customiser (working name Easel)

Status: Phase 0, plan v2. Adds widgets, edit mode, pets, calendar feeds and other Chromium browsers (section 12). Waiting for a go from the author. No source code exists yet. Drafts live in `docs/phase0/`.

## 1. Purpose

Single purpose statement (store ready draft):
"Lets a student change how Canvas LMS looks and is organised in their own browser: themes, dark mode, a better dashboard and to do list, and a local grade calculator. Everything runs and stays on the device."

Not goals: admin tools, anything for teachers, accounts, sync servers, AI features, ads, trackers, paid tiers, anything that touches quiz content.

## 2. What I verified, and what I could not

Confirmed from public sources:
* Canvas brand variables exist with the `--ic-brand-` prefix (for example `--ic-brand-primary`) plus `--ic-link-color`. The docs describe them as hooks for custom CSS authors. Names differ a little between schools and releases.
* `chrome.storage.sync`: 8,192 bytes per item, about 100 KB total, 512 items, 120 writes per minute, 1,800 per hour.
* `chrome.userScripts`: needs Chrome 120 or later. From Chrome 138 each extension has an "Allow User Scripts" switch on its details page, off by default for new installs. When it is off, `chrome.userScripts` is undefined, so detect with try and catch around `getScripts()`. Scripts are cleared on extension update, so register them again in `onInstalled` when the reason is `update`.
* Firefox: `userScripts` is an optional only permission there. Listing both `service_worker` and `scripts` under `background` works from Firefox 121 and from Chrome 121.
* Canvas REST: Link headers must be treated as opaque, default 10 items per page, `rel="last"` can be missing, so stop when there is no `next`. Throttling uses a leaky bucket with `X-Rate-Limit-Remaining` and `X-Request-Cost`. Over the limit returns 403 (some docs say 429), so handle both. `include[]=total_scores` adds score fields and returns nothing useful when a course hides final grades. Grading period fields need `include[]=current_grading_period_scores`.
* The new student dashboard is the "Learner Dashboard". Student only roles, opt in as a feature option, generally available April 2026, but schools switch it on at different dates.
* I found no official web dark mode (the mobile apps have one), so the extension supplies it.
* `.ic-DashboardCard` and `#DashboardCard_Container` appear in public community posts.

Not confirmed, treated as unverified until you check them:
* Whether Canvas's own stylesheets actually read the `--ic-brand-*` variables, or whether colours are baked into the compiled CSS. This matters a lot (see section 3).
* `#right-side` and every other id in the selector file.
* Whether cookie authenticated API responses start with a `while(1);` prefix. I will strip it defensively.
* The exact shape of `users/self/colors`, `missing_submissions`, and the maximum `per_page` (forums say 100).
* The Learner Dashboard markup.
* Whether Chrome lets `userScripts` sit in `optional_permissions`. Tested in Phase 6.

Two corrections to the brief:
1. Minimum Chrome is 121, not 120. Chrome 120 refuses a manifest that has `background.scripts`.
2. Brand variables are best used as an input (read the school colours to seed a theme) and as a bonus output. Do not rely on overriding them alone.

## 3. Approaches considered

Theming:
* A. Override `--ic-brand-*` only. Smallest, but only works if Canvas reads them everywhere. Likely too weak.
* B. Our own 16 colour roles, one generated stylesheet driven by a mapping table of selectors, with brand variables as seed and bonus. Slightly more upkeep, but dark mode needs it anyway. **My pick.**
* C. A CSS `filter: invert()` hack. Tiny, but ruins images, breaks contrast and cannot do custom palettes. Rejected.

Code layout:
* A. Vanilla classic scripts that share one `CO` namespace, listed in the manifest. No bundler, nothing to break, easy to read. **My pick.**
* B. ES modules plus a bundler. Nicer imports, but adds a toolchain and content scripts cannot be modules in the manifest.
A tiny Node script (`tools/build.mjs`, zero dependencies, dev only) copies `src/` into `dist/chrome` and `dist/firefox`, adjusts the manifest, zips, and prints sizes. Unit tests use Node's built in `node:test`.

## 4. How it works

Load order:
1. `document_start`: tiny static `base.css`, then the engine reads one cached key (`themeCache`) and adopts a stylesheet before first paint. If a flash is ever measured, plan B mirrors the cached CSS into page `localStorage` for a synchronous read.
2. Full settings load. If they differ from the cache, the stylesheet is rebuilt and the cache refreshed.
3. `document_idle`: health check, then features, each guarded by the route, the layout detector, the settings and safe mode.
4. `storage.onChanged` rebuilds the stylesheet live, so a colour change applies with no reload.

Stylesheet injection: `document.adoptedStyleSheets` with a `<style>` element fallback (tested on Firefox in Phase 7).

Colour roles (16): bg, surface, surfaceRaised, text, textMuted, border, link, accent, onAccent, nav, onNav, header, button, onButton, danger, success.

Safe mode: one flag in `storage.local`. When on, the early script injects nothing and no feature starts. Reachable from the popup (which works even if the page looks broken), a keyboard command, and a `?easel_safe=1` URL switch. Errors in a feature disable only that feature after three failures in a minute.

Selector health check: every feature lists the elements it needs per layout (in the selector file). On the right page the check runs `querySelector` for each. Missing required element means the feature skips itself, and the popup shows "unsupported on this page, selector X not found" with a copy button that makes a short text report. Nothing is sent anywhere.

Custom domains:
1. Settings: you type your school host, I validate it as a plain hostname.
2. On your click only, `permissions.request` for that one origin (declared as `optional_host_permissions` `https://*/*`, so nothing runs anywhere until you grant a specific host).
3. The background registers a content script for that host with `scripting.registerContentScripts`.
4. The content script confirms the page is really Canvas (feature detection) and otherwise does nothing.
5. `permissions.onRemoved` unregisters the script and removes the host from settings. On every startup the background reconciles granted permissions with registered scripts.

Canvas API client (`api/canvasApi.js`): one request at a time through a queue. `Accept: application/json+canvas-string-ids` so large ids survive. Follow `Link` `next` only when it stays on the same origin. Small delay between calls. Read `X-Rate-Limit-Remaining` and slow down when low. On 403 or 429 back off with jitter, honour `Retry-After`, give up after 3 tries. Responses cached in `storage.session` with short lifetimes. Only GET requests, so there are no CSRF tokens and nothing to store.

Grades: hidden grades show as "Hidden", never 0 percent. Only student enrollments count. If a course has grading periods, show the current period unless you choose "all periods". Phase 4 compares our numbers to what Canvas shows, row by row, on your account.

## 5. Storage and settings

* `storage.local` (default home for everything): settings, themes, profiles, notes, to do state, bookmarks, theme cache, backups, health results.
* `storage.sync`: off by default. If you turn on "sync across my devices", only settings and themes go there, one key per theme, writes debounced, with an automatic fallback to local if a quota error appears. Grades, notes and images never go to sync.
* `storage.session`: API cache.
* IndexedDB: background images (compressed to WebP) and downloaded font files.
* Settings carry `schemaVersion`. Migrations are small ordered functions, run once, with an automatic backup first (last 3 kept). Unknown keys are preserved.
* Export is one JSON file. Import is validated against the schema, shows a summary of what will change, and backs up first. Every setting has its own reset.
* Shared theme files hold data only: colours must match strict hex, rgb or hsl patterns, images must be https or local, and no CSS text. Custom CSS lives in its own editor and is exported separately with a warning, so a theme someone sends you cannot leak data.
* Notes use a small safe Markdown renderer that escapes HTML first and allows only http and https links.

## 6. Academic integrity and safety rules (enforced in code, not just policy)

* Routes marked `neverTouch` (quiz taking pages) get no scripts, no theme and no custom CSS by default. A later opt in may allow the plain colour theme only. Never any DOM feature.
* No reading or changing quiz questions or answers, nothing that hides content, nothing for proctoring or lockdown tools.
* Custom JavaScript is off by default and off on quiz pages, runs only through `chrome.userScripts`, never fetches or evaluates remote code.
* No analytics, no remote code, no tokens (cookie session only), grade data stays on the device.
* Network calls: Canvas itself (same origin), and font files only if you pick a Google font.

Fonts: when you pick a Google font, the extension asks for permission to two font hosts, downloads the font file once, stores it, and loads it with the `FontFace` API from the stored bytes, so it works offline and school content security rules cannot block it. Background image by URL may be blocked by a school's rules, so the upload route (stored locally) is the main one.

## 7. Folder tree (names avoid hyphens on purpose)

```
canvas-organiser/
  LICENSE            MIT (already present)
  README.md  PRIVACY.md
  docs/
    PLAN.md  PERMISSIONS.md  STORE_LISTING.md  TEST_CHECKLIST.md
    phase0/          manifest.draft.json  selectors.draft.js  probe.js
  tools/
    build.mjs        copy, adjust manifest per browser, zip, print sizes
  tests/
    unit/            colour math, migrations, grade maths, fuzzy search (node:test)
    fixtures/        saved Canvas style pages (names and grades scrubbed)
    mockCanvas/      tiny local server for API behaviour and rate limits
  src/
    manifest.json
    css/base.css
    config/
      selectors.js   ONE file for every selector, route, brand variable and paint rule
      schema.js      defaults, validators, migrations
    core/
      ns.js  storage.js  route.js  tokens.js  themes.js
      injector.js  safeMode.js  health.js  boot.js
    api/canvasApi.js
    features/
      layout.js  dashboard.js  todo.js  grades.js  search.js  privacy.js
    widgets/         loaded only when used (section 12)
      overlay.js  editMode.js  registry.js  pets.js
      types/  clock.js  countdown.js  notes.js  timer.js  todoView.js  gradesView.js
              quickLinks.js  agenda.js  rings.js  image.js
    integrations/    off by default, each one opt in (section 12)
      icsFeeds.js    calendar feeds: Google Classroom, Google Calendar, Outlook, others
    background/serviceWorker.js    domains, userScripts registration, commands
    popup/        popup.html  popup.js  popup.css
    options/      options.html  options.js  options.css
                  editors.js  stockThemes.json  gpaScales.json
    icons/
```

## 8. Size budget (estimates, measured every phase)

* Hard limits: package under 1 MB, core scripts under 150 KB, vanilla JS, no frameworks.
* Planned: core about 35 KB, API client 8 KB, dashboard and to do about 40 KB, grades 25 KB, search 8 KB, options and editors about 70 KB, popup 8 KB, stock themes 20 KB, icons about 20 KB. Roughly 250 to 300 KB in total.

## 9. Phases, done criteria, how I test

0. This plan. You approve or change it.
1. Core engine. Done: a colour change applies live, no flash, works on your custom domain, survives reload.
2. Themes and dark mode. Done: dark mode on dashboard, course, assignment, grades and inbox, including iframes.
3. Dashboard. Done: cards, notes, to do list on classic and new layouts, or degrade cleanly.
3B. Widgets, edit mode and pets (new). Done: add, move, resize and remove widgets in edit mode, a pet walks around, layouts are saved per profile, nothing shows on quiz pages.
   Phase 2 done (2026-12-02): widgets, edit mode and the cat are built, see docs/PHASE2_REPORT.md.
4. Grades and API. Done: numbers match Canvas, pagination and rate limits handled.
4B. Calendar feeds (new). Done: a Google Classroom or Google Calendar feed shows its due dates in the to do list and agenda widget, with the network log showing exactly what was fetched.
5. Layout and navigation.
6. Power tools, including the userScripts setup flow.
7. Hardening: test checklist, size audit, accessibility pass, Chromium browser notes, Firefox build, store text, README.

What I can test here: Chromium with the extension loaded against local fixture pages served on a fake `*.instructure.com` host, a mock Canvas API (pagination, 403 throttling, hidden grades, multiple enrollments), and unit tests. What only you can confirm: real Canvas markup, real grades, your school domain, the browser permission prompt, the Chrome 138 userScripts switch, and Firefox on real hardware.

## 10. Permissions and why (Web Store draft)

* `storage`: saves your settings, themes and notes on your device.
* `scripting`: registers the content script for the school domain you add.
* `optional_permissions: userScripts`: only if you turn on the custom JavaScript editor.
* `optional_host_permissions: https://*/*`: lets you grant access to your own school domain, one host at a time, plus two font hosts if you pick a Google font. Nothing runs on any site until you grant that host.
* Content script match `https://*.instructure.com/*`: the default Canvas hosts.
* Not requested: tabs, history, cookies, webRequest, identity, downloads, notifications, alarms, clipboard, geolocation.

## 11. Decisions so far

Author accepted every default: name Easel, `*.instructure.com` works automatically, local storage with optional sync, quiz pages skipped completely, fonts downloaded once on pick, dev tooling in Node.
Author uses Chrome today and may move to another Chromium browser. Author wants calendar and Google Classroom sync, deep customisation, widgets, pets and an edit mode.

## 12. Plan v2 additions

### Other Chromium browsers
Use only standard Chromium MV3 APIs, so one build runs in Chrome, Edge, Brave, Vivaldi, Opera and Arc. `storage.sync` follows each browser's own account sync, and not every browser carries extension data, so sync is a bonus and the export file is the dependable backup. The userScripts switch lives on each browser's own extensions page (for example `brave://extensions`). I can only test Chromium here, so each browser gets a short checklist for you in Phase 7.

### How to run the probe (about 3 minutes)
1. Log in to your Canvas and open the page (start with the dashboard).
2. Press Ctrl+Shift+J (Windows or Linux) or Cmd+Option+J (Mac). The Console opens.
3. Type `allow pasting` and press Enter. Chrome asks for this on purpose, so strangers cannot trick you into pasting code. Only paste code you trust, and you can read this file first.
4. Open `docs/phase0/probeAll.js`, copy the whole file, paste it into the Console, press Enter.
5. Wait a few seconds for "DONE", then paste (Ctrl+V) into the chat. Repeat on a course page and the grades page.
The report holds the page type, which selectors exist, the brand colour values, and API field names. It does not hold your name, grades, course ids or school address.

### Calendar feeds, including Google Classroom (recommended approach)
* Google Classroom puts assignment due dates on a Google Calendar. Google Calendar gives each calendar a private iCal link. You paste that link into Easel and it reads the due dates. The same module works with Outlook, Apple, school calendars and any other iCal link.
* No Google sign in, no Google Cloud project, no tokens, works in every Chromium browser. It gives due dates and titles, not grades or turned in status.
* Each feed host needs your permission once (an optional host permission, requested on your click). The private link is stored on your device only.
* Optional later: real Google sign in with the Classroom API for turned in status. It needs a Google Cloud project and consent screen that you would own, and the easy sign in route only works in Chrome, so it is not in the plan unless you ask.
* New rule: network calls happen only for things you switch on (fonts, calendar feeds). A "Network log" page in settings lists every outside request, with time and host, so the privacy claim stays checkable.

### Widgets, edit mode and pets
* One overlay layer: a fixed full window container that ignores the mouse except on widgets. It does not depend on Canvas markup, so it works on the classic and the new dashboard. If Canvas changes, the widgets still work.
* A widget is plain data: id, type, position, size, settings. Built in types: clock, countdown (deadlines, exams), notes, focus timer, to do view, grades view, quick links and bookmarks, agenda (from feeds), progress rings, image or GIF frame, pet.
* Packs: a JSON file can bundle widgets, themes and layouts for sharing. Packs hold data only, never code, so importing one cannot run anything. Advanced users who want new widget types write them in the custom JavaScript editor (Phase 6), at their own risk.
* Edit mode: a pencil button toggles it. A grid appears, widgets can be dragged, resized, duplicated and deleted, an add palette lists every type, and a side panel edits the selected widget (colours, fonts, opacity, size). Layouts are saved per profile and per course. Escape or the pencil leaves edit mode.
* Stretch goal, later: pick any element on the page and restyle it. Stored as an override that the health check watches for staleness.
* Pets: original simple art made for this project (a cat, a dog, a blob and a bird to start), drawn as SVG and CSS. They idle, walk along the bottom of the window, sleep, follow the cursor if you choose, and react when clicked. Size, speed and name are settings. You can load your own sprite sheet (stored locally, your copyright responsibility). Pets use one capped animation loop, pause when the tab is hidden or idle, honour reduced motion, and never appear on quiz pages.
* "Libraries": I read this as a library of themes and widgets (bundled stock items plus importable packs). If you meant JavaScript libraries such as React or Chart.js, that breaks the no frameworks rule, so I would write the few charts needed in plain SVG.

### Budgets with the new scope
* Always loaded core stays under 150 KB. Widgets, edit mode, pets and calendar feeds are lazy modules loaded only when switched on, planned at about 60 to 90 KB together. Whole package still targets well under 1 MB.

### Questions still open
1. Which extension did you mean by "that one" with widgets, pets and edit mode? A name or a screenshot is enough. I only take feature ideas from it, never code or art.
2. Are calendar feeds (above) the right way to do Google Classroom, or do you want real Google sign in?
3. Which other services is "other stuff"? (Google Calendar, Outlook, Notion, Todoist, something else?)

## 13. Probe results, dashboard page, 2026-12-01 (the author's own dashboard, which is the new layout)

I first assumed this was the classic layout. The author says it was the new one. That also explains why the old container ids are missing, and it means the course cards (`.ic-DashboardCard`) still exist in the new layout.

Selectors on the dashboard:
* Found: `body`, `#application`, `#header.ic-app-header`, the logo container, `#content`, `#right-side`, and 12 course cards each with `.ic-DashboardCard__header_hero` and `.ic-DashboardCard__header-title`.
* Not found: `#DashboardCard_Container` and `#dashboard_header_container`. Both now count as missing, so the dashboard is detected by the cards and the card list is found as the parent of the first card. This is exactly why every selector needed checking.
* Not checkable here (they belong to other pages): `#left-side`, `#grades_summary`, the rich text editor. `#footer` returned 0 on the dashboard.

Brand variables: all seven names exist on this Canvas. Values come back in mixed case, so they are normalised before use.

API on this Canvas:
* No `while(1);` prefix. I still strip it, because it costs one line.
* Rate limit bucket starts at 700 and each of these calls cost about 0.05 to 0.16, so there is plenty of room. Header values are decimal strings and must be parsed as numbers.
* `Link` headers include `current`, `next`, `first` and `last`. Still stop when `next` is absent.
* `users/self/colors` returns an object with a `custom_colors` key.
* Course objects already carry `course_color`, `friendly_name` (likely the nickname), `hide_final_grades`, `workflow_state` and `enrollments`.
* With `include[]=total_scores`, each enrollment carries `computed_current_score`, `computed_final_score`, `computed_current_grade`, `computed_final_grade` and `computed_current_letter_grade`. So grades on cards need just one paginated call to `/courses`, with no per course calls.

Still to check: a course page, the grades page, and a markup outline of the dashboard (to learn whether this is the classic or the new layout).

## 14. Round 2: the new dashboard layout

Needed from the author, on the new layout:
1. Run `docs/phase0/probeAll.js` again (same steps as section 12). It shows which of the classic selectors still exist in the new layout.
2. Run `docs/phase0/outline.js` the same way. It copies a text sketch of the page structure: tag names, ids, class names, `data-testid` and `role` only. No text, links, images or aria labels, and long digit runs are replaced with N. Tested in Chromium against a page full of fake private data with no leaks.
3. Optional screenshots of the whole dashboard, with names and grades covered if the author wants. They show widget shapes and order, which the outline cannot.

Why: the new layout is React based, so many class names will be generated and unstable. `data-testid`, `role` and heading structure are better hooks, and the widget overlay (section 12) does not need Canvas markup at all.

### Round 2 results (received): assignment page, not the dashboard
Both probes were run on an assignment page. Useful for Phase 2, but the new dashboard is still unseen.
* Verified there: `#left-side`, `#wrapper`, `#main`, `#content-wrapper`, `#content` (role main), `#right-side-wrapper`, `#right-side`, `#section-tabs`, `#breadcrumbs`, `#courseMenuToggle`, `#mobile-header`, the global nav list `#menu`, with items like `#global_nav_dashboard_link`.
* `#footer` is missing on both pages, so it counts as gone.
* The assignment view is React (the "assignments 2" student view). Its class names look like `css-<hash>-view--flex`. The hash changes between builds, but the component part after it (`view--flex`, `baseButton`, `heading`) looks stable. `data-testid` values (for example `assignments-2-student-view`) are the best hooks. Phase 2 will test selectors that match on the stable suffix, and a fallback for React areas that does not need class names.
* Trays and popups mount in `#react-router-portals` and `#StudentTray__Container`, so dark mode must reach them. Two hidden helper frames (`#post_message_forwarding`, `#instructure_ajax_error_result`) are never touched.
* Brand variables and API behaviour matched round 1 exactly.

Still needed: run `outline.js` on the NEW dashboard (the home page), then probeAll again there, and later on the grades page.

### Correction after round 2
Round 1 already covered the new dashboard, so `probeAll.js` does not need repeating there. The outline that arrived was from an assignment page, not the home page. Still needed: `outline.js` on the home page (the address has nothing after the school domain). The classic layout is not something the author can show us, so classic support stays in the plan as untested and must degrade cleanly.

### Round 3 results: grades page
`#grades_summary` exists, so the grades page route and table are verified. All frame selectors, brand variables and API behaviour matched the earlier rounds. `#footer` is now missing on three page types, so it is treated as gone. React areas such as the assignment view do not appear here, as expected.

Still needed: `outline.js` on the dashboard home page, and `probeAll.js` on a page with a text editor (a discussion reply box, never a quiz page).

### Round 4: new dashboard outline, and a course page
* The home page is the new dashboard. Its hooks: `h1[data-testid=dashboard-heading]`, a button `[data-testid=switch-to-old-dashboard-button]`, a tab strip `[data-testid=dashboard-tabs]` with tabs `#tab-dashboard` and `#tab-courses`, panels `#dashboard` and `#courses` (role tabpanel), and `[data-testid=courses-tab-content]`. The old `.ic-DashboardCard` cards were not on it.
* The Dashboard panel was empty in the capture and the Courses panel was filled. So the Courses tab was probably open, and panels likely render only while active.
* The new dashboard has a "switch to old dashboard" button, so the old layout still exists as a toggle. That means round 1 (12 `.ic-DashboardCard`, no container ids) was most likely the OLD dashboard. This reverses my correction after round 2. It stays unconfirmed until we capture the new dashboard with its Dashboard tab open.
* Both layouts need support, and detection is by feature: `dashTabs` means the new one, `dashCard` means cards.
* The first probe paste came from a course page that matches none of my routes and had no editor, so it adds nothing new. The probe now also prints a masked address shape (ids hidden, cut after three parts).
* The outline tool stopped at depth 14, which cut the tab content off. It now goes to depth 30 and folds generated class hashes (`css-1yv5rps-view` becomes `css*-view`).

Needed next: on the new dashboard with the Dashboard tab open and loaded, run `outline.js` and `probeAll.js`. Screenshots of both tabs would settle the layout question fastest. Also a page with a visible text editor.

## 15. Plan v3: new dashboard only, widgets first

Author decision: only the new dashboard matters. The old dashboard is out of scope. If the extension ever meets it, features skip cleanly instead of breaking.

What changes:
* Course cards become our own widget, drawn from the API. One call to `/api/v1/courses` already returns colour, nickname, grades and the hidden grades flag. So they do not depend on Canvas card markup at all.
* Canvas's own dashboard widgets are left alone by default. Hiding or restyling them uses `data-testid` hooks and arrives with dark mode. The Dashboard tab outline is now optional.
* The widget overlay (a fixed layer that ignores the mouse except on widgets) does not need any Canvas markup, so it works on every page.

New phase order (each phase still ends with a stop, a size report and a test list):
0. Plan
1. Core engine: colour roles, injector, storage, settings, safe mode, selector health check, custom domains
2. Widgets: overlay, widget registry, edit mode, a thin API client, first widgets (clock, notes, course cards, to do, countdown) and one pet
3. Themes and dark mode
4. Grade tools: GPA scales, what if, target grade, trend
4B. Calendar feeds, including Google Classroom
5. Layout and navigation
6. Power tools, including userScripts
7. Hardening, Chromium browser checks, Firefox build, store text
