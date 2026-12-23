/* Time Budget – day start, day end and sleep (04o_day_sleep_build, 2026-12-02; design 02o, feedback row 11).
   Pure rules, shared by the tap screen (timer.html), Plans and Settings. No DOM, no storage.
   Settings (type setting, strings like every other setting):
     sleep_min = '5'  · sleep_max = '10'  (sleep range in hours, half-hour steps; shown, never blocked)
     sleep_after = '16'  (day without a plan: suggest sleep after this many hours awake)
     sleep_notyet = '60' (minutes until the sleep card asks again after "Not yet")
     wake / bed = usual wake-up / usual bedtime (old keys, now separate; they fill new plans and no-plan days)
   v0.11.011 F-097 (Sleep as a category in Plans → Goals):
     sleep_ideal = '8' (hours, half-hour steps, kept inside the range)
     sleep_suggest = switch "Suggest may use sleep time" (true / '1'; default off)
     sleep_goal = minutes per night (missing = the ideal) · sleep_type = 'regular' | 'fixed' | 'open' (missing = regular)
     week record of a Monday: sleep = { 'YYYY-MM-DD': minutes } = exact goal of single nights (date = the bedtime's day)
   Times: minutes for plan values, ms for moments. */
(function (root) {
  'use strict';
  const MIN = 60000, HOUR = 60 * MIN;
  const DEF = { sleep_min: '5', sleep_max: '10', sleep_after: '16', sleep_notyet: '60', sleep_ideal: '8' };
  const TYPES = ['regular', 'fixed', 'open'];
  const GOAL_MAX = 16 * 60;   // v0.11.011 F-097: longest goal of one night (minutes)
  const hm = s => { const m = String(s || '').match(/^(\d{1,2}):(\d{2})$/); return m ? +m[1] * 60 + +m[2] : null; };
  const num = (v, d, lo, hi) => { const x = parseFloat(v); return isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };

  // v0.11.011 F-097: ideal sleep time in hours: half-hour steps, inside the range (min / max in hours)
  function clampIdeal(v, min, max) { return Math.min(max, Math.max(min, Math.round(num(v, 8, 1, 16) * 2) / 2)); }

  // v0.11.011 F-097: the switch "Suggest may use sleep time" as stored (true / 'true' / '1' = on; missing = off)
  const mayUse = v => v === true || v === 'true' || v === '1';
  // get(key, default) = TBData.setting. Returns hours / minutes as numbers; min never above max.
  function cfg(get) {
    const g = (k, d) => { try { return get ? get(k, d) : d; } catch (e) { return d; } };
    let min = num(g('sleep_min', DEF.sleep_min), 5, 1, 16), max = num(g('sleep_max', DEF.sleep_max), 10, 1, 16);
    if (min > max) { const x = min; min = max; max = x; }
    const wake = hm(g('wake', '07:00')), bed = hm(g('bed', '22:30'));
    return { min, max, after: num(g('sleep_after', DEF.sleep_after), 16, 4, 24), notYet: num(g('sleep_notyet', DEF.sleep_notyet), 60, 5, 600),
      wake: wake == null ? 420 : wake, bed: bed == null ? 1350 : bed, ideal: clampIdeal(g('sleep_ideal', DEF.sleep_ideal), min, max) };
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
  /* ---------- v0.11.011 F-097: the Sleep card in Plans → Goals ----------
     Goals are minutes per night and may hold a fraction (a typed week value ÷ 7, so the week stays as typed). */
  // { type, day, set }: set = a goal was saved (before that it follows the ideal)
  function goalCfg(get, ideal) {
    const g = k => { try { const v = get ? get(k, null) : null; return v == null ? null : v; } catch (e) { return null; } };
    const v = parseFloat(g('sleep_goal')), set = isFinite(v), type = g('sleep_type');
    return { type: TYPES.includes(type) ? type : 'regular', day: Math.min(GOAL_MAX, Math.max(0, set ? v : ideal * 60)), set };
  }
  // a goal typed or stepped on the card (value = minutes per night, or per week) → minutes per night; a week value clears that week's exact nights
  function goalInput(value, perDay) {
    return { day: Math.min(GOAL_MAX, Math.max(0, perDay ? value : value / 7)), clearExact: !perDay };
  }
  // one night's exact goal set (min = minutes) or taken back (null) → the week's new map, undefined when none is left
  function exactSet(map, date, min) {
    const out = Object.assign({}, map || {});
    if (min == null) delete out[date]; else out[date] = Math.min(GOAL_MAX, Math.max(0, Math.round(min)));
    return Object.keys(out).length ? out : undefined;
  }
  const pad = n => String(n).padStart(2, '0');
  const isoOf = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  // wall clock: minute `min` of the date (may be over 1440) → ms, also across a daylight saving change
  function atMin(iso, min) { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d, 0, min).getTime(); }
  function plusDays(iso, n) { const [y, m, d] = iso.split('-').map(Number); return isoOf(new Date(y, m - 1, d + n, 12)); }
  const appDay = ms => { const d = new Date(ms); if (d.getHours() < 4) d.setDate(d.getDate() - 1); return isoOf(d); };   // like TBDefaults.dayKey
  const TOUCH = MIN;   // pieces this close are one sleep

  // the taps of Sleep as whole sleeps: pieces of one tap and pieces that touch are merged (ms = time actually slept, running = up to now)
  function sleeps(entries, now) {
    const list = (entries || []).filter(e => e && !e.deleted && (e.cat || e.tile) === 'sleep' && e.start != null && e.start <= now)
      .map(e => ({ tap: e.tap || null, start: e.start, end: e.end != null ? e.end : now, running: e.end == null }))
      .sort((a, b) => a.start - b.start);
    const out = [], byTap = new Map();
    list.forEach(p => {
      const last = out[out.length - 1];
      let s = (p.tap && byTap.get(p.tap)) || (last && p.start <= last.end + TOUCH ? last : null);
      if (!s) { s = { start: p.start, end: p.end, ms: Math.max(0, p.end - p.start), running: p.running }; out.push(s); }
      else { s.ms += Math.max(0, p.end - Math.max(p.start, s.end)); s.end = Math.max(s.end, p.end); s.running = s.running || p.running; }
      if (p.tap) byTap.set(p.tap, s);
    });
    return out;
  }
  // the planned night of date D (bedtime of D → wake-up of D+1) and the 24 h window its sleeps are looked for in
  function plannedNight(date, frameOf) {
    const bed = frameOf(date).bed, wake = frameOf(plusDays(date, 1)).wake, len = nightLen(bed, wake);
    const start = atMin(date, bed), end = atMin(plusDays(date, 1), wake), mid = (start + end) / 2;
    const clock = ((bed % 1440) + 1440) % 1440, evening = clock >= 18 * 60 || clock <= 6 * 60;
    const from = evening ? atMin(date, 12 * 60) : mid - 12 * HOUR, to = evening ? atMin(plusDays(date, 1), 12 * 60) : mid + 12 * HOUR;
    return { date, bed, wake, len, start, end, mid, from, to };
  }
  // minutes not slept between the planned bedtime and wake-up: the category tapped longest there, or the untapped time
  function wentTo(entries, plan, night, all, now) {
    const gaps = [[plan.start, Math.min(night.start, plan.end)], [Math.max(night.end, plan.start), plan.end]].filter(g => g[1] > g[0]);
    const over = (a, b) => gaps.reduce((x, g) => x + Math.max(0, Math.min(g[1], b) - Math.max(g[0], a)), 0);
    const by = {}; let gap = gaps.reduce((x, g) => x + g[1] - g[0], 0);
    (entries || []).forEach(e => {
      if (!e || e.deleted || e.start == null || e.src === 'unplanned') return;
      const k = e.cat || e.tile; if (k === 'sleep') return;
      const ms = over(e.start, e.end != null ? e.end : now); if (ms > 0) by[k] = (by[k] || 0) + ms;
    });
    all.forEach(s => { if (s !== night) gap -= over(s.start, s.end); });   // a nap in the gap is not lost time
    const top = Object.keys(by).sort((a, b) => by[b] - by[a])[0];
    if (top && Math.round(by[top] / MIN) >= 1) return { k: top, min: Math.round(by[top] / MIN) };
    return Math.round(gap / MIN) >= 1 ? { k: null, min: Math.round(gap / MIN) } : null;
  }
  /* The 7 nights of a week.
     o = { days: [Monday … Sunday], frameOf(date) → { bed, wake } (engine day frames, also next week's Monday),
           entries: the taps, goal: goalCfg(…), ideal: minutes (missing = 8 h), exact: { date: minutes }, now: ms }
     → { nights: [{ date, bed, wake, planLen, from, to, slept, naps, nap, total, goal, exact, state: planned | running | done,
                    noTap, shortBy, tone: short | ok | long | null (no colour), went: { k (null = not tapped), min } | null }],
         goalWeek (sum of the night goals), counted, average (null = nothing to average) }
     v0.11.012 F-107: a goal never changes through what was slept. tone only for a finished, tapped night with a goal:
     short = 5 min or more under the goal; long = 5 min or more over the ideal (over the goal, when that is higher). */
  function weekNights(o) {
    const now = o.now, type = o.goal.type, open = type === 'open', all = sleeps(o.entries, now);
    const ideal = o.ideal != null ? o.ideal : +DEF.sleep_ideal * 60;
    const plans = []; for (let i = -2; i <= 8; i++) plans.push(plannedNight(plusDays(o.days[0], i), o.frameOf));
    // each sleep belongs to one window only (the one whose planned night is closest), so no tap is counted twice
    const mine = new Map(plans.map(p => [p.date, []]));
    all.forEach(s => {
      const m = (s.start + s.end) / 2, hit = plans.filter(p => m >= p.from && m < p.to).sort((a, b) => Math.abs(a.mid - m) - Math.abs(b.mid - m))[0];
      if (hit) mine.get(hit.date).push(s);
    });
    const main = new Map(), used = new Set();
    plans.forEach(p => {
      // while the night is not over, a sleep before the planned bedtime is a nap (running: only when it began over 3 h before it)
      const early = s => now < p.end && (s.running ? now <= p.start && p.start - s.start > 3 * HOUR : s.end <= p.start);
      // under 3 h and completely outside the planned night = only a nap: the night itself has no tap
      const napOnly = s => !s.running && s.ms < 3 * HOUR && (s.end <= p.start || s.start >= p.end);
      const best = mine.get(p.date).filter(s => !early(s) && !napOnly(s)).sort((a, b) => b.ms - a.ms || a.start - b.start)[0];
      if (best) { main.set(p.date, best); used.add(best); }
    });
    const mins = ms => Math.round(ms / MIN);
    const nights = o.days.map(date => {
      const p = plans.find(x => x.date === date), s = main.get(date) || null;
      const naps = all.filter(x => !used.has(x) && appDay(x.start) === date).map(x => ({ from: x.start, to: x.end, len: mins(x.ms) }));
      const nap = naps.reduce((a, x) => a + x.len, 0), slept = s ? mins(s.ms) : null, total = (s ? slept : p.len) + nap;
      const state = !s ? 'planned' : s.running ? 'running' : 'done';
      const exact = type === 'regular' && o.exact && o.exact[date] != null;
      const goal = open ? null : exact ? o.exact[date] : o.goal.day;
      const judged = state === 'done' && goal != null, real = mins(p.end - p.start);
      // on a daylight saving night the clock has an hour less / more: never short for the hour that did not exist
      const lack = judged ? Math.round(real < p.len ? Math.min(goal, real) : goal) - total : 0, shortBy = lack >= 5 ? lack : 0;   // under 5 min is not short
      const tone = !judged ? null : shortBy ? 'short' : total - Math.round(Math.max(ideal, goal)) >= 5 ? 'long' : 'ok';
      return { date, bed: p.bed, wake: p.wake, planLen: p.len, from: s ? s.start : null, to: s ? s.end : null, slept, naps, nap, total, goal, exact, state,
        noTap: !s && now >= p.end, shortBy, tone, went: shortBy > 0 ? wentTo(o.entries, p, s, all, now) : null };
    });
    const add = (list, f) => list.reduce((a, x) => a + f(x), 0);
    const base = nights.filter(n => (open ? n.state === 'done' : n.state !== 'running'));
    return { nights, goalWeek: open ? null : add(nights, n => n.goal),
      counted: add(nights, n => (n.slept || 0) + n.nap), average: base.length ? Math.round(add(base, n => n.total) / base.length) : null };
  }

  function dur(min) { min = Math.round(min); const h = Math.floor(min / 60), m = min % 60; return h ? h + ' h' + (m ? ' ' + String(m).padStart(2, '0') + ' min' : '') : m + ' min'; }   // 04s (C4)
  const hrs = h => (h % 1 ? String(h).replace('.5', '½') : String(h)) + ' h';
  const api = { DEF, TYPES, GOAL_MAX, mayUse, clampIdeal, goalCfg, goalInput, exactSet, plusDays, sleeps, plannedNight, weekNights, MIN, HOUR, cfg, usualLen, nightLen, rangeCheck, expect, gotUp, cue, dur, hrs };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TBSleep = api;
})(typeof window !== 'undefined' ? window : globalThis);
