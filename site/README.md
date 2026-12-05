# Easel site

A small static site for Easel: `index.html` (what Easel is, a before and after view, features, privacy in plain words, install) and `privacy.html` (the privacy policy). It is not part of the extension: the build copies only `src`, so nothing here ships in the store package.

* No libraries, no web fonts, no analytics and no outside requests. The page uses system fonts and only loads files from this folder.
* `slider.js` is the only script. Without it the two pictures simply stack with their captions.
* `img/before.png` and `img/after.png` are placeholders taken from the mock Canvas page in `tests/fixtures` with Playwright (the after picture uses the Fjord gallery theme and the Calm widget look). They show a practice copy of Canvas with made up courses, not a real school. Replace them with the pictures in `docs/store/` once those exist.

## Keep in sync

`privacy.html` is made from `docs/PRIVACY.md`. When one changes, change the other in the same commit. The contact line is still the placeholder from the doc.

## The install link is a placeholder

Both install buttons point at `#install` because Easel is not in the Chrome Web Store yet. When it is published, put the store address in the two `Install` buttons in `index.html` and remove the "not published yet" notes. Add the link to the source code in the "Free and open source" section at the same time.

## Publishing with GitHub Pages later

1. In the repository on GitHub, open Settings, then Pages.
2. Deploying from a branch only offers the root or a `/docs` folder, and `docs` already holds the project notes. So under "Build and deployment" choose "GitHub Actions" and add a short workflow that uploads the `site` folder as the Pages artifact and deploys it. Another way: copy these files to the root of a separate `gh-pages` branch and deploy that branch.
3. Open the address GitHub shows and check both pages, the slider with the arrow keys, and a phone width.
