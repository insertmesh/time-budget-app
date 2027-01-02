/* Late for the party (reward game): one run through ever faster streets. Friends wait along the way, mostly up on the upper paths; whoever you pick up
   runs with you, gives 0.5 s and goes into the party at the end of the level (so the queue never gets longer than 3).
   3 lives: a hit costs one; so does reaching the door too late or with something missing (from level 5 all balloons, from level 8 all friends), and the level is
   played again on a new street. Lives are full again at each new level up to level 11, never after that. No lives left = the run ends.
   Tap = jump, tap again in the air = second jump. Upper paths: from level 2 one floor up, from level 4 two; you jump up through them and land on top. A balloon gives 0.2 s.
   Levels 1 to 5 bring a new obstacle each, after that it gets faster and the obstacles stand closer together. Units: 360 wide, ground at y 0, up is positive. Looks: party.shadow.js (A), party.doodle.js (B). */
/* The pure part (no screen, no sound): street generator and movement. The game below and the tests (reachability) use the same code.
   p = the runner { x, y, vy, jumps, air, again }, w = the run (it is a runner too). */
TBG.PARTY = (() => {
  'use strict';
  // what can be in the way: w = width, y0-y1 = height range that hits you; from = first level it appears in
  const KIND = { low: { w: 32, y0: 0, y1: 30, from: 1 }, pair: { w: 88, y0: 0, y1: 28, from: 2 }, over: { w: 46, y0: 72, y1: 400, from: 3 }, mover: { w: 36, y0: 0, y1: 28, from: 4, vx: -75 }, tall: { w: 32, y0: 0, y1: 92, from: 5 } };
  const FLOOR = 78;                              // height of one upper path; a single jump reaches 90
  const speed = (L, calm) => (calm ? .78 : 1) * (L < 4 ? 165 + L * 17 : L < 11 ? 216 + (L - 3) * 19 : Math.min(380, 349 + (L - 10) * 7));      // clearly faster from level 4 on, top speed at level 15
  function street(w, L, from, calm) {
    const v = speed(L, calm), len = v * (15 + Math.min(L, 6)), end = from + len, pool = Object.keys(KIND).filter(n => KIND[n].from <= L);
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
    w.needB = w.bal.filter(b => b.x >= from).length; w.needP = up.length; w.lb = 0; w.lp = 0;
    w.level = L; w.from = from; w.end = end; w.v = v; w.left = len / v + Math.max(.2, 2.3 - L * .3); w.doors.push({ x: end, L });
  }
  const floorAt = (plats, x, y) => plats.reduce((f, p) => x > p.x - 8 && x < p.x + p.w + 8 && p.y <= y + .01 && p.y > f ? p.y : f, 0);      // highest floor under a point
  function jump(p, plats) {                     // returns the name of the sound, or null
    if (!p.air) { p.vy = 520; p.air = true; p.jumps = 1; return 'jump'; }
    if (p.jumps < 2 && p.vy < 380) { p.vy = 470; p.jumps = 2; return 'jump2'; }
    if (p.vy < 0 && p.y - floorAt(plats, p.x, p.y) < 36) p.again = true;
    return null;
  }
  function advance(w, dt) {                     // forward, and the obstacles that move
    w.x += w.v * (w.slow > 0 ? .4 : 1) * dt;
    w.obs.forEach(o => { if (o.x0 !== undefined && o.x0 - w.x < 330) o.x += KIND[o.n].vx * dt; });
  }
  const hits = (p, o) => { const K = KIND[o.n]; return p.x + 9 > o.x + 4 && p.x - 9 < o.x + K.w - 4 && p.y < o.y + K.y1 - 4 && p.y + 60 > o.y + K.y0; };
  const takesBalloon = (p, b) => Math.abs(b.x - p.x) < 25 && Math.abs(b.y - (p.y + 34)) < 40;
  const takesPal = (p, q) => Math.abs(q.x - p.x) < 20 && Math.abs(q.y - p.y) < 52;
  function fly(p, plats, d, sfx, running) {     // up and down; d = the time step for jumps
    const was = p.y;
    if (!p.air && floorAt(plats, p.x, p.y) < p.y - 1) { p.air = true; p.vy = 0; p.jumps = 1; }                 // ran off the end: one jump is left
    if (p.air) {
      p.y += p.vy * d; p.vy -= 1500 * d; const f = floorAt(plats, p.x, was);
      if (p.vy < 0 && p.y <= f) { p.y = f; p.vy = 0; p.air = false; p.jumps = 0; sfx('land'); if (p.again) { p.again = false; if (running) { const s = jump(p, plats); if (s) sfx(s); } } }
    }
  }
  return { KIND, FLOOR, speed, street, floorAt, jump, advance, hits, takesBalloon, takesPal, fly };
})();
TBG.GAMES.party = (st, S) => {
  'use strict';
  const P = TBG.PARTY, KIND = P.KIND;
  const W = 360, PX = 118, LIVES = 3, calm = S.speed === 'calm';
  st.innerHTML = '<div class="party"><canvas></canvas><div class="hud"><b id="cnt"></b><span id="clock"></span><span id="lives" hidden><span id="hearts" role="img"></span><span id="counts"></span></span></div></div>';
  const cv = st.querySelector('canvas'), g = cv.getContext('2d'), art = TBG.ART['party_' + S.design](g, W);
  let k = 1, H = 560, w = null, halt = null, T = 0, shownLives = 0;
  function size() { const r = cv.getBoundingClientRect(), d = Math.min(3, devicePixelRatio || 1); k = r.width / W * d; cv.width = r.width * d; cv.height = r.height * d; H = r.height / r.width * W; }
  const ro = new ResizeObserver(() => { size(); draw(); }); ro.observe(cv);

  const sfx = n => TBG.sfx(n);
  function start() { w = { x: 0, y: 0, vy: 0, jumps: 0, air: false, on: 0, plats: [], pals: [], crew: [], slow: 0, safe: 0, got: 0, obs: [], bal: [], doors: [], trail: [], friends: 0, won: 0, phase: 'run', bits: [], lives: LIVES }; P.street(w, +S.lvl, 0, calm); TBG.banner(st, 'Level ' + w.level); shownLives = 0; hud(); }
  const HEART = '<svg class="heart" viewBox="0 0 24 24"><path d="M12 21C5 15.5 2.5 12.2 2.500 8.600 2.500 5.800 4.700 3.700 7.300 3.700c2 0 3.700 1.100 4.700 2.900 1-1.800 2.700-2.900 4.700-2.900 2.600 0 4.800 2.100 4.800 4.900 0 3.600-2.500 6.900-9.500 12.400z"/></svg>';
  const BALLOON = '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="9" rx="7" ry="8"/><path class="thin" d="M12 17c3 2-3 3 0 6"/></svg>';
  const FRIEND = '<svg viewBox="0 0 24 24"><circle cx="12" cy="7" r="5"/><path d="M3 22c0-6 4-8.500 9-8.500s9 2.500 9 8.500z"/></svg>';
  // top bar: hearts, and from level 5 / 8 the balloons and friends of this level. Each part is only redrawn when it changed, so the heart's pop is not restarted.
  const drawn = {}, put = (id, html) => { if (drawn[id] !== html) st.querySelector(id).innerHTML = drawn[id] = html; };
  function stats() {
    st.querySelector('#lives').hidden = !w; if (!w) return;
    const L = w.level, n = w.lives, before = Math.max(n, shownLives);
    if (n !== shownLives) {
      put('#hearts', Array.from({ length: LIVES }, (_, i) => HEART.replace('"heart"', `"heart${i < n ? '' : ' lost'}${i >= n && i < before ? ' pop' : ''}"`)).join(''));
      st.querySelector('#hearts').ariaLabel = 'Lives: ' + n; shownLives = n;
    }
    put('#counts', (L >= 5 ? `<span id="nb">${BALLOON}${w.lb}/${w.needB}</span>` : '') + (L >= 8 ? `<span id="np">${FRIEND}${w.lp}/${w.needP}</span>` : ''));
  }
  function hud() { st.querySelector('#cnt').textContent = w ? 'Level ' + w.level : ''; st.querySelector('#clock').textContent = w ? Math.max(0, w.left).toFixed(1) + ' s' : ''; stats(); }
  // one life gone; with none left the run is over
  function lose() {
    w.lives--; if (w.lives > 0) return;
    w.phase = 'out'; w.wait = 1.8; w.bits = [];
    // the friends stop here too: each gets its own height, so one in the air or on an upper path can land
    w.mates = w.crew.slice(-3).map((_, j) => { const x = w.x - (j + 1) * 29; return { x, y: yAt(x), vy: 0, jumps: 0, air: false, again: false }; });
  }
  // a new street behind the door: the next level, or the same one again
  function onward(L, extra) {
    P.street(w, L, w.end, calm); TBG.banner(st, 'Level ' + w.level, extra); w.obs = w.obs.filter(o => o.x > w.x - 300); w.bal = w.bal.filter(b => b.x > w.x - 300); w.plats = w.plats.filter(p => p.x + p.w > w.x - 300); w.pals = w.pals.filter(q => q.x > w.x - 300); w.crew = [];
  }
  // at the door: in time and nothing missing (balloons from level 5, friends from level 8)
  function door() {
    const L = w.level;
    if (w.left >= 0 && (L < 5 || w.lb >= w.needB) && (L < 8 || w.lp >= w.needP)) {
      w.won += TBG.cleared(L); TBG.sfx('level');
      for (let i = 0; i < 46; i++) w.bits.push({ x: 110 + Math.random() * 150, y: 110, vx: (Math.random() - .6) * 260, vy: 160 + Math.random() * 260, t: 1.7, c: i % 5, r: Math.random() * 6 });
      if (L < 11) w.lives = LIVES;                // levels 1 to 11 start with full lives; after that they are never refilled
      const crew = w.crew; onward(L + 1, S.best.party === L ? '+' + L : ''); w.doors[w.doors.length - 2].guests = crew;
    } else { TBG.sfx('late'); lose(); if (w.phase === 'run') onward(L, ''); }
  }
  function jump() {
    if (!w || w.phase !== 'run') return;
    const s = P.jump(w, w.plats); if (s) sfx(s);
  }
  function tick(dt) {
    T += dt;
    if (w && w.phase !== 'over') {
      if (w.phase === 'run') {
        w.left -= dt; w.slow = Math.max(0, w.slow - dt); w.safe = Math.max(0, w.safe - dt); P.advance(w, dt);
        w.obs.forEach(o => { if (w.phase === 'run' && !o.hit && !w.safe && P.hits(w, o)) { o.hit = 1; TBG.sfx('hit'); w.slow = 1.3; w.safe = 1.7; lose(); if (w.phase === 'out') TBG.sfx('late'); } });
        if (w.phase === 'run') {
          w.bal.forEach(b => { if (!b.got && P.takesBalloon(w, b)) { b.got = 1; TBG.sfx('balloon'); w.got++; if (b.x >= w.from) w.lb++; w.left += .2; w.bits.push({ x: PX, y: w.y + 60, vx: 0, vy: 90, t: .7, text: '+0.2' }); } });
          w.pals.forEach(q => { if (!q.got && P.takesPal(w, q)) { q.got = 1; TBG.sfx('friend', w.crew.length * 2); w.crew.push(q.i); w.friends++; if (q.x >= w.from) w.lp++; w.left += .5; w.bits.push({ x: PX, y: w.y + 84, vx: 0, vy: 90, t: .8, text: '+0.5' }); } });
          if (w.x >= w.end) door();
        }
      } else { w.wait -= dt; if (w.wait <= 0) result(); }
      P.fly(w, w.plats, dt * (calm ? .78 : 1), sfx, w.phase === 'run');
      if (w.phase !== 'run') w.mates.forEach(m => P.fly(m, w.plats, dt * (calm ? .78 : 1), () => {}, false));
      const beat = TBG.music && TBG.music.eighth(), foot = beat === null || beat === undefined ? Math.floor(T * 13 / Math.PI) : beat; if (foot !== w.foot) { w.foot = foot; if (!w.air && w.phase === 'run') TBG.sfx('step'); }
      w.trail.push([w.x, w.y]); if (w.trail.length > 260) w.trail.shift();
      w.bits.forEach(b => { if (!b.text) b.vy -= 420 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.t -= dt; b.r += dt * 6; }); w.bits = w.bits.filter(b => b.t > 0); hud();
    }
    draw();
  }
  function yAt(x) { const t = w.trail; for (let i = t.length - 1; i >= 0; i--) if (t[i][0] <= x) return t[i][1]; return 0; }
  function draw() {
    g.setTransform(k, 0, 0, k, 0, 0);
    const x = w ? w.x : T * 26, run = !w || w.phase === 'run', sad = !run, crew = [];   // sad = no lives left: everyone stands with head down
    for (let n = w ? Math.min(3, w.crew.length) : 0, i = n; i >= 0; i--) crew.push({ i: i && w.crew[w.crew.length - i], x: PX - i * 29, lead: !i, y: i ? (sad ? w.mates[i - 1].y : yAt(w.x - i * 29)) : w ? w.y : 0, run: run ? T * 13 - i * 1.3 : null });
    art({ H, T, x, level: w ? w.level : +S.lvl, crew, stumble: run && !!w && w.slow > 0, blink: run && !!w && w.safe > 0 && w.slow <= 0 && Math.floor(T * 12) % 2 === 1, sad,
      plats: w ? w.plats.map(p => ({ sx: p.x - x + PX, w: p.w, y: p.y, v: p.v })).filter(p => p.sx < W + 30 && p.sx + p.w > -30) : [], pals: w ? w.pals.filter(q => !q.got).map(q => ({ sx: q.x - x + PX, y: q.y, i: q.i })).filter(q => q.sx > -60 && q.sx < W + 40) : [],
      obs: w ? w.obs.map(o => ({ n: o.n, y: o.y, v: o.v, hit: o.hit, id: Math.round(o.x0 || o.x), sx: o.x - x + PX, w: KIND[o.n].w })).filter(o => o.sx > -110 && o.sx < W + 60) : [],
      bal: w ? w.bal.filter(b => !b.got).map(b => ({ c: b.c, y: b.y + Math.sin(T * 3 + b.x) * 4, sx: b.x - x + PX })).filter(b => b.sx > -30 && b.sx < W + 30) : [],
      doors: w ? w.doors.map(d => ({ L: d.L, guests: d.guests || [], sx: d.x - x + PX + 44 })).filter(d => d.sx > -260 && d.sx < W + 40) : [], bits: w ? w.bits : [], prog: w ? Math.min(1, (w.x - w.from) / (w.end - w.from)) : null });
  }
  function result() {
    w.phase = 'over'; const L = w.level;
    TBG.panel(st, `<h1>Level ${L}</h1><p>${w.friends} ${w.friends === 1 ? 'friend' : 'friends'} picked up · ${w.got} balloons</p><p class="pay">${w.won ? `+${w.won} ${w.won === 1 ? 'point' : 'points'} · ` : ''}${TBG.left()}</p>`
      + (S.free && w.lives <= 0 ? '<p class="dev">DEV: all lives gone, 1 round used. Without a saved round the game is locked now.</p>' : ''),        // F-166: remove when the games are green lit
      TBG.playBtns('Run again', start, intro).concat([['Done', () => { w = null; hud(); intro(); }, true]]));
  }
  function intro() { TBG.panel(st, `<h1>Late for the party</h1><p class="pay">${TBG.left()}</p>`, TBG.playBtns('Run', start, intro)); }
  cv.addEventListener('pointerdown', jump); const key = e => { if (e.key === 'ArrowUp') { e.preventDefault(); jump(); } }; addEventListener('keydown', key);
  size(); hud(); halt = TBG.loop(tick); if (S.time !== 'night') intro();
  TBG.debug = () => w && { run: w, lives: w.lives, lb: w.lb, lp: w.lp, needB: w.needB, needP: w.needP, bal: w.bal, x: w.x, y: w.y, vy: w.vy, jumps: w.jumps, v: w.v, left: w.left, level: w.level, phase: w.phase, friends: w.friends, got: w.got, won: w.won, jump, air: w.air, end: w.end, plats: w.plats, pals: w.pals, crew: w.crew, obs: w.obs.map(o => ({ n: o.n, x: o.x, y: o.y, hit: o.hit, ...KIND[o.n] })) };
  return () => { halt(); ro.disconnect(); removeEventListener('keydown', key); };
};
