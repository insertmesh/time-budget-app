/* Time Budget – Yes-check + Foster/Reduce + Remembered list: logic (step 08b, 2026-12-01).
   Design = mockup\08_yes_check\yes_check.html v5 (approved 2026-12-01) incl. its "Build notes" tab.
   Pure functions + writes through a TBData store passed in (so tests can use a fake store). No DOM here.
   Records (DATA_MODEL.md §4): `shift` (one per accepted / dropped / sorted change = the Changes list, each with Undo)
   and `discovery` (one per "I remembered something" line). Goals, subcategories and `day` plan records are changed
   in place; every change keeps what it needs to be undone exactly (undo puts back only this change's own amounts).
   Units: goal amounts in the goal's own unit (day / week / month, minutes); everything here works in minutes per WEEK
   (wk) and converts with unitDelta. Plan times: minutes since midnight. Dates 'YYYY-MM-DD'. */
(function (root) {
  'use strict';

  // ---------- small helpers ----------
  const r15 = m => Math.round(m / 15) * 15;
  const r5 = m => Math.round(m / 5) * 5;
  const cp = x => (x == null ? x : JSON.parse(JSON.stringify(x)));
  const wk = g => !g || g.amt == null ? 0 : g.unit === 'day' ? g.amt * 7 : g.unit === 'month' ? g.amt * 7 / 30.4 : g.amt;   // = TBDefaults.wk
  const unitDelta = (g, dWeek) => Math.round(g.unit === 'day' ? dWeek / 7 : g.unit === 'month' ? dWeek * 30.4 / 7 : dWeek);  // min/week → goal unit
  const dirOf = (v, base) => { const d = v - base, tol = Math.max(5, (base || 0) * 0.02); return d > tol ? 'grow' : d < -tol ? 'reduce' : 'keep'; };
  const hm = s => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); return m ? +m[1] * 60 + +m[2] : null; };
  const slug = s => String(s).toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

  // ---------- rhythm ("For how long?") ----------
  // scope: once (just this week) · weekly · other (every other week) · custom (every n days / weeks / months)
  // every: { n, u } with u = 'days' | 'weeks' | 'months' (same words as Plans' block.repeat)
  function everyOf(scope, every) {
    if (scope === 'weekly') return { n: 1, u: 'weeks' };
    if (scope === 'other') return { n: 2, u: 'weeks' };
    if (scope === 'custom') return { n: Math.max(1, Math.round((every && every.n) || 1)), u: (every && every.u) || 'weeks' };
    return null;
  }
  // how many times per week on average (goals count per week)
  function FACTOR(scope, every) {
    if (scope === 'once' || scope === 'weekly') return 1;
    if (scope === 'other') return 0.5;
    const e = everyOf('custom', every);
    return e.u === 'days' ? 7 / e.n : e.u === 'weeks' ? 1 / e.n : 1 / (4.35 * e.n);
  }
  const eff = (m, scope, every) => scope === 'once' ? m : r5(m * FACTOR(scope, every));   // per-time minutes → average per week
  function rhythmText(scope, every) {
    if (scope === 'once') return 'this week only';
    if (scope === 'weekly') return 'every week';
    if (scope === 'other') return 'every other week';
    const e = everyOf('custom', every), u = e.n === 1 ? e.u.replace(/s$/, '') : e.u;
    return `every ${e.n} ${u}`;
  }
  const fmt = m => { const s = m < 0 ? '−' : ''; m = Math.abs(Math.round(m)); const h = Math.floor(m / 60), r = m % 60; return s + (h ? (r ? `${h} h ${r} min` : `${h} h`) : `${r} min`); };

  // ---------- reading the data ----------
  // goals as cost items: { id, n (shown name), cat, catName, sub, type, cur (min / week), base }
  function items(TB) {
    const cats = {}; TB.list('category').forEach(c => cats[c.id] = c);
    const subs = {}; TB.list('subcategory').forEach(s => subs[s.id] = s);
    return TB.list('goal').filter(g => g.amt != null && !(g.until && g.mode === 'deadline')).map(g => {
      const s = g.sub ? subs[g.sub] : null, c = cats[g.cat];
      const name = (s ? s.name : (c ? c.name : g.cat)) + (g.type === 'cap' ? ' (Max)' : '');
      return { id: g.id, n: name, cat: g.cat, catName: c ? c.name : g.cat, catOrder: c && c.order != null ? c.order : 99,
        sub: g.sub || null, subName: s ? s.name : null, type: g.type || 'flex', cur: Math.round(wk(g)), base: g.base != null ? g.base : Math.round(wk(g)) };
    }).sort((a, b) => a.catOrder - b.catOrder || a.n.localeCompare(b.n));
  }
  function awakeWeek(TB) {
    const w = hm(TB.setting('wake', '07:00')), b = hm(TB.setting('bed', '22:30'));
    let d = (b == null ? 1350 : b) - (w == null ? 420 : w); if (d <= 0) d += 1440;
    return d * 7;
  }
  // this week as Plans shows it: { week: [dates], days: { date: { rec, meta, plan } } }
  function weekPlans(TB, PL, iso) {
    const week = PL.weekOf(iso), tpls = {}; TB.list('template').forEach(t => { const x = cp(t); delete x.u; tpls[t.id] = x; });
    const recs = TB.list('day'), cal = TB.list('calendar_date');
    const wake = PL.hm(TB.setting('wake', '07:00')), bed = PL.hm(TB.setting('bed', '22:30'));
    const days = {};
    week.forEach(d => {
      const rec = recs.find(r => r.id === d) || null;
      const ctx = { repeats: PL.repeatsOn(d, recs), late: PL.lateRepeats ? PL.lateRepeats(d, rec, recs) : [], cal: cal.filter(e => e.date === d), wake, bed };
      const x = PL.dayPlan(d, rec, tpls, ctx); days[d] = { rec, meta: x.meta, plan: x.plan };
    });
    return { week, days };
  }
  const blockOf = (it) => x => it.sub ? x.sub === it.sub : (x.k === it.cat && !x.sub);
  // "Just this week": each goal's planned minutes this week + the week's unplanned awake time
  function onceCtx(TB, PL, iso, its) {
    const W = weekPlans(TB, PL, iso);
    const planned = it => W.week.reduce((a, d) => a + W.days[d].plan.blocks.filter(x => !x.cal).filter(blockOf(it)).reduce((s, x) => s + (x.dur || 0), 0), 0);
    const unnamed = W.week.reduce((a, d) => a + PL.layoutDay(W.days[d].plan).unplanned, 0);
    return { items: its.map(it => Object.assign({}, it, { cur: planned(it) })), unnamed, W };
  }
  function weeklyCtx(TB, its) {
    const unnamed = awakeWeek(TB) - its.reduce((a, it) => a + it.cur, 0);
    return { items: its, unnamed };
  }

  // ---------- the cost engine (same for Yes-check and Foster) ----------
  // Order of what pays: 1 unnamed time → 2 Max caps (up to 25 %) → 3 flexible goals (up to 20 %, "reduce" ones first)
  // → 4 fixed (never automatic, needs a tick). "Suggest" fills about two thirds; the rest stays open for you.
  // ctx = { items, unnamed, need (per-time minutes), target (goal id or null), scope, every }
  const ORD = { cap: 2, flex: 3, fixed: 4 };
  const item = (ctx, id) => ctx.items.find(g => g.id === id);
  const ordOf = (ctx, l) => l.id === 'un' ? 1 : (ORD[(item(ctx, l.id) || {}).type] || 3);
  const curOf = (ctx, l) => l.id === 'un' ? Math.max(0, ctx.unnamed) : ((item(ctx, l.id) || {}).cur || 0);
  // the most a line can give, in per-time minutes (its weekly amount ÷ how often per week)
  const lineCap = (ctx, l) => { const f = FACTOR(ctx.scope, ctx.every); return Math.max(0, Math.floor(curOf(ctx, l) / f / 15) * 15); };
  const covered = lines => lines.reduce((s, l) => s + l.take, 0);
  function freshLines(ctx) {   // start: nothing taken yet; the free unnamed time + one other idea
    const others = ctx.items.filter(g => g.id !== ctx.target && g.cur > 0);
    const first = others.filter(g => g.type === 'cap').sort((a, b) => b.cur - a.cur)[0] || others.find(g => g.type === 'flex');
    return [{ id: 'un', take: 0 }].concat(first ? [{ id: first.id, take: 0 }] : []);
  }
  function suggest(ctx) {
    const need = ctx.need, f = FACTOR(ctx.scope, ctx.every);
    let left = Math.max(15, r15(need * 0.67)); if (left >= need) left = Math.max(0, need - 15);
    const L = [], take = (id, max) => { const t = Math.max(0, Math.min(left, Math.floor(max / 15) * 15)); L.push({ id, take: t }); left -= t; };
    const un = Math.max(0, ctx.unnamed) / f;
    take('un', Math.min(un - (un % 15), left / 2));                     // unnamed time pays at most half, so a second source shows up
    const others = ctx.items.filter(g => g.id !== ctx.target && g.cur > 0);
    others.filter(g => g.type === 'cap').sort((a, b) => b.cur - a.cur).forEach(g => take(g.id, g.cur * 0.25 / f));
    const flex = others.filter(g => g.type === 'flex');
    flex.sort((a, b) => (dirOf(b.cur, b.base) === 'reduce') - (dirOf(a.cur, a.base) === 'reduce') || b.cur - a.cur);
    flex.forEach(g => take(g.id, g.cur * 0.2 / f));
    return L.filter((l, i) => l.take > 0 || i < 2);
  }
  // set one line; the other lines give way (last line first) so the total never passes what is needed
  function setTake(ctx, lines, i, v) {
    const l = lines[i]; l.take = Math.max(0, Math.min(lineCap(ctx, l), r15(v)));
    let ex = covered(lines) - ctx.need;
    for (let j = lines.length - 1; j >= 0 && ex > 0; j--) { if (j === i) continue; const r = Math.min(lines[j].take, ex); lines[j].take -= r; ex -= r; }
    if (ex > 0) l.take -= ex;
    return lines;
  }
  // drag a bar handle: line i's end moves by dm minutes; its right-hand neighbour j (or the open part) trades
  function dragTrade(ctx, lines, i, j, a0, b0, c0, dm) {
    const A = lines[i], B = j == null ? null : lines[j];
    const hi = B ? Math.min(lineCap(ctx, A) - a0, b0) : Math.min(lineCap(ctx, A) - a0, ctx.need - c0);
    const lo = B ? Math.max(-a0, b0 - lineCap(ctx, B)) : -a0;
    dm = Math.max(lo, Math.min(hi, r15(dm)));
    A.take = a0 + dm; if (B) B.take = b0 - dm;
    return dm;
  }
  const hasFixed = (ctx, lines) => lines.some(l => l.id !== 'un' && l.take > 0 && ordOf(ctx, l) === 4);

  // ---------- plan edits (Just this week + the repeating block of a weekly yes) ----------
  function saveDay(TB, PL, d, x, at) {   // x = { rec, meta, plan } → hand-planned day record
    const m = Object.assign({}, x.meta, { edited: true });
    const rec = PL.toDayRecord(d, m, x.plan, x.rec && x.rec.doneAt != null ? x.rec.doneAt : at);
    return TB.put('day', rec);
  }
  function dayNow(TB, PL, d) {
    const W = weekPlans(TB, PL, d); return W.days[d];
  }
  function addBlock(TB, PL, d, block, at) { const x = dayNow(TB, PL, d); x.plan.blocks.push(block); saveDay(TB, PL, d, x, at); }
  // take `take` minutes this week from the goal's blocks (flexible ones first, biggest first); returns the changes made
  function takeFromPlan(TB, PL, W, it, take, at) {
    const out = [], touched = new Set();
    const cand = [];
    W.week.forEach(d => W.days[d].plan.blocks.forEach((x, bi) => { if (!x.cal && blockOf(it)(x) && x.dur > 0) cand.push({ d, x }); }));
    cand.sort((a, b) => (PL.isFlex(b.x) - PL.isFlex(a.x)) || b.x.dur - a.x.dur);
    let left = take;
    cand.forEach(c => { if (left <= 0) return; const t = Math.min(c.x.dur, left); c.x.dur -= t; left -= t; touched.add(c.d); out.push({ date: c.d, k: c.x.k, sub: c.x.sub || null, d: c.x.d || null, pin: c.x.pin == null ? null : c.x.pin, dm: t }); });
    touched.forEach(d => { W.days[d].plan.blocks = W.days[d].plan.blocks.filter(x => x.cal || x.dur > 0); saveDay(TB, PL, d, W.days[d], at); });
    return out;
  }
  // put plan changes back (sign +1 = give the minutes back = undo; −1 = take them again = redo)
  function replayPlan(TB, PL, changes, sign, at) {
    const byDate = {}; (changes || []).forEach(c => (byDate[c.date] = byDate[c.date] || []).push(c));
    Object.keys(byDate).forEach(d => {
      const x = dayNow(TB, PL, d);
      byDate[d].forEach(c => {
        const b = x.plan.blocks.find(y => !y.cal && y.k === c.k && (y.sub || null) === c.sub && (y.d || null) === c.d) || x.plan.blocks.find(y => !y.cal && y.k === c.k && (y.sub || null) === c.sub);
        if (sign > 0) { if (b) b.dur += c.dm; else x.plan.blocks.push({ k: c.k, d: c.d, sub: c.sub, dur: c.dm, pin: c.pin }); }
        else if (b) b.dur = Math.max(0, b.dur - c.dm);
      });
      x.plan.blocks = x.plan.blocks.filter(y => y.cal || y.dur > 0);
      saveDay(TB, PL, d, x, at);
    });
  }
  // remove every block this change made (the block itself and the copies Plans saved into later days carry `ys`)
  function removeYsBlocks(TB, ys) {
    TB.list('day').forEach(r => {
      if (!Array.isArray(r.blocks) || !r.blocks.some(x => x.ys === ys)) return;
      TB.patch('day', r.id, { blocks: r.blocks.filter(x => x.ys !== ys) });
    });
  }

  // ---------- goals ----------
  function changeGoal(TB, id, dAmt) {
    const g = TB.get('goal', id); if (!g) return false;
    TB.patch('goal', id, { amt: Math.max(0, (g.amt || 0) + dAmt) }); return true;
  }
  function findSub(TB, cat, name) {
    const n = String(name).trim().toLowerCase();
    return TB.list('subcategory').find(s => s.cat === cat && !s.archived && String(s.name).trim().toLowerCase() === n) || null;
  }
  function newSub(TB, cat, name) {
    let id = cat + '_' + (slug(name) || 'new'), k = 2;
    while (TB.list('subcategory', { withDeleted: true }).some(s => s.id === id)) id = cat + '_' + (slug(name) || 'new') + '_' + (k++);
    const order = TB.list('subcategory').filter(s => s.cat === cat).reduce((a, s) => Math.max(a, s.order || 0), 0) + 1;
    return { id, cat, name: String(name).trim(), order };
  }

  // ---------- accept (Yes-check / Foster) ----------
  /* form = { mode: 'yes'|'foster', name, cat, target, amt (per time), scope, every, until, start (date of the block), fromRem }
     lines = [{ id: 'un' | goal id, take (per time) }]. Returns the saved shift. */
  function accept(TB, PL, form, lines, now) {
    now = now || Date.now();
    const once = form.scope === 'once', every = everyOf(form.scope, form.every), until = !once && form.until ? form.until : '';
    const its = items(TB), id = 'ys_' + now.toString(36) + Math.random().toString(36).slice(2, 5);
    const d = eff(form.amt, form.scope, every), rt = rhythmText(form.scope, every);
    const sh = { id, at: now, kind: form.mode === 'foster' ? 'foster' : 'yes', scope: form.scope, every, until, start: form.start || null,
      amt: form.amt, cat: null, name: null, title: '', lines: [], plan: [], rem: null, remSnap: null, undone: false };
    let blockK, blockSub, blockD;
    if (form.mode === 'foster') {
      const g = TB.get('goal', form.target), it = its.find(x => x.id === form.target);
      sh.title = `Grow ${it ? it.n : form.target} by ${fmt(form.amt)} (${rt})`; sh.cat = g.cat; sh.name = it ? it.n : '';
      blockK = g.cat; blockSub = g.sub || null; blockD = it && it.subName ? it.subName : null;
      if (!once) { const a = unitDelta(g, d); changeGoal(TB, g.id, a); sh.lines.push({ goal: g.id, n: sh.name, d, amt: a }); }
      else sh.lines.push({ goal: g.id, n: sh.name, d: form.amt, amt: 0 });
    } else {
      const name = String(form.name).trim(), cat = form.cat;
      sh.title = `Yes to ${name} (${fmt(form.amt)}, ${rt})`; sh.cat = cat; sh.name = name;
      let sub = findSub(TB, cat, name);
      blockK = cat; blockD = name; blockSub = sub ? sub.id : null;
      if (!once) {
        let subRec = null;
        if (!sub) { subRec = newSub(TB, cat, name); sub = TB.put('subcategory', subRec); blockSub = sub.id; }
        const g = TB.list('goal').find(x => x.sub === sub.id && x.amt != null);
        if (g && !subRec) { const a = unitDelta(g, d); changeGoal(TB, g.id, a); sh.lines.push({ goal: g.id, n: name, d, amt: a }); }
        else {
          const rec = { id: 'g_' + sub.id, cat, sub: sub.id, type: 'flex', unit: 'week', amt: d, base: d, fr: 0, session: 0 };
          if (until) Object.assign(rec, { until, mode: 'period', after: 'zero' });
          TB.put('goal', rec);
          sh.lines.push({ goal: rec.id, n: name, d, amt: d, isNew: true, rec: cp(rec), subRec: subRec ? cp(subRec) : null });
        }
      } else sh.lines.push({ goal: null, n: name + ' (block)', d: form.amt, amt: 0, isNew: true });
      if (form.fromRem) {
        const r = TB.get('discovery', form.fromRem);
        if (r) { sh.rem = r.id; sh.remSnap = cp(r); TB.patch('discovery', r.id, { sorted: true, cat }); }
      }
    }
    // the costs
    if (once) {
      const W = weekPlans(TB, PL, form.start || PL.weekOf(new Date(now).toISOString().slice(0, 10))[0]);
      lines.filter(l => l.take > 0).forEach(l => {
        if (l.id === 'un') { sh.lines.push({ goal: 'unnamed', n: 'Unnamed time', d: -l.take, amt: 0 }); return; }
        const it = its.find(x => x.id === l.id); if (!it) return;
        const ch = takeFromPlan(TB, PL, W, it, l.take, now);
        ch.forEach(c => c.goal = it.id); sh.plan = sh.plan.concat(ch);
        sh.lines.push({ goal: it.id, n: it.n, d: -l.take, amt: 0 });
      });
    } else {
      lines.filter(l => l.take > 0).forEach(l => {
        const dd = eff(l.take, form.scope, every);
        if (l.id === 'un') { sh.lines.push({ goal: 'unnamed', n: 'Unnamed time', d: -dd, amt: 0 }); return; }
        const g = TB.get('goal', l.id), it = its.find(x => x.id === l.id); if (!g) return;
        const a = -Math.min(g.amt || 0, unitDelta(g, dd)); changeGoal(TB, g.id, a);
        sh.lines.push({ goal: g.id, n: it ? it.n : g.id, d: -dd, amt: a });
      });
    }
    // the block in Plans: once = on that day; otherwise a block that repeats (the weeks it happens get the full amount)
    if (form.start) {
      const blk = { k: blockK, d: blockD, sub: blockSub, dur: form.amt, pin: null, ys: id };
      if (!once) blk.repeat = Object.assign({}, every, until ? { until } : {});
      addBlock(TB, PL, form.start, blk, now);
      sh.block = { date: form.start };
    }
    return TB.put('shift', sh);
  }

  // ---------- Remembered (discovery) ----------
  const remembered = TB => TB.list('discovery').filter(r => !r.sorted).sort((a, b) => (a.at || 0) - (b.at || 0));
  function addDiscovery(TB, text, src, now) {
    const t = String(text || '').trim(); if (!t) return null;
    return TB.put('discovery', { text: t, src: src || 'Yes-check', at: now || Date.now(), cat: '', sorted: false });
  }
  function drop(TB, remId, now) {
    const r = TB.get('discovery', remId); if (!r) return null;
    TB.remove('discovery', remId);
    return TB.put('shift', { id: 'ys_' + (now || Date.now()).toString(36) + Math.random().toString(36).slice(2, 5), at: now || Date.now(), kind: 'drop',
      title: 'Dropped: ' + r.text, lines: [], plan: [], rem: r.id, remSnap: cp(r), undone: false });
  }
  function sortNoTime(TB, remId, cat, now) {   // "Done, no time for now": a subcategory with a 0 goal
    const r = TB.get('discovery', remId); if (!r || !cat) return null;
    let sub = findSub(TB, cat, r.text), subRec = null;
    if (!sub) { subRec = newSub(TB, cat, r.text); sub = TB.put('subcategory', subRec); }
    let line;
    if (subRec || !TB.list('goal').some(g => g.sub === sub.id)) {
      const rec = { id: 'g_' + sub.id, cat, sub: sub.id, type: 'flex', unit: 'week', amt: 0, base: 0, fr: 0, session: 0 };
      TB.put('goal', rec); line = { goal: rec.id, n: r.text, d: 0, amt: 0, isNew: true, rec: cp(rec), subRec: subRec ? cp(subRec) : null };
    } else line = { goal: null, n: r.text, d: 0, amt: 0 };
    TB.patch('discovery', r.id, { sorted: true, cat });
    return TB.put('shift', { id: 'ys_' + (now || Date.now()).toString(36) + Math.random().toString(36).slice(2, 5), at: now || Date.now(), kind: 'sort', cat,
      title: `Sorted: ${r.text} → ${catName(TB, cat)}`, lines: [line], plan: [], rem: r.id, remSnap: cp(r), undone: false });
  }
  const catName = (TB, id) => { const c = TB.get('category', id); return c ? c.name : id; };

  // ---------- Undo / Redo (one change at a time; later changes to the same goal stay) ----------
  function undoToggle(TB, PL, shiftId, now) {
    const e = TB.get('shift', shiftId); if (!e) return null;
    const undoing = !e.undone, sign = undoing ? -1 : 1;
    if (e.kind === 'drop') {
      if (undoing) { const s = Object.assign({}, e.remSnap); delete s.u; TB.put('discovery', s); } else TB.remove('discovery', e.rem);
    } else {
      e.lines.forEach(l => {
        if (!l.goal || l.goal === 'unnamed') return;
        if (l.isNew && l.rec) {
          if (undoing) { TB.remove('goal', l.goal); if (l.subRec) TB.remove('subcategory', l.subRec.id); }
          else { if (l.subRec) TB.put('subcategory', l.subRec); TB.put('goal', l.rec); }
          return;
        }
        if (l.amt && !e.ended) changeGoal(TB, l.goal, sign * l.amt);
      });
      if (e.plan && e.plan.length) replayPlan(TB, PL, e.plan, undoing ? 1 : -1, now || Date.now());
      if (e.block) {
        if (undoing) removeYsBlocks(TB, e.id);
        else {
          const nm = e.kind === 'foster' ? null : e.name, it = e.kind === 'foster' ? items(TB).find(x => x.id === e.lines[0].goal) : null;
          const sub = e.kind === 'foster' ? (it && it.sub) : ((findSub(TB, e.cat, e.name) || {}).id || null);
          const blk = { k: e.cat, d: e.kind === 'foster' ? (it && it.subName) || null : nm, sub: sub || null, dur: e.amt, pin: null, ys: e.id };
          if (e.scope !== 'once') blk.repeat = Object.assign({}, e.every, e.until ? { until: e.until } : {});
          addBlock(TB, PL, e.block.date, blk, now || Date.now());
        }
      }
      if (e.rem) {
        const r = TB.get('discovery', e.rem);
        if (r) TB.patch('discovery', e.rem, { sorted: !undoing });
        else if (undoing && e.remSnap) { const s = Object.assign({}, e.remSnap, { sorted: false }); delete s.u; TB.put('discovery', s); }
      }
    }
    return TB.patch('shift', e.id, { undone: undoing });
  }

  // ---------- "only until a date": afterwards the goals go back to normal ----------
  // Called when Yes-check or Plans opens. A new thing's own goal ends by itself (its goal has `until`, after: 'zero').
  function expire(TB, today) {
    let n = 0;
    TB.list('shift').forEach(e => {
      if (e.undone || e.ended || !e.until || e.until >= today) return;
      (e.lines || []).forEach(l => { if (l.goal && l.goal !== 'unnamed' && !l.isNew && l.amt) changeGoal(TB, l.goal, -l.amt); });
      TB.patch('shift', e.id, { ended: true }); n++;
    });
    return n;
  }

  // ---------- quick fill = your own earlier yes (newest first, one per name) ----------
  function quickFill(TB, max) {
    const seen = new Set(), out = [];
    TB.list('shift').filter(e => e.kind === 'yes' && !e.undone && e.name).sort((a, b) => b.at - a.at).forEach(e => {
      const k = e.name.toLowerCase(); if (seen.has(k)) return; seen.add(k);
      out.push({ name: e.name, cat: e.cat, amt: e.amt, scope: e.scope, every: e.every });
    });
    return out.slice(0, max || 6);
  }
  const changes = TB => TB.list('shift').sort((a, b) => b.at - a.at);

  const api = { r15, r5, wk, unitDelta, dirOf, fmt, everyOf, FACTOR, eff, rhythmText, items, awakeWeek, weekPlans, onceCtx, weeklyCtx,
    ordOf, lineCap, covered, freshLines, suggest, setTake, dragTrade, hasFixed, accept, remembered, addDiscovery, drop, sortNoTime,
    undoToggle, expire, quickFill, changes };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TBYes = api;
})(typeof self !== 'undefined' ? self : this);
