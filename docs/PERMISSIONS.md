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
2. Larger features (widgets, dark mode, look) load only on pages that need them. The service worker injects those packaged files into the asking tab with `scripting.executeScript`. No code is ever downloaded.

### Host permission `https://*.instructure.com/*`

Most schools host Canvas at an address ending in `instructure.com`. Easel needs this to restyle those pages and to read the student's own courses, colours, planner and assignment groups from the same site through the login the student already has. These reads are GET requests to `/api/v1/` on the same site only. Easel never writes to Canvas.

### Content scripts

Two content scripts run on `https://*.instructure.com/*`: a small early script that applies the theme before the page draws, and an idle script that checks page health and loads features. Both are excluded from quiz taking pages (`https://*/courses/*/quizzes/*/take*`), so Easel never touches a quiz.

### `commands`

One keyboard command, Alt+Shift+S, turns safe mode on or off, so the student can always switch Easel off if a page looks broken. (In the manifest `commands` is a key of its own, not an entry in `permissions`, and Chrome shows no warning for it.)

## Optional permissions (asked for only after a click)

### Optional host permission `https://*/*`

Nothing is granted at install. Chrome asks the student for one exact site, at the moment they click a button, in three cases only:

1. Adding a school address that is not on `instructure.com`: Easel asks for `https://<that address>/*` so it can theme that Canvas site. Removing the address gives the permission back.
2. Adding a calendar feed: Easel asks for the feed's own site (for example `https://calendar.google.com/*`) so the service worker can download that one calendar. Removing the feed gives the permission back when no other feed uses that site.
3. Picking a Google font: Easel asks for `https://fonts.googleapis.com/*` and `https://fonts.gstatic.com/*` to download the font files once.

Each download is written to the Network log in settings.

### Optional permission `userScripts` (planned, added in Stage 6)

Not in the manifest yet. Stage 6 plans to add it to `optional_permissions` for the custom JavaScript editor. It is off by default and is asked for only when the student clicks "Allow custom scripts". Scripts are the student's own code, run in the browser's user script world, and never run on quiz taking pages. Chrome 138 and newer also need the "Allow User Scripts" switch on Easel's extension details page.

## Deliberately not requested

* `tabs`: the popup only messages the active tab, which needs no permission.
* `activeTab`, `<all_urls>`, any broad host at install time.
* `cookies`, `webRequest`, `declarativeNetRequest`: Easel never reads or changes network traffic.
* `history`, `bookmarks`, `topSites`, `downloads`: exports use a normal file download link.
* `identity`, `notifications`, `alarms`, `clipboardRead`, `unlimitedStorage`.
* `storage.sync` is not used, so nothing is copied to a sync server.

## Remote code

Easel uses no remote code. Every script is packaged in the extension. There is no `eval` and no `new Function`, and the build checks for both.
