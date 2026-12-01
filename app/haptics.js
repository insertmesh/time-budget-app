/* Vibration (04l, 2026-12-01). Android phones only: navigator.vibrate; iPhone and PC browsers have none, so every call is skipped silently there.
   Settings (Alarms & notifications): vibrate (bool, default true) · vibpat short / double / long (default short).
   Sounds are not built yet, so "Vibrate when sound is off" means: the alert moments vibrate whenever vibrate is on.
   tap()   = 18 ms tick on a tile tap (same as mockup v5).
   alert() = the chosen pattern, for in-app alert moments (bedtime card, morning card, missed tap, a bar that runs out). */
(function (root) {
  'use strict';
  const PATTERNS = { short: [200], double: [150, 100, 150], long: [600] };
  let on = true, pattern = 'short';
  const truthy = v => v !== false && v !== 'false' && v !== 0 && v !== '0';
  function can() { try { return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function'; } catch (e) { return false; } }
  function buzz(p) { if (!on || !can()) return false; try { return navigator.vibrate(p); } catch (e) { return false; } }
  function configure(o) { if (!o) return; if ('vibrate' in o) on = truthy(o.vibrate); if (o.pattern && PATTERNS[o.pattern]) pattern = o.pattern; }
  const api = {
    PATTERNS, configure, can,
    tap() { return buzz(18); },
    alert(p) { return buzz(PATTERNS[p] || PATTERNS[pattern]); },
    test(p) { const was = on; on = true; const r = buzz(PATTERNS[p] || PATTERNS[pattern]); on = was; return r; },   // Settings ▶ button: always tries
    state() { return { on, pattern }; }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TBHaptics = api;
})(typeof self !== 'undefined' ? self : this);
