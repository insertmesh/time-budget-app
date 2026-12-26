/* Vibration (04l, 2026-12-01). Android phones only: navigator.vibrate; iPhone and PC browsers have none, so every call is skipped silently there.
   Settings (Alarms & notifications): vibrate (bool, default true) · vibpat short / double / long (default short).
   "Vibrate when sound is off": an alert moment vibrates when that alert's sound is off, or always with "Also vibrate when sound is on".
   tap()   = 18 ms tick on a tile tap (same as mockup v5).
   alert() = the chosen pattern · alertFor(soundOn) = the same for an in-app alert moment (bedtime card, morning card, missed tap,
   a wait that runs out, a notification), following the rule above. */
(function (root) {
  'use strict';
  const PATTERNS = { short: [200], double: [150, 100, 150], long: [600] };
  let on = true, pattern = 'short', always = false;
  const truthy = v => v !== false && v !== 'false' && v !== 0 && v !== '0';
  function can() { try { return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function'; } catch (e) { return false; } }
  function buzz(p) { if (!on || !can()) return false; try { return navigator.vibrate(p); } catch (e) { return false; } }
  function configure(o) { if (!o) return; if ('vibrate' in o) on = truthy(o.vibrate); if (o.pattern && PATTERNS[o.pattern]) pattern = o.pattern; if ('always' in o) always = truthy(o.always); }
  const api = {
    PATTERNS, configure, can,
    tap() { return buzz(18); },
    alert(p) { return buzz(PATTERNS[p] || PATTERNS[pattern]); },
    alertFor(soundOn) { return soundOn && !always ? false : api.alert(); },
    test(p) { const was = on; on = true; const r = buzz(PATTERNS[p] || PATTERNS[pattern]); on = was; return r; },   // Settings ▶ button: always tries
    state() { return { on, pattern, always }; }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TBHaptics = api;
})(typeof self !== 'undefined' ? self : this);
