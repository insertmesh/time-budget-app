/* Time Budget – Checkout / Check-in logic (step 04h3, 2026-11-26). Pure functions, no DOM, no storage.
   Used by app/screens/checkin.html and rewards.html; tested by tests/checkin.test.js.
   Browser: window.TBCheckin · Node: module.exports.

   Words:  window = the time span a checkout sorts (evening: 04:00 day start → now; morning: last evening checkout → next 04:00).
           row    = one line in the checkout: a tap (auto-approved or open), a gap (untapped time), overtime, or time past bedtime.
           val    = score value of a row (+2 improved, +1 kept, 0 neutral, −1 went wrong). Moves the day score.
           pts    = wallet points of a row (never negative; DATA_MODEL D14).                                                     */
(function (root) {
  'use strict';
  const NAMES = { a09: 'Work', a08: 'Commute', a05: 'Chores', a06: 'Food', a01: 'Family', a02: 'Friends', a04: 'Hobby', a03: 'Self Care', stuck: 'Stuck', sleep: 'Sleep' };
  const STUCK_TYPES = ['Relationship issues', 'Meltdown', 'Shutdown', "Can't start", 'Low energy'];   // = timer.html STUCK_TYPES (D13)
  const NOIDEA = 'TBH? No idea';
  const MIN = 60000, MINGAP = 2;            // gaps shorter than 2 min are ignored (tap jitter)
  const OVER_MIN = 30, LATE_MIN = 10;       // overtime row from 30 min past plan; bedtime row from 10 min past bed
  const BONUS = { closed: 3, planahead: 2, week: 5 };   // rewards v3 numbers (D14: fixed for now)

  // ---------- time ----------
  const pad = n => String(n).padStart(2, '0');
  const hmMin = s => { const [h, m] = String(s || '0:0').split(':').map(Number); return h * 60 + (m || 0); };
  const isoOf = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const midnight = date => { const [y, m, d] = date.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
  const atMin = (date, min) => { const [y, m, d] = date.split('-').map(Number); return new Date(y, m - 1, d, 0, min).getTime(); };   // min may be > 1440
  const dayStartMs = (date, cut = 240) => atMin(date, cut);
  const addDays = (date, n) => { const [y, m, d] = date.split('-').map(Number); return isoOf(new Date(y, m - 1, d + n)); };
  const dayKey = (ms, cut = 240) => { const d = new Date(ms); if (d.getHours() * 60 + d.getMinutes() < cut) d.setDate(d.getDate() - 1); return isoOf(d); };
  const clock = ms => { const d = new Date(ms); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const mins = (a, b) => Math.max(0, Math.round((b - a) / MIN));
  const fmtMin = m => { m = Math.round(m); const h = Math.floor(m / 60), r = m % 60; return (h ? h + ' h' : '') + (h && r ? ' ' : '') + (r || !h ? r + ' min' : ''); };
  const weekday = date => new Date(midnight(date)).getDay();   // 0 Sun … 6 Sat
  const weekStart = date => addDays(date, -((weekday(date) + 6) % 7));   // Monday

  // ---------- plan ----------
  // Day plan: the `day` record (id = date) if it has blocks, else template `weekend` (Sat/Sun) or `work`. Wake/bed: day → template → settings (D12).
  // 04r: planOf (optional) = the Plans engine's day (TBPlansLogic.planCache) → the same "planned" as Plans and the tap screen.
  function planFor(date, dayRec, templates, settings = {}, planOf = null) {
    if (planOf) { const e = planOf(date); if (e) return { src: 'engine', wake: e.wake, bed: e.bed, blocks: e.blocks }; }
    const wakeS = hmMin(settings.wake || '07:00'), bedS = hmMin(settings.bed || '22:30');
    if (dayRec && Array.isArray(dayRec.blocks)) return { src: 'day', wake: dayRec.wake ?? wakeS, bed: dayRec.bed ?? bedS, blocks: dayRec.blocks };
    const wd = weekday(date), H = (typeof module !== 'undefined' && module.exports ? require('../data/holidays.js') : typeof self !== 'undefined' && self.TBHolidays);
    // v0.11.013 F-109: a public holiday runs on Holiday, unless the date has its own type
    const tid = H && H.typeDay(date) && (templates || {}).holiday && !(dayRec && dayRec.own) ? 'holiday' : wd === 0 || wd === 6 ? 'weekend' : 'work';
    const t = (templates || {})[tid];
    if (t && Array.isArray(t.blocks)) return { src: tid, wake: t.wake ?? wakeS, bed: t.bed ?? bedS, blocks: t.blocks };
    return { src: 'none', wake: wakeS, bed: bedS < wakeS ? bedS + 1440 : bedS, blocks: [] };
  }
  // = plans.html layoutDay (02a v9): pinned blocks keep their start, the rest flows around them from wake.
  function layoutDay(p) {
    const anchors = p.blocks.map((x, i) => ({ x, i })).filter(o => o.x.pin != null).sort((a, c) => a.x.pin - c.x.pin);
    const flows = p.blocks.map((x, i) => ({ x, i })).filter(o => o.x.pin == null);
    const segs = []; let t = p.wake, ai = 0;
    const putAnchor = a => { segs.push({ i: a.i, start: a.x.pin, end: a.x.pin + a.x.dur }); t = Math.max(t, a.x.pin + a.x.dur); };
    flows.forEach(o => {
      let rem = o.x.dur;
      while (rem > 0) {
        const na = anchors[ai];
        if (na && na.x.pin < t + rem) {
          const before = Math.max(0, na.x.pin - t);
          if (before > 0) { segs.push({ i: o.i, start: t, end: t + before }); rem -= before; t += before; }
          putAnchor(na); ai++;
        } else { segs.push({ i: o.i, start: t, end: t + rem }); t += rem; rem = 0; }
      }
    });
    while (ai < anchors.length) putAnchor(anchors[ai++]);
    return segs;
  }
  // plan slots in ms: [{k, d, sub, from, to, dur (whole block, min)}]
  function planSlots(date, plan) {
    if (!plan || !plan.blocks || !plan.blocks.length) return [];
    return layoutDay(plan).map(s => { const b = plan.blocks[s.i]; return { k: b.k, d: b.d || null, sub: b.sub || null, from: atMin(date, s.start), to: atMin(date, s.end), dur: b.dur }; });
  }

  // ---------- helpers ----------
  const endOf = (e, now) => (e.end == null ? now : e.end);
  const catOf = e => e.cat || e.tile;
  const nameOf = (cat, sub, names = NAMES) => (names[cat] || cat) + (sub ? ' · ' + sub : '');
  function subIdOf(e, subs) {                     // tap → subcategory id (D4: taps carry the name)
    if (e.sub) return e.sub;
    if (!e.detail) return null;
    const s = (subs || []).find(x => x.cat === catOf(e) && x.name === e.detail);
    return s ? s.id : null;
  }
  const overlap = (a1, a2, b1, b2) => Math.max(0, Math.min(a2, b2) - Math.max(a1, b1));
  const stuckReason = e => e.reason || (STUCK_TYPES.includes(e.detail) ? e.detail : e.detail && e.detail !== 'private' && /overnight/.test(e.detail) ? e.detail : e.detail === 'private' ? 'private' : null);
  const opt = (label, val, fx) => ({ label, val, fx: fx || null });

  /* buildRows(o) → rows. o = { entries, date, kind ('evening'|'morning'), from, to, now, plan, untap ('A'|'B'|'C'), gap (min), gapto ('next'|'prev'),
       subs: [{id, cat, name}], names }   (04q7: o.cap is gone: no "want less" goals since 02q Musts / Needs / Wants)
     row = { key, type, from, to, min, cat, sub, title, sub2 (small text), auto, val, pts, q, opts:[{label,val,fx}], entry, entries, hidden } */
  function buildRows(o) {
    const names = o.names || NAMES, now = o.now, from = o.from, to = o.to;
    const subs = o.subs || [];
    const slots = planSlots(o.date, o.plan);
    const wakeMs = o.plan ? atMin(o.date, o.plan.wake) : from, bedMs = o.plan ? atMin(o.date, o.plan.bed) : to;
    const all = (o.entries || []).filter(e => e.start < to && endOf(e, now) > from).sort((a, b) => a.start - b.start);
    const rows = [];

    // 1) taps
    const groupMin = {};   // minutes per tap group (all entries, also outside the window)
    (o.entries || []).forEach(e => { groupMin[e.tap || e.id] = (groupMin[e.tap || e.id] || 0) + mins(e.start, endOf(e, now)); });
    const lastOfGroup = {};
    (o.entries || []).forEach(e => { const g = e.tap || e.id; if (!lastOfGroup[g] || e.start > lastOfGroup[g].start) lastOfGroup[g] = e; });
    all.filter(e => !e.checkin).forEach(e => {
      const s = Math.max(e.start, from), en = Math.min(endOf(e, now), to), m = mins(s, en);
      const cat = catOf(e), sid = subIdOf(e, subs), sname = e.detail || null;
      const base = { from: s, to: en, min: m, cat, sub: sname, subId: sid, entry: e.id, auto: true };
      if (cat === 'sleep') { rows.push(Object.assign(base, { key: 'e:' + e.id, type: 'tap', title: nameOf('sleep', null, names), sub2: 'sleep', val: 0, pts: 0, hidden: true })); return; }
      if (e.src === 'unplanned' && !e.cat) {        // 04k: time without a tap. Nothing to answer: no points, never lowers the score.
        rows.push(Object.assign(base, { key: 'e:' + e.id, type: 'unplanned', title: 'Unplanned time · ' + fmtMin(m), sub2: e.approved ? 'confirmed by you' : 'time not lost, just not logged', val: 0, pts: 0, confirmed: !!e.approved, running: e.end == null }));
        return;
      }
      if (cat === 'stuck') {
        const r = stuckReason(e);
        if (r || e.approved) rows.push(Object.assign(base, { key: 'e:' + e.id, type: 'tap', title: 'Stuck · ' + (r || 'reason given'), sub2: 'stuck, reason given', val: -1, pts: 1 }));
        else rows.push(Object.assign(base, { key: 'e:' + e.id, type: 'stuck', auto: false, title: 'Stuck (?) · ' + fmtMin(m), val: 0, pts: 0,
          q: 'You tapped the ? tile. What was it?',
          opts: STUCK_TYPES.map(x => opt(x, -1, { reason: x })).concat([opt('Actually fine: ' + names.a03, 0, { cat: 'a03', sub: null })]) }));
        return;
      }
      // planned?
      const slot = slots.filter(x => x.k === cat).sort((a, b) => overlap(b.from, b.to, s, en) - overlap(a.from, a.to, s, en))[0];
      const inPlan = slot && overlap(slot.from, slot.to, s, en) > 0;
      const plannedMin = e.pmin || (slot ? slot.dur : null);
      let val = 1, why = 'tapped by you';
      if (e.src === 'forgot') { val = 0; why = 'forgot to tap, approved'; }
      else if (e.src === 'plan') why = 'filled from the plan';
      else if (e.src === 'auto' && e.autoFrom) why = e.edited ? 'changed by you' : 'autopilot, from plan';
      else if (e.src === 'auto') why = 'started on its own';
      else if (e.edited) why = 'changed by you';
      else if (inPlan) why = 'planned, kept';
      const g = e.tap || e.id, total = groupMin[g];
      const carried = o.kind === 'morning' && e.start < from;   // still running at last night's checkout: earned its point there
      const autopilot = e.src === 'auto' && !!e.autoFrom && !e.edited;                // 04k: its times can be changed here
      rows.push(Object.assign(base, { key: 'e:' + e.id, type: 'tap', title: nameOf(cat, sname, names), sub2: carried ? why + ', continued' : why, val, pts: carried ? 0 : val >= 2 ? 2 : 1, autopilot }));

      // past bedtime (this entry's part after bed)
      const lateM = mins(Math.max(s, bedMs), en);
      if (bedMs < to && lateM >= LATE_MIN) {
        rows.push({ key: 'b:' + e.id, type: 'late', from: Math.max(s, bedMs), to: en, min: lateM, cat, sub: sname, entry: e.id, auto: false, val: 0, pts: 0,
          title: 'After bedtime · ' + nameOf(cat, sname, names), q: `Still running ${fmtMin(lateM)} past your planned bedtime (${clock(bedMs)}). What was it?`,
          opts: [opt('Forgot to tap out (was asleep)', 1, { slept: true }), opt('Worth it', 0), opt("Couldn't stop", -1), opt('Relationship issues', -1)] });
        return;
      }
      // overtime: the tap ran well past its planned length (checked on the tap's last entry)
      const okOver = (o.entries || []).some(x => (x.tap || x.id) === g && (x.okOver || x.autoOk));
      if (plannedMin && !okOver && lastOfGroup[g] === e && total - plannedMin >= OVER_MIN) {
        const extra = total - plannedMin;
        rows.push({ key: 'o:' + g, type: 'over', from: Math.max(s, en - extra * MIN), to: en, min: extra, cat, sub: sname, entry: e.id, auto: false, val: 0, pts: 0,
          title: 'Overtime · ' + nameOf(cat, sname, names), q: `Planned ${fmtMin(plannedMin)}, ran ${fmtMin(total)}. What were the extra ${fmtMin(extra)} mostly?`,
          opts: [opt((sname || names[cat]) + ' (worth it)', 1), opt('Forgot to tap the switch', 0), opt("Couldn't stop", -1), opt('Stuck', -1)] });
      }
    });

    // 2) gaps (untapped time) inside [wake, bed] of the window; a day without any tap (app not used) has none
    if (!all.some(e => catOf(e) !== 'sleep')) return rows.sort((p, q) => p.from - q.from);
    const gFrom = Math.max(from, wakeMs), gTo = Math.min(to, bedMs);
    const gaps = []; let t = gFrom;
    all.forEach(e => { const s = Math.min(Math.max(e.start, gFrom), gTo), en = Math.min(endOf(e, now), gTo); if (s - t >= MINGAP * MIN) gaps.push([t, s]); t = Math.max(t, en); });
    if (gTo - t >= MINGAP * MIN) gaps.push([t, gTo]);
    const neighbour = (a, b) => {
      const prev = all.filter(e => endOf(e, now) <= a + MIN).pop(), next = all.find(e => e.start >= b - MIN);
      return { prev, next };
    };
    gaps.forEach(([a, b]) => {
      const nb = neighbour(a, b);
      const parts = [];   // [from, to, slot|null]
      if (o.untap === 'C' && slots.length) {
        let c = a;
        slots.filter(x => x.to > a && x.from < b).sort((p, q) => p.from - q.from).forEach(x => {
          const s = Math.max(x.from, a), en = Math.min(x.to, b);
          if (s > c) parts.push([c, s, null]);
          if (en > Math.max(s, c)) parts.push([Math.max(s, c), en, x]);
          c = Math.max(c, en);
        });
        if (c < b) parts.push([c, b, null]);
      } else parts.push([a, b, null]);
      parts.filter(p => p[1] - p[0] >= MINGAP * MIN).forEach(([s, en, x]) => {
        const m = mins(s, en);
        if (x) { rows.push({ key: 'p:' + s, type: 'plan', from: s, to: en, min: m, cat: x.k, sub: x.d, subId: x.sub, auto: true, val: 1, pts: 0, title: nameOf(x.k, x.d, names), sub2: 'untapped, from the plan' }); return; }
        if (o.untap === 'B' && m <= (o.gap || 10)) {
          const j = (o.gapto === 'prev' ? nb.prev || nb.next : nb.next || nb.prev);
          if (j && catOf(j) !== 'sleep' && catOf(j) !== 'stuck') { rows.push({ key: 'j:' + s, type: 'join', from: s, to: en, min: m, cat: catOf(j), sub: j.detail || null, subId: subIdOf(j, subs), auto: true, val: 0, pts: 0, title: nameOf(catOf(j), j.detail, names), sub2: 'short gap, joined' }); return; }
        }
        const os = [], seen = new Set();
        const add = (cat, sub, val, tag) => { const k = cat + '|' + (sub || ''); if (seen.has(k) || !names[cat] || cat === 'sleep' || cat === 'stuck') return; seen.add(k); os.push(opt(nameOf(cat, sub, names) + (tag ? ' (' + tag + ')' : ''), val, { cat, sub: sub || null })); };
        slots.filter(x => overlap(x.from, x.to, s, en) > 0).forEach(x => add(x.k, x.d, 1, 'planned'));
        if (nb.prev) add(catOf(nb.prev), nb.prev.detail, 0, 'kept going');
        if (nb.next) add(catOf(nb.next), nb.next.detail, 0, 'started early');
        add('a03', null, 0);
        ["Can't start", 'Low energy', 'Shutdown'].forEach(x => os.push(opt(x, -1, { cat: 'stuck', reason: x })));
        const q = !all.some(e => e.start < s) ? 'Awake, but no tap yet. What was it?' : 'No tap here. What was it?';
        rows.push({ key: 'g:' + s, type: 'gap', from: s, to: en, min: m, cat: null, sub: null, auto: false, val: 0, pts: 0, title: 'Unlogged · ' + fmtMin(m), q, opts: os });
      });
    });
    return rows.sort((p, q) => p.from - q.from);
  }

  /* answers: { rowKey: { label, val, fx, fix? } }   reopen: { rowKey: true } (an auto row the user wants to change)
     fix (from the category picker) = { cat, sub (name or null), subId } */
  const isOpen = (r, reopen) => !r.auto || !!(reopen && reopen[r.key]);
  function state(rows, answers = {}, reopen = {}) {
    let sum = 0, max = 0, pts = 0, left = 0, sorted = 0;
    rows.forEach(r => {
      if (!isOpen(r, reopen)) { sum += r.val; max += r.val; pts += r.pts; return; }
      const a = answers[r.key];
      const best = r.opts && r.opts.length ? Math.max(1, ...r.opts.map(x => x.val)) : 1;
      max += best;
      if (a) { sum += a.val; pts += 1; sorted++; } else left++;
    });
    const score = max <= 0 ? (sum >= 0 ? 100 : 0) : Math.max(0, Math.min(100, Math.round(100 * sum / max)));
    return { score, pts, left, sorted, open: rows.filter(r => isOpen(r, reopen)).length };
  }
  // comment after an answer (TEXTS 5b + tap v9.2 SAY list); setting `comments` switches them off
  const SAY = { [NOIDEA]: 'Noted!', 'Meltdown': 'Damn.', 'Shutdown': 'Ouch.', 'Relationship issues': 'Rough one.', "Can't start": 'Happens.', 'Low energy': 'Low battery.',
    "Couldn't stop": 'Oops.', 'Stuck': 'Damn.', 'Forgot to tap out (was asleep)': 'Sleepy!', 'Worth it': 'Fair enough.', 'Forgot to tap the switch': 'Fair enough.' };
  const sayFor = (label, val) => SAY[label] || (/^Actually fine/.test(label) ? 'Sweet!' : / \(worth it\)$/.test(label) ? 'Yesss!' : val >= 2 ? 'Awesome!' : val > 0 ? 'Sweet!' : val < 0 ? 'Damn.' : 'Okay.');

  // what each answered/auto row writes onto its tap (TBData.updateEntry) at close
  function entryChanges(r, a, cid) {
    const ch = { approved: true, checkin: cid, points: a ? 1 : r.pts };
    const fx = a ? (a.fix || a.fx) : null;
    if (fx) {
      if (fx.reason) ch.reason = fx.reason;
      if (fx.cat && fx.cat !== r.cat) ch.cat = fx.cat;
      if (fx.subId !== undefined) ch.sub = fx.subId;
      else if (fx.cat) ch.sub = null;
    }
    return ch;
  }
  // the checkin record's rows (DATA_MODEL §4: rows:[{from, to, title, choice, points, auto, entry?}] + cat/sub/val/type, additive)
  function recordRows(rows, answers = {}, reopen = {}) {
    return rows.filter(r => !r.hidden).map(r => {
      const a = isOpen(r, reopen) ? answers[r.key] : null, fx = a ? (a.fix || a.fx) : null;
      const out = { key: r.key, type: r.type, from: r.from, to: r.to, title: r.title, choice: a ? a.label : r.sub2, points: a ? 1 : r.pts, val: a ? a.val : r.val, auto: !a };
      if (r.entry) out.entry = r.entry;
      out.cat = fx && fx.cat ? fx.cat : r.cat; out.sub = fx ? (fx.sub || null) : r.sub;
      if (fx && fx.reason) out.reason = fx.reason;
      return out;
    });
  }

  // ---------- points ----------
  // wallet = sum of events, never below 0 (D14); earned = only the + events (never goes down)
  const wallet = events => (events || []).slice().sort((a, b) => (a.at || 0) - (b.at || 0)).reduce((w, e) => Math.max(0, w + (e.points || 0)), 0);
  const earned = events => (events || []).reduce((a, e) => a + (e.points > 0 && e.why !== 'refund' ? e.points : 0), 0);
  // bonus events for closing a checkout. checkins = all closed checkin records (incl. the one just closed); events = existing reward_events
  function closeEvents(o) {
    const { date, kind, rowPts, checkins, events, tomorrowPlanned } = o, at = o.at || Date.now(), cid = date + '_' + kind;
    const has = (why, ref) => (events || []).some(e => e.why === why && e.ref === ref);
    const ev = [];
    if (rowPts > 0) ev.push({ id: 'rw_checkin_' + cid, at, points: rowPts, why: 'checkin', ref: cid });
    if (!has('closed', date)) ev.push({ id: 'rw_closed_' + date, at, points: BONUS.closed, why: 'closed', ref: date });
    if (kind === 'evening' && tomorrowPlanned && !has('planahead', addDays(date, 1))) ev.push({ id: 'rw_planahead_' + addDays(date, 1), at, points: BONUS.planahead, why: 'planahead', ref: addDays(date, 1) });
    const ws = weekStart(date), days = new Set((checkins || []).filter(c => weekStart(c.date) === ws).map(c => c.date));
    if (days.size >= 7 && !has('week', ws)) ev.push({ id: 'rw_week_' + ws, at, points: BONUS.week, why: 'week', ref: ws });
    return ev;
  }

  // ---------- v0.11.013 F-108: which check is offered now (Tap screen button, Plans › Days button) ----------
  const EARLY_MIN = 120, LONG_SLEEP = 180 * MIN;   // Check-out from 2 h before bedtime · a shorter sleep is a nap
  const isDone = (checkins, id) => (checkins || []).some(c => c.id === id && !c.open);
  // something you did yourself: not Sleep, not unplanned time, not a tile that started on its own
  const isTap = e => catOf(e) !== 'sleep' && !(e.src === 'unplanned' && !e.cat) && !(e.src === 'auto' && !e.edited && !e.approved);
  function gotUpAt(entries, from, now) {           // end of the last long sleep that ended in the current app day, else the day's start
    const by = {};
    entries.filter(e => catOf(e) === 'sleep' && e.end != null).forEach(e => {
      const s = by[e.tap || e.id] || (by[e.tap || e.id] = { ms: 0, end: 0 });
      s.ms += e.end - e.start; s.end = Math.max(s.end, e.end);
    });
    return Object.values(by).reduce((up, s) => s.ms >= LONG_SLEEP && s.end <= now ? Math.max(up, s.end) : up, from);
  }
  /* o = { now, planahead, daystart ('04:00'), bed (planned bedtime of the current app day, minutes; after midnight < daystart or > 1440),
           entries: taps, checkins: records } → null | { kind: 'evening' | 'morning', date, label } */
  function due(o) {
    const now = o.now, cut = hmMin(o.daystart || '04:00'), today = dayKey(now, cut), yest = addDays(today, -1);
    const from = atMin(today, cut), entries = o.entries || [];
    if (entries.some(e => e.end == null && catOf(e) === 'sleep')) return null;
    const tapped = (a, b) => entries.some(e => isTap(e) && e.start >= a && e.start < b);
    if (o.planahead === 'evening') {
      if (isDone(o.checkins, today + '_evening')) return null;
      const bed = o.bed < cut ? o.bed + 1440 : o.bed;
      if (now >= atMin(today, bed - EARLY_MIN)) return tapped(from, now + 1) ? { kind: 'evening', date: today, label: 'Daily check?' } : null;
      if (isDone(o.checkins, yest + '_evening')) return null;
    }
    if (isDone(o.checkins, yest + '_morning') || !tapped(atMin(yest, cut), from) || !tapped(gotUpAt(entries, from, now), now + 1)) return null;
    return { kind: 'morning', date: yest, label: 'Daily check?' };
  }
  // the Plans button (always there on Today) → { label, done, kind (null = the page picks) }
  function dayCheck(o) {
    const cut = hmMin(o.daystart || '04:00'), today = dayKey(o.now, cut);
    if (o.planahead === 'evening' && isDone(o.checkins, today + '_evening')) return { label: 'Daily check', done: true, kind: 'evening' };
    const d = due(o);
    if (d) return { label: 'Daily check', done: false, kind: d.kind };
    const done = isDone(o.checkins, addDays(today, -1) + '_morning');
    return { label: 'Daily check', done, kind: done ? 'morning' : null };
  }

  // ---------- v0.12.003 F-123: step 2 "Plan" of the Daily check ----------
  const SLEEP_DIFF = 30;   // minutes, earlier or later
  const fmtDur = m => { const h = Math.floor(m / 60), r = m % 60; return h ? h + ' h' + (r ? ' ' + pad(r) + ' min' : '') : r + ' min'; };   // = Plans > Days
  const minuteOf = ms => Math.floor(ms / MIN);
  // the day the check plans: a morning check's current app day, an evening check's next one
  const planDay = checkDate => addDays(checkDate, 1);
  // how Plans > Days is opened: today = the app day Plans counts in
  const plansHash = (day, today) => (day === today ? 'today' : day === addDays(today, 1) ? 'tomorrow' : 'day=' + day);
  // name of the day block (segs = the day without calendar dates: { name, start, dur }) a date covers the most, or null
  function overlapName(start, dur, segs) {
    let best = null, most = 0;
    (segs || []).forEach(s => { const o = overlap(s.start, s.start + s.dur, start, start + dur); if (o > most) { most = o; best = s.name; } });
    return best;
  }
  /* o = { kind, day (planned date), now,
           bedAt (planned bedtime of the check's date, ms), wakeAt (planned wake-up of `day`, ms),
           night: { from, to, state ('done' | 'running' | …) } (main night sleep, sleep.js) | null, asleep,
           dates: [{ id, name, start, dur, over }] (new calendar dates of `day`), gaps: [{ start, dur }] (minutes of `day`), mingap }
     → [{ id, icon, text (not escaped), sig (the facts: another sig = new again) }] */
  function planRows(o) {
    const out = [], day = o.day, now = o.now, n = o.night;
    const row = (id, icon, text, sig) => out.push({ id, icon, text, sig: id + '|' + day + '|' + sig });
    const off = (a, b) => Math.abs(minuteOf(a) - minuteOf(b)) >= SLEEP_DIFF;
    if (o.kind === 'morning') {
      if (n && n.from != null && o.bedAt != null && off(n.from, o.bedAt)) row('bed', '☾', 'Bedtime ' + clock(o.bedAt) + ' → went to bed ' + clock(n.from), clock(o.bedAt) + '|' + clock(n.from));
      if (n && n.state === 'done' && n.to != null && o.wakeAt != null && off(n.to, o.wakeAt)) row('wake', '☀', 'Wake up ' + clock(o.wakeAt) + ' → ' + clock(n.to), clock(o.wakeAt) + '|' + clock(n.to));
    } else if (!o.asleep && o.bedAt != null && minuteOf(now) - minuteOf(o.bedAt) >= SLEEP_DIFF) {
      row('bed', '☾', 'Bedtime ' + clock(o.bedAt) + ' → still up ' + clock(now), clock(o.bedAt) + '|up');
    }
    const hm = m => pad(Math.floor(m / 60) % 24) + ':' + pad(m % 60);
    (o.dates || []).slice().sort((a, b) => a.start - b.start).forEach(d => {
      const span = hm(d.start) + '-' + hm(d.start + d.dur);
      row('date:' + d.id, '◷', 'New date · ' + d.name + ' ' + span + (d.over ? ' · overlaps ' + d.over : ''), [d.name, d.start, d.dur, d.over || ''].join('|'));
    });
    const min = o.mingap || 20, gaps = (o.gaps || []).filter(g => g.dur >= min);
    const sum = gaps.reduce((a, g) => {
      if (o.kind !== 'morning') return a + g.dur;
      const left = Math.min(g.dur, Math.max(0, Math.round((atMin(day, g.start + g.dur) - now) / MIN)));   // a running gap is cut at now
      return a + (left >= min ? left : 0);
    }, 0);
    if (sum) row('free', '＋', 'Unplanned time · ' + fmtDur(sum), gaps.map(g => g.start + '+' + g.dur).join(','));
    return out;
  }
  /* A night with a short time awake is one night: from the first falling asleep to the last getting up.
     night = the main sleep (sleep.js) · sleeps = all sleeps [{ start, end, running }] · bedAt / wakeAt = as planned (ms).
     An earlier part counts when it ended after the planned bedtime, a later part when it began before the planned wake-up; an evening nap doesn't. */
  const AWAKE_MAX = 120;   // minutes awake in between
  function wholeNight(night, sleeps, bedAt, wakeAt) {
    if (!night || night.from == null || night.to == null) return night;
    const out = Object.assign({}, night), near = ms => ms >= 0 && ms <= AWAKE_MAX * MIN, list = (sleeps || []).slice().sort((x, y) => x.start - y.start);
    list.slice().reverse().forEach(x => { if (x.start < out.from && near(out.from - x.end) && x.end > bedAt) out.from = x.start; });
    list.forEach(x => { if (x.end > out.to && near(x.start - out.to) && x.start < wakeAt) { out.to = x.end; if (x.running) out.state = 'running'; } });
    return out;
  }
  const isTicked = (row, ticks) => !!ticks && ticks[row.id] === row.sig;
  // back from Plans: the opened row is ticked with the facts it has now (a row that is gone needs no tick)
  function settleTicks(rows, ticks, opened) {
    const out = Object.assign({}, ticks || {}), r = (rows || []).find(x => x.id === opened);
    if (r) out[r.id] = r.sig;
    return out;
  }
  const stepDone = (rows, ticks) => (rows || []).every(r => isTicked(r, ticks));   // nothing new counts as finished
  // "Plan for tomorrow saved": saved in Plans (doneAt), or step 2 of the evening check finished
  const planSaved = (doneAt, rows, ticks) => !!doneAt || stepDone(rows, ticks);

  const api = { SLEEP_DIFF, planDay, plansHash, overlapName, wholeNight, planRows, isTicked, settleTicks, stepDone, planSaved, due, dayCheck, NAMES, STUCK_TYPES, NOIDEA, BONUS, MINGAP, OVER_MIN, LATE_MIN,
    hmMin, isoOf, midnight, atMin, dayStartMs, addDays, dayKey, clock, mins, fmtMin, weekday, weekStart,
    planFor, layoutDay, planSlots, subIdOf, catOf, endOf, nameOf, buildRows, isOpen, state, sayFor, entryChanges, recordRows, wallet, earned, closeEvents };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TBCheckin = api;
})(typeof self !== 'undefined' ? self : this);
