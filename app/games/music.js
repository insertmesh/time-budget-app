/* Soundtracks, made completely in code: no recordings. Needs sound.js before it.
   SONGS[game] = { bpm, key (midi), vol, bright (Hz), room, wobble, bars, bar(play, i, at, beat) }: bar() writes one bar of 4 beats at time `at`.
   TBG.music.sync() starts or stops the song of the current game; sound.js calls it. One bar is written ahead at a time, with small random timing, so it is never exactly the same. */
(() => {
  'use strict';
  const hz = m => 440 * 2 ** ((m - 69) / 12), rnd = (a, b) => a + Math.random() * (b - a);

  // the instruments, all connected to one bus: warm filter, slow tape wobble, room
  function band(c, dest, vol, s = {}) {
    const bus = c.createGain(), warm = c.createBiquadFilter(), tape = c.createDelay(.1), lfo = c.createOscillator(), dep = c.createGain(), room = c.createConvolver(), wet = c.createGain(), echo = c.createDelay(2), fb = c.createGain(), send = c.createGain(), end = c.createGain();
    warm.type = 'lowpass'; warm.frequency.value = s.bright || 3400; warm.Q.value = .4; tape.delayTime.value = .02; lfo.frequency.value = .35; dep.gain.value = s.wobble || .0009; lfo.connect(dep).connect(tape.delayTime); lfo.start();
    const n = c.sampleRate * 2.6 | 0, ir = c.createBuffer(2, n, c.sampleRate); for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k); let p = 0; for (let i = 0; i < n; i++) { p += ((Math.random() * 2 - 1) - p) * .35; d[i] = p * (1 - i / n) ** 3; } }
    room.buffer = ir; wet.gain.value = s.room || .3; fb.gain.value = .32; end.gain.value = vol;
    bus.connect(warm).connect(tape); tape.connect(end); tape.connect(room).connect(wet).connect(end); send.connect(echo); echo.connect(fb).connect(echo); echo.connect(bus); end.connect(dest);
    const noise = c.createBuffer(1, c.sampleRate * .3 | 0, c.sampleRate); { const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const env = (t, a, peak, dur, to) => { const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.setTargetAtTime(0, t + a, dur / 4); g.connect(to || bus); return g; };
    const osc = (type, f, t, stop, to, cents = 0) => { const o = c.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = cents; o.connect(to); o.start(t); o.stop(stop); return o; };
    return {
      end, echo,
      keys(t, m, v, dur) {                        // soft electric piano: one sine bends another, brighter when played louder
        const f = hz(m), g = env(t, .006, v, dur), o = osc('sine', f, t, t + dur * 1.6, g), mod = c.createGain(); mod.gain.setValueAtTime(f * (.5 + v * 3), t); mod.gain.setTargetAtTime(f * .08, t, .22); osc('sine', f, t, t + dur * 1.6, mod); mod.connect(o.frequency);
        osc('sine', f * 2.002, t, t + dur, env(t, .004, v * .16, dur * .4));
      },
      bell(t, m, v, dur) { const f = hz(m), g = env(t, .012, v, dur); g.connect(send); osc('sine', f, t, t + dur * 1.6, g); osc('triangle', f, t, t + dur, env(t, .02, v * .25, dur * .5), 5); osc('sine', f * 4, t, t + .5, env(t, .003, v * .07, .25)); },
      pluck(t, m, v, dur) { const f = hz(m), g = env(t, .004, v * 1.3, dur * .5); g.connect(send); osc('triangle', f, t, t + dur, g); osc('sine', f * 2, t, t + .8, env(t, .003, v * .3, .3)); },
      flute(t, m, v, dur) { const f = hz(m), g = c.createGain(), vib = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * .68, t + .09); g.gain.setTargetAtTime(v * .45, t + .1, .3); g.gain.setTargetAtTime(0, t + dur * .85, .12); g.connect(bus); g.connect(send); const end = t + dur + .8, o = osc('sine', f, t, end, g), h = c.createGain(); h.gain.value = .12; h.connect(g); osc('triangle', f * 2, t, end, h); vib.gain.setValueAtTime(0, t + .2); vib.gain.linearRampToValueAtTime(f * .005, t + .7); osc('sine', 4.6, t, end, vib); vib.connect(o.frequency); },
      glass(t, m, v, dur) { const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + dur * .4); g.gain.setValueAtTime(v, t + dur * .7); g.gain.linearRampToValueAtTime(0, t + dur * 1.3); g.connect(bus); [-4, 4].forEach(d => osc('sine', hz(m), t, t + dur * 1.35, g, d)); },
      pad(t, m, v, dur) { const g = c.createGain(), lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(420, t); lp.frequency.linearRampToValueAtTime(900, t + dur * .5); lp.frequency.linearRampToValueAtTime(420, t + dur); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + dur * .35); g.gain.setValueAtTime(v, t + dur * .7); g.gain.linearRampToValueAtTime(0, t + dur * 1.25); lp.connect(g).connect(bus); [-7, 7].forEach(d => osc('sawtooth', hz(m), t, t + dur * 1.3, lp, d)); },
      bass(t, m, v, dur) { const g = env(t, .015, v, dur); osc('sine', hz(m), t, t + dur * 1.6, g); osc('triangle', hz(m + 12), t, t + dur, env(t, .015, v * .22, dur * .6)); },
      funk(t, m, v, dur) { const f = hz(m), lp = c.createBiquadFilter(), g = c.createGain(); lp.type = 'lowpass'; lp.Q.value = 4; lp.frequency.setValueAtTime(f * 7, t); lp.frequency.setTargetAtTime(f * 2.2, t, .06); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .006); g.gain.setTargetAtTime(v * .6, t + .01, .1); g.gain.setTargetAtTime(0, t + dur, .025); lp.connect(g).connect(bus); osc('sawtooth', f, t, t + dur + .2, lp); osc('sine', f, t, t + dur + .2, g); },
      organ(t, m, v, dur) { const f = hz(m), g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .008); g.gain.setTargetAtTime(0, t + dur, .03); g.connect(bus); [[1, 0], [2, 4]].forEach(([x, d]) => osc('triangle', f * x, t, t + dur + .25, g, d)); },
      wood(t, m, v) { const f = hz(m); osc('sine', f, t, t + .6, env(t, .003, v, .28)); osc('sine', f * 3.93, t, t + .12, env(t, .002, v * .28, .05)); },
      horn(t, m, v, dur) { const f = hz(m), lp = c.createBiquadFilter(), g = c.createGain(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(f * 1.2, t); lp.frequency.linearRampToValueAtTime(f * 4, t + .05); lp.frequency.setTargetAtTime(f * 2.2, t + .06, .1); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * .6, t + .025); g.gain.setTargetAtTime(0, t + dur, .04); lp.connect(g).connect(bus); [-6, 6].forEach(d => osc('sawtooth', f, t, t + dur + .3, lp, d)); },
      whistle(t, m, v, dur) { const f = hz(m), g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * .9, t + .03); g.gain.setTargetAtTime(0, t + dur, .05); g.connect(bus); g.connect(send); const o = osc('sine', f, t, t + dur + .4, g); o.frequency.setValueAtTime(f * .95, t); o.frequency.linearRampToValueAtTime(f, t + .05); osc('triangle', f, t, t + dur + .4, env(t, .03, v * .15, dur)); },
      hat(t, v, dur) { const s = c.createBufferSource(), b = c.createBiquadFilter(); s.buffer = noise; b.type = 'highpass'; b.frequency.value = 4500; s.connect(b).connect(env(t, .002, v, dur)); s.start(t); s.stop(t + .25); },
      clap(t, v) { [0, .011, .024].forEach((d, i) => { const s = c.createBufferSource(), b = c.createBiquadFilter(); s.buffer = noise; b.type = 'bandpass'; b.frequency.value = 1300; b.Q.value = 1.1; s.connect(b).connect(env(t + d, .001, v * (i === 2 ? 1 : .6), i === 2 ? .11 : .012)); s.start(t + d); s.stop(t + d + .28); }); },
      chip(t, m, v, dur) { const g = env(t, .004, v * .55, dur), lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1900; lp.connect(g); osc('square', hz(m), t, t + dur + .3, lp); },
      kalimba(t, m, v, dur) { const f = hz(m), g = env(t, .003, v, 1.3); g.connect(send); osc('sine', f, t, t + 2, g); osc('sine', f * 5.4, t, t + .15, env(t, .002, v * .14, .06)); },
      harp(t, m, v, dur) { const f = hz(m); osc('triangle', f, t, t + 2.4, env(t, .003, v, dur)); osc('sine', f * 2, t, t + 1.2, env(t, .002, v * .4, dur * .4)); osc('sine', f * 3, t, t + .5, env(t, .002, v * .18, .2)); },
      box(t, m, v) { const f = hz(m), g = env(t, .003, v, 1.5); g.connect(send); osc('sine', f, t, t + 2.4, g); osc('sine', f * 3, t, t + .8, env(t, .002, v * .16, .35)); osc('sine', f * 6.2, t, t + .2, env(t, .001, v * .08, .07)); },
      guitar(t, m, v, dur) { const f = hz(m), lp = c.createBiquadFilter(), g = env(t, .003, v * 1.2, dur); lp.type = 'lowpass'; lp.frequency.setValueAtTime(f * 6, t); lp.frequency.setTargetAtTime(f * 1.6, t, .12); lp.connect(g); osc('sawtooth', f, t, t + dur * 1.4 + .2, lp); osc('triangle', f, t, t + dur * 1.4 + .2, lp, 4); },
      glassy(t, m, v, dur) { this.glass(t, m, v * .7, 1.6); },
      hand(t, f, v) { const o = osc('sine', f * 1.5, t, t + .4, env(t, .003, v, .24)); o.frequency.setTargetAtTime(f, t, .025); this.tick(t, 900, v * .3); },
      thump(t, v) { const o = osc('sine', 95, t, t + .4, env(t, .004, v, .25)); o.frequency.setTargetAtTime(48, t, .035); },
      tick(t, f, v) { const s = c.createBufferSource(), b = c.createBiquadFilter(); s.buffer = noise; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = 7; s.connect(b).connect(env(t, .002, v, .07)); s.start(t); s.stop(t + .2); },
      brush(t, v) { const s = c.createBufferSource(), b = c.createBiquadFilter(); s.buffer = noise; b.type = 'highpass'; b.frequency.value = 2200; s.connect(b).connect(env(t, .02, v, .16)); s.start(t); s.stop(t + .3); }
    };
  }

  /* Quarters: slow and warm. Blocks of 8 bars: [part, players, voice of the tune]. A part has its own chords, scale and tune.
     Players: p = pad, g = high glass pad, k = held chords, a = broken chords, b = bass, m = tune, u = tune one octave up, t = tick-tock, s = shaker, d = soft drums */
  const CH = { I: [0, [-1, 2, 4, 7]], vi: [-3, [-1, 0, 4, 7]], IV: [5, [-3, 0, 4, 7]], V: [7, [-3, 0, 2, 5]], iii: [4, [-5, -1, 2, 4]], ii: [2, [-3, 0, 4, 5]],      // [bass, notes], semitones from the key
    I11: [0, [-1, 2, 4, 6]], II: [2, [-3, 0, 2, 6]], V6: [7, [-5, -1, 2, 4]], i: [0, [-2, 2, 3, 7]], IV9: [5, [-3, 0, 3, 7]], bIII: [3, [-5, -2, 2, 5]], bVII: [-2, [-3, 0, 2, 5]] };
  const MAJOR = [0, 2, 4, 5, 7, 9, 11], LYDIAN = [0, 2, 4, 6, 7, 9, 11], DORIAN = [0, 2, 3, 5, 7, 9, 10];
  const PARTS = {
    A: { scale: MAJOR, chords: 'I vi IV V I vi ii V', tune: [[[.5, 7], [1.5, 9], [2, 7], [3, 4]], [[0, 4], [1.5, 2], [2, 0]], [[.5, 4], [1.5, 7], [2.5, 9], [3, 7]], [[0, 5], [1.5, 2]], [[.5, 7], [1.5, 9], [2, 12], [3.5, 11]], [[0, 7], [2, 4]], [[.5, 9], [1, 7], [2, 4], [3, 5]], [[0, 2]]] },
    A2: { scale: MAJOR, chords: 'vi iii IV I ii vi ii V', tune: [[[.5, 9], [1.5, 7], [2, 4]], [[0, 7], [1.5, 4], [2, 2]], [[.5, 4], [1.5, 9], [2.5, 7]], [[0, 4], [2, 7]], [[.5, 5], [1.5, 9], [2, 12]], [[0, 11], [1.5, 9], [2.5, 4]], [[.5, 7], [1.5, 5], [2.5, 2]], [[0, 2]]] },
    B: { scale: MAJOR, chords: 'IV iii ii V IV iii ii V', tune: [[[0, 12], [1.5, 11], [2, 7]], [[0, 11], [1.5, 7], [2.5, 4]], [[0, 9], [1.5, 7], [2, 4]], [[0, 5], [1.5, 7], [2.5, 9]], [[0, 12], [1, 14], [2, 12], [3.5, 9]], [[0, 11], [2, 7]], [[.5, 9], [1.5, 5], [2.5, 4]], [[0, 2]]] },
    L: { scale: LYDIAN, chords: 'I11 II I11 II iii vi II V6', tune: [[[.5, 6], [1.5, 7], [2.5, 11]], [[0, 9], [1.5, 6], [2, 2]], [[.5, 4], [1.5, 6], [2, 7]], [[0, 6], [2, 9]], [[.5, 11], [1.5, 7], [2.5, 4]], [[0, 7], [1.5, 4]], [[.5, 6], [1, 9], [2.5, 14]], [[0, 11]]] },      // brighter, floating
    D: { scale: DORIAN, chords: 'i IV9 i IV9 bIII bVII IV9 V', tune: [[[.5, 7], [1.5, 10], [2, 7], [3, 3]], [[0, 5], [1.5, 3], [2, 0]], [[.5, 3], [1.5, 7], [2.5, 10]], [[0, 9], [1.5, 7]], [[.5, 10], [1.5, 7], [2.5, 5]], [[0, 9], [1.5, 5], [2, 2]], [[.5, 7], [1.5, 3], [2.5, 0]], [[0, 2]]] }      // darker, still warm
  };
  const FORM = [['A', 'pa'], ['A', 'pkbmt', 'bell'], ['A2', 'pabmtd', 'bell'], ['B', 'pkbmtd', 'flute'], ['L', 'gabms', 'pluck'], ['A', 'pkbmtdu', 'bell'], ['D', 'pabm', 'flute'], ['D', 'pkbmsd', 'pluck'], ['A2', 'ga'], ['B', 'pabmtd', 'flute'], ['L', 'gkbmt', 'bell'], ['A', 'pabt']];
  const SONGS = {
    quarters: {
      bpm: 72, key: 60, vol: .5, bars: FORM.length * 8, scale: i => PARTS[FORM[i >> 3][0]].scale,
      bar(p, i, at, beat) {
        const [part, who, voice] = FORM[i >> 3], P = PARTS[part], n = i % 8, has = x => who.includes(x), [root, notes] = CH[P.chords.split(' ')[n]], K = this.key, len = beat * 4;
        const on = b => at + (b + (b % 1 === .5 ? .1 : 0)) * beat + rnd(0, .012);      // off-beats a little late = relaxed swing
        if (has('p')) notes.slice(0, 3).forEach(x => p.pad(at, K + x - 12, .028, len));
        if (has('g')) notes.slice(1).forEach(x => p.glass(at, K + x + 12, .022, len));
        if (has('k')) { notes.forEach((x, j) => p.keys(on(0) + j * .018, K + x, .085, 2.6)); if (n % 2) notes.slice(1).forEach(x => p.keys(on(2.5), K + x, .05, 1.4)); }
        if (has('a')) (n % 4 === 3 ? [3, 2, 1, 0, 1, 2, 3, 2] : [0, 1, 2, 3, 2, 1, 2, 3]).forEach((j, q) => { if (q === 0 || Math.random() < .86) p.keys(on(q / 2), K + notes[j], rnd(.055, .08) * (has('m') ? 1 : 1.5), 1.7); });
        if (has('b')) { p.bass(on(0), K - 24 + (root > 5 ? root - 12 : root) + 12 * (root < -1 || root > 5 ? 1 : 0), .2, 1.9); if (n % 2 === 0) p.bass(on(2.5), K - 24 + (root > 5 ? root : root < 0 ? root + 12 : root), .12, 1); }
        if (has('m')) P.tune[n].forEach(([b, x], q, all) => { if (q === 0 || Math.random() < .92) p[voice](on(b), K + x + 12 * has('u'), rnd(.085, .11), voice === 'flute' ? ((all[q + 1] || [4])[0] - b) * beat : 1.9); });
        if (has('t')) [0, 1, 2, 3].forEach(b => p.tick(on(b), b % 2 ? 1150 : 1500, .16));
        if (has('s')) [0, .5, 1, 1.5, 2, 2.5, 3, 3.5].forEach(b => p.brush(on(b), b % 1 ? .012 : .02));
        if (has('d')) { p.thump(on(0), .24); if (n % 2) p.thump(on(2.5), .14); p.brush(on(1), .035); p.brush(on(3), .035); }
      }
    }
  };

  /* Late for the party: funky and quick. 124 bpm because the feet make 248 steps a minute, so every step is an eighth note. Times inside a bar are sixteenths (0 to 15).
     Players: b = bass, o = organ stabs, w = wood arpeggio, m = tune, p = pad, f = kick on every beat, q = broken kick, c = clap, h = hi-hat, s = finger snaps */
  const MIXO = [0, 2, 4, 5, 7, 9, 10], MINOR = [0, 2, 3, 5, 7, 8, 10];
  const RUN = {
    G: { scale: DORIAN, chords: [[0, [-2, 0, 3, 7]], [0, [-2, 0, 3, 7]], [5, [-3, 0, 3, 7]], [5, [-3, 0, 3, 7]], [0, [-2, 0, 3, 7]], [0, [-2, 0, 3, 7]], [-2, [-2, 2, 5, 9]], [5, [-3, 0, 3, 7]]], bass: [[0, 0], [3, 0], [6, 12], [10, 7], [14, 0]], stab: [4, 7, 12],
      tune: [[[0, 7], [3, 10], [6, 12], [10, 10]], [[0, 7], [4, 5], [6, 3]], [[0, 5], [3, 7], [6, 9], [10, 12]], [[4, 9], [6, 7]], [[0, 7], [3, 10], [6, 12], [10, 15]], [[0, 14], [4, 12], [6, 10]], [[0, 9], [3, 10], [6, 9], [10, 5]], [[0, 3], [6, 5]]] },
    M: { scale: MIXO, chords: [[0, [-2, 0, 4, 7]], [-2, [-2, 2, 5, 9]], [5, [-3, 0, 5, 9]], [0, [-2, 0, 4, 7]], [0, [-2, 0, 4, 7]], [-2, [-2, 2, 5, 9]], [5, [-3, 0, 5, 9]], [7, [-5, 0, 2, 5]]], bass: [[0, 0], [2, 12], [4, 0], [6, 12], [8, 0], [10, 12], [12, 0], [14, 7]], stab: [2, 6, 10, 14],
      tune: [[[0, 4], [2, 7], [6, 9], [8, 7]], [[0, 5], [4, 2], [6, 5]], [[0, 9], [3, 12], [6, 9]], [[0, 7], [4, 4]], [[0, 4], [2, 7], [6, 9], [10, 12]], [[0, 14], [3, 12], [6, 10]], [[0, 9], [3, 7], [6, 5], [10, 9]], [[0, 7], [8, 2]]] },
    P: { scale: MAJOR, chords: [[5, [-3, 0, 4, 9]], [7, [-5, -1, 2, 5]], [4, [-5, -1, 2, 4]], [-3, [-3, 0, 4, 7]], [5, [-3, 0, 4, 9]], [7, [-5, -1, 2, 5]], [0, [-1, 2, 4, 7]], [0, [-1, 2, 4, 7]]], bass: [[0, 0], [3, 0], [6, 0], [8, 7], [11, 7], [14, 12]], stab: [0, 3, 6, 10],
      tune: [[[0, 9], [4, 7], [6, 4], [10, 5]], [[0, 7], [6, 2]], [[0, 4], [3, 7], [6, 11]], [[0, 12], [6, 9]], [[0, 9], [3, 12], [6, 14], [10, 12]], [[0, 11], [4, 7]], [[0, 7], [3, 4], [6, 2], [10, 4]], [[0, 0], [8, 7]]] },
    C: { scale: MINOR, chords: [[0, [-2, 0, 3, 7]], [-4, [-4, 0, 3, 7]], [-2, [-2, 2, 5, 7]], [0, [-2, 0, 3, 7]], [0, [-2, 0, 3, 7]], [-4, [-4, 0, 3, 7]], [5, [-4, 0, 3, 5]], [7, [-5, -2, 2, 5]]], bass: [[0, 0], [2, 0], [4, 0], [6, 0], [8, 0], [10, 0], [12, 12], [14, 7]], stab: [0, 6, 12],
      tune: [[[0, 12], [2, 10], [4, 12], [8, 7]], [[0, 8], [6, 7]], [[0, 10], [3, 5], [6, 10]], [[0, 7], [4, 3]], [[0, 12], [2, 10], [4, 12], [8, 15]], [[0, 12], [6, 8]], [[0, 8], [3, 7], [6, 5]], [[0, 7], [4, 2]]] }
  };
  // the round can start with any block, so neighbours open differently: bass alone, wood, brass, organ …
  const ROUTE = [['G', 'bsq'], ['G', 'boqchm', 'horn'], ['M', 'wfhb'], ['M', 'bofchm', 'wood'], ['P', 'pofchbm', 'whistle'], ['C', 'bwqs'], ['C', 'boqchm', 'horn'], ['G', 'wbqcm', 'whistle'], ['P', 'obwsf'], ['P', 'bofchm', 'horn'], ['M', 'bpqshm', 'whistle'], ['C', 'bofchwm', 'wood']];
  SONGS.party = {
    bpm: 124, key: 57, vol: .33, bright: 5200, room: .14, wobble: .0003, bars: ROUTE.length * 8, scale: i => RUN[ROUTE[i >> 3][0]].scale,
    bar(p, i, at, beat) {
      const [part, who, voice] = ROUTE[i >> 3], P = RUN[part], n = i % 8, has = x => who.includes(x), [root, notes] = P.chords[n], K = this.key, six = beat / 4, last = n === 7;
      const on = s => at + (s + (s % 2 ? .22 : 0)) * six + rnd(0, .005);      // light swing
      if (has('b')) P.bass.forEach(([s, x], q, all) => p.funk(on(s), K - 12 + (root > 5 ? root - 12 : root) + x, s ? .15 : .19, ((all[q + 1] || [16])[0] - s) * six * .8));
      if (has('o')) P.stab.forEach(s => { if (!last || s < 8) notes.forEach(x => p.organ(on(s), K + x + 12, .032, six * 1.3)); });
      if (has('w')) [0, 1, 2, 3, 1, 2, 3, 2].forEach((j, q) => { if (Math.random() < .93) p.wood(on(q * 2), K + notes[j] + 12, q % 2 ? .07 : .1); });
      if (has('p')) notes.slice(0, 3).forEach(x => p.pad(at, K + x, .02, beat * 4));
      if (has('m')) P.tune[n].forEach(([s, x], q, all) => p[voice](on(s), K + x + 12, voice === 'wood' ? .17 : .085, Math.min(5, (all[q + 1] || [16])[0] - s) * six * .9));
      if (has('f')) [0, 4, 8, 12].forEach(s => p.thump(on(s), .3));
      if (has('q')) (n % 2 ? [0, 7, 10] : [0, 10]).forEach(s => p.thump(on(s), s ? .24 : .32));
      if (has('c')) [4, 12].forEach(s => p.clap(on(s), .13));
      if (has('s')) [4, 12].forEach(s => p.tick(on(s), 1900, .32));
      if (has('h')) for (let s = 0; s < 16; s += 2) p.hat(on(s), s % 4 ? .045 : .022, s % 4 ? .07 : .03);
      if (last) [10, 12, 13, 14, 15].forEach((s, q) => p.tick(on(s), 500 + q * 130, .2 + q * .05));      // little drum roll into the next block
    }
  };

  /* The calm games. One recipe, a very different set of ingredients per game.
     A part = [scale, 8 chords, 4 motifs]. Chords are steps of the scale (0 = home). A motif is "beat:step" with steps counted from the chord, used in the order FORMS says. So everything always stays in the scale.
     A block = [part, players, voice of the tune]. Players: a = pattern 1, c = pattern 2, k = chords, b = bass, p = pad, g = glass pad, d = drums, e = extra drums, m = tune, u = tune one octave up */
  const FORMS = [0, 1, 0, 2, 0, 1, 3, 2];
  function calm(o) {
    const parts = Object.fromEntries(Object.entries(o.parts).map(([k, [scale, chords, motifs]]) => [k, { scale, chords: chords.split(' ').map(Number), motifs: motifs.map(m => m.split(' ').filter(Boolean).map(x => x.split(':').map(Number))) }]));
    const deg = (s, d) => s[(d % 7 + 7) % 7] + 12 * Math.floor(d / 7);
    return { ...o, bars: o.route.length * 8, scale: i => parts[o.route[i >> 3][0]].scale,
      bar(p, i, at, beat) {
        const [part, who, voice] = o.route[i >> 3], P = parts[part], n = i % 8, d = P.chords[n], K = o.key, B = o.beats || 4, has = x => who.includes(x), on = b => at + (b + (b % 1 === .5 ? o.swing || 0 : 0)) * beat + rnd(0, .01);
        const notes = [0, 2, 4, 6].map(x => { let s = deg(P.scale, d + x); while (s > 8) s -= 12; return s; }).sort((x, y) => x - y); let low = K + deg(P.scale, d); while (low > 50) low -= 12; while (low < 38) low += 12;
        const pattern = (q, v) => q && q.seq.forEach(([b, j], z) => { if (z && Math.random() < .08) return; p[q.by](on(b), K + notes[j % 4] + 12 * ((j / 4 | 0) + (q.up || 0)), v * (i < 8 ? o.lift || 1.6 : 1) * rnd(.8, 1.05), q.len || 1.6); });
        if (has('a')) pattern(o.a, o.a.v); if (has('c')) pattern(o.c, o.c.v);
        if (has('k')) o.k.at.forEach((b, z) => notes.forEach((x, j) => p[o.k.by](on(b) + j * (o.k.roll || .012), K + x + 12 * (o.k.up || 0), o.k.v * (z ? .7 : 1), o.k.len || 1.5)));
        if (has('b')) o.b.forEach(([b, x], z) => p.bass(on(b), low + (x ? (deg(P.scale, d + 4) - deg(P.scale, d) === 7 ? 7 : 0) : 0), z ? .13 : .19, 1.5));
        if (has('p')) notes.slice(0, 3).forEach(x => p.pad(at, K + x - 12 * (K > 62), .026, beat * B)); if (has('g')) notes.slice(1).forEach(x => p.glass(at, K + x + 12, .02, beat * B));
        [has('d') && o.d, has('e') && o.e].forEach(q => q && q.forEach(([b, kind, v, x]) => kind === 'tick' ? p.tick(on(b), x, v) : kind === 'hand' ? p.hand(on(b), x, v) : p[kind](on(b), v, .05)));
        if (has('m')) { const m = P.motifs[FORMS[n]], r = d > 3 ? d - 7 : d; m.forEach(([b, x], z) => p[voice](on(b), K + deg(P.scale, r + x) + 12 * (1 + has('u')), rnd(.085, .105) * (o.lead || 1), voice === 'flute' || voice === 'whistle' ? ((m[z + 1] || [B])[0] - b) * beat * .95 : 1.8)); }
      } };
  }
  const PHRYGIAN = [0, 1, 3, 5, 7, 8, 10], eighths = s => [...s].flatMap((x, i) => x === '-' ? [] : [[i / 2, +x]]);
  Object.assign(SONGS, {
    // sorting mail: light and tidy, short plucks and a small pocket-game voice. Opens with plucks alone
    switch: calm({ bpm: 98, key: 62, vol: .64, lift: 2.6, swing: .08, room: .2, a: { by: 'pluck', v: .075, len: .7, seq: eighths('0-2-1-3-') }, c: { by: 'chip', v: .03, len: .3, up: 1, seq: eighths('0213-213') }, k: { by: 'keys', v: .05, at: [1, 3], len: .8 }, b: [[0, 0], [2, 1]],
      d: [[0, 'thump', .2], [2, 'thump', .16], [1, 'tick', .22, 2100], [3, 'tick', .22, 2100]], e: [[.5, 'brush', .018], [1.5, 'brush', .018], [2.5, 'brush', .018], [3.5, 'brush', .018]],
      parts: { A: [MAJOR, '0 4 5 3 0 4 1 4', ['0:4 .5:2 1:4 2:7', '0:2 1:4 1.5:2', '0:4 1:2 2:0', '0:0 .5:2 1:4 1.5:5 2:7']], B: [MIXO, '0 6 3 0 5 6 3 4', ['0:2 1:4 2:2', '.5:4 1:5 2:4', '0:2 2:0', '0:4 1:7 2:4']], C: [DORIAN, '0 3 0 3 2 6 3 0', ['0:0 .5:2 1:4', '1:4 1.5:2 2:1 3:0', '0:4 2:2', '0:7 1:4 2:2']] },
      route: [['A', 'a'], ['A', 'abdm', 'chip'], ['B', 'cbke'], ['B', 'cbkdem', 'pluck'], ['C', 'abde'], ['A', 'akbdem', 'bell'], ['C', 'cpbm', 'chip'], ['B', 'abkdm', 'keys']] }),
    // staying with one thing: very calm, floating. Opens with the glass pad and slow kalimba drops
    notnow: calm({ bpm: 66, key: 63, vol: .62, room: .42, a: { by: 'kalimba', v: .1, up: 1, seq: [[0, 0], [1.5, 2], [2.5, 1]] }, c: { by: 'kalimba', v: .085, up: 1, seq: eighths('0-1-3-2-') }, k: { by: 'keys', v: .05, at: [0], len: 3, roll: .06 }, b: [[0, 0]],
      d: [[0, 'thump', .16], [2.5, 'thump', .1]], e: [[1, 'brush', .022], [3, 'brush', .022]],
      parts: { A: [LYDIAN, '0 1 0 1 5 2 1 1', ['0:4 1.5:6 2:7', '1:4 2:2', '0:2 2:4', '0:7 1.5:4']], B: [MAJOR, '3 0 3 0 1 5 3 4', ['0:2 2:4', '.5:4 1.5:2 2.5:0', '0:4', '0:0 1:2 2:4']] },
      route: [['A', 'ga'], ['A', 'gabm', 'flute'], ['B', 'pckb'], ['B', 'pckbdm', 'bell'], ['A', 'gcbe'], ['A', 'pabdem', 'kalimba'], ['B', 'gkbm', 'flute']] }),
    // guessing: dusty and curious, harp and hand drum. Opens with a harp run over the drum
    longer: calm({ bpm: 84, key: 64, vol: .55, lift: 1.5, room: .26, swing: .05, a: { by: 'harp', v: .085, seq: eighths('01234567'), len: 1.8 }, c: { by: 'harp', v: .085, seq: eighths('0-32-1-3'), len: 1.6 }, k: { by: 'harp', v: .06, at: [0, 2.5], roll: .05 }, b: [[0, 0], [2.5, 1]],
      d: [[0, 'hand', .24, 95], [1.5, 'hand', .14, 170], [2.5, 'hand', .2, 95], [3, 'hand', .13, 190], [3.5, 'hand', .1, 170]], e: [[1, 'tick', .14, 2600], [3, 'tick', .14, 2600]],
      parts: { A: [MINOR, '0 5 6 0 3 0 5 4', ['0:4 .5:5 1:4 2:2', '1:2 1.5:1 2:0', '0:4 2:0', '0:7 1:5 1.5:4 2:2']], B: [PHRYGIAN, '0 1 0 1 5 2 1 0', ['0:0 .5:1 1:2 2:4', '0:4 1:2 1.5:1', '0:0', '.5:4 1:5 1.5:4 2:2']], C: [DORIAN, '2 3 0 0 2 3 6 0', ['0:4 1.5:2 2:4', '0:7 1:4', '0:2 2:0', '0:2 1:4 2:7']] },
      route: [['A', 'ad'], ['A', 'cbdm', 'flute'], ['B', 'cbde'], ['B', 'abdm', 'harp'], ['C', 'pkbm', 'whistle'], ['C', 'cpbdem', 'flute'], ['A', 'kbdm', 'kalimba']], lead: .95 }),
    // looking and drawing: sunny and simple, strummed strings and a shaker. Opens with wood and shaker
    copy: calm({ bpm: 88, key: 67, vol: .53, lift: 3.6, swing: .12, room: .18, a: { by: 'wood', v: .1, seq: eighths('0-12-31-') }, c: { by: 'guitar', v: .05, len: .9, seq: eighths('02132132') }, k: { by: 'guitar', v: .04, at: [0, 1.5, 2.5, 3], len: .7, roll: .014 }, b: [[0, 0], [1.5, 0], [2.5, 1]],
      d: [[0, 'thump', .2], [2.5, 'thump', .14], [2, 'hand', .14, 210]], e: [0, .5, 1, 1.5, 2, 2.5, 3, 3.5].map(b => [b, 'brush', b % 1 ? .024 : .014]),
      parts: { A: [MAJOR, '3 4 0 0 3 4 0 0', ['0:2 1:2 1.5:4 2.5:2', '.5:4 1.5:2 2.5:0', '0:4 2:2', '0:0 1:2 1.5:4 2.5:7']], B: [MAJOR, '5 3 0 4 5 3 1 4', ['0:4 1.5:2', '0:2 .5:4 1.5:2', '1:0 2:2', '0:7 1.5:4 2.5:2']], C: [MIXO, '0 6 0 6 3 0 6 4', ['0:4 .5:4 1.5:2', '1:2 2:4', '0:2', '0:4 1:5 2:7']] },
      route: [['A', 'ae'], ['A', 'kebm', 'whistle'], ['B', 'cbd'], ['B', 'kebdm', 'wood'], ['C', 'aebm', 'flute'], ['A', 'cebdm', 'kalimba'], ['C', 'kbdem', 'whistle']], lead: .9 }),
    // the pile sways: a slow waltz with a music box. Opens with the music box alone
    tower: calm({ bpm: 108, beats: 3, key: 65, vol: .54, lift: 1.9, room: .3, a: { by: 'box', v: .07, up: 1, seq: eighths('0-2-3-') }, c: { by: 'box', v: .055, up: 1, seq: eighths('021323') }, k: { by: 'pluck', v: .045, at: [1, 2], len: .6 }, b: [[0, 0]],
      d: [[0, 'thump', .18], [1, 'brush', .025], [2, 'brush', .025]], e: [[1, 'tick', .14, 1500], [2, 'tick', .14, 1700]],
      parts: { A: [MAJOR, '0 5 1 4 0 5 3 4', ['0:4 1:2 2:4', '0:7 1:5 2:4', '0:4', '0:2 1:4 2:7']], B: [MINOR, '0 3 6 2 5 3 4 4', ['0:4 2:2', '0:2 1:1 2:0', '0:4', '0:7 1.5:5 2:4']], C: [LYDIAN, '0 0 1 1 5 5 1 4', ['0:7 1:6 2:4', '0:4 2:2', '0:2', '0:2 .5:4 1:6 2:7']] },
      route: [['A', 'a'], ['A', 'akb'], ['A', 'kbdm', 'box'], ['B', 'pcbd'], ['B', 'pkbem', 'flute'], ['C', 'gcb'], ['C', 'gkbdm', 'bell'], ['A', 'ckbdem', 'whistle'], ['B', 'akbdm', 'horn'], ['A', 'gkbm', 'box']] }),
    // on the road: open and easy, picked guitar and a whistle. Opens with the guitar and foot taps
    road: calm({ bpm: 92, key: 57, vol: .46, lift: 1.5, swing: .06, room: .2, a: { by: 'guitar', v: .075, len: 1.5, seq: eighths('04235423') }, c: { by: 'guitar', v: .07, len: 1.2, seq: eighths('0-3-2-31') }, k: { by: 'organ', v: .014, at: [0, 2], len: .8, up: 1 }, b: [[0, 0], [2, 1], [3.5, 0]],
      d: [[0, 'thump', .22], [2, 'thump', .18], [1, 'clap', .05], [3, 'clap', .05]], e: [.5, 1, 1.5, 2.5, 3, 3.5].map(b => [b, 'hat', .02]),
      parts: { A: [MIXO, '0 0 6 3 0 0 3 0', ['0:4 1.5:5 2:4', '0:2 1:1 2:0', '0:4 2:2', '0:4 1:5 1.5:7 3:4']], B: [MAJOR, '3 0 4 5 3 0 4 4', ['0:2 1:4 3:2', '0:4 2:2', '0:0 1.5:2', '0:7 1.5:4 2:2']], C: [MAJOR, '1 4 0 5 1 4 0 0', ['0:4 .5:5 1:4 2:2', '1:4 2:7', '0:4', '0:2 1:0 2:2']] },
      route: [['A', 'ae'], ['A', 'abdm', 'whistle'], ['B', 'ckbe'], ['B', 'akbdem', 'horn'], ['C', 'cpbdm', 'keys'], ['C', 'akbdem', 'whistle'], ['A', 'cbm', 'guitar'], ['B', 'apbdem', 'flute']] }),
    // painting: nearly nothing, so there is room to think. Opens with single piano notes
    paint: calm({ bpm: 58, key: 61, vol: .62, room: .5, a: { by: 'keys', v: .1, len: 3.4, seq: [[0, 0], [1, 2], [2.5, 3]] }, c: { by: 'keys', v: .08, len: 3, seq: eighths('0-2-4-3-') }, k: { by: 'keys', v: .06, at: [0], len: 3.6, roll: .09 }, b: [[0, 0]],
      d: [[0, 'thump', .1]], e: [[2, 'brush', .016]],
      parts: { A: [MAJOR, '3 0 3 0 5 2 3 3', ['1:4 2:6', '1.5:4', '', '.5:2 1.5:4 3:7']], B: [LYDIAN, '0 4 1 1 0 4 5 1', ['0:6 2:4', '1:2 2.5:4', '', '0:4 1.5:7']], C: [DORIAN, '0 3 0 3 6 2 3 3', ['1:4', '.5:2 2:4', '', '0:7 2:4']] },
      route: [['A', 'a'], ['A', 'abgm', 'bell'], ['B', 'cgb'], ['B', 'kbpm', 'flute'], ['C', 'abg'], ['C', 'cbpem', 'kalimba'], ['A', 'kgbdm', 'glassy'], ['B', 'abgm', 'bell']] })
  });

  let now = null; const place = {};                                 // the running song
  function stop() { if (!now) return; const o = now; now = null; place[o.game] = Math.ceil(o.i / 8) * 8;      // the next round goes on with the next block, so short rounds do not always hear the same start
    clearTimeout(o.id); const g = o.p.end.gain, t = o.c.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0, t + 1.2); setTimeout(() => o.p.end.disconnect(), 1400); }
  function start(game, c) {
    const s = SONGS[game], beat = 60 / s.bpm, o = { game, c, p: band(c, c.destination, s.vol, s), i: place[game] || 0, log: [], at: c.currentTime + .15 };
    const g = o.p.end.gain; g.setValueAtTime(0, c.currentTime); g.linearRampToValueAtTime(s.vol, c.currentTime + 1.2); o.p.echo.delayTime.value = beat * .75; now = o;
    (function more() { while (o.at < c.currentTime + 1.2) { if (o.at < c.currentTime) o.at = c.currentTime + .05; s.bar(o.p, o.i % s.bars, o.at, beat); o.log.push([o.at, o.i % s.bars]); if (o.log.length > 4) o.log.shift(); o.at += beat * (s.beats || 4); o.i++; } o.id = setTimeout(more, 300); })();
  }
  TBG.music = {
    SONGS, state: () => now && { game: now.game, bar: now.i },
    sync(c, on) { const game = on && c && c.state === 'running' && !document.hidden && SONGS[TBG.S.game] ? TBG.S.game : null; if (now && now.game === game) return; stop(); if (game) start(game, c); },
    // moves a note (midi) to the nearest one of the scale that plays right now, so tuned effects always fit the music
    fit(m) { if (!now) return m; const s = SONGS[now.game], t = now.c.currentTime, bar = (now.log.filter(x => x[0] <= t).pop() || now.log[0] || [0, 0])[1], ok = s.scale(bar).map(x => (x + s.key) % 12); m = Math.round(m); return [0, -1, 1, -2, 2].map(d => m + d).find(x => ok.includes((x % 12 + 12) % 12)); },
    // counts the eighth notes that are heard, null without music: the steps in Late for the party follow it
    eighth() { if (!now) return null; const t = now.c.currentTime, x = now.log.filter(q => q[0] <= t).pop(); return x ? x[1] * 8 + Math.floor((t - x[0]) / (30 / SONGS[now.game].bpm)) : null; },
    async render(game, from, bars) { const s = SONGS[game], beat = 60 / s.bpm, c = new OfflineAudioContext(2, 44100 * (bars * beat * (s.beats || 4) + 2), 44100), p = band(c, c.destination, s.vol, s); p.echo.delayTime.value = beat * .75; for (let i = 0; i < bars; i++) s.bar(p, from + i, .1 + i * beat * (s.beats || 4), beat); return c.startRendering(); }      // for measuring
  };
})();
