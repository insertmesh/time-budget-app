/* Mini games (app copy of the 09c design, test version): what all games share. Example values only: points and rounds are not connected to the app. */
window.TBG = (() => {
  'use strict';
  const S = { game: 'switch', design: 'a', tiles: 'felt', from: 'any', speed: 'normal', time: 'day', lvl: '1', best: {},
    free: true,                                  // test version: no limits, every round can be played; false = the planned rules (3 paid rounds a day, unlocked rounds)
    wallet: 42, earned: 0, rounds: 3 };          // earned = paid rounds today, all earn games together (max 3) · rounds = unlocked rounds, usable in any reward game
  const PAID_ROUNDS = 3, PACK = { rounds: 3, price: 10 };
  const ART = {}, GAMES = {}, REWARD = ['tower', 'jam', 'party', 'road', 'paint'];
  const $ = id => document.getElementById(id);
  let stop = null, play = false, LIST = [];      // play = the game runs full screen; else its options page (LIST = games.list.js)

  const SETS = {
    design: { name: 'Design', opts: { switch: [['a', 'A: Post office'], ['b', 'B: Pocket game']], tower: [['a', 'A: Blue china'], ['b', 'B: Pop party']],
      quarters: [['a', 'A: Clocks'], ['b', 'B: Moons']], notnow: [['a', 'A: Beetle garden'], ['b', 'B: Stained glass']], jam: [['a', 'A: Modular rack'], ['b', 'B: Monster band']], party: [['a', 'A: Shadow theatre'], ['b', 'B: Notebook doodle']], longer: [['a', 'A: Papyrus'], ['b', 'B: Bauhaus']], road: [['a', 'A: Travel poster'], ['b', 'B: X-ray']], paint: [['a', 'A: Museum'], ['b', 'B: Street wall']], copy: [['a', 'A: Cave'], ['b', 'B: Beach']] } },
    lvl: { name: 'Start level (for testing)', opts: Object.fromEntries(['quarters', 'longer', 'tower', 'jam', 'party', 'road', 'copy'].map(k => [k, (k === 'quarters' || k === 'longer' ? [1, 2, 3] : [1, 2, 3, 4, 5, 6]).concat(k === 'party' || k === 'road' || k === 'copy' ? [8, 10] : [], k === 'party' ? [11] : []).map(n => [String(n), String(n)])])) }
  };
  function controls() {
    $('controls').innerHTML = Object.entries(SETS).filter(([, s]) => s.opts[S.game]).map(([k, s]) =>
      `<div class="set"><span>${s.name}</span><div>${s.opts[S.game].map(([v, n]) => `<button type="button" data-set="${k}" data-v="${v}" aria-pressed="${S[k] === v}">${n}</button>`).join('')}</div></div>`).join('');
    document.querySelectorAll('#games button').forEach(b => b.setAttribute('aria-pressed', b.dataset.game === S.game));
  }
  const info = () => LIST.find(g => g.key === S.game) || {};
  function show() {
    if (stop) stop();
    stop = null;
    const st = $('stage');
    st.dataset.g = S.game; st.dataset.design = S.design; st.innerHTML = '';
    if (!play) { $('name').textContent = info().name || ''; return controls(); }      // options page: no game is running
    api.onSound = null; stop = GAMES[S.game](st, S); api.soundIcon(st);
    if (S.time === 'night') panel(st, `<h1>Games are asleep</h1><p>They wake up with you at 07:00. The rest of the app still works.</p>
      ${REWARD.includes(S.game) ? `<p class="pay">${S.rounds} saved ${S.rounds === 1 ? 'round' : 'rounds'} will still be here.</p>` : ''}`, []);
  }
  // a panel at the bottom of the stage; btns = [[label, fn, alt?, locked?]]
  function panel(st, html, btns) {
    st.querySelectorAll('.over').forEach(x => x.remove());
    const o = document.createElement('div'); o.className = 'over';
    o.innerHTML = `<div class="panel">${html}</div>`;
    btns.forEach(([label, fn, alt, locked]) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'go' + (alt ? ' alt' : ''); b.textContent = label; b.disabled = !!locked;
      b.onclick = () => { o.remove(); fn(); }; o.firstChild.appendChild(b); });
    st.appendChild(o);
  }
  // earn games: line for the start panel, and paying one finished round
  const payText = () => S.free ? '+1 point' : S.earned < PAID_ROUNDS ? `+1 point · paid round ${S.earned + 1} of ${PAID_ROUNDS} today` : 'Just for fun now. Paid rounds return tomorrow.';
  function pay(ok) { const p = ok && (S.free || S.earned < PAID_ROUNDS); if (p) { S.earned++; S.wallet++; } return `${p ? '+1 point' : ok ? 'Played for fun' : 'No point this time'} · you have ${S.wallet}`; }
  // reward games: saved rounds + the button that starts or unlocks
  const left = () => S.free ? `you have ${S.wallet} points` : `${S.rounds} ${S.rounds === 1 ? 'round' : 'rounds'} saved · you have ${S.wallet} points`;
  function playBtns(label, start, intro) {
    if (S.free) return [[label, start]];
    if (S.rounds > 0) return [[label, () => { S.rounds--; start(); }]];
    return S.wallet >= PACK.price ? [[`Unlock ${PACK.rounds} rounds for ${PACK.price} points`, () => { S.wallet -= PACK.price; S.rounds += PACK.rounds; intro(); }]] : [];
  }
  // levels: reaching the end of level n pays +n points, once per game and level
  function cleared(n) { const b = S.best[S.game] || 0; if (n <= b) return 0; S.best[S.game] = n; S.wallet += n; return n; }
  // games with a fixed list of levels: one button per level, the next one opens when the one before is won
  function levelBtns(names, start) { const b = S.best[S.game] || 0, open = Math.max(b + 1, +S.lvl), n = names.length; return names.map((t, i) => [`Level ${i + 1}${t ? ' · ' + t : ''} · ${b > i ? '✓' : `+${i + 1} ${i ? 'points' : 'point'}`}`, () => start(i + 1), i + 1 !== Math.min(n, open), i + 1 > open]); }
  const won = p => `${p ? `+${p} ${p === 1 ? 'point' : 'points'} · ` : ''}${left()}`;
  function banner(st, title, extra) { st.querySelectorAll('.banner').forEach(x => x.remove()); const d = document.createElement('div'); d.className = 'banner'; d.innerHTML = `<b>${title}</b>${extra ? `<span>${extra}</span>` : ''}`; st.appendChild(d); setTimeout(() => d.remove(), 1500); }
  // drawing helpers for a canvas context
  function kit(g) { const T = {
    path: (c, f) => { g.fillStyle = c; g.beginPath(); f(); g.fill(); },
    rr: (x, y, a, b, r, c) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, a, b, r); g.fill(); },
    dot: (x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); },
    line: (c, w, f) => { g.strokeStyle = c; g.lineWidth = w; g.lineCap = g.lineJoin = 'round'; g.beginPath(); f(); g.stroke(); } }; return T; }
  // a picture drawn once and reused: sprite(width, height, (context, helpers) => ...), stored 2.5 x as sharp
  function sprite(w, h, f) { const c = document.createElement('canvas'), z = 2.5; c.width = w * z; c.height = h * z; const x = c.getContext('2d'); x.scale(z, z); f(x, kit(x)); return c; }
  const rnd = n => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };       // fixed random number for n
  // frame loop; dt is capped, so a hidden tab pauses the game
  function loop(fn) {
    let id = 0, last = 0, on = true;
    const f = t => { if (!on) return; const dt = Math.min(.05, last ? (t - last) / 1000 : 0); last = t; fn(dt); if (on) id = requestAnimationFrame(f); };
    id = requestAnimationFrame(f);
    return () => { on = false; cancelAnimationFrame(id); };
  }
  function say(st, text, top) { const d = document.createElement('div'); d.className = 'say'; d.textContent = text; d.style.top = top + 'px'; st.appendChild(d); setTimeout(() => d.remove(), 800); }
  // options page -> full screen game. Inside the app the shell adds the page; opened alone it is a normal page load
  function begin() {
    const o = { game: S.game, design: S.design };
    if (SETS.lvl.opts[S.game]) o.lvl = S.lvl;
    if (window.parent !== window) return window.parent.postMessage({ tbPush: 'play', ...o }, '*');
    const url = more => '?' + new URLSearchParams({ ...o, ...more });
    try { history.replaceState(history.state, '', url()); } catch (e) { }              // going back finds the same options
    location.assign(url({ play: '1' }));
  }
  function close() {
    if (window.parent !== window) return window.parent.postMessage({ tbClose: 1 }, '*');
    if (history.length > 1) history.back();
    else location.replace(info().optionsPage === false ? '../screens/games.html' : '?game=' + S.game);
  }
  function boot(list) {
    LIST = list || [];
    ['Bowlby One', 'Chango', 'DotGothic16', 'Gochi Hand', 'Rye', 'Caesar Dressing', 'Limelight', 'Pacifico', 'Permanent Marker'].forEach(f => document.fonts.load(`20px "${f}"`)); document.fonts.load('800 20px Jost'); document.fonts.load('700 20px "Amatic SC"'); document.fonts.load('700 20px Cinzel');      // the canvas games write with them
    document.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.game) { S.game = b.dataset.game; S.design = 'a'; S.lvl = '1'; S.from = 'any'; show(); }
      else if (b.dataset.set) { S[b.dataset.set] = b.dataset.v; show(); }
    });
    $('start').onclick = begin; $('close').onclick = close;
    const Q = new URLSearchParams(location.search), q = Q.get('game');
    if (GAMES[q]) {                                             // ?game=party opens one game without the game list
      S.game = q; document.body.classList.add('solo');
      Object.entries(SETS).forEach(([k, s]) => { if (s.opts[q] && s.opts[q].some(o => o[0] === Q.get(k))) S[k] = Q.get(k); });
      play = Q.get('play') === '1' || info().optionsPage === false;
      document.body.classList.toggle('play', play);
    }
    show();
  }
  const api = { S, GAMES, PAID_ROUNDS, PACK, panel, loop, say, boot, show, payText, pay, left, playBtns, cleared, levelBtns, won, banner, kit, sprite, rnd, ART };
  return api;
})();
