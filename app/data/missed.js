/* Time Budget – missed-tap rules (step 04k, 2026-11-30; design = mockup\02m_gaps\gaps.html v7).
   Pure functions, no DOM, no storage. Used by timer.html and screens/checkin.html; tested by tests/unplanned.test.js.
   Browser: window.TBMissed · Node: module.exports.

   The one idea: when a tile should have ended and nobody tapped, it ends and UNPLANNED TIME takes over.
   Unplanned time = a normal entry: tile "stuck" + src "unplanned". A Stuck you tapped yourself has no such src.
   Nothing new in storage: same key, same entry shape. Extra (optional) entry fields:
     autoAt   = the moment the app made this entry on its own (unplanned time, or an autopilot switch). It is also its `u`
                stamp, so anything you do later wins when two devices are merged (sync/merge.js).
     autoFrom = id of the entry it took over from (04j field).
     stillAt  = you answered "Still <tile>" (or "Still asleep") at this moment → it may run another 4 h. On the tap's first entry.
     overFrom = when that tile should have ended; the red overtime counts from here. On the tap's first entry.
     longOk   = "keep it" on an old very long entry.

   env (built by the caller): { dayKey(ms) → 'YYYY-MM-DD' (app day, starts 04:00),
                                day(key)   → { wake: ms, bed: ms, slots: [{ k, d, from, to }] } } */
(function (root) {
  'use strict';
  const MIN = 60000, HOUR = 3600000;
  const NOPLAN_MS = 4 * HOUR;          // no planned end: any tile runs over after 4 h
  const AUTO_AWAKE_MS = 8 * HOUR;      // autopilot gives up after 8 h awake without a tap of yours
  const NEAR_MS = 30 * MIN;            // a tap up to 30 min before a planned block belongs to it
  const LEFT_MS = 10 * MIN;            // ... and needs at least 10 min of it left
  const NAP_MS = 14 * HOUR;            // Sleep tapped more than 14 h before the next wake time = a nap

  const addDays = (key, n) => { const [y, m, d] = key.split('-').map(Number), x = new Date(y, m - 1, d + n, 12); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
  const tapFirst = (entries, e) => entries.find(x => x.tap === e.tap) || e;
  const isUnplanned = e => !!e && e.tile === 'stuck' && e.src === 'unplanned';
  const isAutoMade = e => !!e && !!e.autoFrom && (e.src === 'unplanned' || e.src === 'auto');
  const isAutopilot = e => !!e && e.src === 'auto' && !!e.autoFrom && !e.approved && !e.edited;
  const running = entries => { const e = entries[entries.length - 1]; return e && e.end == null ? e : null; };

  /* ---------- the day plan ---------- */
  // Same-tile blocks that touch count as one block (a pinned block can split Work in two).
  function joinSlots(slots) {
    const out = [];
    slots.slice().sort((a, b) => a.from - b.from).forEach(s => {
      const p = out[out.length - 1];
      if (p && p.k === s.k && s.from - p.to <= MIN && (p.d || null) === (s.d || null)) p.to = Math.max(p.to, s.to);
      else out.push({ k: s.k, d: s.d || null, from: s.from, to: s.to });
    });
    return out;
  }
  // The planned end of the same-tile run that starts with slot i (details may change, the tile does not).
  function runEnd(slots, i) {
    let to = slots[i].to;
    for (let j = i + 1; j < slots.length && slots[j].k === slots[i].k && slots[j].from - to <= MIN; j++) to = Math.max(to, slots[j].to);
    return to;
  }
  // Planned minutes for a tile started at t, or null when the plan has no such block here (then the 4 h rule applies).
  function planPmin(env, tile, t) {
    const slots = joinSlots(env.day(env.dayKey(t)).slots);
    let best = null;
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i]; if (s.k !== tile) continue;
      const to = runEnd(slots, i);
      if (s.from - NEAR_MS <= t && to - t >= LEFT_MS) { best = to; break; }
    }
    return best == null ? null : Math.round((best - t) / MIN);
  }
  // The first wake time after t.
  function wakeAfter(env, t) {
    const k = env.dayKey(t);
    for (let i = 0; i < 3; i++) { const w = env.day(addDays(k, i)).wake; if (w > t) return w; }
    return t + NOPLAN_MS;
  }
  // Plan + nights as one list between a and b: [{k, d, from, to}] (k null = nothing planned). Nights are Sleep.
  function timeline(env, a, b) {
    const raw = [];
    let k = addDays(env.dayKey(a), -1);
    for (let i = 0; i < 40; i++, k = addDays(k, 1)) {
      const day = env.day(k), next = env.day(addDays(k, 1));
      const slots = joinSlots(day.slots);
      slots.forEach(s => raw.push({ k: s.k, d: s.d, from: s.from, to: Math.min(s.to, next.wake) }));
      if (slots.length && next.slots.length) {                       // a planned day followed by a planned day: the night between is Sleep
        const lastEnd = Math.max(day.bed, ...slots.map(s => s.to));
        if (lastEnd < next.wake) raw.push({ k: 'sleep', d: null, from: Math.min(day.bed, lastEnd), to: next.wake });
      }
      if (day.wake > b) break;
    }
    raw.sort((x, y) => x.from - y.from);
    const out = [];
    let cur = a;
    raw.forEach(s => {
      const from = Math.max(s.from, cur), to = Math.min(s.to, b);
      if (to <= from) return;
      if (from - cur >= MIN) out.push({ k: null, d: null, from: cur, to: from, planFrom: cur, planTo: from });
      else if (out.length) out[out.length - 1].to = from;
      out.push({ k: s.k, d: s.d, from: from - cur < MIN ? cur : from, to, planFrom: s.from, planTo: s.to });
      cur = to;
    });
    if (b - cur >= MIN) out.push({ k: null, d: null, from: cur, to: b, planFrom: cur, planTo: b });
    else if (out.length) out[out.length - 1].to = b;
    return out;
  }
  const planAt = (env, t) => timeline(env, t, t + MIN)[0] || { k: null };
  function awakeBetween(env, a, b) {
    let n = 0, k = addDays(env.dayKey(a), -1);
    for (let i = 0; i < 40; i++, k = addDays(k, 1)) {
      const d = env.day(k);
      n += Math.max(0, Math.min(b, d.bed) - Math.max(a, d.wake));
      if (d.wake > b) break;
    }
    return n;
  }

  /* ---------- when should the running tile have ended? ---------- */
  function dueAt(entries, e, env) {
    if (!e || isUnplanned(e)) return null;
    const f = tapFirst(entries, e);
    let due;
    if (f.stillAt) due = f.stillAt + NOPLAN_MS;
    else if (e.tile === 'sleep' && env.sleepDue && env.sleepDue(f.start) != null) due = env.sleepDue(f.start);   // 04o: no planned wake-up = top of the sleep range
    else if (e.tile === 'sleep') { const w = wakeAfter(env, f.start); due = w - f.start > NAP_MS ? f.start + NOPLAN_MS : w; }
    else if (e.tile !== 'stuck' && f.pmin) due = f.start + f.pmin * MIN;
    else due = f.start + NOPLAN_MS;
    if (f.okOver && !f.stillAt) due = Math.max(due, f.start + NOPLAN_MS);     // 04j "Continue"
    return Math.max(due, e.start);
  }

  /* ---------- changing entries ---------- */
  function markDeleted(data, ids, at) {
    if (!ids.length) return;
    data.del = Object.assign({}, data.del || {});
    ids.forEach(id => { data.del[id] = at; });
    data.entries = data.entries.filter(e => !ids.includes(e.id));
  }
  const sortEntries = data => data.entries.sort((a, b) => a.start - b.start);

  // End `prev` at `from` and start unplanned time there. at = the logical moment it happened (becomes `u`).
  function makeUnplanned(data, prev, from, at, stamps) {
    let id = 'un_' + (prev ? prev.id : 'x') + '_' + from;
    if (data.entries.some(e => e.id === id) || (data.del && data.del[id])) id += '_' + at;
    if (prev && (prev.end == null || prev.end > from)) { prev.end = Math.max(from, prev.start); stamps[prev.id] = at; }
    const e = { id, tile: 'stuck', detail: null, start: from, end: null, tap: id, approved: false, src: 'unplanned', autoAt: at };
    if (prev) e.autoFrom = prev.id;
    data.entries.push(e); stamps[id] = at;
    return e;
  }

  // The autopilot entries at the end of the list (the app's own guesses nobody confirmed).
  function autoChain(entries) {
    let i = entries.length;
    while (i > 0 && isAutopilot(entries[i - 1])) i--;
    return entries.slice(i);
  }

  // Everything the app did on its own since your last tap, if the autopilot was part of it.
  function autoBlock(entries) {
    let i = entries.length;
    while (i > 0) { const e = entries[i - 1]; if (isAutopilot(e) || (isUnplanned(e) && e.autoAt && !e.approved && !e.edited)) i--; else break; }
    const list = entries.slice(i), first = list.findIndex(isAutopilot);
    return first < 0 ? [] : list.slice(first);
  }

  /* One catch-up pass for the running tile. o = { env, grace (ms), autopilot (bool), now }
     → null (nothing to do) or { stamps: {entryId: u}, at: the first moment something happened, switched: entry } */
  function catchUp(data, o) {
    const stamps = {}; let first = null, last = null;
    for (let i = 0; i < 40; i++) {
      const r = running(data.entries); if (!r) break;
      const chain = autoBlock(data.entries);
      const due = dueAt(data.entries, r, o.env);
      // autopilot gives up: 8 h awake since its first switch → everything from there on is unplanned
      if (o.autopilot && chain.length && awakeBetween(o.env, chain[0].start, Math.min(o.now, due == null ? o.now : due + o.grace)) >= AUTO_AWAKE_MS) {
        const from = chain[0].start, at = Math.min(o.now, chain[chain.length - 1].autoAt || o.now) + 1;
        const prev = data.entries[data.entries.indexOf(chain[0]) - 1] || null;
        markDeleted(data, chain.map(e => e.id), at);
        last = makeUnplanned(data, prev, from, at, stamps);
        if (prev) { prev.end = from; stamps[prev.id] = at; }
        if (first == null) first = at;
        break;
      }
      if (due == null) break;
      const at = due + o.grace;
      if (o.now < at) break;
      const seg = o.autopilot ? planAt(o.env, due + MIN) : null;
      if (seg && seg.k && !(seg.k === r.tile && r.tile === 'sleep')) {
        const id = 'ap_' + r.id + '_' + due;
        r.end = Math.max(due, r.start); stamps[r.id] = at;
        const e = { id, tile: seg.k, detail: seg.d || null, start: r.end, end: null, tap: id, approved: false, src: 'auto', autoFrom: r.id, autoAt: at };
        if (seg.k !== 'sleep') e.pmin = Math.max(1, Math.round((Math.max(seg.planTo, r.end + MIN) - r.end) / MIN));
        data.entries.push(e); stamps[id] = at; last = e;
      } else last = makeUnplanned(data, r, due, at, stamps);
      if (first == null) first = at;
      sortEntries(data);
    }
    return first == null ? null : { stamps, at: first, switched: last };
  }

  /* ---------- the choices after a missed tap ---------- */
  // The missed span at the end of the list: the running unplanned time, or the autopilot chain ("Change").
  function missedSpan(entries) {
    const r = running(entries); if (!r) return null;
    let list = null;
    if (isUnplanned(r)) list = [r];
    else if (isAutopilot(r)) list = autoChain(entries);
    if (!list || !list.length) return null;
    const prev = entries[entries.indexOf(list[0]) - 1] || null;
    return { since: list[0].start, ids: list.map(e => e.id), prev, auto: !isUnplanned(r) };
  }

  /* Replace the time from `from` to `to` (null = up to now, the last part keeps running) with `parts`.
     parts = [{ tile, detail, from, src ('tap'|'plan'|'unplanned'), tap? (an existing tap this part continues) }], in order.
     Untouched parts keep their entries as they are. o = { now, newId() }. Returns the ids of the last part. */
  function replaceSpan(data, from, to, parts, o) {
    const hi = to == null ? Infinity : to;
    const before = data.entries.filter(e => e.start < from);
    before.forEach(e => { if (e.end == null || e.end > from) e.end = from; });
    const old = data.entries.filter(e => e.start >= from && e.start < hi);
    const used = new Set(), out = [];
    let lastIds = [];
    parts.forEach((p, i) => {
      const a = i === 0 ? from : p.from;
      const b = i === parts.length - 1 ? to : parts[i + 1].from;
      const src = p.src === 'unplanned' ? 'unplanned' : p.src || 'tap';
      const tile = src === 'unplanned' ? 'stuck' : p.tile;
      const same = e => !used.has(e.id) && e.tile === tile && isUnplanned(e) === (src === 'unplanned');
      let mine = p.tap ? old.filter(e => e.tap === p.tap && same(e)) : [];
      // keep only the entries of that tap that still lie inside the new part
      mine = mine.filter(e => e.start < (b == null ? Infinity : b) && (e.end == null || e.end > a));
      if (mine.length) {
        mine.forEach((e, j) => {
          used.add(e.id);
          const ns = j === 0 ? a : e.start, ne = j === mine.length - 1 ? b : e.end;
          if (ns !== e.start || (ne !== e.end && !(ne == null && e.end == null))) {
            const moved = ns !== e.start || (ne != null && e.end != null);
            e.start = ns; e.end = ne;
            if (moved) { e.edited = true; if (src !== 'unplanned') e.approved = true; }
          }
          out.push(e);
        });
        lastIds = mine.map(e => e.id);
      } else {
        const id = o.newId();
        const e = { id, tile, detail: p.detail || null, start: a, end: b, tap: id, approved: src !== 'unplanned', src };
        if (src === 'tap') e.edited = true;
        if (src === 'unplanned') e.autoAt = o.now;
        out.push(e); lastIds = [id];
      }
    });
    // an entry that starts inside the span and ends after it keeps its tail
    old.forEach(e => { if (!used.has(e.id) && to != null && (e.end == null || e.end > to)) { e.start = to; used.add(e.id); out.push(e); } });
    markDeleted(data, old.filter(e => !used.has(e.id)).map(e => e.id), o.now);
    data.entries = data.entries.filter(e => !(e.start >= from && e.start < hi) || used.has(e.id));
    out.forEach(e => { if (!data.entries.includes(e)) data.entries.push(e); });
    sortEntries(data);
    return lastIds;
  }

  // "As planned": the plan (nights = Sleep) fills the missed time; where nothing was planned it stays unplanned.
  function planParts(env, since, now) {
    return timeline(env, since, now).map(s => s.k ? { tile: s.k, detail: s.d, from: s.from, src: 'plan', planFrom: s.planFrom, planTo: s.planTo }
      : { tile: 'stuck', detail: null, from: s.from, src: 'unplanned' });
  }
  function chooseAsPlanned(data, env, o) {
    const span = missedSpan(data.entries); if (!span) return null;
    const parts = planParts(env, span.since, o.now);
    if (!parts.some(p => p.src === 'plan')) return null;
    const ids = replaceSpan(data, span.since, null, parts, o);
    const last = data.entries.find(e => e.id === ids[0]), lp = parts[parts.length - 1];
    if (lp.src === 'plan' && lp.tile !== 'sleep') last.pmin = Math.max(1, Math.round((Math.max(lp.planTo, last.start + MIN) - last.start) / MIN));
    return { id: last.id, waits: lp.src === 'plan' };
  }
  // The grey tile after "As planned" (or a slider save) was not confirmed in time: its running part is unplanned again.
  // Changed in place (same id), so earlier parts stay and sync has no deleted twin to fight with.
  function lapseConfirm(data, id, at, stamps) {
    const e = data.entries.find(x => x.id === id); if (!e || e.end != null) return null;
    const prev = data.entries[data.entries.indexOf(e) - 1] || null;
    const shared = data.entries.some(x => x !== e && x.tap === e.tap);
    e.tile = 'stuck'; e.detail = null; e.src = 'unplanned'; e.approved = false; e.autoAt = at;
    if (shared) e.tap = 'un_' + e.id;
    if (prev) e.autoFrom = prev.id;
    delete e.pmin; delete e.edited; delete e.stillAt; delete e.overFrom; delete e.okOver;
    if (stamps) stamps[e.id] = at;
    return e;
  }
  // "Still <tile>": the last tile ran the whole time. It keeps running and shows overtime.
  function chooseStill(data, o) {
    const span = missedSpan(data.entries); if (!span || !span.prev) return null;
    markDeleted(data, span.ids, o.now);
    const p = span.prev; p.end = null;
    const f = tapFirst(data.entries, p);
    f.overFrom = f.overFrom || span.since; f.stillAt = o.now; f.okOver = true;
    return p;
  }
  // Autopilot "Change" → "None of ya business": its guesses become unplanned time.
  function chooseUnplanned(data, o) {
    const span = missedSpan(data.entries); if (!span) return null;
    if (!span.auto) return running(data.entries);
    markDeleted(data, span.ids, o.now);
    const stamps = {};
    return makeUnplanned(data, span.prev, span.since, o.now, stamps);
  }

  /* ---------- undo ---------- */
  // Remember the entries from `from` on before an action; after it, note which ids the action created.
  function snapshot(data, from) {
    return { from, entries: JSON.parse(JSON.stringify(data.entries.filter(e => e.end == null || e.end > from || e.start >= from))), ids: data.entries.map(e => e.id), added: [] };
  }
  function sealSnapshot(data, snap) {
    const had = new Set(snap.ids);
    snap.added = data.entries.filter(e => !had.has(e.id)).map(e => e.id);
    delete snap.ids;
    return snap;
  }
  // Put it back. Only entries the action itself created are removed (taps from another device stay).
  // A deleted id stays deleted: a restored entry that was removed comes back under a new id.
  function undo(data, snap, o) {
    const addedTaps = new Set(data.entries.filter(e => snap.added.includes(e.id)).map(e => e.tap));
    const oldIds = new Set(snap.entries.map(e => e.id));
    markDeleted(data, data.entries.filter(e => !oldIds.has(e.id) && (snap.added.includes(e.id) || (addedTaps.has(e.tap) && e.start >= snap.from))).map(e => e.id), o.now);
    const renamed = {};
    snap.entries.forEach(s => {
      const copy = JSON.parse(JSON.stringify(s));
      const i = data.entries.findIndex(e => e.id === s.id);
      if (i >= 0) { delete copy.u; Object.keys(data.entries[i]).forEach(k => { if (!(k in copy) && k !== 'u') delete data.entries[i][k]; }); Object.assign(data.entries[i], copy); }
      else { const id = o.newId(); renamed[copy.id] = id; if (copy.tap === copy.id) copy.tap = id; copy.id = id; delete copy.u; data.entries.push(copy); }
    });
    data.entries.forEach(e => { if (renamed[e.autoFrom]) e.autoFrom = renamed[e.autoFrom]; if (renamed[e.tap]) e.tap = renamed[e.tap]; });
    sortEntries(data);
    return renamed;
  }

  /* ---------- "Next" ---------- */
  /* Which chain step comes after the tile `cur`? following = {id, step} of the chain being followed, or null.
     Best match (Samuel, 2026-11-30): 1. stay in the followed chain · 2. the chain whose step has this detail · 3. the highest in the list.
     → { k, d, chain: id, step } · { done: true } (the followed chain is finished) · null (no chain matches) */
  function chainNext(chains, cur, detail, following) {
    const list = (chains || []).filter(c => c && Array.isArray(c.steps) && c.steps.length > 1);
    const give = (c, i) => ({ k: c.steps[i + 1].c, d: c.steps[i + 1].d || null, chain: c.id, step: i + 1, name: c.name });
    if (following) {
      const c = list.find(x => x.id === following.id), s = c && c.steps[following.step];
      if (s && s.c === cur) return following.step < c.steps.length - 1 ? give(c, following.step) : { done: true };
    }
    const hits = [];
    list.forEach(c => { for (let i = 0; i < c.steps.length - 1; i++) if (c.steps[i].c === cur) { hits.push({ c, i }); break; } });
    const byDetail = [];
    list.forEach(c => { for (let i = 0; i < c.steps.length - 1; i++) if (c.steps[i].c === cur && detail && c.steps[i].d === detail) { byDetail.push({ c, i }); break; } });
    const h = byDetail[0] || hits[0];
    return h ? give(h.c, h.i) : null;
  }
  /* o = { slots (today's, ms), t, cur (tile running or proposed), curDetail, walk (index of the proposed plan slot, or null),
           chains, chainsOn, when ('unplanned'|'also'|'pick'), following }
     → { k, d, slot? } · { k, d, chain, step } · null (nothing planned) */
  function nextSuggestion(o) {
    const slots = joinSlots(o.slots || []);
    const here = slots.findIndex(s => s.from - NEAR_MS <= o.t && s.to > o.t);       // the plan says something about now
    const useChain = o.chainsOn && o.when !== 'pick';
    const chain = useChain ? chainNext(o.chains, o.cur, o.curDetail, o.following) : null;
    const fromPlan = () => {
      if (o.walk != null) { for (let i = o.walk + 1; i < slots.length; i++) if (slots[i].k !== o.cur) return { k: slots[i].k, d: slots[i].d, slot: i }; return null; }
      for (let i = 0; i < slots.length; i++) if (slots[i].to > o.t && slots[i].k !== o.cur) return { k: slots[i].k, d: slots[i].d, slot: i };
      return null;
    };
    if (chain && o.when === 'also' && !chain.done) return chain;
    if (here >= 0 || o.walk != null) return fromPlan();
    if (chain) return chain.done ? null : chain;                                    // unplanned time: the chain
    return fromPlan();                                                              // a gap with more planned later today
  }

  /* ---------- old very long entries: offered as unplanned time, changed only on a tap ---------- */
  function longEntries(entries, env, now) {
    const out = [];
    entries.forEach(e => {
      if (e.end == null || isUnplanned(e) || e.edited || e.longOk || e.stillAt || e.checkin || e.src === 'sleepq' || e.end < now - 30 * 24 * HOUR) return;
      const len = e.end - e.start;
      if (e.tile === 'sleep') { if (len <= 16 * HOUR) return; const cut = wakeAfter(env, e.start); out.push({ id: e.id, cut: cut - e.start > NAP_MS ? e.start + NOPLAN_MS : cut }); }
      else if (len > 12 * HOUR) { const f = tapFirst(entries, e); if (f.pmin && f.pmin * MIN >= len - HOUR) return; out.push({ id: e.id, cut: e.start + (e.tile !== 'stuck' && f.pmin ? f.pmin * MIN : NOPLAN_MS) }); }
    });
    return out;
  }
  function cutToUnplanned(data, id, cut, now) {
    const e = data.entries.find(x => x.id === id); if (!e || e.end == null || cut <= e.start || cut >= e.end) return false;
    const nid = 'un_' + id + '_' + cut;
    data.entries.push({ id: nid, tile: 'stuck', detail: null, start: cut, end: e.end, tap: nid, approved: false, src: 'unplanned', autoFrom: id });
    e.end = cut; e.longOk = true;
    sortEntries(data);
    return true;
  }

  /* ---------- 02n tap correct (step 04n, 2026-12-02; design = mockup\02n_tap_correct\02n_NOTES.md) ---------- */
  const UNDO_MS = 10 * MIN;            // Undo after any tap or automatic change
  const CHANGE_MS = 4 * HOUR;          // Change: until 4 h after your last tap; the slider covers at most the last 4 h

  // Does the plan move on by itself for the running tile? Only a tile with a planned end (pmin) that was not
  // answered "Still" / "Continue", and not Sleep / Stuck / unplanned / autopilot. → the planned end (ms) or null
  function planEndOf(entries, e, env) {
    if (!e || e.end != null || isUnplanned(e) || isAutopilot(e) || e.tile === 'sleep' || e.tile === 'stuck') return null;
    const f = tapFirst(entries, e);
    if (!f.pmin || f.stillAt || f.okOver) return null;
    return dueAt(entries, e, env);
  }
  // What appears at the planned end: the block planned right there, else null (= the grey "?" "Nothing planned").
  function nextPlanned(env, at) {
    const s = planAt(env, at + MIN);
    return s && s.k ? { k: s.k, d: s.d || null } : null;
  }
  // No plan for the rest of the day (the tiles open by themselves, chains on top).
  const noPlanLeft = (slots, t) => !(slots || []).some(s => s.to > t);

  // Undo of an automatic change while the next tile still waits: the tile before keeps running (same as "Still <tile>").
  function keepRunning(data, id, at) {
    const e = data.entries.find(x => x.id === id);
    if (!e || data.entries[data.entries.length - 1] !== e || running(data.entries)) return null;
    const ended = e.end; e.end = null;
    const f = tapFirst(data.entries, e);
    f.overFrom = f.overFrom || ended; f.stillAt = at; f.okOver = true;
    return e;
  }

  // A chain's next step (rule 4): the step after the LAST step that matches the running tile, else the first step.
  // following = { id, step } of the chain being followed (it wins when its step is the running tile). Finished → null.
  function chainStep(chain, cur, following) {
    const steps = chain && Array.isArray(chain.steps) ? chain.steps : [];
    if (!steps.length) return null;
    let i = -1;
    if (following && following.id === chain.id && steps[following.step] && steps[following.step].c === cur) i = following.step;
    else for (let j = steps.length - 1; j >= 0; j--) if (steps[j].c === cur) { i = j; break; }
    const n = i + 1;
    if (n >= steps.length) return null;
    return { k: steps[n].c, d: steps[n].d || null, step: n, of: steps.length, id: chain.id, name: chain.name };
  }

  /* The button left of Pick (rules 5–7): 'undo' · 'change' · null.
     o = { t, undoUntil (ms or null; Infinity = while a choice's grey tile waits), lastTap (ms), canChange (bool) } */
  function leftButton(o) {
    if (o.undoUntil != null && o.t < o.undoUntil) return 'undo';
    if (o.canChange && o.lastTap != null && o.t < o.lastTap + CHANGE_MS) return 'change';
    return null;
  }

  /* Rows for the Change slider: the tile before + the running tile, at most the last 4 h (rule 6).
     Works on tap groups (all entries of one tap). → { rows: [{key, from, tap, detail}], cut } or null */
  function changeRows(entries, t) {
    const r = running(entries); if (!r) return null;
    const keyOf = e => isUnplanned(e) ? 'un' : e.tile;
    const group = e => entries.filter(x => x.tap === e.tap);
    const lo = Math.ceil((t - CHANGE_MS) / (5 * MIN)) * 5 * MIN;
    const g = group(r), first = g[0];
    const rows = [];
    const prev = entries[entries.indexOf(first) - 1];
    if (prev && first.start > lo && prev.end != null && Math.abs(prev.end - first.start) < MIN) {
      const pg = group(prev);
      rows.push({ key: keyOf(pg[0]), from: Math.max(pg[0].start, lo), tap: pg[0].tap, detail: pg[0].detail || null });
    }
    rows.push({ key: keyOf(first), from: Math.max(first.start, lo), tap: first.tap, detail: first.detail || null });
    if (t - rows[0].from < 5 * MIN) return null;
    return { rows, cut: rows[0].from };
  }
  // After a Change save that cut the tile before inside its tap (older than 4 h): the new piece keeps that tap.
  function rejoinTap(data, cut, tap) {
    const a = data.entries.find(e => e.tap === tap && e.end === cut);
    const b = data.entries.find(e => e.start === cut && e.tap !== tap);
    if (a && b && a.tile === b.tile && !isUnplanned(a) && !isUnplanned(b)) { b.tap = tap; return true; }
    return false;
  }

  const api = { NOPLAN_MS, AUTO_AWAKE_MS, UNDO_MS, CHANGE_MS, addDays, tapFirst, isUnplanned, isAutoMade, isAutopilot, running, joinSlots, planPmin, wakeAfter, timeline, planAt, awakeBetween,
    dueAt, markDeleted, makeUnplanned, lapseConfirm, autoChain, autoBlock, catchUp, missedSpan, replaceSpan, planParts, chooseAsPlanned, chooseStill, chooseUnplanned,
    snapshot, sealSnapshot, undo, chainNext, nextSuggestion, longEntries, cutToUnplanned,
    planEndOf, nextPlanned, noPlanLeft, keepRunning, chainStep, leftButton, changeRows, rejoinTap };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TBMissed = api;
})(typeof self !== 'undefined' ? self : this);
