/* Time Budget – Plans engine (step 04q1_plans_engine, 2026-12-02). Pure functions: no DOM, no storage.
   Rules: time-budget\mockup\02q_plan_rethink\PLAN_RETHINK_NOTES.md → "Rules (final)"; API list for the UI steps: same file → "API for 04q2–04q6".
   Load:  <script src="../data/plan_engine.js"></script>  → window.TBPlanEngine   ·   Node: require('../app/data/plan_engine.js')

   Units: clock times = minutes since midnight (after midnight > 1440) · lengths = minutes · dates 'YYYY-MM-DD' · weeks run Mon–Sun.

   DATA MODEL (records under sam10.timeBudget.records; taps stay under sam10.timeBudget.v1)
     subcategory  { id, cat, name, order }                     ONE activity list per tile, used on every screen (rule 16)
     entry        { id, cat, kind: 'must'|'need'|'want', order, goal, acts: [act], rule? }
                    act  = { sub, d, min, lock? }   sub = subcategory id, d = its name, min = minutes per week, lock = never gives
                    goal = minutes per week = the sum of acts (kept in step by every function here)
                    rule = Needs only, "not longer than": { days: 2 } or { hours: 8, by: 1440 } (by = stored, not used yet)
                    Priority = section (Musts, Needs, Wants) then order. One tile may sit in several sections;
                    inside one tile an activity belongs to one entry.
     template     (day type) { id, kind: 'base', name (≤ 12 chars), color, icon, wake, bed, blocks: [part] }
                    locked part = { k, d, sub, dur, pin: null, lock: { from?, to? }, glue?: 'next'|'prev', work?: true }
                      dur = minimum length; from / to = optional range (earliest start, latest end); no start time.
                      glue 'next' = sits right before the next locked part, 'prev' = right after the one before (Commute around Work).
                      work: true = length and range come from Settings (workmin / workfrom / workto), dur is only the fallback.
                    normal block = { k, d, sub, dur, pin: null }   length only (goal time planned by the type)
     day          { id: date, base: typeId, wake?, bed?, at?: { partIndex: start }, chains?: [{ id, start, rep? }],
                    rep = the block this pick replaces for the day: { part: index in the day type } | { x: 'x<extraId>' } | { g: entryId }
                    tc?: { partIndex: { id?, start?, off? } } = this day's changes of a day type's chain part (other chain, start, removed)
                    extra?: [{ k, d, sub, dur }], adj?: { entryId: ± minutes }, fill?: true }
                    at = a locked part moved for this day · fill = autofill-off day accepted after Suggest
                    own?: true = day type picked by hand (kept) · auto?: true = default type only (follows Settings workdays); v0.11.008
     chain        { id, name, order, steps: [{ k, sub, d, dur, par? }] }   home tile = first step's tile
                    par = "∥ same time": the first step of the group stores the group's total, each par step its own minutes (part of it).
     a day type part may carry chain: chainId (the part keeps k, d, sub, dur, lock): it is placed by its range with the chain's
                    length and laid as chain steps; chainOnly: true = the part exists only for the chain. Unknown chain id = the part itself.
     week         { id: Monday date, buffer, accepted }                 the Unplanned-time slider + Accept (04q3 writes it)
     calendar_date (05b, unchanged) = fixed dates: the only fixed things (rule 9).
     setting keys: see SETTINGS below (TBData.setting(key, SETTINGS[key])).
*/
(function (root) {
  'use strict';
  const STEP = 5, MINGAP = 20, MINCHUNK = 15, GOAL_STEP = 30, NAME_MAX = 12;
  const KINDS = ['must', 'need', 'want'];
  const SLIDER_MODES = ['low', 'equal', 'off'];
  // Settings the engine reads (04q6 shows them). Keys = TBData setting ids.
  const SETTINGS = {
    slider: 'low',        // activity slider: 'low' lowest first · 'equal' all equally · 'off' the goal goes up
    autofill: true,       // goal time fills the days by itself; off = per day Suggest → Accept
    buffer: 240,          // usual buffer per week (Suggest keeps it), minutes
    workmin: 480,         // minimum work per workday, minutes (8 h = 40 h a week; Decision 2026-12-03)
    workfixed: true,      // v0.11.007 F-095: false = "No fixed hours": Work has no locked part and no locked minimum (Work goal per week only)
    workdays: '01234',    // v0.11.007 F-095: the workdays, weekday digits Mon = 0 … Sun = 6 (default Mon–Fri); day types follow them
    workfrom: 540,        // usual work range: earliest start 09:00
    workto: 1080,         // … latest end 18:00
    numbers: true,        // show numbers (off = bars and sliders only)
    plannedmax: 480       // Rewards: a planned week has at most this much buffer (rule 8)
  };

  const cp = x => JSON.parse(JSON.stringify(x));
  const r5 = m => Math.round(m / STEP) * STEP;
  const sum = (a, f) => a.reduce((s, x) => s + (f ? f(x) : x), 0);
  const pad = n => String(n).padStart(2, '0');
  const toUTC = iso => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  const fromUTC = ms => { const t = new Date(ms); return t.getUTCFullYear() + '-' + pad(t.getUTCMonth() + 1) + '-' + pad(t.getUTCDate()); };
  const addDays = (iso, n) => fromUTC(toUTC(iso) + n * 864e5);
  const weekdayOf = iso => (new Date(toUTC(iso)).getUTCDay() + 6) % 7;
  const mondayOf = iso => addDays(iso, -weekdayOf(iso));
  const weekOf = iso => { const m = mondayOf(iso); return [0, 1, 2, 3, 4, 5, 6].map(i => addDays(m, i)); };
  const settingsOf = s => Object.assign({}, SETTINGS, s || {});
  // v0.11.007 F-095: workdays setting ('01234', [0,1,2,3,4] or missing) → sorted weekday numbers; nothing readable → Mon–Fri
  function workdaysOf(wd) {
    const src = Array.isArray(wd) ? wd.join('') : String(wd == null ? SETTINGS.workdays : wd);
    const out = [...new Set(src.replace(/[^0-6]/g, '').split('').map(Number))].sort((a, b) => a - b);
    return out.length ? out : [0, 1, 2, 3, 4];
  }
  const isWorkday = (iso, wd) => workdaysOf(wd).includes(weekdayOf(iso));
  const fixedHours = set => !set || (set.workfixed !== false && set.workfixed !== 'false');
  // the locked weekly Work minimum the settings give: hours per workday × workdays (0 with "No fixed hours")
  const workMinWeek = set => { const x = settingsOf(set); return fixedHours(x) ? (+x.workmin || 0) * workdaysOf(x.workdays).length : 0; };

  // ---------- entries ----------
  // 04t (02r v2–v5): goal type per activity, act.gt = { type, n, unit, until, at, fx, on, week } (no gt = Regular).
  //   regular = the same amount every week · once = one week only (gt.week = its Monday; gt.on = an attached calendar date)
  //   custom = the amount per round of every n days / weeks / months (planned as its share of a week) · fixed = like regular
  //   (its times: gt.at each gt.fx) · open = no planned time, taps still count. until = last date (Regular / Custom).
  //   Finished goals (end before today) move to entry.archived (PL.archiveActs); they still count in Overviews.
  const GT_DAYS = { days: 1, weeks: 7, months: 30.4 };
  function actEnd(a) {   // last date of an activity's goal, or null (never ends)
    const g = a.gt || {};
    if (g.type === 'once') return g.on || (g.week ? addDays(g.week, 6) : a.until || null);
    if (g.type === 'regular' || g.type === 'custom' || !g.type) return g.until || a.until || null;
    return null;
  }
  function actWeekMin(a, mon) {   // minutes this activity plans in the week that starts on Monday `mon`
    const g = a.gt || {}, m = a.min || 0, end = actEnd(a);
    if (end && end < mon) return 0;
    if (g.type === 'open') return 0;
    if (g.type === 'once') { const w = g.on ? mondayOf(g.on) : g.week || null; return !w || w === mon ? m : 0; }
    if (g.type === 'custom') return r5(m * 7 / (Math.max(1, +g.n || 1) * (GT_DAYS[g.unit] || 7)));
    return m;
  }
  // the entries as one week sees them (acts at their minutes for that week); same ids and order
  function weekEntries(entries, mon) {
    return (entries || []).map(e => {
      if (!e.acts || !e.acts.some(a => a.gt || a.until)) return e;
      const acts = e.acts.map(a => { const w = actWeekMin(a, mon); return w === a.min ? a : Object.assign({}, a, { min: w }); });
      const x = Object.assign({}, e, { acts }); x.goal = goalOf(x); return x;
    });
  }
  // v0.11.006 F-087: e.total = the category's own weekly total (typed in the category box). Activities without time share it and are only there to tap.
  // goal = the larger of the total and the activities' times; an entry without a total (older data) = the sum of its activities.
  const actSum = e => sum(e.acts || [], a => a.min || 0);
  const goalOf = e => (e.acts && e.acts.length ? Math.max(e.total || 0, actSum(e)) : (e.goal || 0));
  const byOrder = (a, b) => (a.order ?? 1e9) - (b.order ?? 1e9);

  /* ---------- v0.12.001 F-106: goals per week ----------
     A goal value = an activity's min / gt / until, or an entry's total. The record's own field is the standing value (latest weeks).
       x.hist = { key: [[Monday, value]] }  value of the weeks before that Monday (ascending; the first pair later than the week counts)
       x.only = { Monday: { key: value } }  that one week only ("Only this week", Suggest, a typed Work goal)
     null = the field is not there. Entries without hist / only (older data) read the same in every week. */
  const ACT_KEYS = ['min', 'gt', 'until'];
  const jsn = v => JSON.stringify(v === undefined ? null : v);
  function valueBefore(x, k, mon) { const p = ((x.hist || {})[k] || []).find(h => mon < h[0]); return p ? p[1] : (x[k] === undefined ? null : x[k]); }
  function valueAt(x, k, mon) { const o = (x.only || {})[mon]; return o && k in o ? o[k] : valueBefore(x, k, mon); }
  const putField = (x, k, v) => { if (v == null) delete x[k]; else x[k] = cp(v); };
  function dropOnly(x, mon, k) {
    if (!x.only || !x.only[mon]) return;
    delete x.only[mon][k];
    if (!Object.keys(x.only[mon]).length) delete x.only[mon];
    if (!Object.keys(x.only).length) delete x.only;
  }
  // counts from week `mon` on: that week and all later ones; earlier weeks keep what they had
  function setFrom(x, k, mon, v) {
    const prev = valueBefore(x, k, addDays(mon, -7)), list = ((x.hist || {})[k] || []).filter(h => h[0] < mon);
    if (jsn(prev) !== jsn(v)) list.push([mon, cp(prev)]);
    if (list.length) { x.hist = Object.assign({}, x.hist); x.hist[k] = list; } else if (x.hist) { delete x.hist[k]; if (!Object.keys(x.hist).length) delete x.hist; }
    putField(x, k, v); dropOnly(x, mon, k);
  }
  function setOnly(x, k, mon, v) {
    if (jsn(valueBefore(x, k, mon)) === jsn(v)) { dropOnly(x, mon, k); return; }
    x.only = Object.assign({}, x.only); x.only[mon] = Object.assign({}, x.only[mon]); x.only[mon][k] = cp(v === undefined ? null : v);
  }
  const hasOnly = (e, mon) => !!(e && ((e.only && e.only[mon]) || (e.acts || []).some(a => a.only && a.only[mon])));
  function plainValues(x, keys, mon) {
    const o = Object.assign({}, x); delete o.hist; delete o.only;
    keys.forEach(k => { putField(o, k, valueAt(x, k, mon)); });
    return o;
  }
  const workEntry = entries => owner(entries, 'a09', null);
  // F-105: does Work's goal calculate itself? (fixed hours + day types known)
  const autoWork = ctx => !!(ctx && ctx.types && Object.keys(ctx.types).length && fixedHours(settingsOf(ctx.settings)));
  // the Work blocks of the day type a date runs on, minutes (a part left out for the day adds 0)
  function workBlockMin(iso, ctx, set) {
    return sum((dayOn(iso, ctx, set).t.blocks || []).filter(b => b && b.k === 'a09' && !b.skipped), b => (b.work ? +set.workmin || 0 : b.dur || 0));
  }
  const workWeekMin = (mon, ctx) => { const set = settingsOf(ctx.settings); return sum(weekOf(mon), d => workBlockMin(d, ctx, set)); };
  // activity times never add up to more than `max` (locked ones are cut last)
  function fitActs(acts, max) {
    if (sum(acts, a => a.min || 0) <= max) return acts;
    const locked = sum(acts.filter(a => a.lock), a => a.min || 0), open = sum(acts.filter(a => !a.lock), a => a.min || 0);
    const fl = Math.min(1, locked ? max / locked : 1), fo = open ? Math.max(0, max - locked) / open : 0;
    return acts.map(a => Object.assign({}, a, { min: Math.floor((a.min || 0) * (a.lock ? fl : fo) / STEP) * STEP }));
  }
  /* THE goals of one week: the entries with the values that week has. Every screen reads goals through this (planWeek does it itself).
     ctx = { types, dayRecords, settings } (planWeek's input) → with fixed hours Work calculates itself:
     a number typed for that week, else the Work blocks of the day types of its 7 days. Such an entry is marked wk (= week), typed.
     Pure; calling it again on its own result changes nothing. */
  function entriesFor(entries, mon, ctx) {
    mon = mondayOf(mon);
    const work = autoWork(ctx) ? workEntry(entries) : null;
    return (entries || []).map(e => {
      if (e.wk === mon) return e;
      const x = plainValues(e, ['total'], mon);
      if (e.acts) x.acts = e.acts.map(a => plainValues(a, ACT_KEYS, mon));
      if (work && e.id === work.id) {
        const typed = !!(e.only && e.only[mon] && e.only[mon].total != null);
        if (!typed) { x.total = workWeekMin(mon, ctx); if (x.acts) x.acts = fitActs(x.acts, x.total); }
        x.wk = mon; x.typed = typed; x.goal = x.acts && x.acts.length ? goalOf(x) : x.total;
      } else if (e.acts && e.acts.length) x.goal = goalOf(x);
      else if (e.hist || e.only) x.goal = x.total != null ? x.total : x.goal;
      return x;
    });
  }
  /* What was changed on one week's view goes back into the saved (standing) entries.
     after = entriesFor(...) after the change · only = true / false / fn(entry): "Only this week". Order, locks, names and
     sections are the same for every week. A typed Work number (fixed hours) always counts for its week only. */
  function applyWeek(saved, after, mon, ctx, only) {
    mon = mondayOf(mon);
    const before = entriesFor(saved, mon, ctx), work = autoWork(ctx) ? workEntry(after) : null;
    const clearWeek = x => { const o = cp(x); if (o.only) { delete o.only[mon]; if (!Object.keys(o.only).length) delete o.only; } if (o.acts) o.acts = o.acts.map(clearWeek); return o; };
    const find = (list, e, a) => {
      const own = list.find(x => x.id === e.id), hit = own && (own.acts || []).find(y => y.sub === a.sub);
      return hit || [].concat(...list.filter(x => x.cat === e.cat).map(x => x.acts || [])).find(y => y.sub === a.sub) || null;
    };
    return (after || []).map(n => {
      const s = (saved || []).find(x => x.id === n.id), b = before.find(x => x.id === n.id), isWork = !!work && n.id === work.id;
      const one = typeof only === 'function' ? !!only(n) : !!only;
      const out = cp(n); delete out.wk; delete out.typed;
      ['total', 'hist', 'only'].forEach(f => { if (s && s[f] !== undefined) out[f] = cp(s[f]); else delete out[f]; });
      const workChange = isWork && (!b || jsn(b.total) !== jsn(n.total) || (n.acts || []).some(a => { const o = find(before, n, a); return (o ? o.min : 0) !== a.min; }));
      if (n.acts) out.acts = n.acts.map(a => {
        const sa = find(saved || [], n, a), ba = sa ? find(before, n, a) : null, r = cp(a);
        if (sa) ACT_KEYS.concat('hist', 'only').forEach(f => { if (sa[f] !== undefined) r[f] = cp(sa[f]); else delete r[f]; });
        else { delete r.hist; delete r.only; r.min = 0; }   // a new activity had no time before this week
        ACT_KEYS.forEach(k => {
          const now = a[k] === undefined ? null : a[k], was = ba ? (ba[k] === undefined ? null : ba[k]) : k === 'min' ? 0 : now;
          if (k === 'min' && isWork) { if (workChange) setOnly(r, k, mon, now); }
          else if (jsn(now) !== jsn(was)) (one ? setOnly : setFrom)(r, k, mon, now);
        });
        return sa ? keyOrder(sa, r) : r;
      });
      const now = n.total === undefined ? null : n.total, was = b && b.total !== undefined ? b.total : null;
      if (isWork) {
        if (workChange) {
          setOnly(out, 'total', mon, goalOf(n));
          const auto = entriesFor([clearWeek(out)], mon, ctx)[0];   // typed exactly what it calculates itself → automatic again
          if (auto.total === goalOf(n) && jsn((auto.acts || []).map(a => a.min)) === jsn((n.acts || []).map(a => a.min))) { dropOnly(out, mon, 'total'); if (out.acts) out.acts.forEach(a => dropOnly(a, mon, 'min')); }
        }
      } else {
        // v0.12.002: an entry without activities keeps its number in `goal`: it is saved per week as the total
        const bare = !(n.acts && n.acts.length) && !!s && !!b && (n.goal || 0) !== (b.goal || 0) && jsn(now) === jsn(was);
        if (bare && out.total === undefined) out.total = s.goal || 0;
        if (bare || jsn(now) !== jsn(was)) (one ? setOnly : setFrom)(out, 'total', mon, bare ? n.goal || 0 : now);
        if (!(out.acts && out.acts.length) && out.total != null) out.goal = out.total;   // the standing number
      }
      if (!isWork && one && hasOnly(out, mon)) {   // "Only this week" back to what the week has anyway → nothing extra is kept
        const same = x => { const v = entriesFor([x], mon)[0]; return jsn([goalOf(v), (v.acts || []).map(a => ACT_KEYS.map(k => a[k]))]); };
        if (same(out) === same(clearWeek(out))) { dropOnly(out, mon, 'total'); (out.acts || []).forEach(a => ACT_KEYS.forEach(k => dropOnly(a, mon, k))); }
      }
      out.goal = !(out.acts && out.acts.length) && out.total != null ? out.total : goalOf(out);
      return s ? keyOrder(s, out) : out;
    });
  }
  // takes a change that starts in week `mon` back out: that week (up to the next change) reads `prior` again
  function unsetFrom(x, k, mon, prior) {
    const list = ((x.hist || {})[k] || []).filter(h => h[0] !== mon), i = list.findIndex(h => h[0] > mon);
    if (i >= 0) list[i] = [list[i][0], cp(prior)]; else putField(x, k, prior);
    x.hist = Object.assign({}, x.hist); if (list.length) x.hist[k] = list; else delete x.hist[k];
    if (!Object.keys(x.hist).length) delete x.hist;
  }
  const standGoal = x => (x.acts && x.acts.length ? goalOf(x) : (x.total != null ? x.total : (x.goal || 0)));
  /* F-106 the switch "Only this week" of entry `id` in week `mon`.
     on  = the values shown count for this week only: a change that starts this week is taken out of the standing goals.
     off = this week's one-week values become the standing goals from this week on.
     Nothing changed for this week → the entries come back as they were. */
  function switchOnly(saved, id, mon, on) {
    mon = mondayOf(mon);
    return (saved || []).map(e => {
      if (e.id !== id) return e;
      const x = cp(e);
      const turn = (o, k) => {
        if (on) {
          const v = valueAt(o, k, mon), prior = valueBefore(o, k, addDays(mon, -7));
          if (jsn(valueBefore(o, k, mon)) !== jsn(prior)) { unsetFrom(o, k, mon, prior); setOnly(o, k, mon, v); }
        } else { const w = (o.only || {})[mon]; if (w && k in w) setFrom(o, k, mon, w[k]); }
      };
      turn(x, 'total');
      (x.acts || []).forEach(a => ACT_KEYS.forEach(k => turn(a, k)));
      if (jsn(x) === jsn(e)) return e;
      x.goal = standGoal(x);
      return x;
    });
  }
  /* F-113 "Reset all" in Goals: the goals of week `mon` go back to `source`.
     standing = false: source = the week before (entriesFor view); only week `mon` changes.
     standing = true:  source = the starting goals; they count from `mon` on. An activity they don't have becomes "Open ended".
     Entries, activities, sections, order and locks stay. Work with fixed hours calculates itself again. */
  function resetWeek(saved, mon, ctx, source, standing) {
    mon = mondayOf(mon);
    const work = autoWork(ctx) ? workEntry(saved) : null, put = standing ? setFrom : setOnly;
    return (saved || []).map(e => {
      const x = cp(e), own = (source || []).find(s => s.id === e.id), isWork = !!work && e.id === work.id;
      const srcAct = sub => (own && (own.acts || []).find(a => a.sub === sub))
        || [].concat(...(source || []).filter(s => s.cat === e.cat).map(s => s.acts || [])).find(a => a.sub === sub) || null;
      if (isWork) { dropOnly(x, mon, 'total'); (x.acts || []).forEach(a => dropOnly(a, mon, 'min')); }
      (x.acts || []).forEach(a => {
        const s = srcAct(a.sub);
        if (!s) {
          if (!standing) return;
          put(a, 'gt', mon, { type: 'open' }); put(a, 'until', mon, null); if (!isWork) put(a, 'min', mon, 0);
          return;
        }
        const once = !standing && !!s.gt && s.gt.type === 'once';   // a one-time goal of last week does not come again
        if (!isWork) put(a, 'min', mon, once ? 0 : (s.min || 0));
        if (!once) { put(a, 'gt', mon, s.gt === undefined ? null : s.gt); put(a, 'until', mon, s.until === undefined ? null : s.until); }
      });
      if (!isWork) {
        const bare = !(x.acts && x.acts.length);
        const v = own ? (own.total != null ? own.total : bare ? (own.goal || 0) : null) : bare ? 0 : null;
        put(x, 'total', mon, v);
      }
      if (jsn(x) === jsn(e)) return e;
      x.goal = standGoal(x);
      return x;
    });
  }
  // the saved record's field order stays (an unchanged record compares equal)
  function keyOrder(from, o) { const out = {}; Object.keys(from).concat(Object.keys(o)).forEach(k => { if (k in o) out[k] = o[k]; }); return out; }
  // goals are saved per week from `from` on (model record goalweeks) → is there a saved week before week `mon`?
  const lastWeekSaved = (from, mon) => !!from && mondayOf(from) <= addDays(mondayOf(mon), -7);

  const ordered = entries => KINDS.flatMap(kd => (entries || []).filter(e => e.kind === kd).sort(byOrder));
  // which entry owns a tile + activity: the entry that lists it, else the tile's Must, else its first entry
  function owner(entries, k, sub) {
    const es = ordered(entries).filter(e => e.cat === k);
    return (sub && es.find(e => (e.acts || []).some(a => a.sub === sub))) || es.find(e => e.kind === 'must') || es[0] || null;
  }
  /* v0.11 F-071: day type Autofill rule = { mode: 'all'|'some'|'none', off: ['cat:<categoryId>' | 'sub:<activityId>'] } (missing = all)
     'some' lets an entry be autofilled unless its category, its main activity, or all of its activities are unticked (in `off`). */
  // v0.11.004 F-071: the ticks (rule.off) apply in 'some' AND 'none' mode when a day is filled by Suggest
  function tickAllows(rule, e) {
    const off = new Set((rule && rule.off) || []);
    if (off.has('cat:' + e.cat)) return false;
    const acts = (e.acts || []).map(a => a.sub).filter(Boolean);
    if (acts.length && acts.every(s => off.has('sub:' + s))) return false;
    const ms = mainSub(e); return !(ms.sub && off.has('sub:' + ms.sub));
  }
  function fillAllows(rule, e) {
    if (!rule || rule.mode === 'all') return true;
    if (rule.mode === 'none') return false;
    return tickAllows(rule, e);
  }
  function mainSub(e) {
    const s = (e.acts || []).filter(a => !a.lock).sort((a, b) => b.min - a.min)[0] || (e.acts || [])[0];
    return s ? { sub: s.sub, d: s.d } : { sub: null, d: null };
  }
  // problems an entry list must not have → [text]
  function entryProblems(entries) {
    const out = [], seen = {};
    (entries || []).forEach(e => {
      if (!KINDS.includes(e.kind)) out.push(e.id + ': kind must be must / need / want');
      (e.acts || []).forEach(a => { const key = e.cat + '|' + a.sub; if (seen[key] && seen[key] !== e.id) out.push(a.sub + ' is in ' + seen[key] + ' and ' + e.id); seen[key] = e.id; });
    });
    return out;
  }
  // the ONE activity list of a tile (rule 16): its subcategory records, in order
  const tileList = (subcats, k) => (subcats || []).filter(s => s.cat === k && !s.deleted && !s.archived).sort((a, b) => byOrder(a, b) || String(a.name).localeCompare(b.name));
  // activities used by entries, day types or chains that have no subcategory record yet → records to add
  function missingSubs(subcats, entries, types, chains) {
    const have = new Set((subcats || []).map(s => s.id)), out = [], next = {};
    (subcats || []).forEach(s => { next[s.cat] = Math.max(next[s.cat] || 0, (s.order || 0) + 1); });
    const add = (cat, sub, name) => { if (!sub || !name || have.has(sub)) return; have.add(sub); out.push({ id: sub, cat, name, order: next[cat] = (next[cat] || 0) + 1 }); };
    (entries || []).forEach(e => (e.acts || []).forEach(a => add(e.cat, a.sub, a.d)));
    Object.values(types || {}).forEach(t => (t.blocks || []).forEach(b => add(b.k, b.sub, b.d)));
    (chains || []).forEach(c => (c.steps || []).forEach(s => add(s.k, s.sub, s.d)));
    return out;
  }
  const typeName = s => String(s || '').trim().slice(0, NAME_MAX).trim();

  // ---------- one day: locked parts placed in their range, fixed dates, chains ----------
  function partInfo(b, i, set) {
    const L = b.lock || {};
    if (b.work) return { i, b, dur: set.workmin, from: set.workfrom, to: set.workto, glue: b.glue };
    return { i, b, dur: Math.max(STEP, b.dur || 0), from: L.from != null ? L.from : null, to: L.to != null ? L.to : null, glue: b.glue };
  }
  const isLocked = b => !!(b && (b.lock || b.work));
  // glued locked parts move as one unit (To work + Work + Home)
  function lockedUnits(blocks, set) {
    const parts = [];
    (blocks || []).forEach((b, i) => { if (isLocked(b) && !b.replaced && !(b.work && !fixedHours(set))) parts.push(partInfo(b, i, set)); });   // F-095: "No fixed hours" = no locked Work part
    const units = [];
    parts.forEach((p, j) => { const prev = parts[j - 1]; if (prev && (prev.glue === 'next' || p.glue === 'prev')) units[units.length - 1].push(p); else units.push([p]); });
    return units.map(ms => {
      let off = 0, from = -Infinity, to = Infinity;
      ms.forEach(m => { m.off = off; off += m.dur; });
      ms.forEach(m => { if (m.from != null) from = Math.max(from, m.from - m.off); if (m.to != null) to = Math.min(to, m.to + (off - m.off - m.dur)); });
      return { members: ms, dur: off, from: from === -Infinity ? null : from, to: to === Infinity ? null : to };
    });
  }
  /* o = { wake, bed, fixed: [{ start, dur }], at: { partIndex: start }, settings }
     → [{ i, b, start, dur, late, pinned }]   earliest spot in the range, after the part before it, around fixed dates.
     late = minutes past its range end (or bedtime) when it can't fit. */
  function placeParts(blocks, o) {
    const set = settingsOf(o.settings), fx = (o.fixed || []).slice().sort((a, b) => a.start - b.start), out = [];
    let cur = o.wake;
    lockedUnits(blocks, set).forEach(u => {
      const pin = u.members.find(m => o.at && o.at[m.i] != null);
      let s;
      if (pin) s = o.at[pin.i] - pin.off;
      else {
        s = Math.max(cur, u.from != null ? u.from : o.wake);
        for (let moved = true, g = 0; moved && g < 50; g++) { moved = false; fx.forEach(f => { if (s < f.start + f.dur && f.start < s + u.dur) { s = f.start + f.dur; moved = true; } }); }
      }
      const latest = Math.min(u.to != null ? u.to : o.bed, o.bed), late = Math.max(0, s + u.dur - latest);
      u.members.forEach(m => out.push({ i: m.i, b: m.b, start: s + m.off, dur: m.dur, late, pinned: !!pin }));
      cur = Math.max(cur, s + u.dur);
    });
    return out;
  }
  /* a chain as the tap screen runs it: steps one after another; a "∥ same time" step takes its length out of the step above
     → { window, steps: [{ k, sub, d, start, dur, par, together? }] }   together = the step above's full length (shown as the pair) */
  function chainTimeline(chain, start) {
    const steps = [], t0 = start || 0;
    let t = t0;
    (chain && chain.steps || []).forEach((st, i) => {
      const above = [...steps].reverse().find(x => !x.par);
      if (st.par && above && i > 0) {
        const d = Math.min(st.dur, above.dur); above.together = above.together || above.dur; above.dur -= d; t -= d;
        steps.push({ k: st.k || st.c, sub: st.sub || null, d: st.d || null, start: t, dur: d, par: true }); t += d;
      } else { steps.push({ k: st.k || st.c, sub: st.sub || null, d: st.d || null, start: t, dur: st.dur, par: false }); t += st.dur; }
    });
    let s = t0; steps.forEach(x => { x.start = s; s += x.dur; });
    return { window: s - t0, steps };
  }
  // ---------- which chains a block offers ----------
  // the first step of a chain; a same-time group: every part of it counts as first
  const firstSteps = c => { const st = (c && c.steps) || []; let n = 1; while (n < st.length && st[n].par) n++; return st.slice(0, n); };
  // activity given: by id, else by name; a step without activity counts for every activity of its category
  const stepFits = (s, k, sub, d) => (s.k || s.c) === k && ((!sub && !d) || (!s.sub && !s.d) || (s.sub && sub ? s.sub === sub : !!s.d && s.d === d));
  const chainsFor = (chains, k, sub, d) => (chains || []).slice().sort(byOrder).filter(c => firstSteps(c).some(s => stepFits(s, k, sub, d)));

  /* ---------- chains of one day ----------
     t = day type, rec = day record → { blocks, at, picks, extraOff, goalOff, swaps }
     blocks = t.blocks with the same indexes: a chain part gets tchain + the chain's length, a block replaced by a pick gets replaced. */
  function dayChains(t, rec, chains) {
    const byId = id => (id && (chains || []).find(c => c.id === id)) || null;
    const tc = (rec && rec.tc) || {}, at = Object.assign({}, rec && rec.at);
    const picks = [], parts = new Set(), extraOff = new Set(), goalOff = new Set(), swaps = [];
    ((rec && rec.chains) || []).forEach((pick, j) => {
      const chain = byId(pick.id); if (!chain) return;
      const r = pick.rep || {};
      if (r.part != null) parts.add(+r.part);
      if (r.x) extraOff.add(r.x);
      if (r.g) goalOff.add(r.g);
      picks.push({ chain, start: pick.start, j, rep: r });
    });
    const blocks = (t.blocks || []).map((b, i) => {
      if (!b) return b;
      if (parts.has(i)) return Object.assign({}, b, { replaced: true });
      if (b.skipped || !(b.chain || b.chainOnly)) return b;
      const o = tc[i] || {}, chain = o.off ? null : byId(o.id) || byId(b.chain);
      if (chain) {
        if (o.start != null) at[i] = o.start;
        return Object.assign({}, b, { lock: b.lock || {}, work: false, dur: chainTimeline(chain, 0).window, tchain: chain.id });
      }
      return b.chainOnly ? { k: b.k, d: b.d || null, sub: b.sub || null, dur: 0, pin: null, skipped: true, was: 0 } : b;
    });
    return { blocks, at, picks, extraOff, goalOff };
  }
  // a chain's steps as day segments; grp = the step on the clock a segment belongs to (same-time steps share it)
  function chainSegs(chain, start, more) {
    let grp = 0;
    return chainTimeline(chain, start).steps.map((st, n) => { if (!st.par) grp = n; return Object.assign({ src: 'chain', chain: chain.id, grp }, more, st); });
  }

  const chainHome = c => (c && c.steps && c.steps[0] ? c.steps[0].k || c.steps[0].c : null);
  function chainsByTile(chains) { const o = {}; (chains || []).slice().sort(byOrder).forEach(c => { const k = chainHome(c); if (k) (o[k] = o[k] || []).push(c); }); return o; }

  // v0.11.007 F-095: a day without its own day type is a Workday on the Settings workdays (default Mon–Fri), else a Weekend
  const plainType = (iso, types, workdays) => { const t = types || {}; const w = isWorkday(iso, workdays) ? 'work' : 'weekend'; return t[w] ? w : Object.keys(t)[0] || null; };
  // v0.11.013 F-109: a public holiday runs on the day type Holiday (when that type exists); data\holidays.js holds the dates
  const holidays = () => (typeof module !== 'undefined' && module.exports ? require('./holidays.js') : root.TBHolidays) || null;
  const defaultType = (iso, types, workdays) => (types && types.holiday && holidays() && holidays().typeDay(iso) ? 'holiday' : plainType(iso, types, workdays));
  /* v0.11.008 F-095: which day type a date runs on. A type the user gave this date by hand stays (rec.own, from Calendar / Days).
     A stored type that only copied the default (rec.auto, e.g. "Default days" or a saved Days edit) follows the Settings workdays.
     Old records carry neither mark: their type counts as hand-given only when it differs from the old default (Mon–Fri Workday, else Weekend). */
  function handType(iso, rec, types) {
    const t = types || {};
    if (!rec || rec.deleted || !rec.base || !t[rec.base]) return null;
    if (rec.own) return rec.base;
    if (rec.auto) return null;
    return rec.base !== plainType(iso, t, '01234') ? rec.base : null;
  }
  const dayTypeOf = (iso, rec, types, workdays) => handType(iso, rec, types) || defaultType(iso, types, workdays);
  // a day record whose stored type is not the type the date runs on now: the old type's timing (wake / bed / moved parts / order) goes
  function forType(rec, type) {
    if (!rec || rec.base === type) return rec;
    const o = Object.assign({}, rec); ['wake', 'bed', 'bedBy', 'at', 'skip', 'ord'].forEach(f => { delete o[f]; });
    delete o.tc;
    if (o.chains) o.chains = o.chains.filter(c => !(c.rep && c.rep.part != null));
    ['adj', 'gapAt'].forEach(f => { if (!o[f]) return; const n = {}; Object.keys(o[f]).forEach(k => { if (!/^t\d+$/.test(k)) n[k] = o[f][k]; }); o[f] = n; });
    return o;
  }
  // a Work day for the weekly Work minimum: its day type is the Workday type or has a Work part that is not left out
  const isWorkType = (id, t) => !!(t && (t.blocks || []).some(b => b && b.work && !b.skipped));
  const recOf = (dayRecords, iso) => { if (!dayRecords) return null; if (Array.isArray(dayRecords)) return dayRecords.find(r => r && r.id === iso && !r.deleted) || null; const r = dayRecords[iso]; return r && !r.deleted ? r : null; };
  // ---------- v0.11.011 F-097: sleep goal type Fixed ----------
  /* get(key, default) = TBData.setting → the two settings frameDay needs: { sleepGoal: minutes per night, sleepFrom: first app day it counts }.
     Both null unless the sleep type is Fixed. Every caller that builds engine settings adds this. No saved goal = the ideal (like TBSleep.goalCfg). */
  function sleepFix(get) {
    const g = k => { try { const v = get ? get(k, null) : null; return v == null ? null : v; } catch (e) { return null; } };
    const num = (k, d, lo, hi) => { const x = parseFloat(g(k)); return isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };
    const from = String(g('sleep_fixed_from') || '');
    if (g('sleep_type') !== 'fixed' || !/^\d{4}-\d{2}-\d{2}$/.test(from)) return { sleepGoal: null, sleepFrom: null };
    let goal = parseFloat(g('sleep_goal'));
    if (!isFinite(goal)) {
      const a = num('sleep_min', 5, 1, 16), b = num('sleep_max', 10, 1, 16);
      goal = 60 * Math.min(Math.max(a, b), Math.max(Math.min(a, b), Math.round(num('sleep_ideal', 8, 1, 16) * 2) / 2));
    }
    return { sleepGoal: Math.round(Math.min(960, Math.max(0, goal))), sleepFrom: from };
  }
  // the day type, record and wake-up a date runs on
  function dayOn(iso, ctx, set) {
    const types = ctx.types || {}, rec0 = recOf(ctx.dayRecords, iso);
    const type = dayTypeOf(iso, rec0, types, set.workdays), rec = forType(rec0, type);   // v0.11.008 F-095
    const t = types[type] || { wake: 420, bed: 1350, blocks: [] };
    return { type, rec, t, wake: rec && rec.wake != null ? rec.wake : (t.wake != null ? t.wake : 420) };
  }
  const calOn = (iso, ctx) => (ctx.calendar || []).filter(e => e.date === iso && e.start != null)
    .map(e => ({ k: e.k, sub: e.sub || null, d: e.d || null, start: e.start, dur: Math.max(STEP, r5(e.dur || 0)), src: 'cal', calId: e.id }));
  /* v0.11.011 F-097: the latest start of every locked unit, as placeParts places it: range end (no end: the bedtime) minus its
     length, before the unit that follows and before calendar dates in the way. null = no limit / moved by hand (at). */
  function latestStarts(units, at, cal, bed) {
    const out = [], fx = (cal || []).slice().sort((a, b) => b.start - a.start);
    let limit = Infinity;
    for (let n = units.length - 1; n >= 0; n--) {
      const u = units[n], pin = u.members.find(m => at && at[m.i] != null);
      out[n] = null;
      if (pin) { limit = Math.min(limit, at[pin.i] - pin.off); continue; }
      const end = Math.min(u.to != null ? u.to : u.from != null ? bed : Infinity, limit);
      if (end === Infinity) continue;
      let s = end - u.dur;
      for (let moved = true, g = 0; moved && g < 50; g++) { moved = false; fx.forEach(f => { if (s < f.start + f.dur && f.start < s + u.dur) { s = f.start - u.dur; moved = true; } }); }
      out[n] = limit = s;
    }
    return out;
  }
  /* Everything locked on a date (locked parts, calendar dates with a time, picked chains), earliest first:
     [{ src: 'lock'|'cal'|'chain', k, d, sub, work?, name?, start, end, hold }]
     hold = the latest wake-up that does not cut into it (null = it moves along with the wake-up).
     end = where the engine has it now = also the earliest it can end (the engine already takes the earliest spot). */
  function dayLocks(iso, ctx) {
    ctx = ctx || {};
    const set = settingsOf(ctx.settings), x = dayOn(iso, ctx, set), cal = calOn(iso, ctx);
    const dc = dayChains(x.t, x.rec, ctx.chains), at = dc.at;
    const units = lockedUnits(dc.blocks, set);
    const latest = latestStarts(units, at, cal, x.rec && x.rec.bed != null ? x.rec.bed : (x.t.bed != null ? x.t.bed : 1350));
    const out = placeParts(dc.blocks, { wake: x.wake, bed: x.wake, fixed: cal, at, settings: set }).filter(p => !p.b.skipped).map(p => {
      const n = units.findIndex(v => v.members.some(m => m.i === p.i)), m = units[n].members.find(y => y.i === p.i);
      const hold = p.pinned ? p.start : latest[n] != null ? latest[n] + m.off : null;   // v0.11.011 F-097: a range blocks only at its latest start
      if (p.b.tchain) return { src: 'chain', k: p.b.k, d: null, sub: null, name: ((ctx.chains || []).find(c => c.id === p.b.tchain) || {}).name || 'Chain', start: p.start, end: p.start + p.dur, hold };
      return { src: 'lock', k: p.b.k, d: p.b.d || null, sub: p.b.sub || null, work: !!p.b.work, start: p.start, end: p.start + p.dur, hold };
    });
    cal.forEach(f => out.push({ src: 'cal', k: f.k, d: f.d, sub: f.sub, start: f.start, end: f.start + f.dur, hold: f.start }));
    dc.picks.forEach(pick => {
      const ch = pick.chain;
      const start = Math.max(pick.start, x.wake), tl = chainTimeline(ch, start);
      if (!tl.steps.length) return;
      out.push({ src: 'chain', k: tl.steps[0].k, d: null, sub: null, name: ch.name || 'Chain', start, end: start + tl.window, hold: pick.start > x.wake ? pick.start : null });
    });
    return out.sort((a, b) => a.start - b.start);
  }
  /* Fixed: bedtime of D = wake-up of D+1 + 24 h − goal (only the next wake-up is needed, so no recursion). Something locked on D that ends
     later moves the bedtime to its end (the night is then shorter, `blocked` says what). Day records and day types are not written.
     → { bed, blocked: { src, k, d, sub, work?, name?, end } | null } · null = not Fixed on this date */
  function fixedBed(iso, ctx, set, wake) {
    if (!set.sleepFrom || set.sleepGoal == null || iso < set.sleepFrom) return null;
    const want = Math.max(wake + STEP, dayOn(addDays(iso, 1), ctx, set).wake + 1440 - set.sleepGoal);
    const last = dayLocks(iso, ctx).reduce((a, x) => (!a || x.end > a.end ? x : a), null);
    if (!last || last.end <= want) return { bed: want, blocked: null };
    const blocked = Object.assign({}, last); delete blocked.start; delete blocked.hold;
    return { bed: last.end, blocked };
  }
  /* ctx = { types, dayRecords, calendar, chains, settings } → the day's frame
     { iso, type, wake, bed, frame: [seg], freeRuns: [{ s, e }], usable, small, pre: [block], fill, adj }
     seg = { k, sub, d, start, dur, src: 'lock'|'cal'|'chain', part?, work?, calId?, chain?, late? }
     A calendar date wins over a locked part where they overlap; the part is cut around it. */
  function frameDay(iso, ctx) {
    ctx = ctx || {};
    const set = settingsOf(ctx.settings), types = ctx.types || {};
    const { type, rec, t, wake } = dayOn(iso, ctx, set);
    const sl = fixedBed(iso, ctx, set, wake);   // v0.11.011 F-097
    const bed = sl ? sl.bed : rec && rec.bed != null ? rec.bed : (t.bed != null ? t.bed : 1350);
    const fixed = calOn(iso, ctx);
    const dc = dayChains(t, rec, ctx.chains), items = [];
    placeParts(dc.blocks, { wake, bed, fixed, at: dc.at, settings: set }).forEach(p => {
      // cpart = a day type's chain part (index); its range warning sits on the first step
      if (p.b.tchain) chainSegs(ctx.chains.find(c => c.id === p.b.tchain), p.start, { cpart: p.i }).forEach((s, n) => items.push(Object.assign(s, { late: n ? 0 : p.late || 0 })));
      else items.push({ k: p.b.k, sub: p.b.sub || null, d: p.b.d || null, start: p.start, dur: p.dur, src: 'lock', part: p.i, work: !!p.b.work, late: p.late || 0 });
    });
    // 04s (C10b): a chain planned before wake-up is not lost: it starts at wake-up instead · 04u: pick = which pick of the day (remove only that one)
    dc.picks.forEach(pick => { items.push(...chainSegs(pick.chain, Math.max(pick.start, wake), { pick: pick.j })); });
    fixed.forEach(f => items.push(f));
    // 5-minute slots from wake to bed; later marks win (lock < chain < cal)
    const n = Math.max(0, Math.ceil((bed - wake) / STEP)), slot = new Array(n).fill(-1);
    const rank = { lock: 0, chain: 1, cal: 2 };
    items.map((x, id) => ({ x, id })).sort((a, b) => rank[a.x.src] - rank[b.x.src]).forEach(({ x, id }) => {
      for (let m = x.start; m < x.start + x.dur; m += STEP) { const j = Math.floor((m - wake) / STEP); if (j >= 0 && j < n) slot[j] = id; }
    });
    const frame = [], freeRuns = [];
    for (let i = 0; i < n;) {
      const id = slot[i]; let j = i; while (j < n && slot[j] === id) j++;
      const s = wake + i * STEP, e = Math.min(bed, wake + j * STEP);
      if (id < 0) freeRuns.push({ s, e });
      else { const x = items[id], seg = Object.assign({}, x, { start: s, dur: e - s }); frame.push(seg); }
      i = j;
    }
    const usable = sum(freeRuns.filter(r => r.e - r.s >= MINGAP), r => r.e - r.s), small = sum(freeRuns.filter(r => r.e - r.s < MINGAP), r => r.e - r.s);
    // 04s: every normal block has a stable id (t<index> of the day type, x<id> of a day's own extra) so the day's own order (rec.ord) can name it
    // 04u: a normal day-type block's length can change for one day (adj['t<i>']) · xl = an entry of the day locked in Days (02r v4)
    const adj0 = (rec && rec.adj) || {};
    const pre = dc.blocks.map((b, i) => ({ b, i })).filter(({ b }) => !isLocked(b) && !b.skipped && !b.replaced && !b.tchain).map(({ b, i }) => ({ id: 't' + i, k: b.k, sub: b.sub || null, d: b.d || null, dur: Math.max(0, (b.dur || 0) + (adj0['t' + i] || 0)) }))
      .concat(((rec && rec.extra) || []).map((b, i) => Object.assign({ id: 'x' + (b.id || '#' + i), k: b.k, sub: b.sub || null, d: b.d || null, dur: b.dur, extra: true }, b.xl ? { xl: true } : {})).filter(b => !dc.extraOff.has(b.id)));
    // blocks a pick stands in for → how long they were (planWeek counts the chain's minutes of that goal as theirs)
    const swaps = [];
    dc.picks.forEach(pick => {
      const r = pick.rep, b = r.part != null ? (t.blocks || [])[r.part] : r.x ? ((rec.extra || []).find((y, n) => 'x' + (y.id || '#' + n) === r.x)) : null;
      if (!b || b.chain) return;
      const locked = r.part != null && isLocked(b);
      swaps.push({ pick: pick.j, k: b.k, sub: b.sub || null, locked, dur: b.work ? +set.workmin || 0 : Math.max(0, (b.dur || 0) + (locked || r.part == null ? 0 : adj0['t' + r.part] || 0)) });
    });
    // 04q3: a locked part left out for this day (plans.logic withSkips: skipped + was) lowers its entry's week goal instead of coming back as goal time
    const skipped = dc.blocks.filter(b => b.skipped).map(b => ({ k: b.k, sub: b.sub || null, d: b.d || null, dur: b.wasWork ? (fixedHours(set) ? set.workmin : 0) : (b.was || 0) }));
    return Object.assign({ iso, type, workDay: isWorkType(type, types[type]), wake, bed, frame, freeRuns, usable, small, pre, skipped, swaps, noGoal: [...dc.goalOff], fillRule: t.fill || null, fill: !!(rec && rec.fill), adj: adj0, ord: (rec && rec.ord) || null, gapAt: (rec && rec.gapAt) || {} },
      sl && sl.blocked ? { bedBlocked: sl.blocked } : null);
  }

  /* goal time into the free runs, in priority order; what doesn't fit runs past bedtime (late)
     04u (02r v3 resize rule): f.gapAt = { chunkId: minutes } = unplanned time that stays right after that entry (shortening leaves it
     there, nothing below moves; lengthening eats it first, then pushes the next entries, around fixed ones). Gap rows carry gkey. */
  function layDay(f, per, order, entries) {
    const chunks = [];
    f.pre.forEach(b => { const o = owner(entries, b.k, b.sub); chunks.push({ id: b.id, k: b.k, sub: b.sub, d: b.d, m: b.dur, src: 'block', eid: o && o.id, xl: !!b.xl }); });
    order.forEach(e => {
      if ((f.noGoal || []).includes(e.id)) return;   // a picked chain replaced this goal block today
      const m = Math.max(0, (per[e.id] || 0) + (f.adj[e.id] || 0)); if (!m) return;
      const ms = mainSub(e); chunks.push({ id: 'g' + e.id, k: e.cat, sub: ms.sub, d: ms.d, m, src: 'goal', eid: e.id, kind: e.kind });
    });
    // 04s: after the user set an order for this day (▲ / ▼) the engine keeps it: named blocks first in that order, new ones after them
    if (f.ord && f.ord.length) {
      const ix = id => f.ord.indexOf(id), known = chunks.filter(c => ix(c.id) >= 0).sort((a, b) => ix(a.id) - ix(b.id)), rest = chunks.filter(c => ix(c.id) < 0);
      chunks.splice(0, chunks.length, ...known, ...rest);
    }
    const out = f.frame.map(b => Object.assign({}, b, { kind: 'frame', eid: (owner(entries, b.k, b.sub) || {}).id || null }));
    let ci = 0, carry = 0, carryKey = null;
    const gp = f.gapAt || {}, xl = c => (c.xl ? { xl: true } : {});
    f.freeRuns.forEach(run => {
      let t = run.s;
      if (run.e - run.s < MINGAP) { out.push({ start: run.s, dur: run.e - run.s, kind: 'gap' }); return; }
      if (carry > 0) { const g = Math.min(carry, run.e - t); out.push({ start: t, dur: g, kind: 'gap', gkey: carryKey }); t += g; carry -= g; }
      while (t < run.e && ci < chunks.length) {
        const c = chunks[ci]; let take = Math.min(c.m, run.e - t);
        if (take < c.m && (take < MINCHUNK || c.m - take < MINCHUNK)) { if (c.m - MINCHUNK >= MINCHUNK && run.e - t >= c.m - MINCHUNK) take = c.m - MINCHUNK; else break; }
        out.push(Object.assign({ k: c.k, sub: c.sub, d: c.d, start: t, dur: take, kind: c.src, eid: c.eid, need: c.kind, cid: c.id }, xl(c))); c.m -= take; t += take;
        if (c.m <= 0) {
          ci++;
          const g0 = Math.max(0, gp[c.id] || 0);
          if (g0 > 0) { const g = Math.min(g0, run.e - t); if (g > 0) { out.push({ start: t, dur: g, kind: 'gap', gkey: c.id }); t += g; } if (g0 > g) { carry += g0 - g; carryKey = c.id; } }
        }
      }
      if (t < run.e) out.push({ start: t, dur: run.e - t, kind: 'gap' });
    });
    let t = f.bed;
    for (; ci < chunks.length; ci++) {
      const c = chunks[ci]; if (c.m <= 0) continue;
      if (c.src === 'goal' && c.k === 'a06') continue;   // 04s (C10a): goal time that does not fit never becomes extra Food blocks past bedtime (meals are locked parts)
      out.push(Object.assign({ k: c.k, sub: c.sub, d: c.d, start: t, dur: c.m, kind: c.src, eid: c.eid, need: c.kind, late: true, cid: c.id }, xl(c))); t += c.m;
    }
    out.sort((a, b) => a.start - b.start);
    const merged = [];
    out.forEach(b => { const p = merged[merged.length - 1]; if (p && p.kind === 'gap' && b.kind === 'gap' && p.start + p.dur === b.start) { p.dur += b.dur; if (!p.gkey && b.gkey) p.gkey = b.gkey; return; } if (p && p.kind === b.kind && b.kind !== 'frame' && b.kind !== 'gap' && p.eid === b.eid && p.cid === b.cid && p.start + p.dur === b.start && !p.late === !b.late) p.dur += b.dur; else merged.push(Object.assign({}, b)); });
    return merged;
  }

  /* ---------- the week ----------
     input = { date, types, dayRecords, calendar, chains, entries, settings, buffer? }
       buffer  = the Unplanned-time slider's buffer minutes (null = half of what is left)
     → { days, fr, F, C, G, left, over, buffer, unplanned, small, fixedE, preE, want, perDay, blocks, target, settings }
       C = plannable time (free runs ≥ 20 min + frame) · G = Σ goals (never below their fixed time)
       left = C − G: > 0 → buffer + unplanned, < 0 → overtime (over) */
  function planWeek(input) {
    input = input || {};
    const days = weekOf(input.date), set = settingsOf(input.settings);
    const entries = weekEntries(entriesFor(input.entries, days[0], input), days[0]);   // F-106: this week's goals · 04t: goal types
    const ctx = { types: input.types, dayRecords: input.dayRecords, calendar: input.calendar, chains: input.chains, settings: set };
    const fr = {}; days.forEach(d => { fr[d] = frameDay(d, ctx); });
    const fixedE = {}, preE = {}, skipE = {}, chainD = {}; let frameAll = 0;
    const addTo = (o, b) => { const e = owner(entries, b.k, b.sub); if (e) o[e.id] = (o[e.id] || 0) + b.dur; };
    // 04u (Food-chain bug): a chain picked on one day replaces that day's goal time of the same activity; it no longer lowers
    // the activity's goal blocks on every other day of the week · the day's own entries (extra: Tap to add, Split) are added on top, like the 02r mockup
    days.forEach(d => {
      chainD[d] = {};
      // a day type's chain part is fixed time like any locked part; only a chain picked on the day takes from that day's goal time
      fr[d].frame.forEach(b => { frameAll += b.dur; if (b.src === 'chain' && b.cpart == null) addTo(chainD[d], b); else addTo(fixedE, b); });
      fr[d].pre.forEach(b => { if (!b.extra) addTo(preE, b); });
      (fr[d].skipped || []).forEach(b => addTo(skipE, b));
      // a replaced block: the chain's minutes of the same goal stand in for it (not counted a second time)
      (fr[d].swaps || []).forEach(r => {
        const e = owner(entries, r.k, r.sub); if (!e) return;
        const have = sum(fr[d].frame.filter(b => b.pick === r.pick && (owner(entries, b.k, b.sub) || {}).id === e.id), b => b.dur);
        const m = Math.min(r.dur, have, chainD[d][e.id] || 0); if (!m) return;
        chainD[d][e.id] -= m;
        const o = r.locked ? fixedE : preE; o[e.id] = (o[e.id] || 0) + m;
      });
    });
    const F = sum(days, d => fr[d].usable), small = sum(days, d => fr[d].small), C = F + frameAll;
    const we = owner(entries, 'a09', null), selfWork = autoWork(input) ? we : null;   // F-105: its goal already counts only the blocks there are
    if (selfWork && selfWork.typed) delete skipE[selfWork.id];
    /* F-106: a Must (not self-calculating Work) on a day whose type lacks blocks of the weekday's normal type: the week's goal is
       lower by their length. A block left out by hand still counts as there (skipE has it already). */
    const missE = {};
    days.forEach(d => {
      const types = input.types || {}, normal = isWorkday(d, set.workdays) ? 'work' : 'weekend';
      if (!types[normal] || String(fr[d].type).split('~')[0] === normal) return;
      const have = ((types[fr[d].type] || {}).blocks || []).slice();
      (types[normal].blocks || []).filter(b => b && !b.skipped).forEach(b => {
        const i = have.findIndex(h => h.k === b.k && (h.sub || null) === (b.sub || null));
        if (i >= 0) { have.splice(i, 1); return; }
        const e = owner(entries, b.k, b.sub);
        if (e && e.kind === 'must' && e !== selfWork) missE[e.id] = (missE[e.id] || 0) + (b.work ? (fixedHours(set) ? +set.workmin || 0 : 0) : b.dur || 0);
      });
    });
    const goalW = e => Math.max(0, goalOf(e) - (e === selfWork ? 0 : skipE[e.id] || 0) - (missE[e.id] || 0));   // the week's goal: minus blocks not there this week
    /* v0.11.008 F-085: the Work minimum = max(Work hours per workday × Work days of THIS week, locked Work in the week).
       Work days = dates running on a Work day type (holidays / days off don't count). "No fixed hours" = locked parts only. */
    const workDays = days.filter(d => fr[d].workDay).length, workLock = fixedHours(set) ? (+set.workmin || 0) * workDays : 0;
    const floorE = Object.assign({}, fixedE);
    if (we) floorE[we.id] = Math.max(floorE[we.id] || 0, workLock);
    const target = {}; entries.forEach(e => { target[e.id] = Math.max(goalW(e), floorE[e.id] || 0); });
    const G = sum(entries, e => target[e.id]), left = C - G;
    const order = ordered(entries), want = {}, perDay = {};
    order.forEach(e => { want[e.id] = Math.max(0, target[e.id] - (fixedE[e.id] || 0) - (preE[e.id] || 0)); });   // v0.11.008: target = goal, never below the Work minimum
    days.forEach(d => { perDay[d] = {}; });
    order.forEach(e => {
      const A = want[e.id]; if (!A) return;
      const elig = days.filter(d => fr[d].usable > 0), W = sum(elig, d => fr[d].usable); if (!W) return;
      const sh = elig.map(d => ({ d, m: Math.floor(A * fr[d].usable / W / MINCHUNK) * MINCHUNK }));
      let rest = A - sum(sh, x => x.m); const by = elig.slice().sort((a, b) => fr[b].usable - fr[a].usable); let i = 0;
      while (rest >= STEP && i < 500) { const x = sh.find(y => y.d === by[i % by.length]); const add = Math.min(rest, MINCHUNK); x.m += add; rest -= add; i++; }
      sh.forEach(x => { perDay[x.d][e.id] = x.m; });
    });
    // 04t: Days Suggest writes fill at once · F-124: Autofill off = only the Regular goals under Must are filled by themselves
    if (!set.autofill) days.forEach(d => {
      if (fr[d].fill) return;
      const kept = {};
      order.filter(e => e.kind === 'must' && perDay[d][e.id]).forEach(e => {
        const other = sum((e.acts || []).filter(a => a.gt && a.gt.type && a.gt.type !== 'regular'), a => a.min || 0);
        const share = want[e.id] ? Math.max(0, want[e.id] - other) / want[e.id] : 0;
        const m = r5(perDay[d][e.id] * share); if (m) kept[e.id] = m;
      });
      perDay[d] = kept;
    });
    // v0.11 F-071: a day type's Autofill row. The shares above were spread over ALL days as before; only now the shares a day type
    // does not allow are set to 0 = dropped (never moved to other days). v0.11.004: a day with `fill` (Suggest) is filled with the
    // ticked entries only (rule.off applies in 'some' and 'none'); without Suggest, 'none' stays empty.
    days.forEach(d => {
      const rule = fr[d].fillRule; if (!rule || rule.mode === 'all') return;
      if (rule.mode === 'none' && !fr[d].fill) { perDay[d] = {}; return; }
      entries.forEach(e => { if (perDay[d][e.id] && !tickAllows(rule, e)) perDay[d][e.id] = 0; });
    });
    days.forEach(d => { Object.keys(chainD[d]).forEach(id => { if (perDay[d][id]) perDay[d][id] = Math.max(0, perDay[d][id] - chainD[d][id]); }); });
    const blocks = {}; days.forEach(d => { blocks[d] = layDay(fr[d], perDay[d], order, entries); });
    const room = Math.max(0, left);
    const buffer = input.buffer != null ? Math.min(room, Math.max(0, r5(input.buffer))) : r5(room / 2);
    // F-115: Work per day = the Work blocks of that day (a number typed for the week is shared by them)
    let workByDay = null;
    if (selfWork) {
      const ctxD = { types: input.types, dayRecords: input.dayRecords, settings: set }, own = {}; let auto = 0;
      days.forEach(d => { own[d] = workBlockMin(d, ctxD, set); auto += own[d]; });
      workByDay = {};
      days.forEach(d => {
        const fixed = sum(fr[d].frame.filter(b => b.k === 'a09'), b => b.dur);
        workByDay[d] = selfWork.typed ? (auto ? r5(target[selfWork.id] * own[d] / auto) : fixed) : Math.max(own[d], fixed);
      });
    }
    return { days, fr, F, C, G, left, over: Math.max(0, -left), buffer, unplanned: room - buffer, small, fixedE, floorE, workDays, workLock, preE, skipE, missE, workByDay, workId: selfWork ? selfWork.id : null, entries, chainD, want, perDay, blocks, target, settings: set };
  }
  // F-115: the goal of one day of a planned week (Per day view rows)
  const dayGoal = (week, eid, iso) => (week.workId === eid ? week.workByDay[iso] || 0 : r5((week.target[eid] || 0) / 7));
  const floorOf = (week, eid) => (week && (week.floorE || week.fixedE)[eid]) || 0;   // v0.11.008: incl. the Work minimum from Settings
  // 04w (S28): the goal Goals shows = never below this week's locked parts / calendar dates (same number as the header's target).
  // The stored goal (Σ acts) can be lower, e.g. Work 36 h saved while Settings' work minimum makes 8 h × 5 = 40 h locked.
  const goalShown = (week, e) => Math.max(goalOf(e), floorOf(week, e.id));
  // Rewards rule 8: nothing over, nothing unplanned, buffer ≤ 8 h
  const plannedWeek = week => !!week && week.over === 0 && week.unplanned === 0 && week.buffer <= (week.settings ? week.settings.plannedmax : SETTINGS.plannedmax);
  // a day as the tap screen needs it (old planFor shape): every planned block with its start in pin
  function dayBlocks(week, iso) {
    const f = week.fr[iso], bl = week.blocks[iso]; if (!f || !bl) return null;
    return { wake: f.wake, bed: f.bed, blocks: bl.filter(b => b.kind !== 'gap').map(b => ({ k: b.k, d: b.d || null, sub: b.sub || null, dur: b.dur, pin: b.start, src: b.src || b.kind, eid: b.eid || null, late: !!b.late, chain: b.chain || null, cid: b.cid || null })) };
  }

  // ---------- taps ----------
  // v0.15.001 F-163: a tap cut at the app's day boundary → [[day, minutes lying in it]]. The boundary is searched with dayKey (days of 23 / 25 h).
  function tapDays(t, dayKey, now) {
    let a = t.start; const b = t.end != null ? t.end : (now || Date.now()), out = [];
    const last = dayKey(Math.max(a, b - 1));
    let day = dayKey(a);
    while (day < last) {
      let lo = a, hi = a + 26 * 36e5;   // hi is always in a later day
      while (hi - lo > 1) { const mid = Math.floor((lo + hi) / 2); if (dayKey(mid) === day) lo = mid; else hi = mid; }
      out.push([day, (hi - a) / 6e4]); a = hi; day = dayKey(a);
    }
    out.push([day, Math.max(0, (b - a) / 6e4)]);
    return out;
  }
  /* taps = TBData.entries() · → { entryId: { subId | 'other': minutes } } for the given dates (dayKey = TBDefaults.dayKey) */
  function tappedByEntry(entries, subcats, taps, dates, dayKey, now) {
    const set = new Set(dates), byName = {}, out = {};
    (subcats || []).forEach(s => { byName[s.cat + '|' + s.name] = s.id; });
    (taps || []).forEach(t => {
      if (!t || t.start == null || t.deleted) return;
      const cat = t.cat || t.tile; if (!cat || cat === 'sleep' || cat === 'stuck') return;
      const parts = tapDays(t, dayKey, now).filter(p => set.has(p[0])); if (!parts.length) return;   // v0.15.001 F-163
      const sub = t.sub || (t.detail ? byName[cat + '|' + t.detail] : null) || null;
      const e = owner(entries, cat, sub); if (!e) return;
      const m = parts.reduce((s, p) => s + p[1], 0);
      const key = sub && (e.acts || []).some(a => a.sub === sub) ? sub : 'other';
      const o = out[e.id] = out[e.id] || {}; o[key] = (o[key] || 0) + m;
    });
    Object.values(out).forEach(o => Object.keys(o).forEach(k => { o[k] = Math.round(o[k]); }));
    return out;
  }
  const tapSum = (tapped, eid) => sum(Object.values((tapped || {})[eid] || {}));

  // ---------- sliders (rule 4 + 5). Internal ones change e in place; the public ones work on a copy ----------
  const tapOf = (tapped, e, a) => (((tapped || {})[e.id] || {})[a.sub]) || 0;
  // 04s: with opts.step (the Goals screen: 15 min) tapped time counts rounded UP to a step, so a slider never ends on an odd minute (1 h 27)
  const stepOf = o => Math.max(STEP, (o && o.step) || STEP);
  function snapTapped(o) {
    const S = stepOf(o); if (!o.tapped || S <= STEP) return o.tapped;
    const out = {}; Object.keys(o.tapped).forEach(id => { out[id] = {}; Object.keys(o.tapped[id]).forEach(k => { out[id][k] = Math.ceil(o.tapped[id][k] / S) * S; }); }); return out;
  }
  function takeFrom(e, need, skip, mode, tapped, S) {   // → what could not be taken
    S = S || STEP;
    const room = a => Math.max(0, a.min - tapOf(tapped, e, a));                    // tapped time can't be given away
    const pool = (e.acts || []).filter(a => !a.lock && a !== skip && room(a) > 0);
    if (mode !== 'equal') { for (let j = pool.length - 1; j >= 0 && need > 0; j--) { const t = Math.min(room(pool[j]), need); pool[j].min -= t; need -= t; } }
    else { let p = pool.slice(), g = 0; while (need > 0 && p.length && g++ < 100) { const share = Math.max(S, Math.ceil(need / p.length / S) * S); p.forEach(a => { if (need <= 0) return; const t = Math.min(room(a), share, need); a.min -= t; need -= t; }); p = p.filter(a => room(a) > 0); } }
    return need;
  }
  /* v0.11.007 F-085 (decided rule): the category total IS the goal. Activity times only divide it; activities without their own time
     share the rest. Raising an activity uses the free part of the total first, then raises the total (it never takes from the other
     activities: "More time for one activity comes from" does not apply inside a category). Lowering an activity frees time inside the total.
     An entry without a total (older data) = total is its activities' sum: raising raises the goal; lowering lowers it, but never below the
     locked floor (that part stays in the category as shared time).
     o.take = the old pool rule (free part, then the other activities give): only Goals "Something came up → Keep" uses it (02q: Unplanned stays). */
  function _setAct(e, sub, v, o) {
    const a = (e.acts || []).find(x => x.sub === sub); if (!a || a.lock) return { goal: 0, toUnplanned: 0 };
    const mode = o.mode || SETTINGS.slider, S = stepOf(o); o = Object.assign({}, o, { tapped: snapTapped(o) });
    const g0 = goalOf(e), hasT = e.total != null, slack = hasT ? Math.max(0, e.total - actSum(e)) : 0, take = !!o.take && mode !== 'off';
    v = Math.max(tapOf(o.tapped, e, a), Math.round(v / S) * S);
    if (take) { const others = sum((e.acts || []).filter(x => x !== a && !x.lock), x => Math.max(0, x.min - tapOf(o.tapped, e, x))) + Math.floor(slack / S) * S; v = Math.min(v, Math.max(a.min, a.min + Math.floor(others / S) * S)); }
    const d = v - a.min; if (!d) return { goal: 0, toUnplanned: 0 };
    if (d > 0 && take) { const use = Math.min(d, Math.floor(slack / S) * S), no = takeFrom(e, d - use, a, mode, o.tapped, S); a.min += d - no; e.goal = goalOf(e); return { goal: e.goal - g0, toUnplanned: 0 }; }
    if (d > 0) {   // goalOf = the larger of total and Σ activities: the free part is used first; above it the total rises to match
      a.min += d; if (hasT && actSum(e) > e.total) e.total = actSum(e);
      e.goal = goalOf(e); return { goal: e.goal - g0, toUnplanned: 0 };
    }
    if (!hasT && g0 + d < (o.floor || 0)) e.total = Math.min(o.floor, g0);   // older data: not below the locked floor; the freed part stays shared · v0.11.010 F-085: never stores more than the old goal
    a.min += d; e.goal = goalOf(e);
    const ch = e.goal - g0; return { goal: ch, toUnplanned: ch ? -ch : 0 };
  }
  // typing the category box sets the category's total and no longer spreads onto the activities (activities at 0 h stay 0 h).
  // Only a total below what the activities hold takes the difference from them (never tapped or locked time).
  function _setGoal(e, v, o) {                          // → real change in minutes
    const mode = o.mode || SETTINGS.slider, old = goalOf(e), S = stepOf(o); o = Object.assign({}, o, { tapped: snapTapped(o) });
    v = Math.max(r5(v), Math.min(o.floor || 0, old)); let d = v - old; if (!d) return 0;   // v0.11.010 F-085: one week's floor is never saved as the goal (all weeks share it)
    if (!e.acts || !e.acts.length) { e.goal = v; return d; }
    const held = actSum(e);
    if (v < held) takeFrom(e, held - v, null, mode, o.tapped, S);
    e.total = v;
    e.goal = goalOf(e); return e.goal - old;
  }
  /* setActivity(entries, entryId, subId, minutes, { mode, tapped, floor }) → { entries, goal: change, toUnplanned }
     setGoal(entries, entryId, minutes, { mode, tapped, floor })            → { entries, change }
     stepGoal(entries, entryId, +1 | −1, opts)                               → − / + 30 min
     floor = floorOf(week, entryId) (fixed + locked time this week) */
  function setActivity(entries, eid, sub, v, opts) { const es = cp(entries || []), e = es.find(x => x.id === eid); if (!e) return { entries: es, goal: 0, toUnplanned: 0 }; const r = _setAct(e, sub, v, opts || {}); return { entries: es, goal: r.goal, toUnplanned: r.toUnplanned }; }
  function setGoal(entries, eid, v, opts) { const es = cp(entries || []), e = es.find(x => x.id === eid); if (!e) return { entries: es, change: 0 }; return { entries: es, change: _setGoal(e, v, opts || {}) }; }
  function stepGoal(entries, eid, dir, opts) {   // 04w (S28): from the shown goal · v0.11.010 F-085: − below this week's floor changes nothing
    const e = (entries || []).find(x => x.id === eid), fl = (opts && opts.floor) || 0, v = (e ? Math.max(goalOf(e), fl) : 0) + (dir < 0 ? -GOAL_STEP : GOAL_STEP);
    return dir < 0 && fl > 0 && v < fl ? { entries: cp(entries || []), change: 0 } : setGoal(entries, eid, v, opts);
  }

  // ---------- progress (traffic light) ----------
  // now = { iso, min } (min = minutes since midnight)
  function plannedSoFar(week, eid, now) {
    let m = 0;
    week.days.forEach(d => { if (d > now.iso) return; (week.blocks[d] || []).forEach(b => { if (b.eid !== eid || b.kind === 'gap') return; const end = d < now.iso ? Infinity : now.min; m += Math.max(0, Math.min(b.start + b.dur, end) - b.start); }); });
    return m;
  }
  // → { tl: 'blue'|'green'|'yellow'|'red', tap, target, pace, diff, toGo }
  function status(week, e, tapped, now) {
    const target = week.target[e.id] || 0, tap = tapSum(tapped, e.id), psf = plannedSoFar(week, e.id, now);
    const pace = psf > 0 ? psf : target * (weekdayOf(now.iso) + now.min / 1440) / 7;
    const toGo = Math.max(0, target - tap);
    // F-153: a week in which nothing can be tapped yet (a later week) is on its plan, never behind or ahead
    if (target > 0 && !tap && (now.iso < week.days[0] || pace <= 0)) return { tl: 'green', tap, target, pace: 0, diff: 0, toGo };
    if (tap >= target && target > 0) return { tl: 'blue', tap, target, pace, diff: tap - pace, toGo, over: tap - target };
    const rate = tap / Math.max(pace, 1);
    const tl = rate >= 0.9 && rate <= 1.1 ? 'green' : rate < 0.75 ? 'red' : (tap > 1.25 * target ? 'red' : 'yellow');
    return { tl, tap, target, pace, diff: tap - pace, toGo };
  }

  /* ---------- v0.11.011 F-097: Suggest moves bedtimes (sleep type Regular; never a wake-up) ----------
     opts.sleep = { nights: [{ date, goal: minutes }] (only planned nights), ideal, min: minutes, may: bool, now: ms }
     A night is left alone when: its bedtime was set by hand (rec.bed without rec.bedBy 'sug'), it is a Fixed night, or its
     bedtime has passed. A new bedtime is never in the past and, moving earlier, never before the end of something locked. */
  const ceil5 = m => Math.ceil(m / STEP) * STEP;
  const wallMin = (iso, ms) => { const d = new Date(ms); return (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - toUTC(iso)) / 6e4 + d.getHours() * 60 + d.getMinutes(); };   // ms → clock minutes of date iso
  // a day record with a suggested bedtime; on another day type than the stored one the old type's timing goes (as the engine reads it)
  function bedRecord(iso, rec, types, workdays, bed) {
    const type = dayTypeOf(iso, rec, types, workdays);
    let o = Object.assign({}, rec || { id: iso });
    if (o.base !== type) { o = Object.assign({}, forType(o, type)); o.base = type; o.auto = true; delete o.own; }
    o.bed = bed; o.bedBy = 'sug';
    return o;
  }
  function withBeds(input, beds) {
    if (!Object.keys(beds).length) return input;
    const set = settingsOf(input.settings), src = input.dayRecords;
    const list = Array.isArray(src) ? src : Object.values(src || {});
    const out = list.filter(r => r && !beds.hasOwnProperty(r.id));
    Object.keys(beds).forEach(d => { out.push(bedRecord(d, recOf(list, d), input.types || {}, set.workdays, beds[d])); });
    return Object.assign({}, input, { dayRecords: out });
  }
  // the nights Suggest may move → [{ date, goal, bed (now), wake, next (wake-up after it), least (no earlier than) }]
  function sleepNights(input, sl) {
    const set = settingsOf(input.settings), ctx = { types: input.types, dayRecords: input.dayRecords, calendar: input.calendar, chains: input.chains, settings: set };
    const out = [];
    ((sl && sl.nights) || []).forEach(n => {
      if (set.sleepFrom && n.date >= set.sleepFrom) return;
      const x = dayOn(n.date, ctx, set), r = x.rec;
      if (r && r.bed != null && r.bedBy !== 'sug') return;
      const bed = r && r.bed != null ? r.bed : (x.t.bed != null ? x.t.bed : 1350), now = wallMin(n.date, sl.now);
      if (bed <= now) return;
      out.push({ date: n.date, goal: n.goal, bed, wake: x.wake, next: dayOn(addDays(n.date, 1), ctx, set).wake, least: Math.max(x.wake + STEP, ceil5(now)), ctx });
    });
    return out;
  }
  // night = min(goal, ideal) → { date: new bedtime } for the nights that change
  function alignBeds(nights, ideal) {
    const beds = {};
    nights.forEach(n => {
      const want = n.next + 1440 - Math.round(Math.min(n.goal, ideal));
      let bed = Math.max(want, n.least);
      if (want < n.bed) {
        const locked = dayLocks(n.date, n.ctx).reduce((a, x) => Math.max(a, x.end), 0);
        bed = Math.min(n.bed, Math.max(bed, locked));
      }
      if (bed !== n.bed) beds[n.date] = bed;
    });
    return beds;
  }
  /* The switch "Suggest may use sleep time": still over → later bedtimes, 15 min per night in turn, never under `min`;
     steps that turn out to free nothing are given back. → { beds, week, cut: minutes of sleep used } */
  function sleepGive(input, nights, beds, min) {
    const out = Object.assign({}, beds), list = nights.map(n => ({ date: n.date, bed: out[n.date] != null ? out[n.date] : n.bed, next: n.next, was: n.bed, taken: 0 }));
    const plan = b => planWeek(Object.assign({}, withBeds(input, b), { buffer: null }));
    const put = (n, bed) => { const b = Object.assign({}, out); if (bed === n.was) delete b[n.date]; else b[n.date] = bed; return b; };
    const use = (n, b, bed, step) => { delete out[n.date]; Object.assign(out, b); n.bed = bed; n.taken += step; };
    let week = plan(out);
    for (let moved = true; week.over > 0 && moved;) {
      moved = false;
      list.forEach(n => {
        if (week.over <= 0 || n.next + 1440 - n.bed - 15 < min) return;
        const b = put(n, n.bed + 15); use(n, b, n.bed + 15, 15); week = plan(out); moved = true;
      });
    }
    list.slice().reverse().forEach(n => {
      while (n.taken > 0) {
        const b = put(n, n.bed - 15), w = plan(b); if (w.over > week.over) break;
        use(n, b, n.bed - 15, -15); week = w;
      }
    });
    return { beds: out, week, cut: list.reduce((a, n) => a + n.taken, 0) };
  }

  /* ---------- Suggest (rule 7, one mode) ----------
     suggest(input, { tapped, now, mode }) with input = planWeek's input
     → { entries, delta: { entryId: ± minutes }, buffer, week }   (week = the plan with the new entries and buffer)
     more time than goals: Needs behind their bar first; the rest by priority (Needs > Wants, higher = more, 30 min steps);
     what is left equally in 15 min steps; the usual buffer (Settings) stays free; a rest under 15 min joins the buffer.
     over: lowest priority gives first (Wants from the bottom, then Needs), never below the fixed time. Musts never change.
     v0.11.011 F-097: opts.sleep (see above) sets the bedtimes first, which changes the week's free time; with `may` sleep gives
     after Wants and Needs, before Musts. Also returns beds / wasBeds { date: minutes } and sleepCut. */
  function suggest(input, opts) {
    opts = opts || {};
    const nights = opts.sleep ? sleepNights(input, opts.sleep) : [];   // v0.11.011 F-097
    let beds = opts.sleep ? alignBeds(nights, opts.sleep.ideal) : {}, sleepCut = 0;
    let inp = withBeds(input, beds);
    const P = planWeek(inp), set = P.settings, es = cp(entriesFor(input.entries, P.days[0], inp)), delta = {};   // F-106: this week's goals
    const o = e => ({ mode: opts.mode || set.slider, tapped: opts.tapped, floor: floorOf(P, e.id), step: opts.step });
    let rest = P.left - set.buffer;
    // v0.11.010 F-085: a goal below this week's floor gets no extra time (adding to it would save this week's floor for all weeks)
    const ord = ordered(es), open = ord.filter(e => goalOf(e) >= floorOf(P, e.id)), needs = open.filter(e => e.kind === 'need'), wants = open.filter(e => e.kind === 'want');
    const add = (e, m) => { m = Math.floor(m / MINCHUNK) * MINCHUNK; if (m <= 0) return; const r = _setGoal(e, goalOf(e) + m, o(e)); rest -= r; delta[e.id] = (delta[e.id] || 0) + r; };
    if (rest > 0) {
      if (opts.now) needs.forEach(e => { if (rest < MINCHUNK) return; const s = status(P, e, opts.tapped, opts.now), behind = s.pace - s.tap; if (behind >= MINCHUNK) add(e, Math.min(rest, Math.ceil(behind / MINCHUNK) * MINCHUNK)); });
      const pool = needs.map((e, i) => ({ e, w: wants.length + needs.length - i })).concat(wants.map((e, i) => ({ e, w: wants.length - i })));
      const W = sum(pool, x => x.w), R = rest;
      if (W) pool.forEach(x => add(x.e, Math.floor(R * x.w / W / GOAL_STEP) * GOAL_STEP));
      for (let g = 0; rest >= MINCHUNK && g < 200 && pool.length; g++) pool.forEach(x => { if (rest >= MINCHUNK) add(x.e, MINCHUNK); });
    } else if (rest < 0) {
      let need = -rest;
      ord.filter(e => e.kind !== 'must').reverse().forEach(e => {
        if (need <= 0) return;
        const take = Math.min(Math.max(0, goalOf(e) - floorOf(P, e.id)), Math.ceil(need / MINCHUNK) * MINCHUNK);
        const r = _setGoal(e, goalOf(e) - take, o(e)); need += r; delta[e.id] = (delta[e.id] || 0) + r;
      });
    }
    let P2 = planWeek(Object.assign({}, inp, { entries: es, buffer: null }));
    if (P2.over > 0 && opts.sleep && opts.sleep.may && nights.length) {   // v0.11.011 F-097
      const g = sleepGive(Object.assign({}, input, { entries: es }), nights, beds, opts.sleep.min);
      beds = g.beds; sleepCut = g.cut; P2 = g.week; inp = withBeds(input, beds);
    }
    // 04s: still over after the Wants and Needs gave what they can (e.g. a slider raised a Must) → last resort: Musts above their locked / fixed time give too
    let mustCut = false;
    if (P2.over > 0) {
      let need = P2.over;
      ord.filter(e => e.kind === 'must').reverse().forEach(e => {
        if (need <= 0) return;
        const take = Math.min(Math.max(0, goalOf(e) - floorOf(P, e.id)), Math.ceil(need / MINCHUNK) * MINCHUNK); if (take <= 0) return;
        const r = _setGoal(e, goalOf(e) - take, o(e)); if (r) { need += r; delta[e.id] = (delta[e.id] || 0) + r; mustCut = true; }
      });
      P2 = planWeek(Object.assign({}, inp, { entries: es, buffer: null }));
    }
    const room = Math.max(0, P2.left), buffer = room - set.buffer < MINCHUNK ? room : set.buffer;   // a rest under 15 min stays buffer
    const week = planWeek(Object.assign({}, inp, { entries: es, buffer }));
    const wasBeds = {}; nights.forEach(n => { if (beds[n.date] != null) wasBeds[n.date] = n.bed; });
    // over > 0 = Suggest could not fix it: what is left is locked parts, calendar dates and time already tapped
    return { entries: es, delta, buffer, week, over: week.over, mustCut, beds, wasBeds, sleepCut };
  }

  // ---------- Need rules ("not longer than") ----------
  // → [{ id, since: ms of the last tap end | null, due }]   hours = awake hours (Sleep taps don't count)
  function overdueNeeds(entries, subcats, taps, nowMs) {
    const now = nowMs || Date.now(), byName = {};
    (subcats || []).forEach(s => { byName[s.cat + '|' + s.name] = s.id; });
    const sleeps = (taps || []).filter(t => t && t.tile === 'sleep' && t.start != null);
    return (entries || []).filter(e => e.kind === 'need' && e.rule).map(e => {
      let last = null;
      (taps || []).forEach(t => {
        if (!t || t.start == null || t.deleted) return; const cat = t.cat || t.tile; if (cat !== e.cat) return;
        const sub = t.sub || (t.detail ? byName[cat + '|' + t.detail] : null) || null;
        const o = owner(entries, cat, sub); if (!o || o.id !== e.id) return;
        const end = t.end != null ? t.end : now; if (last == null || end > last) last = end;
      });
      if (last == null) return { id: e.id, since: null, due: false };
      let gap = now - last;
      if (e.rule.hours != null) { sleeps.forEach(s => { const a = Math.max(s.start, last), b = Math.min(s.end != null ? s.end : now, now); if (b > a) gap -= b - a; }); return { id: e.id, since: last, due: gap > e.rule.hours * 3.6e6 }; }
      if (e.rule.days != null) return { id: e.id, since: last, due: gap > e.rule.days * 864e5 };
      return { id: e.id, since: last, due: false };
    });
  }

  const api = {
    STEP, MINGAP, MINCHUNK, GOAL_STEP, NAME_MAX, KINDS, SLIDER_MODES, SETTINGS,
    settingsOf, workdaysOf, isWorkday, fixedHours, workMinWeek, addDays, weekdayOf, mondayOf, weekOf,
    goalOf, entriesFor, applyWeek, switchOnly, resetWeek, hasOnly, lastWeekSaved, workWeekMin, dayGoal, actEnd, actWeekMin, weekEntries, ordered, owner, mainSub, fillAllows, tickAllows, entryProblems, tileList, missingSubs, typeName,
    isLocked, lockedUnits, placeParts, chainTimeline, chainHome, chainsByTile, chainsFor, firstSteps, stepFits, dayChains, defaultType, handType, dayTypeOf, forType, bedRecord, isWorkType, sleepFix, dayLocks, frameDay, layDay,
    planWeek, floorOf, goalShown, plannedWeek, dayBlocks,
    tapDays, tappedByEntry, tapSum, setActivity, setGoal, stepGoal, plannedSoFar, status, suggest, overdueNeeds
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TBPlanEngine = api;
})(typeof self !== 'undefined' ? self : this);
