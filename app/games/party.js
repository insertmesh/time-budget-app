/* Late for the party (reward game): one run through ever faster streets. Friends wait along the way, mostly up on the upper paths; whoever you pick up
   runs with you, gives 0.5 s and goes into the party at the end of the level (so the queue never gets longer than 3). Too late = the run ends there.
   Tap = jump, tap again in the air = second jump. Upper paths: from level 2 one floor up, from level 4 two; you jump up through them and land on top. A balloon gives 0.2 s.
   Levels 1 to 5 bring a new obstacle each, after that it gets faster and the obstacles stand closer together. Units: 360 wide, ground at y 0, up is positive. Looks: party.shadow.js (A), party.doodle.js (B). */
TBG.GAMES.party = (st, S) => {
  'use strict';
  const W = 360, PX = 118, calm = S.speed === 'calm';
  st.innerHTML = '<div class="party"><canvas></canvas><div class="hud"><b id="cnt"></b><span id="clock"></span></div></div>';
  const cv = st.querySelector('canvas'), g = cv.getContext('2d'), art = TBG.ART['party_' + S.design](g, W);
  let k = 1, H = 560, w = null, halt = null, T = 0;
  function size() { const r = cv.getBoundingClientRect(), d = Math.min(3, devicePixelRatio || 1); k = r.width / W * d; cv.width = r.width * d; cv.height = r.height * d; H = r.height / r.width * W; }
  const ro = new ResizeObserver(() => { size(); draw(); }); ro.observe(cv);

  // what can be in the way: w = width, y0-y1 = height range that hits you; from = first level it appears in
  const KIND = { low: { w: 32, y0: 0, y1: 30, from: 1 }, pair: { w: 88, y0: 0, y1: 28, from: 2 }, over: { w: 46, y0: 72, y1: 400, from: 3 }, mover: { w: 36, y0: 0, y1: 28, from: 4, vx: -75 }, tall: { w: 32, y0: 0, y1: 92, from: 5 } };
  const FLOOR = 78;                              // height of one upper path; a single jump reaches 90
  const speed = L => (calm ? .78 : 1) * (L < 4 ? 165 + L * 17 : L < 11 ? 216 + (L - 3) * 19 : Math.min(380, 349 + (L - 10) * 7));      // clearly faster from level 4 on, top speed at level 15
  function street(L, from) {
    const v = speed(L), len = v * (15 + Math.min(L, 6)), end = from + len, pool = Object.keys(KIND).filter(n => KIND[n].from <= L);
    let x = from + v * 1.7, last = '', first = L > 1 && Object.keys(KIND).find(n => KIND[n].from === L), paths = 0, since = 0;
    const b = (x, y) => w.bal.push({ x, y, c: w.bal.length % 5 }), pal = (x, y) => w.pals.push({ x, y, i: 1 + w.pals.length % 9 }), spots = [], ob = (n, x, y = 0) => { const o = { n, x, y, v: Math.random() * 3 | 0 }; if (n === 'mover') o.x0 = x; w.obs.push(o); return KIND[n].w; };
    const gapOf = () => v * (Math.max(.8, 1.35 - L * .055) + Math.random() * Math.max(.25, .95 - L * .08));
    while (x < end - v * 1.1) {
      // an upper path: the ground below is full of obstacles, the friends and balloons are up there
      if (L > 1 && !first && since > 0 && x < end - v * 4.2 && (paths < 2 || Math.random() < .5)) {
        const len = v * (1.9 + Math.random() * .8), two = L > 3 && Math.random() < .65; w.plats.push({ x, w: len, y: FLOOR, v: paths % 3 });
        for (let q = x + v * .75; q < x + len - v * .2; q += v * 1.05) ob(Math.random() < .6 ? 'low' : 'pair', q);
        if (two) { const a = x + len * .45, l = v * 1.5; w.plats.push({ x: a, w: l, y: FLOOR * 2, v: (paths + 1) % 3 }); spots.push([a + l * .7, FLOOR * 2]); b(a + l * .3, FLOOR * 2 + 36); b(a + l * .5, FLOOR * 2 + 36); }
        else { spots.push([x + len * .75, FLOOR]); if (L > 4) ob('low', x + len * .42, FLOOR); b(x + len * .55, FLOOR + (L > 4 ? 84 : 36)); }
        b(x + len * .25, FLOOR + 36); paths++; since = 0; x = Math.max(x + len, two ? x + len * .45 + v * 1.5 : 0) + v * 1.05; continue;
      }
      since++;
      let n; do n = pool[Math.random() * pool.length | 0]; while (n === last && pool.length > 1 && n !== 'low'); if (first) { n = first; first = ''; } last = n;      // a new kind shows up first in its level
      const K = KIND[n]; ob(n, x);
      if (n === 'over') b(x + K.w / 2, 34); else if (Math.random() < .5) b(x + K.w / 2, n === 'tall' ? 165 : 112);
      const gap = gapOf(); spots.push([x + K.w + gap * .55, 0]); x += K.w + gap;
    }
    // 3 friends per level: upper paths first, the rest on the ground, spread over the street
    const up = spots.filter(s => s[1]), low = spots.filter(s => !s[1]); while (up.length > 3) up.splice(Math.random() * up.length | 0, 1);
    for (let i = up.length, m = 3 - i, j = 0; j < m && low.length; j++) up.push(low[Math.floor((j + .5) / m * low.length)]);
    up.forEach(s => pal(s[0], s[1]));
    w.level = L; w.from = from; w.end = end; w.v = v; w.left = len / v + Math.max(.2, 2.3 - L * .3); w.doors.push({ x: end, L });
  }
  function start() { w = { x: 0, y: 0, vy: 0, jumps: 0, air: false, on: 0, plats: [], pals: [], crew: [], slow: 0, safe: 0, got: 0, obs: [], bal: [], doors: [], trail: [], friends: 0, won: 0, phase: 'run', bits: [] }; street(+S.lvl, 0); TBG.banner(st, 'Level ' + w.level); hud(); }
  function hud() { st.querySelector('#cnt').textContent = w ? 'Level ' + w.level : ''; st.querySelector('#clock').textContent = w ? Math.max(0, w.left).toFixed(1) + ' s' : ''; }
  const floorAt = (x, y) => w.plats.reduce((f, p) => x > p.x - 8 && x < p.x + p.w + 8 && p.y <= y + .01 && p.y > f ? p.y : f, 0);      // highest floor under a point
  function jump() {
    if (!w || w.phase !== 'run') return;
    if (!w.air) { w.vy = 520; w.air = true; w.jumps = 1; TBG.sfx('jump'); } else if (w.jumps < 2 && w.vy < 380) { w.vy = 470; w.jumps = 2; TBG.sfx('jump2'); } else if (w.vy < 0 && w.y - floorAt(w.x, w.y) < 36) w.again = true;
  }
  function tick(dt) {
    T += dt;
    if (w && w.phase !== 'over') {
      if (w.phase === 'run') {
        w.left -= dt; w.slow = Math.max(0, w.slow - dt); w.safe = Math.max(0, w.safe - dt); w.x += w.v * (w.slow > 0 ? .4 : 1) * dt;
        w.obs.forEach(o => { const K = KIND[o.n]; if (o.x0 !== undefined && o.x0 - w.x < 330) o.x += K.vx * dt;
          if (!o.hit && !w.safe && w.x + 9 > o.x + 4 && w.x - 9 < o.x + K.w - 4 && w.y < o.y + K.y1 - 4 && w.y + 60 > o.y + K.y0) { o.hit = 1; TBG.sfx('hit'); w.slow = 1.3; w.safe = 1.7; } });
        w.bal.forEach(b => { if (!b.got && Math.abs(b.x - w.x) < 25 && Math.abs(b.y - (w.y + 34)) < 40) { b.got = 1; TBG.sfx('balloon'); w.got++; w.left += .2; w.bits.push({ x: PX, y: w.y + 60, vx: 0, vy: 90, t: .7, text: '+0.2' }); } });
        w.pals.forEach(q => { if (!q.got && Math.abs(q.x - w.x) < 20 && Math.abs(q.y - w.y) < 52) { q.got = 1; TBG.sfx('friend', w.crew.length * 2); w.crew.push(q.i); w.friends++; w.left += .5; w.bits.push({ x: PX, y: w.y + 84, vx: 0, vy: 90, t: .8, text: '+0.5' }); } });
        if (w.x >= w.end) { const L = w.level; w.won += TBG.cleared(L); TBG.sfx(w.left >= 0 ? 'level' : 'late'); 
          for (let i = 0; i < 46; i++) w.bits.push({ x: 110 + Math.random() * 150, y: 110, vx: (Math.random() - .6) * 260, vy: 160 + Math.random() * 260, t: 1.7, c: i % 5, r: Math.random() * 6 });
          if (w.left >= 0) { const extra = S.best.party === L ? '+' + L : ''; street(L + 1, w.end); TBG.banner(st, 'Level ' + w.level, extra); w.obs = w.obs.filter(o => o.x > w.x - 300); w.bal = w.bal.filter(b => b.x > w.x - 300); w.plats = w.plats.filter(p => p.x + p.w > w.x - 300); w.pals = w.pals.filter(q => q.x > w.x - 300); w.doors[w.doors.length - 2].guests = w.crew; w.crew = []; } else { w.phase = 'late'; w.wait = 1.8; } }
      } else { w.wait -= dt; if (w.wait <= 0) result(); }
      const d = dt * (calm ? .78 : 1), was = w.y;
      if (!w.air && floorAt(w.x, w.y) < w.y - 1) { w.air = true; w.vy = 0; w.jumps = 1; }                 // ran off the end: one jump is left
      if (w.air) { w.y += w.vy * d; w.vy -= 1500 * d; const f = floorAt(w.x, was); if (w.vy < 0 && w.y <= f) { w.y = f; w.vy = 0; w.air = false; w.jumps = 0; TBG.sfx('land'); if (w.again) { w.again = false; jump(); } } }
      const beat = TBG.music && TBG.music.eighth(), foot = beat === null || beat === undefined ? Math.floor(T * 13 / Math.PI) : beat; if (foot !== w.foot) { w.foot = foot; if (!w.air && w.phase === 'run') TBG.sfx('step'); }
      w.trail.push([w.x, w.y]); if (w.trail.length > 260) w.trail.shift();
      w.bits.forEach(b => { if (!b.text) b.vy -= 420 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.t -= dt; b.r += dt * 6; }); w.bits = w.bits.filter(b => b.t > 0); hud();
    }
    draw();
  }
  function yAt(x) { const t = w.trail; for (let i = t.length - 1; i >= 0; i--) if (t[i][0] <= x) return t[i][1]; return 0; }
  function draw() {
    g.setTransform(k, 0, 0, k, 0, 0);
    const x = w ? w.x : T * 26, run = !w || w.phase === 'run', crew = [];
    for (let n = w ? Math.min(3, w.crew.length) : 0, i = n; i >= 0; i--) crew.push({ i: i && w.crew[w.crew.length - i], x: PX - i * 29, lead: !i, y: i ? yAt(w.x - i * 29) : w ? w.y : 0, run: run ? T * 13 - i * 1.3 : null });
    art({ H, T, x, level: w ? w.level : +S.lvl, crew, stumble: !!w && w.slow > 0, blink: !!w && w.safe > 0 && w.slow <= 0 && Math.floor(T * 12) % 2 === 1, party: !run,
      plats: w ? w.plats.map(p => ({ sx: p.x - x + PX, w: p.w, y: p.y, v: p.v })).filter(p => p.sx < W + 30 && p.sx + p.w > -30) : [], pals: w ? w.pals.filter(q => !q.got).map(q => ({ sx: q.x - x + PX, y: q.y, i: q.i })).filter(q => q.sx > -60 && q.sx < W + 40) : [],
      obs: w ? w.obs.map(o => ({ n: o.n, y: o.y, v: o.v, hit: o.hit, id: Math.round(o.x0 || o.x), sx: o.x - x + PX, w: KIND[o.n].w })).filter(o => o.sx > -110 && o.sx < W + 60) : [],
      bal: w ? w.bal.filter(b => !b.got).map(b => ({ c: b.c, y: b.y + Math.sin(T * 3 + b.x) * 4, sx: b.x - x + PX })).filter(b => b.sx > -30 && b.sx < W + 30) : [],
      doors: w ? w.doors.map(d => ({ L: d.L, guests: d.guests || [], sx: d.x - x + PX + 44 })).filter(d => d.sx > -260 && d.sx < W + 40) : [], bits: w ? w.bits : [], prog: w ? Math.min(1, (w.x - w.from) / (w.end - w.from)) : null });
  }
  function result() {
    w.phase = 'over'; const L = w.level;
    TBG.panel(st, `<h1>Level ${L}</h1><p>${w.friends} ${w.friends === 1 ? 'friend' : 'friends'} picked up · ${w.got} balloons</p><p class="pay">${w.won ? `+${w.won} ${w.won === 1 ? 'point' : 'points'} · ` : ''}${TBG.left()}</p>`, TBG.playBtns('Run again', start, intro).concat([['Done', () => { w = null; hud(); intro(); }, true]]));
  }
  function intro() { TBG.panel(st, `<h1>Late for the party</h1><p class="pay">${TBG.left()}</p>`, TBG.playBtns('Run', start, intro)); }
  cv.addEventListener('pointerdown', jump); const key = e => { if (e.key === 'ArrowUp') { e.preventDefault(); jump(); } }; addEventListener('keydown', key);
  size(); hud(); halt = TBG.loop(tick); if (S.time !== 'night') intro();
  TBG.debug = () => w && { x: w.x, y: w.y, vy: w.vy, jumps: w.jumps, v: w.v, left: w.left, level: w.level, phase: w.phase, friends: w.friends, got: w.got, won: w.won, jump, air: w.air, end: w.end, plats: w.plats, pals: w.pals, crew: w.crew, obs: w.obs.map(o => ({ n: o.n, x: o.x, y: o.y, hit: o.hit, ...KIND[o.n] })) };
  return () => { halt(); ro.disconnect(); removeEventListener('keydown', key); };
};
