/* Time Budget – Plans screen logic (04h2_plans, 2026-11-26). Pure functions, no DOM, no storage.
   Used by app\screens\plans.html (window.TBPlansLogic) and by tests\plans.test.js (require).
   The timer can use planFor(date, src) to get "today's plan" exactly the way Plans shows it.

   Units: plan times = minutes since midnight (after midnight > 1440), durations = integer minutes, dates 'YYYY-MM-DD'.
   A plan = { wake, bed, blocks:[block] }.  block = { k, d, sub, dur, pin, ess?, focus?, fill?, cal?, repeat?, repOf? }
   meta (per day)  = { base: 'work'|'weekend', theme: templateId|null, focusMin: number|null, edited: bool }
                     (04o: wake-up and bedtime are never linked any more; an old `linked` on a saved day is ignored)

   repeat (additive block field, Plans v9 "Repeats" row): absent/null = only this day.
     { n: 1, u: 'weeks' } every week · { n: 2, u: 'weeks' } every other week · { n, u: 'days'|'weeks'|'months' } custom.
     Counted from the date of the day record that holds the block. A copy on another day carries repOf = source date. */
(function (root) {
  'use strict';

  const DRAFT_ONLY = ['changed', 'pendingAdd', 'isNew', 'mine'];
  // 04q1: the new Plans engine (app\data\plan_engine.js). Node: required; browser: window.TBPlanEngine if the page loads it.
  function engine() {
    if (typeof module !== 'undefined' && module.exports) { try { return require('../data/plan_engine.js'); } catch (e) { return null; } }
    return root.TBPlanEngine || null;
  }
  const r5 = m => Math.max(5, Math.round(m / 5) * 5);
  const cp = x => JSON.parse(JSON.stringify(x));
  const pad = n => String(n).padStart(2, '0');

  // ---------- dates (UTC math on 'YYYY-MM-DD', so no DST surprises) ----------
  const toUTC = iso => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  const fromUTC = ms => { const t = new Date(ms); return t.getUTCFullYear() + '-' + pad(t.getUTCMonth() + 1) + '-' + pad(t.getUTCDate()); };
  const addDays = (iso, n) => fromUTC(toUTC(iso) + n * 864e5);
  const diffDays = (a, b) => Math.round((toUTC(b) - toUTC(a)) / 864e5);          // b - a in days
  const weekdayOf = iso => (new Date(toUTC(iso)).getUTCDay() + 6) % 7;            // Mon = 0 … Sun = 6
  const isWeekend = iso => weekdayOf(iso) >= 5;
  // v0.11.007 F-095: the Settings workdays ('01234' = Mon–Fri, weekday digits Mon = 0 … Sun = 6); missing / unreadable = Mon–Fri
  function workdaysOf(wd) {
    const src = Array.isArray(wd) ? wd.join('') : String(wd == null ? '01234' : wd);
    const out = [...new Set(src.replace(/[^0-6]/g, '').split('').map(Number))].sort((a, b) => a - b);
    return out.length ? out : [0, 1, 2, 3, 4];
  }
  const isWorkday = (iso, wd) => workdaysOf(wd).includes(weekdayOf(iso));
  const wdOf = src => (src && src.settings ? src.settings.workdays : undefined);
  const weekOf = iso => { const mon = addDays(iso, -weekdayOf(iso)); return [0, 1, 2, 3, 4, 5, 6].map(i => addDays(mon, i)); };
  const monthOf = iso => { const first = iso.slice(0, 8) + '01', out = []; for (let d = first; d.slice(0, 7) === first.slice(0, 7); d = addDays(d, 1)) out.push(d); return out; };
  const addMonths = (iso, n) => { const [y, m] = iso.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1 + n, 1)); return fromUTC(t.getTime()); };
  function isoWeek(iso) {   // ISO week number
    const t = new Date(toUTC(iso)); const day = (t.getUTCDay() + 6) % 7; t.setUTCDate(t.getUTCDate() - day + 3);
    const first = new Date(Date.UTC(t.getUTCFullYear(), 0, 4));
    return 1 + Math.round(((t - first) / 864e5 - 3 + ((first.getUTCDay() + 6) % 7)) / 7);
  }
  const hm = s => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); return m ? +m[1] * 60 + +m[2] : null; };

  // ---------- repeats ----------
  function repeatHits(from, iso, rep) {
    if (!rep || !rep.n || from === iso) return false;
    if (rep.until && iso > rep.until) return false;                              // 08b: optional last date ("only until a date")
    const dd = diffDays(from, iso); if (dd <= 0) return false;
    const n = Math.max(1, Math.round(rep.n));
    if (rep.u === 'days') return dd % n === 0;
    if (rep.u === 'months') {
      if (from.slice(8) !== iso.slice(8)) return false;
      const [fy, fm] = from.split('-').map(Number), [ty, tm] = iso.split('-').map(Number);
      return ((ty - fy) * 12 + (tm - fm)) % n === 0;
    }
    return dd % (7 * n) === 0;                                                   // weeks (default)
  }
  // blocks that repeat onto `iso` from other saved day records; copies carry repOf, never repeat (no chains of repeats)
  function repeatsOn(iso, dayRecords) {
    const out = [];
    (dayRecords || []).forEach(r => {
      if (!r || r.id === iso || !Array.isArray(r.blocks)) return;
      r.blocks.forEach(x => { if (x.repeat && repeatHits(r.id, iso, x.repeat)) { const c = cp(x); delete c.repeat; c.repOf = r.id; DRAFT_ONLY.forEach(f => delete c[f]); out.push(c); } });
    });
    return out;
  }
  // 08b: a hand-planned day keeps its own blocks, but a repeat whose source day was saved AFTER it still reaches it
  // (once that day is saved again, the copy is part of its blocks, or was deleted on purpose, so it is not added twice)
  function lateRepeats(iso, rec, dayRecords) {
    if (!rec || !rec.edited || !Array.isArray(rec.blocks)) return [];
    const have = new Set(rec.blocks.filter(x => x.repOf).map(x => x.repOf + '|' + x.k + '|' + (x.sub || x.d || '')));
    const newer = (dayRecords || []).filter(r => r && r.id !== iso && (r.u || 0) > (rec.u || 0));
    return repeatsOn(iso, newer).filter(x => !have.has(x.repOf + '|' + x.k + '|' + (x.sub || x.d || '')));
  }
  // "only this day" · "every week" · "every other week" · "custom" ↔ repeat field
  function repMode(rep) { if (!rep || !rep.n) return 'once'; if ((rep.u || 'weeks') === 'weeks' && rep.n === 1) return 'week'; if ((rep.u || 'weeks') === 'weeks' && rep.n === 2) return 'other'; return 'custom'; }
  function repFromMode(mode, prev) {
    if (mode === 'week') return { n: 1, u: 'weeks' };
    if (mode === 'other') return { n: 2, u: 'weeks' };
    if (mode === 'custom') return prev && repMode(prev) === 'custom' ? prev : { n: 3, u: 'weeks' };
    return null;
  }

  // ---------- day meta + building a day from templates ----------
  function defaultMeta(iso) { return { base: isWeekend(iso) ? 'weekend' : 'work', theme: null, focusMin: null, edited: false }; }
  function metaFromRecord(iso, rec) {
    const m = defaultMeta(iso); if (!rec) return m;
    if (rec.base) m.base = rec.base;
    m.theme = rec.theme || null;
    m.focusMin = rec.focusMin != null ? rec.focusMin : null;
    m.edited = !!rec.edited;
    return m;
  }
  function calBlocks(cal) {   // calendar_date records (05b) → fixed blocks; read only
    return (cal || []).map(e => ({ k: e.k, d: e.d || null, sub: e.sub || null, dur: Math.max(5, Math.round(e.dur || 0)), pin: e.start, cal: true, calId: e.id, isNew: e.approved === false }));
  }
  // tpls: { id: template }, ctx: { cal: [calendar_date], repeats: [block], wake, bed } (wake/bed = Settings fallback)
  function buildDay(iso, m, tpls, ctx) {
    ctx = ctx || {};
    const base = tpls[m.base] || tpls.work || tpls.weekend || { wake: 420, bed: 1350, blocks: [] };
    let blocks;
    const th = m.theme && tpls[m.theme];
    if (!th) blocks = cp(base.blocks || []);
    else {
      blocks = cp(th.blocks || []);
      if (m.base === 'work' && th.keepWork && tpls.work) blocks.splice(1, 0, ...cp(tpls.work.blocks.filter(x => x.k === 'a09')));
      if (m.focusMin != null) {
        const fs = blocks.filter(x => x.focus), sum = fs.reduce((a, x) => a + x.dur, 0);
        if (sum) fs.forEach(x => x.dur = r5(x.dur * m.focusMin / sum));
      }
    }
    (ctx.repeats || []).forEach(x => blocks.push(cp(x)));
    calBlocks(ctx.cal).forEach(x => blocks.push(x));
    const wake = base.wake != null ? base.wake : (ctx.wake != null ? ctx.wake : 420);
    const bed = base.bed != null ? base.bed : (ctx.bed != null ? ctx.bed : 1350);
    const awake = bed - wake, total = blocks.reduce((a, x) => a + x.dur, 0), room = awake - total;
    if (room > 0 && th) blocks.push({ k: 'a03', d: 'Sofa', sub: 'a03_sofa', dur: room, pin: null, fill: 1 });
    else if (room < 0) {   // calendar date, repeat or big focus: shrink the flexible, non-focus, non-always-do blocks
      const flex = blocks.filter(x => !x.ess && !x.cal && x.pin == null && !x.focus && !x.repOf), fsum = flex.reduce((a, x) => a + x.dur, 0);
      if (fsum) {
        const f = Math.max(0, (fsum + room) / fsum); flex.forEach(x => x.dur = r5(x.dur * f));
        const diff = awake - blocks.reduce((a, x) => a + x.dur, 0), big = flex.reduce((a, x) => x.dur > a.dur ? x : a, flex[0]);
        big.dur = Math.max(5, big.dur + diff);
      }
    }
    return { wake, bed, blocks };
  }
  // a day as Plans shows it: hand-planned record = its own blocks; otherwise built from templates (+ repeats + calendar)
  function dayPlan(iso, rec, tpls, ctx) {
    const m = metaFromRecord(iso, rec);
    if (holidayType(iso, tpls) && !handType(iso, rec, tpls)) m.base = 'holiday';   // v0.11.013 F-109
    if (rec && rec.edited && Array.isArray(rec.blocks)) {
      // 05b: calendar dates are not stored in the day (toDayRecord drops them), so add the current ones back here
      const p = { wake: rec.wake, bed: rec.bed, blocks: cp(rec.blocks).filter(x => !x.cal).concat(cp((ctx && ctx.late) || []), calBlocks(ctx && ctx.cal)) };
      if (p.wake == null || p.bed == null) { const b = buildDay(iso, m, tpls, ctx); if (p.wake == null) p.wake = b.wake; if (p.bed == null) p.bed = b.bed; }
      return { meta: m, plan: p };
    }
    return { meta: m, plan: buildDay(iso, m, tpls, ctx) };
  }
  /* 04r: the engine's extra input from the saved data (T = TBData or any { list(type), setting(key, def) }): goal entries,
     chains, engine Settings (numbers / booleans coerced like the tap screen). No entries or no engine → {} (old day logic).
     Every screen that shows "planned" (tap screen, Overviews, Rewards, Check-in) passes this to planFor, so all agree with Plans. */
  function engineCtx(T) {
    const E = engine(); if (!E || !T) return {};
    let entries = []; try { entries = T.list('entry') || []; } catch (e) { entries = []; }
    // v0.11.011 F-097: with sleep type Fixed the engine is needed also without goal entries (it derives the bedtimes)
    const fix = E.sleepFix((k, d) => T.setting(k, d));
    if (!entries.length && !fix.sleepFrom) return {};
    const settings = {};
    Object.keys(E.SETTINGS).forEach(k => {
      const d = E.SETTINGS[k], v = T.setting(k, d);
      settings[k] = typeof d === 'number' ? (isFinite(parseFloat(v)) ? parseFloat(v) : d) : typeof d === 'boolean' ? (v !== false && v !== 'false') : v;
    });
    let chains = []; try { chains = T.list('chain') || []; } catch (e) { chains = []; }
    if (fix.sleepFrom) Object.assign(settings, fix);
    return { entries, chains, settings };
  }
  /* v0.12.001 F-106: the goals of the week starting on Monday `mon`, read from the saved data (T = TBData or { list, setting }) */
  function weekCtx(T) {
    const E = engine(), types = {}, settings = {};
    (T.list('template') || []).forEach(t => { types[t.id] = t; });
    Object.keys(E.SETTINGS).forEach(k => {
      const d = E.SETTINGS[k], v = T.setting ? T.setting(k, d) : d;
      settings[k] = typeof d === 'number' ? (isFinite(parseFloat(v)) ? parseFloat(v) : d) : typeof d === 'boolean' ? (v !== false && v !== 'false') : v;
    });
    const x = withSkips(types, T.list('day') || [], settings.workdays);
    return { types: x.types, dayRecords: x.dayRecords, settings };
  }
  const weekGoals = (T, mon) => engine().entriesFor(T.list('entry') || [], mon, weekCtx(T));
  // last week's saved goals, or null when goals were not kept per week yet (run 2 "Reset all")
  function lastWeekGoals(T, mon) {
    const E = engine(), rec = T.get('model', 'goalweeks');
    return rec && E.lastWeekSaved(rec.from, mon) ? weekGoals(T, E.addDays(E.mondayOf(mon), -7)) : null;
  }
  /* ---------- F-114: readable pictures for "Show changes" (compared by TBBar.line) ---------- */
  const put = (o, k, l, v, p, it) => { o[k] = { l, v: v == null || v === '' ? '–' : String(v), p: p || 0, it: !!it }; };
  const numbered = seen => name => { seen[name] = (seen[name] || 0) + 1; return name + '#' + seen[name]; };
  const GT_NAME = { regular: 'Regular', once: 'One time', custom: 'Custom', fixed: 'Fixed', open: 'Open ended' };
  // o = { entries (the shown week's), title(e), name(act), goal(e), time(e, act), only(e), section(kind), date(iso), extra: { key: [label, value] } }
  function goalsPicture(o) {
    const P = {};
    (o.entries || []).forEach(e => {
      const t = o.title(e);
      put(P, 'c|' + e.id, t, o.goal(e), 0, true);
      put(P, 'k|' + e.id, t, o.section(e.kind));
      put(P, 'o|' + e.id, t + ' only this week', o.only(e) ? 'on' : 'off', 2);
      (e.acts || []).forEach(a => {
        const n = o.name(a), k = e.id + '|' + a.sub, g = a.gt || {};
        put(P, 'a|' + k, n, o.time(e, a), 0, true);
        put(P, 'n|' + a.sub, 'Renamed', n);
        put(P, 'gt|' + k, n + ' goal type', GT_NAME[g.type || 'regular'] || g.type);
        put(P, 'lk|' + k, n + ' lock', a.lock ? 'on' : 'off');
        put(P, 'on|' + k, n + ' date', g.on ? o.date(g.on) : '');
        put(P, 'ev|' + k, n + ' every', g.n || g.unit ? (g.n || 1) + ' ' + (g.unit || 'weeks') : '');
        put(P, 'fx|' + k, n + ' fixed', g.fx);
        put(P, 'at|' + k, n + ' time', g.at);
        put(P, 'un|' + k, n + ' until', g.until || a.until ? o.date(g.until || a.until) : '');
      });
    });
    Object.keys(o.extra || {}).forEach(k => put(P, 'x|' + k, o.extra[k][0], o.extra[k][1], o.extra[k][2]));
    return P;
  }
  // o = { date (label), type (name), wake, bed (clock texts), blocks: [{ name, start (clock), len (text) }] }
  function dayPicture(o) {
    const P = {}, next = numbered({});
    put(P, 'type', o.date, o.type, 0);
    put(P, 'wake', 'Wake-up', o.wake, 1);
    put(P, 'bed', 'Bedtime', o.bed, 1);
    (o.blocks || []).forEach(b => {
      const k = next(b.name);
      put(P, 'b|' + k, b.name, b.len, 2, true);
      put(P, 's|' + k, b.name + ' moved', b.start, 3);
    });
    return P;
  }
  // day types + chains · o = { len(min), clock(min), title(k) }
  function typesPicture(tpls, chains, o) {
    const P = {}, part = b => b.d || o.title(b.k);
    Object.keys(tpls || {}).forEach(id => {
      const t = tpls[id]; if (!t) return;
      const n = t.name || id, next = numbered({}), fill = (t.fill && t.fill.mode) || 'all';
      put(P, 'T|' + id, n, '', 0, true);
      put(P, 'tn|' + id, 'Renamed', n);
      put(P, 'te|' + id, n + ' emoji', t.emoji);
      put(P, 'ts|' + id, n + ' short name', t.short);
      put(P, 'tw|' + id, n + ' wake-up', t.wake == null ? '' : o.clock(t.wake));
      put(P, 'tb|' + id, n + ' bedtime', t.bed == null ? '' : o.clock(t.bed));
      put(P, 'tf|' + id, n + ' autofill', { all: 'All', some: 'Only chosen', none: 'None' }[fill] || fill);
      (t.blocks || []).forEach(b => {
        const k = id + '|' + next(part(b)), l = n + ' · ' + part(b), r = b.lock || {};
        put(P, 'bl|' + k, l, o.len(b.dur || 0), 1, true);
        put(P, 'br|' + k, l + ' range', r.from == null && r.to == null ? '' : (r.from == null ? '' : o.clock(r.from)) + '–' + (r.to == null ? '' : o.clock(r.to)), 1);
        put(P, 'bk|' + k, l + ' locked', b.lock ? 'on' : 'off', 1);
        const ch = b.chain && (chains || []).find(c => c.id === b.chain);
        put(P, 'bc|' + k, l + ' chain', ch ? ch.name || 'Chain' : '', 1);
      });
    });
    (chains || []).forEach(c => {
      const n = c.name || 'Chain', next = numbered({});
      put(P, 'C|' + c.id, 'Chain ' + n, '', 0, true);
      put(P, 'cn|' + c.id, 'Renamed', n);
      (c.steps || []).forEach(s => {
        const k = c.id + '|' + next(part(s)), l = n + ' · ' + part(s);
        put(P, 'cl|' + k, l, o.len(s.dur || 0), 1, true);
        put(P, 'cp|' + k, l + ' same time', s.par ? 'on' : 'off', 1);
      });
    });
    return P;
  }
  /* 04r: planFor for many dates (Overviews' month, Rewards' week): one engine run per week instead of one per date.
     src = planFor's src without `day` (dayRecords = all saved days). Returns iso → { wake, bed, blocks, base } | null. */
  function planCache(src) {
    const weeks = {}, E = src && src.entries && engine();
    return iso => {
      if (!E) return planFor(iso, Object.assign({}, src, { day: (src.dayRecords || []).find(r => r && r.id === iso && !r.deleted) || null }));
      const mon = weekOf(iso)[0];
      if (!weeks[mon]) {
        const x = withSkips(src.templates, src.dayRecords || [], wdOf(src));
        weeks[mon] = E.planWeek({ date: iso, types: x.types, dayRecords: x.dayRecords, calendar: src.calendar, chains: src.chains, entries: src.entries, settings: src.settings, buffer: src.buffer });
      }
      const d = E.dayBlocks(weeks[mon], iso); if (!d) return null;
      d.blocks = d.blocks.filter(b => b.dur > 0);
      d.base = typeIdFor(iso, (src.dayRecords || []).find(r => r && r.id === iso && !r.deleted) || null, src.templates || {}, wdOf(src));
      return d;
    };
  }
  /* For the timer (04h): src = { day: rec|null, templates: {id: tpl}, dayRecords: [day], calendar: [calendar_date], wake, bed }.
     04q1: add entries (+ chains, settings) and load ../data/plan_engine.js to get the new engine's day (see planFor below).
     Returns { wake, bed, blocks } for that date; same result Plans shows. */
  function planFor(iso, src) {
    src = src || {};
    // 04q1: with goal entries (src.entries) and the new engine loaded, the day comes from the week engine:
    // locked parts in their range, calendar dates, picked chains, then goal time. Same { wake, bed, blocks } shape (pin = start).
    const E = src.entries && engine();
    if (E) {
      const x = withSkips(src.templates, src.dayRecords || (src.day ? [src.day] : []), wdOf(src));   // 04q2: locked parts left out for a day
      const w = E.planWeek({ date: iso, types: x.types, dayRecords: x.dayRecords, calendar: src.calendar,
        chains: src.chains, entries: src.entries, settings: src.settings, buffer: src.buffer });
      const d = E.dayBlocks(w, iso);
      if (d) d.blocks = d.blocks.filter(b => b.dur > 0);
      return d;
    }
    const ctx = { repeats: repeatsOn(iso, src.dayRecords), late: lateRepeats(iso, src.day, src.dayRecords), cal: (src.calendar || []).filter(e => e.date === iso), wake: src.wake, bed: src.bed };
    return dayPlan(iso, src.day || null, src.templates || {}, ctx).plan;
  }

  // ---------- the day math ----------
  // fixed blocks (calendar dates, fixed start) are anchors. All other blocks flow in order and split around anchors.
  function layoutDay(p) {
    const anchors = p.blocks.map((x, i) => ({ x, i })).filter(o => o.x.pin != null).sort((a, c) => a.x.pin - c.x.pin);
    const flows = p.blocks.map((x, i) => ({ x, i })).filter(o => o.x.pin == null);
    const segs = []; let t = p.wake, ai = 0;
    const putAnchor = a => {
      if (a.x.pin > t) segs.push({ gap: a.x.pin - t, at: t });
      segs.push({ i: a.i, start: a.x.pin, end: a.x.pin + a.x.dur, dur: a.x.dur, conflict: a.x.pin < t ? t - a.x.pin : 0 });
      t = Math.max(t, a.x.pin + a.x.dur);
    };
    flows.forEach(o => {
      let rem = o.x.dur;
      while (rem > 0) {
        const na = anchors[ai];
        if (na && na.x.pin < t + rem) {
          const before = Math.max(0, na.x.pin - t);
          if (before > 0) { segs.push({ i: o.i, start: t, end: t + before, dur: before }); rem -= before; t += before; }
          putAnchor(na); ai++;
        } else { segs.push({ i: o.i, start: t, end: t + rem, dur: rem }); t += rem; rem = 0; }
      }
    });
    while (ai < anchors.length) putAnchor(anchors[ai++]);
    if (t < p.bed) segs.push({ gap: p.bed - t, at: t, tail: true });
    const cnt = {}; segs.forEach(s => { if (s.gap == null) { cnt[s.i] = (cnt[s.i] || 0) + 1; s.part = cnt[s.i]; } });
    segs.forEach(s => { if (s.gap == null) s.parts = cnt[s.i]; });
    const unplanned = segs.reduce((a, s) => a + (s.gap || 0), 0), planned = p.blocks.reduce((a, x) => a + x.dur, 0);
    return { segs, unplanned, planned, over: Math.max(0, t - p.bed), end: t, awake: p.bed - p.wake };
  }
  function perTile(p, cats) { const o = {}; cats.forEach(k => o[k] = 0); p.blocks.forEach(x => { o[x.k] = (o[x.k] || 0) + x.dur; }); return o; }
  const isFlex = x => !x.cal && x.pin == null;

  // ---------- goals (goal records, DATA_MODEL D8) ----------
  // minutes a goal asks for over a span of `days` days; null when it no longer applies
  function goalMinutes(g, days, firstDay) {
    if (!g || g.amt == null) return null;
    if (g.until && firstDay && g.until < firstDay) return null;
    if (g.unit === 'day') return g.amt * days;
    if (g.unit === 'month') return days >= 28 ? g.amt : g.amt * days / 30.4;   // a whole month = amt
    return g.amt * days / 7;
  }
  // per tile (or per sub): need = flex + fixed goals ("at least / about"), cap = cap goals ("at most")
  function goalTargets(goals, filter, days, firstDay) {
    let need = 0, cap = 0, fixed = 0, any = false;
    (goals || []).filter(filter).forEach(g => {
      const m = goalMinutes(g, days, firstDay); if (m == null) return; any = true;
      if (g.type === 'cap') cap += m; else { need += m; if (g.type === 'fixed') fixed += m; }
    });
    return any ? { need: Math.round(need), cap: Math.round(cap), fixed: Math.round(fixed) } : null;
  }
  const H = m => Math.round(m / 60 * 10) / 10;
  // → { cls: 'ok'|'short'|'none', text }
  function goalStatus(minutes, t) {
    if (!t || (!t.need && !t.cap)) return { cls: 'none', text: 'no goal' };
    const p = minutes;
    if (t.need) {
      const sym = t.fixed && t.fixed === t.need ? '≈' : '≥';
      if (sym === '≈') return Math.abs(p - t.need) <= t.need * .1 ? { cls: 'ok', text: `≈ ${H(t.need)} h · on track` } : { cls: 'short', text: `≈ ${H(t.need)} h · plan ${p > t.need ? 'over' : 'under'} by ${H(Math.abs(p - t.need))} h` };
      return p >= t.need * .95 ? { cls: 'ok', text: `≥ ${H(t.need)} h · plan reaches it` } : { cls: 'short', text: `≥ ${H(t.need)} h · plan short ${H(t.need - p)} h` };
    }
    return p <= t.cap ? { cls: 'ok', text: `≤ ${H(t.cap)} h · plan stays under` } : { cls: 'short', text: `≤ ${H(t.cap)} h · plan over by ${H(p - t.cap)} h` };
  }

  // ---------- taps → minutes done per tile (and per date) ----------
  function doneMinutes(entries, dates, dayKey, now) {
    const set = new Set(dates), out = {};
    (entries || []).forEach(e => {
      if (!e || e.start == null) return;
      const d = dayKey(e.start); if (!set.has(d)) return;
      const end = e.end != null ? e.end : (now || Date.now());
      const m = Math.max(0, (end - e.start) / 6e4);
      out[e.tile] = (out[e.tile] || 0) + m;
    });
    return out;
  }

  /* ---------- F-150: planning a week that is not accepted yet (Plans → Goals) ---------- */
  // the extras show in a later week on any day, and in this week Monday to Wednesday (both until the week is accepted)
  function planningWeek(mon, today) {
    const now = addDays(today, -weekdayOf(today));
    return mon > now || (mon === now && weekdayOf(today) <= 2);
  }
  // a length on the "Last week" line: "45 min", "8 h", "8 h 15"
  function shortLen(m) {
    m = Math.round(m); if (m < 60) return m + ' min';
    const h = Math.floor(m / 60), r = m % 60; return r ? h + ' h ' + pad(r) : h + ' h';
  }
  /* The taps of the week before the Monday o.mon (no other weeks).
     → { sums: { entryId: { subId | 'other': minutes } }, days: days covered by taps, running } · null = nothing tapped in it */
  function weekBefore(o) {
    const E = engine(), mon = addDays(o.mon, -7), dates = [0, 1, 2, 3, 4, 5, 6].map(n => addDays(mon, n));
    const taps = (o.taps || []).filter(t => { const c = t && (t.cat || t.tile); return c && c !== 'sleep' && c !== 'stuck' && !t.deleted && t.start != null; });
    const days = new Set(taps.flatMap(t => E.tapDays(t, o.dayKey, o.now).map(p => p[0])).filter(d => dates.includes(d))).size;   // v0.15.001 F-163
    if (!days) return null;
    return { sums: E.tappedByEntry(o.entries, o.subcats, taps, dates, o.dayKey, o.now), days, running: o.today >= mon && o.today <= dates[6] };
  }
  // tapped minutes as a goal: a week still running is scaled up to 7 days · 15 min steps
  const tappedWeek = (before, m) => Math.round((before.running ? m / before.days * 7 : m) / 15) * 15;
  const minSum = acts => acts.reduce((a, x) => a + (x.min || 0), 0);
  const isOnce = a => !!(a && a.gt && a.gt.type === 'once');
  const goalParts = e => JSON.stringify([engine().goalOf(e), (e.acts || []).map(a => [a.min, a.gt || null, a.until || null])]);
  // "Use tapped time": every goal of the shown week (entries = its view) = the time tapped the week before.
  // skip = the entry that stays (Work with fixed hours). Locked activity times stay; one-time goals are left as they are.
  function tappedGoals(entries, before, skip) {
    return (entries || []).map(e => {
      if (e.id === skip) return e;
      const x = cp(e), sums = before.sums[e.id] || {}, acts = (x.acts || []).filter(a => !isOnce(a));
      acts.forEach(a => { if (!a.lock) a.min = tappedWeek(before, sums[a.sub] || 0); });
      const goal = Math.max(tappedWeek(before, Object.values(sums).reduce((a, m) => a + m, 0)), minSum(acts.filter(a => a.lock)));
      let over = minSum(acts) - goal;   // rounding: the lowest activities give first
      for (let i = acts.length - 1; i >= 0 && over > 0; i--) { if (acts[i].lock) continue; const d = Math.min(over, acts[i].min); acts[i].min -= d; over -= d; }
      x.total = goal; if (!(x.acts && x.acts.length)) x.goal = goal; x.goal = engine().goalOf(x);
      return goalParts(x) === goalParts(e) ? e : x;
    });
  }
  // "Keep": every goal of the shown week = the goals of the week before (prev = that week's view). Same exceptions as above.
  function keptGoals(entries, prev, skip) {
    return (entries || []).map(e => {
      const p = (prev || []).find(y => y.id === e.id);
      if (e.id === skip || !p) return e;
      const x = cp(e);
      (x.acts || []).forEach(a => {
        const b = (p.acts || []).find(y => y.sub === a.sub);
        if (!b || a.lock || isOnce(a) || isOnce(b)) return;
        a.min = b.min;
        ['gt', 'until'].forEach(f => { if (b[f] === undefined) delete a[f]; else a[f] = cp(b[f]); });
      });
      if (!(x.acts && x.acts.length)) x.total = x.goal = engine().goalOf(p);
      else { if (p.total != null || e.total != null) x.total = p.total != null ? p.total : minSum(p.acts || []); x.goal = engine().goalOf(x); }
      return goalParts(x) === goalParts(e) ? e : x;
    });
  }

  // v0.11.012 F-103: the old version kept not-accepted changes as a draft on the device. Saved once, then removed.
  // → the dates written. A day type deleted in the draft is only removed when it was not changed after the draft.
  const DRAFT_KEY = 'sam10.timeBudget.local.plansDraft';
  function saveOldDraft(TB, ls) {
    let o = null; try { o = JSON.parse(ls.getItem(DRAFT_KEY)); } catch (e) { o = null; }
    const dates = [];
    if (o) {
      if (o.tpls) {
        TB.list('template').forEach(t => { if (!o.tpls[t.id] && !(t.u > o.at)) TB.remove('template', t.id); });
        Object.keys(o.tpls).forEach(id => {
          const rec = toTemplateRecord(id, o.tpls[id]), have = TB.get('template', id);
          if (have) delete have.u;
          if (JSON.stringify(rec) !== JSON.stringify(have)) TB.put('template', rec);
        });
      }
      Object.keys(o.nd || {}).sort().forEach(d => { TB.put('day', Object.assign(cleanDay(Object.assign({}, o.nd[d], { id: d })), { doneAt: Date.now() })); dates.push(d); });
    }
    try { ls.removeItem(DRAFT_KEY); } catch (e) { /* ignore */ }
    return dates;
  }

  // ---------- saving ----------
  function cleanBlock(x) {
    const o = Object.assign({}, x);
    DRAFT_ONLY.forEach(f => delete o[f]);
    delete o.calId;
    o.k = x.k; o.d = x.d == null ? null : x.d; o.sub = x.sub == null ? null : x.sub;
    o.dur = Math.max(0, Math.round(x.dur || 0)); o.pin = x.pin == null ? null : Math.round(x.pin);
    if (o.repeat == null) delete o.repeat;
    return o;
  }
  // a `day` record: always wake, bed, blocks (k, d, sub, dur, pin) – the timer relies on it
  function toDayRecord(iso, m, p, at) {
    return { id: iso, base: m.base, theme: m.theme || null, focusMin: m.focusMin != null ? m.focusMin : null,
      wake: Math.round(p.wake), bed: Math.round(p.bed), edited: !!m.edited,
      blocks: p.blocks.filter(x => !x.cal).map(cleanBlock), doneAt: at };   // calendar dates stay calendar_date records
  }
  function toTemplateRecord(id, t) {
    const o = cp(t); o.id = id; delete o.u; o.blocks = (t.blocks || []).map(cleanBlock); o.blocks.forEach(x => delete x.repeat); return o;
  }


  // ---- v0.10 round 3 (F-022): day marks in the calendar. A day type may have an emoji and/or a short name (max 4 characters). ----
  const SHORT_MAX = 4;
  const EMOJI_RE = /\p{Extended_Pictographic}|\p{Regional_Indicator}|[0-9#*]\uFE0F?\u20E3/u;
  const graphemes = s => typeof Intl !== 'undefined' && Intl.Segmenter ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s)].map(x => x.segment) : [...s];
  // exactly one emoji (the first one in the text), or '' when the text holds none
  function cleanEmoji(v) { const g = graphemes(String(v == null ? '' : v).trim()).find(x => EMOJI_RE.test(x)); return g || ''; }
  // at most SHORT_MAX characters (letters count as characters; an emoji counts as one)
  function cleanShort(v) { return graphemes(String(v == null ? '' : v).trim()).slice(0, SHORT_MAX).join('').trim(); }
  // What a painted day shows besides its colour: { kind: 'emoji' | 'short' | 'none', text }. Emoji wins when a type has both.
  function dayMark(t) {
    const e = cleanEmoji(t && t.emoji); if (e) return { kind: 'emoji', text: e };
    const s = cleanShort(t && t.short); if (s) return { kind: 'short', text: s };
    return { kind: 'none', text: '' };
  }

  // ---- 04m (rows 10, 12): typed times, 5-minute steps, insert before / after a block ----
  const STEP = 5;                                     // smallest step for every time and length in Plans
  const snap5 = m => Math.round(m / STEP) * STEP;
  // "7", "730", "07:30", "19.05", "7h30" → minutes of the day (rounded to 5 min). after = wake-up: earlier times count as after midnight.
  function parseClock(str, after) {
    const m = String(str == null ? '' : str).trim().match(/^(\d{1,2})(?:\s*[:.h,-]\s*|\s+)?(\d{2})?$/i);
    if (!m) return null;
    const h = +m[1], mi = m[2] == null ? 0 : +m[2];
    if (h > 24 || mi > 59 || (h === 24 && mi > 0)) return null;
    let v = snap5(h * 60 + mi);
    if (after != null && v < after) v += 1440;
    return v;
  }
  // "90", "90 min", "1:30", "1h30", "1 h 30", "1.5h", "2h" → minutes (5 min steps, at least 5, at most 24 h)
  function parseDur(str) {
    const s = String(str == null ? '' : str).trim().toLowerCase().replace(',', '.');
    let m, v = null;
    if ((m = s.match(/^(\d+(?:\.\d+)?)\s*(?:m|min|mins|minutes?)?$/))) v = +m[1];
    else if ((m = s.match(/^(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hours?)$/))) v = +m[1] * 60;
    else if ((m = s.match(/^(\d+)\s*(?::|h|hr|hrs|hours?)\s*(\d{1,2})\s*(?:m|min|mins|minutes?)?$/)) && +m[2] < 60) v = +m[1] * 60 + +m[2];
    if (v == null || !isFinite(v) || v <= 0) return null;
    return Math.min(1440, Math.max(STEP, snap5(v)));
  }
  // put block in before (pos 'before') or after block i; returns the new block's index
  function insertBlock(blocks, i, pos, block) {
    const at = Math.max(0, Math.min(blocks.length, pos === 'before' ? i : i + 1));
    blocks.splice(at, 0, block);
    return at;
  }

  // ---------- 04q2: Days tab glue for the engine (app\data\plan_engine.js) ----------
  /* Day record field added by 04q2: skip = [partIndex] = a locked part left out for this day (unlock → Delete → "Stay hungry?").
     For the engine the part becomes a 0-minute normal block (skipped, was = its minimum) on a per-day copy of the
     day type (id '<type>~<date>'; part indexes stay the same, so `at` keeps working). Never saved; only engine input. */
  const plainType = (iso, t, workdays) => { const w = isWorkday(iso, workdays) ? 'work' : 'weekend'; return t[w] ? w : Object.keys(t)[0] || null; };
  // v0.11.013 F-109: a public holiday runs on the day type Holiday (when that type exists)
  function holidayType(iso, types) {
    const H = typeof module !== 'undefined' && module.exports ? require('../data/holidays.js') : root.TBHolidays;
    return !!(types && types.holiday && H && H.typeDay(iso));
  }
  const defType = (iso, t, workdays) => (holidayType(iso, t) ? 'holiday' : plainType(iso, t, workdays));
  /* v0.11.008 F-095 (same rule as plan_engine handType): a type given by hand (rec.own) stays; a stored copy of the default (rec.auto)
     follows the Settings workdays; old records without a mark count as hand-given only when they differ from the old Mon–Fri default */
  function handType(iso, rec, types) {
    const t = types || {};
    if (!rec || rec.deleted || !rec.base || !t[rec.base]) return null;
    if (rec.own) return rec.base;
    if (rec.auto) return null;
    return rec.base !== plainType(iso, t, '01234') ? rec.base : null;
  }
  function typeIdFor(iso, rec, types, workdays) {   // v0.11.007 F-095: workdays = the Settings workdays (default Mon–Fri)
    const t = types || {};
    return handType(iso, rec, t) || defType(iso, t, workdays);
  }
  function withSkips(types, dayRecords, workdays) {
    const list = Array.isArray(dayRecords) ? dayRecords : Object.values(dayRecords || {});
    if (!list.some(r => r && !r.deleted && r.skip && r.skip.length)) return { types: types || {}, dayRecords: list };
    const T = Object.assign({}, types);
    const recs = list.map(r => {
      if (!r || r.deleted || !r.skip || !r.skip.length) return r;
      const base = typeIdFor(r.id, r, types, workdays); if (!base || base !== r.base) return r;   // v0.11.008: a day now on another type drops the old type's left-out parts
      const id = base + '~' + r.id, t = cp(types[base]);
      t.blocks = (t.blocks || []).map((b, i) => r.skip.includes(i) ? { k: b.k, d: b.d || null, sub: b.sub || null, dur: 0, pin: null, skipped: true, was: b.dur || 0, wasWork: !!b.work } : b);
      T[id] = t;
      return Object.assign({}, r, { base: id, own: true });
    });
    return { types: T, dayRecords: recs };
  }
  /* one day's engine blocks (week.blocks[iso]) → numbers for the Days budget box and the week strip
     left = unplanned gaps ≥ 20 min · small = gaps under 20 min (buffer) · over = minutes past bedtime (late goal time)
     + minutes locked parts run past their range */
  function dayStats(blocks) {
    const o = { left: 0, small: 0, over: 0, lateParts: 0, goal: 0 };
    (blocks || []).forEach(b => {
      if (!(b.dur > 0)) return;
      if (b.kind === 'gap') { if (b.dur >= 20) o.left += b.dur; else o.small += b.dur; return; }
      if (b.late === true) o.over += b.dur;
      else if (b.late > 0) o.lateParts = Math.max(o.lateParts, b.late);
      if (b.kind === 'goal') o.goal += b.dur;
    });
    return o;
  }
  /* the two-box length field [h] h [min] min (digits keypad) → minutes, snapped to 5; null = can't read it.
     Empty boxes count as 0; both empty = null. Max 24 h. */
  function lenFromBoxes(h, m, max) {   // max: minutes cap (default one day; weekly boxes pass WEEK_MAX)
    h = String(h == null ? '' : h).trim(); m = String(m == null ? '' : m).trim();
    if (!h && !m) return null;
    if ((h && !/^\d+$/.test(h)) || (m && !/^\d+$/.test(m))) return null;
    const v = (+h || 0) * 60 + (+m || 0);
    return Math.min(max || 1440, snap5(v));
  }
  /* v0.11 (F-058): Goals activity row. Typed boxes (h, min) snap to 15 min (like the slider and the - / +); null = can't read it. */
  const WEEK_MAX = 168 * 60;   // F-085: a WEEKLY box may hold up to a whole week (was capped at 24 h, so a typed 40 h Work goal became 24 h -> the locked floor)
  function actFromBoxes(h, m, max) { const v = lenFromBoxes(h, m, max); return v == null ? null : Math.min(max || 1440, Math.round(v / 15) * 15); }
  /* v0.11.005 (F-077): what a typed Goals time box (h + min) means. kind 'a' = activity (snaps to 15 min), 'g' = category goal (snaps to 5).
     day = Per day view (typed value is per day; saved x 7). cur = the value the boxes show now (per day in the day view).
     -> { st: 'bad' } can't read it | { st: 'same' } nothing to save | { st: 'save', v } minutes per WEEK to save. Pure: same input, same answer. */
  /* v0.11.007 F-085 / F-095: div = how many days a "per day" value counts for (7; Work: the number of workdays). A per-day value over 24 h
     is { st: 'long' } (nothing saved): before, 40 typed in the Per day view became 24 h x 7 = 168 h a week without a word. */
  function typedLen(kind, h, m, day, cur, div) {
    div = div || 7;
    if (day && (+String(h || '').trim() || 0) * 60 + (+String(m || '').trim() || 0) > 1440 && /^\d*$/.test(String(h || '').trim()) && /^\d*$/.test(String(m || '').trim())) return { st: 'long' };
    if (kind === 'a') {
      const v = day ? actFromBoxesDay(h, m, div) : actFromBoxes(h, m, WEEK_MAX); if (v == null) return { st: 'bad' };
      return (day ? v / div : v) === +cur ? { st: 'same' } : { st: 'save', v };
    }
    const v = lenFromBoxes(h, m, day ? 1440 : WEEK_MAX); if (v == null) return { st: 'bad' };
    return v === +cur ? { st: 'same' } : { st: 'save', v: day ? Math.min(1440, v) * div : v };
  }
  /* The typed-but-not-saved box. input() = remember what was typed (one box at a time); flush(except) = save it NOW (once), from any trigger:
     Enter / OK, focus leaving the pair, a tap anywhere else, ... A second flush finds nothing: no double save, and no old value written back. */
  function lenTracker(apply) {
    let t = null;
    return {
      input(kind, id, h, m) { t = { kind, id, h, m }; },
      pending() { return t; },
      flush(except) { if (!t || (except && except === t.kind + t.id)) return false; const x = t; t = null; return apply(x); },
      clear() { t = null; }
    };
  }
  // one 15-min step for the fold-out - / + (never below 0)
  function actStep(min, dir) { return Math.max(0, Math.round(((+min || 0) + (dir < 0 ? -15 : 15)) / 15) * 15); }
  /* v0.11 (F-072): "Per day" view of a goal. Stored minutes stay per WEEK; per day = week / 7 rounded to 5 min, typed per-day value x 7 is saved.
     Only an edit saves: switching the view never changes a stored value. */
  // div (v0.11.007 F-095): days the week is shared over: 7, or for Work the number of workdays (Work 40 h, 5 workdays -> 8 h a day)
  const dayOf = (wk, div) => Math.max(0, Math.round((+wk || 0) / (div || 7) / 5) * 5);
  function actFromBoxesDay(h, m, div) { const v = lenFromBoxes(h, m); return v == null ? null : Math.min(1440, v) * (div || 7); }   // typed per day (snapped to 5) -> minutes per week
  function actStepDay(wk, dir, div) { return Math.max(0, dayOf(wk, div) + (dir < 0 ? -5 : 5)) * (div || 7); }                         // one 5-min-per-day step -> minutes per week
  /* v0.11.007 F-095: what one "day" means in the Goals Per day view for a category. Work (a09) = per WORKday (weekly / workdays);
     with "No fixed hours" Work has no per-day value (null = not typeable there: "Set Work per week"). Every other category = weekly / 7. */
  function goalDayDiv(cat, settings) {
    if (cat !== 'a09') return 7;
    const s = settings || {};
    if (s.workfixed === false || s.workfixed === 'false') return null;
    return workdaysOf(s.workdays).length;
  }
  /* v0.11.007 F-085 (v0.11-46): the toast when a typed category goal is below what holds it. floor = the lowest it can be (minutes a week);
     for Work with fixed hours it says where the number comes from: Work hours per workday x workdays (Settings -> Plans). */
  function floorMsg(name, cat, floor, settings, fmt, workDays) {
    const s = settings || {}, n = workdaysOf(s.workdays).length, wm = +s.workmin || 0, fixed = !(s.workfixed === false || s.workfixed === 'false');
    if (cat === 'a09' && fixed && wm > 0) {
      const lock = wm * n, extra = floor > lock ? ` plus ${fmt(floor - lock)} of calendar dates or tapped time` : '';
      if (workDays > n && floor === wm * workDays) return `${name} can't go below ${fmt(floor)} this week: locked work time = Work hours per workday (${fmt(wm)}) × ${workDays} Work days this week.`;   // v0.11.010 F-085
      if (floor < lock) {   // a week with fewer Work days (holiday, other day types): name the days of THIS week
        const d = floor % wm === 0 ? floor / wm : null, dd = d == null ? 'the Work days of this week' : `${d} Work day${d === 1 ? '' : 's'} this week`;
        return `${name} can't go below ${fmt(floor)} this week: locked work time = Work hours per workday (${fmt(wm)}) × ${dd} (the other days are holidays or other day types).`;
      }
      return `${name} can't go below ${fmt(floor)} a week: locked work time = Work hours per workday (${fmt(wm)}) × ${n} workday${n === 1 ? '' : 's'} = ${fmt(lock)}${extra} (Settings → Plans).`;
    }
    return `${name} can't go below ${fmt(floor)} a week: locked parts, calendar dates or tapped time hold it.`;
  }
  /* v0.11.008 F-095 (v0.11-61): the quiet line under the Work goal when it is above the work hours of this week (more work is allowed).
     lock = Work hours per workday × Work days this week; '' = no line (below / at the minimum, or "No fixed hours"). */
  function workAboveMsg(goal, settings, workDays, fmt) {
    const s = settings || {}, wm = +s.workmin || 0;
    if (s.workfixed === false || s.workfixed === 'false' || !wm || !workDays) return '';
    const lock = wm * workDays;
    return goal > lock ? `${fmt(goal - lock)} above your work hours (${fmt(wm)} × ${workDays} = ${fmt(lock)})` : '';
  }
  // v0.11.010 F-085: the line on the Work card in a week without any Work day ('' = no line)
  function noWorkDaysMsg(settings, workDays) {
    const s = settings || {};
    if (s.workfixed === false || s.workfixed === 'false' || !+s.workmin || workDays !== 0) return '';
    return 'No Work days this week, so no lowest Work goal.';
  }
  // v0.11.010 F-095: Work "per day" = saved weekly goal / Settings workdays, never below the Work hours per workday; the same in every week
  function workDayGoal(stored, settings) {
    const s = settings || {}, v = dayOf(stored, workdaysOf(s.workdays).length);
    return s.workfixed === false || s.workfixed === 'false' ? v : Math.max(v, +s.workmin || 0);
  }
  /* v0.11.007 F-092: the categories "＋ Add" in a Goals section offers. Work is one tile only: not offered while a Work entry exists.
     Every other category may sit in several sections. */
  function addChoices(all, entries) {
    const hasWork = (entries || []).some(e => e && e.cat === 'a09' && !e.deleted);
    return (all || []).filter(k => !(k === 'a09' && hasWork));
  }
  /* "about X in total until <date>": weeks from the Monday of this week to the end date, a partial last week counts whole; null = no line */
  function totalUntil(weekMin, monday, end) {
    if (!end || !monday || end < monday) return null;
    const ms = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)), weeks = Math.floor((ms(end) - ms(monday)) / 86400000 / 7) + 1;
    return { weeks, min: Math.round((+weekMin || 0) * weeks) };
  }
  // a day record as saved by the Days tab: only the fields that carry something (so "no change" compares equal)
  const DAY_FIELDS = ['base', 'own', 'auto', 'wake', 'bed', 'bedBy', 'at', 'chains', 'extra', 'adj', 'fill', 'skip', 'ord', 'gapAt', 'tc'];   // 04s: ord = the day's own block order (▲ / ▼) · 04u: gapAt = unplanned time kept right after an entry
  function cleanDay(rec) {
    const out = { id: rec.id };
    DAY_FIELDS.forEach(f => {
      const v = rec[f];
      if (v == null || v === false) return;
      if (Array.isArray(v) && !v.length) return;
      if (typeof v === 'object' && !Array.isArray(v)) {
        const o = {}; Object.keys(v).forEach(k => { if (v[k] != null && v[k] !== 0) o[k] = v[k]; });
        if (!Object.keys(o).length) return;
        out[f] = o; return;
      }
      out[f] = v;
    });
    return out;
  }

  /* ---------- 04q3: Goals tab glue (entries = goal entries, see app\data\plan_engine.js header) ----------
     All functions work on copies and return new lists; the page saves the difference (entryDiff). */
  const KORDER = { must: 0, need: 1, want: 2 };
  const sortEntries = es => es.slice().sort((a, b) => (KORDER[a.kind] - KORDER[b.kind]) || ((a.order ?? 1e9) - (b.order ?? 1e9)));
  const actGoal = e => (e.acts && e.acts.length ? Math.max(e.total || 0, e.acts.reduce((s, a) => s + (a.min || 0), 0)) : (e.goal || 0));   // v0.11.006 F-087: never below the category's own total
  const fixGoal = e => { e.goal = actGoal(e); return e; };
  // v0.11.006 F-086: two entries of the same category in the same section are one tile twice, and Work (a09) is one tile in every section:
  // the later one is merged into the first (Musts first, then by order). Activities, archived goals, locks and minutes move over; nothing is lost.
  // → { entries, changed }. Friends (a Need and a Want) stay two, as designed.
  function mergeDupEntries(entries) {
    const es = cp(entries || []), out = [], gone = new Set();
    sortEntries(es).forEach(e => {
      const first = out.find(x => x.cat === e.cat && (x.kind === e.kind || e.cat === 'a09'));
      if (!first) { out.push(e); return; }
      const hadTotal = first.total != null || e.total != null, g = actGoal(first) + actGoal(e);
      (e.acts || []).forEach(a => {
        const same = (first.acts || []).find(x => x.sub === a.sub);
        if (same) same.min = (same.min || 0) + (a.min || 0); else first.acts = (first.acts || []).concat(a);
      });
      if (e.archived && e.archived.length) first.archived = (first.archived || []).concat(e.archived);
      if (hadTotal) first.total = g;
      first.goal = actGoal(first); gone.add(e.id);
    });
    return { entries: es.filter(e => !gone.has(e.id)), changed: gone.size > 0 };
  }
  // records to write / delete so the store matches `next` (compares without the store stamp u)
  function entryDiff(prev, next) {
    const strip = r => { const x = cp(r); delete x.u; return JSON.stringify(x); };
    const old = {}; (prev || []).forEach(e => { old[e.id] = e; });
    const put = (next || []).filter(e => !old[e.id] || strip(old[e.id]) !== strip(e));
    const ids = new Set((next || []).map(e => e.id));
    return { put, remove: (prev || []).filter(e => !ids.has(e.id)).map(e => e.id) };
  }
  // the same for the old `goal` records the old screens still read (TBDefaults.legacyGoals(entries) → next)
  function goalDiff(prevList, nextObj) {
    const next = Object.values(nextObj || {});
    const d = entryDiff((prevList || []).map(g => { const x = cp(g); delete x.u; return x; }), next);
    return d;
  }
  // move an entry to a section (must / need / want), before entry `beforeId` (null = at the end); orders renumbered 0…n
  function moveEntry(entries, id, kind, beforeId) {
    const es = cp(entries || []), e = es.find(x => x.id === id); if (!e || !KORDER.hasOwnProperty(kind)) return es;
    const from = e.kind; e.kind = kind;
    const sec = sortEntries(es.filter(x => x.kind === kind && x.id !== id));
    const at = beforeId ? sec.findIndex(x => x.id === beforeId) : -1;
    sec.splice(at >= 0 ? at : sec.length, 0, e);
    sec.forEach((x, i) => { x.order = i; });
    if (from !== kind) sortEntries(es.filter(x => x.kind === from)).forEach((x, i) => { x.order = i; });
    return es;
  }
  // activities of a tile that no entry uses yet (rule 3: inside one tile an activity belongs to one entry)
  function freeSubs(entries, subcats, cat) {
    const used = new Set(); (entries || []).filter(e => e.cat === cat).forEach(e => (e.acts || []).forEach(a => used.add(a.sub)));
    return (subcats || []).filter(s => s.cat === cat && !s.deleted && !s.archived && !used.has(s.id)).sort((a, b) => ((a.order ?? 1e9) - (b.order ?? 1e9)) || String(a.name).localeCompare(b.name));
  }
  // a new entry for a tile in a section: its first free activity, 1 h a week (0 when the tile has no free activity)
  function addEntry(entries, cat, kind, subcats, id) {
    const es = cp(entries || []), f = freeSubs(es, subcats, cat)[0];
    const order = es.filter(x => x.kind === kind).reduce((m, x) => Math.max(m, (x.order ?? -1) + 1), 0);
    const e = { id, cat, kind, order, acts: f ? [{ sub: f.id, d: f.name, min: 60 }] : [], goal: f ? 60 : 0 };
    es.push(e); return es;
  }
  // add an activity (subcategory) to an entry with `min` minutes a week (goal goes up by min); opts.until = 'YYYY-MM-DD' (one week only)
  function addAct(entries, eid, sub, name, min, opts) {
    const es = cp(entries || []), e = es.find(x => x.id === eid); if (!e || !sub) return es;
    if (es.some(x => x.cat === e.cat && (x.acts || []).some(a => a.sub === sub))) return es;   // already in an entry of this tile
    const a = { sub, d: name, min: Math.max(0, Math.round((min || 0) / STEP) * STEP) };
    if (opts && opts.until) a.until = opts.until;
    e.acts = (e.acts || []).concat(a); fixGoal(e); return es;
  }
  // take an activity out of its entry (its minutes leave the goal → Unplanned); tapped time then counts as the tile's "Other"
  function removeAct(entries, eid, sub) {
    const es = cp(entries || []), e = es.find(x => x.id === eid); if (!e) return es;
    e.acts = (e.acts || []).filter(a => a.sub !== sub); fixGoal(e); return es;
  }
  // activity order inside an entry ('lowest first' takes from the bottom, freed time goes to the top)
  function moveAct(entries, eid, from, to) {
    const es = cp(entries || []), e = es.find(x => x.id === eid); if (!e || !e.acts || !e.acts[from]) return es;
    const [a] = e.acts.splice(from, 1); e.acts.splice(Math.max(0, Math.min(e.acts.length, to)), 0, a); return es;
  }
  function toggleLock(entries, eid, sub) {
    const es = cp(entries || []), e = es.find(x => x.id === eid), a = e && (e.acts || []).find(x => x.sub === sub); if (!a) return es;
    if (a.lock) delete a.lock; else a.lock = true; return es;
  }
  // 04t (02r v3): finished goals move to the entry's Archived list by themselves: one-time goals after their week / date,
  // Regular / Custom after their "until" date (engine actEnd). They leave the goal list, Overviews still count their taps.
  // entry.archived = [{ sub, d, min, gt?, until?, endedOn }] (additive field)
  function archiveActs(entries, today) {
    const E = engine(), gone = [], es = cp(entries || []);
    es.forEach(e => {
      const keep = [], done = [];
      (e.acts || []).forEach(a => { const end = E ? E.actEnd(a) : a.until || null; (end && end < today ? done : keep).push(a); });
      if (!done.length) return;
      done.forEach(a => { const x = Object.assign({}, a, { endedOn: E ? E.actEnd(a) : a.until }); delete x.lock; gone.push({ eid: e.id, sub: a.sub, d: a.d }); e.archived = (e.archived || []).concat(x); });
      e.acts = keep; fixGoal(e);
    });
    return { entries: es, gone };
  }
  // "Can I say yes?" preview: the Unplanned-time slider with tried items (minutes) taken out first
  function tryPreview(week, tryMin, buffer) {
    const left = (week ? week.left : 0) - (tryMin || 0);
    if (left < 0) return { left, over: -left, buffer: 0, unplanned: 0 };
    const b = buffer == null ? Math.round(left / 2 / STEP) * STEP : Math.max(0, Math.min(left, buffer));
    return { left, over: 0, buffer: b, unplanned: left - b };
  }
  // a week accepted in Goals stays accepted while goals and plannable time are the same ("any change after Accept reopens it")
  const weekSig = w => (w ? Math.round(w.G) + '|' + Math.round(w.C) : '');
  // traffic-light text line (rule 5: colour + text carry ahead / behind; no "plan so far" tick)
  function tlLine(st, fmt, numbers) {   // 04s (A7): numbers === false → only "ahead / behind / on target", no minutes
    const f = fmt || (m => Math.round(m) + ' min'), nums = numbers !== false;
    if (!st || !st.target) return { word: 'no goal this week', cls: 'none' };
    if (st.tl === 'blue') return { word: 'reached' + (nums && st.tap > st.target ? ' · ' + f(st.tap - st.target) + ' overtime' : ''), cls: 'blue' };   // v0.11.006 F-087: tapped above the category total = overtime
    const d = Math.round(st.diff), ahead = d >= 0, small = Math.abs(d) < 5;
    const tail = small ? (nums ? 'on time' : 'on target') : nums ? (ahead ? f(d) + ' ahead' : f(-d) + ' behind') : (ahead ? 'ahead' : 'behind');
    if (st.tl === 'green') return { word: 'on your plan · ' + tail, cls: 'green' };
    if (st.tl === 'yellow') return { word: 'off your plan, still OK · ' + tail, cls: 'yellow' };
    return { word: (ahead ? 'far ahead · ' : "won't reach it at this rate · ") + tail, cls: 'red' };
  }

  // ---------- 04q4: timed chains editor (rule 13) ----------
  /* Stored the way the engine runs them (plan_engine.js chainTimeline): the first step of a same-time group keeps the group's
     total, every "∥ same time" step right below it its own minutes out of that total. The editor shows each part's own minutes;
     it edits them and writes the totals back (chStore). */
  const chHead = (steps, si) => { let j = si - 1; while (j > 0 && steps[j].par) j--; return j; };
  const chPars = (steps, j) => { const o = []; for (let i = j + 1; i < steps.length && steps[i].par; i++) o.push(i); return o; };
  function chainRows(chain) {
    const st = (chain && chain.steps) || [];
    const rows = st.map((s, i) => ({ i, k: s.k || s.c, sub: s.sub || null, d: s.d || null, dur: s.dur || 0, stored: s.dur || 0, par: !!(s.par && i > 0), group: [] }));
    rows.forEach((r, i) => {
      if (r.par) return;
      const ps = chPars(st, i); let left = r.stored;
      ps.forEach(j => { const d = Math.min(rows[j].stored, left); rows[j].dur = d; left -= d; });
      r.dur = left; r.group = ps; if (ps.length) r.together = r.stored;
    });
    return { rows, window: rows.reduce((a, r) => a + r.dur, 0) };
  }
  const chStep = (k, sub, d, dur, par) => Object.assign({ k, c: k, sub: sub || null, d: d || null, dur }, par ? { par: true } : {});
  const chNorm = s => chStep(s.k || s.c, s.sub, s.d, Math.max(STEP, Math.round((s.dur || 0) / STEP) * STEP), s.par);
  // [first, after last] of the same-time group that holds step i
  const chSpan = (st, i) => { let a = i; while (a > 0 && st[a].par) a--; let b = a + 1; while (b < st.length && st[b].par) b++; return [a, b]; };
  // the steps with their own minutes (each at least 5) …
  function chParts(chain) {
    const R = chainRows(chain).rows;
    return cp(chain.steps || []).map((s, i) => { s.dur = Math.max(STEP, Math.round(R[i].dur / STEP) * STEP); if (!R[i].par) delete s.par; return s; });
  }
  // … and back to the stored form (a group's first step = the total)
  function chStore(chain, parts) {
    const c = Object.assign(cp(chain), { steps: cp(parts) });
    for (let a = 0; a < parts.length;) {
      const b = chSpan(parts, a)[1];
      c.steps[a].dur = parts.slice(a, b).reduce((x, s) => x + s.dur, 0); delete c.steps[a].par; a = b;
    }
    return c;
  }
  // one entry per step on the clock: { at: index of its first step, m: [rows], dur: total }
  function chainGroups(chain) {
    const out = [];
    chainRows(chain).rows.forEach(r => { if (!r.par) out.push({ at: r.i, m: [], dur: 0 }); const g = out[out.length - 1]; g.m.push(r); g.dur += r.dur; });
    return out;
  }
  // one step's minutes. In a group the total stays: the next parts below give or take, then the ones above; each keeps 5
  function chainSetLen(chain, si, v) {
    if (!(chain.steps || [])[si]) return { chain: cp(chain), ok: false };
    const st = chParts(chain), [a, b] = chSpan(st, si);
    v = Math.max(STEP, Math.round(v / STEP) * STEP);
    if (b - a === 1) st[si].dur = v;
    else {
      v = Math.min(v, st.slice(a, b).reduce((x, s) => x + s.dur, 0) - STEP * (b - a - 1));
      let diff = v - st[si].dur; st[si].dur = v;
      const order = [];
      for (let j = si + 1; j < b; j++) order.push(j);
      for (let j = si - 1; j >= a; j--) order.push(j);
      order.forEach(j => {
        if (diff < 0) { st[j].dur -= diff; diff = 0; } else if (diff > 0) { const take = Math.min(diff, st[j].dur - STEP); st[j].dur -= take; diff -= take; }
      });
    }
    return { chain: chStore(chain, st), ok: true };
  }
  // the total of the group that starts at `at`: parts keep their shares, in 5 min units, each at least 5, sum exact
  function chainSetTotal(chain, at, v) {
    if (!(chain.steps || [])[at]) return { chain: cp(chain), ok: false };
    const st = chParts(chain), [a, b] = chSpan(st, at), part = st.slice(a, b);
    const units = Math.max(part.length, Math.round(v / STEP)), all = part.reduce((x, s) => x + s.dur, 0);
    const raw = part.map(s => units * s.dur / all), out = raw.map(x => Math.max(1, Math.floor(x)));
    let rest = units - out.reduce((x, y) => x + y, 0);
    while (rest > 0) { let m = 0; raw.forEach((x, j) => { if (x - out[j] > raw[m] - out[m]) m = j; }); out[m]++; rest--; }
    while (rest < 0) { let m = -1; raw.forEach((x, j) => { if (out[j] > 1 && (m < 0 || out[j] - x > out[m] - raw[m])) m = j; }); out[m]--; rest++; }
    part.forEach((s, j) => { s.dur = out[j] * STEP; });
    return { chain: chStore(chain, st), ok: true };
  }
  // "› then" ↔ "∥ same time" (not for the first step): every step keeps its minutes, so joining adds the lengths up
  function chainTogglePar(chain, si) {
    if (si < 1 || !(chain.steps || [])[si]) return { chain: cp(chain), ok: false };
    const st = chParts(chain);
    if (st[si].par) delete st[si].par; else st[si].par = true;
    return { chain: chStore(chain, st), ok: true };
  }
  // new step before position i; between two parts of a group it joins that group
  function chainInsertStep(chain, i, step) {
    const st = chParts(chain), s = Object.assign({}, step);
    i = Math.max(0, Math.min(st.length, i));
    if (st[i] && st[i].par) s.par = true; else delete s.par;
    st.splice(i, 0, s);
    return { chain: chStore(chain, st), ok: true };
  }
  // remove a step: a group's total drops by its minutes; without its first step the rest stays a group
  function chainRemoveStep(chain, si) {
    if (!(chain.steps || [])[si]) return { chain: cp(chain), ok: false };
    if (chain.steps.length < 2) return { chain: cp(chain), ok: false, msg: 'A chain needs at least one step. Delete the chain instead.' };
    const st = chParts(chain);
    if (!st[si].par && st[si + 1]) delete st[si + 1].par;
    st.splice(si, 1); delete st[0].par;
    return { chain: chStore(chain, st), ok: true };
  }

  // ---------- chains in day types ----------
  const sameAct = (s, b) => (s.k || s.c) === b.k && (s.sub && b.sub ? s.sub === b.sub : (s.d || null) === (b.d || null));
  /* the chain takes the place of the locked part / block whose activity is in it (first step wins, then a locked part) and keeps
     that part's range; no match: a new locked part without range (chainOnly). → { blocks, i } */
  function chainAddPart(blocks, chain) {
    const bl = cp(blocks || []), st = chain.steps || [], E = engine(), first = E.firstSteps(chain);
    const has = (list, b) => list.some(s => sameAct(s, b));
    const rank = b => (has(first, b) ? 0 : 2) + (b.lock ? 0 : 1);
    const hit = bl.map((b, i) => ({ b, i })).filter(o => !o.b.chain && !o.b.work && has(st, o.b)).sort((x, y) => rank(x.b) - rank(y.b) || x.i - y.i)[0];
    if (hit) { hit.b.chain = chain.id; return { blocks: bl, i: hit.i }; }
    const s = st[0] || {};
    bl.push({ k: s.k || s.c, d: s.d || null, sub: s.sub || null, dur: chainRows(chain).window, pin: null, lock: {}, chain: chain.id, chainOnly: true });
    return { blocks: bl, i: bl.length - 1 };
  }

  // ---------- chains on one day (Days) ----------
  /* ref: 'p<j>' = the day's pick j (rec.chains) · 't<i>' = chain part i of the day type (changes in rec.tc)
     blk = the opened engine row · a pick replaces that block for this day */
  function dayChainPick(rec, tblocks, blk, id) {
    const o = cp(rec || {});
    const part = blk.src === 'lock' ? blk.part : /^t\d+$/.test(blk.cid || '') ? +blk.cid.slice(1) : null;
    const b = part != null ? (tblocks || [])[part] : null;
    if (b && (b.chain || b.chainOnly)) return { rec: dayChainSet(o, tblocks, 't' + part, { id, start: blk.start }), ref: 't' + part };
    const rep = part != null ? { part } : blk.kind === 'goal' ? { g: blk.eid } : /^x/.test(blk.cid || '') ? { x: blk.cid } : null;
    o.chains = (o.chains || []).concat(Object.assign({ id, start: blk.start }, rep ? { rep } : {}));
    return { rec: o, ref: 'p' + (o.chains.length - 1) };
  }
  function dayChainSet(rec, tblocks, ref, f) {
    const o = cp(rec || {}), n = +ref.slice(1);
    if (ref[0] === 'p') { if ((o.chains || [])[n]) o.chains[n] = Object.assign({}, o.chains[n], f); return o; }
    const x = Object.assign({}, (o.tc || {})[n], f); delete x.off;
    if (x.id === ((tblocks || [])[n] || {}).chain) delete x.id;
    o.tc = Object.assign({}, o.tc);
    if (Object.keys(x).length) o.tc[n] = x; else delete o.tc[n];
    if (!Object.keys(o.tc).length) delete o.tc;
    return o;
  }
  // "Remove this chain from today": the block comes back
  function dayChainRemove(rec, ref) {
    const o = cp(rec || {}), n = +ref.slice(1);
    if (ref[0] === 'p') o.chains = (o.chains || []).filter((c, i) => i !== n);
    else o.tc = Object.assign({}, o.tc, { [n]: { off: true } });
    return o;
  }
  // a day type's chain part i is gone: this day's changes of it go too → new record or null (unchanged)
  function dayForgetChain(rec, i) {
    if (!rec || !rec.tc || !rec.tc[i]) return null;
    const o = cp(rec); delete o.tc[i]; if (!Object.keys(o.tc).length) delete o.tc;
    return o;
  }
  // day rows: the segments of one same-time step become ONE row (members = the segments)
  function chainDayRows(B) {
    const out = [];
    (B || []).forEach(b => {
      if (b.src !== 'chain') { out.push(b); return; }
      const p = out[out.length - 1];
      if (p && p.src === 'chain' && p.chain === b.chain && p.pick === b.pick && p.cpart === b.cpart && p.grp === b.grp && p.start + p.dur === b.start) {
        p.dur += b.dur; p.members.push(b); p.late = Math.max(+p.late || 0, +b.late || 0);
      } else out.push(Object.assign({}, b, { members: [b] }));
    });
    return out;
  }

  // ---------- 04q4: day types (Templates tab, rule 14) ----------
  // a template block i was removed: day records pointing at part indexes (`at`, `skip`) follow the shift. Returns a new record or null (unchanged).
  function dropPartIndex(rec, i) {
    const onPart = c => !!(c && c.rep && c.rep.part != null);
    if (!rec || (!rec.at && !rec.skip && !rec.tc && !(rec.chains || []).some(onPart))) return null;
    const o = cp(rec); let ch = false;
    if (o.tc) { const n = {}; Object.keys(o.tc).forEach(k => { const j = +k; if (j === i) { ch = true; return; } if (j > i) ch = true; n[j > i ? j - 1 : j] = o.tc[k]; }); o.tc = n; if (!Object.keys(n).length) delete o.tc; }
    if ((o.chains || []).some(c => onPart(c) && c.rep.part >= i)) {
      ch = true; o.chains = o.chains.filter(c => !(onPart(c) && c.rep.part === i));
      o.chains.forEach(c => { if (onPart(c) && c.rep.part > i) c.rep.part--; });
      if (!o.chains.length) delete o.chains;
    }
    if (o.at) { const n = {}; Object.keys(o.at).forEach(k => { const j = +k; if (j === i) { ch = true; return; } if (j > i) ch = true; n[j > i ? j - 1 : j] = o.at[k]; }); o.at = n; if (!Object.keys(n).length) delete o.at; }
    if (o.skip) { const n = o.skip.filter(j => j !== i).map(j => j > i ? j - 1 : j); if (n.length !== o.skip.length || o.skip.some(j => j > i)) ch = true; o.skip = n; if (!n.length) delete o.skip; }
    return ch ? o : null;
  }
  // range check for a locked part: '' = OK, else the reason
  function rangeProblem(from, to, dur) {
    if (from != null && to != null && to <= from) return 'The range ends before it starts.';
    if (from != null && to != null && to - from < dur) return 'The range is shorter than the minimum length.';
    return '';
  }
  // a day type explicitly given to a date (Calendar shows only these; empty = the default type is used)
  /* F-066: a day record with a NEW day type (Calendar, Days "Day type" chips). The type's own timing belongs to the old type, so it goes:
     wake / bed (the new type's wake-up and bedtime show), at / skip (moved / left-out parts), ord and the t<index> parts of adj / gapAt
     (they name the old type's blocks). The day's own additions stay: extra, chains, fill, goal-time changes (adj by entry), gapAt by entry. */
  // v0.11.008 F-095: auto = true → the type only copies the default: it follows the Settings workdays; else it was picked by hand
  function retypeDay(rec, base, auto) {
    const o = cp(rec || {});
    if (auto) { o.auto = true; delete o.own; } else { o.own = true; delete o.auto; }
    if (o.base === base) return o;
    o.base = base;
    ['wake', 'bed', 'bedBy', 'at', 'skip', 'ord', 'tc'].forEach(f => { delete o[f]; });
    if (o.chains) { o.chains = o.chains.filter(c => !(c.rep && c.rep.part != null)); if (!o.chains.length) delete o.chains; }
    ['adj', 'gapAt'].forEach(f => {
      if (!o[f]) return;
      const n = {}; Object.keys(o[f]).forEach(k => { if (!/^t\d+$/.test(k)) n[k] = o[f][k]; });
      if (Object.keys(n).length) o[f] = n; else delete o[f];
    });
    return o;
  }
  // v0.11.008: a stored copy of the default shows the type the date runs on now (it follows the Settings workdays)
  const explicitType = (rec, types, workdays) => (rec && !rec.deleted && rec.base && types && types[rec.base] ? typeIdFor(rec.id, rec, types, workdays) : null);
  /* ---------- v0.11.012 F-104: "Reset all" in the Calendar ----------
     Own changes of a date = a day type given by hand, or any of its own blocks / times / bedtime / wake-up. */
  const OWN_FIELDS = ['wake', 'bed', 'bedBy', 'at', 'chains', 'extra', 'adj', 'fill', 'skip', 'ord', 'gapAt', 'tc'];
  const hasOwnDay = (rec, types) => !!(rec && !rec.deleted && (handType(rec.id, rec, types) || OWN_FIELDS.some(f => cleanDay(rec)[f] != null)));
  /* Today: what already passed or runs, and locked entries, stay.
     o = { types, workdays, now: minutes of the day, dayFor(rec) → { wake, bed, blocks: [{ k, sub, d, pin, dur }] }, lockedEntry(key) }
     Every own change is taken out on its own and only if everything that started before `now` stays exactly as it is.
     → the record that stays (may hold nothing of its own any more) */
  function resetToday(rec, o) {
    const def = typeIdFor(rec.id, null, o.types, o.workdays), lockedEntry = o.lockedEntry || (() => false);
    const sig = r => {
      const d = o.dayFor(r) || { blocks: [] };
      return JSON.stringify([d.wake <= o.now ? d.wake : null, d.bed <= o.now ? d.bed : null,
        d.blocks.filter(b => b.pin < o.now).map(b => [b.k, b.sub || null, b.d || null, b.pin, b.dur])]);
    };
    let cur = cleanDay(rec);
    const want = sig(cur);
    const attempt = change => {
      const t = cleanDay(change(cp(cur)));
      if (JSON.stringify(t) !== JSON.stringify(cur) && sig(t) === want) { cur = t; return true; }
      return false;
    };
    const keepX = x => !!x.xl, keepKey = k => lockedEntry(k) || (cur.extra || []).some(x => x.xl && 'x' + x.id === k);
    const plain = r => retypeDay(r, def, true);
    // everything at once first
    if (attempt(r => {
      const t = { id: r.id, base: def, auto: true, extra: (r.extra || []).filter(keepX) };
      ['adj', 'gapAt'].forEach(f => { t[f] = {}; Object.keys(r[f] || {}).filter(keepKey).forEach(k => { t[f][k] = r[f][k]; }); });
      return t;
    })) return cur;
    for (let pass = 0; pass < 2; pass++) {
      attempt(plain);
      attempt(r => { delete r.bed; delete r.bedBy; return r; });
      attempt(r => { delete r.fill; return r; });
      ['chains', 'extra', 'skip'].forEach(f => {
        for (let i = (cur[f] || []).length - 1; i >= 0; i--) {
          if (f === 'extra' && keepX(cur[f][i])) continue;
          attempt(r => { r[f].splice(i, 1); return r; });
        }
      });
      attempt(r => { delete r.ord; return r; });
      ['at', 'adj', 'gapAt', 'tc'].forEach(f => Object.keys(cur[f] || {}).forEach(k => {
        if (f !== 'at' && f !== 'tc' && keepKey(k)) return;
        attempt(r => { if (r[f]) delete r[f][k]; return r; });
      }));
      attempt(r => { delete r.wake; return r; });
    }
    return cur;
  }


  /* ---------- 04u (02r v3–v5): Days entries ----------
     blk = an engine row { kind: 'goal' | 'block', cid, eid, k, sub, d } · rec = the day record (copies are returned)
     gapAt[cid] = unplanned minutes kept right after that entry. */
  const gapOf = (rec, cid) => ((rec && rec.gapAt) || {})[cid] || 0;
  function setGap(o, cid, m) {
    o.gapAt = Object.assign({}, o.gapAt); if (m > 0) o.gapAt[cid] = m; else delete o.gapAt[cid];
    if (!Object.keys(o.gapAt).length) delete o.gapAt;
  }
  const extraIx = (rec, cid) => ((rec && rec.extra) || []).findIndex((y, n) => cid === 'x' + (y.id || '#' + n));
  function addLen(o, blk, delta) {   // goal time: adj[entry] · own entry: its length · day-type block: adj['t<i>']
    if (blk.kind === 'goal') { o.adj = Object.assign({}, o.adj); o.adj[blk.eid] = (o.adj[blk.eid] || 0) + delta; if (!o.adj[blk.eid]) delete o.adj[blk.eid]; return true; }
    const i = extraIx(o, blk.cid);
    if (i >= 0) { o.extra = o.extra.slice(); o.extra[i] = Object.assign({}, o.extra[i], { dur: Math.max(0, (o.extra[i].dur || 0) + delta) }); return true; }
    if (/^t\d+$/.test(blk.cid || '')) { o.adj = Object.assign({}, o.adj); o.adj[blk.cid] = (o.adj[blk.cid] || 0) + delta; if (!o.adj[blk.cid]) delete o.adj[blk.cid]; return true; }
    return false;
  }
  // resize rule: shorter → the freed time stays right after it (nothing below moves) · longer → eats that time first, then the engine
  // pushes the next entries later (around fixed ones); past bedtime = "overtime / less sleep"
  function resizeEntry(rec, blk, delta) {
    const o = cp(rec || {}); if (!delta || !addLen(o, blk, delta)) return o;
    setGap(o, blk.cid, gapOf(o, blk.cid) - delta);
    return o;
  }
  // new entry from "Tap to add": x = { id, k, sub, d, dur, xl? } · prev = the flexible entry right before the gap (null = first)
  // seq = the day's flexible entries in the order shown · gkey = the entry whose kept gap this was
  function addInGap(rec, x, prev, seq, gkey) {
    const o = cp(rec || {}), cid = 'x' + x.id;
    o.extra = (o.extra || []).concat(Object.assign({ id: x.id, k: x.k, sub: x.sub || null, d: x.d || null, dur: x.dur }, x.xl ? { xl: true } : {}));
    if (gkey && gapOf(o, gkey)) { const rest = Math.max(0, gapOf(o, gkey) - x.dur); setGap(o, gkey, 0); if (rest) setGap(o, cid, rest); }
    const s = (seq || []).filter(c => c !== cid), i = prev ? s.indexOf(prev) : -1; s.splice(i + 1, 0, cid); o.ord = s;
    return o;
  }
  // a fixed date put into a kept gap: the gap gets shorter by its length
  function cutGap(rec, gkey, dur) { const o = cp(rec || {}); if (gkey && gapOf(o, gkey)) setGap(o, gkey, gapOf(o, gkey) - dur); return o; }
  // locked entry shortened → Split: this entry keeps `keep`, a second locked entry (same activity) gets the rest, right after it
  function splitEntry(rec, blk, total, keep, id, seq) {
    const rest = total - keep, o = cp(rec || {}); if (rest < 15 || keep < 15) return o;   // each part at least 15 min
    addLen(o, blk, -rest);
    o.extra = (o.extra || []).concat({ id, k: blk.k, sub: blk.sub || null, d: blk.d || null, dur: rest, xl: true });
    const cid = 'x' + id, s = (seq || []).filter(c => c !== cid), i = s.indexOf(blk.cid); s.splice(i < 0 ? s.length : i + 1, 0, cid); o.ord = s;
    return o;
  }

  /* ---------- 04u (02r A12): "Can I say yes?" ----------
     week = engine planWeek (buffer / unplanned from the Unplanned slider) · target = the buffer target (Settings, 4 h)
     → { st: 'sure', from: 'unplanned' | 'buffer', left } or { st: 'notyet', short } */
  function yesCheck(week, dur, target) {
    const u = Math.max(0, week.unplanned || 0), b = Math.max(0, week.buffer || 0), canBuf = Math.max(0, b - (target || 0)), over = Math.max(0, week.over || 0);
    if (!over && dur <= u) return { st: 'sure', from: 'unplanned', left: u - dur };
    if (!over && dur - u <= canBuf) return { st: 'sure', from: 'buffer', left: b - (dur - u) };
    return { st: 'notyet', short: dur - u - canBuf + over };
  }
  /* "Not yet…": take `short` (15 min steps) from the lowest Wants first; never below fixed time, never tapped time, never a 🔒 activity.
     optsOf(eid) = the engine options (mode, tapped, floor). → { ok, entries, who: [{ eid, sub, min }] }; ok false = Needs would be needed */
  function yesTake(entries, short, optsOf) {
    const E = engine(); short = Math.ceil(Math.max(0, short) / 15) * 15;
    const wants = E.ordered(entries).filter(e => e.kind === 'want').reverse();
    const cap = e => -E.setGoal(entries, e.id, 0, Object.assign({}, optsOf(e.id), { mode: 'low', step: 15 })).change;
    if (wants.reduce((a, e) => a + cap(e), 0) < short) return { ok: false, entries, who: [] };
    let es = cp(entries), need = short; const who = [];
    wants.forEach(e => {
      if (need <= 0) return;
      const cur = es.find(x => x.id === e.id), before = (cur.acts || []).map(a => ({ sub: a.sub, min: a.min }));
      const r = E.setGoal(es, e.id, E.goalOf(cur) - need, Object.assign({}, optsOf(e.id), { mode: 'low', step: 15 }));
      need += r.change; es = r.entries;
      const now = es.find(x => x.id === e.id);
      before.forEach(b0 => { const a = (now.acts || []).find(x => x.sub === b0.sub); const d = b0.min - (a ? a.min : 0); if (d > 0) who.push({ eid: e.id, sub: b0.sub, min: d }); });
    });
    return { ok: need <= 0, entries: es, who };
  }

  const api = { workdaysOf, isWorkday, handType, workAboveMsg, noWorkDaysMsg, workDayGoal, goalDayDiv, floorMsg, addChoices, typedLen, lenTracker, STEP, parseClock, parseDur, insertBlock, r5, typeIdFor, withSkips, dayStats, lenFromBoxes, actFromBoxes, actStep, dayOf, actFromBoxesDay, actStepDay, totalUntil, cleanDay, DAY_FIELDS, addDays,
    chainRows, chainGroups, chainSetLen, chainSetTotal, chainTogglePar, chainInsertStep, chainRemoveStep, chainAddPart, dayChainPick, dayChainSet, dayChainRemove, dayForgetChain, chainDayRows, chStep, chNorm, dropPartIndex, rangeProblem, explicitType, retypeDay, hasOwnDay, resetToday,
    entryDiff, goalDiff, mergeDupEntries, moveEntry, freeSubs, addEntry, addAct, removeAct, moveAct, toggleLock, archiveActs, tryPreview, weekSig, tlLine, sortEntries, diffDays, weekdayOf, isWeekend, weekOf, monthOf, addMonths, isoWeek, hm,
    repeatHits, repeatsOn, lateRepeats, repMode, repFromMode, defaultMeta, metaFromRecord, calBlocks, buildDay, dayPlan, planFor, engineCtx, planCache, weekCtx, weekGoals, lastWeekGoals, goalsPicture, dayPicture, typesPicture,
    layoutDay, perTile, isFlex, resizeEntry, addInGap, cutGap, splitEntry, yesCheck, yesTake, gapOf, extraIx,
    goalMinutes, goalTargets, goalStatus, doneMinutes, planningWeek, shortLen, weekBefore, tappedWeek, tappedGoals, keptGoals, cleanBlock, toDayRecord, toTemplateRecord, saveOldDraft, DRAFT_ONLY, SHORT_MAX, cleanEmoji, cleanShort, dayMark };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TBPlansLogic = api;
})(typeof self !== 'undefined' ? self : this);
