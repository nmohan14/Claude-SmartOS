/*
 * Weather for the screen saver, from Open-Meteo. No API key, free for non-commercial use.
 *
 * Coordinates come from js/config.js and default to null, which disables the widget entirely.
 * They are not a Settings page: the TV does not move, and nobody types coordinates with a remote.
 *
 * There is no polling. A TV launcher spends most of its life in the background with JavaScript
 * paused, so a timer would be both useless and rude; instead the reading is refreshed when
 * something is about to show it, and never more than once an hour. The last reading is cached in
 * localStorage so the screen saver opens with real numbers rather than a blank corner, even after
 * the TV has been off.
 */
(function () {
    'use strict';

    var STORE_KEY = 'arn0.weather.v1';
    var ENDPOINT = 'https://api.open-meteo.com/v1/forecast';
    var FRESH_MS = 60 * 60 * 1000;          // inside the hour, the cached reading will do
    var USABLE_MS = 3 * 60 * 60 * 1000;     // older than this counts as no reading at all
    var TIMEOUT_MS = 8000;
    var RETRY_MS = 10 * 60 * 1000;          // quiet period after a failed attempt

    /*
     * Open-Meteo returns 25 WMO codes. They collapse to the eight that are worth a different
     * icon at a glance from a sofa — on a screen saver nobody needs "depositing rime fog".
     */
    function group(code) {
        if (code <= 1) return 'clear';
        if (code <= 3) return 'cloudy';
        if (code <= 48) return 'fog';
        if (code <= 57) return 'drizzle';
        if (code <= 67) return 'rain';
        if (code <= 77) return 'snow';
        if (code <= 84) return 'showers';
        if (code <= 86) return 'snow';
        return 'storm';
    }

    // Translated for the same locales as the date, so the corner does not mix languages.
    var LABELS = {
        'en-US': {
            clear: 'Sunny', night: 'Clear', cloudy: 'Cloudy', fog: 'Fog', drizzle: 'Drizzle',
            rain: 'Rain', showers: 'Showers', snow: 'Snow', storm: 'Thunderstorm'
        },
        'en-GB': {
            clear: 'Clear', cloudy: 'Cloudy', fog: 'Fog', drizzle: 'Drizzle',
            rain: 'Rain', showers: 'Showers', snow: 'Snow', storm: 'Thunderstorm'
        },
        'es-ES': {
            clear: 'Despejado', cloudy: 'Nublado', fog: 'Niebla', drizzle: 'Llovizna',
            rain: 'Lluvia', showers: 'Chubascos', snow: 'Nieve', storm: 'Tormenta'
        },
        'fr-FR': {
            clear: 'Dégagé', cloudy: 'Nuageux', fog: 'Brouillard', drizzle: 'Bruine',
            rain: 'Pluie', showers: 'Averses', snow: 'Neige', storm: 'Orage'
        }
    };

    /*
     * Stroke icons in the same style as the gear on Home: 24x24, no fill, round caps. A shared
     * cloud outline with different marks under it, so eight states cost one shape and a line each.
     */
    var CLOUD = 'M7.5 18.5h9a4 4 0 0 0 .4-8 5.5 5.5 0 0 0-10.5-1A3.75 3.75 0 0 0 7.5 18.5z';
    // Centred on 12,13 so it sits at the same height as the cloud in the other seven.
    var SUN = '<circle cx="12" cy="13" r="3.8"/>' +
        '<path d="M12 7.8V5.6M12 18.2v2.2M6.8 13H4.6M17.2 13h2.2' +
        'M9.3 10.3L7.1 8.1M14.7 15.7l2.2 2.2M14.7 10.3l2.2-2.2M9.3 15.7L7.1 17.9"/>';

    var ICONS = {
        clear: SUN,
        night: '<path d="M18.5 15.5A7 7 0 0 1 10.5 6a7 7 0 1 0 8 9.5z"/>',
        cloudy: '<path d="' + CLOUD + '"/>',
        fog: '<path d="' + CLOUD + '"/><path d="M5 21h5M14 21h5"/>',
        drizzle: '<path d="' + CLOUD + '"/><path d="M10 21v1M14 21v1"/>',
        rain: '<path d="' + CLOUD + '"/><path d="M9 20.5v2.5M12.5 20.5v2.5M16 20.5v2.5"/>',
        showers: '<path d="' + CLOUD + '"/><path d="M9.5 20.5L8 23M13 20.5L11.5 23M16.5 20.5L15 23"/>',
        snow: '<path d="' + CLOUD + '"/><path d="M9 21.5h.01M12.5 22.5h.01M16 21.5h.01"/>',
        storm: '<path d="' + CLOUD + '"/><path d="M13 19.5l-3 3.5h4l-2.5 3"/>'
    };

    function icon(name) {
        return '<svg viewBox="0 0 24 26" fill="none" stroke="currentColor" stroke-width="1.6" ' +
            'stroke-linecap="round" stroke-linejoin="round">' + (ICONS[name] || ICONS.cloudy) +
            '</svg>';
    }

    // ---------- Configuration

    // Settings → Weather (saved on the TV) wins over config.js.
    function cfg() {
        var saved = window.Prefs && Prefs.get().weather;
        if (saved && typeof saved.latitude === 'number') return saved;
        return (window.LAUNCHER_CONFIG && window.LAUNCHER_CONFIG.weather) || {};
    }

    function locKey() {
        var c = cfg();
        return c.latitude + ',' + c.longitude + ',' + (c.unit || 'celsius');
    }

    function configured() {
        var c = cfg();
        return typeof c.latitude === 'number' && typeof c.longitude === 'number';
    }

    // ---------- Cache

    var reading = null;
    var fetching = false;
    var lastFailure = 0;
    var listeners = [];

    function load() {
        try {
            reading = JSON.parse(localStorage.getItem(STORE_KEY));
        } catch (e) {
            reading = null;
        }
    }

    function store() {
        try {
            localStorage.setItem(STORE_KEY, JSON.stringify(reading));
        } catch (e) {
            // Without the cache we only lose the instant first paint.
        }
    }

    function age() {
        return reading && reading.at ? Date.now() - reading.at : Infinity;
    }

    /*
     * A stale reading is worse than none: an unattended screen showing yesterday's temperature as
     * if it were now is a confidently wrong answer, so past USABLE_MS the widget simply hides.
     */
    function current() {
        if (!configured() || !reading || age() > USABLE_MS || reading.loc !== locKey()) return null;
        var locale = Prefs.get().appearance.locale;
        var labels = LABELS[locale] || LABELS['en-GB'];
        var name = group(reading.code);
        // Clear sky reads as "Sunny" by day; at night it gets a moon instead of a sun.
        if (name === 'clear' && reading.day === 0) name = 'night';
        var c = cfg();
        return {
            temp: Math.round(reading.temp) + '°',
            tempUnit: Math.round(reading.temp) + '°' + (c.unit === 'fahrenheit' ? 'F' : 'C'),
            condition: labels[name] || labels.clear,
            place: c.label || '',
            detail: labels[name] + ' · ' + Math.round(reading.max) + '° / ' + Math.round(reading.min) + '°',
            icon: icon(name)
        };
    }

    // ---------- Fetching

    function url() {
        var c = cfg();
        return ENDPOINT +
            '?latitude=' + encodeURIComponent(c.latitude) +
            '&longitude=' + encodeURIComponent(c.longitude) +
            '&current=temperature_2m,weather_code,is_day' +
            '&hourly=temperature_2m,weather_code,is_day' +
            '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
            '&forecast_days=6' +
            (c.unit === 'fahrenheit' ? '&temperature_unit=fahrenheit' : '') +
            '&timezone=auto';
    }

    function accept(data) {
        var now = data && data.current;
        var day = data && data.daily;
        if (!now || !day || typeof now.temperature_2m !== 'number') return false;
        reading = {
            at: Date.now(),
            loc: locKey(),
            now: now.time || '',
            hourly: data.hourly || null,
            daily: day,
            temp: now.temperature_2m,
            code: typeof now.weather_code === 'number' ? now.weather_code : 3,
            day: typeof now.is_day === 'number' ? now.is_day : 1,
            max: day.temperature_2m_max[0],
            min: day.temperature_2m_min[0]
        };
        store();
        listeners.forEach(function (fn) { fn(); });
        return true;
    }

    /*
     * The hourly rule is keyed on the last *successful* reading, so on its own it does not slow
     * down retries: while the API is unreachable every trigger would ask again. This is the
     * backoff for that — a failed attempt buys ten minutes of quiet, which matters because the
     * triggers are things the viewer controls (opening the screen saver) rather than a timer.
     */
    function failed(why) {
        fetching = false;
        lastFailure = Date.now();
        DevLog.log('Weather: ' + why);
    }

    // force: ignore both rules (the Lab entry, so a test does not wait an hour).
    function refresh(force) {
        if (!configured() || fetching) return;
        // A reading for another place (or from before places were saved) is no reading at all.
        var sameLoc = reading && reading.loc === locKey();
        if (!force && sameLoc && age() < FRESH_MS) return;
        if (!force && Date.now() - lastFailure < RETRY_MS) return;
        fetching = true;
        var xhr = new XMLHttpRequest();
        xhr.open('GET', url(), true);
        xhr.timeout = TIMEOUT_MS;
        xhr.onload = function () {
            var ok = false;
            try {
                ok = xhr.status >= 200 && xhr.status < 300 && accept(JSON.parse(xhr.responseText));
            } catch (e) {
                ok = false;
            }
            // Failure is silence: the widget keeps the cached reading, or stays hidden.
            if (ok) {
                fetching = false;
                lastFailure = 0;
            } else {
                failed('unusable response (HTTP ' + xhr.status + ')');
            }
        };
        xhr.onerror = function () { failed('request failed'); };
        xhr.ontimeout = function () { failed('request timed out'); };
        xhr.send();
    }

    function start() {
        load();
        // Let Home draw the cached reading right away rather than on the next clock tick.
        listeners.forEach(function (fn) { fn(); });
        if (!configured()) {
            DevLog.log('Weather off: set weather.latitude and weather.longitude in js/config.js');
            return;
        }
        refresh();
    }

    // ---------- Full forecast (the Weather screen)

    function hourLabel(timeStr) {
        // Open-Meteo gives local times without an offset ("2026-11-06T17:00"); read the hour
        // directly rather than trusting Date.parse with them.
        var h = parseInt(timeStr.slice(11, 13), 10);
        if (Prefs.get().appearance.clock === '12h') return (h % 12 || 12) + ' ' + (h < 12 ? 'AM' : 'PM');
        return String(h).padStart(2, '0') + ':00';
    }

    function dayLabel(dateStr, i) {
        if (i === 0) return 'Today';
        var p = dateStr.split('-');
        var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
        return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getUTCDay()];
    }

    /*
     * { place, temp, condition, icon, hi, lo, hours: [{ label, temp, icon }] (next 12),
     *   days: [{ label, hi, lo, icon, condition, rain }] (6) }, or null without a usable reading.
     */
    function forecast() {
        var now = current();
        if (!now || !reading.hourly || !reading.daily || !reading.daily.time) return null;
        var labels = LABELS[Prefs.get().appearance.locale] || LABELS['en-GB'];
        var h = reading.hourly;
        var start = 0;
        if (reading.now && h.time) {
            var hour = reading.now.slice(0, 13) + ':00';
            start = Math.max(0, h.time.indexOf(hour));
        }
        var hours = [];
        for (var i = start; i < Math.min(start + 12, (h.time || []).length); i++) {
            var g = group(h.weather_code[i]);
            if (g === 'clear' && h.is_day && h.is_day[i] === 0) g = 'night';
            hours.push({
                label: i === start ? 'Now' : hourLabel(h.time[i]),
                temp: Math.round(h.temperature_2m[i]) + '°',
                icon: icon(g)
            });
        }
        var d = reading.daily;
        var days = d.time.map(function (t, j) {
            var g = group(d.weather_code ? d.weather_code[j] : 3);
            return {
                label: dayLabel(t, j),
                hi: Math.round(d.temperature_2m_max[j]) + '°',
                lo: Math.round(d.temperature_2m_min[j]) + '°',
                icon: icon(g),
                condition: labels[g] || '',
                rain: d.precipitation_probability_max ? d.precipitation_probability_max[j] : null
            };
        });
        return {
            place: now.place,
            temp: now.tempUnit,
            condition: now.condition,
            icon: now.icon,
            hi: days[0] ? days[0].hi : '',
            lo: days[0] ? days[0].lo : '',
            hours: hours,
            days: days
        };
    }

    // Settings → Weather: a new place or unit takes effect straight away.
    function setLocation(loc) {
        var p = Prefs.get();
        p.weather = loc;
        Prefs.save();
        reading = null;
        store();
        refresh(true);
    }

    // City search for Settings, from Open-Meteo's free geocoding (no key).
    function searchCity(name) {
        return new Promise(function (resolve, reject) {
            var xhr = new XMLHttpRequest();
            xhr.open('GET', 'https://geocoding-api.open-meteo.com/v1/search?count=6&language=en&format=json&name=' +
                encodeURIComponent(name), true);
            xhr.timeout = TIMEOUT_MS;
            xhr.onload = function () {
                try {
                    var r = JSON.parse(xhr.responseText).results || [];
                    resolve(r.map(function (c) {
                        return {
                            label: c.name,
                            detail: [c.admin1, c.country].filter(Boolean).join(', '),
                            latitude: Math.round(c.latitude * 100) / 100,
                            longitude: Math.round(c.longitude * 100) / 100
                        };
                    }));
                } catch (e) {
                    reject(new Error('unreadable response'));
                }
            };
            xhr.onerror = function () { reject(new Error('request failed')); };
            xhr.ontimeout = function () { reject(new Error('timed out')); };
            xhr.send();
        });
    }

    window.Weather = {
        forecast: forecast,
        setLocation: setLocation,
        searchCity: searchCity,
        settings: function () { return cfg(); },
        start: start,
        refresh: refresh,
        current: current,
        configured: configured,
        // Exposed so Home can reuse the same marks if weather ever moves there too.
        icon: icon,
        group: group,
        onUpdate: function (fn) { listeners.push(fn); },
        actions: function () {
            return [{
                label: 'Weather: fetch now and log the reading',
                run: function () {
                    if (!configured()) {
                        UI.toast('No coordinates in config.js');
                        return;
                    }
                    DevLog.log('Weather: requesting ' + url());
                    var once = function () {
                        DevLog.log('Weather: ' + JSON.stringify(reading));
                        UI.toast('Weather updated');
                    };
                    listeners.push(once);
                    refresh(true);
                }
            }];
        }
    };
})();
