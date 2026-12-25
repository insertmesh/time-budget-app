/* Not now! (earn game): your planned activity is in the middle. Tap distractions away, let useful things through.
   A distraction that arrives only pauses the ring until you send it off (2 taps). The round always ends with the activity finished. */
TBG.GAMES.notnow = (st, S) => {
  'use strict';
  const PLAN = [['a04', 'Making music'], ['a01', 'Partner'], ['a02', 'Party'], ['a06', 'Cooking'], ['a03', 'Walk'], ['a05', 'Laundry'], ['a09', 'Client work']];
  const NEED = 32, EDGE = 'stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"';
  const I = b => `<svg viewBox="0 0 32 32" fill="none" ${EDGE}>${b}</svg>`, hot = 'none', cool = 'none', art = TBG.ART['notnow_' + S.design];
  const BAD = [
    ['Ping!', `<rect x="9" y="3" width="14" height="26" rx="3" fill="${hot}"/><path d="M14 25h4M3 9l3 2M3 19l3-2M29 9l-3 2M29 19l-3-2"/>`],
    ['One more video', `<rect x="3" y="6" width="26" height="18" rx="4" fill="${hot}"/><path d="M13 11v8l7-4z" fill="currentColor"/><path d="M10 28h12"/>`],
    ['Quick email', `<rect x="3" y="7" width="26" height="18" rx="3" fill="${hot}"/><path d="M4 9l12 9 12-9"/>`],
    ['Big sale!', `<path d="M4 15L16 3h11v11L15 27z" fill="${hot}"/><circle cx="22" cy="9" r="2" fill="currentColor"/><path d="M11 15l6 6"/>`],
    ['Who is right?', `<path d="M3 5h17v12H11l-5 5v-5H3z" fill="${hot}"/><path d="M23 11h6v12h-3v5l-5-5h-7"/>`],
    ['New top score', `<path d="M9 4h14v8a7 7 0 0 1-14 0zM16 19v6M10 28h12" fill="${hot}"/><path d="M9 7H4q0 7 6 7M23 7h5q0 7-6 7"/>`]
  ];
  const GOOD = [
    ['Water', `<path d="M8 5h16l-2 23H10z"/><path d="M9 14h14l-1.200 14H10z" fill="${cool}"/>`],
    ['Stretch', `<circle cx="16" cy="7" r="4" fill="${cool}"/><path d="M16 12v9M16 14L7 5M16 14l9-9M16 21l-6 8M16 21l6 8"/>`],
    ['Fresh air', `<path d="M3 12h17q5 0 5-4t-4-4M3 18h22q4 0 4 4t-4 4M3 24h11"/>`],
    ['A snack', `<path d="M16 10q-11-5-11 6 0 12 8 12 3-1 6 0 8 0 8-12 0-11-11-6z" fill="${cool}"/><path d="M16 10q0-6 5-7"/>`]
  ];
  const calm = S.speed === 'calm';                              // looks: notnow.garden.js (A), notnow.glass.js (B)
  st.innerHTML = `<div class="nn"><svg class="ring"><g>${art.scene}<g class="grow">${art.ring}</g></g></svg>
    <div class="core"><img alt=""><b></b></div><div class="hud"><b id="cnt">0</b><span id="note"></span></div></div>`;
  const box = st.querySelector('.nn'), core = st.querySelector('.core'), note = st.querySelector('#note');
  let g = null, halt = null, plan = PLAN[Math.random() * PLAN.length | 0];
  const mid = () => [box.clientWidth / 2, box.clientHeight * .53];
  function setup() { core.querySelector('img').src = `tiles/${S.tiles}_${plan[0]}.webp`; core.querySelector('b').textContent = plan[1];
    const [x, y] = mid(); st.querySelector('.ring g').setAttribute('transform', `translate(${x} ${y})`); art.progress(0); }
  function start() {
    st.querySelectorAll('.pest').forEach(x => x.remove()); plan = PLAN[Math.random() * PLAN.length | 0]; setup();
    g = { p: 0, n: 0, helped: 0, next: .5, list: [], last: '', a: Math.random() * 6, on: true }; halt = TBG.loop(tick);
  }
  function spawn() {
    const good = Math.random() < .27, L = good ? GOOD : BAD; let t; do t = L[Math.random() * L.length | 0]; while (t[0] === g.last || g.list.some(d => d.name === t[0]) && Math.random() < .97); g.last = t[0];
    const el = document.createElement('button'); el.type = 'button'; el.className = 'pest'; el.innerHTML = art.pest(L.indexOf(t), good, I(t[1])) + `<span>${t[0]}</span>`; if (good) el.classList.add('good'); box.appendChild(el);
    // come from the widest free side, so nothing piles up
    const gapOf = a => Math.min(9, ...g.list.filter(d => d.state !== 'out').map(d => Math.abs(Math.atan2(Math.sin(a - d.a), Math.cos(a - d.a)))));
    g.a = Array.from({ length: 9 }, () => Math.random() * 6.283).sort((p, q) => gapOf(q) - gapOf(p))[0]; const d = { el, name: t[0], good, a: g.a, r: 1, state: 'fly', hits: 0 }; g.list.push(d);
    const bug = el.querySelector('.bug'); if (art.turn) bug.style.rotate = d.a - Math.PI / 2 + 'rad'; if (art.flip && Math.cos(d.a) > 0) bug.style.scale = '-1 1';
    el.addEventListener('pointerdown', () => hit(d));
  }
  function hit(d) {
    if (!g || !g.on || d.state === 'out') return;
    if (d.good) { TBG.say(st, 'Oh, that was a good one', 66); return away(d); }
    if (d.state === 'stuck' && ++d.hits < 2) { d.jolt = 1; d.el.dataset.left = '1'; return; }
    g.n++; away(d); hud();
  }
  function away(d) { d.state = 'out'; d.el.classList.remove('stuck'); d.el.style.pointerEvents = 'none'; }
  function hud() { st.querySelector('#cnt').textContent = g ? g.n : 0; const s = g && g.list.some(d => d.state === 'stuck');
    box.classList.toggle('paused', !!s); note.textContent = !g ? 'Not now!' : s ? 'Paused' : g.p > NEED * .8 ? 'Nearly done' : 'In the flow'; }
  function tick(dt) {
    const [cx, cy] = mid(), W = box.clientWidth, H = box.clientHeight, stuck = g.list.filter(d => d.state === 'stuck').length;
    if (!stuck) g.p += dt; g.next -= dt;
    const k = g.p / NEED, travel = (calm ? 5 : 3.7) - k * (calm ? .8 : 1.3);
    if (g.next <= 0 && g.list.filter(d => d.state !== 'out').length < 5 && k < .96) { spawn(); g.next = travel * (.42 - k * .1); }
    g.list.forEach(d => {
      const ca = Math.cos(d.a), sa = Math.sin(d.a), far = Math.min((W / 2 + 60) / Math.abs(ca || 1e-6), (H / 2 + 80) / Math.abs(sa || 1e-6)), near = Math.min(art.near, W / 2 - 54);
      if (d.state === 'fly') { d.r -= dt / travel; if (d.r <= 0) { if (d.good) { g.p += 2; g.helped++; TBG.say(st, d.el.innerText + ' helps!', cy - 130); d.state = 'gone'; d.el.remove(); return; } d.state = 'stuck'; d.el.classList.add('stuck'); d.el.dataset.left = '2'; } }
      if (d.state === 'out') { d.r += dt * 3.2; if (d.r > 1.1) { d.state = 'gone'; d.el.remove(); return; } }
      d.jolt = Math.max(0, (d.jolt || 0) - dt * 5);
      const r = near + (far - near) * Math.max(0, d.r) + (d.jolt || 0) * 14; d.el.style.transform = `translate(${cx + ca * r}px, ${cy + sa * r}px) rotate(${d.state === 'out' ? d.r * 90 : Math.sin(d.r * 14) * 4}deg)`;
    });
    g.list = g.list.filter(d => d.state !== 'gone');
    art.progress(Math.min(1, g.p / NEED)); hud();
    if (g.p >= NEED) end();
  }
  function end() {
    g.on = false; halt(); st.querySelectorAll('.pest').forEach(x => x.remove()); core.querySelector('img').style.animation = 'hit .4s';
    TBG.panel(st, `<h1>${plan[1]}: done!</h1><p>${g.n} ${g.n === 1 ? 'distraction' : 'distractions'} sent away${g.helped ? `, ${g.helped} good ${g.helped === 1 ? 'thing' : 'things'} let in` : ''}.</p><p class="pay">${TBG.pay(g.n > 0)}</p>`, [['Play again', start], ['Done', () => { g = null; art.progress(0); hud(); intro(); }, true]]);
  }
  function intro() { TBG.panel(st, `<h1>Not now!</h1><p class="pay">${TBG.payText()}</p>`, [['Play', start]]); }
  art.begin(st.querySelector('.ring')); setup(); hud(); if (S.time !== 'night') intro();
  TBG.debug = () => g && { p: g.p, n: g.n, helped: g.helped, on: g.on, list: g.list.map(d => ({ good: d.good, state: d.state, el: d.el })) };
  return () => { if (halt) halt(); };
};
