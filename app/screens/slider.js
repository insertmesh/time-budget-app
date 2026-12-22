/* Time Budget – "More detail" slider (step 04k, design = mockup\02m_gaps\gaps.html v7). Used by timer.html and checkin.html.
   TBSlider.mount(el, state, o)
     state = { parts: [{ key, from, tap?, detail?, src? }], end (ms) }   (kept by the caller, so a redraw keeps your changes)
             key = a tile id, 'sleep', 'stuck' (Stuck) or 'un' (Unplanned time)
     o     = { titles: {key: name}, tints: {key: colour}, endLabel ('now' or a clock time), note(parts) → text, onSave(parts),
               details(key) → [names], canAddDetail(key) → bool, addDetail(key, name) → saved name or null (04w, S18: "＋ add" own activity),
               noSave (04x, 02t rule 10b: no Save button; the caller's own Accept button calls the returned save()) }
     → { save() }: same as the Save button (onSave with the current rows)
   Steps of 5 minutes; ±1 h buttons when the span is longer than 12 h. */
(function (root) {
  'use strict';
  const MIN = 60000, SNAP = 5 * MIN;
  const ORDER = ['a09', 'a08', 'a05', 'a06', 'a01', 'a02', 'a04', 'a03', 'stuck', 'un', 'sleep'];
  const CSS = `
.tbsl .sl { position:relative; height:64px; margin:30px 14px 6px; touch-action:none; user-select:none; }
.tbsl .part { position:absolute; top:0; bottom:0; display:flex; align-items:center; justify-content:center; overflow:hidden; font-weight:800; font-size:12.5px; color:#fff; text-shadow:0 1px 3px rgba(0,0,0,.6); white-space:nowrap; }
.tbsl .part:first-child { border-radius:12px 0 0 12px; }
.tbsl .handle { position:absolute; top:-7px; bottom:-7px; width:34px; margin-left:-17px; border:0; background:none; padding:0; cursor:ew-resize; touch-action:none; z-index:2; }
.tbsl .handle::before { content:""; position:absolute; left:13px; top:0; bottom:0; width:8px; border-radius:6px; background:var(--ink); border:2px solid var(--surface); }
.tbsl .handle em { position:absolute; left:50%; transform:translateX(-50%); bottom:100%; margin-bottom:2px; font:700 12px/1 "Figtree",sans-serif; font-style:normal; white-space:nowrap; background:var(--ink); color:var(--surface); border-radius:6px; padding:3px 5px; }
.tbsl .handle:nth-of-type(even) em { bottom:auto; top:100%; margin:2px 0 0; }
.tbsl .slends { display:flex; justify-content:space-between; font-size:12px; color:var(--muted); margin:14px 4px 0; }
.tbsl .srow { display:grid; grid-template-columns:12px 1fr auto; gap:8px; align-items:center; padding:9px 0; border-top:1px dashed var(--line); }
.tbsl .srow i { width:12px; height:100%; border-radius:4px; }
.tbsl .dv { font-weight:800; text-align:right; font-variant-numeric:tabular-nums; }
.tbsl .when { display:flex; flex-wrap:wrap; gap:6px; align-items:center; font-size:12.5px; color:var(--muted); margin-top:2px; grid-column:2 / 4; }
.tbsl .sbtn { border:1px solid var(--line); background:var(--surface); color:var(--ink); border-radius:999px; padding:4px 10px; font:600 12.5px "Figtree",sans-serif; cursor:pointer; }
.tbsl .sbtn.quiet { background:none; color:var(--muted); border-style:dashed; }
.tbsl select { font:800 15px "Figtree",sans-serif; color:var(--ink); width:100%; min-width:0; background:var(--surface); border:1px solid var(--line); border-radius:10px; padding:7px 9px; min-height:40px; }
.tbsl .addbtn { width:100%; margin-top:10px; border:2px dashed var(--line); background:none; color:var(--ink); border-radius:14px; padding:10px; font:800 14px "Figtree",sans-serif; cursor:pointer; }
.tbsl .addbtn:disabled { opacity:.4; cursor:default; }
.tbsl .saddrow { display:flex; gap:6px; width:100%; }
.tbsl .saddrow input { flex:1; min-width:0; font:600 15px "Figtree",sans-serif; color:var(--ink); background:var(--surface); border:1px solid var(--line); border-radius:10px; padding:7px 9px; min-height:40px; }
.tbsl .savebtn { width:100%; margin-top:10px; border:0; border-radius:14px; padding:12px; font:800 16px "Figtree",sans-serif; color:#fff; background:#2F7A4F; box-shadow:0 3px 0 #1F5A38; cursor:pointer; }`;
  const pad = n => String(n).padStart(2, '0');
  const clk = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const dur = ms => { const m = Math.round(ms / MIN), h = Math.floor(m / 60), r = m % 60; return h ? h + ' h' + (r ? ' ' + pad(r) + ' min' : '') : r + ' min'; };   // 04s (C4)

  function mount(el, state, o) {
    if (!document.getElementById('tbsl-css')) { const s = document.createElement('style'); s.id = 'tbsl-css'; s.textContent = CSS; document.head.appendChild(s); }
    const P = state.parts, titles = o.titles, tints = o.tints;
    const start = P[0].from, end = state.end;
    const sameDay = t => new Date(t - 4 * 3600000).toDateString() === new Date(start - 4 * 3600000).toDateString();
    const stamp = t => (sameDay(t) ? '' : new Date(t).toLocaleDateString('en-GB', { weekday: 'short' }) + ' ') + clk(t);
    const to = i => (i === P.length - 1 ? end : P[i + 1].from);
    const snap = t => { const d = new Date(t); d.setSeconds(0, 0); d.setMinutes(Math.round(d.getMinutes() / 5) * 5); return d.getTime(); };
    el.classList.add('tbsl');

    // Decided 2026-12-06: the specific activity of a row (e.g. Work → Emails), not only its tile. Only when the caller passes o.details.
    const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    let adding = null;   // 04w (S18): { i, text } while the name box of row i is open
    const canAdd = k => !!(o.addDetail && o.canAddDetail && o.canAddDetail(k));
    function detailSel(p, i) {
      const list = o.details ? (o.details(p.key) || []) : [], plus = canAdd(p.key);
      if (!list.length && !plus) return '';
      if (adding && adding.i === i) return `<div class="when" style="margin-top:0"><span class="saddrow"><input data-saddname="${i}" type="text" maxlength="40" autocomplete="off" enterkeyhint="done" placeholder="New ${esc(titles[p.key])} activity" aria-label="Name of the new activity" value="${esc(adding.text)}"><button type="button" class="sbtn" data-saddok="${i}">Add</button><button type="button" class="sbtn quiet" data-saddno>cancel</button></span></div>`;
      const opts = list.slice(); if (p.detail && !opts.includes(p.detail)) opts.unshift(p.detail);
      return `<div class="when" style="margin-top:0"><select data-sdetail="${i}" aria-label="Specific activity ${i + 1}"><option value="">(no specific activity)</option>${opts.map(x => `<option value="${esc(x)}"${x === p.detail ? ' selected' : ''}>${esc(x)}</option>`).join('')}${plus ? '<option value="__tb_add__">＋ add</option>' : ''}</select></div>`;
    }
    function addOk(i) {
      const name = adding && adding.i === i ? adding.text.trim() : '';
      if (!name) { const b = el.querySelector(`[data-saddname="${i}"]`); if (b) b.focus(); return; }
      const saved = o.addDetail(P[i].key, name);
      if (!saved) return;
      P[i].detail = saved; if (P[i].tap) P[i].changed = true;
      adding = null; build();
    }
    function build() {
      const big = end - start > 12 * 3600000;
      const nudge = (i, m, txt) => `<button type="button" class="sbtn" data-nudge="${i}:${m}">${txt}</button>`;
      el.innerHTML = `<div class="sl">${P.map((p, i) => `<div class="part" data-part="${i}"></div>`).join('')}${P.slice(1).map((p, i) => `<button type="button" class="handle" data-h="${i + 1}" role="slider" aria-label="Start of activity ${i + 2}"><em></em></button>`).join('')}</div>
        <div class="slends"><span>${stamp(start)}</span><span data-end></span></div>
        <div style="margin-top:10px">${P.map((p, i) => `<div class="srow"><i data-sw="${i}"></i><select data-stile="${i}" aria-label="Activity ${i + 1}">${ORDER.map(k => `<option value="${k}"${k === p.key ? ' selected' : ''}>${titles[k]}</option>`).join('')}</select><span class="dv" data-sdur="${i}"></span>
          ${detailSel(p, i)}
          <div class="when"><span data-swhen="${i}"></span>${i ? (big ? nudge(i, -60, 'start −1 h') + nudge(i, 60, '+1 h') : '') + nudge(i, -5, 'start −5') + nudge(i, 5, '+5') : ''}${P.length > 1 ? `<button type="button" class="sbtn quiet" data-sdel="${i}">remove</button>` : ''}</div></div>`).join('')}</div>
        <button type="button" class="addbtn" data-sadd>＋ add another activity</button>
        <div class="small muted" data-snote style="margin-top:6px"></div>
        ${o.noSave ? '' : '<button type="button" class="savebtn" data-ssave>Save</button>'}`;
      update();
    }
    function update() {
      const span = Math.max(1, end - start);
      P.forEach((p, i) => {
        const part = el.querySelector(`[data-part="${i}"]`), len = to(i) - p.from, w = len / span * 100;
        part.style.left = (p.from - start) / span * 100 + '%'; part.style.width = w + '%'; part.style.background = tints[p.key];
        part.textContent = w > 17 ? (p.key === 'un' || p.key === 'stuck' ? '?' : titles[p.key]) : '';
        el.querySelector(`[data-sw="${i}"]`).style.background = tints[p.key];
        el.querySelector(`[data-sdur="${i}"]`).textContent = dur(len);
        el.querySelector(`[data-swhen="${i}"]`).textContent = stamp(p.from) + ' – ' + (i === P.length - 1 ? o.endLabel || stamp(end) : stamp(to(i)));
      });
      el.querySelectorAll('[data-h]').forEach(h => {
        const i = +h.dataset.h;
        h.style.left = (P[i].from - start) / span * 100 + '%';
        h.querySelector('em').textContent = stamp(P[i].from);
        h.setAttribute('aria-valuetext', stamp(P[i].from));
      });
      el.querySelector('[data-end]').textContent = o.endLabel === 'now' ? 'now ' + stamp(end) : stamp(end);
      el.querySelector('[data-sadd]').disabled = !P.some((p, i) => to(i) - p.from >= 2 * SNAP);
      el.querySelector('[data-snote]').textContent = 'Total ' + dur(end - start) + '. ' + (o.note ? o.note(P) : '');
    }
    function moveCut(i, t) {
      const lo = P[i - 1].from + SNAP, hi = to(i) - SNAP;
      if (hi < lo) return;
      P[i].from = Math.max(lo, Math.min(hi, snap(t)));
      update();
    }
    function add() {
      let i = P.length - 1;
      if (to(i) - P[i].from < 2 * SNAP) P.forEach((p, j) => { if (to(j) - p.from > to(i) - P[i].from) i = j; });
      if (to(i) - P[i].from < 2 * SNAP) return;
      const mid = Math.max(P[i].from + SNAP, Math.min(to(i) - SNAP, snap((P[i].from + to(i)) / 2)));
      const used = new Set(P.map(p => p.key)), key = ORDER.slice(0, 8).find(k => !used.has(k)) || 'a05';
      P.splice(i + 1, 0, { key, from: mid }); adding = null; build();
    }
    function remove(i) {
      if (P.length < 2) return;
      P.splice(i, 1); adding = null;
      P[0].from = start;                                   // the span always begins at the same moment
      build();
    }
    el.onclick = ev => {
      ev.stopPropagation();                                // the slider's own buttons are not "taps" of the screen around it
      if (o.onClick) o.onClick();
      const q = s => ev.target.closest(s); let b;
      if ((b = q('[data-nudge]'))) { const [i, m] = b.dataset.nudge.split(':').map(Number); moveCut(i, P[i].from + m * MIN); }
      else if ((b = q('[data-sdel]'))) remove(+b.dataset.sdel);
      else if (q('[data-sadd]')) add();
      else if ((b = q('[data-saddok]'))) addOk(+b.dataset.saddok);
      else if (q('[data-saddno]')) { adding = null; build(); }
      else if (q('[data-ssave]')) o.onSave(P.map(p => Object.assign({}, p)));
    };
    el.oninput = el.onchange = ev => {
      const t = ev.target;
      if (t.dataset.saddname != null) { if (adding) adding.text = t.value; return; }
      if (t.dataset.sdetail != null) {
        const p = P[+t.dataset.sdetail];
        if (t.value === '__tb_add__') { adding = { i: +t.dataset.sdetail, text: '' }; build(); const n = el.querySelector('[data-saddname]'); if (n) n.focus(); return; }
        if ((p.detail || '') !== t.value) { if (t.value) p.detail = t.value; else delete p.detail; if (p.tap) p.changed = true; }
        return;
      }
      if (t.dataset.stile == null) return;
      const p = P[+t.dataset.stile];
      if (p.key !== t.value) { p.key = t.value; delete p.detail; if (adding && adding.i === +t.dataset.stile) adding = null; if (p.tap) p.changed = true; build(); return; }
      update();
    };
    let drag = 0;
    el.onpointerdown = ev => {
      const h = ev.target.closest('[data-h]'); if (!h) return;
      drag = +h.dataset.h; h.setPointerCapture(ev.pointerId); ev.preventDefault();
    };
    el.onpointermove = ev => {
      if (!drag) return;
      const r = el.querySelector('.sl').getBoundingClientRect();
      moveCut(drag, start + (ev.clientX - r.left) / r.width * (end - start));
    };
    el.onpointerup = el.onpointercancel = () => { drag = 0; };
    el.onkeydown = ev => {
      if (ev.key === 'Enter' && ev.target.dataset && ev.target.dataset.saddname != null) { ev.preventDefault(); addOk(+ev.target.dataset.saddname); return; }
      const h = ev.target.closest('[data-h]'); if (!h || !/^Arrow(Left|Right)$/.test(ev.key)) return;
      ev.preventDefault(); const i = +h.dataset.h; moveCut(i, P[i].from + (ev.key === 'ArrowLeft' ? -SNAP : SNAP));
    };
    build();
    return { save() { o.onSave(P.map(p => Object.assign({}, p))); } };
  }

  // slider rows → parts for TBMissed.replaceSpan. A row keeps its old tap (and that tap's details) when its tile is unchanged.
  function toParts(rows) {
    return rows.map(r => ({
      tile: r.key === 'un' ? 'stuck' : r.key, from: r.from, detail: r.detail || null,
      src: r.key === 'un' ? 'unplanned' : 'tap', tap: r.changed ? null : r.tap || null
    }));
  }
  root.TBSlider = { mount, toParts, ORDER };
})(typeof self !== 'undefined' ? self : this);
