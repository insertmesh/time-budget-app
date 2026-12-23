/* Time Budget – Google Calendar sync, pure logic (step 05b_calendar, 2026-12-02). No browser, no network:
   everything here is plain data in → data out, so node tests can check it (tests\calendar.test.js).
   The browser part (sign-in, Google calls, storing records) is calendar.js next to this file.

   What it does:
     window(mode, todayIso)            → { from, to } app days to import ('now' = today → end of this month, 'daily' = today + 30 days,
                                          'monthly' = today → end of this month)
     isDue(mode, lastRun, todayIso)    → true when the automatic import should run again (daily: new app day; monthly: new month)
     eventToDate(ev, opts)             → one Google event → { id, date, start, dur, d, sourceId } or null (skipped)
     allDayOf(ev)                      → one all-day Google event → { sourceId, from, to (last day), d } or null (v0.11.013 F-109)
    importPlan(existing, events, win, opts) → { put: [calendar_date], remove: [id], skipped: n,
                                                allDay: { put: [allday_event], remove: [id] } } = what to change in TBData
     planItems(date, segs, blocks, titleOf) → Plans' laid-out day → [{ title, date, start, end }] to send to the calendar
     eventBody(item, tz)               → a Google event body for one item (on the app's own "Time Budget plans" calendar)

   Times: app day = 'YYYY-MM-DD' running from daystart (default 04:00) to the next daystart. start = minutes since that
   date's midnight (after midnight > 1440), like Plans (Decision: "fixed" blocks keep their time). */
(function (root) {
  'use strict';
  const SOURCE = 'google';                 // calendar_date.source for imported dates (Journey's own dates use 'journey')
  const ID_PREFIX = 'gc_';
  const ALLDAY_PREFIX = 'ga_';             // allday_event records, one per event and day
  const MAX_MIN = 16 * 60;                 // longer timed events (trips, "all week") are not day blocks → skipped
  const DEFAULT_K = 'a05';                 // Chores: unknown dates land here, marked "new" so the user picks the real category

  const pad = n => String(n).padStart(2, '0');
  const isoOf = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const parseIso = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parseIso(s); d.setDate(d.getDate() + n); return isoOf(d); };
  const endOfMonth = s => { const d = parseIso(s); return isoOf(new Date(d.getFullYear(), d.getMonth() + 1, 0)); };
  const hm = s => { const [h, m] = String(s || '04:00').split(':').map(Number); return h * 60 + (m || 0); };

  /* Local Date of an app day's start (date at daystart). */
  function dayStartDate(iso, daystart) { const d = parseIso(iso); d.setMinutes(hm(daystart)); return d; }

  function window_(mode, today) {
    if (mode === 'daily') return { from: today, to: addDays(today, 30) };
    return { from: today, to: endOfMonth(today) };   // 'now' and 'monthly'
  }

  /* lastRun = { day: 'YYYY-MM-DD' } of the last automatic import (or null). */
  function isDue(mode, lastRun, today) {
    if (mode !== 'daily' && mode !== 'monthly') return false;
    if (!lastRun || !lastRun.day) return true;
    if (mode === 'daily') return lastRun.day !== today;
    return lastRun.day.slice(0, 7) !== today.slice(0, 7);
  }

  // cancelled, declined, or made by this app (plans sent to the calendar)
  function notMine(ev) {
    if (!ev || ev.status === 'cancelled') return true;
    if ((ev.attendees || []).some(a => a.self && a.responseStatus === 'declined')) return true;
    const p = ev.extendedProperties && ev.extendedProperties.private;
    return !!(p && p.tb);
  }

  /* v0.11.013 F-109: an all-day event (birthday, trip). "Free" is Google's default for these, so it does not skip them.
     Google's end date is exclusive → `to` is the last day it is on. */
  function allDayOf(ev) {
    const DAY = /^\d{4}-\d{2}-\d{2}$/;
    if (notMine(ev) || !ev.start || !DAY.test(ev.start.date || '')) return null;
    const from = ev.start.date, end = ev.end && DAY.test(ev.end.date || '') ? addDays(ev.end.date, -1) : from;
    return { sourceId: ev.id, from, to: end < from ? from : end, d: (ev.summary || 'All-day event').trim() };
  }

  /* Google gives local wall time with an offset ("2026-12-05T09:30:00+01:00"); new Date() turns it into this device's time. */
  function eventToDate(ev, opts) {
    opts = opts || {};
    if (notMine(ev)) return null;
    if (!ev.start || !ev.start.dateTime || !ev.end || !ev.end.dateTime) return null;     // all-day events are not time blocks (allDayOf)
    if (ev.transparency === 'transparent') return null;                                   // marked "free" in the calendar
    const s = new Date(ev.start.dateTime), e = new Date(ev.end.dateTime);
    if (isNaN(s) || isNaN(e)) return null;
    const dur = Math.round((e - s) / 60000);
    if (dur <= 0 || dur > MAX_MIN) return null;
    const ds = hm(opts.daystart);
    const local = new Date(s); if (local.getHours() * 60 + local.getMinutes() < ds) local.setDate(local.getDate() - 1);
    const date = isoOf(local);
    const start = s.getHours() * 60 + s.getMinutes() + (isoOf(s) !== date ? 1440 : 0);   // wall clock; > 1440 for 00:00–04:00 of the next calendar day
    return { id: ID_PREFIX + String(ev.id).replace(/[^A-Za-z0-9_-]/g, '_'), date, start, dur: Math.max(5, dur), d: (ev.summary || 'Calendar date').trim(), sourceId: ev.id };
  }

  /* Category for a new date: the category the user gave the last date with the same title, else DEFAULT_K. */
  function guessK(title, existing) {
    const t = String(title || '').trim().toLowerCase();
    const same = (existing || []).filter(r => r.k && r.approved !== false && String(r.d || '').trim().toLowerCase() === t)
      .sort((a, b) => (b.u || 0) - (a.u || 0))[0];
    return same ? { k: same.k, sub: same.sub || null, known: true } : { k: DEFAULT_K, sub: null, known: false };
  }

  /* existing = TBData.list('calendar_date'); events = Google events of the window; win = { from, to }.
     Rules:
       1. Only records with source 'google' are changed or removed (Journey dates and older records stay).
       2. Only dates inside the window are touched; the past (before today) is never changed.
       3. New event → new record, approved:false ("new" tag in Plans), category from guessK.
       4. Known event with a new time/length/title/date → updated; the user's category (k, sub) and approval stay.
       5. A 'google' record in the window whose event is gone (deleted, cancelled, declined, now all-day) → removed.
     v0.11.013 F-109: all-day events → one allday_event record per day in the window (opts.allDay = the existing ones);
     same rules: changed → written again, gone → removed, days before the window stay. */
  function importPlan(existing, events, win, opts) {
    existing = existing || [];
    const inWin = d => d >= win.from && d <= win.to;
    const byId = {}; existing.forEach(r => { byId[r.id] = r; });
    const seen = new Set(), put = [];
    const oldDays = opts && opts.allDay || [], dayById = {}, daySeen = new Set(), dayPut = [];
    oldDays.forEach(r => { dayById[r.id] = r; });
    let skipped = 0;
    (events || []).forEach(ev => {
      const x = eventToDate(ev, opts);
      if (!x) {
        const a = allDayOf(ev);
        if (!a) { skipped++; return; }
        for (let d = a.from > win.from ? a.from : win.from; d <= a.to && d <= win.to; d = addDays(d, 1)) {
          const id = ALLDAY_PREFIX + String(a.sourceId).replace(/[^A-Za-z0-9_-]/g, '_') + '_' + d, old = dayById[id];
          if (daySeen.has(id)) continue;
          daySeen.add(id);
          if (!old || old.d !== a.d) dayPut.push({ id, date: d, d: a.d, sourceId: a.sourceId, source: SOURCE });
        }
        return;
      }
      if (!inWin(x.date) || seen.has(x.id)) return;
      seen.add(x.id);
      const old = byId[x.id];
      if (!old) {
        const g = guessK(x.d, existing);
        put.push({ id: x.id, date: x.date, k: g.k, sub: g.sub, d: x.d, start: x.start, dur: x.dur, approved: false, sourceId: x.sourceId, source: SOURCE });
      } else if (old.date !== x.date || old.start !== x.start || old.dur !== x.dur || old.d !== x.d) {
        put.push(Object.assign({}, old, { date: x.date, start: x.start, dur: x.dur, d: x.d }));
      }
    });
    const remove = existing.filter(r => r.source === SOURCE && inWin(r.date) && !seen.has(r.id)).map(r => r.id);
    const dayRemove = oldDays.filter(r => r.source === SOURCE && inWin(r.date) && !daySeen.has(r.id)).map(r => r.id);
    return { put, remove, skipped, allDay: { put: dayPut, remove: dayRemove } };
  }

  /* segs = PL.layoutDay(plan) result, blocks = plan.blocks. Calendar dates and gaps are not sent back.
     titleOf(block) → the text shown in Plans (e.g. "Work · Emails"). */
  function planItems(date, segs, blocks, titleOf) {
    const out = [];
    (segs || []).forEach(s => {
      if (s.i == null) return;
      const x = blocks[s.i]; if (!x || x.cal || !(s.end > s.start)) return;
      const last = out[out.length - 1];
      if (last && last.blockI === s.i && last.end === s.start) { last.end = s.end; return; }   // a block split around a fixed date
      out.push({ title: titleOf ? titleOf(x) : (x.d || x.k), date, start: s.start, end: s.end, blockI: s.i });
    });
    return out.map(o => ({ title: o.title, date: o.date, start: o.start, end: o.end }));
  }

  /* Local wall time of an app-day minute → RFC 3339 with this device's offset (Google needs an offset or a timeZone). */
  function stamp(iso, min) {
    const d = parseIso(iso); d.setMinutes(min);
    const off = -d.getTimezoneOffset(), sign = off >= 0 ? '+' : '-', a = Math.abs(off);
    return isoOf(d) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':00' + sign + pad(Math.floor(a / 60)) + ':' + pad(a % 60);
  }

  function eventBody(item, tz) {
    const b = {
      summary: item.title,
      start: { dateTime: stamp(item.date, item.start) },
      end: { dateTime: stamp(item.date, item.end) },
      description: 'Planned in Time Budget.',
      transparency: 'transparent',                    // plans don't make you "busy" for other people
      reminders: { useDefault: false },               // no phone ping for every planned block
      extendedProperties: { private: { tb: '1', tbDay: item.date } }
    };
    if (tz) { b.start.timeZone = tz; b.end.timeZone = tz; }
    return b;
  }

  /* Short texts shared by Plans and Settings. */
  function resultText(r) {
    if (!r) return 'nothing to do';
    const p = [];
    if (r.added) p.push(r.added + ' new'); if (r.changed) p.push(r.changed + ' moved'); if (r.removed) p.push(r.removed + ' removed');
    return p.length ? p.join(', ') : 'no new dates';
  }
  function errorText(e) {
    const t = e && e.type;
    if (t === 'denied') return 'Google said no: ' + e.message;
    if (t === 'offline') return 'No connection. Try again when online.';
    if (t === 'popup_closed' || t === 'popup_failed_to_open') return 'Google\'s window was closed or blocked. Tap again.';
    if (t === 'expired' || t === 'needtap') return 'Sign-in ran out. Tap "Sync now" again.';
    return 'Calendar sync failed: ' + ((e && e.message) || 'unknown error');
  }
  function statusText(st, nowMs) {
    if (!st) return '';
    if (st.lastError) return 'Last try failed: ' + st.lastError;
    if (st.pending) return 'Plans waiting to be sent to the calendar.';
    if (!st.lastAt) return 'Last import: never';
    const d = new Date(st.lastAt), n = new Date(nowMs || Date.now());
    const hhmm = pad(d.getHours()) + ':' + pad(d.getMinutes());
    return 'Last import: ' + (isoOf(d) === isoOf(n) ? 'today ' + hhmm : isoOf(d) + ' ' + hhmm);
  }

  const api = { resultText, errorText, statusText, SOURCE, ID_PREFIX, ALLDAY_PREFIX, allDayOf, DEFAULT_K, MAX_MIN, window: window_, isDue, eventToDate, guessK, importPlan, planItems, eventBody, stamp, addDays, endOfMonth, dayStartDate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TBCalLogic = api;
})(typeof self !== 'undefined' ? self : this);
