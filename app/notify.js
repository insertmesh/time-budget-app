/* Time Budget notifications (v0.13.005, F-135). Only while the app is open and visible; no phone notifications.
   Two alerts: "Missed tap" (reported by the Tap screen, TBNotify.alert) and "Daily check" (from the clock here).
   The app frame (index.html) runs the one clock (TBNotify.start) and shows every banner above all screens; Settings shows
   its tests (TBNotify.test). Banner, sound and vibration are switched separately (TBSounds.outputs).
   A banner closes on a tap or after 6 s; the next one waits until then. A planned moment is taken once (kept on this device)
   and is skipped when the app sees it more than 2 minutes late. The morning Daily check comes when it first becomes due.
   Browser: window.TBNotify · Node: module.exports (the pure parts). */
(function (root) {
  'use strict';
  const MIN = 60000, LATE = 2 * MIN, SHOW = 6000, DONE_KEY = 'sam10.timeBudget.local.notified';
  const TEXT = { check: 'Daily check time.' };
  const sounds = () => (typeof module !== 'undefined' && module.exports ? require('./sounds.js') : root.TBSounds);

  const hmMin = s => { const [h, m] = String(s || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
  const atMin = (iso, min) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d, 0, min).getTime(); };
  const inWindow = (at, now) => now >= at && now - at <= LATE;

  /* What is due at `now`. o = { now, cfg (switches, TBSounds.read), iso (the app day), done {id: ms},
       check() → TBCheckin.due result at now (or null), daystart, chk_am, chk_pm }
     → [{ id, kind, text, banner, sound, vib }] */
  function dueNow(o) {
    const now = o.now, done = o.done || {}, out = [];
    const does = sounds().outputs(o.cfg, 'check');
    if (!(does.banner || does.sound || does.vib)) return out;
    const add = id => { if (!done[id]) out.push(Object.assign({ id, kind: 'check', text: TEXT.check }, does)); };
    const cut = hmMin(o.daystart || '04:00');
    const am = atMin(o.iso, Math.max(cut, hmMin(o.chk_am || '08:00')));
    let pm = hmMin(o.chk_pm || '20:00'); if (pm < cut) pm += 1440;
    const pmAt = atMin(o.iso, pm), amId = 'check|' + o.iso + '|am', pmId = 'check|' + pmAt;
    if (inWindow(pmAt, now)) { if (!done[pmId]) { const d = o.check(); if (d && d.kind === 'evening') add(pmId); } }
    else if (now >= am && now < pmAt && !done[amId]) { const d = o.check(); if (d && d.kind === 'morning') add(amId); }
    return out;
  }

  // sound and vibration of one alert, run together when its banner appears (at once without a banner); null = neither
  function effects(does, kind, playSound, buzz) {
    if (!does.sound && !does.vib) return null;
    return () => { if (does.sound && playSound) playSound(); if (does.vib && buzz) buzz(kind); };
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

  const pure = { LATE, SHOW, DONE_KEY, TEXT, dueNow, effects, queue };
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
    // Tap screen: textFn is only asked when the banner is on. kind: 'missed'
    alert(kind, textFn, play) {
      const T = root.TBData, snd = root.TBSounds; if (!T || !snd) { if (play) play(); return; }
      const does = snd.outputs(snd.read((k, d) => T.setting(k, d)), kind);
      send('add', { kind, text: does.banner ? textFn() : null, play: effects(does, kind, play, k => { if (root.TBHaptics) root.TBHaptics.notice(k); }) });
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
        const cfg = snd.read(get);
        snd.use(get, 'assets/sounds/');
        const daystart = get('daystart', '04:00');
        const d = new Date(now - hmMin('04:00') * MIN), iso = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');   // the app's day, as on the Tap screen
        key = k;
        return (cache = { cfg, daystart, iso, chk_am: get('chk_am', '08:00'), chk_pm: get('chk_pm', '20:00') });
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
        const due = dueNow(Object.assign({ now, done, check: () => check(now) }, s));
        if (!due.length) return;
        due.forEach(n => { done[n.id] = now; });
        Object.keys(done).forEach(id => { if (now - done[id] > 3 * 1440 * MIN) delete done[id]; });
        try { root.localStorage.setItem(DONE_KEY, JSON.stringify(done)); } catch (e) { return; }   // not kept = not shown, so never twice
        due.forEach(n => {
          local.add({ kind: n.kind, text: n.banner ? n.text : null, play: effects(n, n.kind, () => snd.ring(n.kind), k => { if (root.TBHaptics) root.TBHaptics.notice(k); }) });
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
