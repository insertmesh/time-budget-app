/* Copy it (earn game): look at a line picture for a few seconds, then draw it from memory. 1 to 3 stars, judged by sketch.js.
   Peek shows the original again for 1 second, up to 3 times; each peek takes a little off the score. One round = 3 pictures.
   Harder per level: less time to look, more lines, from level 4 two pictures at once. Every picture with a star raises the level; without one it stays.
   Looks: copy.cave.js (A), copy.beach.js (B). */
TBG.GAMES.copy = (st, S) => {
  'use strict';
  const W = 360, K = TBG.SKETCH, PICS = 3, calm = S.speed === 'calm', art = TBG.ART['copy_' + S.design], AREA = 340;
  st.innerHTML = `<div class="tower copy"><canvas style="touch-action:none"></canvas><div class="hud"><b id="cnt"></b><span id="spare"></span></div><div class="tools" hidden><div class="row"><button type="button" class="tool" id="undo">Undo</button><button type="button" class="tool" id="peek"></button><button type="button" class="tool main" id="ready">Done</button></div></div></div>`;
  const cv = st.querySelector('canvas'), g = cv.getContext('2d'), $ = s => st.querySelector(s), tools = $('.tools'), pad = K.layer(AREA, art.brush, 3); let k = 1, H = 560, w = null, T = 0, id = null, last = [];
  function size() { const r = cv.getBoundingClientRect(), d = Math.min(3, devicePixelRatio || 1); k = r.width / W * d; cv.width = r.width * d; cv.height = r.height * d; H = r.height / r.width * W; }
  const ro = new ResizeObserver(() => { size(); draw(); }); ro.observe(cv); const spot = () => { const s = Math.min(AREA, H - 62 - 74); return { x: 180 - s / 2, y: 62, s }; };
  const time = L => Math.max(calm ? 5 : 3, (calm ? 10 : 7) - (L - 1) * .7);
  function motif(L) {                                       // lines in a 100 x 100 field
    const names = Object.keys(K.ORIG), one = (lo, hi) => { const p = names.filter(n => K.ORIG[n][0] >= lo && K.ORIG[n][0] <= hi && !last.includes(n)), n = p[Math.random() * p.length | 0]; last = [n, ...last].slice(0, 4); return K.fields[n]; };
    if (L < 4) return one(L, L); const max = Math.min(3, L - 3), a = one(1, max), b = one(1, max), put = (f, x, y) => f.map(l => l.map(p => [p[0] * .52 + x, p[1] * .52 + y])); return put(a, -1, Math.random() < .5 ? 4 : 44).concat(put(b, 49, 24));
  }
  function show() { Object.assign(w, { lines: motif(w.level), phase: 'look', t: time(w.level), peeks: 3, all: time(w.level) }); pad.clear(); tools.hidden = true; hud(); }
  function start() { w = { level: S.lvl !== '1' ? +S.lvl : S.copyLevel || 1, n: 1, sum: 0 }; show(); }
  function hud() { $('#cnt').textContent = w ? 'Level ' + w.level : ''; $('#spare').textContent = w ? w.phase === 'look' ? Math.ceil(w.t) : `${w.n}/${PICS}` : ''; $('#peek').textContent = w ? `Peek ×${w.peeks}` : ''; $('#peek').disabled = !w || !w.peeks; }
  function done() {
    if (!w || w.phase !== 'draw') return; pad.up(); tools.hidden = true; w.res = K.judge(w.lines, pad.list.map(s => K.pairs(s.p))); w.stars = K.stars(w.res.score - (3 - w.peeks) * .04); w.phase = 'result'; w.t = 0; w.sum += w.stars; if (w.stars) S.copyLevel = w.level + 1;
    const end = w.n >= PICS, row = '★'.repeat(w.stars) + '☆'.repeat(3 - w.stars);
    TBG.panel(st, `<h1 class="stars" aria-label="${w.stars} of 3 stars">${row}</h1>${end ? `<p class="pay">${TBG.pay(w.sum > 0)}</p>` : ''}`, end ? [['Play again', start], ['Done', () => { w = null; pad.clear(); hud(); intro(); }, true]] : [['Next', () => { w.n++; if (w.stars) w.level++; show(); }]]);
  }
  function intro() { TBG.panel(st, `<h1>Copy it</h1><p class="pay">${TBG.payText()}</p>`, [['Play', start]]); }
  function tick(dt) { T += dt; if (w) { if (w.phase === 'look') { w.t -= dt; $('#spare').textContent = Math.max(0, Math.ceil(w.t)); if (w.t <= 0) { w.phase = 'wipe'; w.t = 0; } } else if (w.phase === 'wipe') { w.t += dt; if (w.t > 1.1) { w.phase = 'draw'; tools.hidden = false; hud(); } } else if (w.phase === 'draw' && w.look > 0) w.look -= dt; else if (w.phase === 'result') w.t += dt; } draw(); }
  function draw() {
    g.setTransform(k, 0, 0, k, 0, 0); const a = spot(), z = a.s / 100, v = { W, H, T, x: a.x, y: a.y, s: a.s, phase: w ? w.phase : '', left: w && w.phase === 'look' ? w.t / w.all : 0, wipe: w && w.phase === 'wipe' ? w.t / 1.1 : 0 }; art.back(g, v);
    const lines = (ls, f, how) => { g.save(); g.translate(a.x, a.y); ls.forEach(l => { const p = l.map(f); art.line(g, p, how); }); g.restore(); };
    if (w && (w.phase === 'look' || (w.phase === 'wipe' && w.t < art.gone) || w.look > 0)) lines(w.lines, p => [p[0] * z, p[1] * z], 'show');
    if (w && w.phase !== 'look' && w.phase !== 'wipe') { g.globalAlpha = w.look > 0 ? .25 : 1; g.drawImage(pad.c, a.x, a.y, a.s, a.s); g.globalAlpha = 1; }
    if (w && w.phase === 'result' && w.res.score > 0) { const r = w.res, q = a.s / AREA; g.globalAlpha = Math.min(1, w.t * 2); lines(w.lines, p => [(p[0] - r.x) / r.k * q, (p[1] - r.y) / r.k * q], 'over'); g.globalAlpha = 1; } else if (w && w.phase === 'result') lines(w.lines, p => [p[0] * z, p[1] * z], 'over');
    if (!w && S.time !== 'night') lines(K.fields.snail, p => [p[0] * z * .55 + a.s * .22, p[1] * z * .55 + a.s * .1], 'show'); art.front(g, v);
  }
  const at = e => { const r = cv.getBoundingClientRect(), a = spot(); return [((e.clientX - r.left) / r.width * W - a.x) / a.s * AREA, ((e.clientY - r.top) / r.width * W - a.y) / a.s * AREA]; };
  cv.addEventListener('pointerdown', e => { if (!w || w.phase !== 'draw' || id !== null) return; const [x, y] = at(e); if (y < -4 || y > AREA + 4) return; w.look = 0; id = e.pointerId; try { cv.setPointerCapture(id); } catch (q) { } pad.down(Math.max(0, Math.min(AREA, x)), Math.max(0, Math.min(AREA, y)), art.ink, art.width); });
  cv.addEventListener('pointermove', e => { if (e.pointerId !== id) return; (e.getCoalescedEvents && e.getCoalescedEvents().length ? e.getCoalescedEvents() : [e]).forEach(q => pad.move(...at(q))); });
  const lift = e => { if (e.pointerId === id) { id = null; pad.up(); } }; cv.addEventListener('pointerup', lift); cv.addEventListener('pointercancel', lift);
  $('#undo').onclick = () => pad.undo(); $('#ready').onclick = done; $('#peek').onclick = () => { if (w && w.peeks && !(w.look > 0)) { w.peeks--; w.look = 1; hud(); } };
  size(); hud(); const halt = TBG.loop(tick); if (S.time !== 'night') intro();
  TBG.debug = () => w && { phase: w.phase, level: w.level, n: w.n, stars: w.stars, res: w.res, lines: w.lines, spot: spot(), peeks: w.peeks, look: w.look };
  return () => { halt(); ro.disconnect(); };
};
