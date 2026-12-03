/* Time Budget – Google Calendar sync, browser part (step 05b_calendar, 2026-12-02). Logic: calendar.logic.js (load it first).
   Load order in a page:  ../data/store.js · ../sync/google.js · calendar.logic.js · calendar.js   → window.TBCal

   Same Google sign-in as Drive sync (sync\google.js, TBGoogleAuth). Two narrow scopes, asked only when needed:
     READ  calendar.events.owned.readonly  – see events on calendars you own (import into Plans). Never changes them.
     WRITE calendar.app.created            – make ONE own calendar "Time Budget plans" and write only there
                                             ("Also add my plans to the calendar"). The app can never touch your other events.

   Settings (TBData.setting): calsync = 'off' | 'daily' | 'monthly', twoway = true | false (Settings → Data & calendar).

   API (all async ones reject with an Error whose .type is 'needtap' | 'denied' | 'expired' | 'offline' | 'calendar' | …):
     TBCal.syncNow()          → import today → end of this month now. Call from a tap (may open Google's window once).
                                Resolves { added, changed, removed, skipped, from, to }.
     TBCal.auto()             → the Daily / 1st-of-month import, when due. Never opens a window: without a valid token it
                                waits for the next tap in the app (message { tbUserTap }) and tries quietly then.
     TBCal.pushDone(days, at) → "Plan done" with twoway on: days = [{ date, items }] (items from TBCalLogic.planItems).
                                Replaces what an earlier Plan done sent for those dates. at = the plan_undo.at of this Plan done.
     TBCal.undoDone(at)       → "Undo last Plan done": takes the calendar back too (only if cal_undo.at === at).
     TBCal.status()           → { mode, twoway, lastRun, lastError, pending, connected }
     TBCal.connect(write)     → ask Google for the calendar permission now (from a tap).
     TBCal.addDates(recs)     → 04q4: app-made calendar_date records ("Sync" in Plans' add row) → events in "Time Budget plans";
                                writes gid (event id) on each record. TBCal.removeDates(gids) takes them out again (Undo / delete).

   Data (synced through TBData records, additive): calendar_date (imported dates, source 'google', id 'gc_<event id>'),
   cal_push (id = date: { items, ids } = what this app put in its calendar for that day), cal_undo (id 'last'),
   cal_state (id 'main': { pushCal } = id of the "Time Budget plans" calendar).
   Device only: localStorage 'sam10.timeBudget.local.calendar' = { token, tokenExp, scope, lastRun, lastError, pending }. */
(function (root) {
  'use strict';
  const SCOPE_READ = 'https://www.googleapis.com/auth/calendar.events.owned.readonly';
  const SCOPE_WRITE = 'https://www.googleapis.com/auth/calendar.app.created';
  const API = 'https://www.googleapis.com/calendar/v3';
  const LKEY = 'sam10.timeBudget.local.calendar';
  const CAL_NAME = 'Time Budget plans';

  function createCal(deps) {
    const L = deps.logic, data = deps.data, ls = deps.ls, now = deps.now || (() => Date.now());
    const auth = deps.auth;
    const localDay = () => { const d = new Date(now()); if (d.getHours() < 4) d.setDate(d.getDate() - 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
    const today = deps.today || (() => (deps.dayKey ? deps.dayKey() : localDay()));   // app day: 04:00 → 04:00
    const daystart = () => data.setting('daystart', '04:00');
    const tz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { return undefined; } };

    const readSt = () => { try { return JSON.parse(ls.getItem(LKEY)) || {}; } catch (e) { return {}; } };
    const saveSt = st => { try { ls.setItem(LKEY, JSON.stringify(st)); } catch (e) { /* ignore */ } };
    const patchSt = ch => { const st = Object.assign(readSt(), ch); saveSt(st); return st; };
    const err = (type, msg) => Object.assign(new Error(msg || type), { type });

    const mode = () => data.setting('calsync', 'off');
    const twoway = () => !!data.setting('twoway', false);
    const needScopes = write => (write ? [SCOPE_READ, SCOPE_WRITE] : [SCOPE_READ]);
    const hasScopes = (st, list) => list.every(s => String(st.scope || '').split(' ').includes(s));
    const tokenOk = (st, list) => !!st.token && now() < (st.tokenExp || 0) - 60000 && hasScopes(st, list);
    const hint = () => { try { return (JSON.parse(ls.getItem('sam10.timeBudget.sync')) || {}).email || undefined; } catch (e) { return undefined; } };

    /* interactive = called from a tap. quiet = a tap happened elsewhere; try without asking again. */
    async function token(write, how) {
      const list = needScopes(write || twoway()), st = readSt();
      if (tokenOk(st, list)) return st.token;
      if (!how) throw err('needtap', 'Calendar needs one tap to sign in again.');
      if (!auth || !auth.configured()) throw err('config', 'No Google client ID in this version of the app.');
      auth.addScopes(list);
      const r = await auth.requestToken({ silent: how === 'quiet', hint: hint() });
      const granted = String(r.scope || '');
      if (!list.every(s => granted.split(' ').includes(s))) throw err('denied', 'The calendar permission was not ticked in Google\'s window.');
      patchSt({ token: r.token, tokenExp: r.expiresAt, scope: granted });
      return r.token;
    }

    async function call(tok, url, init) {
      init = init || {};
      let res;
      try { res = await deps.fetch(url, Object.assign({}, init, { headers: Object.assign({ Authorization: 'Bearer ' + tok }, init.body ? { 'Content-Type': 'application/json' } : {}, init.headers || {}) })); }
      catch (e) { throw err('offline', 'No connection to Google Calendar.'); }
      if (!res.ok) {
        if (res.status === 401) { patchSt({ token: null, tokenExp: 0 }); throw Object.assign(err('expired', 'Google sign-in ran out; tap Sync now.'), { status: 401 }); }
        if (res.status === 403) throw Object.assign(err('denied', 'Google Calendar said no (permission or Calendar API not switched on).'), { status: 403 });
        throw Object.assign(err(res.status === 404 || res.status === 410 ? 'missing' : 'calendar', 'Google Calendar answered ' + res.status), { status: res.status });
      }
      return res.status === 204 ? null : res.json();
    }

    async function listEvents(tok, win) {
      const qs = p => Object.keys(p).filter(k => p[k] != null).map(k => k + '=' + encodeURIComponent(p[k])).join('&');
      const out = []; let page = null, guard = 0;
      do {
        const r = await call(tok, API + '/calendars/primary/events?' + qs({
          timeMin: L.dayStartDate(win.from, daystart()).toISOString(),
          timeMax: L.dayStartDate(L.addDays(win.to, 1), daystart()).toISOString(),
          singleEvents: 'true', orderBy: 'startTime', maxResults: 250, pageToken: page
        }));
        (r.items || []).forEach(e => out.push(e));
        page = r.nextPageToken || null;
      } while (page && ++guard < 20);
      return out;
    }

    async function runImport(win, how) {
      const tok = await token(false, how);
      const events = await listEvents(tok, win);
      const plan = L.importPlan(data.list('calendar_date'), events, win, { daystart: daystart() });
      let added = 0, changed = 0;
      plan.put.forEach(r => { if (data.get('calendar_date', r.id)) changed++; else added++; data.put('calendar_date', r); });
      plan.remove.forEach(id => data.remove('calendar_date', id));
      return { added, changed, removed: plan.remove.length, skipped: plan.skipped, from: win.from, to: win.to };
    }

    async function guarded(fn) {
      try { const r = await fn(); patchSt({ lastError: '' }); return r; }
      catch (e) { if (e.type !== 'needtap') patchSt({ lastError: e.message }); throw e; }
    }

    let waitingTap = false, triedQuiet = false;
    const api = {
      SCOPE_READ, SCOPE_WRITE, CAL_NAME,
      status() { const st = readSt(); return { mode: mode(), twoway: twoway(), lastRun: st.lastRun || null, lastAt: Math.max((st.lastRun && st.lastRun.at) || 0, st.lastNow || 0) || null, lastError: st.lastError || '', pending: !!st.pending, connected: tokenOk(st, needScopes(twoway())) }; },
      connect(write) { return guarded(() => token(write, 'tap')); },

      async syncNow() {
        return guarded(async () => {
          const r = await runImport(L.window('now', today()), 'tap');
          patchSt({ lastNow: now() });
          await retryPending('tap');
          return r;
        });
      },

      async auto(how) {
        const m = mode(), st = readSt();
        if (!L.isDue(m, st.lastRun, today()) && !st.pending) return null;
        try {
          let r = null;
          if (L.isDue(m, st.lastRun, today())) {
            r = await guarded(() => runImport(L.window(m, today()), how));
            patchSt({ lastRun: { day: today(), at: now() } });
          }
          await retryPending(how);
          waitingTap = false;
          return r;
        } catch (e) {
          if (e.type === 'needtap' || e.type === 'expired') waitingTap = true;
          return null;
        }
      },

      async pushDone(days, at) {
        if (!twoway() || !days || !days.length) return null;
        try { return await guarded(() => doPush(days, at, 'tap')); }
        catch (e) { patchSt({ pending: { days, at } }); throw e; }
      },

      async undoDone(at) {
        const st = readSt();
        if (st.pending && st.pending.at === at) { patchSt({ pending: null }); }
        const u = data.get('cal_undo', 'last');
        if (!u || u.at !== at) return null;
        return guarded(async () => {
          const tok = await token(true, 'tap'), calId = await ownCal(tok);
          const plan = L.undoPlan(u);
          for (const id of plan.del) await delEvent(tok, calId, id);
          const back = {};
          for (const a of plan.add) back[a.date] = { items: a.items, ids: await addItems(tok, calId, a.items) };
          Object.keys(u.days || {}).forEach(date => { if (back[date]) data.put('cal_push', { id: date, items: back[date].items, ids: back[date].ids }); else data.remove('cal_push', date); });
          data.remove('cal_undo', 'last');
          return { deleted: plan.del.length, restored: plan.add.length };
        });
      },

      /* 04q4: a date added in Plans with "Sync" (calendar sync on) → also into the app's own "Time Budget plans" calendar.
         recs = calendar_date records (source 'app'); each gets gid = the Google event id. Call from a tap. */
      async addDates(recs) {
        const list = (recs || []).filter(r => r && r.source === 'app' && !r.gid);
        if (!list.length) return { events: 0 };
        return guarded(async () => {
          const tok = await token(true, 'tap');
          let calId = await ownCal(tok), n = 0;
          for (const r of list) {
            const item = { title: r.d || r.title || 'Time Budget', date: r.date, start: r.start, end: r.start + r.dur };
            const body = Object.assign(L.eventBody(item, tz()), { description: 'Added in Time Budget (Plans).' });
            let ev;
            try { ev = await call(tok, API + '/calendars/' + encodeURIComponent(calId) + '/events', { method: 'POST', body: JSON.stringify(body) }); }
            catch (e) {
              if (e.type !== 'missing') throw e;   // the "Time Budget plans" calendar was deleted by hand → make a new one once
              data.patch('cal_state', 'main', { pushCal: null }); calId = await ownCal(tok);
              ev = await call(tok, API + '/calendars/' + encodeURIComponent(calId) + '/events', { method: 'POST', body: JSON.stringify(body) });
            }
            if (data.get('calendar_date', r.id)) data.patch('calendar_date', r.id, { gid: ev.id });
            n++;
          }
          return { events: n };
        });
      },
      // 04q4: Undo / delete of such dates: take their events out again (gids = Google event ids)
      async removeDates(gids) {
        const list = (gids || []).filter(Boolean);
        if (!list.length) return { deleted: 0 };
        return guarded(async () => {
          const tok = await token(true, 'tap'), calId = await ownCal(tok);
          for (const id of list) await delEvent(tok, calId, id);
          return { deleted: list.length };
        });
      },

      _setDeps(d) { Object.assign(deps, d); }
    };

    async function ownCal(tok) {
      const s = data.get('cal_state', 'main');
      if (s && s.pushCal) return s.pushCal;
      const c = await call(tok, API + '/calendars', { method: 'POST', body: JSON.stringify({ summary: CAL_NAME, description: 'Plans sent from the Time Budget app ("Plan done"). Safe to hide or delete.', timeZone: tz() }) });
      data.put('cal_state', Object.assign({}, s || { id: 'main' }, { id: 'main', pushCal: c.id }));
      return c.id;
    }
    async function delEvent(tok, calId, id) {
      try { await call(tok, API + '/calendars/' + encodeURIComponent(calId) + '/events/' + encodeURIComponent(id), { method: 'DELETE' }); }
      catch (e) { if (e.type !== 'missing') throw e; }   // already gone (deleted by hand) = fine
    }
    async function addItems(tok, calId, items) {
      const ids = [];
      for (const it of items) { const ev = await call(tok, API + '/calendars/' + encodeURIComponent(calId) + '/events', { method: 'POST', body: JSON.stringify(L.eventBody(it, tz())) }); ids.push(ev.id); }
      return ids;
    }
    async function doPush(days, at, how) {
      const tok = await token(true, how);
      let calId = await ownCal(tok);
      const undo = { id: 'last', at, days: {} };
      for (const day of days) {
        const old = data.get('cal_push', day.date);
        for (const id of (old && old.ids) || []) await delEvent(tok, calId, id);
        let ids;
        try { ids = await addItems(tok, calId, day.items); }
        catch (e) {
          if (e.type !== 'missing') throw e;   // the "Time Budget plans" calendar was deleted by hand → make a new one once
          data.patch('cal_state', 'main', { pushCal: null }); calId = await ownCal(tok); ids = await addItems(tok, calId, day.items);
        }
        data.put('cal_push', { id: day.date, items: day.items, ids });
        undo.days[day.date] = { made: ids, before: (old && old.items) || [] };
      }
      data.put('cal_undo', undo);
      patchSt({ pending: null });
      return { days: days.length, events: Object.values(undo.days).reduce((a, d) => a + d.made.length, 0) };
    }
    async function retryPending(how) {
      const st = readSt();
      if (st.pending && twoway()) await doPush(st.pending.days, st.pending.at, how);
    }

    api._onUserTap = () => { if (waitingTap && !triedQuiet) { triedQuiet = true; waitingTap = false; api.auto('quiet'); } };   // one quiet try per app start: no window flashing on every tap
    return api;
  }

  if (typeof module !== 'undefined' && module.exports) { module.exports = { createCal, SCOPE_READ, SCOPE_WRITE, LKEY }; return; }

  const TBCal = createCal({
    logic: root.TBCalLogic, data: root.TBData, ls: root.localStorage, auth: root.TBGoogleAuth,
    fetch: (u, i) => root.fetch(u, i), dayKey: root.TBDefaults ? () => root.TBDefaults.dayKey() : null
  });
  root.TBCal = TBCal;
  root.addEventListener('message', e => { if (e.data && e.data.tbUserTap) TBCal._onUserTap(); });
  root.addEventListener('pointerdown', () => TBCal._onUserTap(), { passive: true });
})(typeof self !== 'undefined' ? self : this);
