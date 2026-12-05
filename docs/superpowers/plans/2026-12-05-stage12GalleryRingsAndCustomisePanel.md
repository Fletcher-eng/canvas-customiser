# Stage 12: concentric rings, a bundled theme gallery, an in page Customise panel, and store assets

Author: planner. Builder: Opus. Work on branch `claude/upbeat-fermat-3rie3e`, push after each task, no pull request. The planner will run an independent security review of Task 4 after you finish, so build it to be reviewed.

## Why

Looking at BetterCampus's public landing page (see `docs/COMPETITOR_NOTES.md`, section "Design and audience hooks") showed three things that make it feel fun and easy: a to do donut with one ring per class and the percent in the middle; themes presented as a browsable gallery with tags, search and remix; and an editor that opens over Canvas with tabs and a live preview, instead of a separate settings page. Easel has class progress shapes, 8 ready made themes in a plain list, and a separate options page. The author said yes to all three. Easel must do it in its own way: calmer, local only, no accounts, no network, free, no limits.

LICENCE RULE: do not fetch, read, copy or adapt any code, CSS, icons, wording or pictures from BetterCanvas, BetterCampus, Canvas Refined, Tasks for Canvas or any other extension or website. Build from this plan and Easel's own code only. You do not need the web at all.

## Budgets (hard, they shape the design)

* Core scripts are 149.8 KB of 150 KB. Do not raise. Core files (`schema.js`, `selectors.js`, anything in the first content script block of the manifest) get only tiny edits.
* Lazy modules are 397.8 KB of 410 KB. Package is 841.6 KB of 1 MB (a hard limit). The options page files count under "pages", not lazy, so the gallery data and the options panel code live there.
* FIRST (Task 1) free space: audit the lazy files for dead code, duplicated CSS and helpers, anything the Calm look made unnecessary, merge and shorten, and record how many KB you freed in your report. You may then raise `LAZY_LIMIT` in `tools/build.mjs` and `tools/audit.mjs` to at most 420 KB if truly needed, updating every doc and test that quotes it. Do not touch the 150 KB core limit or the 1 MB package limit.
* Rules unchanged: vanilla JS and CSS only, no libraries, no new network calls, quiz and tool pages never touched except through `CO.integrity.pageState`, camelCase file names, comments say why, NO em dashes or en dashes anywhere (comments, docs, UI text, test names, filenames), colours on `--co-*` variables, grades blur in privacy mode, the system reduced motion setting always wins, accessibility audit keeps KNOWN_PROBLEMS empty, update old tests rather than weakening them. Calm by default.

## Task 1: free space first

Measure `node tools/audit.mjs` before and after. Report each saving. Do not change behaviour. Run the full suites after this task and push.

## Task 2: concentric rings for class progress

* A new shape `rings` in the To do widget's class progress (the existing shapes stay): ONE donut, one thin ring per class (colours from the course colours the widget already uses), outermost ring is the first class, with the overall done percent in the middle ("25%") and "2 of 8" under it. Up to 6 rings; with more classes the smallest ones merge into one grey "Other" ring and say so in the label. Each ring starts at 12 o'clock and fills clockwise with a short transition when motion allows (reduced motion: no animation).
* Under the donut a compact legend of the same class buttons as the strip today (name, n of m), still one tab stop per class, clicking filters the list, the full sentence as the accessible name; the donut itself has a text alternative that lists every ring.
* Works at 200 to 420 pixel widths (scales down; at the narrowest the donut shrinks and the legend wraps), in light and dark, with privacy mode (counts are not grades, no blur).
* Vivid look uses `rings` by default; Calm keeps class progress off; Minimal, Cosy and Glass keep their current choice. Add `rings` to the Ring style select and Fine tune.

## Task 3: a bundled theme gallery (all local)

* Grow the ready made themes from 8 to about 30 in `src/options/stockThemes.json` (or a compact format of your choice that fits the budget: for example four or five seed colours per theme and the rest derived with the existing `core/palette.js` and dark preset logic, so each theme costs about 100 to 150 bytes, not 1 KB; verify every derived theme passes the same contrast rules as the stock tests). Make them good and varied: Minimal (Paper, Chalk, Mono), Dark (Midnight, Graphite, Nord like blues, Amoled), Nature (Forest, Moss, Ocean, Desert), Warm (Sunset, Rose, Terracotta, Coffee), Cool (Arctic, Lavender, Mint), Pastel (Peach, Sky, Lilac), Retro (Vintage, Synth), Study (Library, Focus), High contrast, and Classic Canvas. Each has a name, one or two tags and works in light and dark.
* Gallery UI in the Themes panel: a search box, tag filter chips (All plus each tag, keyboard operable, aria-pressed), a grid of theme cards, each card drawn live with CSS as a tiny mock Canvas (menu strip, header, two cards, a button, in the theme's colours; no images), the name, tags, and buttons: Use, Remix (copies the theme into My themes as "Name remix" and opens it in the colour editor), Share code (copies the `easel1:` code from Stage 11), and a star to favourite (stored locally). Also "Surprise me" (applies a random theme, one click undo for the previous theme) and a "Favourites" filter chip.
* Count and size: the options page group must stay within the package limit; report the gallery's size.
* Auto rotating themes is NOT in scope.

## Task 4: the in page Customise panel (security sensitive)

Goal: a "Customise" button on the dashboard dock (and a "Customise Canvas" button in the popup) opens a panel over Canvas, anchored to the right, about 420 pixels wide (full width under 640 pixels), with tabs (Themes, Look, Widgets, Layout, Courses, Other) and the same controls as the options page, with live preview because settings already apply live through storage. The panel must not duplicate the options code: reuse the existing options page inside an iframe.

Design (build this, record deviations):
* Lazy module `src/widgets/customise.js` (or a better home) creates its own host on `<html>` using `CO.attachRoot` (closed in release builds, open in the test build via `CO.openRoots`), with a slide in drawer, a header with a title, a "Hide to preview" toggle that collapses the drawer to a thin tab so the student can see Canvas while keeping the panel, a Close button, and Escape to close. Focus moves into the panel on open and returns to the button on close; the drawer is a labelled dialog (`role="dialog"`, `aria-label`, not modal so Canvas stays usable), keyboard operable.
* The iframe loads the extension's `options/options.html` in an embed mode (`?embed=1&nonce=...`). In embed mode the options page shows a compact layout with a tab bar built from its existing sections (tabs only show their sections), no page header or long intro text, narrower paddings. It must still work as the normal full page when not embedded.
* `web_accessible_resources`: expose ONLY the options page document (and what it strictly needs), with `matches` limited to the same default host the extension already runs on (`https://*.instructure.com/*`) plus the test host in the test build. Do not use `https://*/*`. Schools on custom domains (added through optional host permission at runtime) cannot be listed statically, so for them fall back to opening the options page in a small popup window (`chrome.windows.create` with `type: "popup"`, about 460 by 760, through the service worker; check the `windows` permission is NOT required for this in Chrome and Firefox, and if it is, use `chrome.tabs.create` in a new tab instead; do not add permissions) and say so in the report.
* Anti clickjacking and anti spoofing: the service worker mints a random single use nonce for the tab and stores it in `storage.session`; the iframe URL carries it; embed mode refuses to render anything but a blank page unless the nonce is valid and unused (it consumes it) AND `window.top !== window`. A framed options page without a valid nonce renders nothing and does nothing. Messages between the content side and the iframe use `postMessage` with the exact extension origin as target and checks on receive that `event.source` is the iframe window and `event.origin` is the extension origin, and only a closed set of message types (`ready`, `close`, `size`) with validated payloads. The page's own scripts get no way to read or change settings through the drawer.
* The drawer is never created on quiz or tool pages or in frames (the central gate `CO.integrity.pageState`, top window only), is removed on safe mode, on `co:teardown`, and when widgets/panel are switched off, and never appears for a page the extension is not allowed on.
* If the iframe has not sent `ready` within 2 seconds (blocked by the page's Content Security Policy or anything else), show a calm message in the drawer ("Opening Settings in a new window") and fall back to the popup window. Test this with a fixture page served with a strict `Content-Security-Policy` (`frame-src 'none'` and `default-src 'none'`).
* Entry points: the dock gets "Customise" (opens the panel; the existing "Customise widgets" edit mode button stays, renamed "Edit widgets" if that avoids confusion) and the popup gets "Customise Canvas". Opening the panel on a non dashboard page works too. A keyboard shortcut is optional; skip it if it costs core bytes.
* Tabs map: Themes (gallery from Task 3, colours, theme codes, background, fonts), Look (widget look presets and Fine tune), Widgets (widgets, rail, pet, class progress options), Layout (layout switches, privacy, shortcuts), Courses (per course, nicknames, pictures, grades), Other (feeds, bookmarks, custom CSS and JS, backups, reset, health). Keep the options page's own order for the non embedded view.
* Write `docs/CUSTOMISE_PANEL_SECURITY.md` (one page): threat list (framing by hostile sites, nonce theft, message spoofing, CSP blocking, custom domains, quiz pages), what stops each, and what is left.

## Task 5: store assets and a small site

* `docs/store/` with, generated by a script (Playwright, from the mock Canvas, light and dark): five 1280 by 800 screenshots with a short caption bar (not in the package): (1) the dashboard with the Calm top band, (2) the right rail with class progress rings, (3) the theme gallery, (4) the Customise panel open over Canvas, (5) privacy mode with grades blurred; a 440 by 280 small promo tile; a 1400 by 560 marquee; and a before and after pair of the same mock dashboard. State plainly in `docs/store/README.md` that these show the mock Canvas, and that the real store submission should use shots of the real Canvas with names and grades covered.
* `site/index.html`, `site/privacy.html`, `site/style.css`, vanilla, no JS libraries, one small script allowed for the slider: a calm landing page (what Easel is, a before and after slider using the two images from `docs/store/`, the headline features, a privacy section in plain words, free and open source, an install button with a placeholder link, a "works on Canvas" note) and the privacy policy page made from `docs/PRIVACY.md`. It is for GitHub Pages later and is not part of the extension package. The page must be accessible (landmarks, alt text, contrast, keyboard slider).
* Do not use BetterCampus's wording, layout or imagery. Our tone is plain, calm and honest.

## Tests

* Unit: ring geometry (1 to 8 classes, 0 of 0, percent maths, merge into Other), theme derivation contrast for all gallery themes in light and dark, gallery filter and search logic, Surprise me and undo, remix naming, nonce mint and single use, message validation (reject wrong origin, wrong source, unknown type, oversized payload), embed mode refusal without a nonce.
* Integration (Playwright): rings render and filter; gallery search, tags, favourites, Use, Remix, Share code round trip; Customise panel opens, tabs switch, a theme change in the panel repaints Canvas live, Hide to preview collapses, Escape closes and focus returns, panel does not exist on a quiz fixture, in a tool frame, after safe mode, after teardown; framed options page without a nonce is blank; a second use of the same nonce is blank; a hostile page script posting fake messages changes nothing; the strict CSP fixture falls back to the popup within the timeout; the custom domain fallback; the normal options page still works unframed; reduced motion; a11y audit with the panel open and the gallery; the tour test.
* Run `npm test`, `npm run test:int`, `node tools/audit.mjs` (0 findings), `npm run build`, `node tools/build.mjs --zip`, and confirm Chrome and Firefox manifests are valid (the Chrome build must still have no `background.scripts`).

## Look at it (required)

Use the screenshot script. Look, with the Read tool and a calm minimal designer's eye, at: the concentric donut at 225 and 320 pixels in light and dark; the gallery (search, filters, cards) in light and dark; the Customise panel open over the dashboard in each tab; the collapsed state; the store images and the landing page at desktop and phone widths. Fix what looks loud, cramped, misaligned or inconsistent; repeat at least twice. Update `docs/MVP_REPORT.md`, `docs/TEST_CHECKLIST.md`, `README.md`, `docs/A11Y_FINDINGS.md`, `docs/PERMISSIONS.md` (web accessible resources, and whether any permission changed), `docs/PRIVACY.md` (nothing leaves the device), `docs/STORE_LISTING.md`, `docs/FIREFOX.md` if the Firefox behaviour differs.

## Process and report

Small commits, push after each task, stage only your files. Commit messages end with these two lines exactly:

```
Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UiUA26dPhchF9N62tPjYV2
```

Final report, short and plain: KB freed in Task 1, what each task changed, the gallery size, test counts, sizes (core, lazy, package), screenshots and store assets, deviations (especially anything about the panel and custom domains), what is unverified (a real Canvas, Firefox, whether real Canvas's Content Security Policy allows the iframe), and what the author sees first.
