/* What took longer? (earn game): two activities of last week, tap the one that took more time. 8 fresh pairs, the times get closer and closer.
   Level 1: both from the same category · 2: different categories · 3: different categories and 10 s per pair (time up = wrong). 6 of 8 right wins the level.
   (Fresh pairs instead of "the winner stays": otherwise the longest activity would win every time.) Example hours. Looks: longer.papyrus.js (A), longer.bauhaus.js (B). */
TBG.GAMES.longer = (st, S) => {
  'use strict';
  const W = 360, ROUNDS = 8, SHOW = 1.5, NEED = 6, LIMIT = 10, WEEK = [['Client work', 'a09', 26.5], ['Emails & calls', 'a09', 4.25], ['School run', 'a08', 3.5], ['Cooking', 'a06', 5], ['Dinner', 'a06', 6.25], ['Cleaning, dishes', 'a05', 2.75], ['Laundry', 'a05', 1.5], ['Shopping', 'a05', 2.25], ['Kids', 'a01', 9], ['Partner', 'a01', 5.5], ['Party', 'a02', 4], ['Call a friend', 'a02', .75], ['Making music', 'a04', 7.25], ['Synths', 'a04', 3], ['Sofa', 'a03', 8], ['Walk', 'a03', 2], ['TV', 'a03', 6.75]];
  st.innerHTML = '<div class="tower"><canvas></canvas><div class="hud"><b id="cnt"></b><span>Last week</span></div><div class="tbar" hidden><i></i></div></div>';
  const cv = st.querySelector('canvas'), g = cv.getContext('2d'), art = TBG.ART['longer_' + S.design](g, W), img = {};
  WEEK.forEach(([, c]) => { if (!img[c]) { img[c] = new Image(); img[c].src = `tiles/${S.tiles}_${c}.webp`; } });
  const bar = st.querySelector('.tbar'); let k = 1, H = 560, w = null, halt = null, T = 0;
  function size() { const r = cv.getBoundingClientRect(), d = Math.min(3, devicePixelRatio || 1); k = r.width / W * d; cv.width = r.width * d; cv.height = r.height * d; H = r.height / r.width * W; }
  const ro = new ResizeObserver(() => { size(); draw(); }); ro.observe(cv);
  const time = h => { const m = Math.round(h * 60), a = Math.floor(m / 60), b = m % 60; return [a ? a + ' h' : '', b ? b + ' min' : ''].filter(Boolean).join(' '); };
  function pair(n) {                                            // how close: shorter / longer goes from 0.3 to 0.88
    const want = .3 + .58 * n / (ROUNDS - 1), all = [], same = w.level === 1, key = (a, b) => a[0] + b[0]; WEEK.forEach((a, i) => WEEK.slice(i + 1).forEach(b => { if ((a[1] === b[1]) !== same || w.seen.includes(key(a, b))) return; const worn = Math.max(w.used[a[0]] || 0, w.used[b[0]] || 0), again = w.pair.some(p => p.name === a[0] || p.name === b[0]); all.push([Math.abs(Math.min(a[2], b[2]) / Math.max(a[2], b[2]) - want) + Math.random() * .1 + (worn > 1 ? 5 : 0) + (again ? 3 : 0), a, b]); }));
    const [, a, b] = all.sort((p, q) => p[0] - q[0])[0]; w.seen.push(key(a, b)); w.used[a[0]] = (w.used[a[0]] || 0) + 1; w.used[b[0]] = (w.used[b[0]] || 0) + 1; return (Math.random() < .5 ? [a, b] : [b, a]).map(p => ({ name: p[0], img: img[p[1]], h: p[2], time: time(p[2]) }));
  }
  function start(level) { w = { level, seen: [], n: 0, ok: 0, used: {}, pair: [], phase: 'ask', t: 0, pick: -1 }; w.pair = pair(0); hud(); }
  function hud() { st.querySelector('#cnt').textContent = w ? `${Math.min(ROUNDS, w.n + 1)}/${ROUNDS}` : ''; bar.hidden = !w || w.level < 3 || w.phase === 'over'; }
  function tap(i) {
    if (!w || w.phase === 'over') return;
    if (w.phase === 'show') { if (w.t > SHOW) next(); return; }
    w.pick = i; w.right = w.pair[i].h > w.pair[1 - i].h; if (w.right) w.ok++; w.phase = 'show'; w.t = 0; TBG.sfx('pick');
  }
  function next() { w.n++; if (w.n >= ROUNDS) return end(); w.pair = pair(w.n); w.phase = 'ask'; w.t = 0; w.pick = -1; w.heard = false; hud(); }
  function end() { const n = w.level, won = w.ok >= NEED; w.phase = 'over'; TBG.sfx(won ? 'win' : 'lose'); hud(); TBG.panel(st, `<h1>${w.ok} of ${ROUNDS}</h1><p class="pay">${TBG.won(won ? TBG.cleared(n) : 0)}</p>`, (won && n < 3 ? [[`Level ${n + 1}`, () => start(n + 1)], ['Play again', () => start(n), true]] : [['Play again', () => start(n)]]).concat([['Done', () => { w = null; hud(); intro(); }, true]])); }
  function tick(dt) { T += dt; if (w && w.phase !== 'over') { w.t += dt; if (w.level === 3) { const f = w.phase === 'ask' ? Math.max(0, 1 - w.t / LIMIT) : 0; if (w.phase === 'ask') { bar.firstChild.style.transform = `scaleX(${f})`; bar.classList.toggle('hot', f < .3); if (!f) { w.right = false; w.phase = 'show'; w.t = 0; } } } if (w.phase === 'show' && w.t > SHOW && !w.heard) { w.heard = true; TBG.sfx(w.right ? 'right' : 'wrong'); } if (w.phase === 'show' && w.t > SHOW + 1.5) next(); } draw(); }
  function draw() { g.setTransform(k, 0, 0, k, 0, 0); const p = w ? w.pair : [], m = w ? Math.max(p[0].h, p[1].h) : 1, s = w && w.phase !== 'ask' ? Math.min(1, w.t / SHOW) : 0; art({ H, T, pair: p, share: p.map(q => q.h / m), s, t: w ? w.t : 0, pick: w ? w.pick : -1, right: w && w.right, win: w ? (p[0].h > p[1].h ? 0 : 1) : -1 }); }
  function intro() { TBG.panel(st, `<h1>What took longer?</h1><p class="pay">${TBG.left()}</p>`, TBG.levelBtns(['', '', ''], start)); }
  cv.addEventListener('pointerdown', e => { const r = cv.getBoundingClientRect(); tap(e.clientX - r.left < r.width / 2 ? 0 : 1); });
  const key = e => { if (e.key === 'ArrowLeft') tap(0); if (e.key === 'ArrowRight') tap(1); }; addEventListener('keydown', key);
  size(); hud(); halt = TBG.loop(tick); if (S.time !== 'night') intro();
  TBG.debug = () => w && { level: w.level, cats: w.pair.map(p => WEEK.find(q => q[0] === p.name)[1]), n: w.n, ok: w.ok, phase: w.phase, t: w.t, pair: w.pair.map(p => [p.name, p.h]), tap };
  return () => { halt(); ro.disconnect(); removeEventListener('keydown', key); };
};
