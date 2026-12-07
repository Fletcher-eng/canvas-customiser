# Easel site

A small static site for Easel: `index.html` (what Easel is, a before and after view, the main features with pictures, privacy in plain words, where it stands, install) and `privacy.html` (the privacy policy and the permissions). It is not part of the extension: the build copies only `src`, so nothing here ships in the store package.

* No libraries, no web fonts, no analytics and no outside requests. The page uses system fonts and only loads files from this folder.
* `slider.js` is the only script. Without it the two pictures simply stack with their captions. With it, the native range input moves the divider with the arrow keys, Page Up, Page Down, Home and End, and a drag on the picture moves it too. It has no timers or animation.
* Light and dark follow the device (`prefers-color-scheme`); feature pictures switch to their dark versions with `<picture>`. Smooth scrolling and colour fades only run when the device does not ask for reduced motion.
* Checked with Playwright at 360 and 1280 px wide, light and dark: no sideways scrolling, no request outside this folder, no broken picture, and the slider moves with the keyboard.

## Pictures

Everything in `img/` is WebP, made from the store images in `docs/store/` (remade with `node tests/helpers/storeAssets.js`). Each one is cropped below the store caption bar, since the page writes its own headings, and some are cropped to the part a feature row talks about. They all show the mock Canvas the tests use, with made up courses, not a real school.

| File (and `Dark` version) | From | Shows |
| --- | --- | --- |
| `calm.webp` | `screenshot1calm` | The calm default dashboard (hero) |
| `before.webp`, `after.webp` | `before`, `after` | The before and after slider (light only) |
| `gallery.webp` | `screenshot3gallery` | The theme gallery with search and tags |
| `customise.webp` | `screenshot4customise` | The Customise drawer over Canvas |
| `rings.webp` | `screenshot2rings` | The To do widget with one ring per class |
| `privacy.webp` | `screenshot5privacy` | Course cards with blurred grades |

Every picture is under 50 KB and the whole folder is about 330 KB, well under the 150 KB per picture and 1.2 MB in all this site keeps to. To remake them, crop the 1280 by 800 PNGs from `docs/store/` at these boxes (left, top, right, bottom) and save as WebP at quality 86 (any tool will do; Pillow was used): calm, before and after 0, 96, 1280, 800; gallery 256, 96, 1008, 800 with 16 px of the page colour added on top; customise 388, 96, 1280, 800; rings 928, 112, 1240, 552; privacy 112, 388, 912, 632. Dark versions use the same boxes.

## Keep in sync

`privacy.html` is made from `docs/PRIVACY.md`, and its "Permissions Easel asks for" section from `docs/PERMISSIONS.md` and `src/manifest.json`. When one changes, change the other in the same commit. The contact line is still the placeholder from the doc.

The feature text on `index.html` follows the feature list in the root `README.md` and `docs/STORE_LISTING.md`. Keep the honest notes ("not tested on a real school's Canvas yet", Firefox never run) until they stop being true.

## Install and source links

Easel is not in the Chrome Web Store yet, so the page has no store button or badge. The Install section says how to build it from the source and load it unpacked. When it is published, add the store address to the Install section and the hero, and add the link to the source code in "Free and open source".

## Publishing with GitHub Pages later

1. In the repository on GitHub, open Settings, then Pages.
2. Deploying from a branch only offers the root or a `/docs` folder, and `docs` already holds the project notes. So under "Build and deployment" choose "GitHub Actions" and add a short workflow that uploads the `site` folder as the Pages artifact and deploys it. Another way: copy these files to the root of a separate `gh-pages` branch and deploy that branch.
3. Open the address GitHub shows and check both pages, the slider with the arrow keys, and a phone width.
