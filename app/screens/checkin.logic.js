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
  const PLAN_GAP = 20;                      // = TBPlanEngine.MINGAP: shortest unplanned block
  const BONUS = { closed: 3, week: 5 };     // rewards v3 numbers (D14: fixed for now)
  // v0.15.002: a shared entry (a chain's same-time group) stays ONE row; its title shows the minutes of each activity
  const store = () => (typeof module !== 'undefined' && module.exports ? require('../data/store.js') : root.TBData) || null;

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
       subs: [{id, cat, name}], names,
       own (check id: taps stamped by this check still show), since (end of the last closed check, ms) }   (04q7: o.cap is gone: no "want less" goals since 02q Musts / Needs / Wants)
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
    // a short or gap row: what it could have been
    const choices = (s, en, nb) => {
      const os = [], seen = new Set();
      const add = (cat, sub, val, tag) => { const k = cat + '|' + (sub || ''); if (seen.has(k) || !names[cat] || cat === 'sleep' || cat === 'stuck') return; seen.add(k); os.push(opt(nameOf(cat, sub, names) + (tag ? ' (' + tag + ')' : ''), val, { cat, sub: sub || null })); };
      slots.filter(x => overlap(x.from, x.to, s, en) > 0).forEach(x => add(x.k, x.d, 1, 'planned'));
      if (nb.prev && !(nb.prev.src === 'unplanned' && !nb.prev.cat)) add(catOf(nb.prev), nb.prev.detail, 0, 'kept going');
      if (nb.next && !(nb.next.src === 'unplanned' && !nb.next.cat)) add(catOf(nb.next), nb.next.detail, 0, 'started early');
      add('a03', null, 0);
      ["Can't start", 'Low energy', 'Shutdown'].forEach(x => os.push(opt(x, -1, { cat: 'stuck', reason: x })));
      return os;
    };
    const neighbour = (a, b) => {
      const prev = all.filter(e => endOf(e, now) <= a + MIN).pop(), next = all.find(e => e.start >= b - MIN);
      return { prev, next };
    };
    all.filter(e => !e.checkin || (o.own && e.checkin === o.own)).forEach(e => {
      const s = Math.max(e.start, from), en = Math.min(endOf(e, now), to), m = mins(s, en);
      const cat = catOf(e), sid = subIdOf(e, subs), sname = e.detail || null;
      const base = { from: s, to: en, min: m, cat, sub: sname, subId: sid, entry: e.id, auto: true };
      const split = store() && store().splitOf ? store().splitOf(e, now) : null;
      if (split) base.shared = true;
      if (cat === 'sleep') { rows.push(Object.assign(base, { key: 'e:' + e.id, type: 'tap', title: nameOf('sleep', null, names), sub2: 'sleep', val: 0, pts: 0, hidden: true })); return; }
      if (e.src === 'unplanned' && !e.cat) {        // 04k: time without a tap, never lowers the score. F-139: asked until answered.
        const un = Object.assign(base, { key: 'e:' + e.id, type: 'unplanned', title: 'Unplanned time · ' + fmtMin(m), sub2: e.approved ? 'confirmed by you' : 'time not lost, just not logged', val: 0, pts: 0, confirmed: !!e.approved, running: e.end == null });
        if (!e.approved && e.end != null && m >= MINGAP) Object.assign(un, { auto: false, q: 'What did you do?', opts: choices(s, en, neighbour(s, en)).map(x => opt(x.label, 0, x.fx)) });
        rows.push(un);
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
      const carried = o.since != null ? e.start < o.since : o.kind === 'morning' && e.start < from;   // running at the last check: earned its point there
      const autopilot = e.src === 'auto' && !!e.autoFrom && !e.edited;                // 04k: its times can be changed here
      rows.push(Object.assign(base, { key: 'e:' + e.id, type: 'tap', title: split ? split.map(x => (x.detail || names[x.tile] || x.tile) + ' ' + x.min).join(' · ') : nameOf(cat, sname, names), sub2: carried ? why + ', continued' : why, val, pts: carried ? 0 : val >= 2 ? 2 : 1, autopilot }));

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
        const os = choices(s, en, nb);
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
      if (r.type === 'unplanned') { if (a) { pts += 1; sorted++; } else left++; return; }   // never moves the score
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
      if (fx.cat && (fx.cat !== r.cat || r.type === 'unplanned')) ch.cat = fx.cat;   // an answered unplanned time is no longer unplanned
      if (ch.cat && r.shared && ch.cat !== r.cat) ch.shares = null;                  // v0.15.002: another tile = the parts are dropped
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

  // ---------- F-139: which check runs now, and whether the Tap screen offers it ----------
  const CHK_AM = '08:00', CHK_PM = '20:00';                   // defaults of the settings chk_am / chk_pm
  const LONG_SLEEP = 180 * MIN;                                // a shorter sleep is a nap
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
  // a typed time → minutes since midnight; anything that is not a time → the default
  function typedMin(s, def) {
    const m = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(String(s == null ? '' : s));
    return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : hmMin(def);
  }
  /* o = { now, daystart ('04:00'), chk_pm ('20:00') } → { kind, date, id, planDay }
     day start → chk_pm: 'morning' (date = the previous app day, plans today); chk_pm → next day start: 'evening' (date = today, plans tomorrow).
     A chk_pm earlier than daystart is a time after midnight. */
  function phase(o) {
    const cut = hmMin(o.daystart || '04:00'), today = dayKey(o.now, cut);
    let pm = typedMin(o.chk_pm, CHK_PM); if (pm < cut) pm += 1440;
    const kind = o.now >= atMin(today, pm) ? 'evening' : 'morning', date = kind === 'evening' ? today : addDays(today, -1);
    return { kind, date, id: date + '_' + kind, planDay: addDays(date, 1) };
  }
  /* The Tap screen button. o = { now, daystart, chk_am ('08:00'), chk_pm ('20:00'), entries: taps, checkins: records,
       open: number of unanswered Open-times rows of the current check (toDo().open),
       plan: number of unanswered Plan rows of the current check, the unplanned row included (toDo().plan),
       gapsToday: [{ start, dur }] unplanned blocks of the current app day (plan engine, minutes of that day; past ones included) }
     → null | { kind, date, label } */
  function due(o) {
    const now = o.now, cut = hmMin(o.daystart || '04:00'), today = dayKey(now, cut), p = phase(o);
    const from = atMin(today, cut), entries = o.entries || [];
    if (entries.some(e => e.end == null && catOf(e) === 'sleep')) return null;
    if (isDone(o.checkins, p.id)) return null;
    if (!(o.open > 0) && !(o.plan > 0)) return null;
    if (p.kind === 'morning') {
      if (now < atMin(today, Math.max(cut, typedMin(o.chk_am, CHK_AM)))) return null;
      const up = gotUpAt(entries, from, now);
      if (!entries.some(e => isTap(e) && e.start >= up && e.start <= now)) return null;
      const gaps = (o.gapsToday || []).filter(g => g.dur >= PLAN_GAP);
      if (gaps.length && now >= atMin(today, Math.min(...gaps.map(g => g.start)))) return null;
    }
    return { kind: p.kind, date: p.date, label: 'Daily check?' };
  }
  // the Plans button (always there on Today) → { label, done, kind }
  function dayCheck(o) {
    const p = phase(o);
    return { label: 'Daily check', done: isDone(o.checkins, p.id), kind: p.kind };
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
  /* Part 2 "Plan today" (kind 'morning') / "Plan tomorrow" (kind 'evening').
     o = { kind, day (planned date), now,
           bedAt (planned bedtime of the check's date, ms), wakeAt (planned wake-up of `day`, ms),
           night: { from, to, state ('done' | 'running' | …) } (main night sleep, sleep.js) | null,
           dates: [{ id, name, start, dur, over }] (new calendar dates of `day`), gaps: [{ start, dur }] (minutes of `day`), mingap }
     → [{ id, icon, text (not escaped), sig (the facts: another sig = new again),
          bed / wake: real, plan ('HH:MM') · date: dateId, start, dur · free: dur, gaps (those counted) }] */
  function planRows(o) {
    const out = [], day = o.day, now = o.now, n = o.night;
    const row = (id, icon, text, sig, more) => out.push(Object.assign({ id, icon, text, sig: id + '|' + day + '|' + sig }, more));
    const off = (a, b) => Math.abs(minuteOf(a) - minuteOf(b)) >= SLEEP_DIFF;
    if (o.kind === 'morning') {
      if (n && n.from != null && o.bedAt != null && off(n.from, o.bedAt)) row('bed', '☾', 'Bedtime ' + clock(o.bedAt) + ' → went to bed ' + clock(n.from), clock(o.bedAt) + '|' + clock(n.from), { real: clock(n.from), plan: clock(o.bedAt) });
      if (n && n.state === 'done' && n.to != null && o.wakeAt != null && off(n.to, o.wakeAt)) row('wake', '☀', 'Wake up ' + clock(o.wakeAt) + ' → ' + clock(n.to), clock(o.wakeAt) + '|' + clock(n.to), { real: clock(n.to), plan: clock(o.wakeAt) });
    }
    const hm = m => pad(Math.floor(m / 60) % 24) + ':' + pad(m % 60);
    (o.dates || []).slice().sort((a, b) => a.start - b.start).forEach(d => {
      const span = hm(d.start) + '-' + hm(d.start + d.dur);
      row('date:' + d.id, '◷', 'New date · ' + d.name + ' ' + span + (d.over ? ' · overlaps ' + d.over : ''), [d.name, d.start, d.dur, d.over || ''].join('|'), { dateId: d.id, start: d.start, dur: d.dur, name: d.name, over: d.over || '', google: !!d.google });
    });
    const min = o.mingap || PLAN_GAP, ahead = [];
    let sum = 0;
    const gaps = (o.gaps || []).filter(g => g.dur >= min);
    gaps.forEach(g => {
      const left = o.kind !== 'morning' ? g.dur : Math.min(g.dur, Math.max(0, Math.round((atMin(day, g.start + g.dur) - now) / MIN)));   // a running gap is cut at now
      if (left >= min) { sum += left; ahead.push({ start: g.start + g.dur - left, dur: left }); }
    });
    if (sum) row('free', '＋', 'Unplanned time · ' + fmtDur(sum), gaps.map(g => g.start + '+' + g.dur).join(','), { dur: sum, gaps: ahead });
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
  const isAnswered = (item, answers) => !!(answers && answers[item.id] && answers[item.id].sig === item.sig);
  /* Back from the day plan (or after Suggest). o = { items: planRows now, answers, had: the unplanned row was there before }
     → answers; the unplanned row is ticked only when no unplanned gap is left. */
  function planReturn(o) {
    const out = Object.assign({}, o.answers || {});
    if (o.had && !out.free && !(o.items || []).some(i => i.id === 'free')) out.free = { label: 'Filled', sig: 'filled' };
    return out;
  }

  /* Goal blocks removed by hand in Plans > Days: the day record holds adj[entry] < 0. Time kept as a gap (a shortened block,
     gapAt['g' + entry]) or moved to a split part (moved[entry]) was not removed.
     → { adj: the record's adj with the removed time back (null = nothing removed), changed: { entry: [before, after] } } */
  function removedGoal(rec, ids, moved) {
    const adj = Object.assign({}, rec && rec.adj), changed = {};
    (ids || []).forEach(id => {
      const before = adj[id] || 0, gone = -before - Math.max(0, ((rec && rec.gapAt) || {})['g' + id] || 0) - ((moved || {})[id] || 0);
      if (gone > 0) { adj[id] = before + gone; changed[id] = [before, adj[id]]; }
    });
    return { adj: Object.keys(changed).length ? adj : null, changed };
  }

  // ---------- F-139: the rows of one check, its answers and its points ----------
  const isRowKey = k => /^(e|g|p|j|b|o):/.test(k);             // else a Plan row: bed · wake · date:<id> · free
  /* answers saved by this check, plus those an earlier check left behind (null = taken back).
     o = { date, kind, checkins } */
  function answersFor(o) {
    const id = o.date + '_' + o.kind, out = {}, list = o.checkins || [];
    list.filter(c => c.id !== id && (c.date === o.date || c.date === addDays(o.date, -1))).sort((a, b) => (a.u || a.at || 0) - (b.u || b.at || 0))
      .forEach(c => Object.keys(c.answers || {}).forEach(k => { if (c.answers[k] && (c.date === o.date || isRowKey(k))) out[k] = c.answers[k]; }));
    const own = list.find(c => c.id === id);
    return Object.assign(out, own && own.answers);
  }
  /* Part 1 "Open times": everything since the last closed check, at the earliest since the start of the check's date.
     o = { date, kind, now, daystart, checkins, planOf: day → plan (planFor), entries, untap, gap, gapto, subs, names }
     → { from, to, rows } */
  function openRows(o) {
    const cut = hmMin(o.daystart || '04:00'), id = o.date + '_' + o.kind;
    const own = (o.checkins || []).find(c => c.id === id);
    const frozen = !!(own && own.closedTo);                       // closed once: the same window again
    const since = (o.checkins || []).filter(c => c.id !== id && !c.open).map(c => c.to || c.at || 0)
      .filter(t => t <= o.now).reduce((a, t) => Math.max(a, t), 0);
    const to = frozen ? own.closedTo : o.now, from = frozen ? own.from : Math.max(since, dayStartMs(o.date, cut));
    let rows = [];
    for (let d = dayKey(from, cut); dayStartMs(d, cut) < to; d = addDays(d, 1)) {
      const a = Math.max(from, dayStartMs(d, cut)), b = Math.min(to, dayStartMs(addDays(d, 1), cut));
      if (a >= b) continue;
      rows = rows.concat(buildRows({ entries: o.entries, date: d, kind: d < dayKey(o.now, cut) ? 'morning' : 'evening', from: a, to: b, now: o.now,
        plan: o.planOf(d), untap: o.untap, gap: o.gap, gapto: o.gapto, subs: o.subs, names: o.names, own: id, since: since || null }));
    }
    // a question asked once stays the same question, also after its tap was stamped
    const asked = new Map(((own && own.asked) || []).map(r => [r.key, r]));
    rows = rows.map(r => { const x = asked.get(r.key); asked.delete(r.key); return x || r; }).concat([...asked.values()]);
    return { from, to, rows: rows.sort((p, q) => p.from - q.from) };
  }
  const openOnes = (rows, reopen) => (rows || []).filter(r => !r.hidden && isOpen(r, reopen));
  // → { open, plan }: unanswered rows of part 1 and part 2
  function toDo(o) {
    const answers = o.answers || {};
    return { open: openOnes(o.rows, o.reopen).filter(r => !answers[r.key]).length, plan: (o.items || []).filter(i => !isAnswered(i, answers)).length };
  }

  // ---------- F-139: everything one check is made of, read from the saved data (the page and the Tap screen share this) ----------
  // part 2 and today's unplanned blocks, from the Plans engine (the same input as Plans > Days, so both show the same day)
  function planPart(o, p, entries, names) {
    const T = o.data, PL = o.PL, PE = o.PE, SL = o.SL, now = o.now;
    const tpls = {}; T.list('template').forEach(t => { const x = Object.assign({}, t); delete x.u; tpls[x.id] = x; });
    const ex = PL.engineCtx(T);
    let SET;
    if (ex.settings) SET = PE.settingsOf(ex.settings);
    else { const s = {}; Object.keys(PE.SETTINGS).forEach(k => { s[k] = T.setting(k, PE.SETTINGS[k]); }); SET = PE.settingsOf(s); }
    const merged = PL.mergeDupEntries(T.list('entry'));
    const x = PL.withSkips(tpls, T.list('day'), SET.workdays);
    const base = { types: x.types, dayRecords: x.dayRecords, calendar: T.list('calendar_date'), chains: T.list('chain'), entries: merged.entries,
      settings: Object.assign({}, SET, PE.sleepFix((k, d) => T.setting(k, d))) };
    const input = (date, more) => Object.assign({ date }, base, more || {});
    const frames = {};
    const frameOf = d => frames[d] || (frames[d] = PE.frameDay(d, input(d)));
    const day = p.planDay, own = frameOf(p.date), bed = own.bed <= own.wake ? own.bed + 1440 : own.bed;
    const bedAt = atMin(p.date, bed), wakeAt = atMin(day, frameOf(day).wake);
    const main = p.kind === 'morning' ? SL.weekNights({ days: [p.date], frameOf, entries, goal: SL.goalCfg(null, 8), now }).nights[0] : null;
    const night = main && wholeNight(main, SL.sleeps(entries, now), bedAt, wakeAt);
    const nameOfSeg = s => (!s.work && s.d) || names[s.k] || s.k;
    const bare = PE.frameDay(day, input(day, { calendar: [] })).frame.map(s => ({ name: nameOfSeg(s), start: s.start, dur: s.dur }));
    const dates = T.list('calendar_date').filter(c => c.date === day && c.approved === false)
      .map(c => ({ id: c.id, name: c.d || names[c.k] || c.k, start: c.start, dur: c.dur, google: c.source === 'google', over: overlapName(c.start, c.dur, bare) }));
    const gapsOf = d => (PE.planWeek(input(d)).blocks[d] || []).filter(b => b.kind === 'gap' && b.dur > 0).map(b => ({ start: b.start, dur: b.dur }));
    const today = dayKey(now, hmMin(T.setting('daystart', '04:00')));
    return { items: planRows({ kind: p.kind, day, now, bedAt, wakeAt, night, dates, gaps: gapsOf(day), mingap: PE.MINGAP }), gapsToday: gapsOf(today) };
  }
  // the rows of part 2 that count: those the plan lists now, plus taken-back ones it no longer lists (ticks = every row seen by this check)
  const withTakenBack = (items, ticks, answers) => items.concat(Object.keys(ticks || {})
    .filter(k => k in answers && !answers[k] && ticks[k] && ticks[k].sig && !items.some(i => i.id === k)).map(k => ticks[k]));
  /* o = { data (TBData), PL (TBPlansLogic), PE (TBPlanEngine), SL (TBSleep), now, entries? (default data.entries()) }
     → { p (phase), daystart, chk_am, chk_pm, entries, names, subs, checkins, own (this check's record), rows, from, to, rowArgs,
         answers, reopen, ticks, items (planRows now), all (items + taken-back rows that are no longer in the plan), gapsToday } */
  function gather(o) {
    const T = o.data, now = o.now, get = (k, d) => T.setting(k, d);
    const daystart = get('daystart', '04:00'), chk_am = get('chk_am', CHK_AM), chk_pm = get('chk_pm', CHK_PM);
    const p = phase({ now, daystart, chk_pm });
    const entries = o.entries || T.entries();
    const tpls = {}; T.list('template').forEach(t => { tpls[t.id] = t; });
    const names = Object.assign({}, NAMES); T.list('category').forEach(c => { names[c.id] = c.name; });
    const subs = T.list('subcategory');
    const ex = o.PL && o.PL.engineCtx ? o.PL.engineCtx(T) : {};
    const cache = ex.entries ? o.PL.planCache(Object.assign({ templates: tpls, dayRecords: T.list('day'), calendar: T.list('calendar_date') }, ex)) : null;
    const planOf = d => planFor(d, T.get('day', d), tpls, { wake: get('wake', '07:00'), bed: get('bed', '22:30') }, cache);
    const checkins = T.list('checkin'), own = checkins.find(c => c.id === p.id) || null;
    const rowArgs = { date: p.date, kind: p.kind, now, daystart, checkins, planOf, entries, untap: get('untap', 'C'), gap: +get('gap', 10), gapto: get('gapto', 'next'), subs, names };
    const w = openRows(rowArgs);
    const answers = answersFor({ date: p.date, kind: p.kind, checkins });
    let part = { items: [], gapsToday: [] };
    try { if (o.PL && o.PE && o.SL) part = planPart(o, p, entries, names); } catch (e) { console.warn('daily check, plan rows:', e); }
    const ticks = Object.assign({}, own && own.ticks);
    part.items.forEach(i => { ticks[i.id] = i; });
    return { p, daystart, chk_am, chk_pm, entries, names, subs, checkins, own, rows: w.rows, from: w.from, to: w.to, rowArgs, answers,
      reopen: (own && own.reopen) || {}, ticks, items: part.items, all: withTakenBack(part.items, ticks, answers), gapsToday: part.gapsToday };
  }

  // ---------- points ----------
  /* wallet = sum of events, never below 0 (D14). A taken-back point keeps its event with off: true: it is counted in its old
     place and subtracted at the end, so a point that was already spent is owed, and giving it back restores the old balance.
     earned = only the + events */
  const wallet = events => {
    let back = 0;
    const w = (events || []).slice().sort((a, b) => (a.at || 0) - (b.at || 0)).reduce((w, e) => { if (e.off) back += e.points || 0; return Math.max(0, w + (e.points || 0)); }, 0);
    return Math.max(0, w - back);
  };
  const earned = events => (events || []).reduce((a, e) => a + (!e.off && e.points > 0 && e.why !== 'refund' ? e.points : 0), 0);

  /* Run after opening the check and after every answer, take-back or return from Plans. Safe to run any number of times.
     o = { date, kind, from, to, rows (openRows), reopen, items (planRows), answers (answersFor; null = taken back), ticks, opened,
           daystart, checkins: all records, counted: records that count for the week bonus (default checkins), events: reward_events, at }
     → { puts: reward_events to put, record: the checkin record to put (null = leave it), closed, animate (play the closing animation),
         done1, done2, gain (points added, negative = taken) } */
  function settle(o) {
    const at = o.at || Date.now(), cut = hmMin(o.daystart || '04:00'), id = o.date + '_' + o.kind;
    const rows = o.rows || [], items = o.items || [], answers = o.answers || {}, reopen = o.reopen || {}, events = o.events || [];
    const prev = (o.checkins || []).find(c => c.id === id) || null, wasClosed = !!prev && !prev.open;
    const done1 = openOnes(rows, reopen).every(r => answers[r.key]), done2 = items.every(i => isAnswered(i, answers));
    if (wasClosed && prev.v !== 2) return { puts: [], record: null, closed: true, animate: false, done1, done2, gain: 0 };   // closed by the old rules
    const others = (o.checkins || []).filter(c => c.id !== id && !c.open);
    const puts = [];
    let gain = 0;
    const put = (old, ev) => {
      const next = Object.assign({}, old || {}, ev);
      delete next.off; delete next.u; if (ev.off) next.off = true;
      const worth = e => (e && !e.off ? e.points : 0);
      gain += worth(next) - worth(old);
      puts.push(next);
    };
    const byId = x => events.find(e => e.id === x);
    const turnOff = e => { if (e && !e.off) put(e, { off: true }); };
    const pay = (eid, ev) => { const old = byId(eid); if (!old) put(null, Object.assign({ id: eid, at }, ev)); else if (old.off) put(old, {}); };

    // one point per answer, the id names the day the question is about
    const day = planDay(o.date), byKey = new Map(rows.map(r => [r.key, r]));
    Object.keys(answers).forEach(k => {
      const item = !isRowKey(k), r = byKey.get(k);
      if (answers[k]) {
        if (!item && !(r && isOpen(r, reopen))) return;
        const d = item ? day : dayKey(r.from, cut);
        pay('rw_answer_' + d + '_' + k, { points: 1, why: 'checkin', ref: id, key: k, day: d });
      } else if (!others.some(c => c.answers && c.answers[k] && (!item || c.date === o.date))) {
        events.filter(e => e.key === k && (!item || e.day === day)).forEach(turnOff);
      }
    });
    // automatically approved time: one event per day, paid when part 1 is done; a row opened again leaves it
    const auto = {};
    rows.filter(r => !r.hidden).forEach(r => {
      const d = dayKey(r.from, cut), a = auto[d] || (auto[d] = { add: {}, drop: [] });
      if (isOpen(r, reopen)) a.drop.push(r.key); else if (r.pts > 0 && done1) a.add[r.key] = r.pts;
    });
    Object.keys(auto).forEach(d => {
      const eid = 'rw_auto_' + d, old = byId(eid), map = Object.assign({}, old && old.rows, auto[d].add);
      auto[d].drop.forEach(k => delete map[k]);
      const points = Object.values(map).reduce((a, b) => a + b, 0);
      if (old ? points !== old.points || Object.keys(map).join() !== Object.keys(old.rows || {}).join() : points > 0) put(old, { id: eid, at: old ? old.at : at, points, why: 'checkin', ref: id, rows: map });
    });

    // both parts done closes the day; only a taken-back answer opens it again
    const takenBack = wasClosed && Object.keys(prev.answers || {}).some(k => prev.answers[k] && !answers[k]);
    const something = rows.some(r => !r.hidden) || items.length > 0 || Object.keys(answers).some(k => answers[k]);
    const closed = wasClosed && !takenBack ? true : done1 && done2 && something;
    const ws = weekStart(o.date), cid = 'rw_closed_' + o.date;
    const days = new Set((o.counted || o.checkins || []).filter(c => c.id !== id && !c.open && weekStart(c.date) === ws).map(c => c.date));
    if (closed) days.add(o.date);
    const ofWeek = events.filter(e => e.why === 'week' && e.ref === ws);
    let animate = false;
    if (closed) {
      const had = events.find(e => e.why === 'closed' && e.ref === o.date);
      animate = !wasClosed && !had;
      if (!had) pay(cid, { points: BONUS.closed, why: 'closed', ref: o.date }); else if (had.off) put(had, {});
      if (days.size >= 7) {
        if (!ofWeek.length) pay('rw_week_' + ws, { points: BONUS.week, why: 'week', ref: ws });
        else if (ofWeek.every(e => e.off)) put(ofWeek[0], {});
      }
    } else if (wasClosed) {
      if (!others.some(c => c.date === o.date)) events.filter(e => e.why === 'closed' && e.ref === o.date).forEach(turnOff);
      if (days.size < 7) ofWeek.forEach(turnOff);
    }

    const closedTo = closed ? (prev && prev.closedTo) || Math.min(o.to || at, at) : prev && prev.closedTo;
    const record = { id, date: o.date, kind: o.kind, v: 2, open: !closed, from: o.from, answers: Object.assign({}, answers), reopen: Object.assign({}, reopen),
      asked: openOnes(rows, reopen).filter(r => answers[r.key] || closedTo), ticks: o.ticks || {}, opened: o.opened || null };
    if (closedTo) record.closedTo = closedTo;
    if (closed) {
      Object.assign(record, { at: wasClosed ? prev.at : at, to: closedTo, planDone: true, score: state(rows, answers, reopen).score,
        points: state(rows, answers, reopen).pts + items.filter(i => isAnswered(i, answers)).length, rows: recordRows(rows, answers, reopen) });
    }
    return { puts, record, closed, animate, done1, done2, gain };
  }

  const api = { gather, removedGoal, withTakenBack, SLEEP_DIFF, planDay, plansHash, overlapName, wholeNight, planRows, isAnswered, planReturn, answersFor, openRows, toDo, settle, phase, due, dayCheck, CHK_AM, CHK_PM, PLAN_GAP, NAMES, STUCK_TYPES, NOIDEA, BONUS, MINGAP, OVER_MIN, LATE_MIN,
    hmMin, isoOf, midnight, atMin, dayStartMs, addDays, dayKey, clock, mins, fmtMin, weekday, weekStart,
    planFor, layoutDay, planSlots, subIdOf, catOf, endOf, nameOf, buildRows, isOpen, state, sayFor, entryChanges, recordRows, wallet, earned };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TBCheckin = api;
})(typeof self !== 'undefined' ? self : this);
