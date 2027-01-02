/* Time Budget – starting data + small shared helpers for every real screen (step 04h_full_build, 2026-11-26).
   Load after store.js:   <script src="../data/store.js"></script><script src="../data/defaults.js"></script>   → window.TBDefaults

   TBDefaults.ensure(TBData)   writes the starting set ONCE per type when that type has no records at all (not even deleted ones):
       category (8 + stuck + sleep) · subcategory (own ids, deterministic) · entry (Musts / Needs / Wants, 04q1)
       · goal (derived from the entries for the old screens) · chain (timed) · template (day types) · model (data version)
     04q1: data from the old plans model is converted silently to the baseline (Decision 2026-12-02 "No data brakes").
     Seeded records get u = 1 (very old), so on sync ANY real change on another device wins over a fresh seed,
     and two devices that seed on their own write identical records (same ids) → no duplicates.
   TBDefaults.subId(cat, name)  the deterministic id of a starting subcategory ('a09_client_work').
   TBDefaults.CAT_ORDER, TINT    main category order + colours (= the timer's).
   TBDefaults.dayKey(ms)         the app's day 'YYYY-MM-DD' (day runs 04:00 → 04:00, like timer.html ldKey).
   TBDefaults.wk(goal)           a goal's minutes per week.
   TBDefaults.go(key, hash)      open another screen inside the app frame (Tap, Plans, Categories, Goals, …).
   Field lists: app\DATA_MODEL.md §4. Additive only. */
(function (root) {
  'use strict';
  const CAT_ORDER = ['a09', 'a08', 'a05', 'a06', 'a01', 'a02', 'a04', 'a03'];
  const TINT = { a09: '#7E9BB6', a08: '#4FA3A0', a05: '#C9A98A', a06: '#E0A25A', a01: '#C77FA3', a02: '#D88A72', a04: '#9C88CC', a03: '#E0B45F', sleep: '#5B5FA8', stuck: '#A7A09A' };
  const CAT_NAME = { a09: 'Work', a08: 'Commute', a05: 'Chores', a06: 'Food', a01: 'Family', a02: 'Friends', a04: 'Hobby', a03: 'Self Care', stuck: 'Stuck', sleep: 'Sleep' };

  const slug = s => String(s).toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const subId = (cat, name) => cat + '_' + slug(name);

  // [name, type, unit, amount (min per unit), friction min, extra]  – amounts from Categories v3 (02b), all start as "keep" (base = amount)
  const SUBS = {
    a09: [['Client work', 'flex', 'week', 720, 10], ['Production', 'flex', 'week', 300, 15], ['Emails & calls', 'cap', 'week', 300], ['Problem solving', 'cap', 'week', 180],
      ['Bureaucracy', 'cap', 'week', 120], ['Car repairs', 'flex', 'month', 120]],
    a08: [['Picking up kids', 'fixed', 'week', 240], ['Drive to friends', 'cap', 'week', 180], ['Drive to family', 'flex', 'month', 240], ['Appointments', 'flex', 'week', 60]],
    a05: [['Cleaning, dishes', 'flex', 'day', 30], ['Laundry', 'flex', 'week', 180], ['Admin & paperwork', 'cap', 'week', 120], ['Shopping', 'flex', 'week', 180],
      ['Repairs', 'flex', 'month', 120, 20], ['Maintenance', 'flex', 'month', 120],
      ['Body care', 'flex', 'day', 60, 0, { isSelfCare: true, kids: [{ n: 'Hygiene', on: true, min: 25 }, { n: 'Health appointment', on: true, min: 6 }, { n: 'Toilet time', on: true, min: 45 }] }]],
    a06: [['Coffee / breakfast', 'flex', 'day', 20], ['Lunch break', 'flex', 'day', 30], ['Dinner', 'flex', 'day', 30], ['Cooking', 'flex', 'day', 30]],
    a01: [['Watching TV', 'flex', 'week', 240], ['Kids', 'flex', 'week', 300], ['Partner', 'flex', 'week', 180], ['Outing', 'flex', 'month', 480]],
    a02: [['Meeting', 'flex', 'week', 180], ['Call', 'flex', 'week', 60], ['Helping out', 'flex', 'month', 180], ['Party', 'cap', 'month', 360]],
    a04: [['Making music', 'flex', 'week', 120, 20], ['Synths', 'flex', 'week', 180, 20], ['Problem solving', 'cap', 'week', 120]],
    a03: [['TV', 'cap', 'week', 240], ['Games', 'cap', 'week', 180], ['Sofa', 'flex', 'week', 90], ['Walk', 'flex', 'week', 180],
      ['Calming down after a meltdown', 'flex', 'week', 30, 0, { note: 'only when it happens' }]]
  };
  const wk = g => g.unit === 'day' ? g.amt * 7 : g.unit === 'month' ? g.amt * 7 / 30.4 : g.amt;

  // 04q1: activities the new baseline adds to a tile's list (rule 16: one list per tile)
  const EXTRA_SUBS = { a08: ['School run'] };

  // 04q1 baseline (02q v4/v5, Decision 2026-12-02): timed chains; par = "∥ same time" (the group's first step stores the total, a par step its own part of it)
  // c = the same tile under its old name: older readers (Categories, missed.js chainNext) still read it
  const st = (k, d, dur, par) => Object.assign({ k, c: k, sub: subId(k, d), d, dur }, par ? { par: true } : {});
  const CHAINS = [
    { id: 'chain_dinner', name: 'Dinner', order: 0, steps: [st('a06', 'Cooking', 30), st('a06', 'Dinner', 30), st('a05', 'Cleaning, dishes', 10)] },
    { id: 'chain_breakfast_dishes', name: 'Breakfast + dishes', order: 1, steps: [st('a06', 'Coffee / breakfast', 15), st('a05', 'Cleaning, dishes', 5, true)] },
    { id: 'chain_morning_walk', name: 'Morning walk', order: 2, steps: [st('a03', 'Walk', 20), st('a06', 'Coffee / breakfast', 20)] }
  ];

  // 04q1 baseline goal entries: Musts / Needs / Wants; acts = activities with minutes per week (goal = their sum)
  const act = (k, d, min) => ({ sub: subId(k, d), d, min });
  const ENTRIES = [
    { id: 'e_work', cat: 'a09', kind: 'must', order: 0, acts: [act('a09', 'Client work', 1830), act('a09', 'Emails & calls', 360), act('a09', 'Problem solving', 210)] },   // 40 h = 8 h × 5 (Decision 2026-12-03)
    { id: 'e_food', cat: 'a06', kind: 'need', order: 0, rule: { hours: 8, by: 1440 }, acts: [act('a06', 'Dinner', 345), act('a06', 'Coffee / breakfast', 245)] },
    // school run: irregular (2–3× a week, 40 min) → a Need, not a Must (Musts = fixed times in the frame) · Decision 2026-12-03
    { id: 'e_commute', cat: 'a08', kind: 'need', order: 1, acts: [act('a08', 'School run', 120)] },
    { id: 'e_chores', cat: 'a05', kind: 'need', order: 2, rule: { days: 2 }, acts: [act('a05', 'Cleaning, dishes', 180), act('a05', 'Laundry', 90), act('a05', 'Shopping', 90)] },
    { id: 'e_family', cat: 'a01', kind: 'need', order: 3, acts: [act('a01', 'Kids', 240), act('a01', 'Partner', 180)] },
    { id: 'e_friends_need', cat: 'a02', kind: 'need', order: 4, rule: { days: 7 }, acts: [act('a02', 'Meeting', 120)] },
    { id: 'e_hobby', cat: 'a04', kind: 'want', order: 0, acts: [act('a04', 'Making music', 270), act('a04', 'Synths', 120), act('a04', 'Problem solving', 90)] },
    { id: 'e_selfcare', cat: 'a03', kind: 'want', order: 1, acts: [act('a03', 'Sofa', 240), act('a03', 'TV', 180), act('a03', 'Walk', 180)] },
    { id: 'e_friends_want', cat: 'a02', kind: 'want', order: 2, acts: [act('a02', 'Call', 180), act('a02', 'Helping out', 60)] }
  ];
  ENTRIES.forEach(e => { e.goal = e.acts.reduce((s, a) => s + a.min, 0); });

  // old screens (Overviews, Rewards, Check-in, Yes-check) still read `goal` records: one weekly goal per entry activity.
  // 04q3 calls this again after changing entries; 04q7 moves those screens to entries.
  function legacyGoals(entries) {
    const out = {};
    (entries || []).forEach(e => (e.acts || []).forEach(a => {
      const id = 'g_' + a.sub;
      out[id] = { id, cat: e.cat, sub: a.sub, type: e.kind === 'must' ? 'fixed' : 'flex', unit: 'week', amt: a.min, base: a.min, fr: 0, session: 0, kind: e.kind, entry: e.id };
    }));
    return out;
  }

  /* day types = 04q1 baseline (02q v4/v5 + rules 9, 10, 14). Field list: app\data\plan_engine.js header.
     locked part: dur = minimum length, lock { from, to } = range (earliest start, latest end), no start time.
     Work: length + range come from Settings (workmin / workfrom / workto); dur 480 is only the fallback for old screens.
     No work commute (the user works from home, Decision 2026-12-03); the engine still supports glue for a later work-commute default. */
  function templates() {
    const b = (k, d, dur, f = {}) => Object.assign({ k, d, sub: d ? subId(k, d) : null, dur, pin: null }, f);
    const L = (k, d, dur, from, to, f = {}) => b(k, d, dur, Object.assign({ lock: { from, to } }, f));
    const WORK = () => b('a09', null, 480, { lock: {}, work: true });
    return {
      work: { kind: 'base', name: 'Workday', color: '#6E8CA8', icon: 'a09', wake: 420, bed: 1350, blocks: [L('a06', 'Coffee / breakfast', 25, 495, 540), WORK(), L('a06', 'Dinner', 45, 1140, 1260)] },
      weekend: { kind: 'base', name: 'Weekend', color: '#B77393', icon: 'a03', wake: 510, bed: 1410, blocks: [L('a06', 'Coffee / breakfast', 60, 600, 720), L('a06', 'Dinner', 60, 1140, 1290)] },
      home: { kind: 'base', name: 'Home office', color: '#4FA3A0', icon: 'a09', wake: 450, bed: 1350, blocks: [L('a06', 'Coffee / breakfast', 25, 495, 540), WORK(), L('a06', 'Dinner', 45, 1140, 1260)] },
      holiday: { kind: 'base', name: 'Holiday', color: '#6F9A5C', icon: 'a04', wake: 540, bed: 1410, blocks: [L('a06', 'Coffee / breakfast', 60, 630, 720), L('a06', 'Dinner', 60, 1170, 1290)] },
      sick: { kind: 'base', name: 'Sick day', color: '#8A77BC', icon: 'a03', wake: 540, bed: 1320, blocks: [L('a06', 'Coffee / breakfast', 30, 600, 690), b('a03', 'Sofa', 240), b('a01', 'Partner', 120), L('a06', 'Dinner', 45, 1110, 1230)] }
    };
  }

  // 04q1: plans data model version. Older saved data is converted (= reset to the baseline) silently (Decision 2026-12-02).
  const MODEL = 3;   // 3 = 04q1 defaults after the user's answers (2026-12-03)
  // record types that belong to the old plans model; conversion replaces them with the baseline
  const PLAN_TYPES = ['template', 'chain', 'goal', 'entry', 'subcategory', 'day', 'plan_undo', 'shift', 'discovery', 'week'];

  function starting() {
    const out = { category: {}, subcategory: {}, goal: {}, entry: {}, chain: {}, template: {}, model: {} };
    CAT_ORDER.forEach((c, i) => { out.category[c] = { id: c, name: CAT_NAME[c], order: i, colour: TINT[c] }; });
    out.category.stuck = { id: 'stuck', name: 'Stuck', order: 90, colour: TINT.stuck, locked: true };
    out.category.sleep = { id: 'sleep', name: 'Sleep', order: 91, colour: TINT.sleep, locked: true };
    // one activity list per tile: the tile's defaults (SUBS names; their old amounts are no longer used) + the baseline's extras
    CAT_ORDER.forEach(c => {
      const names = SUBS[c].map(r => r[0]).concat(EXTRA_SUBS[c] || []);
      names.forEach((n, i) => {
        const id = subId(c, n), ex = (SUBS[c].find(r => r[0] === n) || [])[5] || {};
        const sub = { id, cat: c, name: n, order: i };
        if (ex.isSelfCare) sub.isSelfCare = true;
        if (ex.kids) sub.kids = ex.kids;
        if (ex.note) sub.note = ex.note;
        out.subcategory[id] = sub;
      });
    });
    ENTRIES.forEach(e => { out.entry[e.id] = JSON.parse(JSON.stringify(e)); });
    out.goal = legacyGoals(ENTRIES);
    CHAINS.forEach(ch => { out.chain[ch.id] = JSON.parse(JSON.stringify(ch)); });
    const T = templates(); Object.keys(T).forEach(id => { out.template[id] = Object.assign({ id }, T[id]); });
    out.model.plans = { id: 'plans', v: MODEL };
    return out;
  }

  // old plans data on this device? (no model mark, an older mark, or a goal record from before entries)
  function needsConversion(all) {
    const m = all.model && all.model.plans;
    if (!m || m.deleted || (m.v || 0) < MODEL) return Object.keys(all).some(t => PLAN_TYPES.includes(t) && Object.keys(all[t] || {}).length);
    return Object.values(all.goal || {}).some(g => g && !g.deleted && !g.entry);
  }

  /* seeds a type only when it has never had a record on this device; u = 1 so real edits always win in a merge.
     04q1: old plans data is converted silently: every old record of PLAN_TYPES gets a tombstone and the baseline is written,
     all with u = now (so a merge can't bring the old records back). Taps, categories, settings and calendar dates stay. */
  function ensure(store, ls) {
    ls = ls || root.localStorage;
    let all; try { all = JSON.parse(ls.getItem(store.RKEY)) || {}; } catch (e) { all = {}; }
    const s = starting(); let wrote = false;
    if (needsConversion(all)) {
      const now = Date.now();
      PLAN_TYPES.forEach(type => {
        const t = all[type] || {};
        Object.keys(t).forEach(id => { t[id] = { id, u: now, deleted: true }; });
        Object.keys(s[type] || {}).forEach(id => { t[id] = Object.assign({}, s[type][id], { u: now }); });
        all[type] = t;
      });
      all.model = Object.assign({}, all.model, { plans: Object.assign({}, s.model.plans, { u: now }) });
      try { ls.removeItem('sam10.timeBudget.local.plansDraft'); } catch (e) { /* no draft */ }
      wrote = true;
    }
    Object.keys(s).forEach(type => {
      if (all[type] && Object.keys(all[type]).length) return;
      all[type] = {};
      Object.keys(s[type]).forEach(id => { all[type][id] = Object.assign({}, s[type][id], { u: 1 }); });
      wrote = true;
    });
    // v0.12.001 F-106: from which week on goals are kept per week (written once)
    if (!(all.model && all.model.goalweeks)) {
      const k = dayKey(), d = new Date(k + 'T12:00');
      d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
      all.model = Object.assign({}, all.model, { goalweeks: { id: 'goalweeks', from: isoOf(d), u: 1 } });
      wrote = true;
    }
    if (wrote) { ls.setItem(store.RKEY, JSON.stringify(all)); try { root.dispatchEvent(new root.CustomEvent('tb-data', { detail: 'records' })); } catch (e) { /* node */ } }
    return wrote;
  }

  const pad = n => String(n).padStart(2, '0');
  const isoOf = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  function dayKey(ms) { const d = new Date(ms == null ? Date.now() : ms); if (d.getHours() < 4) d.setDate(d.getDate() - 1); return isoOf(d); }
  function go(key, hash) { try { root.parent.postMessage({ tbPush: key, hash: hash || '' }, '*'); } catch (e) { /* not in the frame */ } }

  // 04m (feedback row 14): THE ONE SWITCH for free themes.
  //   true  = testing: every finished theme is free (no unlocking needed).
  //   false = normal: only START_THEMES are free; the others unlock on Rewards.
  // Lino is not in READY_THEMES yet (8 of 10 tiles, "coming later" in Settings).
  const ALL_THEMES_FREE = true;
  const READY_THEMES = ['felt', 'chalk', 'riso'];
  const START_THEMES = ['felt'];             // later maybe 3 start themes, e.g. ['felt', 'chalk', 'riso']
  const freeThemes = () => (ALL_THEMES_FREE ? READY_THEMES : START_THEMES).slice();

  // v0.13.003 F-132: THE ONE SWITCH for testing the rewards (app/data/reward_store.js).
  //   true  = testing: points, unlocks, treats and guesses live in a test store and start fresh at every app restart
  //           (1000 points; only check-ins closed since then count). The real reward records stay untouched.
  //   false = normal: the real reward records, kept and synced.
  const REWARDS_TEST = true;

  const api = { REWARDS_TEST, ALL_THEMES_FREE, READY_THEMES, START_THEMES, freeThemes, CAT_ORDER, TINT, CAT_NAME, SUBS, EXTRA_SUBS, ENTRIES, CHAINS, MODEL, PLAN_TYPES, subId, slug, wk, legacyGoals, starting, ensure, dayKey, isoOf, go };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TBDefaults = api;
})(typeof self !== 'undefined' ? self : this);
