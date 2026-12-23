/* Time Budget – the one Undo / Undo all / Accept changes bar (step 04t_bar_categories, design 02r A8 v2–v5:
   mockup\02r_goals_categories\plans.html → vBar / barundo / barundoall / acceptAll, rules in 02r_NOTES.md).

   One bar per page (Days, Goals, Calendar, Templates, Categories, Journey, Sleep screen): each page keeps its own list of
   changes, and Undo never touches another page. No pop-up Undos anywhere; toasts are plain information.
     const bar = TBBar.create({ accept, dirty, render })
       accept()  → keeps the page's changes (writes a draft, marks the week accepted …); called by "Accept changes"
       dirty()   → optional: true while the page has changes not accepted that the list does not know (e.g. a draft from last visit)
       render()  → draw the page again after Undo / Undo all / Accept
     bar.add(text, undo)   one change: text = what the bar says ("Block moved up"), undo() puts it back
     bar.html()            the bar ('' until the page has used it; then it keeps its place)
     bar.click(target)     handles a click inside the bar → true when it was one
   Place: at the end of the page content (04w, S25), not sticky.
   Rules: Undo = one step back (also after Accept: it then makes Accept tappable again) · Undo all = back to before the first
   change not accepted (only with 2+ waiting) · Accept changes = keep all, then light grey until the next change.

   v0.11.011 F-100: TBBar.create({ saved: true, render }) = for pages that save every change at once (Settings, Goals,
   Categories). No Accept button; head "✓ Saved · n changes" (n = steps that can be undone in this visit) or "✓ Saved".
   Undo = one step back · Undo all = every step of this visit (with 2+). canAccept() is false, accept() does nothing.
   The list holds MAX steps, so after more changes than that Undo all goes back MAX steps, not to the start. */
(function (root) {
  'use strict';
  const MAX = 20;
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  function create(o) {
    o = o || {};
    const S = { log: [], undone: false, open: false, on: false };
    const waiting = () => S.log.filter(l => !l.acc).length;
    const saved = !!o.saved;   // v0.11.011 F-100: every change is saved at once, nothing to accept
    const dirty = () => { try { return !!(o.dirty && o.dirty()); } catch (e) { return false; } };
    const redraw = () => { if (o.render) o.render(); };
    const bar = {
      get used() { return S.on || dirty(); },
      get waiting() { return waiting(); },
      get list() { return S.log.map(l => ({ txt: l.txt, acc: l.acc })); },
      canAccept() { return !saved && (waiting() > 0 || S.undone || dirty()); },
      add(txt, undo) {
        S.log.push({ txt: String(txt || 'Change'), undo: typeof undo === 'function' ? undo : null, acc: false });
        if (S.log.length > MAX) S.log.shift();   // the oldest step can't be undone any more
        S.on = true; S.undone = false;
      },
      undo() {
        const l = S.log.pop(); if (!l) return false;
        if (l.undo) l.undo();
        if (l.acc) S.undone = true;
        return true;
      },
      undoAll() {
        const i0 = saved ? (S.log.length ? 0 : -1) : S.log.findIndex(l => !l.acc); if (i0 < 0) return false;
        for (let i = S.log.length - 1; i >= i0; i--) if (S.log[i].undo) S.log[i].undo();
        S.log.splice(i0);
        return true;
      },
      accept() {
        if (!bar.canAccept()) return false;
        if (o.accept) o.accept();
        S.log.forEach(l => { l.acc = true; }); S.undone = false; S.open = false; S.on = true;
        return true;
      },
      markAccepted() { if (saved) return; S.log.forEach(l => { l.acc = true; }); S.undone = false; },   // written by another way (e.g. Journey's own record)
      reset() { S.log = []; S.undone = false; S.open = false; S.on = false; },
      html() {
        if (!bar.used) return '';
        const n = saved ? S.log.length : waiting(), last = S.log[S.log.length - 1];
        const head = saved ? (n ? `✓ Saved · ${n} change${n > 1 ? 's' : ''}` : '✓ Saved')
          : n ? `● ${n} change${n > 1 ? 's' : ''} not accepted` : (S.undone || dirty()) ? '● Changed back, not accepted' : '✓ All accepted';
        let h = `<div class="abar" role="region" aria-label="${saved ? 'Undo changes' : 'Undo and accept changes'}"><button type="button" class="cnt" data-barlist="1" aria-expanded="${S.open}">${head} <span>${S.open ? '▾' : '▴'}</span><small>${last ? (last.acc ? '✓ ' : '') + esc(last.txt) : 'Nothing to undo on this page.'}</small></button>`;
        h += `<div class="btns"><button type="button" class="btn undo" data-barundo="1"${S.log.length ? '' : ' disabled'}>Undo</button><button type="button" class="btn undo" data-barundoall="1"${n > 1 ? '' : ' disabled'}>Undo all</button>${saved ? '' : `<button type="button" class="btn green" data-baraccept="1"${bar.canAccept() ? '' : ' disabled'}>Accept changes</button>`}</div>`;
        if (S.open) h += '<div class="list">' + S.log.slice().reverse().map(l => `<div>${saved || l.acc ? '✓ ' : '● '}${esc(l.txt)}</div>`).join('') + '</div>';
        return h + '</div>';
      },
      click(t) {
        const q = s => t && t.closest && t.closest(s);
        if (q('[data-barlist]')) { S.open = !S.open; redraw(); return true; }
        if (q('[data-barundo]')) { bar.undo(); redraw(); return true; }
        if (q('[data-barundoall]')) { bar.undoAll(); redraw(); return true; }
        if (q('[data-baraccept]')) { bar.accept(); redraw(); return true; }
        return false;
      }
    };
    return bar;
  }

  // the bar's look (same as the 02r mockup); pages add it once with TBBar.css()
  const CSS = `.abarwrap{margin-top:14px}   /* 04w (S24/S25): sits at the bottom of the page content, no longer floating over it */
.abar{margin-top:10px;background:var(--ink,#1D2927);color:var(--surface,#fff);border-radius:14px;padding:8px 10px;box-shadow:0 6px 18px rgba(0,0,0,.28);font-size:13px}
.abar .cnt{display:block;width:100%;text-align:left;border:0;background:none;color:inherit;font:inherit;font-weight:700;font-size:13px;padding:2px 0;min-width:0;cursor:pointer}
.abar .cnt small{display:block;font-weight:500;opacity:.8;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.abar .btns{display:flex;gap:6px;margin-top:6px}
.abar .btn{flex:1;border:1px solid transparent;border-radius:999px;padding:5px 4px;white-space:nowrap;font:inherit;font-weight:700;font-size:13px;cursor:pointer}
.abar .btn.undo{background:var(--surface,#fff);color:var(--ink,#1D2927)}
.abar .btn.green{background:#2F8F4E;color:#fff}
.abar .btn:disabled{background:#C9CFCC !important;color:#6A7470 !important;opacity:1;cursor:default}
.abar .list{margin-top:6px;font-size:12.5px;max-height:120px;overflow:auto;border-top:1px solid rgba(255,255,255,.2);padding-top:4px}
.abar .list div{padding:1px 0;opacity:.9}.abar .list div:first-child{opacity:1;font-weight:700}`;
  function css(doc) {
    doc = doc || (typeof document !== 'undefined' ? document : null);
    if (!doc || doc.getElementById('tbbarcss')) return;
    const s = doc.createElement('style'); s.id = 'tbbarcss'; s.textContent = CSS; doc.head.appendChild(s);
  }

  // one change = what it changed. A page keeps a "flat" picture of its data ({ path: JSON text }); a change is the paths that differ
  // before → after, and its Undo puts back only those paths (so later changes elsewhere stay).
  function flat(parts) {   // { area: { key: value } } → { 'area/key': JSON }
    const o = {};
    Object.keys(parts || {}).forEach(a => { const p = parts[a] || {}; Object.keys(p).forEach(k => { if (p[k] !== undefined) o[a + '/' + k] = JSON.stringify(p[k]); }); });
    return o;
  }
  function diff(pre, post) {   // → { path: value before (undefined = was not there) } for every path that changed
    const out = {}; let n = 0;
    new Set(Object.keys(pre).concat(Object.keys(post))).forEach(k => { if (pre[k] !== post[k]) { out[k] = pre[k] === undefined ? undefined : JSON.parse(pre[k]); n++; } });
    return n ? out : null;
  }

  const api = { create, css, flat, diff, MAX };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TBBar = api;
})(typeof self !== 'undefined' ? self : this);
