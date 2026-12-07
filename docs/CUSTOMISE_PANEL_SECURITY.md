# Customise panel: security notes

The Customise panel shows Easel's own settings page in a drawer over Canvas. It runs in a frame where the page allows that, and in a small window where it does not. This page lists what could go wrong and what stops each problem, so a reviewer can check every claim against the code.

Files:
- `src/customise/panel.js`: the drawer, a lazy module.
- `src/background/customise.js`: the nonce table and the window fallback.
- `src/background/serviceWorker.js`: the `customise:*` messages.
- `src/options/start.js`: the gate inside the frame.
- `tools/build.mjs` and `tools/embedPage.mjs`: write `options/embed.html` from `options/options.html`, leaving out every `data-full-only` section (Stage 15; before that it was a plain copy).
- `src/options/embed.js`: tabs, and the two outgoing words.
- `tests/unit/customise.test.js` and the panel tests in `tests/integration/stage12.test.js`.

## Permissions

No permission was added. The manifest gains one `web_accessible_resources` entry: `options/embed.html`, matched only to `https://*.instructure.com/*`. The test build adds the local test host to that entry, and nothing else.

The settings page ships under two names:
- `options/options.html` is the settings page as its own tab or window. It is **not** web accessible, so no website can frame it or open it in a window; Chrome shows its error page instead. If it is framed anyway, it stays blank.
- `options/embed.html` is the same page under a second name, written by the build so the two can never drift, with every `data-full-only` section left out. It is the only page Canvas may load, and it runs only as the panel: inside a frame, with a nonce the service worker accepts. Opened at the top of a window, with or without an opener, it stays blank and does not even try its nonce.

An earlier draft made `options.html` itself web accessible. The reviewer pointed out that a Canvas page could then `window.open` the full, working settings page in a popup it sized and placed, and try to trick a click on Reset or Import. Checking `window.opener` would not be enough, because `noopener` hides it. A small shell page that framed the real page was tried first, but Chrome refuses a page that is not web accessible even inside an extension frame on a website. Hence the second name.

## Threats and what stops them

### A hostile site frames or opens the settings

- Only pages on `*.instructure.com` can load `embed.html` at all, because of the matches list above. No website can load `options.html`.
- `start.js` loads before any settings script. Under the name `embed.html`, it hides the page (`display: none`) and loads nothing until the service worker accepts a nonce, and only when the page is inside a frame.
- With no nonce, a bad nonce or a spent nonce, the page stays blank and runs no settings code. Integration tests check these cases:
  - a page frames `embed.html` with no nonce, a made up nonce and a used one;
  - a page frames `options.html`;
  - a page uses `window.open`, with and without `noopener`, on `embed.html` with a fresh or used nonce, and on `options.html`.

### A page script steals or reuses a nonce

- The nonce is 24 random bytes from `crypto.getRandomValues`. It only ever sits in the frame address inside a closed shadow root.
- `customise:claim` spends the nonce on the first try, whatever the result. An in-memory set stops two racing claims from both winning, and the entry is deleted from `storage.session`. A mint that read the table before a claim spent a nonce never writes that nonce back, and a unit test races the two to check this (a reviewer finding). The set drops its oldest entry beyond 500; those are long past their 60 seconds anyway.
- A claim succeeds only when all of these hold:
  - the nonce is under 60 seconds old;
  - it comes from the same tab the nonce was minted for;
  - it comes from a sub frame (`frameId` is not 0);
  - the sender address, without its query, is exactly the extension's `options/embed.html`;
  - the frame's `location.ancestorOrigins`, which the page sends with its claim, is exactly one origin, the Canvas page the nonce was minted for. A frame nested inside some other frame, or inside another site, fails. Firefox has no `ancestorOrigins`; there the page sends `null`, and only the checks above apply. This binding was added after the independent review.
- Minting needs a top frame tab on an address Easel may run on, and never a quiz page. At most 20 live nonces are kept, so a page that asks in a loop cannot fill storage.
- Iframes inside a closed shadow root are not listed in `window.frames` (a test checks that its length is 0). Page scripts therefore cannot navigate the frame or post to it by index.

### A page script fakes a message from the frame

- The drawer accepts a message only when all of these hold:
  - `event.source` is the frame's own window;
  - `event.origin` is the extension's exact origin;
  - the data has exactly the own keys `easel` and `type`;
  - `type` is `ready` or `close`.
- Neither word carries data. The worst a forged message could do is close the drawer, and the source check stops even that.
- Nothing is ever sent into the frame. The frame posts only to the exact Canvas origin that the service worker recorded when it minted the nonce, never to `*`. A test posts hostile messages from the page and checks that they are ignored.

### The page moves the frame elsewhere

The settings page never navigates itself, so a second `load` event on the frame removes the frame at once. The drawer then says "Settings were closed because the page tried to change them."

### The frame is blocked or never loads

The frame stays hidden until it says `ready`. If it says nothing within 2 seconds, it is removed and the settings open in a small window instead. A test stops the nonce from being stored, so the framed page stays blank and silent, and checks that the window opens in time.

In Chrome, a page's own Content Security Policy does not stop this frame. A fixture served with `default-src 'none'; frame-src 'none'` still shows the settings, and a test checks this. That is good evidence for Canvas's real policy, but it was not checked on a real Canvas.

### Schools on their own domains

The manifest cannot list a school's own domain, so the frame is never tried there. The drawer explains this in plain words and opens the window. The `windows.create` call needs no permission; where windows do not exist, a tab is used instead.

### Click redress: the page dresses up or covers the drawer

A Canvas page cannot reach inside the drawer, but it can style the host element, or lay its own elements over the drawer, to trick a click. Two things stop this, both added after the independent review:
- The drawer never holds a dangerous control. In the panel, the settings page hides every section that can run code, reach a new site, import, reset or ask for a permission: Custom CSS, Custom JavaScript, Custom code, School domains, Calendar feeds, Backup and import, Reset everything, the Network log and the Google font download. Each is marked `data-full-only` in `options.html`. Since Stage 15 the build leaves each one out of `embed.html` altogether, start tag to matching end tag (`tools/embedPage.mjs`; the build fails if a mark is on anything but a section or a div, or has no end tag), and `start.js` does not load the five scripts that only drive them (`netlogPanel.js`, `feedsPanel.js`, `editors.js`, `jsPanel.js`, `resetPanel.js`) in the panel. So those controls are not hidden in the drawer: they are not there. `embed.js` still gives anything marked `data-full-only` the `hidden` attribute and `inert`, as a second guard should one ever reach the panel page. One line in the drawer says these live in the full settings, with an "Open full settings" button; no page can frame, open or cover that tab. Tests check that the panel page is the settings page minus exactly those sections, that none of them is in the drawer, including by walking the Other tab with Tab, that the panel never loads their scripts, and that all of them still work in the full settings tab.
- The host's inline style sets `opacity`, `transform`, `filter`, `clip-path`, `visibility`, `pointer-events` and `contain` with `!important`, so a page stylesheet cannot make the drawer see through, move it, blur it, clip it or let clicks fall through. The host also gets a new random id each time it opens. A test applies a hostile stylesheet and checks the computed values. A page script can still rewrite the host's style attribute or cover the drawer, which is why the first point matters most.

### The page removes the drawer

If a page script removes the host, an observer closes the panel properly (listeners, timers, the frame), and `open()` also clears any panel whose host is gone, so Customise opens again. A test removes the host and opens it again. This was added after the independent review.

### Quiz and tool pages

- `CO.customise.open` refuses to open unless all of these hold:
  - the window is the top window;
  - `data-co-state` is `on`;
  - `CO.integrity` is not suspended.
- The mint check also refuses quiz routes.
- The popup's "Customise Canvas" injects nothing. The service worker sends `customise:open` to the tab's frame 0 with `tabs.sendMessage`, and Easel's own core script there loads the panel through the same document bound lazy loading every lazy module uses. A quiz taking page has no Easel content script, so nothing answers and nothing runs, even if the tab moved to a quiz just after the popup asked. The first draft checked the tab with `tabs.get` and then called `executeScript`, which left a short race; the independent review found it, and a unit test now checks that nothing is injected.
- An open drawer closes on `co:teardown`, when safe mode turns on, and when `data-co-state` changes away from `on`. Tests cover each case.

## What is left

- **Fingerprinting.** Any page on `instructure.com` can probe for `options/embed.html` and learn that Easel is installed. This comes with any web accessible resource, and the list is kept to that one file.
- **Service worker restart.** The in-memory set of claimed nonces is lost if the service worker restarts. The stored table still has each nonce deleted on its first claim, so this only matters for a claim racing the restart itself.
- **Resource Timing.** The top page may be able to see the frame address in its resource timing entries; this was not tested. If it can, the address is seen once the frame has loaded, and the frame claims its nonce as soon as it runs, so a copy is very likely spent already, and a claim from anywhere else fails the tab, frame and ancestry checks anyway.
- **`storage.session` access.** Content scripts can read the nonce table because the session store allows untrusted contexts, which other features need. Page scripts cannot read it. The table stays in `storage.session` rather than only in the worker's memory, because Chrome can stop an idle service worker between a mint and its claim, and a memory table would then lose good nonces.
- **Synthetic key presses.** Easel's page shortcuts now ignore keydown events that a page script made up (`isTrusted` false), so a page cannot run a shortcut; a test checks it. This was found by the independent review.
- **The host element.** Page scripts can see the empty host element on `<html>`, rewrite its style attribute, cover it or remove it. That can hide or spoil the drawer, but it cannot reach inside the closed root, and nothing in the drawer is dangerous to click.
- **Firefox is unverified.** It has not been checked whether `sender.tab` on a claim from a web accessible frame, and `event.source` through Xray wrappers, behave as they do in Chrome.
- **Real Canvas is unverified.** The panel has not been tried on a real Canvas page. Chrome let the frame through even a `frame-src 'none'` policy in tests, and if anything does block it, the window fallback takes over after 2 seconds.

## Deviations from the plan

The settings page is web accessible under a second name (`embed.html`), not its own, for the reasons in Permissions above. It costs about 23 KB of package size (about 31 KB before Stage 15 left the `data-full-only` sections out of it).

The plan named a third message, `size`. It was dropped because the drawer has a fixed size and the frame scrolls itself, so no size message was needed. Accepting fewer words leaves less to attack.
