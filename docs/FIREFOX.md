# Firefox build

**The Firefox build has never been run in Firefox.** Firefox is not installed on the build machine, so everything below was checked statically: by reading the manifest and the code, and by unit tests in Node. The browser tests run in Chromium only.

## How to build it

* `node tools/build.mjs --firefox` writes `dist/firefox`.
* `node tools/build.mjs --zip` builds both browsers and writes `dist/easelChrome.zip` and `dist/easelFirefox.zip` (it also works as `--firefox --zip`). The zip writer is part of the build script and uses only `node:zlib`.

## What the build changes in the manifest

* Removes `minimum_chrome_version` (a Chrome only key).
* Adds `browser_specific_settings.gecko` with the id `easel@users.noreply.github.com`, `strict_min_version` `128.0` and `data_collection_permissions` `{ "required": ["none"] }`. Newer Firefox versions read the data collection key; older ones may show a warning for it.
* Adds `background.scripts`, written from the `DEPS` list in `background/serviceWorker.js` plus the worker itself, in the same order. The source manifest only has `background.service_worker`, because Chrome 121 and later warns about `scripts` in a version 3 manifest. The Firefox build keeps `service_worker` too; Firefox 121 and later starts the background page from `scripts` when both are present.
* Keeps `host_permissions`, the content scripts and `optional_host_permissions` as they are. Firefox may ask the student to allow the Canvas site, or the student allows it from Easel's entry in `about:addons`.
* Keeps `userScripts` optional only, never required. It is listed under `optional_permissions`; the build fails if it ever appears under `permissions`.
* Drops nothing else. A unit test compares the Firefox manifest with the source manifest plus exactly these three edits.

## What the build checks statically

The build prints this list every time and ends with `Firefox build not run in a browser here`:

* `manifest_version` is 3
* no Chrome only keys are left (`minimum_chrome_version`, `key`, `update_url`, `side_panel`, `offline_enabled`)
* the gecko id, `strict_min_version` and `data_collection_permissions` are set
* `background.scripts` is a list and matches `DEPS` in `serviceWorker.js`
* every file in `DEPS` ships (the Chrome build checks this too, and fails if its manifest has `background.scripts`)
* `userScripts` is not a required permission
* every file the manifest and the lazy modules name exists
* the same size budget and safety scans as the Chrome build

## APIs Firefox may lack

| API | Where | Status |
| --- | --- | --- |
| `storage.session.setAccessLevel` | `background/serviceWorker.js` | Guarded. Called only when the function exists. Without it, the course data cache in `api/canvasApi.js` falls back to memory in the page (also guarded with try and catch), which only means a few more Canvas requests. |
| `userScripts.execute` and `configureWorld` | guarded | Custom scripts need `userScripts.execute`. When it is missing the panel says "This browser cannot run custom scripts". `configureWorld({ messaging: true })` falls back to `configureWorld({})`. Whether Firefox has `execute` was not checked. |
| `scripting.registerContentScripts` option `persistAcrossSessions` | `background/domains.js` | Guarded in Stage 7A. If the browser refuses the option by name, Easel registers again without it. Every start syncs school domains again, so the scripts come back after a restart. The error text Firefox uses was not seen, so the match on the option name is a best guess. |
| `window.navigation` | `core/route.js` | Guarded. The navigation event is used only when it exists; a once a second check covers in page navigation everywhere. |
| CSS `:has()` | `config/selectors.js` (`helpNavItem`) | Guarded by the minimum version. Firefox supports `:has()` from version 121 and the build asks for 128. An unsupported selector would only drop that one rule. |
| `adoptedStyleSheets` from a content script | `core/injector.js` | Guarded in Stage 7A. If adopting the sheet throws, the theme switches to a `<style>` element for good. |
| `adoptedStyleSheets` from a content script | `core/focusExit.js`, `widgets/overlay.js` | Guarded. Each has a `<style>` fallback inside try and catch. |
| `adoptedStyleSheets` from a content script | `dark/frames.js` | Not guarded, reason: each frame is handled through `CO.guard`, so an error only leaves that one frame light, and the change was kept small. Stage 7B can add a fallback if Firefox shows the problem. |

Other things that were not checked and could differ in Firefox:

* `scripting.executeScript` with `world: "ISOLATED"`, used to load the lazy modules.
* `sender.documentId` in messages. When it is missing, the service worker first asks the top frame of the tab whether it is still the Canvas page that asked, with its integrity gate open, and only then loads the module there (`frameIds: [0]`). Each module also checks the gate again when it starts.
* The `Alt+Shift+S` command, the options page in a tab, and permission prompts from the settings page.
* Fonts loaded with `FontFace` from stored bytes, and the background picture drawn on a canvas.
* The Customise drawer (Stage 12) behaves differently by design: Firefox has no `location.ancestorOrigins`, so the framed settings page sends `null` and the service worker skips the ancestry check, keeping only the tab, sub frame, address, age and single use checks. Not checked at all: whether Firefox fills `sender.tab` for a message from a web accessible extension frame on a web page (if it does not, every claim fails and the drawer falls back to the small window after 2 seconds), whether `event.source` compares equal to the frame's window through Firefox's wrappers (if not, the drawer never hears `ready` and also falls back to the window), and whether `windows.create` opens a popup window as in Chrome. The theme gallery and the rings use nothing new.

## What to do in Firefox

1. Run `node tools/build.mjs --firefox`.
2. Open `about:debugging`, click This Firefox, then the button "Load Temporary Add-on", and pick `dist/firefox/manifest.json`.
3. Open your Canvas site. If nothing changes, open `about:addons`, click Easel, and allow it on your Canvas site.
4. Work through `docs/TEST_CHECKLIST.md` and note every difference from Chrome.
