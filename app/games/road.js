/* Road trip (reward game): fit all the luggage into the boot, then the family drives off. Drag = move, tap = turn, tap in the boot = back out.
   One round = 3 boots; the next round goes on at the level you reached. Every boot is cut from a full one, so it always works out.
   Harder per level: 1-4 bigger boot · 3: pieces lie turned · 4: wheel arches · from 5 the boot stays the same size and a clock runs, 8 s less per level.
   Clock at zero = the car leaves without the rest: no points for this boot, the next one has the same level. Units: 360 wide. Looks: road.poster.js (A), road.xray.js (B). */
TBG.GAMES.road = (st, S) => {
  'use strict';
  const W = 360, BOOTS = 3, SIZE = [[4, 3], [4, 4], [5, 4], [6, 4]], TOP = 112, CLOCK = L => L < 5 ? 0 : Math.max(35, 90 - (L - 5) * 8);
  st.innerHTML = '<div class="tower"><canvas style="touch-action:none"></canvas><div class="hud"><b id="cnt"></b><span id="spare"></span></div><button type="button" class="go" id="fresh" hidden>New luggage</button></div>';
  const cv = st.querySelector('canvas'), g = cv.getContext('2d'), fresh = st.querySelector('#fresh');
  // one shape out of cells: i = gap to the edge, r = corner radius
  const union = (cells, c, i, r) => { const has = (x, y) => cells.some(q => q[0] === x && q[1] === y); g.beginPath(); cells.forEach(([x, y]) => { g.roundRect(x * c + i, y * c + i, c - 2 * i, c - 2 * i, r); const a = has(x + 1, y), b = has(x, y + 1); if (a) g.rect(x * c + c / 2, y * c + i, c, c - 2 * i); if (b) g.rect(x * c + i, y * c + c / 2, c - 2 * i, c); if (a && b && has(x + 1, y + 1)) g.rect(x * c + c / 2, y * c + c / 2, c, c); }); };
  const art = TBG.ART['road_' + S.design](g, W, union);
  let k = 1, H = 560, w = null, halt = null, T = 0, hold = null;
  function size() { const r = cv.getBoundingClientRect(), d = Math.min(3, devicePixelRatio || 1); k = r.width / W * d; cv.width = r.width * d; cv.height = r.height * d; H = r.height / r.width * W; }
  const ro = new ResizeObserver(() => { size(); draw(); }); ro.observe(cv);

  const turn = cells => { const m = Math.max(...cells.map(q => q[1])); return cells.map(([x, y]) => [m - y, x]); };
  // the 15 shapes that exist as real objects (the X-ray look draws each one as a thing); others are never cut
  const mirror = cells => { const m = Math.max(...cells.map(q => q[0])); return cells.map(([x, y]) => [m - x, y]); };
  const norm = cells => { const a = Math.min(...cells.map(q => q[0])), b = Math.min(...cells.map(q => q[1])); return cells.map(([x, y]) => [x - a, y - b]).sort((p, q) => p[1] - q[1] || p[0] - q[0]); };
  const FORMS = { I3: '000', L3: '0.|00', I4: '0000', O4: '00|00', L4: '0.|0.|00', T4: '000|.0.', S4: '.00|00.', I5: '00000', L5: '0000|...0', P5: '0.|00|00', T5: '000|.0.|.0.', U5: '000|0.0', V5: '0..|0..|000', X5: '.0.|000|.0.', Y5: '0000|.0..' };
  const KEY = {}; Object.entries(FORMS).forEach(([n, s]) => { const c = s.split('|').flatMap((r, y) => [...r].flatMap((q, x) => q === '0' ? [[x, y]] : [])); [0, 1].forEach(m => { let q = m ? mirror(c) : c; for (let r = 0; r < 4; r++) { KEY[norm(q).join('|')] ??= { n, m, r, w: Math.max(...c.map(a => a[0])) + 1, h: Math.max(...c.map(a => a[1])) + 1 }; q = turn(q); } }); });
  const form = cells => KEY[norm(cells).join('|')];
  function cut(cols, rows, wall) {                                   // cut the full boot into pieces of 3 to 5 cells
    for (let go = 0; go < 3000; go++) {
      const free = new Set(); for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (!wall.has(x + ',' + y)) free.add(x + ',' + y);
      const near = q => { const [x, y] = q.split(',').map(Number); return [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].map(p => p.join()).filter(p => free.has(p)); }, out = []; let ok = true;
      while (free.size) { const s = [...free].sort((a, b) => near(a).length - near(b).length || Math.random() - .5)[0], p = [s], n = 3 + Math.random() * 3 | 0; free.delete(s); while (p.length < n) { const e = [...new Set(p.flatMap(near))]; if (!e.length) break; const q = e[Math.random() * e.length | 0]; free.delete(q); p.push(q); } if (p.length < 3 || !form(p.map(q => q.split(',').map(Number)))) { ok = false; break; } out.push(p.map(q => q.split(',').map(Number))); }
      if (ok && out.length <= 8) return out;
    }
    return [];
  }
  // the most varied of 12 cuts, so a boot is not full of the same thing
  function mix(cols, rows, wall) { let best = null, bs = 99; for (let i = 0; i < 12; i++) { const o = cut(cols, rows, wall), n = {}; if (!o.length) continue; o.forEach(p => { const k = form(p).n; n[k] = (n[k] || 0) + 1; }); const s = Object.values(n).reduce((a, q) => a + (q - 1) * q, 0); if (s < bs) { bs = s; best = o; } if (!s) break; } return best || []; }
  function load(L) {
    const [cols, rows] = SIZE[Math.min(SIZE.length, L) - 1], wall = new Set(L >= 4 ? (L % 2 ? ['0,' + (rows - 1), (cols - 1) + ',' + (rows - 1)] : ['0,0', (cols - 1) + ',' + (rows - 1)]) : []), c = Math.min(50, 296 / cols, 212 / rows);
    const same = {}, pcs = mix(cols, rows, wall).sort(() => Math.random() - .5).map((cells, i) => { const x0 = Math.min(...cells.map(q => q[0])), y0 = Math.min(...cells.map(q => q[1])); const p = { home: cells.map(q => q.slice()), cells: cells.map(([x, y]) => [x - x0, y - y0]), at: null, i, look: 0 }, k = form(cells).n; p.look = same[k] = same[k] === undefined ? Math.random() * 60 | 0 : same[k] + 1; if (L >= 3) for (let r = Math.random() * 4 | 0; r--;) p.cells = turn(p.cells); return p; });
    Object.assign(w, { level: L, cols, rows, wall, c, x: 180 - cols * c / 2, y: TOP, pcs, phase: 'pack', t: 0, pay: 0, late: false }); hold = null; hud();
  }
  function start() { w = { boot: 1, won: 0, packed: 0, left: CLOCK(Math.max(+S.lvl, S.lvl === '1' ? (S.road || 1) : 1)) }; load(Math.max(+S.lvl, S.lvl === '1' ? (S.road || 1) : 1)); TBG.banner(st, 'Level ' + w.level); }
  function hud() { st.querySelector('#cnt').textContent = w ? 'Level ' + w.level : ''; st.querySelector('#spare').textContent = w ? `${CLOCK(w.level) ? Math.ceil(Math.max(0, w.left)) + ' s · ' : ''}${w.boot}/${BOOTS}` : ''; st.querySelector('#spare').classList.toggle('hot', !!w && !!CLOCK(w.level) && w.left < 10); fresh.hidden = !w || w.phase !== 'pack'; }
  fresh.onclick = () => { if (w && w.phase === 'pack') load(w.level); };
  const dim = p => [Math.max(...p.cells.map(q => q[0])) + 1, Math.max(...p.cells.map(q => q[1])) + 1];
  const taken = me => { const s = new Set(w.wall); w.pcs.forEach(p => { if (p !== me && p.at) p.cells.forEach(([x, y]) => s.add((x + p.at[0]) + ',' + (y + p.at[1]))); }); return s; };
  const fits = (p, x, y) => { const s = taken(p); return p.cells.every(([a, b]) => a + x >= 0 && b + y >= 0 && a + x < w.cols && b + y < w.rows && !s.has((a + x) + ',' + (b + y))); };
  // where a piece lies: in the boot, on the ground, or under the finger
  function spot(p) {
    if (hold && hold.p === p && hold.moved) return { x: hold.x - hold.dx, y: hold.y - hold.dy, z: 1 };
    if (p.at) return { x: w.x + p.at[0] * w.c, y: w.y + p.at[1] * w.c, z: 1 };
    const n = w.pcs.length, per = n > 6 ? 4 : 3, rows = Math.ceil(n / per), y0 = TOP + w.rows * w.c + 50, sh = (H - 6 - y0) / rows, sw = 336 / per, [a, b] = dim(p), z = Math.min(.8, (sw - 8) / (a * w.c), (sh - 6) / (b * w.c)); return { x: 12 + (p.i % per + .5) * sw - a * w.c * z / 2, y: y0 + ((p.i / per | 0) + .5) * sh - b * w.c * z / 2, z };
  }
  const target = () => { const h = hold; if (!h || !h.moved) return null; const x = Math.round((h.x - h.dx - w.x) / w.c), y = Math.round((h.y - h.dy - w.y) / w.c); return fits(h.p, x, y) ? [x, y] : null; };
  function pos(e) { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.width * W]; }
  function down(x, y) {
    if (!w || w.phase !== 'pack') return; let best = null, bd = 30;
    w.pcs.forEach(p => { const s = spot(p), c = w.c * s.z; p.cells.forEach(([a, b]) => { const d = Math.max(Math.abs(x - s.x - (a + .5) * c), Math.abs(y - s.y - (b + .5) * c)) - c / 2; if (d < Math.min(bd, p.at ? 0 : 14)) { bd = d; best = p; } }); });
    if (best) { const s = spot(best); hold = { p: best, x, y, x0: x, y0: y, dx: (x - s.x) / s.z, dy: (y - s.y) / s.z + (best.at ? 0 : 26), from: best.at, moved: false }; }
  }
  function move(x, y) { if (!hold) return; hold.x = x; hold.y = y; if (!hold.moved && Math.hypot(x - hold.x0, y - hold.y0) > 8) { hold.moved = true; hold.p.at = null; TBG.sfx('grab'); } }
  function up() {
    if (!hold) return; const { p, moved } = hold, t = target(); hold = null;
    if (!moved) { TBG.sfx(p.at ? 'back' : 'turn'); if (p.at) p.at = null; else p.cells = turn(p.cells); return; }
    p.at = t; TBG.sfx(t ? 'put' : 'back'); if (w.pcs.every(q => q.at)) { w.phase = 'go'; w.t = 0; TBG.sfx('shut'); w.packed++; w.pay = TBG.cleared(w.level); w.won += w.pay; S.road = w.level + 1; hud(); }
  }
  function tick(dt) { T += dt; if (w && w.phase !== 'over') { w.t += dt; if (w.phase === 'pack' && CLOCK(w.level)) { w.left -= dt; hud(); if (w.left <= 0) { hold = null; w.phase = 'go'; w.t = 0; TBG.sfx('late'); w.late = true; hud(); } } if (w.phase === 'go') { if (w.t > .9 && !w.said) { w.said = true; if (!w.late) TBG.sfx('off'); TBG.banner(st, w.late ? 'Too late!' : 'Off we go!', w.pay ? '+' + w.pay : ''); } if (w.t > 3.2) { w.said = false; if (w.boot >= BOOTS) return result(); w.boot++; const next = w.level + (w.late ? 0 : 1); w.left = CLOCK(next); load(next); TBG.banner(st, 'Level ' + w.level); } } } draw(); }
  function draw() {
    g.setTransform(k, 0, 0, k, 0, 0); const L = w ? w.level : S.road || 1; art.back({ H, T, level: L, belt: w ? w.y + w.rows * w.c + 44 : 330 });
    const v = w || { x: 80, y: TOP, cols: 4, rows: 3, c: 50, wall: new Set(), pcs: [], phase: '' }, drive = v.phase === 'go' ? Math.max(0, v.t - 1) / 2 : v.phase === 'over' ? 1 : 0, box = { x: v.x, y: v.y, w: v.cols * v.c, h: v.rows * v.c, c: v.c, cols: v.cols, rows: v.rows, wall: v.wall };
    if (drive < 1) { g.save(); if (drive > 0) { const e = drive * drive, z = 1 - e * .94; g.translate(180, 300 - e * 150 + Math.sin(T * 30) * (1 - e) * 1.5); g.scale(z, z); g.translate(-180, -300); }
      art.car(box, T); const t = target(); if (t) { g.save(); g.translate(v.x + t[0] * v.c, v.y + t[1] * v.c); union(hold.p.cells, v.c, 2, 8); g.fillStyle = art.hint; g.fill(); g.restore(); }
      if (v.phase === 'go' && v.late && drive <= 0) v.pcs.filter(p => !p.at).forEach(p => { const s = spot(p); g.save(); g.translate(s.x, s.y); g.scale(s.z, s.z); art.piece(p, v.c, form(p.cells)); g.restore(); });
      const put = (p, s) => { g.save(); g.translate(s.x, s.y); g.scale(s.z, s.z); art.piece(p, v.c, form(p.cells)); g.restore(); }; if (v.phase !== 'over') v.pcs.filter(p => p.at).forEach(p => put(p, spot(p))); if (v.phase === 'go') art.lid(box, Math.min(1, v.t / .7), T); g.restore();
      if (v.phase === 'pack') { v.pcs.filter(p => !p.at && !(hold && hold.p === p)).forEach(p => put(p, spot(p))); if (hold) put(hold.p, spot(hold.p)); } }
  }
  function result() { w.phase = 'over'; hud(); TBG.panel(st, `<h1>${w.packed} of ${BOOTS} boots packed</h1><p class="pay">${w.won ? `+${w.won} ${w.won === 1 ? 'point' : 'points'} · ` : ''}${TBG.left()}</p>`, TBG.playBtns('Next trip', start, intro).concat([['Done', () => { w = null; hud(); intro(); }, true]])); }
  function intro() { TBG.panel(st, `<h1>Road trip</h1><p class="pay">${TBG.left()}</p>`, TBG.playBtns('Pack', start, intro)); }
  cv.addEventListener('pointerdown', e => { try { cv.setPointerCapture(e.pointerId); } catch (x) { } if (!hold) down(...pos(e)); }); cv.addEventListener('pointermove', e => move(...pos(e))); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', () => { if (hold) { hold.p.at = hold.from; hold = null; } });
  size(); hud(); halt = TBG.loop(tick); if (S.time !== 'night') intro();
  TBG.debug = () => w && { left: w.left, late: w.late, form, cut, turn, level: w.level, boot: w.boot, phase: w.phase, won: w.won, c: w.c, x: w.x, y: w.y, cols: w.cols, rows: w.rows, pcs: w.pcs, spot, down, move, up };
  return () => { halt(); ro.disconnect(); };
};
