/* Not now! (earn game): a category is in the middle. Tap distractions away, let the things that belong to it through.
   Before the round 5 pictures show for 4 s: 3 not now, 2 welcome. After that only the picture counts: beetle or butterfly (raven or bird) says nothing.
   Only the app's main categories are used, never activities or Commute: activity names are free text, so no fitting distractions can be picked for them.
   A distraction that arrives only pauses the ring until you send it off (2 taps). The round always ends with the activity finished. */
TBG.GAMES.notnow = (st, S) => {
  'use strict';
  // pictures on a 32 x 32 field; colours never say good or bad
  const EDGE = 'stroke="#22190f" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"', NEED = 32, LOOK = 4, art = TBG.ART['notnow_' + S.design];
  const PIC = {
    mail: '<rect x="2" y="7" width="28" height="19" rx="2.500" fill="#fff"/><path d="M3 9l13 10L29 9M3 25l9-8M29 25l-9-8"/>',
    scroll: '<rect x="8" y="1.500" width="16" height="29" rx="3.500" fill="#3b4a6b"/><rect x="10.500" y="5" width="11" height="8" fill="#ffd66b" stroke="none"/><rect x="10.500" y="15" width="11" height="8" fill="#8fd0f0" stroke="none"/><path d="M16 27.500h.1M27 8v15M27 23l-2.500-3M27 23l2.500-3" />',
    laptop: '<rect x="5" y="5" width="22" height="16" rx="2" fill="#8fd0f0"/><path d="M1.500 25.500L5 21h22l3.500 4.500z" fill="#c9cdd6"/><path d="M9 17v-4M13.500 17v-7M18 17v-5M22.500 17V9"/>',
    tv: '<path d="M10 2l6 6 6-6"/><rect x="2" y="8" width="28" height="19" rx="3" fill="#7d6bc9"/><path d="M13 13v9l8-4.500z" fill="#fff"/><path d="M8 27v3M24 27v3"/>',
    gamepad: '<path d="M9 9h14c6 0 8 9 7 14-1 4-5 3-7 0l-2-3H11l-2 3c-2 3-6 4-7 0C1 18 3 9 9 9z" fill="#9aa7bd"/><path d="M9 12.500v6M6 15.500h6"/><circle cx="21" cy="17" r="1.700" fill="#ffd66b"/><circle cx="24.500" cy="13.500" r="1.700" fill="#8fd0f0"/>',
    sale: '<path d="M3 15L15 3h13v13L16 28z" fill="#ffb347"/><circle cx="23" cy="8.500" r="2" fill="#fff"/><path d="M11 19l8-6"/><circle cx="11.500" cy="14" r="1.300" /><circle cx="17.500" cy="18.500" r="1.300"/>',
    broom: '<path d="M27 2L16 16"/><path d="M12 13l8 6-3 4-9-7z" fill="#c98d4e"/><path d="M8 16l9 7-5 7L2 23z" fill="#ffd66b"/><path d="M6 24l3-4M10 27l3-4"/>',
    call: '<path d="M8 2l5 7-3 4c2 4 5 7 9 9l4-3 7 5c-1 5-5 7-9 6C10 27 4 19 2 10 1 6 4 2 8 2z" fill="#6fa8dc"/><path d="M19 3c5 0 9 4 9 9M19 8c2.500 0 4 1.500 4 4"/>',
    water: '<path d="M7 3h18l-2.500 26h-13z" fill="#fff"/><path d="M8.200 12c4-3 8 3 15.600 0L22.500 29h-13z" fill="#7cc6ee"/>',
    tea: '<path d="M4 13h19v8c0 5-3 8-7 8h-5c-4 0-7-3-7-8z" fill="#e59a8a"/><path d="M23 15c8-1 8 9-1 9M9 9c-3-3 2-4 0-7M16 9c-3-3 2-4 0-7"/>',
    phones: '<path d="M4 20v-3a12 12 0 0 1 24 0v3" stroke-width="3"/><rect x="2" y="18" width="7" height="11" rx="3" fill="#ffb347"/><rect x="23" y="18" width="7" height="11" rx="3" fill="#ffb347"/>',
    bath: '<path d="M2 16h28c0 7-3 11-8 11H10c-5 0-8-4-8-11z" fill="#fff"/><path d="M8 27l-2 3M24 27l2 3M25 16V6c0-4-6-4-6 0"/><circle cx="8" cy="13" r="3" fill="#bfe6fa"/><circle cx="13.500" cy="11" r="4" fill="#bfe6fa"/>',
    ball: '<circle cx="16" cy="16" r="13.500" fill="#ffd66b"/><path d="M16 2.500c-6 8-6 19 0 27M16 2.500c6 8 6 19 0 27M2.500 16h27"/>',
    book: '<path d="M16 7C12 3 6 3 2 5v21c4-2 10-2 14 2 4-4 10-4 14-2V5c-4-2-10-2-14 2z" fill="#fff"/><path d="M16 7v21M6 11c2-.5 4-.5 6 .5M6 16c2-.5 4-.5 6 .5M20 11.500c2-1 4-1 6-.5M20 16.500c2-1 4-1 6-.5"/>',
    cheers: '<path d="M3 6l10-2 1 9c0 4-7 6-9 1zM19 4l10 2-2 8c-2 5-9 3-9-1z" fill="#ffd66b"/><path d="M10.500 16l2 12M7 29l10-2M21.500 16l-1.500 11M15 27.500l10 1.500"/>',
    music: '<path d="M11 25V6l17-4v19"/><path d="M11 11l17-4" /><ellipse cx="7" cy="25" rx="5" ry="4" fill="#7d6bc9"/><ellipse cx="24" cy="21.500" rx="5" ry="4" fill="#7d6bc9"/>',
    idea: '<path d="M11 22c0-4-5-5-5-11a10 10 0 0 1 20 0c0 6-5 7-5 11z" fill="#ffe27a"/><path d="M11 26h10M13 30h6M13 12l3 3 3-3M16 15v7"/>',
    window: '<rect x="4" y="3" width="24" height="26" fill="#bfe6fa"/><path d="M16 3v26M4 15h24M7 9q3-3 6 0M19 22q3-3 6 0"/>',
    fruit: '<path d="M16 10c-8-4-13 1-12 8s6 13 12 10c6 3 11-3 12-10s-4-12-12-8z" fill="#f2a65a"/><path d="M16 10c0-4 1-6 3-8M17 7c3-4 7-3 9-2-1 3-5 5-9 2z" fill="#cfd98a"/>'
  };
  // category → 3 distractions, 2 things that belong to it. Work and Self care are the clearest contrast: the laptop is work in one and never welcome in the other
  const PLAN = [['a01', 'Family', ['mail', 'scroll', 'laptop'], ['ball', 'book']], ['a02', 'Friends', ['call', 'scroll', 'mail'], ['cheers', 'music']], ['a03', 'Self care', ['mail', 'scroll', 'broom'], ['tea', 'bath']], ['a04', 'Hobby', ['mail', 'sale', 'tv'], ['idea', 'water']],
    ['a05', 'Household', ['tv', 'gamepad', 'scroll'], ['phones', 'window']], ['a06', 'Food', ['laptop', 'scroll', 'tv'], ['fruit', 'water']], ['a09', 'Work', ['gamepad', 'sale', 'scroll'], ['water', 'idea']]];
  const pic = n => `<svg viewBox="0 0 32 32" fill="none" ${EDGE}>${PIC[n]}</svg>`;
  const calm = S.speed === 'calm';                              // looks: notnow.garden.js (A), notnow.glass.js (B)
  st.innerHTML = `<div class="nn"><svg class="ring"><g>${art.scene}<g class="grow">${art.ring}</g></g></svg>
    <div class="core"><img alt=""><b></b></div><div class="hud"><b id="cnt">0</b><span id="note"></span></div></div>`;
  const box = st.querySelector('.nn'), core = st.querySelector('.core'), note = st.querySelector('#note');
  let g = null, halt = null, wait = 0, plan = PLAN[Math.random() * PLAN.length | 0];
  const mid = () => [box.clientWidth / 2, box.clientHeight * .53];
  function setup() { core.querySelector('img').src = `tiles/${S.tiles}_${plan[0]}.webp`; core.querySelector('b').textContent = plan[1];
    const [x, y] = mid(); st.querySelector('.ring g').setAttribute('transform', `translate(${x} ${y})`); art.progress(0); }
  function start() {
    st.querySelectorAll('.pest, .nnlook').forEach(x => x.remove()); const old = plan; do plan = PLAN[Math.random() * PLAN.length | 0]; while (plan === old); setup(); g = null; hud();
    const p = document.createElement('button'); p.type = 'button'; p.className = 'nnlook'; p.innerHTML = [['Not now', plan[2]], ['Welcome', plan[3]]].map(([t, l]) => `<b>${t}</b><div>${l.map(n => `<i>${pic(n)}</i>`).join('')}</div>`).join('') + '<u></u>'; box.appendChild(p);
    const go = () => { clearTimeout(wait); if (p.isConnected) { p.remove(); play(); } }; p.onclick = go; wait = setTimeout(go, LOOK * (calm ? 1500 : 1000));
  }
  function play() {
    g = { p: 0, n: 0, helped: 0, next: .5, list: [], last: '', a: Math.random() * 6, on: true }; halt = TBG.loop(tick);
  }
  function spawn() {
    const good = Math.random() < .27, L = good ? plan[3] : plan[2]; let t; do t = L[Math.random() * L.length | 0]; while (g.list.some(d => d.name === t) && Math.random() < .8); const who = Math.random() < .5;
    const el = document.createElement('button'); el.type = 'button'; el.className = 'pest'; el.innerHTML = art.pest(Math.random() * (who ? 4 : 6) | 0, who, pic(t)); el.setAttribute('aria-label', t); box.appendChild(el);
    // come from the widest free side, so nothing piles up
    const gapOf = a => Math.min(9, ...g.list.filter(d => d.state !== 'out').map(d => Math.abs(Math.atan2(Math.sin(a - d.a), Math.cos(a - d.a)))));
    g.a = Array.from({ length: 9 }, () => Math.random() * 6.283).sort((p, q) => gapOf(q) - gapOf(p))[0]; const d = { el, name: t, good, a: g.a, r: 1, state: 'fly', hits: 0 }; g.list.push(d);
    const bug = el.querySelector('.bug'); if (art.turn) bug.style.rotate = d.a - Math.PI / 2 + 'rad'; if (art.flip && Math.cos(d.a) > 0) bug.style.scale = '-1 1';
    el.addEventListener('pointerdown', () => hit(d));
  }
  function hit(d) {
    if (!g || !g.on || d.state === 'out') return;
    if (d.good) { TBG.sfx('oops'); TBG.say(st, 'Oh, that was a good one', 66); return away(d); }
    if (d.state === 'stuck' && ++d.hits < 2) { TBG.sfx('knock'); d.jolt = 1; d.el.dataset.left = '1'; return; }
    g.n++; TBG.sfx('away'); away(d); hud();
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
      if (d.state === 'fly') { d.r -= dt / travel; if (d.r <= 0) { if (d.good) { g.p += 2; g.helped++; TBG.sfx('welcome'); TBG.say(st, 'Welcome!', cy - 130); d.state = 'gone'; d.el.remove(); return; } d.state = 'stuck'; TBG.sfx('stuck'); d.el.classList.add('stuck'); d.el.dataset.left = '2'; } }
      if (d.state === 'out') { d.r += dt * 3.2; if (d.r > 1.1) { d.state = 'gone'; d.el.remove(); return; } }
      d.jolt = Math.max(0, (d.jolt || 0) - dt * 5);
      const r = near + (far - near) * Math.max(0, d.r) + (d.jolt || 0) * 14; d.el.style.transform = `translate(${cx + ca * r}px, ${cy + sa * r}px) rotate(${d.state === 'out' ? d.r * 90 : Math.sin(d.r * 14) * 4}deg)`;
    });
    g.list = g.list.filter(d => d.state !== 'gone');
    art.progress(Math.min(1, g.p / NEED)); hud();
    if (g.p >= NEED) end();
  }
  function end() {
    g.on = false; TBG.sfx('done'); halt(); st.querySelectorAll('.pest').forEach(x => x.remove()); core.querySelector('img').style.animation = 'hit .4s';
    TBG.panel(st, `<h1>${plan[1]}: done!</h1><p>${g.n} ${g.n === 1 ? 'distraction' : 'distractions'} sent away${g.helped ? `, ${g.helped} good ${g.helped === 1 ? 'thing' : 'things'} let in` : ''}.</p><p class="pay">${TBG.pay(g.n > 0)}</p>`, [['Play again', start], ['Done', () => { g = null; art.progress(0); hud(); intro(); }, true]]);
  }
  function intro() { TBG.panel(st, `<h1>Not now!</h1><p class="pay">${TBG.payText()}</p>`, [['Play', start]]); }
  art.begin(st.querySelector('.ring')); setup(); hud(); if (S.time !== 'night') intro();
  TBG.debug = () => g && { p: g.p, n: g.n, helped: g.helped, on: g.on, list: g.list.map(d => ({ name: d.name, good: d.good, state: d.state, el: d.el })) };
  return () => { clearTimeout(wait); if (halt) halt(); };
};
