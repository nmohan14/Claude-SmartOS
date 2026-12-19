/* Home, All apps and Lab screens; app list loading, launching and HDMI inputs. */
(function () {
    'use strict';

    var CACHE_KEY = 'arn0.apps.v1';
    var REFRESH_AFTER_MS = 5 * 60 * 1000;
    var GRID_COLS = 5;

    var cfg = window.LAUNCHER_CONFIG;
    var log = DevLog.log;
    var $ = UI.$;
    var el = UI.el;
    var KEY = UI.KEY;

    var state = {
        apps: [],              // launchable apps from the TV (or the cache)
        appsSig: null,
        lastFetch: 0,
        showEverything: false, // All apps: bypass the consumer filter
        tvMode: false,         // HDMI shown inside the launcher
        hdmi: {}               // last known { port: connected }
    };

    // ---------- Tiles

    // Pre-coloured by scripts/build-marks.mjs
    function markEl(brand) {
        var m = new Image();
        m.className = 'mark';
        m.src = 'img/tiles/' + brand.key + '.svg';
        if (brand.pad) {
            m.style.top = brand.pad[0] + '%';
            m.style.height = (100 - 2 * brand.pad[0]) + '%';
            m.style.left = brand.pad[1] + '%';
            m.style.width = (100 - 2 * brand.pad[1]) + '%';
        }
        return m;
    }

    function initials(label) {
        var words = label.replace(/[^\w\s+]/g, ' ').trim().split(/\s+/);
        return (words[0] ? words[0][0] : '?') + (words[1] ? words[1][0] : '');
    }

    function hue(text) {
        var h = 0;
        for (var i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) % 360;
        return h;
    }

    // Installed apps report a native path; it may or may not be readable from a web app.
    function tryIcon(tile, mono, path) {
        var img = new Image();
        img.className = 'icon';
        img.onload = function () {
            mono.style.display = 'none';
            tile.appendChild(img);
        };
        img.src = path.charAt(0) === '/' ? 'file://' + path : path;
    }

    // ---------- Real app icons

    // The icon file each installed app ships with, read from the TV. Laid over the brand tile once
    // it loads, so a TV that does not let web apps read it simply keeps the brand tiles.
    var iconStats = { ok: 0, failed: 0, timer: null };

    function logIconStats() {
        clearTimeout(iconStats.timer);
        iconStats.timer = setTimeout(function () {
            log('App icons: ' + iconStats.ok + ' loaded, ' + iconStats.failed + ' not readable');
        }, 3000);
    }

    function useAppIcon(tile, path) {
        if (!path || cfg.tileIcons === 'brand') return;
        var img = new Image();
        img.className = 'app-icon';
        img.onload = function () {
            // Wide icons fill the tile; square or odd ones sit inside it on a neutral background.
            var r = img.naturalWidth / (img.naturalHeight || 1);
            var fill = r > 1.5 && r < 2.1;
            img.classList.add(fill ? 'fill' : 'fit');
            if (!fill) tile.style.background = '#1b1d22';
            tile.classList.add('has-icon');
            tile.appendChild(img);
            iconStats.ok++;
            logIconStats();
        };
        img.onerror = function () {
            iconStats.failed++;
            logIconStats();
        };
        img.src = path.charAt(0) === '/' ? 'file://' + path : path;
    }

    function tileFace(item) {
        var tile = el('div', 'tile');
        if (item.brand) {
            tile.style.background = item.brand.bg;
            if (item.brand.text) {
                var word = el('div', 'wordmark', item.brand.text);
                word.style.color = item.brand.fg;
                if (item.brand.size) word.style.fontSize = item.brand.size + 'px';
                tile.appendChild(word);
            } else {
                tile.appendChild(markEl(item.brand));
            }
            useAppIcon(tile, item.iconPath);
        } else {
            tile.style.background = 'hsl(' + hue(item.label) + ',32%,24%)';
            var mono = el('div', 'mono', initials(item.label).toUpperCase());
            tile.appendChild(mono);
            if (item.iconPath) tryIcon(tile, mono, item.iconPath);
        }
        return tile;
    }

    function downloadIcon() {
        var span = el('span', 'dl-icon');
        span.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" ' +
            'stroke-linecap="round" stroke-linejoin="round">' +
            '<path d="M7.5 17.5h-.5a4.5 4.5 0 0 1-.6-8.96 6 6 0 0 1 11.3-1.2 4.2 4.2 0 0 1-.2 8.4"/>' +
            '<path d="M12 11.5v9M8.8 17.4L12 20.6l3.2-3.2"/></svg>';
        return span;
    }

    function appTile(item) {
        var wrap = el('div', 'app');
        var missing = item.kind === 'missing';
        if (missing) wrap.classList.add('missing');
        wrap.appendChild(tileFace(item));
        var label = el('div', 'label', item.label);
        // Not installed: a cloud-download mark after the name instead of words.
        if (missing) label.appendChild(downloadIcon());
        wrap.appendChild(label);
        wrap._item = item;
        return wrap;
    }

    // Small tile used in Settings lists.
    function miniTile(item) {
        var wrap = el('div', 'mini');
        wrap.appendChild(tileFace(item));
        return wrap;
    }

    function allAppsTile() {
        var wrap = el('div', 'app');
        var tile = el('div', 'tile all-tile');
        tile.innerHTML = '<svg viewBox="0 0 24 24" fill="#fff"><rect x="3" y="3" width="7.5" height="7.5" rx="2"/>' +
            '<rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/>' +
            '<rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2"/></svg>';
        wrap.appendChild(tile);
        wrap.appendChild(el('div', 'label', 'All apps'));
        wrap._item = { kind: 'all' };
        return wrap;
    }

    function inputTile(input) {
        var brand = findBrand(input.brand || '') || { bg: '#2a2f3a', fg: '#fff', mark: null };
        var wrap = el('div', 'input');
        var tile = el('div', 'tile');
        tile.style.background = brand.bg;
        if (brand.light) wrap.classList.add('light');
        if (brand.mark) tile.appendChild(markEl(brand));
        var meta = el('div', 'meta');
        meta.appendChild(el('div', 'name', input.label));
        var port = el('div', 'port');
        var dot = el('span', 'dot');
        port.appendChild(dot);
        port.appendChild(document.createTextNode('HDMI ' + input.hdmi));
        meta.appendChild(port);
        tile.appendChild(meta);
        wrap.appendChild(tile);
        wrap._item = { kind: 'input', hdmi: input.hdmi, label: input.label, method: input.method };
        wrap._dot = dot;
        return wrap;
    }

    // Console tile for Settings lists: brand colours and logo only.
    function miniInputTile(input) {
        var brand = findBrand(input.brand || '');
        return miniTile({ label: input.label, brand: brand && { key: brand.key, bg: brand.bg, fg: brand.fg, mark: brand.mark } });
    }

    // ---------- Home content

    // Consoles: edited list from Settings, else config.js.
    function inputs() {
        return Prefs.get().inputs || cfg.inputs || [];
    }

    function setInputs(list) {
        Prefs.get().inputs = list;
        Prefs.save();
        renderHome();
    }

    // Entries shown on Home: edited list from Settings, else config.js.
    function homeEntries() {
        return Prefs.get().home || cfg.apps || [];
    }

    function homeItems() {
        return Apps.curated(state.apps, { apps: homeEntries() });
    }

    function setHomeItems(items) {
        Prefs.get().home = items.map(function (i) {
            var entry = { id: i.id, label: i.label };
            if (i.brand) entry.brand = i.brand.key;
            return entry;
        });
        Prefs.save();
        renderHome();
    }

    // ---------- Score tiles

    function teamLine(c, lost, showScore) {
        var line = el('div', 'g-team' + (lost ? ' lost' : ''));
        if (c.logo) {
            var img = new Image();
            img.className = 'g-logo';
            img.onerror = function () { img.style.visibility = 'hidden'; };
            img.src = c.logo;
            line.appendChild(img);
        } else {
            line.appendChild(el('span', 'g-logo'));
        }
        line.appendChild(el('span', 'g-abbr', c.abbr || c.short));
        line.appendChild(el('span', 'g-score', showScore ? c.score : ''));
        return line;
    }

    function gameTile(g) {
        var wrap = el('div', 'game' + (g.mine ? ' mine' : ''));
        var tile = el('div', 'tile');
        var head = el('div', 'g-head');
        var l = Sports.league(g.league);
        head.appendChild(el('span', 'g-league', l ? (l.short || l.label) : g.league));
        head.appendChild(el('span', 'g-status' + (g.state === 'in' ? ' live' : ''), Sports.statusText(g)));
        tile.appendChild(head);
        var showScore = g.state !== 'pre';
        var a = parseFloat(g.away.score);
        var h = parseFloat(g.home.score);
        var done = g.state === 'post' && !isNaN(a) && !isNaN(h) && a !== h;
        tile.appendChild(teamLine(g.away, done && a < h, showScore));
        tile.appendChild(teamLine(g.home, done && h < a, showScore));
        wrap.appendChild(tile);
        wrap._item = { kind: 'game', game: g };
        return wrap;
    }

    function renderScores() {
        var row = $('scores-row');
        row.innerHTML = '';
        if (window.Sports) Sports.games().forEach(function (g) { row.appendChild(gameTile(g)); });
        layoutShelves();
    }

    // ---------- Game screen: score by period, goals, leaders, team stats

    var shownGame = null;

    function openGame(g) {
        shownGame = g.id;
        UI.show('game');
    }

    function periodLabels(g, count) {
        var soccer = Sports.isSoccer(g.league);
        var labels = [];
        for (var i = 0; i < count; i++) {
            if (soccer) labels.push(i === 0 ? '1st' : i === 1 ? '2nd' : 'ET');
            else labels.push(i < 4 ? String(i + 1) : (count > 5 ? 'OT' + (i - 3) : 'OT'));
        }
        return labels;
    }

    function teamBlock(c, side) {
        var b = el('div', 'gm-team ' + side);
        if (c.logo) {
            var img = new Image();
            img.className = 'gm-logo';
            img.onerror = function () { img.style.visibility = 'hidden'; };
            img.src = c.logo;
            b.appendChild(img);
        }
        b.appendChild(el('div', 'gm-name', c.name || c.abbr));
        if (c.record) b.appendChild(el('div', 'gm-record', c.record));
        return b;
    }

    function section(title) {
        var s = el('div', 'gm-section');
        s.appendChild(el('h2', '', title));
        return s;
    }

    function lineScore(g) {
        var n = Math.max(g.away.periods.length, g.home.periods.length);
        if (!n) return null;
        var s = section(Sports.isSoccer(g.league) ? 'Score by half' : 'Score by quarter');
        var table = el('div', 'gm-table');
        var head = el('div', 'gm-tr gm-th');
        head.appendChild(el('span', 'gm-td gm-tname', ''));
        periodLabels(g, n).forEach(function (l) { head.appendChild(el('span', 'gm-td', l)); });
        head.appendChild(el('span', 'gm-td gm-total', 'T'));
        table.appendChild(head);
        [g.away, g.home].forEach(function (c) {
            var row = el('div', 'gm-tr');
            row.appendChild(el('span', 'gm-td gm-tname', c.abbr || c.short));
            for (var i = 0; i < n; i++) row.appendChild(el('span', 'gm-td', c.periods[i] !== undefined ? c.periods[i] : '–'));
            row.appendChild(el('span', 'gm-td gm-total', c.score));
            table.appendChild(row);
        });
        s.appendChild(table);
        return s;
    }

    function abbrFor(g, teamId) {
        if (g.home.id === teamId) return g.home.abbr;
        if (g.away.id === teamId) return g.away.abbr;
        return '';
    }

    function goals(g) {
        if (!g.events || !g.events.length) return null;
        var s = section('Goals and red cards');
        g.events.forEach(function (e) {
            var row = el('div', 'gm-event ' + e.kind);
            row.appendChild(el('span', 'gm-minute', e.minute));
            row.appendChild(el('span', 'gm-mark', e.kind === 'goal' ? '⚽' : ''));
            row.appendChild(el('span', 'gm-who', e.who + (e.note ? ' (' + e.note + ')' : '')));
            row.appendChild(el('span', 'gm-side', abbrFor(g, e.team)));
            s.appendChild(row);
        });
        return s;
    }

    // Game-level leaders when ESPN gives them (football), otherwise each team's (basketball).
    function leaders(g) {
        var list = g.leaders && g.leaders.length ? g.leaders : g.away.leaders.concat(g.home.leaders);
        if (!list.length) return null;
        var s = section('Leaders');
        list.slice(0, 6).forEach(function (l) {
            var row = el('div', 'gm-leader');
            row.appendChild(el('span', 'gm-cat', l.cat));
            row.appendChild(el('span', 'gm-who', l.who));
            row.appendChild(el('span', 'gm-side', abbrFor(g, l.team)));
            row.appendChild(el('span', 'gm-val', l.value));
            s.appendChild(row);
        });
        return s;
    }

    // Stats both teams report, in a sensible order for the sport, as paired bars.
    var STAT_ORDER = ['possessionPct', 'totalShots', 'shotsOnTarget', 'wonCorners', 'foulsCommitted',
        'fieldGoalPct', 'threePointFieldGoalPct', 'freeThrowPct', 'rebounds', 'assists', 'turnovers'];
    var STAT_NAMES = {
        possessionPct: 'Possession %', totalShots: 'Shots', shotsOnTarget: 'On target', wonCorners: 'Corners',
        foulsCommitted: 'Fouls', fieldGoalPct: 'Field goal %', threePointFieldGoalPct: '3-point %',
        freeThrowPct: 'Free throw %', rebounds: 'Rebounds', assists: 'Assists', turnovers: 'Turnovers'
    };

    function teamStats(g) {
        var byKey = function (c) {
            var m = {};
            c.stats.forEach(function (s) { m[s.key] = s.value; });
            return m;
        };
        var a = byKey(g.away);
        var h = byKey(g.home);
        var keys = STAT_ORDER.filter(function (k) { return a[k] !== undefined && h[k] !== undefined; });
        if (!keys.length) return null;
        var s = section('Team stats');
        keys.slice(0, 6).forEach(function (k) {
            var av = parseFloat(a[k]) || 0;
            var hv = parseFloat(h[k]) || 0;
            var share = av + hv > 0 ? av / (av + hv) : 0.5;
            var row = el('div', 'gm-stat');
            var top = el('div', 'gm-stat-top');
            top.appendChild(el('span', 'gm-stat-a', a[k]));
            top.appendChild(el('span', 'gm-stat-name', STAT_NAMES[k] || k));
            top.appendChild(el('span', 'gm-stat-h', h[k]));
            row.appendChild(top);
            var bar = el('div', 'gm-bar');
            var left = el('div', 'gm-bar-a');
            left.style.width = Math.round(share * 100) + '%';
            bar.appendChild(left);
            row.appendChild(bar);
            s.appendChild(row);
        });
        return s;
    }

    function renderGame() {
        var g = window.Sports && Sports.game(shownGame);
        var body = $('gm-body');
        body.innerHTML = '';
        if (!g) {
            body.appendChild(el('div', 'fc-empty', 'This game is no longer in the scores.'));
            return;
        }
        var l = Sports.league(g.league);
        var head = el('div', 'gm-head');
        head.appendChild(el('span', 'gm-league', l ? l.label : g.league));
        head.appendChild(el('span', 'g-status' + (g.state === 'in' ? ' live' : ''),
            g.state === 'pre' ? Sports.statusText(g) : (g.longDetail || Sports.statusText(g))));
        body.appendChild(head);

        var score = el('div', 'gm-score');
        score.appendChild(teamBlock(g.away, 'away'));
        var mid = el('div', 'gm-mid');
        if (g.state === 'pre') {
            mid.appendChild(el('div', 'gm-vs', 'vs'));
        } else {
            mid.appendChild(el('span', 'gm-big', g.away.score));
            mid.appendChild(el('span', 'gm-dash', '–'));
            mid.appendChild(el('span', 'gm-big', g.home.score));
        }
        score.appendChild(mid);
        score.appendChild(teamBlock(g.home, 'home'));
        body.appendChild(score);

        var cols = el('div', 'gm-cols');
        var left = el('div', 'gm-col');
        var right = el('div', 'gm-col');
        [lineScore(g), goals(g)].forEach(function (s) { if (s) left.appendChild(s); });
        [leaders(g), teamStats(g)].forEach(function (s) { if (s) right.appendChild(s); });
        // One column of content reads better centred than squeezed to the left.
        if (!left.children.length) { left = right; right = el('div', 'gm-col'); }
        cols.appendChild(left);
        cols.appendChild(right);
        body.appendChild(cols);
        if (g.state === 'pre' && !left.children.length) {
            body.appendChild(el('div', 'fc-empty gm-note', 'Stats appear here once the game starts.'));
        }

        var foot = [];
        if (g.venue) foot.push(g.venue);
        if (g.tv) foot.push('TV: ' + g.tv);
        if (g.state === 'in' && g.lastPlay) foot.push('Last play: ' + g.lastPlay);
        if (foot.length) body.appendChild(el('div', 'gm-foot', foot.join('  ·  ')));
    }

    // ---------- Shelves: the rows of Home, in the order and with the names set in Settings

    var SHELVES = {
        apps: { section: 'apps-section', row: 'apps-row' },
        recent: { section: 'recent-section', row: 'recent-row' },
        scores: { section: 'scores-section', row: 'scores-row' },
        devices: { section: 'inputs-section', row: 'inputs-row' }
    };
    var SHELF_TOP = 350;
    var SHELF_STEP = 340;

    function shelfRows() {
        var rows = Prefs.get().rows;
        return rows && rows.length ? rows : (cfg.rows || []);
    }

    // Shown rows, top to bottom: not hidden in Settings and with something in them.
    function visibleShelves() {
        return shelfRows().filter(function (r) {
            var s = SHELVES[r.key];
            return s && !r.hidden && $(s.row).children.length > 0;
        });
    }

    function layoutShelves() {
        var shown = visibleShelves();
        Object.keys(SHELVES).forEach(function (key) {
            var section = $(SHELVES[key].section);
            var i = -1;
            shown.forEach(function (r, j) { if (r.key === key) i = j; });
            section.classList.toggle('hidden', i < 0);
            section.classList.toggle('first-shelf', i === 0);
            if (i >= 0) {
                section.style.top = (SHELF_TOP + i * SHELF_STEP) + 'px';
                section.querySelector('h2').textContent = shown[i].label;
            }
        });
        state.shelves = shown.map(function (r) { return r.key; });
        if (UI.isVisible('home')) UI.refresh();
    }

    /*
     * Keeps the focused row on screen: the first two rows fit, each one below pages Home up.
     *
     * Showcase (like Apple TV): while the focus is on the first row or the top bar, that row sits
     * low on the screen and the rows below are hidden, so the wallpaper shows. Moving down slides
     * it back up and brings the other rows in. Only transform and opacity change (see style.css).
     */
    function scrollToFocus(target) {
        var idx = 0;
        (state.shelves || []).forEach(function (key, i) {
            if (target && target.parentNode === $(SHELVES[key].row)) idx = i;
        });
        var showcase = Prefs.get().showcase !== false && idx === 0;
        $('home').classList.toggle('showcase', showcase);
        // Two rows fit on screen; rows further down stay hidden rather than peeking under the hints.
        var first = Math.max(0, idx - 1);
        (state.shelves || []).forEach(function (key, i) {
            $(SHELVES[key].section).classList.toggle('below', i >= first + 2);
        });
        var offset = first * SHELF_STEP;
        $('home-scroll').style.transform = offset ? 'translateY(' + (-offset) + 'px)' : '';
    }

    // ---------- Weather forecast screen

    function renderForecast() {
        var f = window.Weather && Weather.forecast();
        var body = $('fc-body');
        body.innerHTML = '';
        $('fc-place').textContent = f ? f.place : '';
        if (!f) {
            body.appendChild(el('div', 'fc-empty', 'No forecast yet. It appears once the TV has fetched the weather.'));
            if (window.Weather) Weather.refresh(true);
            return;
        }
        var now = el('div', 'fc-now');
        var icon = el('div', 'fc-now-icon');
        icon.innerHTML = f.icon;
        now.appendChild(icon);
        now.appendChild(el('div', 'fc-now-temp', f.temp));
        var text = el('div', 'fc-now-text');
        text.appendChild(el('div', 'fc-now-cond', f.condition));
        text.appendChild(el('div', 'fc-now-range', 'High ' + f.hi + ' · Low ' + f.lo));
        now.appendChild(text);
        body.appendChild(now);

        var hours = el('div', 'fc-hours');
        f.hours.forEach(function (h) {
            var cell = el('div', 'fc-hour');
            cell.appendChild(el('div', 'fc-hour-label', h.label));
            var i = el('div', 'fc-hour-icon');
            i.innerHTML = h.icon;
            cell.appendChild(i);
            cell.appendChild(el('div', 'fc-hour-temp', h.temp));
            hours.appendChild(cell);
        });
        body.appendChild(hours);

        var days = el('div', 'fc-days');
        f.days.forEach(function (d) {
            var row = el('div', 'fc-day');
            row.appendChild(el('span', 'fc-day-label', d.label));
            var i = el('span', 'fc-day-icon');
            i.innerHTML = d.icon;
            row.appendChild(i);
            row.appendChild(el('span', 'fc-day-cond', d.condition));
            row.appendChild(el('span', 'fc-day-rain', d.rain ? d.rain + '% rain' : ''));
            row.appendChild(el('span', 'fc-day-lo', d.lo));
            row.appendChild(el('span', 'fc-day-hi', d.hi));
            days.appendChild(row);
        });
        body.appendChild(days);
    }

    function renderHome() {
        var row = $('apps-row');
        row.innerHTML = '';
        var items = homeItems();   // installed apps only; missing ones are listed in All apps
        if (!items.length) items = Apps.allSorted(state.apps, false).slice(0, 8);
        items.forEach(function (item) { row.appendChild(appTile(item)); });
        row.appendChild(allAppsTile());

        var row2 = $('inputs-row');
        row2.innerHTML = '';
        inputs().forEach(function (input) {
            if (!input.hidden) row2.appendChild(inputTile(input));
        });
        renderRecent();
        renderScores();
        applyInputStatus();
    }

    function applyInputStatus() {
        UI.children($('inputs-row')).forEach(function (tile) {
            tile._dot.classList.toggle('on', state.hdmi[tile._item.hdmi] === true);
        });
    }

    function refreshInputStatus() {
        if (!inputs().length) return;
        Inputs.hdmiStatus().then(function (status) {
            state.hdmi = status;
            applyInputStatus();
        }).catch(function (err) {
            log('Input status unavailable: ' + DevLog.errorText(err));
        });
    }

    function renderAll() {
        var grid = $('all-grid');
        grid.innerHTML = '';
        UI.resetScroll(grid);
        var items = Apps.allSorted(state.apps, state.showEverything);
        items.forEach(function (item) { grid.appendChild(appTile(item)); });
        // Apps from the Home list that are not on the TV, after the installed ones, with a download
        // mark; OK opens the app store. Only once the TV's app list is known.
        var missing = !state.apps.length ? [] : Apps.curated(state.apps, { apps: homeEntries() }, true)
            .filter(function (item) { return item.kind === 'missing'; });
        missing.forEach(function (item) { grid.appendChild(appTile(item)); });
        $('all-count').textContent = items.length + ' apps' + (missing.length ? ' · ' + missing.length + ' to install' : '');
    }

    function renderLab() {
        var actions = [
            { label: 'Send installed app list to log', run: labDumpApps },
            { label: 'Read inputs', run: labReadInputs },
            { label: 'Open Samsung TV viewer only', run: function () { runLogged('Open TV viewer', Inputs.openViewer()); } }
        ];
        if (window.Sound) actions = actions.concat(Sound.actions());
        if (window.Sports) actions = actions.concat(Sports.actions());
        if (window.Weather) actions = actions.concat(Weather.actions());
        if (window.RenderProbe) actions = actions.concat(RenderProbe.actions());
        if (window.PlatformProbe) actions = actions.concat(PlatformProbe.actions());
        inputs().forEach(function (input) {
            var item = { kind: 'input', hdmi: input.hdmi, label: input.label };
            var name = input.label + ' (HDMI ' + input.hdmi + ')';
            actions.push({ label: name + ': switch + viewer', run: function () { openInput(item, 'switch+viewer'); } });
            actions.push({ label: name + ': switch only', run: function () { openInput(item, 'switch'); } });
            actions.push({ label: name + ': inside launcher', run: function () { openInput(item, 'inapp'); } });
        });
        var list = $('lab-list');
        list.innerHTML = '';
        actions.forEach(function (a) {
            var li = el('li', '', a.label);
            li._item = { kind: 'lab', run: a.run };
            list.appendChild(li);
        });
        DevLog.onLine(function () {
            $('lab-log').textContent = DevLog.lines().slice(-26).join('\n');
        });
    }

    // ---------- Actions

    function runLogged(what, promise) {
        log(what + '…');
        return promise.then(function (v) {
            log(what + ': ok');
            return v;
        }, function (err) {
            log(what + ': FAILED ' + DevLog.errorText(err));
            throw err;
        });
    }

    // Returning here after an app closes is handled on the TV, not in code: this 2018 TV closes
    // background web apps, so nothing here could watch for it. With Claude SmartOS first in
    // Samsung's app bar (and Samsung TV Plus removed), Samsung opens it when an app exits.

    var RECENT_MAX = 8;

    // Recorded before launching: once the app opens, the launcher is in the background and may
    // be paused before a later save would run.
    function recordRecent(id) {
        if (!id) return;
        var list = (Prefs.get().recent || []).filter(function (r) { return r !== id; });
        list.unshift(id);
        Prefs.get().recent = list.slice(0, RECENT_MAX);
        Prefs.save();
        renderRecent();
    }

    // Installed apps only, in the order they were last opened; Home's own tile is reused when
    // the app is on Home, so names and colours match.
    function renderRecent() {
        var row = $('recent-row');
        row.innerHTML = '';
        var home = homeItems();
        (Prefs.get().recent || []).forEach(function (id) {
            var item = home.find(function (h) { return h.id === id; }) ||
                Apps.curated(state.apps, { apps: [{ id: id }] })[0];
            if (item) row.appendChild(appTile(item));
        });
        layoutShelves();
    }

    function launchApp(item) {
        recordRecent(item.id);
        runLogged('Launch ' + item.id, Apps.launch(item.id)).catch(function (err) {
            UI.toast('Could not open ' + item.label + ': ' + DevLog.errorText(err));
        });
    }

    function openStoreFor(item) {
        UI.toast(item.label + ' is not installed. Search for it in Apps to install it.');
        runLogged('Open app store for ' + item.label, Apps.openStore(state.apps)).catch(function (err) {
            UI.toast('Could not open the app store: ' + DevLog.errorText(err));
        });
    }

    function openInput(item, method) {
        method = method || item.method || cfg.inputMethod;
        UI.toast('Switching to ' + item.label + '…');
        runLogged('Input HDMI ' + item.hdmi + ' via ' + method, Inputs.open(item.hdmi, method)).then(function (result) {
            log('Current source now: ' + Inputs.describeSource(Inputs.current()));
            if (result === 'inapp') enterTvMode();
        }).catch(function (err) {
            UI.toast('Could not switch to ' + item.label + ': ' + DevLog.errorText(err));
        });
    }

    function enterTvMode() {
        state.tvMode = true;
        document.documentElement.classList.add('tv-mode');
    }

    function exitTvMode() {
        state.tvMode = false;
        document.documentElement.classList.remove('tv-mode');
        Inputs.hide().catch(function (err) { log('Hide input failed: ' + DevLog.errorText(err)); });
    }

    function labDumpApps() {
        runLogged('App list', Apps.getInstalledApps()).then(function (apps) {
            log('apps: ' + apps.length + ' total, ' + apps.filter(function (a) { return a.show; }).length + ' with show=true',
                apps.map(Apps.describe));
            UI.toast('Sent ' + apps.length + ' apps to the log');
        }).catch(function () {});
    }

    function labReadInputs() {
        runLogged('Inputs', Inputs.sources()).then(function (info) {
            var fmt = function (list) { return (list || []).map(Inputs.describeSource).join(', ') || 'none'; };
            log('connected: ' + fmt(info.connected));
            log('disconnected: ' + fmt(info.disconnected));
            log('current: ' + Inputs.describeSource(Inputs.current()));
        }).catch(function () {});
    }

    function nextWallpaper() {
        var w = Wallpaper.next();
        if (w) UI.toast(w.title + (w.credit ? ' · ' + w.credit : ''));
    }

    // Colour keys are hidden shortcuts; everything is also reachable from Settings.
    function colourKey(k, view) {
        if (k === KEY.RED || k === KEY.R) {
            UI.show(view === 'all' ? 'home' : 'all');
        } else if (k === KEY.GREEN || k === KEY.G) {
            if (view === 'home') nextWallpaper();
        } else if (k === KEY.BLUE || k === KEY.B) {
            UI.show(view === 'lab' ? 'home' : 'lab');
        } else if (k === KEY.YELLOW || k === KEY.Y) {
            if (view === 'all') {
                state.showEverything = !state.showEverything;
                UI.show('all', { back: true });
            } else if (view === 'home' && window.RunnerGame) {
                RunnerGame.open();
            } else return false;
        } else {
            return false;
        }
        return true;
    }

    // ---------- Clock, data, lifecycle

    function updateClock() {
        var d = new Date();
        var t = Appearance.time(d);
        $('time-main').textContent = t.time;
        $('time-suffix').textContent = t.suffix;
        $('date').textContent = Appearance.date(d);
        // Cheap to call every tick: Weather.refresh asks the network at most once an hour.
        if (window.Weather) {
            Weather.refresh();
            renderWeather();
        }
        // Also cheap: Sports.refresh asks ESPN at most once a minute during live games.
        if (window.Sports && !document.hidden) Sports.refresh();
    }

    // Top-right weather next to the gear. Hidden when there is no fresh reading.
    function renderWeather() {
        var w = Weather.current();
        $('home-weather').classList.toggle('hidden', !w);
        if (!w) return;
        $('hw-icon').innerHTML = w.icon;
        $('hw-temp').textContent = w.tempUnit;
        $('hw-place').textContent = w.place;
        $('hw-cond').textContent = w.condition;
    }

    // The TV takes ~4 s to list its ~450 apps, so Home is drawn from the last list we saw
    // and only redrawn if a fresh list differs.
    function readCache() {
        try {
            return JSON.parse(localStorage.getItem(CACHE_KEY));
        } catch (e) {
            return null;
        }
    }

    function writeCache(apps) {
        try {
            localStorage.setItem(CACHE_KEY, JSON.stringify(apps));
        } catch (e) {
            // Without the cache we only lose the fast start.
        }
    }

    var listeners = [];
    /*
     * Hidden game code: Left and Right alternating three times.
     *
     * Two properties matter on a remote. It is matched against the tail of the last few keys,
     * not with a position counter, because a held key repeats and one extra press would
     * otherwise reset progress so the code could never complete. And it alternates rather than
     * repeating a key, because both auto-repeat and sweeping along a row produce runs of the
     * same key — a code made of runs fires by accident during ordinary browsing.
     */
    var gameCode = [KEY.LEFT, KEY.RIGHT, KEY.LEFT, KEY.RIGHT, KEY.LEFT, KEY.RIGHT];
    var recentKeys = [];

    function gameCodeEntered(k) {
        recentKeys.push(k);
        if (recentKeys.length > gameCode.length) recentKeys.shift();
        if (recentKeys.length < gameCode.length) return false;
        for (var i = 0; i < gameCode.length; i++) {
            if (recentKeys[i] !== gameCode[i]) return false;
        }
        recentKeys.length = 0;
        return true;
    }

    function setApps(apps) {
        var sig = apps.map(function (a) { return a.id + '|' + a.name + '|' + a.show; }).join(',');
        if (sig === state.appsSig) return;
        state.appsSig = sig;
        state.apps = apps;
        renderHome();
        if (UI.isVisible('all')) UI.show('all', { back: true });
        listeners.forEach(function (fn) { fn(); });
    }

    function loadApps() {
        state.lastFetch = Date.now();
        return Apps.getInstalledApps().then(function (apps) {
            var list = Apps.launchable(apps).map(function (a) {
                return { id: a.id, name: a.name, show: a.show, iconPath: a.iconPath || '' };
            });
            writeCache(list);
            setApps(list);
        }).catch(function (err) {
            UI.toast('Could not list apps: ' + DevLog.errorText(err));
            log('App list failed: ' + DevLog.errorText(err));
        });
    }

    function registerKeys() {
        try {
            tizen.tvinputdevice.registerKeyBatch(['ColorF0Red', 'ColorF1Green', 'ColorF2Yellow', 'ColorF3Blue']);
        } catch (e) {
            log('Colour keys unavailable: ' + DevLog.errorText(e));
        }
    }

    function registerViews() {
        UI.register('home', {
            el: $('home'),
            startRow: 1,
            hints: [['OK', 'Open'], ['▲', 'Settings']],
            rows: function () {
                var top = [$('gear')];
                if (!$('home-weather').classList.contains('hidden')) top.unshift($('home-weather'));
                var rows = [top];
                (state.shelves || []).forEach(function (key) { rows.push(UI.children($(SHELVES[key].row))); });
                return rows;
            },
            activate: function (item) {
                if (item.kind === 'app') launchApp(item);
                else if (item.kind === 'missing') openStoreFor(item);
                else if (item.kind === 'all') UI.show('all');
                else if (item.kind === 'input') openInput(item);
                else if (item.kind === 'settings') UI.show('settings');
                else if (item.kind === 'forecast') UI.show('forecast');
                else if (item.kind === 'game') openGame(item.game);
            },
            onFocus: scrollToFocus,
            // Home is the root: Back does nothing.
            onBack: function () { return true; }
        });
        $('gear')._item = { kind: 'settings' };
        $('home-weather')._item = { kind: 'forecast' };

        UI.register('game', {
            el: $('game'),
            onShow: renderGame,
            hints: [['Back', 'Home']]
        });

        UI.register('forecast', {
            el: $('forecast'),
            onShow: renderForecast,
            hints: [['Back', 'Home']]
        });

        UI.register('all', {
            el: $('all'),
            rows: function () { return UI.chunk(UI.children($('all-grid')), GRID_COLS); },
            onShow: renderAll,
            activate: function (item) {
                if (item.kind === 'missing') openStoreFor(item);
                else launchApp(item);
            },
            hints: [['OK', 'Open'], ['Back', 'Home']]
        });

        UI.register('lab', {
            el: $('lab'),
            rows: function () { return UI.children($('lab-list')).map(function (li) { return [li]; }); },
            activate: function (item) { item.run(); },
            hints: [['OK', 'Run'], ['Back', 'Home']]
        });
    }

    function init() {
        registerKeys();
        registerViews();
        UI.setColourKey(colourKey);
        UI.setKeyHook(function (k) {
            if (state.tvMode) {
                if (k === KEY.BACK || k === KEY.ESC || k === KEY.BACKSPACE) exitTvMode();
                return true;
            }
            if (!UI.isVisible('home')) { recentKeys.length = 0; return false; }
            if (gameCodeEntered(k)) {
                if (window.RunnerGame) RunnerGame.open(true);
                return true;
            }
            return false;
        });
        Appearance.apply();
        updateClock();
        setInterval(updateClock, 10000);
        if (window.Weather) Weather.onUpdate(function () {
            renderWeather();
            if (UI.isVisible('forecast')) renderForecast();
        });
        if (window.Sports) Sports.onUpdate(function () {
            renderScores();
            if (UI.isVisible('game')) renderGame();
        });
        renderLab();
        var cached = readCache();
        if (cached && cached.length) setApps(cached);
        else renderHome();
        UI.show('home');
        Wallpaper.start();
        if (window.Sports) Sports.start();

        document.addEventListener('visibilitychange', function () {
            if (document.hidden) {
                if (state.tvMode) exitTvMode();
                return;
            }
            updateClock();
            refreshInputStatus();
            if (UI.isVisible('home')) Wallpaper.homeShown();
            if (Date.now() - state.lastFetch > REFRESH_AFTER_MS) setTimeout(loadApps, 1500);
        });
        // With a cache, let the first frames and key presses through before the slow app list.
        setTimeout(loadApps, cached ? 2000 : 0);
        refreshInputStatus();
        log('Launcher started');
    }

    window.Home = {
        init: init,
        render: renderHome,
        apps: function () { return state.apps; },
        homeItems: homeItems,
        setHomeItems: setHomeItems,
        inputs: inputs,
        setInputs: setInputs,
        hdmiStatus: function () { return state.hdmi; },
        // An HDMI input shown inside the launcher: no screen saver over it.
        tvMode: function () { return state.tvMode; },
        refreshInputStatus: refreshInputStatus,
        renderLab: renderLab,
        updateClock: updateClock,
        reloadApps: loadApps,
        miniTile: miniTile,
        miniInputTile: miniInputTile,
        onAppsChanged: function (fn) { listeners.push(fn); }
    };
})();
