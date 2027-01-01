/* Vibration (04l, 2026-12-01). Android phones only: navigator.vibrate; iPhone and PC browsers have none, so every call is skipped silently there.
   Settings: "Vibrate on tile taps" (vib_tap) switches tap(). Whether an alert vibrates is decided by the caller (TBSounds.outputs).
   tap()        = 18 ms tick on a tile tap, only when tile tap vibration is on
   notice(kind) = the fixed pattern of an alert: 'missed' or 'check'
   testTap()    = Settings ▶ test of the tile tap: always tries */
(function (root) {
  'use strict';
  const PATTERNS = { tap: 18, missed: [500, 200, 500], check: [120, 120, 120, 120, 120] };
  let tapOn = true;
  const truthy = v => v !== false && v !== 'false' && v !== 0 && v !== '0';
  function can() { try { return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function'; } catch (e) { return false; } }
  function buzz(p) { if (p === undefined || !can()) return false; try { return navigator.vibrate(p); } catch (e) { return false; } }
  const api = {
    PATTERNS, can,
    configure(o) { if (o && 'tap' in o) tapOn = truthy(o.tap); },
    tap() { return tapOn && buzz(PATTERNS.tap); },
    notice(kind) { return kind !== 'tap' && buzz(PATTERNS[kind]); },
    testTap() { return buzz(PATTERNS.tap); },
    state() { return { tapOn }; }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TBHaptics = api;
})(typeof self !== 'undefined' ? self : this);
