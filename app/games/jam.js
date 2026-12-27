/* Jam session (reward game): a loop station. Hear a short pattern, play it back in time, and it is recorded and keeps looping under the next one.
   Beat + bass + chords + melody = a finished track = one level. Then the band changes key and gets faster.
   Harder per level: longer patterns with more notes (1 bar, from level 3 two, 4 three, 5 four bars), tempo, more pads.
   The display always shows every pad to play, so it also works without sound. It has two rows: the bar you are in, and the next one in the other row.
   Sound: Web Audio, made here, no files. Units: 360 wide. Looks: jam.rack.js (A), jam.monsters.js (B). */
TBG.GAMES.jam = (st, S) => {
  'use strict';
  const W = 360, calm = S.speed === 'calm', mon = S.design === 'b', LAYERS = ['Beat', 'Bass', 'Chords', 'Melody'], KEYS = [0, 3, -2, 5, 2, 7];
  st.innerHTML = '<div class="jam"><canvas></canvas><div class="hud"><b id="cnt"></b><span id="spare"></span></div></div>';
  const cv = st.querySelector('canvas'), g = cv.getContext('2d'), art = TBG.ART['jam_' + S.design](g, W);
  let k = 1, H = 560, w = null, halt = null, T = 0, ac = null, out = null, noise = null, track = null; const lit = [0, 0, 0, 0, 0, 0];
  function size() { const r = cv.getBoundingClientRect(), d = Math.min(3, devicePixelRatio || 1); k = r.width / W * d; cv.width = r.width * d; cv.height = r.height * d; H = r.height / r.width * W; }
  const ro = new ResizeObserver(() => { size(); draw(); }); ro.observe(cv);
  const PAD = i => { const h = (H - 186) / 2; return { x: 8 + i % 3 * 116, y: 180 + (i / 3 | 0) * h, w: 112, h: h - 6 }; };

  // ---- sound; at = seconds from now
  TBG.onSound = () => audio();
  function audio() {
    if (S.sound === 'off') return; if (ac) { if (ac.resume) ac.resume(); return; }
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); out = ac.createDynamicsCompressor(); const v = ac.createGain(); v.gain.value = .6; out.connect(v).connect(ac.destination);
      noise = ac.createBuffer(1, ac.sampleRate * .3, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } catch (e) { ac = null; }
  }
  function env(a, t, v, len, up = .006) { a.gain.setValueAtTime(.0001, t); a.gain.exponentialRampToValueAtTime(v, t + up); a.gain.exponentialRampToValueAtTime(.0001, t + len); }
  function tone(at, f, len, type, vol, cut, end, wah) {
    if (!ac || S.sound === 'off') return; const t = ac.currentTime + at, o = ac.createOscillator(), a = ac.createGain(), l = ac.createBiquadFilter(); o.type = type; o.frequency.setValueAtTime(f, t); if (end) o.frequency.exponentialRampToValueAtTime(end, t + len);
    if (wah) { l.type = 'bandpass'; l.Q.value = 3; l.frequency.setValueAtTime(420, t); l.frequency.exponentialRampToValueAtTime(cut, t + len * .35); l.frequency.exponentialRampToValueAtTime(500, t + len); vol *= 2.4; o.frequency.setValueAtTime(f * .94, t); o.frequency.exponentialRampToValueAtTime(f, t + .06); }
    else { l.type = 'lowpass'; l.Q.value = 4; l.frequency.setValueAtTime(cut, t); l.frequency.exponentialRampToValueAtTime(Math.max(90, cut * .3), t + len); }
    env(a, t, vol, len, wah ? .03 : .006); o.connect(l).connect(a).connect(out); o.start(t); o.stop(t + len + .02);
  }
  function hiss(at, len, vol, type, f) { if (!ac || S.sound === 'off') return; const t = ac.currentTime + at, s = ac.createBufferSource(), l = ac.createBiquadFilter(), a = ac.createGain(); s.buffer = noise; l.type = type; l.frequency.value = f; env(a, t, vol, len, .002); s.connect(l).connect(a).connect(out); s.start(t); s.stop(t + len + .02); }
  const hz = (semi, base) => base * 2 ** ((semi + (w ? w.key : 0)) / 12), PENTA = [0, 3, 5, 7, 10, 12], CHORD = [[0, 3, 7], [3, 7, 10], [5, 8, 12], [7, 10, 14], [8, 12, 15], [10, 14, 17]];
  const kick = (at, v = .7) => tone(at, 150, .2, 'sine', v, 900, 42);
  function sound(L, i, at = 0, v = 1) {
    if (L === 0) [() => kick(at, .7 * v), () => { hiss(at, .16, .4 * v, 'highpass', 1400); tone(at, 210, .09, 'triangle', .3 * v, 1500, 140); }, () => hiss(at, .05, .25 * v, 'highpass', 7500), () => { [0, .012, .026].forEach(d => hiss(at + d, .07, .28 * v, 'bandpass', 1500)); }, () => tone(at, 170, .24, 'sine', .5 * v, 900, 90), () => { tone(at, 830, .16, 'square', .1 * v, 4000); tone(at, 560, .16, 'square', .1 * v, 4000); }][i]();
    if (L === 1) tone(at, hz(PENTA[i], 65.41), .3, mon ? 'square' : 'sawtooth', .34 * v, 700);
    if (L === 2) CHORD[i].forEach(s => tone(at, hz(s, 261.6), .45, 'sawtooth', .07 * v, mon ? 1300 : 1900, 0, mon));
    if (L === 3) { tone(at, hz(PENTA[i], 523.3), .34, mon ? 'sawtooth' : 'square', .13 * v, mon ? 1500 : 3200, 0, mon); if (!mon) tone(at + w.sp * 1.5, hz(PENTA[i], 523.3), .25, 'square', .04 * v, 1800); }
  }

  // ---- game: time runs in loops of `steps` eighth notes; every loop has one phase
  const pick = (a, n) => a.slice().sort(() => Math.random() - .5).slice(0, n);
  function pattern() {
    const L = w.level, n = [3, 4, 6, 9, 12, 14, 16][Math.min(6, L - 1)] - (w.layer === 2 && L > 2 ? 2 : 0), all = Array.from({ length: w.steps - 1 }, (_, i) => i + 1); let s;
    do s = pick(all, n).sort((a, b) => a - b); while (L < 3 && s.some((x, i) => i && x - s[i - 1] < 2 && L === 1));                        // step 0 stays free: it is where the turn changes
    return s.map(step => ({ step, i: w.pads[Math.random() * w.pads.length | 0], ok: 0 }));
  }
  function level(L) { w.level = L; w.key = KEYS[(L - 1) % 6]; w.sp = 30 / Math.min(150, (calm ? .75 : 1) * (88 + L * 8)); w.steps = [8, 8, 16, 24][L - 1] || 32; w.pads = pick([0, 1, 2, 3, 4, 5], Math.min(6, L + 2)); w.rec = []; w.layer = L === 1 ? 0 : 0; w.count = L === 1 ? 3 : 4; w.order = L === 1 ? [0, 1, 3] : [0, 1, 2, 3]; w.t = 0; w.n = 0; w.notes = pattern(); w.phase = 'listen'; hud(); }
  function start() { audio(); w = { slips: 3, won: 0, tracks: 0 }; track = null; level(+S.lvl); w.t = -.7; TBG.banner(st, 'Level ' + w.level); }
  const now = () => w.order[w.layer];
  function schedule(n, at) {
    if (n % 4 === 0) kick(at, .34); w.rec.forEach(r => r.notes.forEach(q => { if (q.step === n) sound(r.L, q.i, at, w.phase === 'show' || w.phase === 'jam' ? .8 : .5); }));
    if (w.phase === 'listen') w.notes.forEach(q => { if (q.step === n) sound(now(), q.i, at); });
  }
  function endLoop() {
    if (w.phase === 'listen') { w.phase = 'play'; w.extra = 0; w.notes.forEach(q => { q.ok = 0; }); }
    else if (w.phase === 'play') {
      const miss = w.notes.filter(q => q.ok !== 1).length;
      if (Math.max(miss, w.extra) <= Math.max(1, Math.floor(w.notes.length / 6))) { w.rec.push({ L: now(), notes: w.notes }); w.layer++; if (w.layer === w.count) { track = { rec: w.rec, sp: w.sp, steps: w.steps, key: w.key }; w.phase = 'show'; w.left = w.steps === 8 ? 2 : 1; const p = TBG.cleared(w.level); w.won += p; w.tracks++; w.slips = Math.min(3, w.slips + 1); TBG.banner(st, 'Yeah!', p ? '+' + p : ''); } else { w.notes = pattern(); w.phase = 'listen'; } }
      else { w.slips--; w.notes.forEach(q => { q.ok = 0; }); if (w.slips <= 0) return over(); w.phase = 'listen'; }
    } else if (w.phase === 'show' && --w.left <= 0) { level(w.level + 1); TBG.banner(st, 'Level ' + w.level); }
    hud();
  }
  function tick(dt) {
    T += dt; for (let i = 0; i < 6; i++) lit[i] = Math.max(0, lit[i] - dt * 3.6);
    if (w && w.phase !== 'over') {
      const a = w.t; w.t += dt;
      while (w.n < w.steps && w.n * w.sp <= w.t + .07) { schedule(w.n, Math.max(0, w.n * w.sp - w.t)); w.n++; }
      const list = w.phase === 'listen' ? w.notes : w.phase === 'show' || w.phase === 'jam' ? w.rec.flatMap(r => r.notes) : []; list.forEach(q => { const s = q.step * w.sp; if (s > a && s <= w.t) lit[q.i] = 1; });
      if (w.phase === 'play') w.notes.forEach(q => { if (!q.ok && w.t - q.step * w.sp > win()) q.ok = -1; });
      if (w.t >= w.steps * w.sp) { w.t -= w.steps * w.sp; w.n = 0; endLoop(); }
    }
    draw();
  }
  const win = () => Math.min(w.sp * .75, calm ? .24 : .2);
  function press(i) {
    if (!w || w.phase === 'over' || w.phase === 'listen') return; lit[i] = 1;
    if (w.phase !== 'play') return sound(w.phase === 'jam' ? 3 : 3, i);
    const q = w.notes.filter(q => !q.ok && q.i === i && Math.abs(q.step * w.sp - w.t) <= win())[0];
    if (q) { q.ok = 1; sound(now(), i); } else { w.extra++; w.bad = .3; sound(now(), i, 0, .35); }
  }
  function hud() { st.querySelector('#cnt').textContent = w && w.phase !== 'jam' ? 'Level ' + w.level : ''; st.querySelector('#spare').textContent = w && w.phase !== 'jam' ? '♥'.repeat(Math.max(0, w.slips)) : ''; }
  // rows on the display: bar r stays in row r % 2, the other row shows the bar after it (or, in the last bar, the one before)
  function view() {
    const at = w ? w.t / w.sp : -1, all = w && (w.phase === 'listen' || w.phase === 'play') ? w.notes : []; if (!w || w.steps <= 16) return { steps: w ? w.steps : 8, pos: at, notes: all };
    const n = w.steps / 8, r = Math.max(0, Math.min(n - 1, Math.floor(at / 8))), o = r + 1 < n ? r + 1 : r - 1;
    return { steps: 16, pos: at < 0 ? at : r % 2 * 8 + at - r * 8, notes: all.filter(q => { const b = q.step >> 3; return b === r || b === o; }).map(q => ({ ...q, step: (q.step >> 3) % 2 * 8 + q.step % 8 })) };
  }
  function draw() {
    g.setTransform(k, 0, 0, k, 0, 0); const run = w && w.phase !== 'over', beat = run ? 1 - ((w.t / w.sp / 2) % 1 + 1) % 1 : Math.max(0, Math.sin(T * 4)) * .3;
    art({ H, T, beat, level: w ? w.level : +S.lvl, phase: w ? w.phase : '', ...(run ? view() : { steps: w ? Math.min(16, w.steps) : 8, pos: -1, notes: [] }), pads: lit.map((v, i) => ({ ...PAD(i), v, use: !w || w.phase !== 'listen' && w.phase !== 'play' || w.pads.includes(i) })),
      layers: w ? w.order.map(L => LAYERS[L]) : [], done: w ? w.rec.length : 0,
      msg: !w ? '' : w.phase === 'listen' ? 'Listen' : w.phase === 'play' ? 'Your turn' : '' });
  }
  function jamBtn() { return track ? [['Jam over my track', () => { audio(); w = { ...track, phase: 'jam', t: 0, n: 0, level: 1, order: [0, 1, 2, 3], layer: 0, pads: [0, 1, 2, 3, 4, 5], slips: 0 }; hud();
    const b = document.createElement('button'); b.type = 'button'; b.className = 'go'; b.id = 'stopjam'; b.textContent = 'Finish'; b.onclick = () => { b.remove(); w = null; hud(); intro(); }; st.appendChild(b); }]] : []; }
  function over() {
    w.phase = 'over'; hud();
    TBG.panel(st, `<h1>Level ${w.level}</h1><p>${w.tracks} ${w.tracks === 1 ? 'track' : 'tracks'} recorded</p><p class="pay">${w.won ? `+${w.won} ${w.won === 1 ? 'point' : 'points'} · ` : ''}${TBG.left()}</p>`, jamBtn().concat(TBG.playBtns('Play again', start, intro).map(b => track ? b.concat(true) : b), [['Done', () => { w = null; hud(); intro(); }, true]]));
  }
  function intro() { TBG.panel(st, `<h1>${mon ? 'Monster jam' : 'Jam session'}</h1><p class="pay">${TBG.left()}</p>`, TBG.playBtns('Play', start, intro).concat(jamBtn().map(b => b.concat(true)))); }
  cv.addEventListener('pointerdown', e => { const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * W, y = (e.clientY - r.top) / r.width * W; for (let i = 0; i < 6; i++) { const p = PAD(i); if (x >= p.x - 2 && x <= p.x + p.w + 2 && y >= p.y - 3 && y <= p.y + p.h + 3) return press(i); } });
  size(); hud(); halt = TBG.loop(tick); if (S.time !== 'night') intro();
  TBG.debug = () => w && { t: w.t, sp: w.sp, steps: w.steps, notes: w.notes, phase: w.phase, level: w.level, layer: w.layer, slips: w.slips, tracks: w.tracks, won: w.won, audio: ac ? ac.state : 'none', press, view: view() };
  return () => { halt(); ro.disconnect(); w = null; if (ac) ac.close(); };
};
