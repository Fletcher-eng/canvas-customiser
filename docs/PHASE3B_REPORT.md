# Stage 3B report: theme library and visual extras

Stage 3B is built. Easel now has a theme library, pasted palettes, gradient headers, a background picture, fonts and a Network log.

## What was built

* Settings version 4. It adds `activeThemeId` and a `look` block (gradient, background, font). Older settings and older export files still load, through a real migration.
* Theme files. A theme is plain data: colours, dark colours, a dark style, a gradient and a font. No CSS text, no addresses, no pictures. Every colour is checked, every number is kept in range, names are at most 40 characters and always shown as plain text.
* Eight ready made themes: Classic Canvas, Midnight, Forest, Sunset, Ocean, Paper, Lavender and High contrast. All pass the same readability rules as the dark styles, in light and in dark.
* A library of up to 40 saved themes, with duplicate, rename, delete, import and export.
* Paste colours. Paste any hex codes and Easel fills all 16 colour roles for light and dark. Every pair that carries text is corrected until it is easy to read, even for two nearly identical greys.
* Gradient headers with 2 to 5 colour stops, an angle and a speed. Movement only happens when your system allows motion.
* A background picture with blur, strength, tint colour, tint strength and fit. It is drawn on a canvas from stored bytes, so it shows even on pages whose security rules block pictures.
* Fonts: any font on your computer, or a Google font downloaded once and kept on this device. Plus text size, weight and line spacing.
* A Network log that lists every outside request: time, host and purpose. Never the full address.

## How to use each part

All of this is in the settings page (click the Easel icon, then Open settings).

* Themes: click Use on any theme. Save current look as a theme keeps what you have now. Duplicate, Rename and Delete work on your own themes. Export saves a `.easelTheme.json` file; Import theme file loads one.
* Paste colours: paste codes like `#102a43 #243b53 #f0f4f8 #ffb703`, click Preview, then Use these colours. Save it as a theme to keep it in the list.
* Gradient header (in Look): switch it on, pick where it shows, then change the angle, speed and stops. Add stop and Remove change the colours. A note says if menu text is hard to read on it.
* Background image (in Look): Choose image, then use Blur, Picture strength, Tint colour, Tint strength and Fit. Remove image deletes it. The picture stays on this device and is never part of exports or theme files.
* Fonts (in Look): type or pick a font in Font. For a Google font, type its name in Use a Google font and click Download and use. Chrome asks for permission first. Remove downloaded fonts takes them away again.
* Network log: shows "Nothing has left your device" until a Google font is downloaded. Clear log empties it.

## Test results

From the final build, on 2026-12-02:

* `npm test`: 281 passed, 0 failed.
* `npm run test:int`: 87 passed, 0 failed, run twice with the same result.
* `npm run build`: package 331.2 KB of 1 MB, core scripts 96.6 KB of 150 KB, lazy modules 129.1 KB of 250 KB. The lazy limit did not need to be raised.

## What could break

* The new look targets in `src/config/selectors.js` (the `look` block) are worked out, not checked on a real Canvas. The main menu gradient, the font targets and the see through wrappers are the first things to look at.
* Text size uses CSS `zoom` on the content wrapper. Chrome supports it, but some Canvas pop ups placed by script can land in a slightly wrong spot while zoom is not 100%.
* With a background picture on, the page, the application and the main wrappers are made see through, and the content area is kept 88% solid. A Canvas part with its own white background will still cover the picture.
* Google fonts are cut to the Latin set, so other alphabets fall back to the normal font. Fonts load from stored bytes with `FontFace`, so a page's font rules cannot block them, but a Canvas element with its own font rule may not follow.
* A moving gradient relies on Chrome to stop drawing animations in a hidden tab; there is no separate pause.
* The permission denied and no network messages for fonts have no browser test, because a permission prompt cannot be refused in a headless browser.

## Known gaps

No animated backgrounds, only one background picture, no background from a web address (left out on purpose for privacy and page security rules), and fonts are limited to the Latin subset and two weights.

## Decisions the builder made

* The background picture is stored in `storage.local` under `backgroundImage`, not in IndexedDB, because content scripts cannot read the extension's IndexedDB.
* `core/gradient.js` now loads before `config/schema.js` everywhere settings are read, because settings check the gradient.
* `activeThemeId` allows letters and digits up to 40 characters, so ready made themes have readable ids such as `stockMidnight`. Saved themes use 8 character ids.
* Using a theme that has no gradient or font turns the old gradient and font off, so a theme always looks the same.
* A theme with any bad field is refused whole. A `__proto__` key is skipped without error.
* Pasted palettes aim for 7 to 1 for text, which is stricter than the plan's 4.5, so they also pass the Contrast report.
* Midnight and High contrast use dark colours for the light look as well, so they look right without dark mode.
* The look targets live in a new `look` block in `selectors.js`, plus an `html` element. With "Main menu" chosen, widget title bars stay plain; with "Main menu and widget title bars" they get the gradient and the menu text colour.
* The generated stylesheet version stays 2, because a default look gives exactly the Stage 3A stylesheet. A frozen copy of the Stage 3A `themes.js` in `tests/fixtures` proves it.
* The settings page code for the new sections is in `options/themesPanel.js`, `options/lookPanel.js` and `options/netlogPanel.js`, because `options.js` was already long. They all save through the same settings store.
* The ready made themes are read from the packaged `stockThemes.json`. The build test allows exactly that one read in `themesPanel.js`, and allows network code in `options/fontsFetch.js` only for the two Google font hosts (and the local test address in the test build).
* The theme name box is labelled "Theme title", because "Theme name" clashed with the pet's Name box in an older test.
* When the stop list drops below two, the editor keeps it while you work and storage keeps the last good stops with the gradient off. Add stop spreads the stops evenly.
* The look module follows the page state the core already sets (`data-co-state`), so it never makes its own host, safe mode or quiz decision. It is asked for by the idle script, where the loader lives.
* The Network log also drops the port number.
* The font helpers and the font loader share `look/fonts.js`, which the settings page loads too. The test address is read when the settings page opens, so the permission request is still the first wait inside the click.
* No change to `tools/build.mjs` was needed: the test build already allows `http://127.0.0.1/*`, which covers every port.
* The mock font server sends a small TrueType font made by `tests/helpers/mockFont.js` under a `.woff2` name. Chrome reads the bytes, not the name.
* `document.fonts.check` says true for any unknown font, so the font test looks for a loaded "Mock Sans" face instead.

## Notes on the tests

* The unit tests for Tasks 1, 2, 3, 4, 7, 8 and 9 and the browser tests for Tasks 5 and 6 were seen failing before the code existed. The browser tests for the gradient css (Task 4), the background picture (Task 7), the Network log section (Task 8) and fonts (Task 9) were written next to their code and passed on their first run, so they were not seen failing first.
* There was no separate reviewer for this build, so the final review was a self review.

## Commit

The last commit of this stage is the one that adds this report, on branch `claude/upbeat-fermat-3rie3e`. Its hash is given in the hand over message.
