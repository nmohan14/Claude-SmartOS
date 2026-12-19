/*
 * Home screen content.
 *
 * apps: each entry picks the first installed app matching it:
 *   { id: 'org.tizen.netflix-app' }   exact app id (most reliable; see "All apps", the id of
 *                                     the focused app is shown at the bottom)
 *   { match: 'netflix' }              case-insensitive regex on id or name
 *   label                             optional display name
 *   brand                             optional key from js/brands.js (otherwise guessed from the name)
 * Entries that match nothing are skipped.
 *
 * inputs: HDMI ports shown in the second row. Set `hdmi` to the port each device is plugged into.
 */
window.LAUNCHER_CONFIG = {
    // Matched by name, so the exact Samsung app ids don't need to be known up front. Once the
    // launcher is on the TV, "All apps" (Red) shows each app's id bottom-left; pinning
    // { id: '...' } instead of `match` is more reliable if a name ever matches the wrong app.
    apps: [
        { match: 'netflix', label: 'Netflix', brand: 'netflix' },
        { match: 'hulu', label: 'Hulu', brand: 'hulu' },
        { match: 'disney', label: 'Disney+', brand: 'disneyplus' },
        { match: 'apple ?tv|aria-video', label: 'Apple TV+', brand: 'appletv' },
        { match: 'prime ?video|amazon', label: 'Prime Video', brand: 'primevideo' },
        { match: 'spotify', label: 'Spotify', brand: 'spotify' },
        { match: 'youtube', label: 'YouTube', brand: 'youtube' },
        { match: 'tubi', label: 'Tubi', brand: 'tubi' },
        { match: 'hbo|(^|\\s)max(\\s|$)', label: 'HBO Max', brand: 'hbomax' },
        { match: 'espn', label: 'ESPN+', brand: 'espn' }
    ],

    // This TV has two HDMI ports.
    inputs: [
        { hdmi: 1, label: 'PlayStation', brand: 'playstation' },
        { hdmi: 2, label: 'IPTV', brand: 'iptv' }
    ],

    // How an input tile switches the TV. See README "HDMI inputs".
    //   'switch+viewer'  set the TV source, then open Samsung's TV viewer (default)
    //   'switch'         only set the TV source
    //   'inapp'          show the input full screen inside the launcher (Back returns)
    //
    // 'inapp' here: on this 2018 TV, Samsung's viewer app jumps back to its last channel (Samsung
    // TV Plus) and undoes the switch. Per device it can be changed in Settings → Consoles.
    inputMethod: 'inapp',

    // 'brand': tiles use the brand marks in img/marks (default). 'app': each app's own icon read
    // from the TV; on the 2018 NU6900 those are small and blurry, so this stays on 'brand'.
    tileIcons: 'brand',

    locale: 'en-US',
    clock: '12h',

    theme: {
        // Starting wallpaper (key from js/wallpapers.js), or null for none (plain gradient).
        // Changed from Settings → Background; the TV remembers the choice.
        wallpaper: null,
        // Rotate through every wallpaper, a new one each day. Settings → Background changes it.
        wallpaperMode: 'rotate',
        wallpaperInterval: '1d',
        // While rotating, bright photos by day (6 AM to 7 PM) and night and space photos after.
        timeOfDay: true
    },

    /*
     * Live scores row (ESPN's public scoreboard data). Leagues: 'nfl', 'nba', 'eng.1' (Premier
     * League), 'esp.1' (La Liga). Teams by ESPN abbreviation; all editable in Settings → Sports.
     */
    sports: {
        enabled: true,
        leagues: ['nfl', 'nba', 'eng.1', 'esp.1'],
        teams: [
            { league: 'nfl', abbr: 'SF', name: 'San Francisco 49ers' },
            { league: 'nba', abbr: 'LAL', name: 'Los Angeles Lakers' },
            { league: 'nba', abbr: 'PHI', name: 'Philadelphia 76ers' },
            { league: 'esp.1', abbr: 'BAR', name: 'Barcelona' },
            { league: 'eng.1', abbr: 'ARS', name: 'Arsenal' }
        ]
    },

    // Like Apple TV: Home opens with the first row low and the wallpaper on show; moving down
    // brings in the other rows. Settings → Home rows → Wallpaper showcase turns it off.
    showcase: true,

    // Home rows, top to bottom. Names, order and visibility are editable in Settings → Home rows.
    rows: [
        { key: 'apps', label: 'Apps' },
        { key: 'recent', label: 'Recently used' },
        { key: 'scores', label: 'Scores' },
        { key: 'devices', label: 'Devices' }
    ],

    /*
     * Weather shown in the screen saver's corner, from Open-Meteo. No API key and nothing to
     * keep secret, so this is the whole setup: put your own coordinates here (two decimals is
     * plenty, and is also about as precise as you want a public request to be). Leave them null
     * and the widget never appears.
     *
     * There is no Settings page for this on purpose — the TV does not move, and coordinates are
     * not something you type with a remote.
     */
    weather: {
        label: 'San Diego',     // the place name shown next to the reading
        latitude: 32.72,
        longitude: -117.16,
        unit: 'fahrenheit'      // 'celsius' | 'fahrenheit'
    },

    /*
     * EXPERIMENTAL navigation sound. Synthesised, so there is no audio file. `move` plays when
     * focus changes, `edge` when it cannot (the end of a row). Tune by ear in the browser
     * preview; `volume` is 0–1 and sits on top of the TV's own volume.
     *
     * Whether this is worth keeping depends on the TV's audio latency: run
     * "Sound: report audio latency" in the Lab screen. Set enabled to false to silence it.
     */
    sound: {
        enabled: true,
        preset: 'soft',
        volume: 0.08,
        minGapMs: 45,
        presets: {
            soft: { label: 'Soft', freq: 620, ms: 30, type: 'sine' },
            warm: { label: 'Warm', freq: 520, ms: 44, type: 'triangle' },
            bright: { label: 'Bright', freq: 1040, ms: 30, type: 'triangle' }
        },
        move: { freq: 880, ms: 38, type: 'triangle' },
        edge: { freq: 200, ms: 70, type: 'sine' },
        select: { freq: 1320, ms: 55, type: 'triangle' }
    },

    // Development only: where the Lab screen sends its logs (npm run devlog on your computer).
    // null disables it; set it to http://<your-computer-ip>:8099/log while debugging.
    devLogUrl: null
};

/*
 * Local overrides from js/config.local.js, which is gitignored and loaded just before this file.
 * That is where values specific to one TV belong — coordinates, a devlog address — so this file
 * can stay in the repository with nulls in it. Nothing to strip before a push, nothing to put
 * back before a build, and the overlay reaches the browser preview and the .wgt alike.
 *
 * Merged one level deep, so a local file can set weather.latitude without restating the rest of
 * the block. Arrays (apps, inputs) and plain values replace the default outright.
 */
(function () {
    'use strict';

    var local = window.LAUNCHER_LOCAL;
    if (!local) return;

    function plainObject(v) {
        return v && typeof v === 'object' && !Array.isArray(v);
    }

    Object.keys(local).forEach(function (key) {
        if (plainObject(local[key]) && plainObject(window.LAUNCHER_CONFIG[key])) {
            Object.keys(local[key]).forEach(function (inner) {
                window.LAUNCHER_CONFIG[key][inner] = local[key][inner];
            });
        } else {
            window.LAUNCHER_CONFIG[key] = local[key];
        }
    });
})();
