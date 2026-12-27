/* Paint it (reward game): one activity, a few colours, 60 seconds or no limit. No score. The picture hangs in the gallery, sorted by category.
   Opening the gallery is always free. An empty page gives the round back. Looks: paint.museum.js (A), paint.wall.js (B). */
TBG.GAMES.paint = (st, S) => {
  'use strict';
  const W = 360, K = TBG.SKETCH, LOOK = S.design, art = TBG.ART['paint_' + LOOK], KEY = 'tb-09c-gallery', SIZES = [5, 11, 24];
  const CATS = { a09: 'Work', a08: 'Commute', a05: 'Chores', a06: 'Food', a01: 'Family', a02: 'Friends', a04: 'Hobby', a03: 'Self Care' };
  const ACTS = [['Client work', 'a09'], ['Emails & calls', 'a09'], ['School run', 'a08'], ['Drive to friends', 'a08'], ['Cleaning, dishes', 'a05'], ['Laundry', 'a05'], ['Shopping', 'a05'], ['Repairs', 'a05'], ['Coffee / breakfast', 'a06'], ['Lunch break', 'a06'], ['Dinner', 'a06'], ['Cooking', 'a06'], ['Kids', 'a01'], ['Partner', 'a01'], ['Outing', 'a01'], ['Party', 'a02'], ['Call a friend', 'a02'], ['Making music', 'a04'], ['Synths', 'a04'], ['Sofa', 'a03'], ['Walk', 'a03'], ['TV', 'a03'], ['Games', 'a03']];
  st.innerHTML = `<div class="tower paint"><canvas style="touch-action:none"></canvas><div class="hud"><b id="cnt"></b><span id="spare"></span></div><div class="tools" hidden><div class="cols">${art.colours.map((c, i) => `<button type="button" data-c="${i}" style="--c:${c}" aria-label="Colour ${i + 1}"></button>`).join('')}</div>
    <div class="row">${SIZES.map((s, i) => `<button type="button" class="tool" data-w="${i}" aria-label="Brush ${i + 1}"><i style="width:${8 + i * 8}px;height:${8 + i * 8}px"></i></button>`).join('')}<button type="button" class="tool" id="undo">Undo</button><button type="button" class="tool main" id="ready">Done</button></div></div><div class="gal" hidden></div></div>`;
  const cv = st.querySelector('canvas'), g = cv.getContext('2d'), $ = s => st.querySelector(s), tools = $('.tools'), gal = $('.gal');
  let k = 1, H = 560, w = null, T = 0, col = 0, wid = 1, last = '', stopShow = null, view = null;
  const pad = K.layer(320, art.brush, 3);

  // ---- gallery store (this device only); starts with a few example pictures
  function sample(a, c, name, cols) { return { a, c, l: LOOK, s: K.fields[name].map((l, i) => ({ c: art.colours[cols[i % cols.length]], w: i ? 7 : 11, p: K.walk([l], 4).flatMap(p => [Math.round(p[0] * 2.7 + 25 + Math.sin(p[1] / 5) * 2), Math.round(p[1] * 2.7 + 25 + Math.cos(p[0] / 6) * 2)]) })) }; }
  function read() { if (S.gallery) return S.gallery; try { S.gallery = JSON.parse(localStorage.getItem(KEY)); } catch (e) { } if (!Array.isArray(S.gallery)) S.gallery = [sample('Coffee / breakfast', 'a06', 'teacup', [1, 3, 5, 6, 6]), sample('Making music', 'a04', 'guitar', [2, 2, 6, 0, 0, 1, 6]), sample('School run', 'a08', 'car', [0, 6, 6, 3, 3]), sample('Cooking', 'a06', 'fish', [3, 4, 6])]; return S.gallery; }
  function write() { try { localStorage.setItem(KEY, JSON.stringify(S.gallery)); } catch (e) { } }

  function size() { const r = cv.getBoundingClientRect(), d = Math.min(3, devicePixelRatio || 1); k = r.width / W * d; cv.width = r.width * d; cv.height = r.height * d; H = r.height / r.width * W; }
  const ro = new ResizeObserver(() => { size(); draw(); }); ro.observe(cv);
  const spot = () => { const s = Math.min(320, H - 76 - 142); return { x: 180 - s / 2, y: 76, s }; };
  function start(limit) {
    let a; do a = ACTS[Math.random() * ACTS.length | 0]; while (a[0] === last); last = a[0]; pad.clear(); w = { a: a[0], c: a[1], limit, t: limit, phase: 'draw' }; TBG.sfx('start'); tools.hidden = false; pick(); hud();
  }
  function hud() { $('#cnt').innerHTML = w ? `<img src="tiles/${S.tiles}_${w.c}.webp" alt="">${w.a}` : ''; $('#spare').textContent = w && w.limit ? Math.ceil(w.t) : ''; }
  function pick() { tools.querySelectorAll('[data-c]').forEach((b, i) => b.setAttribute('aria-pressed', i === col)); tools.querySelectorAll('[data-w]').forEach((b, i) => b.setAttribute('aria-pressed', i === wid)); }
  function finish() {
    if (!w || w.phase !== 'draw') return; w.phase = 'done'; pad.up(); tools.hidden = true; const empty = !pad.list.length; TBG.sfx(empty ? 'undo' : 'done'); $('#spare').textContent = '';
    if (empty) S.rounds++; else { read().unshift({ a: w.a, c: w.c, l: LOOK, s: pad.list.map(s => ({ c: s.c, w: s.w, p: s.p })) }); S.gallery.length = Math.min(120, S.gallery.length); write(); }
    TBG.panel(st, `<h1>${empty ? 'Blank page' : 'In the gallery!'}</h1><p class="pay">${TBG.left()}</p>`, [['Gallery', () => open()], ...again().map(b => b.concat(true)), ['Done', () => { w = null; hud(); intro(); }, true]]);
  }
  const again = () => S.rounds > 0 ? [['60 seconds', () => { S.rounds--; start(60); }], ['Endless', () => { S.rounds--; start(0); }]] : TBG.playBtns('', null, intro);
  function intro() { const b = again(); TBG.panel(st, `<h1>Paint it</h1><p class="pay">${TBG.left()}</p>`, b.concat([['Gallery', () => open(), true]])); }

  // ---- gallery
  function frame(p, px) { const c = document.createElement('canvas'), d = Math.min(3, devicePixelRatio || 1); c.width = c.height = px * d; const x = c.getContext('2d'), L = K.layer(320, TBG.ART['paint_' + p.l].brush); x.scale(px * d / 320, px * d / 320); const show = n => { TBG.ART['paint_' + p.l].paper(x, 320); L.all(p.s, n); x.drawImage(L.c, 0, 0, 320, 320); }; show(); c.show = show; return c; }
  function open() {
    if (w) w = null; hud(); tools.hidden = true; gal.hidden = false; close1(); const all = read(); gal.innerHTML = `<div class="bar"><b>Gallery</b><button type="button" class="tool main" id="shut">Close</button></div><div class="hall"></div>`; const hall = gal.querySelector('.hall');
    Object.entries(CATS).forEach(([c, n]) => { const list = all.filter(p => p.c === c); if (!list.length) return; const box = document.createElement('section'); box.innerHTML = `<h2><img src="tiles/${S.tiles}_${c}.webp" alt="">${n}</h2><div class="hang"></div>`; list.forEach(p => { const b = document.createElement('button'); b.type = 'button'; b.className = 'pic'; b.append(frame(p, 132)); const s = document.createElement('span'); s.textContent = p.a; b.append(s); b.onclick = () => look(p); box.lastChild.append(b); }); hall.append(box); });
    if (!hall.children.length) hall.innerHTML = '<p>No pictures yet</p>'; gal.querySelector('#shut').onclick = () => { gal.hidden = true; intro(); };
  }
  function close1() { if (stopShow) stopShow(); stopShow = null; if (view) view.remove(); view = null; }
  function look(p) {                                        // one picture, painted again before your eyes
    close1(); view = document.createElement('div'); view.className = 'one'; const c = frame(p, 300), total = p.s.reduce((n, s) => n + s.p.length / 2, 0), b = document.createElement('div'); b.className = 'pic big'; const s = document.createElement('span'); s.textContent = p.a; b.append(c, s); view.append(b);
    const row = document.createElement('div'); row.className = 'row'; row.innerHTML = '<button type="button" class="tool" id="bin">Delete</button><button type="button" class="tool" id="replay">Replay</button><button type="button" class="tool main" id="back">Back</button>'; view.append(row); gal.append(view);
    const play = () => { if (stopShow) stopShow(); let n = 0; const speed = Math.max(60, total / 4); stopShow = TBG.loop(dt => { n += dt * speed; c.show(Math.floor(n)); if (n >= total) { stopShow(); stopShow = null; } }); }; play();
    row.querySelector('#replay').onclick = play; row.querySelector('#back').onclick = close1; row.querySelector('#bin').onclick = e => { if (e.target.dataset.sure) { S.gallery.splice(S.gallery.indexOf(p), 1); write(); open(); } else { e.target.dataset.sure = 1; e.target.textContent = 'Really delete?'; } };
  }

  function draw() { g.setTransform(k, 0, 0, k, 0, 0); const a = spot(); art.room(g, { W, H, T, x: a.x, y: a.y, s: a.s }); g.save(); g.translate(a.x, a.y); g.scale(a.s / 320, a.s / 320); art.paper(g, 320); if (w) g.drawImage(pad.c, 0, 0, 320, 320); g.restore(); art.front(g, { W, H, T, x: a.x, y: a.y, s: a.s }); }
  function tick(dt) { T += dt; if (w && w.phase === 'draw' && w.limit) { w.t -= dt; $('#spare').textContent = Math.max(0, Math.ceil(w.t)); $('#spare').classList.toggle('soon', w.t < 10); if (w.t <= 0) finish(); } if (gal.hidden) draw(); }
  const at = e => { const r = cv.getBoundingClientRect(), a = spot(); return [((e.clientX - r.left) / r.width * W - a.x) / a.s * 320, ((e.clientY - r.top) / r.width * W - a.y) / a.s * 320]; };
  let id = null;
  cv.addEventListener('pointerdown', e => { if (!w || w.phase !== 'draw' || id !== null) return; const [x, y] = at(e); if (x < -6 || y < -6 || x > 326 || y > 326) return; id = e.pointerId; try { cv.setPointerCapture(id); } catch (q) { } pad.down(Math.max(0, Math.min(320, x)), Math.max(0, Math.min(320, y)), art.colours[col], SIZES[wid]); });
  cv.addEventListener('pointermove', e => { if (e.pointerId !== id) return; (e.getCoalescedEvents && e.getCoalescedEvents().length ? e.getCoalescedEvents() : [e]).forEach(q => pad.move(...at(q))); });
  const lift = e => { if (e.pointerId === id) { id = null; pad.up(); } }; cv.addEventListener('pointerup', lift); cv.addEventListener('pointercancel', lift);
  tools.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.c) col = +b.dataset.c; if (b.dataset.w) wid = +b.dataset.w; if (b.dataset.c || b.dataset.w) TBG.sfx('pick'); if (b.id === 'undo') { TBG.sfx('undo'); pad.undo(); } if (b.id === 'ready') finish(); pick(); });
  size(); hud(); const halt = TBG.loop(tick); if (S.time !== 'night') intro();
  TBG.debug = () => ({ w, pad, open, gallery: read(), finish });
  return () => { halt(); close1(); ro.disconnect(); };
};
