/* Game sounds: the sound icon and the effects. The recordings are in sound.data.js (Kenney, CC0). Needs shared.js before it.
   One setting per game, off by default, kept in localStorage 'tbg.sound' = { quarters: true } (Settings "All game sounds" writes it too, screens/games.list.js). TBG.S.allSounds = false silences every game (for the switch in the app's sound settings).
   BANK[game_design][event] = layers that play together: f = files (one is picked, never the same twice in a row), v = loudness, s = semitones, at = seconds later, vary = random semitones, tone = the recording's own note (midi): it is moved to the scale of the music, lp = muffled: only what is below this many Hz stays.
   TBG.sfx('merge', 3) plays an event 3 semitones higher. A game with its own sound (Jam session) has no bank; it reads S.sound and sets TBG.onSound. */
(() => {
  'use strict';
  const S = TBG.S, KEY = 'tbg.sound', TARGET = .09, n = (name, a, b, d = 3) => Array.from({ length: b - a + 1 }, (_, i) => name + String(a + i).padStart(d, '0'));
  const bell = (v, notes, gap, s0 = 0) => notes.map((s, i) => ({ f: ['impactBell_heavy_000'], tone: 66.5, v, s: s + s0, at: i * gap }));
  const glass = (v, notes, gap, s0 = 0) => notes.map((s, i) => ({ f: ['impactGlass_light_000'], tone: 84.5, v, s: s + s0, at: i * gap }));
  const BANK = {
    quarters_a: {                                 // clocks: ticks, latches, a striking clock
      move: [{ f: ['tick_001', 'tick_002', 'tick_004'], v: .5, vary: .6 }],
      merge: [{ f: ['metalClick'], v: .7 }, { f: ['impactMetal_light_000', 'impactMetal_light_001', 'impactMetal_light_002'], v: .3, at: .05 }],
      park: [{ f: ['metalLatch'], v: .7 }], back: [{ f: ['metalLatch'], v: .7, s: 4 }],
      full: [{ f: ['impactWood_light_000'], v: .7 }, { f: ['impactWood_light_001'], v: .7, at: .13 }],
      win: bell(.8, [0, 0, 0], .42, .5), lose: [{ f: ['impactWood_heavy_000'], v: .8, s: -4 }, { f: ['impactWood_heavy_001'], v: .7, s: -7, at: .22 }]
    },
    quarters_b: {                                 // moons: cloth and soft bells
      move: [{ f: ['cloth1', 'cloth2', 'cloth3', 'cloth4'], v: .35, vary: 1 }],
      merge: bell(.4, [0], 0, 5.5),
      park: [{ f: ['impactSoft_medium_000'], v: .6 }], back: [{ f: ['impactSoft_medium_001'], v: .6, s: 4 }],
      full: [{ f: ['impactSoft_medium_002'], v: .8, s: -3 }, { f: ['impactSoft_medium_003'], v: .8, s: -3, at: .15 }],
      win: bell(.45, [0, 4, 7, 12], .16, 5.5), lose: bell(.4, [0, -5], .35, -4.5)
    },
    party_a: {                                    // shadow theatre: paper puppets on a wooden stage
      step: [{ f: n('footstep_carpet_', 0, 4), v: .085, vary: 1, lp: 300 }],
      jump: [{ f: ['bookFlip1', 'bookFlip2', 'bookFlip3'], v: .5, s: 2, vary: 1 }], jump2: [{ f: ['bookFlip1', 'bookFlip2', 'bookFlip3'], v: .5, s: 7, vary: 1 }],
      land: [{ f: ['card-place-1', 'card-place-2', 'card-place-3', 'card-place-4'], v: .4, vary: 1 }],
      hit: [{ f: ['impactWood_medium_000', 'impactWood_medium_001', 'impactWood_medium_002'], v: .9, s: -2 }],
      balloon: [{ f: ['impactGlass_light_000'], tone: 84.5, v: .35, s: 3 }],
      friend: bell(.4, [0, 5], .1, 10),
      level: [{ f: ['doorOpen_1'], v: .7 }].concat(bell(.5, [0, 5, 9], .13, 3)), late: [{ f: ['creak1'], v: .7 }, { f: ['doorClose_1'], v: .9, at: .55 }]
    },
    party_b: {                                    // notebook doodle: pencil, plucked rubber band, the book shuts
      step: [{ f: n('scratch_', 1, 5), v: .07, vary: 1.5, lp: 1100 }],
      jump: [{ f: ['pluck_001'], tone: 88, v: .5 }], jump2: [{ f: ['pluck_001'], tone: 88, v: .5, s: 5 }],
      land: [{ f: ['drop_001', 'drop_002'], v: .35, vary: 1 }],
      hit: [{ f: ['bookPlace1', 'bookPlace2', 'bookPlace3'], v: .9 }],
      balloon: [{ f: ['pluck_002'], tone: 87, v: .4, s: 7 }],
      friend: [{ f: ['confirmation_001'], tone: 67, v: .5 }],
      level: [{ f: ['bookOpen'], v: .7 }, { f: ['confirmation_002'], tone: 86, v: .6, at: .12 }], late: [{ f: ['bookClose'], v: 1 }]
    },
    switch_a: {                                   // post office: letters, stamps, a counter bell
      right: [{ f: ['card-slide-1', 'card-slide-2'], v: .3 }, { f: ['impactSoft_medium_000', 'impactSoft_medium_001'], v: .4, at: .12 }], wrong: [{ f: ['impactWood_light_000'], v: .4, s: -5 }],
      lost: [{ f: ['card-shove-1'], v: .4, s: -3 }], end: glass(.35, [0, 0], .18)
    },
    switch_b: {                                   // pocket game: buttons and blips
      right: [{ f: ['switch_001'], v: .25 }, { f: ['pluck_001'], tone: 88, v: .28, s: 0, at: .04 }], wrong: [{ f: ['pluck_001'], tone: 88, v: .3, s: -19 }],
      lost: [{ f: ['pluck_001'], tone: 88, v: .3, s: -12 }, { f: ['pluck_001'], tone: 88, v: .3, s: -17, at: .1 }], end: [0, 4, 7].map((s, i) => ({ f: ['pluck_001'], tone: 88, v: .3, s: s - 5, at: i * .1 }))
    },
    tower_a: {                                    // china
      drop: [{ f: ['cloth1', 'cloth2'], v: .15 }], land: [{ f: ['impactPlate_light_000', 'impactPlate_light_001'], v: .35, vary: .8 }], neat: glass(.25, [0], 0, -5), slip: [{ f: ['impactPlate_medium_000'], v: .4, s: 2 }],
      crash: [{ f: ['impactPlate_heavy_000'], v: .5 }, { f: ['impactGlass_heavy_000'], v: .4, at: .14 }, { f: ['impactPlate_medium_000'], v: .35, at: .3 }], level: [{ f: ['impactTin_medium_000'], v: .4, s: -3 }].concat(glass(.3, [0, 4, 7], .12, -9))
    },
    tower_b: {                                    // party things: soft and round
      drop: [{ f: ['cloth3', 'cloth4'], v: .15 }], land: [{ f: ['impactGeneric_light_000', 'impactGeneric_light_001'], v: .4, vary: 1 }], neat: [{ f: ['pluck_002'], tone: 87, v: .3 }], slip: [{ f: ['drop_001'], v: .35, s: -4 }],
      crash: [{ f: ['impactSoft_medium_002'], v: .5 }, { f: ['impactTin_medium_000'], v: .35, at: .12 }, { f: ['impactTin_medium_001'], v: .35, at: .28 }], level: [{ f: ['impactTin_medium_001'], v: .4, s: -3 }, { f: ['confirmation_002'], tone: 86, v: .35, at: .1 }]
    },
    notnow_a: {                                   // garden: grass and leaves
      away: [{ f: ['footstep_grass_000', 'footstep_grass_001'], v: .35, s: 4, vary: 1 }], knock: [{ f: ['impactWood_light_000', 'impactWood_light_001'], v: .3 }], stuck: [{ f: ['impactSoft_medium_000'], v: .4, s: -4 }],
      welcome: bell(.3, [0, 7], .12, 10), oops: [{ f: ['footstep_grass_000'], v: .3, s: -4 }], done: bell(.32, [0, 4, 7], .16, 5)
    },
    notnow_b: {                                   // stained glass
      away: [{ f: ['cloth1', 'cloth2', 'cloth3'], v: .3, s: 4 }], knock: [{ f: ['impactGlass_medium_000'], v: .25 }], stuck: [{ f: ['impactGlass_medium_000'], v: .3, s: -7 }],
      welcome: glass(.28, [0, 4], .12, -5), oops: [{ f: ['cloth4'], v: .3, s: -4 }], done: glass(.3, [0, 4, 7, 12], .13, -12)
    },
    longer_a: {                                   // papyrus: pages and wood
      pick: [{ f: ['bookFlip1', 'bookFlip2', 'bookFlip3'], v: .35 }], right: bell(.32, [0, 4], .13, 5), wrong: [{ f: ['impactWood_medium_000'], v: .4, s: -5 }], win: bell(.32, [0, 4, 7], .17, 5), lose: [{ f: ['bookClose'], v: .45 }]
    },
    longer_b: {                                   // Bauhaus: switches and blocks
      pick: [{ f: ['toggle_001', 'toggle_002'], v: .3 }], right: [{ f: ['pluck_002'], tone: 87, v: .3, s: -5 }, { f: ['pluck_002'], tone: 87, v: .3, at: .1 }], wrong: [{ f: ['impactPlank_medium_000'], v: .35, s: -4 }], win: [0, 4, 7].map((s, i) => ({ f: ['pluck_002'], tone: 87, v: .32, s: s - 7, at: i * .12 })), lose: [{ f: ['impactPlank_medium_000'], v: .4, s: -7 }]
    },
    road_a: {                                     // suitcases
      grab: [{ f: ['handleSmallLeather', 'handleSmallLeather2'], v: .25 }], turn: [{ f: ['beltHandle1'], v: .25 }], put: [{ f: ['dropLeather'], v: .4, vary: 1 }], back: [{ f: ['impactSoft_medium_001'], v: .35 }],
      shut: [{ f: ['doorClose_4'], v: .45 }], off: bell(.3, [0, 4, 7], .13, 8), late: [{ f: ['doorClose_4'], v: .45, s: -3 }]
    },
    road_b: {                                     // X-ray: belt and switches
      grab: [{ f: ['switch_002'], v: .25 }], turn: [{ f: ['toggle_001'], v: .25 }], put: [{ f: ['chip-lay-1', 'chip-lay-2'], v: .35, s: -5 }], back: [{ f: ['toggle_002'], v: .25, s: -4 }],
      shut: [{ f: ['metalLatch'], v: .4 }], off: [0, 4, 7].map((s, i) => ({ f: ['pluck_002'], tone: 87, v: .3, s: s - 5, at: i * .11 })), late: [{ f: ['metalLatch'], v: .4, s: -7 }]
    },
    copy_a: {                                     // cave: stone and charcoal
      wipe: [{ f: ['scratch_004', 'scratch_005'], v: .25, s: -5 }], go: [{ f: ['impactMining_000'], v: .3, s: -4 }], peek: [{ f: ['impactWood_light_001'], v: .3 }], undo: [{ f: ['scratch_001'], v: .2 }],
      star1: bell(.3, [0], .16, 5), star2: bell(.3, [0, 4], .16, 5), star3: bell(.3, [0, 4, 7], .16, 5), none: [{ f: ['impactMining_000'], v: .35, s: -9 }]
    },
    copy_b: {                                     // beach: sand and shells
      wipe: [{ f: ['footstep_snow_000'], v: .3, s: -7 }], go: [{ f: ['chip-lay-1'], v: .3 }], peek: [{ f: ['chip-lay-2'], v: .3, s: 3 }], undo: [{ f: ['footstep_grass_000'], v: .25 }],
      star1: glass(.28, [0], .15, -7), star2: glass(.28, [0, 4], .15, -7), star3: glass(.28, [0, 4, 7], .15, -7), none: [{ f: ['footstep_snow_000'], v: .35, s: -10 }]
    },
    paint_a: {                                    // museum: brush, paper, a frame
      start: [{ f: ['bookFlip2'], v: .3 }], pick: [{ f: ['impactWood_light_000', 'impactWood_light_001'], v: .2, s: 3 }], undo: [{ f: ['cloth2'], v: .25 }], done: [{ f: ['impactWood_medium_001'], v: .3 }].concat(bell(.28, [0, 7], .16, 5))
    },
    paint_b: {                                    // street wall: spray cans
      start: [{ f: ['dice-shake-1'], v: .25 }], pick: [{ f: ['impactTin_medium_000', 'impactTin_medium_001'], v: .22, s: 4 }], undo: [{ f: ['cloth4'], v: .25 }], done: [{ f: ['impactTin_medium_001'], v: .3 }, { f: ['confirmation_002'], tone: 86, v: .3, at: .12 }]
    }
  };
  // softer = every layer quieter and without the sharp top; layers that are muffled already (the steps) stay
  const soften = (bank, vol, lp) => Object.values(bank).flat().forEach(l => { if (!l.lp) { l.v *= vol; l.lp = lp; } });
  soften(BANK.quarters_a, .5, 1800); soften(BANK.quarters_b, .65, 2600); soften(BANK.party_a, .65, 3000); soften(BANK.party_b, .65, 3000);
  Object.keys(BANK).forEach(k => soften(BANK[k], 1, 2600));      // the later ones have their final loudness already
  const SAMPLE = { quarters: 'merge', party: 'friend', switch: 'right', tower: 'land', notnow: 'welcome', longer: 'right', road: 'put', copy: 'star2', paint: 'done' };      // heard when the icon is switched on
  let mem = {};
  const readMem = () => { try { mem = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { /* unreadable: keep what is known */ } };
  readMem();
  let repaint = () => {};
  const on = () => S.allSounds !== false && mem[S.game] === true;
  Object.defineProperty(S, 'sound', { get: () => on() ? 'on' : 'off', enumerable: true });

  let ac = null, out = null; const bufs = {}, last = {}, log = [];
  let stage = null; const playing = () => stage && !stage.querySelector(':scope > .over:not(.mid), .gal:not([hidden])');      // music only while a round runs, not on the start and end screens or in the gallery (.mid = a panel between two pictures of the same round)
  const sync = () => TBG.music && TBG.music.sync(ac, on() && S.time !== 'night' && playing()), watch = new MutationObserver(() => sync());
  function wake() {                               // needs a tap: browsers keep sound locked until then
    if (!on() || !BANK[S.game + '_' + S.design]) return Promise.resolve();
    if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return Promise.resolve(); } out = ac.createDynamicsCompressor(); out.connect(ac.destination); }
    return Promise.all([ac.state === 'running' ? 0 : ac.resume(), load()]).then(sync);
  }
  function load() {
    const names = new Set(Object.values(BANK[S.game + '_' + S.design]).flatMap(l => l.flatMap(x => x.f.map(f => key(f, x.lp)))));
    return Promise.all([...names].map(k => bufs[k] || (bufs[k] = ac.decodeAudioData(Uint8Array.from(atob(TBG.SFX[k.split('@')[0]]), c => c.charCodeAt(0)).buffer).then(b => muffle(b, +k.split('@')[1])).then(measure).then(b => (bufs[k] = b), () => (bufs[k] = {})))));
  }
  const key = (f, lp) => lp ? f + '@' + lp : f;
  function muffle(b, hz) {                        // filtered once when loading, so measure() evens out what is really heard
    if (!hz) return b;
    const c = new OfflineAudioContext(1, b.length, b.sampleRate), s = c.createBufferSource(); let x = s; s.buffer = b;
    for (let i = 0; i < 2; i++) { const m = c.createBiquadFilter(); m.type = 'lowpass'; m.frequency.value = hz; m.Q.value = .5; x = x.connect(m); }
    x.connect(c.destination); s.start(); return c.startRendering();
  }
  // recordings differ in loudness: gain brings the loudest 50 ms of each to TARGET; from = where the sound starts
  function measure(b) {
    const d = b.getChannelData(0), w = Math.max(1, b.sampleRate * .05 | 0); let top = 0, peak = 0, sum = 0, from = -1;
    for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > peak) peak = a; sum += d[i] * d[i]; if (i >= w) sum -= d[i - w] * d[i - w]; if (sum > top) top = sum; }
    for (let i = 0; i < d.length && from < 0; i++) if (Math.abs(d[i]) > peak * .1) from = i;
    return { b, from: Math.max(0, from / b.sampleRate - .002), gain: Math.min(TARGET / Math.sqrt(top / w || 1), .9 / (peak || 1)) };
  }
  TBG.sfx = (event, semis = 0) => {
    const layers = (BANK[S.game + '_' + S.design] || {})[event]; if (!layers || !on() || !ac || ac.state !== 'running') return;      // not ready = silent, never late
    if (log.push(event) > 200) log.shift();
    layers.forEach((l, i) => {
      let up = semis + (l.s || 0); if (l.tone && TBG.music) up = TBG.music.fit(l.tone + up) - l.tone;
      const id = event + i, pool = l.f.length > 1 ? l.f.filter(f => f !== last[id]) : l.f, f = pool[Math.random() * pool.length | 0], q = bufs[key(f, l.lp)]; last[id] = f; if (!q || !q.b) return;
      const s = ac.createBufferSource(), a = ac.createGain(); s.buffer = q.b; s.playbackRate.value = 2 ** ((up + (Math.random() * 2 - 1) * (l.vary || 0)) / 12); const t = ac.currentTime + (l.at || 0); a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(q.gain * l.v * 2, t + .003);
      s.connect(a).connect(out); s.start(t, q.from);
    });
  };
  const ICON = o => `<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z" fill="currentColor"/>${o ? '<path d="M15.500 9.200a4 4 0 0 1 0 5.600M18.300 6.500a8 8 0 0 1 0 11"/>' : '<path d="M16 9.500l5 5M21 9.500l-5 5"/>'}</svg>`;
  // the icon at the top right; only for games that have sound by now
  TBG.soundIcon = st => {
    const has = (BANK[S.game + '_' + S.design] || S.game === 'jam') && S.time !== 'night' && S.allSounds !== false; if (stage !== st) { stage = st; watch.observe(st, { childList: true }); } sync(); st.classList.toggle('snd', !!has); if (!has) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'sndbtn'; b.setAttribute('aria-label', 'Sound');
    const paint = repaint = () => { b.innerHTML = ICON(on()); b.setAttribute('aria-pressed', on()); }; paint();
    b.onclick = () => { readMem(); mem[S.game] = !on(); try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) { /* kept until reload */ } paint(); if (TBG.onSound) TBG.onSound(); if (on()) wake().then(() => TBG.sfx(SAMPLE[S.game])); else { sync(); if (ac) ac.suspend(); } };
    st.appendChild(b);
  };
  ['pointerdown', 'pointerup', 'keydown'].forEach(e => addEventListener(e, () => { wake(); }, true));
  // the setting can change while the page is loaded (switch in Settings, F-146)
  function refresh() {
    const was = on(); readMem(); if (on() === was) return;
    repaint(); if (TBG.onSound) TBG.onSound(); if (on()) wake(); else { sync(); if (ac) ac.suspend(); }
  }
  addEventListener('storage', e => { if (e.key === KEY || e.key === null) refresh(); });
  addEventListener('pageshow', refresh);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { sync(); if (ac) ac.suspend(); } else { refresh(); wake(); } });      // silent when the app is in the background
  TBG.soundDebug = { BANK, bufs, log, wake, state: () => ac ? ac.state : 'none' };
})();
