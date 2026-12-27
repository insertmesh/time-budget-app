/* Settings screen logic (04h): backup export / import. Pure functions, tested in tests\settings.test.js.
   A backup = both data keys of this browser: the taps (sam10.timeBudget.v1) and all other records (sam10.timeBudget.records).
   Sync state and device-only keys (sam10.timeBudget.sync, .local.*) are never exported. */
(function (root) {
  'use strict';
  const KEY = 'sam10.timeBudget.v1', RKEY = 'sam10.timeBudget.records';
  const parse = s => { try { return JSON.parse(s); } catch (e) { return null; } };

  function makeBackup(ls, now) {
    return { app: 'time-budget', kind: 'backup', version: 1, at: new Date(now || Date.now()).toISOString(), taps: parse(ls.getItem(KEY)), records: parse(ls.getItem(RKEY)) || {} };
  }
  function count(recs) { let n = 0; Object.keys(recs || {}).forEach(t => Object.values(recs[t] || {}).forEach(r => { if (!r.deleted) n++; })); return n; }
  function readBackup(text) {
    const d = parse(text);
    if (!d || d.app !== 'time-budget' || d.kind !== 'backup') return { ok: false, error: 'This is not a Time Budget backup file.' };
    if (d.taps != null && (typeof d.taps !== 'object' || !Array.isArray(d.taps.entries))) return { ok: false, error: 'The taps in this file look broken; nothing was changed.' };
    if (typeof d.records !== 'object' || Array.isArray(d.records)) return { ok: false, error: 'The records in this file look broken; nothing was changed.' };
    return { ok: true, data: d, taps: d.taps ? d.taps.entries.length : 0, records: count(d.records), at: String(d.at || '').slice(0, 16).replace('T', ' ') };
  }
  function applyBackup(ls, d) {
    if (d.taps) ls.setItem(KEY, JSON.stringify(d.taps)); else ls.removeItem(KEY);
    ls.setItem(RKEY, JSON.stringify(d.records || {}));
  }

  /* 04q6 (2026-12-03): plan settings the engine reads (app/data/plan_engine.js → TBPlanEngine.SETTINGS).
     PLAN_DEF is a copy for when the engine file is not loaded (tests check it still matches the engine).
     Stored types match the engine: numbers in minutes (workmin, workfrom, workto), booleans. */
  // v0.11.007 F-095: workfixed (false = "No fixed hours") and workdays (weekday digits, Mon = 0 … Sun = 6; '01234' = Mon–Fri)
  const PLAN_KEYS = ['slider', 'autofill', 'workmin', 'workfrom', 'workto', 'workfixed', 'workdays'];
  const PLAN_DEF = { slider: 'low', autofill: true, workmin: 480, workfrom: 540, workto: 1080, workfixed: true, workdays: '01234' };
  const NUM_KEYS = ['workmin', 'workfrom', 'workto'], BOOL_KEYS = ['autofill', 'workfixed'];
  // workdays → the stored form: unique digits 0–6, sorted ('4310' → '0134'); nothing readable → Mon–Fri. Old settings without it → Mon–Fri.
  function workdaysStr(v) {
    const s = Array.isArray(v) ? v.join('') : String(v == null ? '' : v);
    const out = [...new Set(s.replace(/[^0-6]/g, '').split(''))].sort().join('');
    return out || PLAN_DEF.workdays;
  }
  // tick / untick one weekday (0 = Mon … 6 = Sun) → the new workdays string, or null when it would leave no workday at all
  function toggleWorkday(v, day) {
    const cur = workdaysStr(v), d = String(day);
    if (!/^[0-6]$/.test(d)) return cur;
    const next = cur.includes(d) ? cur.replace(d, '') : workdaysStr(cur + d);
    return next ? next : null;
  }
  function planDefaults(engineSettings) {
    const src = engineSettings || PLAN_DEF, out = {};
    PLAN_KEYS.forEach(k => { out[k] = src[k] != null ? src[k] : PLAN_DEF[k]; });
    return out;
  }
  // A value from a button (always a string) or from storage → the engine's type. Other keys pass through.
  function coerce(key, v) {
    if (NUM_KEYS.includes(key)) { const n = Number(v); return Number.isFinite(n) ? n : PLAN_DEF[key]; }
    if (BOOL_KEYS.includes(key)) return v === true || v === 'true';
    if (key === 'slider') return ['low', 'equal', 'off'].includes(v) ? v : PLAN_DEF.slider;
    if (key === 'workdays') return workdaysStr(v);
    return v;
  }
  const pad = n => String(n).padStart(2, '0');
  const clock = min => pad(Math.floor(min / 60) % 24) + ':' + pad(min % 60);          // 540 → "09:00"
  const minutes = hhmm => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '')); return m ? +m[1] * 60 + +m[2] : null; };
  const lenParts = min => ({ h: Math.floor(min / 60), m: min % 60 });                  // 480 → { h: 8, m: 0 }
  // Two length boxes ([h] h [min] min) → minutes, 5-minute steps, 0 … 16 h. Empty box = 0. Not a number → null.
  function lenFrom(h, m) {
    const hs = String(h == null ? '' : h).trim(), ms = String(m == null ? '' : m).trim();
    if (!/^\d*$/.test(hs) || !/^\d*$/.test(ms)) return null;
    const t = (+hs || 0) * 60 + (+ms || 0);
    return Math.min(16 * 60, Math.max(0, Math.round(t / 5) * 5));
  }
  // Work hours row: the range must end after it starts; a minimum longer than the range is allowed (shown, not blocked).
  function workCheck(s) {
    const span = s.workto - s.workfrom;
    if (!(span > 0)) return { ok: false, span, msg: 'The range must end after it starts.' };
    if (s.workmin > span) return { ok: true, span, warn: true, msg: `The minimum is longer than the range (${Math.floor(span / 60)} h${span % 60 ? ' ' + span % 60 + ' min' : ''}), so work runs past it every workday.` };
    return { ok: true, span, warn: false, msg: '' };
  }

  // F-083: pending changes = settings that differ from the values at page open / last "Accept all". Undo = put those back.
  function pending(cur, base) { return Object.keys(base || {}).filter(k => String(cur[k]) !== String(base[k])); }

  // F-091: "Reset all" = every setting to its default. resetCount = settings (not rows) that differ now; resetAll writes the defaults into cur.
  function resetCount(cur, def) { return Object.keys(def || {}).filter(k => String(cur[k]) !== String(def[k])).length; }
  function resetText(n) { return n ? `${n} setting${n > 1 ? 's' : ''} reset` : 'Nothing to reset'; }
  function resetAll(cur, def) { const n = resetCount(cur, def); Object.keys(def).forEach(k => { cur[k] = def[k]; }); return n; }

  /* v0.11.007 F-094: which rows show the small "default" label. rowkey maps a setting to the row (data-key) that shows it (missing = the key itself).
     → { def: [rows where every setting is at its default], changed: [rows with at least one setting changed] }. Rows without settings are in neither. */
  function rowStates(cur, def, rowkey) {
    const rk = rowkey || {}, all = new Set(), changed = new Set();
    Object.keys(def || {}).forEach(k => { const r = rk[k] || k; all.add(r); if (String(cur[k]) !== String(def[k])) changed.add(r); });
    return { def: [...all].filter(r => !changed.has(r)), changed: [...changed] };
  }

  // F-156: the version and build shown in Settings. Raise it together with VERSION in sw.js (tests fail if they differ).
  const APP_VERSION = 'v0.14.001';
  const api = { APP_VERSION, rowStates, workdaysStr, toggleWorkday, pending, resetCount, resetText, resetAll, makeBackup, readBackup, applyBackup, PLAN_KEYS, PLAN_DEF, planDefaults, coerce, clock, minutes, lenParts, lenFrom, workCheck };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TBSettingsLogic = api;
})(typeof self !== 'undefined' ? self : this);
