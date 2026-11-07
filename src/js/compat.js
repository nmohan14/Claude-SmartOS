/*
 * Compatibility for older Samsung TVs. Loaded first.
 *
 * This fork targets a 2018 Samsung NU6900 (Tizen 4.0), whose web engine is Chromium 56. The
 * upstream project was written against Chromium 85, so a few things it takes for granted are
 * missing here. JavaScript gaps are filled below; CSS gaps (no Grid, no flexbox `gap`) are handled
 * in css/style.css with flex and margins instead.
 */
(function () {
    'use strict';

    // String.prototype.padStart arrived in Chromium 57.
    if (!String.prototype.padStart) {
        String.prototype.padStart = function (length, fill) {
            var s = String(this);
            fill = fill === undefined ? ' ' : String(fill);
            if (s.length >= length || !fill) return s;
            var pad = '';
            while (pad.length < length - s.length) pad += fill;
            return pad.slice(0, length - s.length) + s;
        };
    }

    // String.prototype.padEnd, for symmetry.
    if (!String.prototype.padEnd) {
        String.prototype.padEnd = function (length, fill) {
            var s = String(this);
            fill = fill === undefined ? ' ' : String(fill);
            if (s.length >= length || !fill) return s;
            var pad = '';
            while (pad.length < length - s.length) pad += fill;
            return s + pad.slice(0, length - s.length);
        };
    }

    /*
     * The bundled fonts are variable fonts (one file, every weight). Engines before Chromium 62
     * draw only the file's default weight, so on this TV a bundled font may look too thin or too
     * heavy. LEGACY_FONTS makes the TV's own system font the default there; the bundled ones stay
     * selectable in Settings → Appearance to judge by eye.
     */
    var supports = window.CSS && CSS.supports && CSS.supports('font-variation-settings', 'normal');
    window.LEGACY_FONTS = !supports;
})();
