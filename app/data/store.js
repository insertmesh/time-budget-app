/* Time Budget – data core for ALL screens (step 04f_sync, 2026-11-24). Read app\DATA_MODEL.md first.

   Two places in this browser's localStorage:
     sam10.timeBudget.v1       = the tap timer's data (data model v2: entries = taps, plan, settings, flow). Owned by timer.html.
     sam10.timeBudget.records  = every other screen's data, as records: { <type>: { <id>: { id, u, ...fields } } }.
   The sync engine (app\sync\engine.js) puts both into one file in the user's Drive and merges other devices' changes back.

   Use from any screen page (same site):   <script src="<path>/app/data/store.js"></script>   → window.TBData
     TBData.list('category')                 → live records of a type (deleted ones left out), sorted by .order then .name
     TBData.get('category', 'a04')           → one record or null
     TBData.put('category', {name:'Hobby'})  → saves (new id if none), stamps u = now, returns the saved record
     TBData.patch('goal', id, {amount: 300}) → changes some fields
     TBData.remove('goal', id)               → deletes (keeps a tombstone so sync doesn't bring it back)
     TBData.setting('checkoutTime', '21:45') → a setting's value (or the default);  TBData.setSetting(key, value)
     TBData.entries()                        → the taps (read-only copy, sorted by start; the last one may still run: end = null)
     TBData.parts(now)                       → v0.15.002: the taps for COUNTING: a shared entry (entry.shares) split into back-to-back parts.
     TBData.expand(list, now)                  Never write a part back: every write works on the stored entry (entries / editTimer / updateEntry).
     TBData.updateEntry(id, {approved:true}) → change a tap from another screen (check-in); the timer reloads by itself
     TBData.deleteEntry(id)                  → delete a tap (with a deleted mark)
     TBData.onChange(fn)                     → fn(where) whenever data changes here or arrives from another screen/device
   Every write is one read-modify-write of localStorage (safe between the app's screens). */
(function (root) {
  'use strict';
  const KEY = 'sam10.timeBudget.v1', RKEY = 'sam10.timeBudget.records';

  /* ---------- v0.15.002 F-162: one shared tile (a chain's same-time group) is ONE stored entry with
     shares = [{ tile, detail, sub, min }] (min = the planned minutes, used as shares; the first = the entry itself).
     The parts only exist when the time is counted. ---------- */
  const MIN = 60000;
  // the parts of a shared entry, else null. An entry that was given another tile (Change, check-in, unplanned) has none.
  function sharesOf(e) {
    const s = e && e.shares;
    if (!Array.isArray(s) || s.length < 2 || e.src === 'unplanned') return null;
    return s[0] && e.tile === s[0].tile && (e.cat || e.tile) === e.tile ? s : null;
  }
  // `total` whole minutes divided by the shares: largest remainder (a tie: the earlier part), the sum is exact
  function divide(total, mins) {
    const sum = mins.reduce((a, b) => a + b, 0);
    if (!(sum > 0)) return mins.map((x, i) => (i ? 0 : total));
    const out = mins.map(m => Math.floor(total * m / sum)), rem = mins.map(m => (total * m) % sum);
    let left = total - out.reduce((a, b) => a + b, 0);
    rem.map((r, i) => i).sort((a, b) => rem[b] - rem[a] || a - b).forEach(i => { if (left > 0) { out[i]++; left--; } });
    return out;
  }
  // a shared entry's minutes now (running: up to now) → [{ tile, detail, sub, min }] or null
  function splitOf(e, now) {
    const s = sharesOf(e); if (!s) return null;
    const end = e.end == null ? Math.max(now == null ? Date.now() : now, e.start) : e.end;
    const m = divide(Math.round((end - e.start) / MIN), s.map(x => x.min));
    return s.map((x, i) => ({ tile: i ? x.tile : e.tile, detail: (i ? x.detail : e.detail) || null, sub: x.sub || null, min: m[i] }));
  }
  /* entries → the same list, every shared entry replaced by its parts, back to back (a copy; the stored list is not touched).
     The last part with minutes ends where the entry ends (running: end = null). Part ids: the entry's id, then id~1, id~2. */
  function expandShares(list, now) {
    const out = [];
    (list || []).forEach(e => {
      const sp = splitOf(e, now); if (!sp) { out.push(e); return; }
      const end = e.end == null ? Math.max(now == null ? Date.now() : now, e.start) : e.end;
      let idx = sp.map((p, i) => i).filter(i => sp[i].min > 0); if (!idx.length) idx = [0];
      let at = e.start;
      idx.forEach((i, n) => {
        const p = sp[i], last = n === idx.length - 1, to = last ? end : Math.min(end, at + p.min * MIN);
        const q = Object.assign({}, e, { start: at, end: last && e.end == null ? null : to, part: i });
        delete q.shares;
        if (i) {
          Object.assign(q, { id: e.id + '~' + i, tile: p.tile, detail: p.detail });
          if (e.cat != null) q.cat = p.tile;
          if (p.sub) q.sub = p.sub; else delete q.sub;
          delete q.pmin; delete q.points;
        } else if (!q.sub && p.sub) q.sub = p.sub;
        out.push(q); at = to;
      });
    });
    return out;
  }

  function createStore(ls, win) {
    const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    const readJSON = k => { try { return JSON.parse(ls.getItem(k)); } catch (e) { return null; } };
    const readAll = () => readJSON(RKEY) || {};
    const listeners = new Set();
    function emit(where) { listeners.forEach(f => { try { f(where); } catch (e) { /* ignore */ } }); }
    function writeAll(all) { ls.setItem(RKEY, JSON.stringify(all)); if (win) win.dispatchEvent(new win.CustomEvent('tb-data', { detail: 'records' })); emit('records'); }
    const clone = x => (x == null ? x : JSON.parse(JSON.stringify(x)));
    const byOrder = (a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || String(a.name || a.id).localeCompare(String(b.name || b.id));

    const api = {
      KEY, RKEY, uid,
      types: () => Object.keys(readAll()),
      list(type, opts = {}) {
        const t = readAll()[type] || {};
        return Object.values(t).filter(r => opts.withDeleted || !r.deleted).map(clone).sort(byOrder);
      },
      get(type, id) { const r = (readAll()[type] || {})[id]; return r && !r.deleted ? clone(r) : null; },
      put(type, rec) {
        if (!type || typeof type !== 'string') throw new Error('TBData.put: type missing');
        const all = readAll(), t = all[type] = all[type] || {};
        const id = rec.id != null ? String(rec.id) : uid();
        const saved = Object.assign({}, clone(rec), { id, u: Date.now() });
        delete saved.deleted;
        t[id] = saved; writeAll(all); return clone(saved);
      },
      patch(type, id, changes) {
        const all = readAll(), r = (all[type] || {})[id];
        if (!r || r.deleted) throw new Error(`TBData.patch: ${type}/${id} not found`);
        all[type][id] = Object.assign({}, r, clone(changes), { id, u: Date.now() });
        writeAll(all); return clone(all[type][id]);
      },
      remove(type, id) {
        const all = readAll(); all[type] = all[type] || {};
        all[type][id] = { id, u: Date.now(), deleted: true }; writeAll(all);
      },
      setting(key, def) { const r = api.get('setting', key); return r ? r.value : def; },
      setSetting(key, value) { return api.put('setting', { id: key, value }); },

      entries() { const d = readJSON(KEY); return d && Array.isArray(d.entries) ? clone(d.entries).sort((a, b) => a.start - b.start) : []; },
      parts(now) { return expandShares(api.entries(), now); },
      expand: expandShares, sharesOf, splitOf,
      updateEntry(id, changes) {
        const d = readJSON(KEY); const e = d && d.entries.find(x => x.id === id);
        if (!e) throw new Error('TBData.updateEntry: tap ' + id + ' not found');
        Object.assign(e, clone(changes), { id, u: Date.now() });
        ls.setItem(KEY, JSON.stringify(d)); emit('entries'); return clone(e);
      },
      deleteEntry(id) {
        const d = readJSON(KEY); if (!d) return;
        d.entries = d.entries.filter(x => x.id !== id);
        d.del = Object.assign({}, d.del || {}, { [id]: Date.now() });
        ls.setItem(KEY, JSON.stringify(d)); emit('entries');
      },
      // 04k: change several taps at once (check-in "Change"). fn gets the timer data and may add, change or remove
      // entries (removals must leave a mark in data.del). Changed and new entries get a fresh `u` stamp.
      editTimer(fn) {
        const d = readJSON(KEY); if (!d || !Array.isArray(d.entries)) return null;
        const strip = e => JSON.stringify(Object.assign({}, e, { u: 0 }));
        const old = new Map(d.entries.map(e => [e.id, strip(e)]));
        const out = fn(d);
        const t = Date.now();
        d.entries.forEach(e => { if (old.get(e.id) !== strip(e)) e.u = t; });
        ls.setItem(KEY, JSON.stringify(d)); emit('entries'); return out === undefined ? true : out;
      },
      onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
    };
    if (win) win.addEventListener('storage', e => { if (e.key === RKEY) emit('records'); else if (e.key === KEY) emit('entries'); });
    return api;
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { createStore, sharesOf, divide, splitOf, expandShares };
  else root.TBData = createStore(root.localStorage, root);
})(typeof self !== 'undefined' ? self : this);
