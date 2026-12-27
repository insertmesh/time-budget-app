/* Time Budget – 24-hour time boxes (04k, 2026-12-01).
   The browser's own <input type="time"> shows AM/PM when the device language does, and a page cannot change that.
   So time boxes are plain fields: <input type="text" inputmode="numeric" maxlength="5" data-t24>.
   Typing 7, 730, 0730, 19:30, 19.30, 19,30 or 19-30 all work. A wrong entry puts the last good time back.
   Screens only ever see a finished "HH:MM" value (on "change"). */
(function (root) {
  'use strict';
  function parse(s) {
    const m = String(s == null ? '' : s).trim().match(/^(\d{1,2})(?:\s*[:.h,-]\s*|\s+)?(\d{2})?$/i);
    if (!m) return null;
    const h = +m[1], min = m[2] == null ? 0 : +m[2];
    if (h > 23 || min > 59) return null;
    return String(h).padStart(2, '0') + ':' + String(min).padStart(2, '0');
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { parse }; return; }
  root.TBTime24 = { parse };
  const box = e => e.target && e.target.matches && e.target.matches('input[data-t24]') ? e.target : null;
  // These run before the screens' own listeners (capture, on window).
  root.addEventListener('focusin', e => { const i = box(e); if (i) { if (parse(i.value)) i.dataset.last = parse(i.value); i.select(); } }, true);
  root.addEventListener('input', e => { if (box(e)) e.stopImmediatePropagation(); }, true);   // half-typed times stay in the box
  root.addEventListener('change', e => {
    const i = box(e); if (!i) return;
    const v = parse(i.value);
    if (v) { i.value = v; i.dataset.last = v; return; }
    i.value = i.dataset.last || i.defaultValue;
    e.stopImmediatePropagation();
  }, true);
  // the keyboard's end key (enterkeyhint="done" on every box) = leave the box; some Android keyboards only send the keyup
  ['keydown', 'keyup'].forEach(t => root.addEventListener(t, e => { const i = box(e); if (i && e.key === 'Enter') i.blur(); }, true));
})(typeof window !== 'undefined' ? window : globalThis);
