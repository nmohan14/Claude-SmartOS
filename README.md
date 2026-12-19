# Claude SmartOS

A custom home screen for a 2018 Samsung TV (UN50NU6900, Tizen 4.0), built to replace an Apple TV box.
It runs as an ordinary TV app: your streaming apps, the devices plugged into HDMI, live sports
scores, the weather, wallpapers that change through the day, and a space screen saver, all driven
by the normal TV remote.

<img src="src/icon.png" width="160" alt="Claude SmartOS icon: Earth's horizon at sunrise">

It is a fork of [arn0-tv](https://github.com/NelsonEU/arn0-tv) by NelsonEU (MIT licence), adapted
for an older TV and extended with the features below.

## What's on Home

| Row | What it shows |
| --- | --- |
| Clock, weather, Settings | Time and date top left. Weather top right (place, condition, °F): select it for the hourly and 6-day forecast. The gear opens Settings. |
| Apps | Netflix, Hulu, Disney+, Apple TV+, Prime Video, Spotify, YouTube, Tubi, HBO Max, ESPN+. Only installed apps appear; apps from this list that are not installed are at the end of All apps with a download icon, which opens Samsung's app store. |
| Recently used | The last apps opened from here, newest first. |
| Scores | Today's NFL, NBA, Premier League and La Liga games, with my teams first (49ers, Lakers, 76ers, Barcelona, Arsenal): live scores, upcoming games and recent results. Select a game for its own screen: score by quarter or half, goals, leaders, team stats, stadium and TV channel. |
| Devices | PlayStation on HDMI 1, IPTV on HDMI 2. Back returns Home. |

Home opens like Apple TV: the wallpaper on show, with only the clock, the weather and the Apps row
low on the screen. Pressing down brings in the other rows; going back up to Apps shows the
wallpaper again (Settings → Home rows → Wallpaper showcase turns this off). Moving down past the
second row pages Home up so every row fits. Rows can be renamed, reordered and hidden in Settings.

**Background:** 31 photos (space, Earth from orbit, landscapes) that change on a schedule (each time
Home opens, every 30 s, 5 min, 15 min, hour, or daily), with bright photos by day (6 AM to 7 PM)
and space and night photos after.

**Screen saver:** after 5 idle minutes on Home, 14 space photos with their titles, the clock and
the weather, slowly drifting so nothing burns in.

## Settings (on the TV)

Background · Apps on Home · Home rows · Devices · Sports scores (on/off, leagues, team picker) ·
Weather (city search, °F or °C) · Appearance · Navigation sound · Screen saver · Samsung Home ·
Advanced (refresh the app list, reset, Lab).

Settings are saved on the TV and survive updates. Uninstalling the app clears them.

## Remote

| Key | Action |
| --- | --- |
| Arrows, OK | Move and open |
| Back | One level back (does nothing on Home) |
| Up from Apps | Weather and Settings |
| Red | All apps |
| Green | Next wallpaper |
| Yellow (in All apps) | Show system apps too |
| Blue | Lab: tests and a log, for troubleshooting |

## Working on it

Everything is plain HTML, CSS and JavaScript in `src/`. No framework, nothing to install for the app
itself.

```sh
npm run preview      # browser preview at http://localhost:8080 (needs Node.js 20+)
npm run build        # -> dist/arn0-launcher.wgt, the package for the TV
```

The preview uses a stand-in for the TV's APIs (`src/js/tizen-mock.js`), so layout, focus and
settings are real, while launching apps and switching HDMI only work on the TV.

| File | What to edit there |
| --- | --- |
| `src/js/config.js` | Default apps, devices and HDMI ports, weather place, sports leagues and teams, row order |
| `src/js/brands.js` | Tile colours and logos (logos in `src/img/marks/`) |
| `src/css/style.css` | The whole look |
| `src/js/home.js` | Home, All apps, the scores row and game screen, the forecast |
| `src/js/settings.js` | Settings pages |
| `src/js/sports.js` | Scores: fetching, caching, ordering |
| `src/js/weather.js` | Weather and forecast |

### Photos

Wallpapers come from a folder of photos, the screen saver from another. The script crops each to
1920x1080, bakes in the shading behind the text, tags wallpapers as day or night, and never
enlarges a photo (anything smaller than 1920x1080 is skipped, so nothing looks soft):

```sh
python3 scripts/prepare-photos.py \
  --wallpapers "$HOME/Desktop/tv OS/Background" \
  --city "$HOME/Desktop/tv OS/Screensavers"
```

Titles, day/night overrides and photos to skip are lists at the top of `scripts/prepare-photos.py`.
`scripts/get-photos.sh` downloads the NASA photos used here.

The TV draws apps at 1920x1080 even on a 4K panel and scales up, so larger images would not look
sharper, only load slower.

### The app icon

`scripts/make-icon.py` draws the icon. The name on it is a mask (`scripts/icon-text.png`) rendered
in Noto Sans by `scripts/make-icon-text.py`, so the font is only needed to change the text.

## Putting it on the TV

1. **Developer Mode:** on the TV open Apps, press 1 2 3 4 5, turn Developer mode on, enter the
   Mac's IP address, and restart the TV.
2. **Install:** in [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung), choose the TV,
   pick the custom `.wgt` option and select `dist/arn0-launcher.wgt`. Reinstalling the same way
   updates it and keeps the settings.
3. **TV settings that make it work:**
   - Settings → General → External Device Manager → **Anynet+ (HDMI-CEC) off**. With it on, the
     IPTV box pulls the TV back to Samsung's home screen.
   - In Samsung's app bar, move **Claude SmartOS to the front** and remove Samsung TV Plus. Closing
     any app then lands back on Claude SmartOS.

Keep the app id `Arn0Lnchr0.Launcher` in `src/config.xml` as it is: changing it makes the TV treat
it as a different app, with a fresh install and no saved settings.

## Notes on this TV

The 2018 Tizen 4.0 web engine is Chromium 56, older than the one the original project targeted, so:

- no CSS Grid and no flexbox `gap`: layouts use flex with margins;
- older JavaScript only (`var`, no arrow functions); `src/js/compat.js` fills the few gaps;
- no live blur, glass or large gradient effects: they make scrolling stutter on TV hardware, so
  shading is baked into the wallpapers instead;
- the TV closes background web apps, which is why returning to the launcher after an app closes is
  done with the app bar rather than in code.

`docs/setup-tv.md` and `native/` are the original author's guide and helpers for remapping the Home
button. They rewrite undocumented TV settings, were tested only on his 2022 TV, and are not used
here.

## Other TVs

This version is built for Samsung TVs (Tizen). The interface is plain web code, but listing the
installed apps, launching them and switching HDMI inputs use Samsung's TV APIs (`tizen.*`), so it
does not run on other brands as it is.

LG TVs (webOS) also run web apps, so a port is possible, with these differences:

- Apps are packaged as an `.ipk` with an `appinfo.json`, and sideloaded with LG's Developer Mode
  app (from the LG Content Store, with an LG developer account) plus the webOS CLI
  (`ares-package`, `ares-install`) or webOS Dev Manager.
- webOS has no API for listing installed apps, so All apps and the "not installed" check would
  become a fixed list of app ids.
- Other apps are launched through `luna://com.webos.applicationManager` (`launch` with an app id).
  LG does not publish third-party app ids, so each app's id has to be found by hand.
- The Developer Mode session runs out and must be renewed in the Developer Mode app; when it
  expires, sideloaded apps are removed.

## Data, credits and licences

- Original project: [arn0-tv](https://github.com/NelsonEU/arn0-tv) by NelsonEU, MIT (see `LICENSE`).
- Weather and city search: [Open-Meteo](https://open-meteo.com/) (no key, non-commercial use).
- Scores: ESPN's public scoreboard feed. It is unofficial and undocumented, so it may change; if it
  stops working the row simply hides.
- Logos: [Simple Icons](https://simpleicons.org/) (CC0) and
  [Custom Brand Icons](https://github.com/elax46/custom-brand-icons) (MIT); see
  `src/img/marks/SOURCES.md`. Brand names and logos belong to their owners.
- Photos: NASA (public domain) and Unsplash (Unsplash License).
- Fonts: Manrope, Inter, Outfit, DM Sans (OFL); Noto Sans for the icon text (OFL).

Wallpapers are by NASA (public domain) and Unsplash photographers (Unsplash License), credited in
`src/js/wallpapers.js`. Nine screen saver photos are NASA desktop wallpapers. The five named
`wp…` in `src/img/city/` came from a wallpaper site and their original source is not recorded, so
check their rights before reusing them, or replace them with your own.
