/* Time Budget – Google Calendar sync, browser part (step 05b_calendar, 2026-12-02). Logic: calendar.logic.js (load it first).
   Load order in a page:  ../data/store.js · ../sync/google.js · calendar.logic.js · calendar.js   → window.TBCal

   Same Google sign-in as Drive sync (sync\google.js, TBGoogleAuth). Two narrow scopes, asked only when needed:
     READ  calendar.events.owned.readonly  – see events on calendars you own (import into Plans). Never changes them.
     WRITE calendar.app.created            – make ONE own calendar "Time Budget plans" and write only there
                                             (dates you add with "Sync"). The app can never touch your other events.

   Settings (TBData.setting): calsync = 'off' | 'daily' | 'monthly' (Settings → Data & calendar).

   API (all async ones reject with an Error whose .type is 'needtap' | 'denied' | 'expired' | 'offline' | 'calendar' | …):
     TBCal.syncNow()          → import today → end of this month now. Call from a tap (may open Google's window once).
                                Resolves { added, changed, removed, skipped, from, to }.
     TBCal.auto()             → the Daily / 1st-of-month import, when due. Never opens a window: without a valid token it
                                waits for the next tap in the app (message { tbUserTap }) and tries quietly then.
     TBCal.status()           → { mode, lastRun, lastError, connected }
     TBCal.hasSent()          → may planned blocks an earlier version sent still be at Google? True with ids in cal_push, or
                                (until one complete removeSent run) with a known calendar or removed cal_push records.
     TBCal.removeSent()       → v0.13.004 F-119: "Remove sent plans". Lists ALL events of "Time Budget plans" (every page) and
                                deletes the planned blocks (description 'Planned in Time Budget.', plus ids in cal_push). Dates
                                the user created (calendar_date.gid) and any other event stay. Call from a tap. Resolves
                                { deleted }. Stops halfway → rejects; tapping again continues. No calendar id, or Google doesn't know it → .type 'nocal'
                                (the permission does not allow looking the calendar up by name).
     TBCal.removeSent(undo)   → F-152: an object passed in is filled with what was taken out (also when it stops halfway).
     TBCal.restoreSent(undo)  → F-152: its Undo: makes the deleted blocks again from that object (Google gives new event ids) and
                                puts the records back. Stops halfway → rejects; the object keeps what is still missing.
     Every Google call waits and retries on a rate limit (403 rate limit reason / 429); still limited → .type 'ratelimit'.
     TBCal.connect(write)     → ask Google for the calendar permission now (from a tap).
     TBCal.addDates(recs)     → 04q4: app-made calendar_date records ("Sync" in Plans' add row) → events in "Time Budget plans";
                                writes gid (event id) on each record. TBCal.removeDates(gids) takes them out again (Undo / delete).

   Data (synced through TBData records, additive): calendar_date (imported dates, source 'google', id 'gc_<event id>'),
   allday_event (v0.11.013 F-109: all-day events, one per event and day, id 'ga_<event id>_<date>'; never a time block, never sent back),
   cal_push (id = date: { items, ids } = planned blocks an earlier version sent; only read by hasSent / removeSent),
   cal_state (id 'main': { pushCal, sentCleared } = id of the "Time Budget plans" calendar; sentCleared = no planned blocks left).
   Device only: localStorage 'sam10.timeBudget.local.calendar' = { token, tokenExp, scope, lastRun, lastError }. */
(function (root) {
  'use strict';
  const SCOPE_READ = 'https://www.googleapis.com/auth/calendar.events.owned.readonly';
  const SCOPE_WRITE = 'https://www.googleapis.com/auth/calendar.app.created';
  const API = 'https://www.googleapis.com/calendar/v3';
  const LKEY = 'sam10.timeBudget.local.calendar';
  const CAL_NAME = 'Time Budget plans';
  const PLANNED = 'Planned in Time Budget.';        // description of a planned block (calendar.logic.js eventBody)
  const WAITS = [1000, 2000, 4000, 8000, 16000];    // ms between tries when Google says "rate limit"
  // what restoreSent copies from a deleted event (no guests: nobody is ever invited)
  const KEPT = ['summary', 'description', 'location', 'start', 'end', 'recurrence', 'transparency', 'visibility', 'colorId', 'reminders', 'extendedProperties'];
  const copyOf = ev => ({ id: ev.id, body: KEPT.reduce((o, f) => { if (ev[f] !== undefined) o[f] = ev[f]; return o; }, {}) });

  function createCal(deps) {
    const L = deps.logic, data = deps.data, ls = deps.ls, now = deps.now || (() => Date.now());
    const auth = deps.auth;
    const sleep = ms => (deps.sleep ? deps.sleep(ms) : new Promise(done => setTimeout(done, ms)));
    const localDay = () => { const d = new Date(now()); if (d.getHours() < 4) d.setDate(d.getDate() - 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
    const today = deps.today || (() => (deps.dayKey ? deps.dayKey() : localDay()));   // app day: 04:00 → 04:00
    const daystart = () => data.setting('daystart', '04:00');
    const tz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { return undefined; } };

    const readSt = () => { try { return JSON.parse(ls.getItem(LKEY)) || {}; } catch (e) { return {}; } };
    const saveSt = st => { try { ls.setItem(LKEY, JSON.stringify(st)); } catch (e) { /* ignore */ } };
    const patchSt = ch => { const st = Object.assign(readSt(), ch); saveSt(st); return st; };
    const err = (type, msg) => Object.assign(new Error(msg || type), { type });
    // v0.12.001 F-119: plans are not sent any more → a send an earlier version still had waiting is dropped
    { const st = readSt(); if ('pending' in st) { if (st.pending) st.lastError = ''; delete st.pending; saveSt(st); } }
    try { ls.removeItem('sam10.timeBudget.local.plansPush'); ls.removeItem('sam10.timeBudget.local.plansPush.sending'); } catch (e) { /* ignore */ }

    const mode = () => data.setting('calsync', 'off');
    const needScopes = write => (write ? [SCOPE_READ, SCOPE_WRITE] : [SCOPE_READ]);
    const hasScopes = (st, list) => list.every(s => String(st.scope || '').split(' ').includes(s));
    const tokenOk = (st, list) => !!st.token && now() < (st.tokenExp || 0) - 60000 && hasScopes(st, list);
    const hint = () => { try { return (JSON.parse(ls.getItem('sam10.timeBudget.sync')) || {}).email || undefined; } catch (e) { return undefined; } };

    /* interactive = called from a tap. quiet = a tap happened elsewhere; try without asking again. */
    async function token(write, how) {
      const list = needScopes(write), st = readSt();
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
      for (let i = 0; ; i++) {
        try { res = await deps.fetch(url, Object.assign({}, init, { headers: Object.assign({ Authorization: 'Bearer ' + tok }, init.body ? { 'Content-Type': 'application/json' } : {}, init.headers || {}) })); }
        catch (e) { throw err('offline', 'No connection to Google Calendar.'); }
        if (res.ok || !(await rateLimited(res))) break;
        if (i >= WAITS.length) throw Object.assign(err('ratelimit', 'Google is busy. Try again in a minute.'), { status: res.status });
        await sleep(WAITS[i]);
      }
      if (!res.ok) {
        if (res.status === 401) { patchSt({ token: null, tokenExp: 0 }); throw Object.assign(err('expired', 'Google sign-in ran out; tap Sync now.'), { status: 401 }); }
        if (res.status === 403) throw Object.assign(err('denied', 'Google Calendar said no (permission or Calendar API not switched on).'), { status: 403 });
        throw Object.assign(err(res.status === 404 || res.status === 410 ? 'missing' : 'calendar', 'Google Calendar answered ' + res.status), { status: res.status });
      }
      return res.status === 204 ? null : res.json();
    }

    async function rateLimited(res) {
      if (res.status === 429) return true;
      if (res.status !== 403) return false;
      try { const b = await res.json(); return ((b.error && b.error.errors) || []).some(x => /^(userR|r)ateLimitExceeded$/.test(x.reason)); }
      catch (e) { return false; }
    }

    /* every event of one calendar, past and future. null = that calendar is gone. */
    async function allEvents(tok, calId) {
      const out = []; let page = null;
      try {
        do {
          const r = await call(tok, API + '/calendars/' + encodeURIComponent(calId) + '/events?maxResults=2500' + (page ? '&pageToken=' + encodeURIComponent(page) : ''));
          (r.items || []).forEach(e => out.push(e));
          page = r.nextPageToken || null;
        } while (page);
      } catch (e) { if (e.type === 'missing') return null; throw e; }
      return out;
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
      const oldDays = data.list('allday_event');
      const plan = L.importPlan(data.list('calendar_date'), events, win, { daystart: daystart(), allDay: oldDays });
      let added = 0, changed = 0;
      plan.put.forEach(r => { if (data.get('calendar_date', r.id)) changed++; else added++; data.put('calendar_date', r); });
      plan.remove.forEach(id => data.remove('calendar_date', id));
      // v0.11.013 F-109: all-day events, counted once per event (not once per day)
      const gone = new Set(plan.allDay.remove), had = new Set(oldDays.map(r => r.sourceId));
      const has = new Set(oldDays.filter(r => !gone.has(r.id)).concat(plan.allDay.put).map(r => r.sourceId));
      plan.allDay.put.forEach(r => data.put('allday_event', r));
      gone.forEach(id => data.remove('allday_event', id));
      const touched = new Set(plan.allDay.put.concat(oldDays.filter(r => gone.has(r.id))).map(r => r.sourceId));
      let removed = plan.remove.length;
      touched.forEach(id => { if (!had.has(id)) added++; else if (!has.has(id)) removed++; else changed++; });
      return { added, changed, removed, skipped: plan.skipped, from: win.from, to: win.to };
    }

    async function guarded(fn) {
      try { const r = await fn(); patchSt({ lastError: '' }); return r; }
      catch (e) { if (e.type !== 'needtap') patchSt({ lastError: e.message }); throw e; }
    }

    let waitingTap = false, triedQuiet = false;
    const api = {
      SCOPE_READ, SCOPE_WRITE, CAL_NAME,
      status() { const st = readSt(); return { mode: mode(), lastRun: st.lastRun || null, lastAt: Math.max((st.lastRun && st.lastRun.at) || 0, st.lastNow || 0) || null, lastError: st.lastError || '', connected: tokenOk(st, needScopes(false)) }; },
      connect(write) { return guarded(() => token(write, 'tap')); },

      async syncNow() {
        return guarded(async () => {
          const r = await runImport(L.window('now', today()), 'tap');
          patchSt({ lastNow: now() });
          return r;
        });
      },

      async auto(how) {
        const m = mode(), st = readSt();
        if (!L.isDue(m, st.lastRun, today())) return null;
        try {
          const r = await guarded(() => runImport(L.window(m, today()), how));
          patchSt({ lastRun: { day: today(), at: now() } });
          waitingTap = false;
          return r;
        } catch (e) {
          if (e.type === 'needtap' || e.type === 'expired') waitingTap = true;
          return null;
        }
      },

      hasSent() {
        if (data.list('cal_push').some(r => (r.ids || []).length)) return true;
        const s = data.get('cal_state', 'main');
        if (s && s.sentCleared) return false;
        return !!(s && s.pushCal) || data.list('cal_push', { withDeleted: true }).some(r => r.deleted);   // records gone, blocks maybe not
      },
      async removeSent(undo) {
        if (!api.hasSent()) return { deleted: 0 };
        return guarded(async () => {
          const s = data.get('cal_state', 'main'), calId = s && s.pushCal;   // never ownCal: no new calendar just to empty it
          if (!calId) throw err('nocal', 'Calendar "' + CAL_NAME + '" not found.');
          const tok = await token(true, 'tap');
          const events = await allEvents(tok, calId);
          if (!events) throw err('nocal', 'Calendar "' + CAL_NAME + '" not found.');   // deleted by hand, or another Google account: never "removed"
          const keep = new Set(data.list('calendar_date').map(r => r.gid).filter(Boolean));   // the user's own dates stay
          const sentIds = new Set(data.list('cal_push').reduce((all, r) => all.concat(r.ids || []), []));
          let n = 0;
          if (undo) Object.assign(undo, { calId, events: [], push: data.list('cal_push'), cleared: !!s.sentCleared });
          for (const ev of events) {
            if (keep.has(ev.id) || !(sentIds.has(ev.id) || String(ev.description || '').trim() === PLANNED)) continue;
            if (await delEvent(tok, calId, ev.id)) { n++; if (undo) undo.events.push(copyOf(ev)); }
            data.list('cal_push').filter(r => (r.ids || []).includes(ev.id)).forEach(r => {
              const ids = r.ids.filter(id => id !== ev.id);
              if (ids.length) data.patch('cal_push', r.id, { ids }); else data.remove('cal_push', r.id);
            });
          }
          data.list('cal_push').forEach(r => data.remove('cal_push', r.id));   // ids that were no longer at Google
          data.put('cal_state', Object.assign({}, data.get('cal_state', 'main'), { id: 'main', pushCal: calId, sentCleared: true }));
          return { deleted: n };
        });
      },

      async restoreSent(undo) {
        if (!undo || !undo.calId) return { restored: 0 };
        return guarded(async () => {
          const reopen = () => {   // "Remove sent plans" shows again
            if (!undo.cleared) data.put('cal_state', Object.assign({}, data.get('cal_state', 'main'), { id: 'main', pushCal: undo.calId, sentCleared: false }));
          };
          const record = (oldId, newId) => undo.push.filter(p => (p.ids || []).includes(oldId)).forEach(p => {
            const now_ = data.get('cal_push', p.id) || Object.assign({}, p, { ids: [] });
            const o = Object.assign({}, now_, { ids: (now_.ids || []).concat(newId) }); delete o.u;
            data.put('cal_push', o);
          });
          let n = 0;
          if (undo.events.length) {
            const tok = await token(true, 'tap');
            while (undo.events.length) {
              const ev = undo.events[0];
              let made;
              try { made = await call(tok, API + '/calendars/' + encodeURIComponent(undo.calId) + '/events', { method: 'POST', body: JSON.stringify(ev.body) }); }
              catch (e) { if (e.type === 'missing') throw err('nocal', 'Calendar "' + CAL_NAME + '" not found.'); throw e; }
              undo.events.shift(); n++;
              record(ev.id, made.id); reopen();
            }
          }
          reopen();
          return { restored: n };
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
      const c = await call(tok, API + '/calendars', { method: 'POST', body: JSON.stringify({ summary: CAL_NAME, description: 'Plans sent from the Time Budget app. Safe to hide or delete.', timeZone: tz() }) });
      // a first calendar, made with no trace of an earlier send, holds no planned blocks
      const fresh = !s && !data.list('cal_push', { withDeleted: true }).length;
      data.put('cal_state', Object.assign({}, s || { id: 'main' }, { id: 'main', pushCal: c.id }, fresh ? { sentCleared: true } : {}));
      return c.id;
    }
    async function delEvent(tok, calId, id) {
      try { await call(tok, API + '/calendars/' + encodeURIComponent(calId) + '/events/' + encodeURIComponent(id), { method: 'DELETE' }); return true; }
      catch (e) { if (e.type !== 'missing') throw e; return false; }   // already gone (deleted by hand) = fine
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
