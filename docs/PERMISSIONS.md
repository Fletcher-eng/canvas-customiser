# Permission justifications

Text for the Chrome Web Store "Privacy practices" form. Each answer matches `src/manifest.json` and the code that uses it.

## Single purpose

Lets a student change how Canvas LMS looks and is organised in their own browser: themes, dark mode, layout, dashboard widgets and a local grade calculator.

## Required permissions

### `storage`

Saves the student's settings, themes, widget contents, downloaded fonts, background picture, calendar feed links and the Network log on the device (`chrome.storage.local`). A short lived cache of Canvas course data uses `chrome.storage.session`. Nothing is stored on any server.

### `scripting`

Two uses, both only on Canvas sites the student allows:

1. When the student adds their own school address (a Canvas site that does not end in `instructure.com`), Easel registers its own content scripts for that one site with `scripting.registerContentScripts`.
2. Larger features (widgets, dark mode, look, search and back to top) load only on pages that need them. The service worker injects those packaged files into the asking tab with `scripting.executeScript`. No code is ever downloaded.

### Host permission `https://*.instructure.com/*`

Most schools host Canvas at an address ending in `instructure.com`. Easel needs this to restyle those pages and to read the student's own courses, colours, planner and assignment groups, and search the open course's assignments and pages from the same site through the login the student already has. These reads are GET requests to `/api/v1/` on the same site only. Easel never writes to Canvas.

### Content scripts

Two content scripts run on `https://*.instructure.com/*`: a small early script that applies the theme before the page draws, and an idle script that checks page health and loads features. Both are excluded from classic quiz taking pages (`https://*/courses/*/quizzes/*/take*`). New Quizzes run inside a tool frame on an assignment page, so the scripts also check every course page for a tool or quiz frame and switch everything off when they find one. That frame check was only tested on copies of Canvas pages.

### Web accessible resource `options/embed.html` (Stage 12)

Not a permission, and Chrome shows no warning for it, but the store form asks about it. The Customise drawer shows Easel's own settings page in a frame on a Canvas page, so one file, `options/embed.html` (a build copy of the settings page), is web accessible, matched only to `https://*.instructure.com/*`. It stays blank unless it is inside a frame and the service worker accepts a single use code minted for that tab in the last 60 seconds; risky sections (custom code, school domains, calendar feeds, backup, reset, the Network log, Google fonts) are hidden in it. The settings page itself, `options/options.html`, is not web accessible. Opening the drawer from the popup uses `tabs.sendMessage` to the active tab, and the fallback window uses `windows.create`; neither needs a permission. No permission was added or removed in Stage 12. Details: `docs/CUSTOMISE_PANEL_SECURITY.md`.

### `commands`

One keyboard command, Alt+Shift+S, turns safe mode on or off, so the student can always switch Easel off if a page looks broken. (In the manifest `commands` is a key of its own, not an entry in `permissions`, and Chrome shows no warning for it.)

## Optional permissions (asked for only after a click)

### Optional host permission `https://*/*`

Nothing is granted at install. Chrome asks the student for one exact site, at the moment they click a button, in three cases only:

1. Adding a school address that is not on `instructure.com`: Easel asks for `https://<that address>/*` so it can theme that Canvas site. Removing the address gives the permission back, unless a calendar feed still uses that site.
2. Adding a calendar feed: Easel asks for the feed's own site (for example `https://calendar.google.com/*`) so the service worker can download that one calendar. Removing the feed gives the permission back when no other feed uses that site.
3. Picking a Google font: Easel asks for `https://fonts.googleapis.com/*` and `https://fonts.gstatic.com/*` to download the font files once.

Each download is written to the Network log in settings.

### Optional permission `userScripts`

Listed in `optional_permissions` for the custom JavaScript editor. It is off by default and is asked for only when the student clicks "Allow custom scripts". Scripts are the student's own code, typed or imported by them; Easel ships no scripts. Nothing is registered for the browser to run by itself: when a page's own checks say Easel may run there (not a quiz, no tool frame, not safe mode), the service worker sends the enabled scripts to that one page with `userScripts.execute`, in the browser's user script world. That needs Chrome 135 or newer. Chrome 138 and newer also need the "Allow User Scripts" switch on Easel's extension details page. **This was never run in a real browser**: the test browser cannot switch the API on, so it was tested with a stand in.

## Deliberately not requested

* `tabs`: the popup only messages the active tab, which needs no permission.
* `activeTab`, `<all_urls>`, any broad host at install time.
* `cookies`, `webRequest`, `declarativeNetRequest`: Easel never reads or changes network traffic.
* `history`, `bookmarks`, `topSites`, `downloads`: exports use a normal file download link.
* `identity`, `notifications`, `alarms`, `clipboardRead`, `unlimitedStorage`.
* `storage.sync` is not used, so nothing is copied to a sync server.

## Remote code

Easel uses no remote code. Every script is packaged in the extension. There is no `eval` and no `new Function`. The build runs `tools/audit.mjs`, which fails on `eval` in any form, `Function(`, HTML parsing from a value, requests other than `fetch` in the three network files, dynamic `import(`, string timers and unknown file types.
