/*
 * Live scores for the Home row, from ESPN's public scoreboard data.
 *
 * ESPN publishes no official API; these are the endpoints its own apps and site use, with no key.
 * They can change without notice, so every step is defensive: a bad or missing response hides the
 * row and keeps the last good games in the cache. To stay polite the launcher asks at most once a
 * minute while a game is live, every 10 minutes otherwise, and only while Home can show it.
 *
 * Settings live in Prefs.sports: { enabled, leagues: ['nfl', ...], teams: [{ league, abbr, name }] }.
 */
(function () {
    'use strict';

    var BASE = 'https://site.api.espn.com/apis/site/v2/sports/';
    var STORE_KEY = 'claude.sports.v2';
    var LIVE_MS = 60 * 1000;
    var IDLE_MS = 10 * 60 * 1000;
    var RETRY_MS = 2 * 60 * 1000;
    var TIMEOUT_MS = 10000;
    var MAX_GAMES = 12;
    var DAY = 24 * 60 * 60 * 1000;

    var LEAGUES = [
        { key: 'nfl', label: 'NFL', path: 'football/nfl' },
        { key: 'nba', label: 'NBA', path: 'basketball/nba' },
        { key: 'eng.1', label: 'Premier League', short: 'EPL', path: 'soccer/eng.1' },
        { key: 'esp.1', label: 'La Liga', short: 'LIGA', path: 'soccer/esp.1' }
    ];

    var cache = null;        // { at, games: [...] } (all fetched games, unfiltered)
    var fetching = false;
    var lastFailure = 0;
    var listeners = [];
    var teamLists = {};      // league key -> [{ abbr, name, short, logo }]

    function league(key) {
        return LEAGUES.find(function (l) { return l.key === key; }) || null;
    }

    function prefs() {
        return Prefs.get().sports;
    }

    // ---------- Cache

    function load() {
        try {
            cache = JSON.parse(localStorage.getItem(STORE_KEY));
        } catch (e) {
            cache = null;
        }
    }

    function store() {
        try {
            localStorage.setItem(STORE_KEY, JSON.stringify(cache));
        } catch (e) {
            // The row still works; it just starts empty after a restart.
        }
    }

    function notify() {
        listeners.forEach(function (fn) { fn(); });
    }

    // ---------- Requests

    function get(url) {
        return new Promise(function (resolve, reject) {
            var xhr = new XMLHttpRequest();
            xhr.open('GET', url, true);
            xhr.timeout = TIMEOUT_MS;
            xhr.onload = function () {
                if (xhr.status < 200 || xhr.status >= 300) {
                    reject(new Error('HTTP ' + xhr.status));
                    return;
                }
                try {
                    resolve(JSON.parse(xhr.responseText));
                } catch (e) {
                    reject(new Error('unreadable response'));
                }
            };
            xhr.onerror = function () { reject(new Error('request failed')); };
            xhr.ontimeout = function () { reject(new Error('timed out')); };
            xhr.send();
        });
    }

    function ymd(d) {
        return '' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
    }

    // Yesterday (for your teams' recent results) through a week ahead (their next games).
    function dateRange() {
        var now = new Date();
        return ymd(new Date(now.getTime() - DAY)) + '-' + ymd(new Date(now.getTime() + 7 * DAY));
    }

    // { cat, who, value } from an ESPN leaders entry (its top athlete only).
    function leader(x, teamId) {
        var top = x && x.leaders && x.leaders[0];
        if (!top || !top.athlete) return null;
        return {
            cat: x.shortDisplayName || x.abbreviation || x.displayName || x.name || '',
            name: x.displayName || x.name || '',
            who: top.athlete.shortName || top.athlete.displayName || '',
            value: top.displayValue || '',
            team: String((top.team && top.team.id) || teamId || '')
        };
    }

    function competitor(c) {
        var t = (c && c.team) || {};
        var id = String(t.id || '');
        var record = (c && c.records || []).find(function (r) {
            return r.type === 'total' || r.name === 'All Splits' || r.name === 'overall';
        }) || (c && c.records || [])[0];
        return {
            id: id,
            abbr: t.abbreviation || '',
            name: t.displayName || t.name || '',
            short: t.shortDisplayName || t.name || t.abbreviation || '',
            logo: t.logo || (t.logos && t.logos[0] && t.logos[0].href) || '',
            score: c && c.score !== undefined && c.score !== null ? String(c.score) : '',
            record: (record && record.summary) || '',
            periods: ((c && c.linescores) || []).map(function (l) {
                return l.displayValue !== undefined ? String(l.displayValue) : String(l.value !== undefined ? l.value : '');
            }),
            stats: ((c && c.statistics) || []).map(function (s) {
                return { key: s.name || '', label: s.abbreviation || s.name || '', value: s.displayValue || '' };
            }),
            leaders: ((c && c.leaders) || []).map(function (x) { return leader(x, id); }).filter(Boolean)
        };
    }

    // Soccer: goals and red cards, with the minute and the player.
    function keyEvents(comp) {
        return ((comp && comp.details) || []).map(function (d) {
            var who = d.athletesInvolved && d.athletesInvolved[0];
            var kind = d.scoringPlay ? 'goal' : d.redCard ? 'red' : d.yellowCard ? 'yellow' : '';
            if (!kind || kind === 'yellow') return null;
            return {
                kind: kind,
                minute: (d.clock && d.clock.displayValue) || '',
                who: who ? (who.shortName || who.displayName || '') : '',
                team: String((d.team && d.team.id) || ''),
                note: d.ownGoal ? 'own goal' : d.penaltyKick ? 'penalty' : ''
            };
        }).filter(Boolean);
    }

    function parse(data, leagueKey) {
        var events = (data && data.events) || [];
        var games = [];
        events.forEach(function (e) {
            try {
                var comp = e.competitions && e.competitions[0];
                var list = (comp && comp.competitors) || [];
                var home = list.find(function (c) { return c.homeAway === 'home'; }) || list[0];
                var away = list.find(function (c) { return c.homeAway === 'away'; }) || list[1];
                if (!home || !away) return;
                var status = (comp.status || e.status || {}).type || {};
                var start = Date.parse(e.date || comp.date || comp.startDate);
                var tv = [];
                (comp.broadcasts || []).forEach(function (b) {
                    (b.names || []).forEach(function (n) { if (tv.indexOf(n) < 0) tv.push(n); });
                });
                games.push({
                    id: leagueKey + ':' + e.id,
                    league: leagueKey,
                    start: isNaN(start) ? 0 : start,
                    state: status.state || 'pre',          // 'pre' | 'in' | 'post'
                    detail: status.shortDetail || status.detail || '',
                    longDetail: status.detail || status.shortDetail || '',
                    home: competitor(home),
                    away: competitor(away),
                    leaders: (comp.leaders || []).map(function (x) { return leader(x, ''); }).filter(Boolean),
                    events: keyEvents(comp),
                    venue: (comp.venue && comp.venue.fullName) || '',
                    tv: tv.join(', '),
                    lastPlay: (comp.situation && comp.situation.lastPlay && comp.situation.lastPlay.text) || ''
                });
            } catch (err) {
                // One odd event should not cost the whole league.
            }
        });
        return games;
    }

    function fetchLeague(l) {
        var url = BASE + l.path + '/scoreboard';
        // A date range gets this week's games in every league; if ESPN ever refuses the range,
        // the plain scoreboard (today / this week) still works.
        return get(url + '?limit=300&dates=' + dateRange()).then(function (data) {
            if (!data || !Array.isArray(data.events)) throw new Error('no events');
            return parse(data, l.key);
        }).catch(function () {
            return get(url).then(function (data) { return parse(data, l.key); });
        });
    }

    function enabled() {
        var p = prefs();
        return !!(p && p.enabled && p.leagues && p.leagues.length);
    }

    function anyLive() {
        return !!(cache && cache.games && cache.games.some(function (g) { return g.state === 'in'; }));
    }

    function age() {
        return cache && cache.at ? Date.now() - cache.at : Infinity;
    }

    // Safe to call often (Home calls it on every clock tick): it decides itself whether to ask.
    function refresh(force) {
        if (!enabled() || fetching) return;
        if (!force) {
            if (age() < (anyLive() ? LIVE_MS : IDLE_MS)) return;
            if (Date.now() - lastFailure < RETRY_MS) return;
        }
        fetching = true;
        var leagues = prefs().leagues.map(league).filter(Boolean);
        var all = [];
        var failures = 0;
        var pending = leagues.length;
        leagues.forEach(function (l) {
            fetchLeague(l).then(function (games) {
                all = all.concat(games);
            }).catch(function (err) {
                failures++;
                DevLog.log('Scores: ' + l.label + ' failed: ' + DevLog.errorText(err));
            }).then(function () {
                if (--pending) return;
                fetching = false;
                if (failures === leagues.length) {
                    lastFailure = Date.now();
                    return;
                }
                lastFailure = 0;
                cache = { at: Date.now(), games: all };
                store();
                DevLog.log('Scores: ' + all.length + ' games from ' + (leagues.length - failures) + ' leagues');
                notify();
            });
        });
        if (!leagues.length) fetching = false;
    }

    // ---------- What Home shows

    function teamMatches(t, leagueKey, c) {
        return t.league === leagueKey && ((t.abbr && c.abbr === t.abbr) || (t.name && c.name === t.name));
    }

    // The abbreviation of your team in this game, or '' when neither side is yours.
    function myTeam(g) {
        var teams = prefs().teams || [];
        var sides = [g.home, g.away];
        for (var i = 0; i < sides.length; i++) {
            for (var j = 0; j < teams.length; j++) {
                if (teamMatches(teams[j], g.league, sides[i])) return sides[i].abbr || sides[i].name;
            }
        }
        return '';
    }

    function isMine(g) {
        return myTeam(g) !== '';
    }

    function startOfToday() {
        var d = new Date();
        d.setHours(0, 0, 0, 0);
        return d.getTime();
    }

    var ORDER = { 'in': 0, pre: 1, post: 2 };

    /*
     * Your teams first: live, then the next games, then recent results. Then everyone else's
     * games, but only live ones and today's: a week of every NBA game would bury the row.
     */
    function games() {
        if (!enabled() || !cache || !cache.games) return [];
        var on = prefs().leagues;
        var today = startOfToday();
        var mine = [];
        var others = [];
        cache.games.forEach(function (g) {
            if (on.indexOf(g.league) < 0) return;
            if (isMine(g)) {
                if (g.state === 'in' || (g.start >= today - DAY && g.start < today + 8 * DAY)) mine.push(g);
            } else if (g.state === 'in' || (g.start >= today && g.start < today + DAY)) {
                others.push(g);
            }
        });
        var sort = function (a, b) {
            if (ORDER[a.state] !== ORDER[b.state]) return ORDER[a.state] - ORDER[b.state];
            return a.state === 'post' ? b.start - a.start : a.start - b.start;
        };
        mine.sort(sort);
        others.sort(sort);
        // A team plays at most a couple of times in the window; keep only its next and last games.
        var seen = {};
        mine = mine.filter(function (g) {
            var k = g.league + ':' + myTeam(g) + ':' + (g.state === 'post' ? 'last' : 'next');
            if (g.state === 'in') return true;
            if (seen[k]) return false;
            seen[k] = true;
            return true;
        });
        return mine.map(function (g) { g.mine = true; return g; })
            .concat(others.map(function (g) { g.mine = false; return g; }))
            .slice(0, MAX_GAMES);
    }

    // "Live", "Final" or the local start time ("Today 7:30 PM", "Sun 1:25 PM").
    function statusText(g) {
        if (g.state === 'in') return g.detail || 'Live';
        if (g.state === 'post') return g.detail || 'Final';
        if (!g.start) return g.detail;
        var d = new Date(g.start);
        var t = Appearance.time(d);
        var time = t.time + (t.suffix ? ' ' + t.suffix : '');
        var today = startOfToday();
        var day;
        if (g.start >= today && g.start < today + DAY) day = 'Today';
        else if (g.start >= today + DAY && g.start < today + 2 * DAY) day = 'Tomorrow';
        else day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()];
        return day + ' ' + time;
    }

    // One game by id, from the latest data (for the game screen while it refreshes).
    function game(id) {
        if (!cache || !cache.games) return null;
        return cache.games.find(function (g) { return g.id === id; }) || null;
    }

    function isSoccer(leagueKey) {
        var l = league(leagueKey);
        return !!(l && l.path.indexOf('soccer/') === 0);
    }

    // ---------- Team lists for the Settings picker

    function teams(leagueKey) {
        if (teamLists[leagueKey]) return Promise.resolve(teamLists[leagueKey]);
        var l = league(leagueKey);
        if (!l) return Promise.reject(new Error('unknown league'));
        return get(BASE + l.path + '/teams?limit=200').then(function (data) {
            var raw = (((data.sports || [])[0] || {}).leagues || [])[0];
            var list = ((raw && raw.teams) || []).map(function (x) {
                var t = x.team || {};
                return {
                    abbr: t.abbreviation || '',
                    name: t.displayName || t.name || '',
                    short: t.shortDisplayName || t.name || '',
                    logo: (t.logos && t.logos[0] && t.logos[0].href) || ''
                };
            }).filter(function (t) { return t.name; });
            list.sort(function (a, b) { return a.name.localeCompare(b.name); });
            if (!list.length) throw new Error('no teams in the response');
            teamLists[leagueKey] = list;
            return list;
        });
    }

    function start() {
        load();
        notify();
        refresh();
    }

    window.Sports = {
        LEAGUES: LEAGUES,
        league: league,
        start: start,
        refresh: refresh,
        games: games,
        game: game,
        isSoccer: isSoccer,
        statusText: statusText,
        teams: teams,
        enabled: enabled,
        onUpdate: function (fn) { listeners.push(fn); },
        // For tests in the browser preview.
        _parse: parse,
        _setCache: function (c) { cache = c; notify(); },
        actions: function () {
            return [{
                label: 'Scores: fetch now and log',
                run: function () {
                    UI.toast('Fetching scores…');
                    refresh(true);
                }
            }];
        }
    };
})();
