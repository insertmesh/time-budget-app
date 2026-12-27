/* Dish tower (reward game): tap to drop the swinging thing on the pile. 8 things = one level; then a tray lands, steadies the pile and starts the next level.
   Balance is real: every piece must carry the centre of weight of all pieces above it, so a crooked pile can be saved from the other side.
   Harder per level: faster swing, narrower tray · 3: small things · 4: wind · 5: uneven swing. Units: 360 wide, y up. Looks: tower.china.js (A), tower.pop.js (B). */
TBG.GAMES.tower = (st, S) => {
  'use strict';
  const W = 360, PER = 8, TABLE = 250, calm = S.speed === 'calm';
  st.innerHTML = '<div class="tower"><canvas></canvas><div class="hud"><b id="cnt"></b><span id="spare"></span></div></div>';
  const cv = st.querySelector('canvas'), g = cv.getContext('2d'), art = TBG.ART['tower_' + S.design](g, W);
  let k = 1, H = 560, w = null, halt = null, T = 0;
  function size() { const r = cv.getBoundingClientRect(), d = Math.min(3, devicePixelRatio || 1); k = r.width / W * d; cv.width = r.width * d; cv.height = r.height * d; H = r.height / r.width * W; }
  const ro = new ResizeObserver(() => { size(); draw(); }); ro.observe(cv);

  const topY = () => w.pile.reduce((a, p) => a + p.h, w.base.y), swingY = () => topY() + 190, trayW = L => Math.max(120, 210 - L * 14);
  function piece() {
    const small = w.level >= 3 && Math.random() < Math.min(.7, .3 + (w.level - 3) * .12), pool = art.pieces.filter(s => !!s.small === small && s !== w.last);
    const s = w.n % PER === 0 && w.level === 1 ? art.pieces[0] : pool[Math.random() * pool.length | 0]; w.last = s;
    return { s, bw: s.bw, tw: s.tw, h: s.h, m: (s.bw + s.tw) * s.h, c: Math.random() * 5 | 0, x: 0, y: 0, r: 0 };
  }
  // the weight above each joint: worst lean (1 = at the edge) and the lowest joint that gives way
  function balance() {
    let m = 0, mx = 0, worst = 0, fail = -1;
    for (let i = w.pile.length - 1; i >= 0; i--) { const p = w.pile[i]; m += p.m; mx += p.m * p.x; const q = (mx / m - (p.l + p.rr) / 2) / ((p.rr - p.l) / 2); if (Math.abs(q) > Math.abs(worst)) worst = q; if (Math.abs(q) > 1) fail = i; }
    return { worst, fail };
  }
  function start() {
    w = { level: +S.lvl, pile: [], done: [], fall: [], base: { x: 180, tw: +S.lvl > 1 ? trayW(+S.lvl) : TABLE, y: 0 }, n: 0, spare: 2, won: 0, cam: 0, lean: 0, leanTo: 0, squash: 0, wind: 0, phase: 'swing' };
    TBG.banner(st, 'Level ' + w.level); next(); 
  }
  function next() { w.t = (Math.random() < .5 ? 1 : -1) * Math.PI / 2; w.cur = piece(); w.cur.x = 180 + Math.sin(w.t) * 112; w.cur.y = swingY(); w.phase = 'swing';      // always from the edge: a quick second tap must not hit the middle
    if (w.level >= 4) w.wind = (Math.random() < .5 ? -1 : 1) * (22 + Math.random() * Math.min(38, 10 + w.level * 4)); hud(); }
  function hud() { st.querySelector('#cnt').textContent = w ? `Level ${w.level}` : ''; st.querySelector('#spare').textContent = w ? `${w.pile.length}/${PER} ` + '♥'.repeat(w.spare + 1) : ''; }
  function drop() { if (!w || w.phase !== 'swing') return; w.phase = 'drop'; w.cur.v = 0; TBG.sfx('drop'); }
  function land(p) {
    const b = w.pile[w.pile.length - 1] || w.base, half = b.tw / 2;
    const neat = Math.abs(p.x - b.x) < 7; if (neat) { p.x = b.x; w.pow = .5; }
    p.l = Math.max(b.x - half, p.x - p.bw / 2); p.rr = Math.min(b.x + half, p.x + p.bw / 2); p.y = topY();
    if (p.rr - p.l < 5) return slip(p, p.x < b.x ? -1 : 1);
    w.pile.push(p); const bal = balance();
    if (bal.fail >= 0) {
      if (bal.fail === w.pile.length - 1) { w.pile.pop(); return slip(p, Math.sign(bal.worst)); }                      // only the new piece tips off
      w.pile.splice(bal.fail).forEach((q, i) => fling(q, Math.sign(bal.worst), i)); w.phase = 'end'; w.wait = 1.3; TBG.sfx('crash'); return;
    }
    w.n++; TBG.sfx('land'); if (neat) TBG.sfx('neat', w.pile.length); w.leanTo = bal.worst; w.squash = 1;
    if (w.pile.length === PER) { w.tray = { tw: trayW(w.level + 1), y: swingY() + 60, v: 0 }; w.cur = null; w.phase = 'tray'; hud(); } else next();
  }
  function levelUp() {
    TBG.sfx('level'); const y = topY(), L = w.level, pay = TBG.cleared(L); w.won += pay; w.pile.forEach(p => { p.x += off(p); }); w.done = w.done.concat(w.pile, [{ tray: w.tray.tw, x: 180, y, h: 14 }]).slice(-14); w.pile = []; w.base = { x: 180, tw: w.tray.tw, y: y + 14 };
    w.tray = null; w.lean = w.leanTo = 0; w.level++; w.spare = Math.min(2, w.spare + 1); TBG.banner(st, 'Level ' + w.level, pay ? '+' + pay : ''); next();
  }
  function fling(p, dir, i) { p.vx = dir * (60 + i * 22); p.vy = 40; p.vr = dir * (1.6 + i * .3); w.fall.push(p); }
  function slip(p, dir) { TBG.sfx('slip'); fling(p, dir, 0); if (w.spare > 0) { w.spare--; next(); } else { w.phase = 'end'; w.wait = 1.1; w.spare = -1; hud(); } }
  function result() {
    w.phase = 'over';
    TBG.panel(st, `<h1>Level ${w.level}</h1><p>${w.n} ${art.word} high</p><p class="pay">${w.won ? `+${w.won} ${w.won === 1 ? 'point' : 'points'} · ` : ''}${TBG.left()}</p>`, TBG.playBtns('Play again', start, intro).concat([['Done', () => { w = null; hud(); intro(); }, true]]));
  }
  function intro() {
    const free = S.from === 'chores' && !st.dataset.freeUsed;
    TBG.panel(st, `<h1>${art.title}</h1><p class="pay">${TBG.left()}</p>`, free ? [['Play the gift round', () => { st.dataset.freeUsed = 1; start(); }]] : TBG.playBtns('Play', start, intro));
  }
  const tall = () => Math.max(120, topY() - w.base.y), sway = () => Math.sin(T * 3.2) * Math.min(1, Math.abs(w.lean)) ** 2 * 13 + w.lean * 7, off = p => sway() * ((p.y - w.base.y) / tall()) ** 2;
  const Y = y => H - 92 - (y - (w ? w.cam : 0));                                                                      // world height -> screen
  function put(p, x, r) { g.save(); g.translate(x, Y(p.y)); g.rotate(r || 0); if (p.sq) g.scale(1 + p.sq * .05, 1 - p.sq * .09); p.s.d(p.c); g.restore(); }
  function draw() {
    g.setTransform(k, 0, 0, k, 0, 0); art.back({ H, T, cam: w ? w.cam : 0, level: w ? w.level : 1, wind: w ? w.wind : 0 }); if (Y(0) < H + 60) art.table(Y(0), TABLE, H);
    if (!w) { let y = 0; if (S.time !== 'night') [0, 1, 2, 3, 4, 5].forEach((i, n) => { const s = art.pieces[i]; g.save(); g.translate(180 + [0, 6, -4, 5, 0, 3][n], Y(y)); s.d(n % 5); g.restore(); y += s.h; }); return; }
    w.done.forEach(p => { if (Y(p.y) < -80 || Y(p.y + p.h) > H) return; if (p.tray) { g.save(); g.translate(180, Y(p.y)); art.tray(p.tray); g.restore(); } else put(p, p.x); });
    w.pile.forEach((p, i) => { p.sq = i === w.pile.length - 1 ? w.squash : 0; put(p, p.x + off(p), sway() * .0016 * (p.y - w.base.y) / tall()); });
    if (w.tray) { g.save(); g.translate(180, Y(w.tray.y)); art.tray(w.tray.tw); g.restore(); }
    if (w.cur && (w.phase === 'swing' || w.phase === 'drop')) { if (w.phase === 'swing') art.rope(180, -10, w.cur.x, Y(w.cur.y + w.cur.h), w.wind); put(w.cur, w.cur.x); }
    w.fall.forEach(p => put(p, p.x, p.r)); if (w.pow > 0 && w.pile.length) { const p = w.pile[w.pile.length - 1]; art.neat(p.x, Y(p.y), p.bw, w.pow / .5); }
  }
  function tick(dt) {
    T += dt;
    if (w && w.phase !== 'over') {
      const p = w.cur, L = w.level;
      if (w.phase === 'swing') { w.t += dt * Math.min(calm ? 2.3 : 3.5, (calm ? 1.25 : 1.6) + L * .2 + w.pile.length * .04) * (L >= 5 ? 1 + .45 * Math.sin(T * 1.7) : 1); p.x = 180 + Math.sin(w.t) * 112; p.y = swingY(); }
      else if (w.phase === 'drop') { p.v += 1700 * dt; p.y -= p.v * dt; p.x += w.wind * dt; if (p.y <= topY()) land(p); }
      else if (w.phase === 'tray') { w.tray.v += 1100 * dt; w.tray.y -= w.tray.v * dt; if (w.tray.y <= topY()) levelUp(); }
      else if (w.phase === 'end') { w.wait -= dt; if (w.wait <= 0) result(); }
      w.fall.forEach(q => { q.vy -= 900 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.r += q.vr * dt; }); w.fall = w.fall.filter(q => q.y > w.cam - 260);
      w.lean += (w.leanTo - w.lean) * Math.min(1, dt * 5); w.squash = Math.max(0, w.squash - dt * 6); w.pow = Math.max(0, (w.pow || 0) - dt);
      w.cam += (Math.max(0, topY() - Math.max(60, H - 92 - 320)) - w.cam) * Math.min(1, dt * 4);
    }
    draw();
  }
  cv.addEventListener('pointerdown', drop); hud(); size(); halt = TBG.loop(tick); if (S.time !== 'night') intro();
  TBG.debug = () => w && { x: w.cur && w.cur.x, top: (w.pile[w.pile.length - 1] || w.base).x, half: (w.pile[w.pile.length - 1] || w.base).tw / 2, n: w.n, level: w.level, phase: w.phase, spare: w.spare, lean: w.leanTo, wind: w.wind, won: w.won, drop };
  return () => { halt(); ro.disconnect(); };
};
