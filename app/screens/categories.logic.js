/* Time Budget – Categories page logic (step 04t_bar_categories, design 02r C7: mockup\02r_goals_categories\plans.html → vCats,
   renameAct / delAct / moveAct; rules in 02r_NOTES.md "Categories (C7)"). Tests: tests\categories_04t.test.js.

   Activities (subcategory records) are added, renamed, moved and deleted only on the Categories page. ONE list per category:
   goal entries (entry.acts), day-type parts (template.blocks), chain steps (chain.steps) and taps point at an activity by its id
   (sub) and, for old data, by its name (d / detail).
     data = { subs, entries, templates, chains, taps }   (taps = TBData.entries(): { id, cat|tile, sub, detail, start, end })
     rename(data, subId, name)  → name changes everywhere
     remove(data, subId)        → F-062: with tapped time the activity is ARCHIVED (subcategory.archived = true; taps keep their sub id, so
                                  history keeps its name); without tapped time it is deleted. Either way goal time → Unplanned,
                                  parts / steps → "Other". restore(data, subId) brings an archived activity back.
                                  (entry.archived is a different thing: finished goal activities, see plans.logic archiveActs.)
     move(data, subId, to)      → taps, parts and steps follow; its goal time goes back to Unplanned (it leaves its goal entry)
   Each returns { ok, msg?, put: { type: [records] }, del: { type: [ids] }, taps: [{ id, patch }] } (nothing written here). */
(function (root) {
  'use strict';
  const cp = o => JSON.parse(JSON.stringify(o));
  const catOf = t => t.cat || t.tile;
  const sum = acts => (acts || []).reduce((m, a) => m + (a.min || 0), 0);
  const clean = v => String(v || '').replace(/["<>]/g, '').trim().slice(0, 30);
  const empty = () => ({ ok: true, put: {}, del: {}, taps: [] });
  const add = (r, type, rec) => { (r.put[type] = r.put[type] || []).push(rec); };
  const tapIs = (t, s) => !t.deleted && catOf(t) === s.cat && (t.sub ? t.sub === s.id : t.detail === s.name);
  const partIs = (b, s) => (b.k || b.c) === s.cat && (b.sub ? b.sub === s.id : (b.d && b.d === s.name));

  function find(data, subId) { return (data.subs || []).find(s => s.id === subId && !s.deleted && !s.archived) || null; }
  function findAny(data, subId) { return (data.subs || []).find(s => s.id === subId && !s.deleted) || null; }
  function listOf(data, cat) {
    return (data.subs || []).filter(s => s.cat === cat && !s.deleted && !s.archived).sort((a, b) => ((a.order ?? 1e9) - (b.order ?? 1e9)) || String(a.name).localeCompare(b.name));
  }
  // where an activity is used: its goal (entry + minutes), day-type parts, chain steps, tapped minutes (all / since `from` ms)
  function usage(data, subId, from, now) {
    const s = findAny(data, subId); if (!s) return null;
    const e = (data.entries || []).find(x => x.cat === s.cat && (x.acts || []).some(a => a.sub === s.id));
    let parts = 0, steps = 0, tap = 0, week = 0;
    (data.templates || []).forEach(t => (t.blocks || []).forEach(b => { if (partIs(b, s)) parts++; }));
    (data.chains || []).forEach(c => (c.steps || []).forEach(x => { if (partIs(x, s)) steps++; }));
    now = now || Date.now();
    (data.taps || []).forEach(t => { if (!tapIs(t, s)) return; const m = Math.max(0, ((t.end || now) - t.start) / 60000); tap += m; if (from != null && t.start >= from) week += m; });
    return { entry: e || null, min: e ? (e.acts.find(a => a.sub === s.id).min || 0) : 0, parts, steps, tap: Math.round(tap), week: Math.round(week) };
  }
  function nameTaken(data, cat, name, exceptId) {
    const n = name.toLowerCase(); return listOf(data, cat).some(s => s.id !== exceptId && String(s.name).toLowerCase() === n);
  }
  // a part / step list with every use of the activity changed by fn (→ null when nothing changed)
  function mapList(list, s, fn) { let n = 0; const out = (list || []).map(b => { if (!partIs(b, s)) return b; n++; return fn(cp(b)); }); return n ? out : null; }
  function eachHolder(data, s, fn, r) {
    (data.templates || []).forEach(t => { const bl = mapList(t.blocks, s, fn); if (bl) add(r, 'template', Object.assign(cp(t), { blocks: bl })); });
    (data.chains || []).forEach(c => { const st = mapList(c.steps, s, fn); if (st) add(r, 'chain', Object.assign(cp(c), { steps: st })); });
  }
  // the activity leaves its goal entry (its minutes → Unplanned)
  function leaveGoals(data, s, r) {
    (data.entries || []).forEach(e => {
      if (!(e.acts || []).some(a => a.sub === s.id)) return;
      const o = cp(e); o.acts = o.acts.filter(a => a.sub !== s.id); o.goal = sum(o.acts); add(r, 'entry', o);
    });
  }

  function add_(data, cat, name, id) {
    const n = clean(name); if (!n) return { ok: false, msg: '' };
    if (nameTaken(data, cat, n)) return { ok: false, msg: n + ' is there already.' };
    if (archivedOf(data, cat).some(a => String(a.name).toLowerCase() === n.toLowerCase())) return { ok: false, msg: n + ' is in the Archive. Restore it from there.' };
    const r = empty(), order = listOf(data, cat).reduce((m, s) => Math.max(m, (s.order ?? -1) + 1), 0);
    add(r, 'subcategory', { id, cat, name: n, order }); return r;
  }
  function rename(data, subId, name) {
    const s = find(data, subId), n = clean(name); if (!s || !n || n === s.name) return { ok: false, msg: '' };
    if (nameTaken(data, s.cat, n, s.id)) return { ok: false, msg: 'This category has an activity called ' + n + ' already.' };
    const r = empty();
    add(r, 'subcategory', Object.assign(cp(s), { name: n }));
    (data.entries || []).forEach(e => {
      const hit = a => a.sub === s.id;
      if (!(e.acts || []).some(hit) && !(e.archived || []).some(hit)) return;
      const o = cp(e); (o.acts || []).concat(o.archived || []).forEach(a => { if (a.sub === s.id) a.d = n; }); add(r, 'entry', o);
    });
    eachHolder(data, s, b => Object.assign(b, { d: n, sub: b.sub || s.id }), r);
    (data.taps || []).forEach(t => { if (tapIs(t, s) && !t.sub && t.detail === s.name) r.taps.push({ id: t.id, patch: { detail: n } }); });
    return r;
  }
  // F-062: tapped time stays attributed to the activity, which is archived (not deleted); its untapped plan / goal time goes to Unplanned
  function remove(data, subId) {
    const s = find(data, subId); if (!s) return { ok: false, msg: '' };
    const r = empty(), tapped = usage(data, subId).tap > 0;
    if (tapped) add(r, 'subcategory', Object.assign(cp(s), { archived: true }));
    else (r.del.subcategory = r.del.subcategory || []).push(s.id);
    leaveGoals(data, s, r);
    eachHolder(data, s, b => Object.assign(b, { sub: null, d: null }), r);   // "Other" = no activity
    if (!tapped) (data.taps || []).forEach(t => { if (tapIs(t, s)) r.taps.push({ id: t.id, patch: { sub: null, detail: null } }); });   // (no live taps: only stale refs)
    r.archived = tapped;
    return r;
  }
  function archivedOf(data, cat) {
    return (data.subs || []).filter(s => s.archived && !s.deleted && (!cat || s.cat === cat)).sort((a, b) => String(a.name).localeCompare(b.name));
  }
  function restore(data, subId) {
    const s = findAny(data, subId); if (!s || !s.archived) return { ok: false, msg: '' };
    if (nameTaken(data, s.cat, s.name)) return { ok: false, msg: 'This category has an activity called ' + s.name + ' already. Rename that one first.' };
    const r = empty(), o = cp(s); delete o.archived;
    o.order = listOf(data, s.cat).reduce((m, x) => Math.max(m, (x.order ?? -1) + 1), 0);
    add(r, 'subcategory', o); return r;
  }
  function move(data, subId, to) {
    const s = find(data, subId); if (!s || !to || to === s.cat) return { ok: false, msg: '' };
    if (nameTaken(data, to, s.name)) return { ok: false, msg: 'exists' };
    const r = empty();
    const order = listOf(data, to).reduce((m, x) => Math.max(m, (x.order ?? -1) + 1), 0);
    add(r, 'subcategory', Object.assign(cp(s), { cat: to, order }));
    leaveGoals(data, s, r);
    eachHolder(data, s, b => { b.k = to; if (b.c) b.c = to; b.sub = s.id; b.d = s.name; return b; }, r);
    (data.taps || []).forEach(t => { if (!tapIs(t, s)) return; const p = { cat: to, sub: s.id }; if (t.tile) p.tile = to; r.taps.push({ id: t.id, patch: p }); });
    return r;
  }

  // F-028 (round 3): goal type of an activity = the `gt.type` kept on its goal-entry activity (same field Plans → Goals uses)
  const TYPES = ['open', 'once', 'regular', 'custom', 'fixed'];
  function typeOf(data, subId) {
    const e = (data.entries || []).find(x => (x.acts || []).some(a => a.sub === subId)); if (!e) return 'open';
    const a = e.acts.find(x => x.sub === subId); return (a.gt && a.gt.type) || (a.until ? 'once' : 'regular');
  }
  // no goal entry holds the activity yet → it joins the category's first goal entry with 0 min (stays "Unplanned"-neutral); no entry in the category → not ok
  function setType(data, subId, type) {
    const s = find(data, subId); if (!s || TYPES.indexOf(type) < 0) return { ok: false, msg: '' };
    let e = (data.entries || []).find(x => (x.acts || []).some(a => a.sub === s.id));
    if (!e) e = (data.entries || []).filter(x => x.cat === s.cat).sort((a, b) => (a.order ?? 99) - (b.order ?? 99))[0];
    if (!e) return { ok: false, msg: 'Give ' + s.name + ' goal time in Goals first.' };
    const o = cp(e); o.acts = o.acts || [];
    let a = o.acts.find(x => x.sub === s.id);
    if (!a) { a = { sub: s.id, d: s.name, min: 0 }; o.acts.push(a); }
    if (typeOf(data, s.id) === type && a.gt) return { ok: false, msg: '' };
    a.gt = Object.assign({}, a.gt || {}, { type });
    const r = empty(); add(r, 'entry', o); return r;
  }

  // v0.11 (F-058): "Time per week" of an activity = the SAME save as Plans → Goals (PE.setActivity: 15-min steps, pool / Unplanned rules).
  //   req = { v } (typed minutes, already rounded by actFromBoxes) or { dir: -1 | +1 } (− / +: one 15-min step from now)
  //   env = { PE, week, tapped, mode } (the engine's planning week, tapped time by entry, slider mode). No goal entry holds the activity yet
  //   → it joins the category's first goal entry with 0 min (like setType). Returns { ok, put: { entry: [..] }, msg?, min, want }.
  const plansLogic = () => (typeof module !== 'undefined' && module.exports) ? require('./plans.logic.js') : root.TBPlansLogic;
  function setTime(data, subId, req, env) {
    const s = find(data, subId), PLG = plansLogic(), PE = env && env.PE;
    if (!s || !PE || !PLG) return { ok: false, msg: '' };
    let e = (data.entries || []).find(x => (x.acts || []).some(a => a.sub === s.id));
    if (!e) e = (data.entries || []).filter(x => x.cat === s.cat).sort((a, b) => (a.order ?? 99) - (b.order ?? 99))[0];
    if (!e) return { ok: false, msg: 'Give ' + s.name + ' goal time in Goals first.' };
    const cur = (e.acts || []).find(x => x.sub === s.id), now = cur ? cur.min || 0 : 0;
    if (cur && cur.lock) return { ok: false, msg: 'Locked: unlock it first.' };
    const want = req.v != null ? req.v : (req.perDay ? PLG.actStepDay(now, req.dir) : PLG.actStep(now, req.dir));
    const es = cp(data.entries || []);
    if (!cur) { const o = es.find(x => x.id === e.id); o.acts = o.acts || []; o.acts.push({ sub: s.id, d: s.name, min: 0 }); }
    const r = PE.setActivity(es, e.id, s.id, want, { mode: env.mode, tapped: env.tapped || {}, floor: env.week ? PE.floorOf(env.week, e.id) : 0, step: req.perDay ? 5 : 15 });
    const ne = r.entries.find(x => x.id === e.id), na = ne.acts.find(x => x.sub === s.id);
    let msg = '';
    if (na.min !== want && want > now) msg = "Can't go higher: the other activities have no free time left (it is tapped or locked). Raise the goal with + instead.";
    else if (na.min !== want && want < now) msg = "Can't go lower: tapped time or locked parts hold it.";
    if (na.min === now && cur) return { ok: false, msg, min: now, want };
    const r2 = empty(); add(r2, 'entry', ne); r2.msg = msg; r2.min = na.min; r2.want = want; return r2;
  }

  const api = { setTime, usage, listOf, find, add: add_, rename, remove, restore, archivedOf, move, nameTaken, setType, typeOf, TYPES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TBCatsLogic = api;
})(typeof self !== 'undefined' ? self : this);
