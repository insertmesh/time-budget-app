/* Journey (07) build logic, step 04h: turn the Journey result into real records + undo it exactly.
   Fields: mockup\07_journey\JOURNEY_DATA.md (wins) + app\DATA_MODEL.md §4. Pure functions on a TBData-like store; tests: tests\journey.test.js

   apply(store, plan, now) → { applied, undo }
     plan = { mode: 'add'|'replace',
              templates: { work: built|null, weekend: built|null },   built = { name, wake, bed, blocks:[{k, d, dur, pin, ess?, fill?, buffer?}] }
              goals: { catId: hoursPerWeek } | null,
              subs: [[catId, name]],                                    only the ticked new subcategories
              trips: [{ name, days:[0..6 Mon..Sun], len, start }] }      trips WITH a start time → calendar dates for the next 4 weeks
   undo(store, undoList)  restores every record exactly as it was before (deletes the ones Journey created). */
(function (root) {
  'use strict';
  const TPL_LOOK = { work: { id: 'journey_work', color: '#6E8CA8', icon: 'a09' }, weekend: { id: 'journey_weekend', color: '#B77393', icon: 'a01' } };
  const pad = n => String(n).padStart(2, '0');
  const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const wk = g => g.unit === 'day' ? g.amt * 7 : g.unit === 'month' ? g.amt * 7 / 30.4 : g.amt;
  const r5 = m => Math.max(0, Math.round(m / 5) * 5);

  /* F-114: what a Journey apply can change, readable (compared by TBBar.line): this week's goal per category, day-type times,
     activities and the number of its calendar dates */
  function picture(store, now) {
    const node = typeof module !== 'undefined' && module.exports;
    const PE = node ? require('../data/plan_engine.js') : root.TBPlanEngine, PLx = node ? require('./plans.logic.js') : root.TBPlansLogic;
    const P = {}, names = {}, d = new Date(now || Date.now());
    const hm = m => (m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + String(m % 60).padStart(2, '0') + ' min' : ''));
    const clock = m => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
    store.list('category').forEach(c => { names[c.id] = c.name; });
    const mon = PE.mondayOf(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'));
    const sums = {};
    PLx.weekGoals(store, mon).forEach(e => { sums[e.cat] = (sums[e.cat] || 0) + (PE.goalOf(e) || 0); });
    Object.keys(sums).forEach(k => { P['g|' + k] = { l: names[k] || k, v: hm(sums[k]), p: 0 }; });
    store.list('template').forEach(t => {
      P['T|' + t.id] = { l: t.name, v: '', p: 0, it: true };
      if (t.wake != null) P['tw|' + t.id] = { l: t.name + ' wake-up', v: clock(t.wake), p: 0 };
      if (t.bed != null) P['tb|' + t.id] = { l: t.name + ' bedtime', v: clock(t.bed), p: 0 };
    });
    store.list('subcategory').forEach(s => { P['s|' + s.id] = { l: s.name, v: '', p: 0, it: true }; });
    P.dates = { l: 'Calendar dates', v: store.list('calendar_date').length, p: 0 };
    return P;
  }

  function apply(store, plan, now) {
    now = now || Date.now();
    const undo = [], seen = new Set();
    const keep = (type, id) => { const k = type + '/' + id; if (seen.has(k)) return; seen.add(k); undo.push({ type, id, before: store.get(type, id) }); };
    const write = (type, rec) => { keep(type, rec.id); return store.put(type, rec); };
    const applied = { at: now, mode: plan.mode, templateIds: [], goalIds: [], subcategoryIds: [], dateIds: [], planDone: true };

    // 1. new subcategories first, so template blocks can point to them
    const subs = store.list('subcategory');
    (plan.subs || []).forEach(([cat, name], i) => {
      if (subs.some(s => s.cat === cat && s.name.toLowerCase() === name.toLowerCase())) return;
      const rec = write('subcategory', { id: 's_j' + now.toString(36) + i, cat, name, order: 50 + i });
      subs.push(rec); applied.subcategoryIds.push(rec.id);
    });
    const subId = (k, d) => { const s = d && subs.find(x => x.cat === k && x.name === d); return s ? s.id : null; };

    // 2. templates: add = two new "Journey" templates · replace = new blocks/wake/bed for Workday + Weekend
    ['work', 'weekend'].forEach(kind => {
      const b = plan.templates && plan.templates[kind]; if (!b) return;
      let blocks = b.blocks.map(x => { const o = { k: x.k, d: x.d || null, sub: subId(x.k, x.d), dur: x.dur, pin: x.pin == null ? null : x.pin };
        ['ess', 'focus', 'fill', 'buffer'].forEach(f => { if (x[f]) o[f] = 1; }); return o; });
      // 04r (02q rules 9 + 14): a day type of the new model keeps its locked parts (Work from Settings, meals in their range);
      // Journey's blocks for those tiles are left out (the locked part covers them), the rest become normal blocks (length only).
      const baseT = store.get('template', kind), locked = ((baseT && baseT.blocks) || []).filter(x => x && (x.lock || x.work));
      if (locked.length) {
        const lockedK = new Set(locked.map(x => x.k));
        blocks = locked.map(x => JSON.parse(JSON.stringify(x))).concat(blocks.filter(x => !lockedK.has(x.k)).map(x => { const o = Object.assign({}, x); delete o.pin; return o; }));
      }
      let rec;
      if (plan.mode === 'replace') rec = Object.assign({}, store.get('template', kind) || { id: kind, kind: 'base', name: kind === 'work' ? 'Workday' : 'Weekend', color: TPL_LOOK[kind].color, icon: TPL_LOOK[kind].icon },
        { wake: b.wake, bed: b.bed, blocks });
      else rec = { id: TPL_LOOK[kind].id, kind: 'base', name: b.name, color: TPL_LOOK[kind].color, icon: TPL_LOOK[kind].icon, wake: b.wake, bed: b.bed, blocks };
      write('template', rec); applied.templateIds.push(rec.id);
    });

    // 3. weekly goals per category: a category goal is the sum of its subcategory goals (Decision 2026-11-16),
    //    so the subcategory goals are scaled to the new total; amount AND "normal" follow (Journey sets the starting point)
    // 04r: with goal entries (02q model) the entries are scaled (acts keep their share; never below a 🔒 act's minutes),
    //      then the derived `goal` records are rewritten (TBDefaults.legacyGoals) → Plans, Overviews and Rewards agree.
    const entries = plan.goals ? store.list('entry') : [];
    if (plan.goals && entries.length) {
      // v0.12.001 F-106: the new totals count from this week on; earlier weeks keep their goals
      const node = typeof module !== 'undefined' && module.exports;
      const PE = node ? require('../data/plan_engine.js') : root.TBPlanEngine, PLx = node ? require('./plans.logic.js') : root.TBPlansLogic;
      const d0 = new Date(now), iso = d0.getFullYear() + '-' + String(d0.getMonth() + 1).padStart(2, '0') + '-' + String(d0.getDate()).padStart(2, '0');
      const mon = PE.mondayOf(iso), ctx = PLx.weekCtx(store), next = PE.entriesFor(entries, mon, ctx).map(e => JSON.parse(JSON.stringify(e)));
      Object.keys(plan.goals).forEach(cat => {
        const target = Math.max(0, plan.goals[cat] * 60), mine = next.filter(e => e.cat === cat);
        if (!mine.length) return;
        const acts = [].concat(...mine.map(e => e.acts || [])), sum = acts.reduce((t, a) => t + (a.min || 0), 0);
        if (sum > 0) acts.forEach(a => { a.min = Math.max(a.lock ? a.min : 0, r5(a.min * target / sum)); });
        else if (acts.length) acts[0].min = r5(target);
        mine.forEach(e => { e.goal = (e.acts || []).reduce((t, a) => t + (a.min || 0), 0); if (e.total != null) e.total = e.goal; applied.goalIds.push('entry:' + e.id); });
      });
      const saved = PE.applyWeek(entries, next, mon, ctx, false);
      saved.filter(e => applied.goalIds.includes('entry:' + e.id)).forEach(e => write('entry', e));
      const D = (typeof module !== 'undefined' && module.exports) ? (() => { try { return require('../data/defaults.js'); } catch (e) { return null; } })() : root.TBDefaults;
      if (D && D.legacyGoals) Object.values(D.legacyGoals(PE.entriesFor(saved, mon, ctx))).forEach(g => { write('goal', g); applied.goalIds.push(g.id); });
    } else if (plan.goals) {
      const goals = store.list('goal');
      Object.keys(plan.goals).forEach(cat => {
        const target = Math.max(0, plan.goals[cat] * 60), mine = goals.filter(g => g.cat === cat && g.sub);
        const sum = mine.reduce((s, g) => s + wk(g), 0);
        if (mine.length && sum > 0) mine.forEach(g => {
          const f = target / sum, amt = r5(g.amt * f), rec = Object.assign({}, g, { amt });
          rec.base = Math.round(wk(rec)); write('goal', rec); applied.goalIds.push(g.id);
        });
        else if (mine.length) { const g = mine[0]; write('goal', Object.assign({}, g, { unit: 'week', amt: r5(target), base: r5(target) })); applied.goalIds.push(g.id); }
        else { const id = 'g_' + cat, old = store.get('goal', id) || { id, cat, sub: null, type: 'flex', fr: 0, session: 0 };
          write('goal', Object.assign({}, old, { unit: 'week', amt: r5(target), base: r5(target) })); applied.goalIds.push(id); }
      });
    }

    // 4. trips with a start time → plain fixed calendar dates, next 4 weeks (from tomorrow)
    let n = 0;
    (plan.trips || []).filter(t => t.start != null && String(t.name || '').trim() && t.days && t.days.length).forEach(t => {
      for (let i = 1; i <= 28; i++) {
        const d = new Date(now); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + i);
        if (t.days.indexOf((d.getDay() + 6) % 7) < 0) continue;
        const rec = write('calendar_date', { id: 'cd_j' + now.toString(36) + '_' + (n++), date: iso(d), k: 'a08', d: String(t.name).trim(), start: t.start, dur: t.len, approved: true, sourceId: null, source: 'journey' });
        applied.dateIds.push(rec.id);
      }
    });
    return { applied, undo };
  }

  function undo(store, list) {
    (list || []).slice().reverse().forEach(x => { if (x.before) { const b = Object.assign({}, x.before); delete b.u; store.put(x.type, b); } else store.remove(x.type, x.id); });
  }

  const api = { apply, undo, picture };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TBJourney = api;
})(typeof self !== 'undefined' ? self : this);
