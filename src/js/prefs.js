/*
 * User settings, stored on the TV (localStorage). js/config.js only provides the defaults.
 * They survive restarts and in-place updates, but not an uninstall.
 */
(function () {
    'use strict';

    var KEY = 'arn0.prefs.v1';
    var LEGACY_WALLPAPER_KEY = 'arn0.wallpaper';

    function defaults() {
        var cfg = window.LAUNCHER_CONFIG || {};
        var theme = cfg.theme || {};
        return {
            sound: {
                enabled: cfg.sound ? cfg.sound.enabled !== false : true,
                preset: cfg.sound && cfg.sound.preset || 'soft'
            },
            wallpaper: {
                mode: theme.wallpaperMode || (theme.wallpaper ? 'photo' : 'off'),   // 'off' | 'photo' | 'rotate'
                photo: theme.wallpaper || (window.WALLPAPERS && WALLPAPERS[0] ? WALLPAPERS[0].key : 'forest'),
                interval: theme.wallpaperInterval || '15m',   // see Wallpaper.INTERVALS
                timeOfDay: theme.timeOfDay !== false,         // day photos by day, night photos at night
                lastChange: 0
            },
            sports: JSON.parse(JSON.stringify(cfg.sports || { enabled: false, leagues: [], teams: [] })),
            weather: null,              // { label, latitude, longitude, unit } once set in Settings; null = config.js
            rows: JSON.parse(JSON.stringify(cfg.rows || [])),
            showcase: cfg.showcase !== false,   // first row low, wallpaper on show, until you move down
            screensaver: {
                enabled: true,
                delay: '5m',            // see Screensaver.DELAYS
                photoEvery: '75s',      // see Screensaver.PHOTO_EVERY
                dark: '1h'              // see Screensaver.DARK_AFTER
            },
            appearance: {
                clock: cfg.clock || '24h',   // '24h' | '12h'
                showDate: true,
                locale: cfg.locale || 'en-GB',
                font: window.LEGACY_FONTS ? 'system' : (theme.font || 'manrope'),   // see Appearance.FONTS
                names: 'always'         // app names under tiles: 'always' | 'focused' | 'never'
            },
            recent: [],                 // app ids, most recently opened first
            home: null,                 // [{ id, label, brand }] once edited; null = config.js apps
            inputs: null                // [{ hdmi, label, brand, method, hidden }] once edited; null = config.js
        };
    }

    function merge(target, saved) {
        if (!saved) return;
        Object.keys(target).forEach(function (k) {
            if (saved[k] !== undefined) target[k] = saved[k];
        });
    }

    // Saved rows keep their order, names and visibility; rows added in a later version are
    // appended, and rows that no longer exist are dropped.
    function mergeRows(defaults, saved) {
        var known = {};
        defaults.forEach(function (r) { known[r.key] = r; });
        var out = saved.filter(function (r) { return r && known[r.key]; });
        defaults.forEach(function (r) {
            if (!out.some(function (o) { return o.key === r.key; })) out.push(r);
        });
        return out;
    }

    function load() {
        var prefs = defaults();
        try {
            var saved = JSON.parse(localStorage.getItem(KEY));
            if (saved) {
                merge(prefs.sound, saved.sound);
                merge(prefs.wallpaper, saved.wallpaper);
                merge(prefs.screensaver, saved.screensaver);
                merge(prefs.appearance, saved.appearance);
                if (Array.isArray(saved.home) && saved.home.length) prefs.home = saved.home;
                if (Array.isArray(saved.inputs)) prefs.inputs = saved.inputs;
                if (Array.isArray(saved.recent)) prefs.recent = saved.recent;
                if (saved.sports) merge(prefs.sports, saved.sports);
                if (saved.weather && typeof saved.weather.latitude === 'number') prefs.weather = saved.weather;
                if (Array.isArray(saved.rows)) prefs.rows = mergeRows(prefs.rows, saved.rows);
                if (typeof saved.showcase === 'boolean') prefs.showcase = saved.showcase;
            } else {
                var legacy = localStorage.getItem(LEGACY_WALLPAPER_KEY);
                if (legacy) prefs.wallpaper.photo = legacy;
            }
        } catch (e) {
            // Unreadable storage: run with defaults.
        }
        // "Midnight" used to be a photo; it is now what Off shows.
        if (prefs.wallpaper.photo === 'midnight') {
            if (prefs.wallpaper.mode === 'photo') prefs.wallpaper.mode = 'off';
            prefs.wallpaper.photo = 'forest';
        }
        return prefs;
    }

    var prefs = load();

    function save() {
        try {
            localStorage.setItem(KEY, JSON.stringify(prefs));
            return true;
        } catch (e) {
            DevLog.log('Could not save settings: ' + DevLog.errorText(e));
            return false;
        }
    }

    function reset() {
        try {
            localStorage.removeItem(KEY);
            localStorage.removeItem(LEGACY_WALLPAPER_KEY);
        } catch (e) {
            // Nothing stored, nothing to clear.
        }
        prefs = defaults();
    }

    window.Prefs = {
        get: function () { return prefs; },
        save: save,
        reset: reset
    };
})();
