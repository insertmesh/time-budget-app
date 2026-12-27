/* Time Budget – the Done bar and the Undo bar (v0.11.012 F-103; before: Undo / Accept bar, step 04t_bar_categories).

   Every page saves each change at once. One bar object per page (Settings, Categories, Journey, Plans → Days / Goals /
   Calendar / Templates), never on the Tap screen.
     const bar = TBBar.create({ page, apply, render, paint, reset, always, onDone })
       page     → name of the page's list in sessionStorage (kept until the app is fully closed)
       apply(d) → puts back one change: d = the data given to add()
       render() → draw the page again after Undo / Undo all / Done / Reset all
       paint()  → draw only the bar again (default: render)
       reset()  → optional, shows "Reset all": resets the page's data, returns { what, data } or null (nothing to reset)
       always   → the Undo bar shows even before the first change
       armedText → optional: the second-tap text of "Reset all" (default "Tap again to reset")
       mode()   → optional (v0.11.012 F-104, Calendar painting): null, or { label, changed, end() } while a mode runs: the floating
                  bar always shows (label until something changed; the mode's changes count as one), Done calls end() first,
                  the Undo bar is grey
       onDone() → optional: things that follow "Done"
     bar.add({ what, before, after, data })   one change that was just made
     bar.asDone({ what, data })   a change that counts as "Done" by itself (waiting changes go into the same bundle)
     bar.html()      floating bar (changes since the last Done) + Undo bar (end of the page)
     bar.click(t)    handles a click inside them → true when it was one
   Rules: Done bundles the changes since the last Done; a new Done replaces the old bundle. Undo (n) = one change of the
   bundle, newest first · Undo all = the whole bundle · both (and Reset all) are grey while changes wait for Done.
   Reset all = two taps, counts as one Done. */
(function (root) {
  'use strict';
  const MAX = 200, KEY = 'sam10.timeBudget.bar.', NONE = '\u0000u';
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  // JSON that keeps "was not there" (undefined) as a key
  const pack = v => JSON.stringify(v, (k, x) => x === undefined ? NONE : x);
  function open(v) {
    if (v && typeof v === 'object') Object.keys(v).forEach(k => { if (v[k] === NONE) v[k] = undefined; else open(v[k]); });
    return v;
  }
  const given = v => v != null && v !== '';
  // v0.13.003 F-130: heard when an undo worked (the page sets up sounds.js; without it, silent)
  const undoSound = () => { if (root.TBSounds) root.TBSounds.undo(); };

  function create(o) {
    o = o || {};
    const key = KEY + (o.page || 'page');
    let store = o.store;
    if (store === undefined) { try { store = root.sessionStorage || null; } catch (e) { store = null; } }
    let mem = null, shown = false, armed = null;
    function get() {   // read each time: the same page can be open twice in the app
      let s = mem;
      if (store) { try { const x = store.getItem(key); if (x != null) s = x; } catch (e) { /* memory copy */ } }
      try { if (s) return open(JSON.parse(s)); } catch (e) { /* start empty */ }
      return { p: [], b: [], used: false };
    }
    function put(st) {
      mem = pack(st);
      if (store) { try { store.setItem(key, mem); } catch (e) { /* full: memory only */ } }
    }
    const redraw = () => { if (o.render) o.render(); };
    const paint = () => { if (o.paint) o.paint(); else redraw(); };
    const entry = e => ({ what: String((e && e.what) || 'Change'), before: e ? e.before : undefined, after: e ? e.after : undefined, data: e ? e.data : undefined });
    const back = e => { if (o.apply) o.apply(e.data); };
    function disarm() { if (armed === null) return false; clearTimeout(armed); armed = null; return true; }
    const bar = {
      get pending() { return get().p.length; },
      get count() { return get().b.length; },
      get armed() { return armed !== null; },
      get list() { const s = get(); return (s.p.length ? s.p : s.b).map(e => ({ what: e.what, before: e.before, after: e.after })); },
      add(e) {
        const s = get();
        s.p.push(entry(e)); if (s.p.length > MAX) s.p.shift();   // the oldest step can't be undone any more
        s.used = true; disarm(); put(s);
      },
      asDone(e) {
        const s = get(); s.b = s.p.concat(entry(e)).slice(-MAX); s.p = []; s.used = true; disarm(); put(s);
      },
      putBack(e) {   // an Undo that could not be finished stays in the bundle (F-152)
        const s = get(); s.b.push(entry(e)); s.used = true; put(s);
      },
      done() {
        const s = get(); if (!s.p.length) return false;
        s.b = s.p; s.p = []; put(s);
        if (o.onDone) o.onDone();
        return true;
      },
      undo() {
        const s = get(); if (s.p.length || !s.b.length) return false;
        const e = s.b.pop(); put(s); back(e);
        return true;
      },
      undoAll() {
        const s = get(); if (s.p.length || !s.b.length) return false;
        const all = s.b.slice().reverse(); s.b = []; put(s); all.forEach(back);
        return true;
      },
      tapReset() {   // first tap arms (5 s), second tap resets
        if (!o.reset || get().p.length) { disarm(); return false; }
        if (armed === null) {
          armed = setTimeout(() => { armed = null; paint(); }, 5000);
          return false;
        }
        disarm();
        const r = o.reset(); if (!r) return false;
        const s = get(); s.b = [entry(r)]; s.p = []; s.used = true; put(s);
        return true;
      },
      disarm,
      clear() { disarm(); shown = false; put({ p: [], b: [], used: false }); },
      html() {
        const s = get(), n = s.p.length, m = s.b.length, md = o.mode ? o.mode() : null;
        if (!s.used && !o.always) return '';
        const off = n || !m || md ? ' disabled' : '';
        let h = `<div class="abar abar-undo" role="region" aria-label="Undo changes"><div class="btns"><button type="button" class="btn" data-barundo="1"${off}>${m ? `Undo (${m})` : 'Undo'}</button><button type="button" class="btn" data-barundoall="1"${off}>Undo all</button>`;
        if (o.reset) h += `<button type="button" class="btn${armed !== null ? ' armed' : ''}" data-barreset="1"${n || md ? ' disabled' : ''}>${armed !== null ? esc(o.armedText || 'Tap again to reset') : 'Reset all'}</button>`;
        h += `</div><button type="button" class="showrow" data-barlist="1" aria-expanded="${shown}"><span>Show changes</span><span aria-hidden="true">${shown ? '▴' : '▾'}</span></button>`;
        if (shown) {
          const L = (n ? s.p : s.b).slice().reverse();
          h += '<div class="list">' + (L.length ? L.map(e => `<div>${esc(e.what)}${given(e.before) && given(e.after) ? `: ${esc(e.before)} → ${esc(e.after)}` : ''}</div>`).join('') : '<div>No changes.</div>') + '</div>';
        }
        h += '</div>';
        const f = n + (md && md.changed ? 1 : 0);
        if (f || md) h += `<div class="abar-space"></div><div class="abar abar-float" role="region" aria-label="Changes"><span>${f ? `${f} change${f > 1 ? 's' : ''}` : esc(md.label)}</span><button type="button" class="btn" data-bardone="1">Done</button></div>`;
        return h;
      },
      click(t) {
        const q = s => t && t.closest && t.closest(s);
        if (q('[data-barlist]')) { shown = !shown; paint(); return true; }
        if (q('[data-bardone]')) { const md = o.mode ? o.mode() : null; if (md) md.end(); if (bar.done() || md) redraw(); return true; }
        if (q('[data-barundo]')) { if (bar.undo()) { undoSound(); redraw(); } return true; }
        if (q('[data-barundoall]')) { if (bar.undoAll()) { undoSound(); redraw(); } return true; }
        if (q('[data-barreset]')) { if (bar.tapReset()) redraw(); else paint(); return true; }
        return false;
      }
    };
    if (o.reset && root.document && root.document.addEventListener) {   // a tap elsewhere puts "Reset all" back
      root.document.addEventListener('click', ev => {
        if (armed === null || (ev.target.closest && ev.target.closest('[data-barreset]'))) return;
        disarm(); setTimeout(paint, 0);
      }, true);
    }
    if (store && root.addEventListener) root.addEventListener('storage', e => { if (e.key === key) paint(); });
    return bar;
  }

  // the bars' look; pages add it once with TBBar.css()
  const CSS = `.abarwrap{margin-top:14px}
.abar{font-size:13px}
.abar .btns{display:flex;gap:6px}
.abar .btn{flex:1;min-width:0;border:1px solid var(--line,#DCE3DF);border-radius:999px;padding:6px 4px;background:var(--surface,#fff);color:var(--ink,#1D2927);font:inherit;font-weight:700;font-size:13px;line-height:1.3;cursor:pointer}
.abar .btn.armed{border-color:#C0522F;color:#C0522F}
.abar .btn:disabled{background:#C9CFCC;color:#6A7470;border-color:transparent;opacity:1;cursor:default}
.abar .showrow{display:flex;justify-content:space-between;align-items:center;width:100%;margin-top:6px;border:1px solid var(--line,#DCE3DF);border-radius:10px;padding:9px 12px;background:var(--surface,#fff);color:var(--ink,#1D2927);font:inherit;font-weight:700;font-size:13px;cursor:pointer}
.abar .list{margin-top:6px;padding:0 4px;max-height:180px;overflow:auto;overflow-wrap:anywhere}
.abar .list div{padding:2px 0;border-bottom:1px solid var(--line,#DCE3DF)}
.abar.abar-float{position:fixed;left:8px;right:8px;bottom:2px;margin:0 auto;max-width:440px;z-index:6;display:flex;align-items:center;justify-content:space-between;gap:10px;background:var(--ink,#1D2927);color:var(--surface,#fff);border-radius:12px;padding:4px 4px 4px 14px;font-weight:700;white-space:nowrap;box-shadow:0 3px 12px rgba(0,0,0,.28)}
.abar.abar-float .btn{flex:none;padding:5px 22px;background:#2F8F4E;color:#fff;border-color:transparent}
.abar-space{height:46px}
body:has(.abar-float) .toast{bottom:52px !important}`;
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
  // records in the picture are kept field by field: 'rec/type|id|field'
  function recFields(map, type, rec) { Object.keys(rec).forEach(f => { if (f !== 'u') map[type + '|' + rec.id + '|' + f] = rec[f]; }); }
  function recGroups(d) {   // the 'rec/…' paths of a change → [{ type, id, fields: { field: value before } }]
    const g = {};
    Object.keys(d || {}).filter(p => p.startsWith('rec/')).forEach(p => {
      const [type, id, f] = p.slice(4).split('|'), k = type + '|' + id;
      (g[k] = g[k] || { type, id, fields: {} }).fields[f] = d[p];
    });
    return Object.values(g);
  }
  // cur = the record now (or null) → { remove: true } · { put: record } · null (nothing to do)
  function recBack(cur, id, fields) {
    if ('id' in fields && fields.id === undefined) return cur ? { remove: true } : null;   // the change made it
    if (!cur && !('id' in fields)) return null;   // deleted somewhere else since: stays deleted
    const o = cur ? JSON.parse(JSON.stringify(cur)) : {};
    Object.keys(fields).forEach(f => { if (fields[f] === undefined) delete o[f]; else o[f] = JSON.parse(JSON.stringify(fields[f])); });
    o.id = id; delete o.u; delete o.deleted;
    return { put: o };
  }

  /* F-114: what one change says in "Show changes", from a readable picture before and after it.
     picture = { key: { l: name, v: shown value, p: level (0 = first), it: true = a thing that can be added / removed } }.
     Only the first level that has a change is named. → { what, before, after } | { what } | null */
  function line(pre, post) {
    const out = [];
    new Set(Object.keys(pre || {}).concat(Object.keys(post || {}))).forEach(k => {
      const a = (pre || {})[k], b = (post || {})[k];
      if (a && b) { if (String(a.v) !== String(b.v)) out.push({ p: b.p || 0, what: b.l, before: String(a.v), after: String(b.v) }); }
      else if ((a || b).it) out.push({ p: (a || b).p || 0, what: (a || b).l + (b ? ' added' : ' removed') });
    });
    if (!out.length) return null;
    const p = Math.min(...out.map(x => x.p)), top = out.filter(x => x.p === p);
    if (top.length === 1) { const x = top[0]; return x.before === undefined ? { what: x.what } : { what: x.what, before: x.before, after: x.after }; }
    const txt = top.slice(0, 3).map(x => x.what + (x.before === undefined ? '' : `: ${x.before} → ${x.after}`)).join(', ');
    return { what: txt + (top.length > 3 ? `, +${top.length - 3} more` : '') };
  }

  const api = { create, css, flat, diff, line, recFields, recGroups, recBack, MAX };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TBBar = api;
})(typeof self !== 'undefined' ? self : this);
