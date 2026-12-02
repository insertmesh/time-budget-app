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
    if (rec && rec.edited && Array.isArray(rec.blocks)) {
      // 05b: calendar dates are not stored in the day (toDayRecord drops them), so add the current ones back here
      const p = { wake: rec.wake, bed: rec.bed, blocks: cp(rec.blocks).filter(x => !x.cal).concat(cp((ctx && ctx.late) || []), calBlocks(ctx && ctx.cal)) };
      if (p.wake == null || p.bed == null) { const b = buildDay(iso, m, tpls, ctx); if (p.wake == null) p.wake = b.wake; if (p.bed == null) p.bed = b.bed; }
      return { meta: m, plan: p };
    }
    return { meta: m, plan: buildDay(iso, m, tpls, ctx) };
  }
  /* For the timer (04h): src = { day: rec|null, templates: {id: tpl}, dayRecords: [day], calendar: [calendar_date], wake, bed }.
     Returns { wake, bed, blocks } for that date; same result Plans shows. */
  function planFor(iso, src) {
    src = src || {};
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

  // ---------- week: + / −, sliders, auto-fix (plans = { date: plan }, week = [dates]) → returns the dates it changed ----------
  function stepSize(net, mode) {
    if (mode && mode !== 'auto') return +mode;
    const n = Math.abs(net); return n >= 120 ? 60 : n >= 45 ? 30 : n >= 15 ? 15 : Math.max(5, Math.round(n / 5) * 5);
  }
  function weekStats(plans, week) {
    let awake = 0, planned = 0, unpl = 0, over = 0;
    week.forEach(d => { const L = layoutDay(plans[d]); awake += L.awake; planned += L.planned; unpl += L.unplanned; over += L.over; });
    const net = planned - awake;
    return { awake, planned, unpl, over, net, state: net > 10 ? 'over' : net < -10 ? 'under' : 'ok' };
  }
  function adjustTile(plans, week, k, delta, fallbackDay) {   // exact: adds / removes delta minutes over the tile's flexible blocks this week
    const bl = [], touched = new Set();
    week.forEach(d => plans[d].blocks.forEach(x => { if (x.k === k && isFlex(x)) { bl.push(x); touched.add(d); } }));
    if (!bl.length) { if (delta > 0) { const d = fallbackDay || week[0]; plans[d].blocks.push({ k, d: null, sub: null, dur: delta, pin: null }); touched.add(d); } return [...touched]; }
    const tot = bl.reduce((a, x) => a + x.dur, 0); let done = 0;
    bl.forEach(x => { const add = Math.round(delta * x.dur / tot / 5) * 5; const nd = Math.max(5, x.dur + add); done += nd - x.dur; x.dur = nd; });
    const big = bl.reduce((a, x) => x.dur > a.dur ? x : a, bl[0]); big.dur = Math.max(5, big.dur + (delta - done));
    return [...touched];
  }
  function autoFix(plans, week, touchedTiles, dragged) {   // every day: the other flexible blocks absorb the difference so the day is full again
    const changed = [], tt = touchedTiles || new Set();
    week.forEach(d => {
      const p = plans[d], L = layoutDay(p), room = L.awake - L.planned;
      if (!room) return;
      let others = p.blocks.filter(x => !tt.has(x.k) && isFlex(x));
      if (!others.length) others = p.blocks.filter(x => x.k !== dragged && isFlex(x));
      const O = others.reduce((a, x) => a + x.dur, 0);
      if (!O) return;
      const f = Math.max(0, (O + room) / O);
      others.forEach(x => x.dur = Math.max(5, Math.round(x.dur * f / 5) * 5));
      const rest = (O + room) - others.reduce((a, x) => a + x.dur, 0), big = others.reduce((a, x) => x.dur > a.dur ? x : a, others[0]);
      big.dur = Math.max(5, big.dur + rest); changed.push(d);
    });
    return changed;
  }
  function scaleTile(plans, week, k, newTotal) {   // sets tile k's weekly total; returns { date: change }
    const cur = {}; let flexSum = 0, fixSum = 0;
    week.forEach(d => { cur[d] = 0; plans[d].blocks.forEach(x => { if (x.k !== k) return; if (isFlex(x)) { cur[d] += x.dur; flexSum += x.dur; } else fixSum += x.dur; }); });
    const target = Math.max(0, newTotal - fixSum), delta = {};
    if (!flexSum) {
      if (target <= 0) { week.forEach(d => delta[d] = 0); return delta; }
      const each = r5(target / week.length);   // tile not planned yet this week: one block per day
      week.forEach(d => { plans[d].blocks.push({ k, d: null, sub: null, dur: each, pin: null }); delta[d] = each; }); return delta;
    }
    const f = target / flexSum;
    week.forEach(d => {
      let after = 0;
      plans[d].blocks = plans[d].blocks.filter(x => { if (x.k !== k || !isFlex(x)) return true; x.dur = Math.round(x.dur * f / 5) * 5; after += x.dur; return x.dur >= 5; });
      delta[d] = after - cur[d];
    });
    return delta;
  }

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

  // ---------- saving ("Plan done") ----------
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
  // one level: what the records looked like before this Plan done (null = did not exist)
  function undoRecord(beforeDays, beforeTpls, at) {
    const strip = r => { if (!r) return null; const o = cp(r); delete o.u; return o; };
    const days = {}; Object.keys(beforeDays).forEach(d => days[d] = strip(beforeDays[d]));
    const templates = {}; Object.keys(beforeTpls || {}).forEach(id => templates[id] = strip(beforeTpls[id]));
    return { id: 'last', days, templates, at };
  }

  // ---- 04m (rows 10, 12): typed times, 5-minute steps, insert before / after a block ----
  const STEP = 5;                                     // smallest step for every time and length in Plans
  const snap5 = m => Math.round(m / STEP) * STEP;
  // "7", "730", "07:30", "19.05", "7h30" → minutes of the day (rounded to 5 min). after = wake-up: earlier times count as after midnight.
  function parseClock(str, after) {
    const m = String(str == null ? '' : str).trim().match(/^(\d{1,2})(?:\s*[:.h]\s*|\s+)?(\d{2})?$/i);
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

  const api = { STEP, parseClock, parseDur, insertBlock, r5, addDays, diffDays, weekdayOf, isWeekend, weekOf, monthOf, addMonths, isoWeek, hm,
    repeatHits, repeatsOn, lateRepeats, repMode, repFromMode, defaultMeta, metaFromRecord, calBlocks, buildDay, dayPlan, planFor,
    layoutDay, perTile, isFlex, stepSize, weekStats, adjustTile, autoFix, scaleTile,
    goalMinutes, goalTargets, goalStatus, doneMinutes, cleanBlock, toDayRecord, toTemplateRecord, undoRecord, DRAFT_ONLY };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TBPlansLogic = api;
})(typeof self !== 'undefined' ? self : this);
