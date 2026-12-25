/* Time Budget – test store for the rewards (v0.13.003 F-132). Load after store.js and defaults.js → window.TBRewardStore
   While TBDefaults.REWARDS_TEST is true, the reward records (TYPES) are kept in sessionStorage, never in TBData:
   they start fresh at every app restart, are never synced, and the real records stay untouched.
   While it is false, every call here goes to TBData.

     list · get · put · patch · remove   same calls as TBData
     onChange(fn)        the test records changed (here or on another screen)
     counted(list)       the check-ins that count for points and badges (testing: closed since the app started)
     calendarSynced(x)   "Connected" badge (testing: synced since the app started, else x)
     soundTheme(theme)   the sound pack that is heard: this session's "Use", else the tile theme
     useSound(id)        "Use" on a sound pack (testing only)
     useTheme(id)        "Use" on a tile theme; testing: the theme before comes back after a restart
     themePicked(id)     a theme picked in Settings (it stays)
     undoSounds(TBData)  for pages whose only sound is Undo: sets up sounds.js and follows the settings */
(function (root) {
  'use strict';
  const KEY = 'sam10.timeBudget.rewardsTest';          // sessionStorage: gone when the app is fully closed
  const MARK = 'sam10.timeBudget.local.rewardsTheme';  // localStorage, this device only: { used, before }
  const CAL = 'sam10.timeBudget.local.calendar';       // written by calendar.js
  const TYPES = ['reward_event', 'reward_unlock', 'treat', 'treat_slot', 'guess'];
  const PACKS = ['felt', 'chalk', 'riso'];             // the packs sounds.js has files for
  const START_POINTS = 1000;

  function create(deps) {
    const test = deps.test === true, data = deps.data, ss = deps.session || null, ls = deps.local || null;
    const now = deps.now || (() => Date.now());
    const mem = deps.memory || {};                     // used when sessionStorage is not there or full
    const listeners = new Set();
    const clone = x => (x == null ? x : JSON.parse(JSON.stringify(x)));
    const parse = s => { try { return JSON.parse(s); } catch (e) { return null; } };
    const item = (store, k) => { try { return store ? parse(store.getItem(k)) : null; } catch (e) { return null; } };
    const read = () => (mem.s ? parse(mem.s) : item(ss, KEY));
    function write(s) {
      const text = JSON.stringify(s);
      try { if (!ss) throw new Error('no sessionStorage'); ss.setItem(KEY, text); mem.s = null; } catch (e) { mem.s = text; }
    }
    function emit() { listeners.forEach(f => { try { f(); } catch (e) { /* ignore */ } }); }
    const mine = type => test && TYPES.includes(type);
    const byOrder = (a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || String(a.name || a.id).localeCompare(String(b.name || b.id));
    const theme = () => data.setting('theme', 'felt');
    function dropMark() { try { ls.removeItem(MARK); } catch (e) { /* no storage */ } }

    function save(type, id, rec) {
      const s = read(); (s.recs[type] = s.recs[type] || {})[id] = rec; write(s); emit(); return clone(rec);
    }
    // a new session: put a theme taken with "Use" back, unless another one was picked since
    function restoreTheme() {
      const m = item(ls, MARK); if (!m) return;
      dropMark();
      if (theme() === m.used) data.setSetting('theme', m.before);
    }
    function start() {
      if (!test || read()) return;
      const at = now();
      write({ start: at, sound: null, recs: { reward_event: { rw_test_start: { id: 'rw_test_start', at, points: START_POINTS, why: 'test', u: at } } } });
      restoreTheme();
    }

    const api = {
      KEY, TYPES, test,
      list(type, opts = {}) {
        if (!mine(type)) return data.list(type, opts);
        const t = read().recs[type] || {};
        return Object.values(t).filter(r => opts.withDeleted || !r.deleted).sort(byOrder);
      },
      get(type, id) {
        if (!mine(type)) return data.get(type, id);
        const r = (read().recs[type] || {})[id]; return r && !r.deleted ? r : null;
      },
      put(type, rec) {
        if (!mine(type)) return data.put(type, rec);
        const id = rec.id != null ? String(rec.id) : data.uid();
        const saved = Object.assign({}, clone(rec), { id, u: now() });
        delete saved.deleted;
        return save(type, id, saved);
      },
      patch(type, id, changes) {
        if (!mine(type)) return data.patch(type, id, changes);
        const r = api.get(type, id); if (!r) throw new Error(`TBRewardStore.patch: ${type}/${id} not found`);
        return save(type, id, Object.assign(r, clone(changes), { id, u: now() }));
      },
      remove(type, id) {
        if (!mine(type)) return data.remove(type, id);
        save(type, id, { id, u: now(), deleted: true });
      },
      onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
      sessionStart: () => (test ? read().start : null),
      counted(list) {
        if (!test) return list;
        const from = read().start;
        return (list || []).filter(c => !c.open && c.at >= from);
      },
      calendarSynced(otherwise) {
        if (!test) return otherwise;
        const c = item(ls, CAL) || {};
        return Math.max((c.lastRun && c.lastRun.at) || 0, c.lastNow || 0) >= read().start;
      },
      soundTheme(tile) {
        const t = (test && read().sound) || tile;
        return PACKS.includes(t) ? t : 'felt';
      },
      useSound(id) {
        if (!test || !PACKS.includes(id)) return;
        const s = read(); s.sound = id; write(s); emit();
      },
      useTheme(id) {
        if (test && ls) {
          const m = item(ls, MARK), cur = theme();
          const before = m && cur === m.used ? m.before : cur;   // two "Use" in a row: back to the first one
          if (before === id) dropMark();
          else { try { ls.setItem(MARK, JSON.stringify({ used: id, before })); } catch (e) { /* full */ } }
        }
        data.setSetting('theme', id);
      },
      themePicked(id) { const m = item(ls, MARK); if (m && m.used === id) dropMark(); },
      undoSounds(store) {
        const snd = deps.sounds && deps.sounds(); if (!snd) return;
        const set = () => {
          const v = store.setting('snd_undo', false);
          snd.configure({ theme: api.soundTheme(store.setting('theme', 'felt')), tap: false, alert: false, undo: v === true || v === 'true', base: '../assets/sounds/' });
        };
        set(); store.onChange(set); api.onChange(set);
      }
    };
    start();
    if (test && deps.win) deps.win.addEventListener('storage', e => { if (e.key === KEY) emit(); });
    return api;
  }

  if (typeof module !== 'undefined' && module.exports) { module.exports = { create, KEY, MARK, TYPES, START_POINTS }; return; }
  const get = k => { try { return root[k] || null; } catch (e) { return null; } };   // storage can be blocked
  let host = root;   // screens are frames of one app: without sessionStorage they share one memory copy
  try { if (root.top && root.top.document) host = root.top; } catch (e) { /* not our page */ }
  const memory = host.tbRewardsMemory || (host.tbRewardsMemory = {});
  root.TBRewardStore = create({ test: !!(root.TBDefaults && root.TBDefaults.REWARDS_TEST), data: root.TBData,
    session: get('sessionStorage'), local: get('localStorage'), memory, sounds: () => root.TBSounds, win: root });
})(typeof self !== 'undefined' ? self : this);
