# Easel (working name)

Easel is a free, light browser extension that lets a student change how Canvas LMS looks and is organised, in their own browser. It needs no account, has no ads and does no tracking.

Easel is not affiliated with Instructure. Canvas is a trademark of Instructure.

## Features

Look

* Your own colours for all 16 colour roles, light and dark, with a contrast report
* A gallery of sixty ready made themes, most with a light and a dark version that follow your device (search, fourteen tags and a New chip, favourites, Surprise me with Undo, Remix and Share code), a library of your own themes, theme files and short theme codes (`easel1:`) to share; widget looks share as look codes (`easelLook1:`)
* Make your own theme from one colour: pick a mood (Light, Soft, Dark, Black) and a menu colour, and Easel builds a readable light and dark version; "Start from this" loads any theme into the maker
* Paste colour codes to get a readable palette
* A Customise drawer on the Canvas page (button or popup) with Easel's settings in Look, Widgets, Layout and Other tabs; it follows Canvas's dark mode, and risky settings stay in the full settings tab
* Course colours on course pages (off by default): each course's links take the colour of its dot in the Courses widget, made readable; your school's menu and logo never change
* Gradient headers, a background picture (blur, strength, tint, fit), or one of twelve patterns and eight soft washes drawn on your device from your theme colours, fonts from your computer or Google Fonts, text size, weight and line spacing

Dark mode

* Four styles (Dark, Dim, AMOLED black, Pastel dark), always on or on a schedule
* Darkens hard coded white areas and same site frames while the page runs
* Keeps the school's colours on the main menu, its logo and primary buttons (a switch in Settings, on by default)

Dashboard widgets

* Clock, Notes (simple Markdown), Countdown, Courses, To do, Agenda, GPA, What if, Grade trend
* A Focus timer: focus for 25 minutes, then a short break, and a long break after four rounds (all of it can be changed), with one dot per session done today. The time comes from a saved end time, so it stays right after a reload or a sleeping tab. An optional chime, made on the device, which sounds when you are on the tab; no notifications
* Class progress in the To do widget, including concentric rings (one ring per class, up to six)
* Edit mode to add, move and resize widgets with the mouse or keyboard
* A right rail beside the dashboard that stays in view while you scroll
* Calm by default: quiet headers, plain line icons, colour only for overdue and due today, a short fade and no loops
* Five widget looks (Calm, Minimal, Cosy, Vivid, Glass) with a live sample, and Fine tune sections for the header, surface, colour, text, To do, Clock, rail and motion; looks can be exported and imported as small files
* Widget shapes: sharp, soft, round or pill corners, and flat, outlined, raised, glass or gradient styles, for all widgets or one at a time, plus a title, hidden title and accent colour for each widget
* The widgets check their own layout on the page, make more room or fall back to floating over Canvas if they would cover it, and show what they measured in the popup's Layout check line
* To do grouped into Overdue, Today, Tomorrow, This week and Later (or by class, or not at all), as a list, cards or chips, with a preview on hover
* Class progress in the To do widget: a ring, donut, square, bar or dots per class showing done out of total for a timeframe you pick; click a class to show only its tasks; an optional streak. Off in the Calm look, on in Vivid
* Courses widget: your own name for a course ("Show as"), a picture from a file on its card, and the grade shown always, when you point at the card, or never
* A Quick setup screen once after install: a look, dark mode, a starter layout and school colours on one screen (open it again from the popup's "Set up Easel")
* An optional cat that walks along the bottom of the page

Grades and calendars

* GPA with your scale, credits and Honors or AP; What if scores and target finder; optional daily grade history
* Calendar feeds from any iCal link (for example Google Classroom) in the Agenda and To do widgets

Layout and privacy

* Slim main menu, hide the logo, Help item, right side panel or breadcrumbs, and hide Canvas's own To Do list while an Easel To do widget shows
* Focus mode (with an Exit focus mode button and Escape) and compact mode
* Privacy mode that blurs your name, picture and grades on the pages Easel knows, for screenshots (not while safe mode is on; check before you share)
* Search with Ctrl or Cmd plus K, shortcuts you can change, a Back to top button, and Next due and Quick links widgets (see `docs/PHASE5_REPORT.md`)

Power tools

* Custom CSS per page, custom JavaScript through the browser's user scripts feature (off by default, needs Chrome 135 or newer, never run in a real browser by the builder), profiles, per course looks, a master reset and a copyable health report (see `docs/PHASE6_REPORT.md`)

Safety

* Switches itself off on quiz taking pages and on course pages that hold a quiz or tool frame (New Quizzes); checked on copies of Canvas pages only
* Reads your Canvas data through your own login and never changes anything in Canvas
* Safe mode turns everything off on every page until you switch it back: popup switch, Alt+Shift+S, or `?easel_safe=1` in the address

## Install in Chrome and other Chromium browsers

Easel is built for Chrome 121 and newer. The same build should load in Edge, Brave, Vivaldi, Opera and Arc, but the automatic tests run in Chromium only.

From the source:

1. Install Node (version 22 was used here). There is nothing else to install.
2. Run `npm run build`. This makes the folder `dist/chrome`.
3. Open `chrome://extensions` (or `edge://extensions`, `brave://extensions` and so on).
4. Turn on Developer mode.
5. Click Load unpacked and pick `dist/chrome`.

From a release zip:

1. Run `node tools/build.mjs --zip`, or download `easelChrome.zip` from a release.
2. Unzip it into a folder of its own.
3. Follow steps 3 to 5 above and pick that folder.

If your Canvas address does not end in `instructure.com`, open Easel's settings, add it under School domains and allow it when the browser asks.

## Firefox

`node tools/build.mjs --firefox` writes `dist/firefox`, and `--zip` also writes `dist/easelFirefox.zip`. The Firefox build is only checked statically here: its manifest and files are checked by the build, but **it has never been run in Firefox**, because Firefox is not installed on the build machine. The Firefox build adds `background.scripts` from the `DEPS` list in the service worker; the Chrome manifest leaves that key out, because Chrome warns about it. See `docs/FIREFOX.md` for what was checked and what may not work.

To try it: open `about:debugging`, This Firefox, the button "Load Temporary Add-on" (that is Firefox's own label), and pick `dist/firefox/manifest.json`. Firefox may ask you to allow Easel on your Canvas site; you can also allow it from the Easel entry in `about:addons`.

## Tests

* `npm test` runs the unit tests with Node's own test runner.
* `npm run test:int` runs the browser tests in Chromium with Playwright, against fake Canvas pages and a mock Canvas API on this computer. Playwright and its Chromium must already be installed on the machine; they are not a project dependency.
* `npm run build` builds `dist/chrome` and checks the manifest, the file lists and the size budget.
* `npm run build:test` builds the test version into `dist/chromeTest`.
* `node tools/audit.mjs` prints the size table and runs the safety scans on `src`.

The project has zero npm dependencies. Nothing was tested on a real Canvas site by the builder, Firefox was never run, and custom scripts were never run in a real browser; `docs/TEST_CHECKLIST.md` is the list to work through on yours.

## Project layout

```
src/
  manifest.json      the extension manifest
  core/              always loaded content scripts: storage, themes, injector, routes, safe mode
  config/            settings schema and every Canvas selector
  background/        service worker, school domains, lazy loading, calendar feeds
  api/               the read only Canvas data client
  widgets/           widget layer, edit mode, the cat and every widget type
  grades/            grade maths and Canvas grade data
  dark/              dark mode runtime pass and frames
  look/              background picture and fonts
  search/            the search dialog and its sources
  layout/            back to top
  options/  popup/   the settings page and the popup
  css/  icons/
tools/               build, audit and icon scripts (Node, no dependencies)
tests/unit/          Node unit tests
tests/integration/   Playwright browser tests
tests/helpers/       test harness, mock server and loaders
docs/                plans, stage reports, privacy policy, store texts, checklist
```

## Privacy in short

Everything is stored on your device. Easel reads Canvas pages and your own Canvas data only to show them to you. Nothing goes to the developer or any company. Search words go only to your own school's Canvas site; Google font and calendar feed downloads happen only when you add them, and are listed in the Network log in settings. No accounts, no analytics, no tracking, no ads, no remote code. The full policy is in [`docs/PRIVACY.md`](docs/PRIVACY.md).

## Documents

* [`docs/PRIVACY.md`](docs/PRIVACY.md): privacy policy
* [`docs/PERMISSIONS.md`](docs/PERMISSIONS.md): why each permission is needed
* [`docs/STORE_LISTING.md`](docs/STORE_LISTING.md): store texts and screenshot list
* [`docs/TEST_CHECKLIST.md`](docs/TEST_CHECKLIST.md): manual checks for a real Canvas
* [`docs/FIREFOX.md`](docs/FIREFOX.md): the Firefox build and its open questions
* [`docs/CUSTOMISE_PANEL_SECURITY.md`](docs/CUSTOMISE_PANEL_SECURITY.md): how the Customise drawer is kept safe
* [`docs/store/`](docs/store/README.md): store screenshots, promo tile and marquee (mock Canvas)
* [`docs/COMPETITOR_NOTES.md`](docs/COMPETITOR_NOTES.md): what other Canvas extensions offer, and the licence caution
* `docs/PHASE1_REPORT.md` and later: what each stage built

## Licence

MIT. See [`LICENSE`](LICENSE).
