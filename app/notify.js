/* Time Budget notifications (v0.13.005, F-135). Only while the app is open and visible; no phone notifications.
   The app frame (index.html) runs the one clock (TBNotify.start) and shows every banner above all screens.
   The Tap screen reports "Missed tap" and "Wait ran out" (TBNotify.alert); Settings shows its tests (TBNotify.test).
   A banner closes on a tap or after 6 s; the next one waits until then. A planned moment is taken once (kept on this device)
   and is skipped when the app sees it more than 2 minutes late. The morning Daily check comes when it first becomes due.
   Browser: window.TBNotify · Node: module.exports (the pure parts). */
(function (root) {
  'use strict';
  const MIN = 60000, LATE = 2 * MIN, SHOW = 6000, DONE_KEY = 'sam10.timeBudget.local.notified';
  const TILES = ['a09', 'a08', 'a05', 'a06', 'a01', 'a02', 'a04', 'a03', 'sleep', 'stuck'];
  const NAMES = { a09: 'Work', a08: 'Commute', a05: 'Chores', a06: 'Food', a01: 'Family', a02: 'Friends', a04: 'Hobby', a03: 'Self Care', sleep: 'Sleep', stuck: 'Stuck' };
  const TEXT = { day: 'Morning! Ready to start the day?', check: 'Daily check time.', bed: 'Time to sleep! 🌙' };

  const hmMin = s => { const [h, m] = String(s || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
  const atMin = (iso, min) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d, 0, min).getTime(); };
  const inWindow = (at, now) => now >= at && now - at <= LATE;
  const catOf = e => e.cat || e.tile;
  // something you tapped yourself: not Sleep, not unplanned time, not a tile that started on its own
  const isTap = e => catOf(e) !== 'sleep' && !(e.src === 'unplanned' && !e.cat) && !(e.src === 'auto' && !e.edited && !e.approved);

  /* One app day as planned, with the same plan functions as the Tap screen. o = { data (TBData), PL (TBPlansLogic), iso }
     → { iso, wake: ms, bed: ms, slots: [{ from, to, fixed, name }] } (same activity back to back = one slot) */
  function dayPlan(o) {
    const T = o.data, PL = o.PL, iso = o.iso;
    let wake = hmMin(T.setting('wake', '07:00')), bed = hmMin(T.setting('bed', '22:30')), list = [];
    const names = Object.assign({}, NAMES); T.list('category').forEach(c => { names[c.id] = c.name; });
    try {
      const tpls = {}; T.list('template').forEach(t => { tpls[t.id] = t; });
      const src = PL.planFor(iso, Object.assign({ day: T.get('day', iso), templates: tpls, dayRecords: T.list('day'), calendar: T.list('calendar_date'), wake, bed }, PL.engineCtx(T)));
      if (src && src.wake != null) wake = src.wake;
      if (src && src.bed != null) bed = src.bed;
      if (bed <= wake) bed += 1440;
      const blocks = (src && src.blocks) || [];
      if (blocks.length && blocks.every(b => b.pin != null && b.src)) list = blocks.map(b => ({ k: b.k, d: b.d || null, from: b.pin, to: b.pin + b.dur, fixed: b.src === 'cal' }));
      else if (blocks.length) list = PL.layoutDay(Object.assign({}, src, { wake, bed })).segs.filter(g => g.i != null)
        .map(g => { const b = blocks[g.i]; return { k: b.k, d: b.d || null, from: g.start, to: g.end, fixed: b.pin != null || !!b.cal }; });
    } catch (e) { console.warn('notifications, day plan:', e); }
    if (bed <= wake) bed += 1440;
    const slots = [];
    list.filter(s => TILES.includes(s.k) && s.to > s.from).sort((a, b) => a.from - b.from).forEach(s => {
      const p = slots[slots.length - 1], name = names[s.k] + (s.d ? ' (' + s.d + ')' : '');
      if (p && p.name === name && s.from * MIN + atMin(iso, 0) - p.to <= MIN) { p.to = Math.max(p.to, atMin(iso, s.to)); return; }
      slots.push({ from: atMin(iso, s.from), to: atMin(iso, s.to), fixed: s.fixed, name });
    });
    return { iso, wake: atMin(iso, wake), bed: atMin(iso, bed), slots };
  }

  // "Lunch is over → Chores (dishes) next." · with a lead: "Lunch ends in 5 min → …"
  function nextText(prev, next, now) {
    const left = Math.round((prev.to - now) / MIN);
    return prev.name + (left > 0 ? ' ends in ' + left + ' min' : ' is over') + ' → ' + next.name + ' next.';
  }

  /* What is due at `now`. o = { now, cfg (settings), day (dayPlan), entries() → taps, done {id: ms},
       check() → TBCheckin.due result at now (or null), daystart, chk_am, chk_pm, lead (min), which ('all' | 'fixed') }
     → [{ id, kind, text, banner, sound }] */
  function dueNow(o) {
    const now = o.now, cfg = o.cfg, day = o.day, done = o.done || {}, out = [];
    const banner = k => !!(cfg.notif && cfg['nt_' + k + '_banner']), sound = k => !!(cfg.snd_note_all && cfg['nt_' + k + '_sound']);
    const want = k => banner(k) || sound(k);
    const add = (id, kind, text) => { if (!done[id]) out.push({ id, kind, text, banner: banner(kind), sound: sound(kind) }); };
    const cut = hmMin(o.daystart || '04:00'), entries = () => o.entries() || [];
    const asleep = () => entries().some(e => e.end == null && catOf(e) === 'sleep');

    if (want('day') && inWindow(day.wake, now)) {   // no tap since the day's start or the last Sleep began
      const list = entries();
      const since = list.filter(e => catOf(e) === 'sleep' && e.start <= now).reduce((a, e) => Math.max(a, e.start), atMin(day.iso, cut));
      if (!list.some(e => isTap(e) && e.start >= since && e.start <= now)) add('day|' + day.wake, 'day', TEXT.day);
    }
    if (want('next')) {
      const lead = Math.max(0, +o.lead || 0) * MIN;
      day.slots.forEach((s, i) => {
        if (!i || (o.which === 'fixed' && !s.fixed) || !inWindow(s.from - lead, now)) return;
        add('next|' + s.from, 'next', nextText(day.slots[i - 1], s, now));
      });
    }
    if (want('check')) {
      const am = atMin(day.iso, Math.max(cut, hmMin(o.chk_am || '08:00')));
      let pm = hmMin(o.chk_pm || '20:00'); if (pm < cut) pm += 1440;
      const pmAt = atMin(day.iso, pm), amId = 'check|' + day.iso + '|am', pmId = 'check|' + pmAt;
      if (inWindow(pmAt, now)) { if (!done[pmId]) { const d = o.check(); if (d && d.kind === 'evening') add(pmId, 'check', TEXT.check); } }
      else if (now >= am && now < pmAt && !done[amId]) { const d = o.check(); if (d && d.kind === 'morning') add(amId, 'check', TEXT.check); }
    }
    if (want('bed') && inWindow(day.bed, now) && !asleep()) add('bed|' + day.bed, 'bed', TEXT.bed);
    return out;
  }

  /* One banner at a time. io = { show(text, close), hide(), later(fn, ms) → id, cancel(id) }. item = { kind, text, play };
     no text = nothing to show: the sound plays at once. */
  function queue(io) {
    const wait = [];
    let cur = null, timer = null;
    function close() { if (!cur) return; io.cancel(timer); cur = null; io.hide(); pump(); }
    function pump() {
      if (cur || !wait.length) return;
      cur = wait.shift();
      io.show(cur.text, close);
      timer = io.later(close, SHOW);
      if (cur.play) cur.play();
    }
    return {
      add(item) { if (!item.text) { if (item.play) item.play(); return; } wait.push(item); pump(); },
      replace(item) { wait.length = 0; close(); this.add(item); },   // ▶ test: the new one at once
      drop() { wait.length = 0; },
      close,
      get waiting() { return wait.length; }
    };
  }

  const pure = { LATE, SHOW, DONE_KEY, TEXT, dayPlan, nextText, dueNow, queue };
  if (typeof module !== 'undefined' && module.exports) { module.exports = pure; return; }

  /* ---------- the page part ---------- */
  const doc = root.document;
  let el = null;
  function show(text, close) {
    if (!el) {
      const css = doc.createElement('style');
      css.textContent = '.tbn{position:absolute;left:10px;right:10px;top:10px;z-index:100;background:var(--surface,#fff);color:var(--ink,#1D2927);border:1px solid var(--line,#DCE3DF);border-radius:16px;padding:10px 12px;font-size:14px;line-height:1.5;text-align:left;cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.18);transform:translateY(-130%);visibility:hidden;transition:transform .35s cubic-bezier(.3,1.3,.5,1),visibility 0s .35s;overflow-wrap:anywhere}' +
        '.tbn.show{transform:translateY(0);visibility:visible;transition:transform .35s cubic-bezier(.3,1.3,.5,1)}.tbn span{font-size:13px;color:var(--muted,#5E6D68)}body>.tbn{position:fixed;max-width:420px;margin:0 auto}';
      doc.head.appendChild(css);
      el = doc.createElement('div'); el.className = 'tbn'; el.setAttribute('role', 'status');
      (doc.getElementById('phone') || doc.body).appendChild(el);
    }
    el.textContent = '';
    const head = doc.createElement('b'); head.textContent = 'Time Budget';
    const when = doc.createElement('span'); when.textContent = 'now';
    el.append(head, ' ', when, doc.createElement('br'), text);
    el.onclick = close;
    void el.offsetWidth;                               // so the slide-in runs also for a new element
    el.classList.add('show');
  }
  const local = queue({ show, hide: () => { if (el) el.classList.remove('show'); }, later: (f, ms) => setTimeout(f, ms), cancel: id => clearTimeout(id) });

  // the app frame's queue, from inside one of its screens; else null
  const frame = () => { try { return root.parent && root.parent !== root && root.parent.TBNotify ? root.parent.TBNotify : null; } catch (e) { return null; } };
  function send(how, item) {
    const top = frame();
    if (top) { top[how](item); return; }
    if (root.parent && root.parent !== root && root.location.protocol === 'file:') {   // opened from disk: frames can only send messages
      root.parent.postMessage({ tbNotify: { how, kind: item.kind, text: item.text } }, '*');
      if (item.play) item.play();
      return;
    }
    api[how](item);
  }

  const api = Object.assign({}, pure, {
    add(item) { if (!doc.hidden) local.add(item); },
    replace(item) { local.replace(item); },
    // Tap screen: textFn is only asked when the banner is on. kind: 'missed' | 'wait'
    alert(kind, textFn, play) {
      const T = root.TBData, snd = root.TBSounds; if (!T || !snd) { if (play) play(); return; }
      const cfg = snd.read((k, d) => T.setting(k, d));
      send('add', { kind, text: T.setting('notif', true) !== false && cfg['nt_' + kind + '_banner'] ? textFn() : null, play });
    },
    test(item) { send('replace', item); },
    // the clock: only the app frame calls this
    start() {
      const T = root.TBData, snd = root.TBSounds; if (!T || !snd) return;
      let version = 0, key = '', cache = null, checkKey = '', checkHit = null;
      const readDone = () => { try { return JSON.parse(root.localStorage.getItem(DONE_KEY)) || {}; } catch (e) { return {}; } };
      function settings(now) {                          // read once a minute and after a change
        const k = Math.floor(now / MIN) + '|' + version;
        if (k === key) return cache;
        const all = {}; T.list('setting').forEach(r => { all[r.id] = r.value; });
        const get = (n, d) => (n in all ? all[n] : d);
        const cfg = Object.assign(snd.read(get), { notif: get('notif', true) !== false && get('notif', true) !== 'false' });
        snd.use(get, 'assets/sounds/');
        const yes = v => v === true || v === 'true';
        if (root.TBHaptics) root.TBHaptics.configure({ vibrate: get('vibrate', true), pattern: get('vibpat', 'short'), always: yes(get('vibalways', false)) });
        const daystart = get('daystart', '04:00');
        const d = new Date(now - hmMin('04:00') * MIN), iso = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');   // the app's day, as on the Tap screen
        key = k;
        return (cache = { cfg, daystart, day: dayPlan({ data: T, PL: root.TBPlansLogic, iso }), chk_am: get('chk_am', '08:00'), chk_pm: get('chk_pm', '20:00'), lead: get('al_next_lead', '0'), which: get('al_next_which', 'all') });
      }
      function check(now) {                             // the same rule as the Tap screen's "Daily check?" button
        const C = root.TBCheckin, k = Math.floor(now / MIN) + '|' + version;
        if (!C) return null;
        if (k === checkKey) return checkHit;
        checkKey = k; checkHit = null;
        try {
          const g = C.gather({ data: T, PL: root.TBPlansLogic, PE: root.TBPlanEngine, SL: root.TBSleep, now });
          const left = C.toDo({ rows: g.rows, reopen: g.reopen, items: g.all, answers: g.answers });
          checkHit = C.due({ now, daystart: g.daystart, chk_am: g.chk_am, chk_pm: g.chk_pm, entries: g.entries, checkins: g.checkins, open: left.open, plan: left.plan, gapsToday: g.gapsToday });
        } catch (e) { console.warn('notifications, daily check:', e); }
        return checkHit;
      }
      function tick() {
        if (doc.hidden) return;
        const now = Date.now(), s = settings(now), done = readDone();
        let taps = null;
        const due = dueNow(Object.assign({ now, done, entries: () => taps || (taps = T.entries()), check: () => check(now) }, s));
        if (!due.length) return;
        due.forEach(n => { done[n.id] = now; });
        Object.keys(done).forEach(id => { if (now - done[id] > 3 * 1440 * MIN) delete done[id]; });
        try { root.localStorage.setItem(DONE_KEY, JSON.stringify(done)); } catch (e) { return; }   // not kept = not shown, so never twice
        due.forEach(n => {
          if (root.TBHaptics) root.TBHaptics.alertFor(n.sound);
          local.add({ kind: n.kind, text: n.banner ? n.text : null, play: n.sound ? () => snd.ring(n.kind) : null });
        });
      }
      T.onChange(() => { version++; });
      root.addEventListener('message', e => {
        const m = e.data && e.data.tbNotify;
        if (m && (m.how === 'add' || m.how === 'replace')) api[m.how]({ kind: m.kind, text: m.text == null ? null : String(m.text) });
      });
      doc.addEventListener('visibilitychange', () => { if (doc.hidden) local.drop(); else tick(); });
      setTimeout(tick, 1500); setInterval(tick, 1000);
    }
  });
  root.TBNotify = api;
})(typeof self !== 'undefined' ? self : this);
