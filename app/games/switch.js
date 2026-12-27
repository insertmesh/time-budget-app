/* Switch! (earn game): activities fall, tap the tile they belong to. Names = the app's starting activities.
   An activity that exists under two categories accepts both. */
TBG.GAMES.switch = (st, S) => {
  'use strict';
  const TILES = [['a09', 'Work'], ['a08', 'Commute'], ['a05', 'Chores'], ['a06', 'Food'], ['a01', 'Family'], ['a02', 'Friends'], ['a04', 'Hobby'], ['a03', 'Self Care']];
  const ACTS = [['Client work', 'a09'], ['Production', 'a09'], ['Emails & calls', 'a09'], ['Bureaucracy', 'a09 a05'], ['Picking up kids', 'a08 a01'], ['School run', 'a08 a01'], ['Drive to friends', 'a08 a02'],
    ['Cleaning, dishes', 'a05'], ['Laundry', 'a05'], ['Shopping', 'a05'], ['Repairs', 'a05'], ['Coffee / breakfast', 'a06'], ['Lunch break', 'a06'], ['Dinner', 'a06'], ['Cooking', 'a06'],
    ['Kids', 'a01'], ['Partner', 'a01'], ['Outing', 'a01'], ['Party', 'a02'], ['Helping out', 'a02'], ['Call a friend', 'a02'], ['Making music', 'a04'], ['Synths', 'a04'], ['Sofa', 'a03'], ['Walk', 'a03'], ['TV', 'a03 a01'], ['Games', 'a03 a04']];
  const WAIT = { now: 'Lunch break', next: 'Client work', cat: 'a09', sec: 25 }, ROUND = 45, BUFFER = 3;
  const art = TBG.ART['switch_' + S.design];                 // looks: switch.post.js (A), switch.lcd.js (B)
  st.innerHTML = `<div class="sw">${S.design === 'a' ? art.scene : ''}<div class="hud"><b id="cnt">0</b><span id="clock"></span></div><div class="screen">${S.design === 'b' ? art.scene : ''}<div class="lane"></div></div>
    <div class="buffer"><span>Buffer</span>${'<i></i>'.repeat(BUFFER)}</div>
    <div class="grid">${TILES.map(([id, n]) => `<button type="button" data-cat="${id}"><img src="tiles/${S.tiles}_${id}.webp" alt="">${n}</button>`).join('')}</div></div>`;
  const q = s => st.querySelector(s), lane = q('.lane'), grid = q('.grid');
  const wait = S.from === 'wait', calm = S.speed === 'calm';
  let g = null, halt = null, last = '';
  const fmt = s => Math.floor(s / 60) + ':' + String(Math.ceil(s) % 60).padStart(2, '0');
  const total = wait ? WAIT.sec : ROUND;

  function intro() { TBG.panel(st, `<h1>Switch!</h1><p class="pay">${wait ? '+2 points for the real tap' : TBG.payText()}</p>`, [[wait ? 'Play until it ends' : 'Play', start]]); }

  function start() {
    g = { t: total, drops: [], next: 0, n: 0, buf: 0, phase: 'play' };
    lane.innerHTML = ''; grid.classList.remove('locked'); hud();
    halt = TBG.loop(tick);
  }
  function hud() { q('#cnt').textContent = g ? g.n : 0; q('#clock').textContent = wait ? `${WAIT.now} ends in ${fmt(g ? g.t : total)}` : fmt(g ? g.t : total);
    st.querySelectorAll('.buffer i').forEach((x, i) => x.classList.toggle('on', !!g && i < g.buf)); }
  function spawn() {
    let a; do a = ACTS[Math.random() * ACTS.length | 0]; while (a[0] === last); last = a[0];
    const el = document.createElement('div'); el.className = 'drop'; el.innerHTML = art.drop(a[0]);
    lane.appendChild(el);
    const d = { el, cats: a[1].split(' '), y: -90, x: 8 + Math.random() * Math.max(0, lane.clientWidth - 180), ph: Math.random() * 6 };
    d.h = el.offsetHeight; g.drops.push(d);
  }
  function tick(dt) {
    if (g.phase !== 'play') return;
    g.t -= dt; g.next -= dt;
    const fall = Math.max(calm ? 4.6 : 2.6, (calm ? 7 : 5.4) - g.n * .1), v = (lane.clientHeight + 40) / fall;
    if (g.next <= 0 || !g.drops.length) { spawn(); g.next = fall * .5; }
    g.drops.forEach(d => { d.y += v * dt; d.ph += dt * 2; const z = art.grid; d.el.style.transform = z ? `translate(${Math.round((d.x + Math.sin(d.ph) * 9) / z) * z}px, ${Math.round(d.y / z) * z}px)` : `translate(${d.x + Math.sin(d.ph) * 7}px, ${d.y}px) rotate(${Math.sin(d.ph) * 5}deg)`; });
    g.drops.sort((a, b) => b.y - a.y).forEach((d, i) => d.el.classList.toggle('first', i === 0));
    const d = g.drops[0];
    if (d && d.y + d.h > lane.clientHeight) {
      g.drops.shift(); d.el.remove(); g.buf++; TBG.sfx('lost');
      if (g.buf >= BUFFER) { if (wait) { g.buf = 0; TBG.say(st, 'Buffer emptied, carry on', lane.clientHeight - 40); } else { hud(); return end('Buffer full'); } }
    }
    hud();
    if (g.t <= 0) wait ? real() : end("Time's up");
  }
  function real() {                                   // the real tap: tiles stay locked for a moment, so a game tap can't switch by accident
    g.phase = 'lock'; halt(); lane.innerHTML = `<div class="real">${WAIT.now} is over<b>${WAIT.next}</b></div>`;
    q('#clock').textContent = 'Game finished'; grid.classList.add('locked');
    g.lock = setTimeout(() => { g.phase = 'real'; grid.classList.remove('locked'); q(`[data-cat=${WAIT.cat}]`).classList.add('next'); }, 1200);
  }
  function end(why) {
    g.phase = 'end'; TBG.sfx('end'); halt(); lane.innerHTML = '';
    const paid = g.n > 0 && S.earned < TBG.PAID_ROUNDS; if (paid) { S.earned++; S.wallet++; }
    TBG.panel(st, `<h1>${g.n} sorted</h1><p>${why}.</p><p class="pay">${paid ? '+1 point' : g.n ? 'Played for fun' : 'No point without a tap'} · you have ${S.wallet}</p>`, [['Play again', start], ['Done', () => { g = null; hud(); intro(); }, true]]);
  }
  grid.addEventListener('pointerdown', e => {
    const b = e.target.closest('button'); if (!b || !g) return;
    const cat = b.dataset.cat, flash = c => { b.classList.remove('hit', 'no'); void b.offsetWidth; b.classList.add(c); };
    if (g.phase === 'play') {
      const i = g.drops.findIndex(d => d.cats.includes(cat));
      if (i < 0) { TBG.sfx('wrong'); return flash('no'); }
      const d = g.drops.splice(i, 1)[0], r = b.getBoundingClientRect(), l = lane.getBoundingClientRect();
      g.n++; TBG.sfx('right'); flash('hit'); hud();
      d.el.style.transition = 'transform .22s ease-in, opacity .22s'; d.el.style.transform = `translate(${r.left - l.left + r.width / 2 - 82}px, ${l.height}px) scale(.3)`; d.el.style.opacity = 0;
      setTimeout(() => d.el.remove(), 230);
    } else if (g.phase === 'real') {
      g.phase = 'end'; q('.next').classList.remove('next'); lane.innerHTML = ''; S.wallet += 2;
      const same = cat === WAIT.cat;
      TBG.panel(st, `<h1>${same ? WAIT.next : TILES.find(t => t[0] === cat)[1]} is running</h1><p>${same ? '' : `Planned: ${WAIT.next} · `}${g.n} sorted</p><p class="pay">+2 points · you have ${S.wallet}</p>`,
        [['Done', () => { g = null; hud(); intro(); }]]);
    }
  });
  hud(); if (S.time !== 'night') intro();
  TBG.debug = () => g && { n: g.n, t: g.t, buf: g.buf, phase: g.phase, drops: g.drops.map(d => ({ cats: d.cats, y: d.y })) };
  return () => { if (halt) halt(); if (g) clearTimeout(g.lock); };
};
