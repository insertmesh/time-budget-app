/* Quarters (earn game): slide equal time tiles together, level 1: up to 8 h, 2: 16 h, 3: 24 h (a whole day, made from 16 h + 8 h).
   Twist: one buffer place. Tap a tile to park it, tap the buffer to put it back. */
(() => {
  'use strict';
  const W = 3, STEPS = ['15 min', '30 min', '1 h', '2 h', '4 h', '8 h', '16 h', '24 h'], GOALS = [5, 6, 7];
  // two tiles that may join → the step they become, else 0. Equal ones double; 16 h + 8 h = 24 h; two 16 h stay apart
  const join = (a, b) => a === b ? (a < 6 ? a + 1 : 0) : a + b === 11 && Math.min(a, b) === 5 ? 7 : 0;
  // cells: array of W*W (null or { v }); dir 0 left, 1 right, 2 up, 3 down → { cells, moved, merged: [tile] }
  function slide(cells, dir) {
    const out = Array(W * W).fill(null), merged = [], gone = []; let moved = false;
    for (let a = 0; a < W; a++) {
      const at = b => dir === 0 ? a * W + b : dir === 1 ? a * W + W - 1 - b : dir === 2 ? b * W + a : (W - 1 - b) * W + a;
      let to = 0, last = null;
      for (let b = 0; b < W; b++) { const t = cells[at(b)]; if (!t) continue;
        if (last && join(last.v, t.v) && !merged.includes(last)) { t.into = at(to - 1); gone.push(t); last.v = join(last.v, t.v); merged.push(last); moved = true; }
        else { out[at(to)] = t; if (to !== b) moved = true; last = t; to++; } }
    }
    return { cells: out, moved, merged, gone };
  }
  const free = c => c.map((t, i) => t ? -1 : i).filter(i => i >= 0);
  const canMove = c => free(c).length > 0 || c.some((t, i) => (i % W < W - 1 && join(c[i + 1].v, t.v)) || (i < W * (W - 1) && join(c[i + W].v, t.v)));
  if (typeof module !== 'undefined') { module.exports = { W, slide, free, canMove, GOALS }; return; }

  TBG.GAMES.quarters = (st, S) => {
    const PIE = ['#f2b632', '#ef8f35', '#df5f3a', '#b93a5b', '#6f4aa0', '#2f6fae', '#1f7f86', '#e3a21a'];
    const ray = (n, a, b, w, col) => `<path d="${Array.from({ length: n }, (_, i) => { const t = i / n * 6.2832, x = Math.sin(t), y = -Math.cos(t); return `M${(x * a).toFixed(1)} ${(y * a).toFixed(1)}L${(x * b).toFixed(1)} ${(y * b).toFixed(1)}`; }).join('')}" stroke="${col}" stroke-width="${w}" stroke-linecap="round"/>`;
    function face(v) {
      if (S.design === 'b') {          // moon grows from a thin crescent to the full moon
        if (v === 7) return `<svg viewBox="-20 -20 40 40">${ray(12, 13, 18, 2.6, '#ffc93c')}<circle r="11" fill="#ffc93c"/><path d="M0-11A11 11 0 0 1 0 11A7 11 0 0 0 0-11z" fill="#f7eec0"/></svg>`;          // 24 h: sun and moon in one
        if (v === 6) return `<svg viewBox="-20 -20 40 40"><circle r="18" fill="none" stroke="#f7eec0" stroke-width="1.6"/><circle cx="-4" r="10" fill="#f7eec0"/><path d="M7-9A10 10 0 0 1 7 9A13 13 0 0 0 7-9z" fill="#ffc93c"/></svg>`;
        const f = [.1, .27, .5, .7, .87, 1][v], r = 17, rx = (r * Math.abs(1 - 2 * f)).toFixed(1);
        return `<svg viewBox="-20 -20 40 40"><circle r="17" fill="#232a5c"/><path d="M0-17A17 17 0 0 1 0 17A${rx} 17 0 0 ${f < .5 ? 0 : 1} 0-17z" fill="#f7eec0"/>${f > .6 ? '<circle cx="6" cy="-5" r="3" fill="#e2d59a"/><circle cx="4" cy="8" r="2" fill="#e2d59a"/>' : ''}</svg>`;
      }
      if (v === 7) return `<svg viewBox="-20 -20 40 40">${ray(12, 14, 18.5, 3, '#e3a21a')}<circle r="14" fill="#3a2413"/><circle r="11.5" fill="#e3a21a"/><path d="M0 0V-9M0 0V-6" stroke="#fffaf0" stroke-width="3" stroke-linecap="round"/></svg>`;
      const pie = v === 0 ? '<path d="M0 0V-15A15 15 0 0 1 15 0z" fill="C"/>' : v === 1 ? '<path d="M0 0V-15A15 15 0 0 1 0 15z" fill="C"/>' : '<circle r="15" fill="C"/>';
      const a = [0, 0, 1, 2, 4, 8, 4][v] * Math.PI / 6, hand = v > 1 ? `<path d="M0 0V-12M0 0L${(8 * Math.sin(a)).toFixed(1)} ${(-8 * Math.cos(a)).toFixed(1)}" stroke="#fffaf0" stroke-width="2.6" stroke-linecap="round"/>` : '';
      return `<svg viewBox="-20 -20 40 40"><circle r="18" fill="#3a2413"/><circle r="15" fill="#f6e7cb"/>${pie.replace('C', PIE[v])}${v === 6 ? '<circle r="12.500" fill="none" stroke="#fffaf0" stroke-width="1.8"/>' : ''}${hand}</svg>`;
    }
    st.innerHTML = `<div class="hud"><b id="cnt">0 min</b><span id="goal"></span></div><div class="qt"><div class="qboard"></div><div class="qbuf"><button type="button" aria-label="Buffer"></button><span>Buffer: tap a tile to park it here. Tap here to put it back.</span></div></div>`;
    const board = st.querySelector('.qboard'), buf = st.querySelector('.qbuf button'), area = st.querySelector('.qt');
    const pos = i => `left:${3 + (i % W) * 31.7}%;top:${3 + Math.floor(i / W) * 31.7}%;width:30.6%;height:30.6%`;
    for (let i = 0; i < W * W; i++) board.insertAdjacentHTML('beforeend', `<div class="qcell" style="${pos(i)}"></div>`);
    let c = Array(W * W).fill(null), parked = null, on = false, level = 1;
    function paint() {
      c.forEach((t, i) => { if (!t) return;
        if (!t.el) { t.el = document.createElement('div'); t.el.className = 'qtile new'; board.appendChild(t.el); }
        t.el.style.cssText = pos(i); t.el.innerHTML = face(t.v) + STEPS[t.v]; });
      buf.innerHTML = parked ? `<div class="qtile" style="font-size:14px">${face(parked.v)}${STEPS[parked.v]}</div>` : '';
      const best = Math.max(-1, ...c.concat(parked).filter(Boolean).map(t => t.v)); st.querySelector('#cnt').textContent = best < 0 ? '0 min' : STEPS[best];
    }
    function spawn() { const f = free(c); if (f.length) c[f[Math.random() * f.length | 0]] = { v: Math.random() < .8 ? 0 : 1 }; }
    const RISE = [0, 0, 2, 4, 7, 9, 12, 14];      // the bigger the merged tile, the higher the sound
    const NAMES = GOALS.map(v => STEPS[v]);
    function start(n) { level = n; st.querySelector('#goal').textContent = 'Goal: ' + NAMES[n - 1]; board.querySelectorAll('.qtile').forEach(x => x.remove()); c.fill(null); parked = null; on = true; spawn(); spawn(); paint(); }
    function check() {
      if (c.some(t => t && t.v >= GOALS[level - 1])) return end(true);
      if (!canMove(c) && parked) return end(false);
      if (!canMove(c)) { TBG.say(st, 'Board full: park a tile', 70); TBG.sfx('full'); }
    }
    function move(d) {
      if (!on) return; const r = slide(c, d); if (!r.moved) return;
      c = r.cells;
      r.gone.forEach(t => { t.el.style.cssText = pos(t.into); setTimeout(() => t.el.remove(), 110); });
      r.merged.forEach(t => { t.el.className = 'qtile'; void t.el.offsetWidth; t.el.classList.add('up'); });
      if (r.merged.length) TBG.sfx('merge', RISE[Math.max(...r.merged.map(t => t.v))]); else TBG.sfx('move');
      spawn(); paint(); check();
    }
    function end(won) {
      on = false; setTimeout(() => { if (st.contains(area)) TBG.sfx(won ? 'win' : 'lose'); }, 180); const pay = TBG.won(won ? TBG.cleared(level) : 0), n = level;
      setTimeout(() => { if (st.contains(area)) TBG.panel(st, `<h1>${won ? NAMES[n - 1] + '!' : 'The day is full'}</h1><p class="pay">${pay}</p>`, won && n < 3 ? [[`Level ${n + 1} · ${NAMES[n]}`, () => start(n + 1)], ['Play again', () => start(n), true], ['Done', intro, true]] : [['Play again', () => start(n)], ['Done', intro, true]]); }, 450);
    }
    function intro() { TBG.panel(st, `<h1>Quarters</h1><p>Swipe to slide the tiles. Two equal ones become one: 15 + 15 = 30 min.</p><p class="pay">${TBG.left()}</p>`, TBG.levelBtns(NAMES, start)); }
    let down = null;
    area.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY, e.target]; });
    const up = e => { if (!down) return; const dx = e.clientX - down[0], dy = e.clientY - down[1], target = down[2]; down = null; if (!on) return;
      if (Math.max(Math.abs(dx), Math.abs(dy)) > 22) return move(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 0 : 1) : (dy < 0 ? 2 : 3));
      if (target.closest('.qbuf button')) { const f = free(c); if (parked && f.length) { parked.el = null; c[f[Math.random() * f.length | 0]] = parked; parked = null; paint(); TBG.sfx('back'); } return; }
      const i = c.findIndex(t => t && t.el === target.closest('.qtile'));
      if (i >= 0) { if (parked) return TBG.say(st, 'Buffer is full', 70); if (c.filter(Boolean).length < 2) return; parked = c[i]; parked.el.remove(); c[i] = null; paint(); TBG.sfx('park'); } };
    const key = e => { const d = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].indexOf(e.key); if (d >= 0 && on) { e.preventDefault(); move(d); } };
    addEventListener('pointerup', up); addEventListener('keydown', key);
    if (S.time !== 'night') intro();
    TBG.debug = () => ({ cells: c.map(t => t ? t.v : null), parked: parked && parked.v, on, move, level, set: a => { board.querySelectorAll('.qtile').forEach(x => x.remove()); c = a.map(v => v === null ? null : { v }); paint(); } });
    return () => { on = false; removeEventListener('pointerup', up); removeEventListener('keydown', key); };
  };
})();
