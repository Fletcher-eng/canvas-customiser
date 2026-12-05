# Store images

These images are for the Chrome Web Store listing. Every one shows the **mock Canvas** that the tests use, not a real school's Canvas. The course and assignment names come from `tests/fixtures/api/storeCourses.json` and `tests/fixtures/api/storePlanner.json`.

To make them again, run `node tests/helpers/storeAssets.js`. It writes into this folder.

| File | Size | What it shows |
| --- | --- | --- |
| `screenshot1themes.png`, `screenshot1themesDark.png` | 1280 x 800 | A gallery theme on the dashboard (Sage in light, Fjord in dark), with the widgets |
| `screenshot2customise.png`, `screenshot2customiseDark.png` | 1280 x 800 | The Customise drawer open over Canvas |
| `screenshot3gallery.png`, `screenshot3galleryDark.png` | 1280 x 800 | The theme gallery in the settings page |
| `screenshot4progress.png`, `screenshot4progressDark.png` | 1280 x 800 | The To do widget with concentric class rings (theme Ink) |
| `screenshot5privacy.png`, `screenshot5privacyDark.png` | 1280 x 800 | Privacy mode blurring grades and the avatar (theme Moss) |
| `promoTile.png` | 440 x 280 | Small promo tile: the name, one line and the To do widget |
| `marquee.png` | 1400 x 560 | Marquee: the name, one line and two screenshots |
| `before.png`, `after.png` | 1280 x 800 each | The same mock dashboard with Easel in safe mode (unchanged), then with a theme and widgets |

Each screenshot has a caption bar along the top. The store takes up to five screenshots, so pick either the light set or the dark set, or mix them.

The "after" image and the first screenshot hide Canvas's right hand column with Easel's own layout switch, so the widgets have room at 1280 wide.
