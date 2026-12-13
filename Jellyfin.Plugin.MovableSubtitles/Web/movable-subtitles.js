/*
 * Movable and Sizable Subtitles for Jellyfin
 * ------------------------------------------
 * Adds a "move / resize subtitles" button to the video player's button bar.
 * Pressing it opens an adjust mode laid over the video:
 *
 *   mouse     drag anywhere to move, scroll wheel to resize
 *   touch     drag with one finger to move, pinch with two to resize
 *   keyboard  arrows to nudge, + / - to resize, 0 to reset, Esc / Enter to close
 *   toolbar   size slider, A- / A+, Reset, Done
 *
 * The position is applied with one generated stylesheet, so it covers every way
 * the web client draws subtitles: the custom ".videoSubtitles" element, the
 * browser's native text track (::cue) and the canvas used for ASS / PGS.
 * Offsets are stored in viewport units, so they survive fullscreen and rotation.
 *
 * This file is ASCII only on purpose (non-ASCII characters are \u escapes), so
 * it cannot be broken by a wrong charset.
 */
(function () {
    'use strict';

    var VERSION = '1.2.0';
    var TAG = '[MovableSubtitles]';

    if (window.__movableSubtitlesLoaded) {
        return;
    }
    window.__movableSubtitlesLoaded = true;
    window.__movableSubtitlesVersion = VERSION;

    var scriptEl = document.currentScript;

    var STORAGE_KEY = 'movableSubtitles.state.v3';
    var STYLE_ID = 'movableSubtitlesStyle';
    var UI_STYLE_ID = 'movableSubtitlesUiStyle';

    // x is in vw (negative = left), y is in vh (negative = up), scale is a factor.
    var LIMITS = { minX: -45, maxX: 45, minY: -90, maxY: 12, minScale: 0.5, maxScale: 3 };

    var config = { enabled: true, rememberPosition: true, defaultScale: 1 };
    var pos = { x: 0, y: 0, scale: 1 };

    var overlayEl = null;
    var floatingBtn = null;
    var isOpen = false;

    function log() {
        try {
            var args = Array.prototype.slice.call(arguments);
            args.unshift(TAG);
            console.log.apply(console, args);
        } catch (e) { /* no console */ }
    }

    function clamp(v, lo, hi) {
        return Math.max(lo, Math.min(hi, v));
    }

    // ------------------------------------------------------------ server base
    function apiBase() {
        var src = (scriptEl && scriptEl.src) || '';
        var i = src.toLowerCase().indexOf('/movablesubtitles/script.js');
        if (i >= 0) {
            return src.substring(0, i);
        }
        try {
            if (window.ApiClient && typeof window.ApiClient.serverAddress === 'function') {
                return window.ApiClient.serverAddress() || '';
            }
        } catch (e) { /* ignore */ }
        return '';
    }

    function fetchConfig() {
        if (typeof fetch !== 'function') {
            return Promise.resolve();
        }
        return fetch(apiBase() + '/MovableSubtitles/config', { cache: 'no-store' })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (cfg) {
                if (!cfg) { return; }
                config.enabled = cfg.Enabled !== false;
                config.rememberPosition = cfg.RememberPosition !== false;
                var size = parseInt(cfg.DefaultFontSize, 10);
                if (size > 0) {
                    config.defaultScale = clamp(size / 100, LIMITS.minScale, LIMITS.maxScale);
                }
            })
            .catch(function () { /* keep defaults */ });
    }

    // ----------------------------------------------------------------- state
    function loadState() {
        pos = { x: 0, y: 0, scale: config.defaultScale };
        if (!config.rememberPosition) { return; }
        try {
            var stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
            if (stored && typeof stored === 'object') {
                setPos(Number(stored.x) || 0, Number(stored.y) || 0, Number(stored.scale) || config.defaultScale);
            }
        } catch (e) { /* corrupt or blocked storage */ }
    }

    function saveState() {
        if (!config.rememberPosition) { return; }
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(pos)); } catch (e) { /* quota / private mode */ }
    }

    function setPos(x, y, scale) {
        pos.x = clamp(x, LIMITS.minX, LIMITS.maxX);
        pos.y = clamp(y, LIMITS.minY, LIMITS.maxY);
        pos.scale = clamp(scale, LIMITS.minScale, LIMITS.maxScale);
    }

    function isNeutral() {
        return Math.abs(pos.x) < 0.01 && Math.abs(pos.y) < 0.01 && Math.abs(pos.scale - 1) < 0.001;
    }

    // ------------------------------------------------- applying the position
    function buildCss() {
        if (isNeutral()) {
            return '';
        }
        var move = 'translate(' + pos.x.toFixed(2) + 'vw,' + pos.y.toFixed(2) + 'vh)';
        var scale = pos.scale.toFixed(3);
        // The web client gives its subtitle containers "font-size: 170%" and sizes the
        // text inside in em, so scaling the container font keeps line wrapping intact.
        var font = (170 * pos.scale).toFixed(1) + '%';
        return ''
            // 1. custom subtitle element (Firefox, iOS, "Custom" subtitle styling)
            + '.videoPlayerContainer .videoSubtitles{transform:' + move + '!important;font-size:' + font + '!important}'
            // 2. ASS / SSA (libass) and PGS are painted on a canvas next to the video
            + '.videoPlayerContainer canvas{transform:' + move + ' scale(' + scale + ')!important;'
            + 'transform-origin:50% 100%!important}'
            // 3. native text tracks (Chrome, Edge, Safari with "Auto"/"Native" styling)
            + 'video.htmlvideoplayer::-webkit-media-text-track-container{transform:' + move + '!important;'
            + 'font-size:' + font + '!important}';
    }

    function applyPos() {
        var el = document.getElementById(STYLE_ID);
        if (!el) {
            el = document.createElement('style');
            el.id = STYLE_ID;
            document.head.appendChild(el);
        }
        var css = buildCss();
        if (el.textContent !== css) {
            el.textContent = css;
        }
        syncOverlay();
    }

    function resetPos() {
        setPos(0, 0, config.defaultScale);
        applyPos();
        saveState();
    }

    // -------------------------------------------------------------- UI styles
    function injectUiStyles() {
        if (document.getElementById(UI_STYLE_ID)) { return; }
        var css = ''
            + '.msub-overlay{position:fixed;top:0;right:0;bottom:0;left:0;z-index:2147483000;display:none;'
            + 'touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;'
            + '-webkit-tap-highlight-color:transparent;cursor:grab;color:#fff;'
            + 'font:14px/1.3 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Noto Sans",sans-serif;'
            + 'background:rgba(0,0,0,.18);box-shadow:inset 0 0 0 2px rgba(0,164,220,.8)}'
            + '.msub-overlay.msub-open{display:block}'
            + '.msub-overlay.msub-dragging{cursor:grabbing}'
            // A small marker, not an outline: the exact subtitle box depends on the renderer.
            + '.msub-guide{position:absolute;left:50%;bottom:11vh;display:flex;align-items:center;gap:.4em;'
            + 'padding:.3em .8em;border:2px dashed rgba(255,255,255,.8);border-radius:999px;'
            + 'background:rgba(0,164,220,.35);font-weight:600;white-space:nowrap;text-shadow:0 1px 2px #000;'
            + 'pointer-events:none;opacity:.9}'
            + '.msub-guide svg{width:1.1em;height:1.1em;fill:currentColor;flex:0 0 auto}'
            + '.msub-bar{position:absolute;top:calc(env(safe-area-inset-top,0px) + 10px);left:50%;'
            + 'transform:translateX(-50%);display:flex;align-items:center;gap:8px;box-sizing:border-box;'
            + 'max-width:calc(100vw - 16px);padding:8px 10px;border-radius:14px;background:rgba(24,24,24,.94);'
            + 'border:1px solid rgba(255,255,255,.18);box-shadow:0 6px 24px rgba(0,0,0,.55);cursor:default;'
            + 'touch-action:manipulation}'
            + '.msub-bar button{flex:0 0 auto;min-width:44px;height:44px;padding:0 12px;border-radius:10px;'
            + 'border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.1);color:#fff;'
            + 'font:600 15px/1 inherit;font-family:inherit;cursor:pointer;margin:0}'
            + '.msub-bar button:hover{background:rgba(255,255,255,.2)}'
            + '.msub-bar button:active{background:#00a4dc}'
            + '.msub-bar button:focus-visible{outline:2px solid #00a4dc;outline-offset:2px}'
            + '.msub-bar .msub-done{background:#00a4dc;border-color:#00a4dc}'
            + '.msub-bar .msub-done:hover{background:#19b4e8}'
            + '.msub-bar input[type=range]{flex:1 1 9em;min-width:5em;width:11em;height:44px;margin:0;'
            + 'accent-color:#00a4dc;cursor:pointer;touch-action:pan-x;background:transparent}'
            + '.msub-pct{flex:0 0 auto;min-width:3.2em;text-align:center;font-weight:600;'
            + 'font-variant-numeric:tabular-nums}'
            + '.msub-hint{position:absolute;left:50%;top:calc(env(safe-area-inset-top,0px) + 76px);'
            + 'transform:translateX(-50%);max-width:calc(100vw - 24px);padding:6px 12px;border-radius:999px;'
            + 'background:rgba(0,0,0,.6);text-align:center;pointer-events:none;font-size:13px;'
            + 'animation:msub-hint-out .5s ease 6s forwards}'
            + '@keyframes msub-hint-out{to{opacity:0;visibility:hidden}}'
            + '.msub-hint-touch{display:none}'
            + '@media (hover:none),(pointer:coarse){.msub-hint-mouse{display:none}.msub-hint-touch{display:inline}}'
            + '@media (max-width:560px){.msub-bar{gap:6px;padding:6px}.msub-bar button{padding:0 9px}'
            + '.msub-bar input[type=range]{min-width:3.5em}.msub-pct{display:none}'
            + '.msub-hint{top:calc(env(safe-area-inset-top,0px) + 70px)}}'
            + '.btnMovableSubtitles svg{width:1em;height:1em;display:block;fill:currentColor}'
            + '.msub-floating{position:fixed;z-index:2147482000;right:12px;'
            + 'top:calc(env(safe-area-inset-top,0px) + 64px);width:44px;height:44px;border-radius:50%;'
            + 'border:1px solid rgba(255,255,255,.3);background:rgba(0,0,0,.6);color:#fff;cursor:pointer;'
            + 'display:none;align-items:center;justify-content:center;padding:0;font-size:22px}'
            + '.msub-floating svg{width:1em;height:1em;fill:currentColor}';
        var el = document.createElement('style');
        el.id = UI_STYLE_ID;
        el.textContent = css;
        document.head.appendChild(el);
    }

    var ICON_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">'
        + '<path d="M10 9h4V6h3l-5-5-5 5h3v3zm-1 1H6V7l-5 5 5 5v-3h3v-4zm14 2l-5-5v3h-3v4h3v3l5-5z'
        + 'm-9 3h-4v3H7l5 5 5-5h-3v-3z"/></svg>';

    var TITLE = 'Move / resize subtitles';

    // ---------------------------------------------------------------- overlay
    function buildOverlay() {
        if (overlayEl) { return; }
        overlayEl = document.createElement('div');
        overlayEl.className = 'msub-overlay';
        overlayEl.setAttribute('role', 'dialog');
        overlayEl.setAttribute('aria-label', 'Adjust subtitle position and size');
        overlayEl.innerHTML = ''
            + '<div class="msub-guide">' + ICON_SVG + '<span>Subtitles</span></div>'
            + '<div class="msub-bar">'
            + '<button type="button" data-act="smaller" aria-label="Smaller subtitles">A\u2212</button>'
            + '<input type="range" min="50" max="300" step="5" aria-label="Subtitle size">'
            + '<button type="button" data-act="larger" aria-label="Larger subtitles">A+</button>'
            + '<span class="msub-pct">100%</span>'
            + '<button type="button" data-act="reset">Reset</button>'
            + '<button type="button" data-act="done" class="msub-done">Done</button>'
            + '</div>'
            + '<div class="msub-hint">'
            + '<span class="msub-hint-mouse">Drag to move \u00b7 scroll to resize \u00b7 arrow keys to nudge</span>'
            + '<span class="msub-hint-touch">Drag to move \u00b7 pinch to resize</span>'
            + '</div>';
        document.body.appendChild(overlayEl);

        var bar = overlayEl.querySelector('.msub-bar');
        var slider = overlayEl.querySelector('input[type=range]');

        bar.addEventListener('click', function (e) {
            var btn = e.target.closest ? e.target.closest('button[data-act]') : null;
            if (!btn) { return; }
            var act = btn.getAttribute('data-act');
            if (act === 'smaller') { changeScale(-0.05); }
            else if (act === 'larger') { changeScale(0.05); }
            else if (act === 'reset') { resetPos(); }
            else if (act === 'done') { close(); }
        });

        slider.addEventListener('input', function () {
            setPos(pos.x, pos.y, parseInt(slider.value, 10) / 100);
            applyPos();
        });
        slider.addEventListener('change', saveState);

        bindGestures(bar);

        // Nothing that happens in adjust mode should reach the player underneath
        // (a click there would pause the video or toggle the on-screen controls).
        ['click', 'dblclick', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'contextmenu'].forEach(function (type) {
            overlayEl.addEventListener(type, function (e) { e.stopPropagation(); });
        });
    }

    function bindGestures(bar) {
        var pointers = {};
        var count = 0;
        var gesture = null;

        function points() {
            return Object.keys(pointers).map(function (k) { return pointers[k]; });
        }

        function begin() {
            var pts = points();
            if (!pts.length) { gesture = null; return; }
            var cx = 0, cy = 0;
            pts.forEach(function (p) { cx += p.x; cy += p.y; });
            gesture = {
                cx: cx / pts.length,
                cy: cy / pts.length,
                dist: pts.length > 1 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0,
                x: pos.x, y: pos.y, scale: pos.scale
            };
        }

        function end(e) {
            if (!pointers[e.pointerId]) { return; }
            delete pointers[e.pointerId];
            count--;
            try { overlayEl.releasePointerCapture(e.pointerId); } catch (err) { /* already released */ }
            if (count > 0) {
                begin();
            } else {
                count = 0;
                gesture = null;
                overlayEl.classList.remove('msub-dragging');
                saveState();
            }
        }

        overlayEl.addEventListener('pointerdown', function (e) {
            if (bar.contains(e.target)) { return; }
            if (e.pointerType === 'mouse' && e.button !== 0) { return; }
            e.preventDefault();
            e.stopPropagation();
            try { overlayEl.setPointerCapture(e.pointerId); } catch (err) { /* not supported */ }
            pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
            count++;
            overlayEl.classList.add('msub-dragging');
            begin();
        });

        overlayEl.addEventListener('pointermove', function (e) {
            if (!pointers[e.pointerId] || !gesture) { return; }
            e.preventDefault();
            e.stopPropagation();
            pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
            var pts = points();
            var cx = 0, cy = 0;
            pts.forEach(function (p) { cx += p.x; cy += p.y; });
            cx /= pts.length;
            cy /= pts.length;
            var scale = gesture.scale;
            if (pts.length > 1 && gesture.dist > 0) {
                scale = gesture.scale * Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) / gesture.dist;
            }
            setPos(
                gesture.x + (cx - gesture.cx) / window.innerWidth * 100,
                gesture.y + (cy - gesture.cy) / window.innerHeight * 100,
                scale);
            applyPos();
        });

        overlayEl.addEventListener('pointerup', end);
        overlayEl.addEventListener('pointercancel', end);

        overlayEl.addEventListener('wheel', function (e) {
            e.preventDefault();
            e.stopPropagation();
            if (bar.contains(e.target)) { return; }
            changeScale(e.deltaY < 0 ? 0.05 : -0.05);
        }, { passive: false });

        // iOS Safari: keep a pinch from zooming the page instead of the subtitles.
        ['gesturestart', 'gesturechange', 'gestureend'].forEach(function (type) {
            overlayEl.addEventListener(type, function (e) { e.preventDefault(); });
        });
    }

    function changeScale(delta) {
        // Snap to the 5% grid so the buttons, wheel and slider agree.
        var next = Math.round((pos.scale + delta) * 20) / 20;
        setPos(pos.x, pos.y, next);
        applyPos();
        saveState();
    }

    function nudge(dx, dy) {
        setPos(pos.x + dx, pos.y + dy, pos.scale);
        applyPos();
        saveState();
    }

    function syncOverlay() {
        if (!overlayEl) { return; }
        var guide = overlayEl.querySelector('.msub-guide');
        guide.style.transform = 'translate(calc(-50% + ' + pos.x.toFixed(2) + 'vw),' + pos.y.toFixed(2) + 'vh)';
        guide.style.fontSize = (0.6 + pos.scale * 0.5).toFixed(3) + 'em';
        var pct = Math.round(pos.scale * 100);
        overlayEl.querySelector('.msub-pct').textContent = pct + '%';
        var slider = overlayEl.querySelector('input[type=range]');
        if (document.activeElement !== slider || parseInt(slider.value, 10) !== pct) {
            slider.value = String(pct);
        }
    }

    function onKeyDown(e) {
        if (!isOpen || e.ctrlKey || e.metaKey || e.altKey) { return; }
        var step = e.shiftKey ? 5 : 1;
        var handled = true;
        switch (e.key) {
            case 'ArrowUp': nudge(0, -step); break;
            case 'ArrowDown': nudge(0, step); break;
            case 'ArrowLeft': nudge(-step, 0); break;
            case 'ArrowRight': nudge(step, 0); break;
            case '+': case '=': changeScale(0.05); break;
            case '-': case '_': changeScale(-0.05); break;
            case '0': resetPos(); break;
            case 'Escape': case 'Enter': close(); break;
            default: handled = false;
        }
        if (handled) {
            e.preventDefault();
            e.stopImmediatePropagation();
        }
    }

    function open() {
        if (!config.enabled || isOpen) { return; }
        injectUiStyles();
        buildOverlay();
        isOpen = true;
        overlayEl.classList.add('msub-open');
        syncOverlay();
        if (document.activeElement && document.activeElement.blur) {
            document.activeElement.blur();
        }
        window.addEventListener('keydown', onKeyDown, true);
    }

    function close() {
        if (!isOpen) { return; }
        isOpen = false;
        overlayEl.classList.remove('msub-open', 'msub-dragging');
        window.removeEventListener('keydown', onKeyDown, true);
        saveState();
    }

    function toggle() {
        if (isOpen) { close(); } else { open(); }
    }

    // ---------------------------------------------------------- entry points
    function onButtonClick(e) {
        e.preventDefault();
        e.stopPropagation();
        toggle();
    }

    function createOsdButton() {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('is', 'paper-icon-button-light');
        btn.className = 'btnMovableSubtitles autoSize paper-icon-button-light';
        btn.title = TITLE;
        btn.setAttribute('aria-label', TITLE);
        // Same wrapper classes as the player's own buttons, so the web client's CSS sizes
        // this one identically; the icon itself is an inline SVG (no icon font needed).
        btn.innerHTML = '<span class="xlargePaperIconButton material-icons" aria-hidden="true">' + ICON_SVG + '</span>';
        btn.addEventListener('click', onButtonClick);
        return btn;
    }

    function ensureFloatingButton(show) {
        if (!show) {
            if (floatingBtn) { floatingBtn.style.display = 'none'; }
            return;
        }
        if (!floatingBtn) {
            floatingBtn = document.createElement('button');
            floatingBtn.type = 'button';
            floatingBtn.className = 'msub-floating';
            floatingBtn.title = TITLE;
            floatingBtn.setAttribute('aria-label', TITLE);
            floatingBtn.innerHTML = ICON_SVG;
            floatingBtn.addEventListener('click', onButtonClick);
        }
        if (!floatingBtn.isConnected) {
            document.body.appendChild(floatingBtn);
        }
        floatingBtn.style.display = 'flex';
    }

    // Puts the button into the player's own button bar (next to the subtitle
    // button). If this web client has no such bar, fall back to a floating button.
    function ensureEntryPoints() {
        var hasVideo = !!document.querySelector('.videoPlayerContainer video, video.htmlvideoplayer');
        var bars = document.querySelectorAll('.videoOsdBottom .buttons');
        for (var i = 0; i < bars.length; i++) {
            var bar = bars[i];
            if (bar.querySelector('.btnMovableSubtitles')) { continue; }
            var anchor = bar.querySelector('.btnSubtitles');
            var btn = createOsdButton();
            if (anchor && anchor.parentNode) {
                anchor.parentNode.insertBefore(btn, anchor);
            } else {
                bar.appendChild(btn);
            }
            log('button added to the player controls');
        }
        ensureFloatingButton(hasVideo && bars.length === 0);
        if (!hasVideo && isOpen) {
            close();
        }
    }

    function watchDom() {
        var scheduled = false;
        var observer = new MutationObserver(function () {
            if (scheduled) { return; }
            scheduled = true;
            setTimeout(function () {
                scheduled = false;
                ensureEntryPoints();
            }, 200);
        });
        observer.observe(document.body, { childList: true, subtree: true });
    }

    function start() {
        fetchConfig().then(function () {
            if (!config.enabled) {
                log('disabled in the plugin settings');
                return;
            }
            injectUiStyles();
            loadState();
            applyPos();
            ensureEntryPoints();
            watchDom();
            window.MovableSubtitles = {
                version: VERSION,
                open: open,
                close: close,
                toggle: toggle,
                reset: resetPos,
                get: function () { return { x: pos.x, y: pos.y, scale: pos.scale }; },
                set: function (x, y, scale) { setPos(x, y, scale); applyPos(); saveState(); }
            };
            log('ready v' + VERSION);
        });
    }

    log('script loaded v' + VERSION);
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start);
    } else {
        start();
    }
})();
