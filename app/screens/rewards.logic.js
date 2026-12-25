/* Time Budget – Rewards logic (step 04h3, 2026-11-26). Pure functions; needs checkin.logic.js (window.TBCheckin / require).
   Used by app/screens/rewards.html; tested by tests/rewards.test.js. Browser: window.TBRewards · Node: module.exports. */
(function (root) {
  'use strict';
  const C = typeof module !== 'undefined' && module.exports ? require('./checkin.logic.js') : root.TBCheckin;
  // 04q7: the Plans engine decides "planned week" (02q rule 8). Node: required; browser: window.TBPlanEngine (rewards.html loads it).
  const engine = () => (typeof module !== 'undefined' && module.exports ? require('../data/plan_engine.js') : root.TBPlanEngine) || null;

  const THEMES = [
    { id: 'felt', name: 'Felt', note: 'main style', price: 0 },
    { id: 'lino', name: 'Lino bold', note: 'bold print, thick black lines', price: 200 },
    { id: 'riso', name: 'Riso misprint', note: 'strong colour, off-register print', price: 200 },
    { id: 'chalk', name: 'Chalk board', note: 'dark "night" theme', price: 150 }
  ];
  const SOUNDS = [
    { id: 'felt', name: 'Felt', note: 'soft pops, "mmm", whoosh', price: 0 },
    { id: 'synth', name: 'Synth', note: 'little blips + chords, one per category', price: 80 },
    { id: 'chalk', name: 'Chalk', note: 'scratches, taps', price: 80 },
    { id: 'silly', name: 'Silly', note: 'boings, kazoo for "Damn."', price: 60 }
  ];
  const STARTER_TREATS = [['Pizza night', 300, 90], ['Guilt-free gaming 1 h', 100, 60], ['Long bath', 80, 45], ['Synth noodling, no goal', 120, 60]];
  const SLOT_MIN = 60;   // 1 h freed → one treat slot
  const PLANNED_BONUS = 10;   // 04q7: points once per planned week (02q rule 8)

  // owned = felt (theme + sound) + every reward_unlock (D15) + free themes (04m: TBDefaults.freeThemes(), e.g. all while testing)
  function owned(unlocks, freeThemes) {
    const s = new Set(['theme_felt', 'sound_felt']);
    (freeThemes || []).forEach(id => s.add('theme_' + id));
    (unlocks || []).forEach(u => s.add(u.id));
    return s;
  }

  // minutes per category in [from, to) from taps (recategorised `cat` wins) + sorted gap rows of checkins
  function catMinutes(entries, checkins, from, to, now) {
    const o = {};
    (entries || []).forEach(e => {
      const c = C.catOf(e); if (c === 'sleep') return;
      const m = C.mins(Math.max(e.start, from), Math.min(C.endOf(e, now), to));
      if (m > 0) o[c] = (o[c] || 0) + m;
    });
    (checkins || []).forEach(k => (k.rows || []).forEach(r => {
      if (r.entry || !r.cat || r.cat === 'sleep') return;
      const m = C.mins(Math.max(r.from, from), Math.min(r.to, to));
      if (m > 0) o[r.cat] = (o[r.cat] || 0) + m;
    }));
    return o;
  }
  const topCat = mins => { let best = null, bm = 0; Object.keys(mins).forEach(k => { if (k !== 'stuck' && mins[k] > bm) { bm = mins[k]; best = k; } }); return best; };

  // one piece per checked-out day: { date, cat (biggest category) , score }
  function dayPiece(date, entries, checkins, now) {
    const mine = (checkins || []).filter(c => c.date === date && !c.open);
    if (!mine.length) return null;
    const from = C.dayStartMs(date), to = C.dayStartMs(C.addDays(date, 1));
    const ev = mine.find(c => c.kind === 'evening') || mine[0];
    return { date, cat: topCat(catMinutes(entries, mine, from, to, now)), score: ev.score };
  }

  // milestones (rewards v3): [icon, name, desc, have, need]
  function milestones(o) {
    const closed = (o.checkins || []).filter(c => !c.open);
    const dates = [...new Set(closed.map(c => c.date))];
    const byWeek = {}, byMonth = {};
    dates.forEach(d => { const w = C.weekStart(d), m = d.slice(0, 7); byWeek[w] = (byWeek[w] || 0) + 1; byMonth[m] = (byMonth[m] || 0) + 1; });
    const maxOf = x => Math.max(0, ...Object.values(x));
    const honest = closed.reduce((a, c) => a + (c.rows || []).filter(r => !r.auto && (r.type === 'stuck' || r.reason)).length, 0);
    const planned = (o.events || []).filter(e => e.why === 'planahead').length;
    const pweeks = (o.events || []).filter(e => e.why === 'plannedweek').length;   // 04q7
    const sk = o.skin;
    return [
      ['🏁', 'First day', 'First daily check done', Math.min(1, dates.length), 1],
      ['🗓️', sk.week.replace('!', ''), '7 days in one week', Math.min(7, maxOf(byWeek)), 7],
      ['🧩', sk.month, '28 days in a month', Math.min(28, maxOf(byMonth)), 28],
      ['📅', 'Planner', 'Plan ahead 10 times', Math.min(10, planned), 10],
      ['🔗', 'Connected', 'Calendar synced', o.calendar ? 1 : 0, 1],
      ['❓', 'Honest', 'Sort 20 Stuck times', Math.min(20, honest), 20],
      ['★', 'Planned weeks', '4 weeks with nothing over or unplanned', Math.min(4, pweeks), 4]   // 04q7 (02q rule 8)
    ];
  }

  /* LEGACY (04q7: rewards.html no longer uses it; treat slots come from a planned week, weekStatus below).
     freed minutes this week (rewards v3 "Real-life treats"): for every checked-out day of the week, every plan block whose subcategory
     has a cap goal ("want less") that you used LESS than planned frees the difference. Minus 1 h for every treat slot already made this week. */
  function freed(o) {
    const { weekStartDate, entries, checkins, plans, cap, subs, slots, now } = o;
    let total = 0;
    for (let i = 0; i < 7; i++) {
      const date = C.addDays(weekStartDate, i);
      if (!(checkins || []).some(c => c.date === date && !c.open)) continue;
      const p = plans(date); if (!p) continue;
      const plannedBy = {};
      p.blocks.forEach(b => { const sid = b.sub || (b.d ? (subs.find(s => s.cat === b.k && s.name === b.d) || {}).id : null); if (sid && cap.has(sid)) plannedBy[sid] = (plannedBy[sid] || 0) + b.dur; });
      if (!Object.keys(plannedBy).length) continue;
      const from = C.dayStartMs(date), to = C.dayStartMs(C.addDays(date, 1)), real = {};
      (entries || []).forEach(e => { const sid = C.subIdOf(e, subs); if (sid && plannedBy[sid] != null) real[sid] = (real[sid] || 0) + C.mins(Math.max(e.start, from), Math.min(C.endOf(e, now), to)); });
      Object.keys(plannedBy).forEach(sid => { total += Math.max(0, plannedBy[sid] - (real[sid] || 0)); });
    }
    const used = (slots || []).filter(s => !s.undone && C.weekStart(s.date) === weekStartDate).length * SLOT_MIN;
    return { total, used, left: Math.max(0, total - used) };
  }
  /* 04q7 (02q rule 8): a week counts as planned when nothing is over, nothing is unplanned and the buffer is at most
     Settings `plannedmax` (8 h). week = TBPlanEngine.planWeek(...) result. Buffer above the limit counts as unplanned (02q v3 rule 8).
     → { planned, over, unplanned, buffer, max, extra } in minutes; null without a week. */
  function weekStatus(week) {
    const E = engine();
    if (!week || !E) return null;
    const max = week.settings && week.settings.plannedmax != null ? week.settings.plannedmax : E.SETTINGS.plannedmax;
    const over = Math.max(0, week.over || 0), unplanned = Math.max(0, week.unplanned || 0), buffer = Math.max(0, week.buffer || 0);
    return { planned: E.plannedWeek(week), over, unplanned, buffer, max, extra: Math.max(0, buffer - max) };
  }
  // the points event for a planned week (once per week, ref = its Monday); null if not planned or already given
  function plannedEvent(status, weekStartDate, events, at) {
    if (!status || !status.planned) return null;
    if ((events || []).some(e => e.why === 'plannedweek' && e.ref === weekStartDate)) return null;
    return { id: 'rw_plannedweek_' + weekStartDate, at, points: PLANNED_BONUS, why: 'plannedweek', ref: weekStartDate };
  }
  // the slot goes on the next Saturday (or Sunday if today is Saturday/Sunday after 19:00) at 19:00
  function slotDate(today, nowMin) {
    const wd = C.weekday(today);
    if (wd === 6 && nowMin < 19 * 60) return today;
    if (wd === 6) return C.addDays(today, 1);
    if (wd === 0) return nowMin < 19 * 60 ? today : C.addDays(today, 6);
    return C.addDays(today, 6 - wd);
  }

  // ---------- Guess your week ----------
  const gPts = (g, r) => { const d = Math.abs(g - r); return d <= 1 ? [3, 'Spot on!'] : d <= 3 ? [2, 'Close!'] : [1, 'Time flies, huh?']; };
  const hfmt = h => { const m = Math.round(h * 60); const t = (Math.floor(m / 60) ? Math.floor(m / 60) + ' h' : '') + (m % 60 ? ' ' + (m % 60) + ' min' : ''); return t.trim() || '0 h'; };
  const half = h => Math.round(h * 2) / 2;
  /* pick 3 categories: one you want less (most real hours among categories with a cap goal), one you want more (biggest shortfall vs plan
     among the others), one random (seeded by the week, so it stays the same on reload). real/plan in hours. */
  function guessCats(real, plan, capCats, seed) {
    const cats = C.NAMES ? Object.keys(C.NAMES).filter(k => k !== 'sleep' && k !== 'stuck') : [];
    const pick = [];
    // 04q7: no cap goals since 02q → without one, the first pick is the category with the most real hours ("most time")
    const capped = cats.filter(c => capCats && capCats.has(c)).sort((a, b) => (real[b] || 0) - (real[a] || 0))[0];
    const less = capped || cats.slice().sort((a, b) => (real[b] || 0) - (real[a] || 0))[0] || 'a09';
    pick.push([less, capped ? 'you want less' : 'most time']);
    const more = cats.filter(c => c !== less).sort((a, b) => ((plan[b] || 0) - (real[b] || 0)) - ((plan[a] || 0) - (real[a] || 0)) || (plan[b] || 0) - (plan[a] || 0))[0];
    pick.push([more, 'you want more']);
    const rest = cats.filter(c => c !== less && c !== more && ((real[c] || 0) > 0 || (plan[c] || 0) > 0));
    const pool = rest.length ? rest : cats.filter(c => c !== less && c !== more);
    let h = 0; String(seed).split('').forEach(ch => { h = (h * 31 + ch.charCodeAt(0)) >>> 0; });
    pick.push([pool[h % pool.length], 'random pick']);
    return pick.map(([cat, why]) => ({ cat, why, real: half((real[cat] || 0)), plan: half((plan[cat] || 0)) }));
  }
  const guessTotal = rows => rows.reduce((a, r) => a + gPts(r.guess, r.real)[0], 0);
  const avgMiss = rows => rows.length ? half(rows.reduce((a, r) => a + Math.abs(r.guess - r.real), 0) / rows.length) : 0;
  // which week can be guessed: this week once Sunday is checked out, else last week; only if it had a checkout and no guess yet
  function guessWeek(today, checkins, guesses) {
    const closed = (checkins || []).filter(c => !c.open);
    const thisWs = C.weekStart(today);
    const ws = C.weekday(today) === 0 && closed.some(c => c.date === today) ? thisWs : C.addDays(thisWs, -7);
    if ((guesses || []).some(g => g.id === ws)) return null;
    if (!closed.some(c => C.weekStart(c.date) === ws)) return null;
    return ws;
  }

  const api = { THEMES, SOUNDS, STARTER_TREATS, SLOT_MIN, owned, catMinutes, topCat, dayPiece, milestones, freed, weekStatus, plannedEvent, PLANNED_BONUS, slotDate, gPts, hfmt, guessCats, guessTotal, avgMiss, guessWeek };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TBRewards = api;
})(typeof self !== 'undefined' ? self : this);
