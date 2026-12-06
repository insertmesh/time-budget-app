/* Time Budget – day start, day end and sleep (04o_day_sleep_build, 2026-12-02; design 02o, feedback row 11).
   Pure rules, shared by the tap screen (timer.html), Plans and Settings. No DOM, no storage.
   Settings (type setting, strings like every other setting):
     sleep_min = '5'  · sleep_max = '10'  (sleep range in hours, half-hour steps; shown, never blocked)
     sleep_after = '16'  (day without a plan: suggest sleep after this many hours awake)
     sleep_notyet = '60' (minutes until the sleep card asks again after "Not yet")
     wake / bed = usual wake-up / usual bedtime (old keys, now separate; they fill new plans and no-plan days)
   Times: minutes for plan values, ms for moments. */
(function (root) {
  'use strict';
  const MIN = 60000, HOUR = 60 * MIN;
  const DEF = { sleep_min: '5', sleep_max: '10', sleep_after: '16', sleep_notyet: '60' };
  const hm = s => { const m = String(s || '').match(/^(\d{1,2}):(\d{2})$/); return m ? +m[1] * 60 + +m[2] : null; };
  const num = (v, d, lo, hi) => { const x = parseFloat(v); return isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };

  // get(key, default) = TBData.setting. Returns hours / minutes as numbers; min never above max.
  function cfg(get) {
    const g = (k, d) => { try { return get ? get(k, d) : d; } catch (e) { return d; } };
    let min = num(g('sleep_min', DEF.sleep_min), 5, 1, 16), max = num(g('sleep_max', DEF.sleep_max), 10, 1, 16);
    if (min > max) { const x = min; min = max; max = x; }
    const wake = hm(g('wake', '07:00')), bed = hm(g('bed', '22:30'));
    return { min, max, after: num(g('sleep_after', DEF.sleep_after), 16, 4, 24), notYet: num(g('sleep_notyet', DEF.sleep_notyet), 60, 5, 600),
      wake: wake == null ? 420 : wake, bed: bed == null ? 1350 : bed };
  }
  // usual sleep length in minutes = usual wake-up − usual bedtime, kept inside the range
  function usualLen(c) {
    let l = (c.wake - c.bed) % 1440; if (l <= 0) l += 1440;
    return Math.min(c.max * 60, Math.max(c.min * 60, l));
  }
  // sleep from bedtime (minutes of its day, may be over 1440) to the next day's wake-up (minutes of that day)
  function nightLen(bed, nextWake) { return nextWake + 1440 - bed; }
  // 'short' | 'long' | null for a sleep length in minutes
  function rangeCheck(c, len) { return len < c.min * 60 ? 'short' : len > c.max * 60 ? 'long' : null; }
  // Sleep started at `start` and no planned wake-up: expected = start + usual length; latest = start + range top
  function expect(c, start) { return { exp: start + usualLen(c) * MIN, max: start + c.max * HOUR }; }

  /* When you got up: the end of your last Sleep, or the "I'm up" tap during it (wokeAt), whichever is first.
     Sleep still running → null. No Sleep in the last 24 h → the start of your first entry since dayFrom (or null). */
  function gotUp(entries, t, wokeAt, dayFrom) {
    let last = null;
    for (let i = entries.length - 1; i >= 0; i--) { const e = entries[i]; if (e.tile === 'sleep' && e.start <= t) { last = e; break; } }
    if (last && last.end == null) return null;
    if (last) {
      let first = last; const same = entries.filter(e => e.tile === 'sleep' && e.tap && e.tap === last.tap);
      if (same.length) first = same.reduce((a, e) => e.start < a.start ? e : a, same[0]);
      let up = last.end;
      if (wokeAt != null && wokeAt >= first.start && wokeAt < up) up = wokeAt;
      if (up > t - 24 * HOUR) return up;
    }
    if (dayFrom == null) return null;
    const f = entries.find(e => e.start >= dayFrom && e.start <= t && e.tile !== 'sleep');
    return f ? f.start : null;
  }
  /* The day-without-a-plan sleep cue at moment t.
     up = gotUp(…), snooze = "ask again" moment after Not yet (or null).
     → { at: suggested sleep moment, line: show "Sleep suggested at" (from 1 h before), over: ms past it, card: show the card now } */
  function cue(c, up, t, snooze) {
    if (up == null) return null;
    const at = up + c.after * HOUR;
    return { at, line: t >= at - HOUR && t < at, over: Math.max(0, t - at), card: t >= at && !(snooze != null && t < snooze) };
  }
  function dur(min) { min = Math.round(min); const h = Math.floor(min / 60), m = min % 60; return h ? h + ' h' + (m ? ' ' + String(m).padStart(2, '0') + ' min' : '') : m + ' min'; }   // 04s (C4)
  const hrs = h => (h % 1 ? String(h).replace('.5', '½') : String(h)) + ' h';
  const api = { DEF, MIN, HOUR, cfg, usualLen, nightLen, rangeCheck, expect, gotUp, cue, dur, hrs };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TBSleep = api;
})(typeof window !== 'undefined' ? window : globalThis);
