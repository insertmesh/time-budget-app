/* Time Budget sounds (09a). Copy to app/sounds.js. Web Audio, no library. Sounds follow the tile theme.
   TBSounds.configure({ theme, tap: true, alert: true, undo: false, base: 'assets/sounds/' })   after the settings are read, and on every theme change
   press() finger lands on a tile · release() finger lifts and the tap counts · undo() · barout() · missed() · reply() after release()
   Loudness is baked into the files; GAIN is the level used while choosing the sounds. */
(function (root) {
  'use strict';
  const GAIN = .8, TAKES = { felt: { press: 8, release: 8, undo: 4 }, chalk: { press: 8, release: 8, undo: 1 }, riso: { press: 8, release: 8, undo: 4 } };
  const ALERTS = ['barout', 'missed', 'reply'], S = { theme: 'felt', tap: true, alert: true, undo: false, base: 'assets/sounds/' }, buf = {}, last = {};
  let ctx = null, out = null;
  const on = kind => (kind === 'undo' ? S.undo : S.tap);   // v0.13.003 F-130: Undo has its own switch; only files of switched-on groups load
  const names = th => Object.keys(TAKES[th]).filter(on).flatMap(k => Array.from({ length: TAKES[th][k] }, (_, i) => `${th}_${k}_${i + 1}`)).concat(S.alert ? ALERTS.map(a => `${th}_${a}`) : []);
  const load = n => buf[n] || (buf[n] = fetch(S.base + n + '.wav').then(r => { if (!r.ok) throw new Error(n); return r.arrayBuffer(); }).then(b => ctx.decodeAudioData(b)).then(b => (buf[n].ready = b)).catch(() => { delete buf[n]; return null; }));
  function wake() {                                    // browsers allow sound only after the first touch
    const AC = root.AudioContext || root.webkitAudioContext; if (!AC) return false;
    if (!ctx) { ctx = new AC({ latencyHint: 'interactive' }); out = ctx.createGain(); out.gain.value = GAIN; out.connect(ctx.destination); }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    names(S.theme).forEach(load); return true;
  }
  const rnd = (a, b) => a + Math.random() * (b - a);
  function fire(n, vary, delay) {
    const b = buf[n] && buf[n].ready; if (!ctx || !b || ctx.state !== 'running') return false;   // not loaded or not allowed yet: stay silent, never play late
    const s = ctx.createBufferSource(), g = ctx.createGain(); let end = g; s.buffer = b;
    if (vary) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = .5; f.frequency.value = 3500 * 2 ** rnd(0, 1.7); s.playbackRate.value = 2 ** (rnd(-.6, .6) / 12); g.gain.value = 10 ** (rnd(-1.5, 1) / 20); s.connect(f); f.connect(g); } else s.connect(g);
    end.connect(out); s.start(ctx.currentTime + (delay || 0)); return n;
  }
  function touch(kind) {
    if (!on(kind)) return false; const c = TAKES[S.theme][kind], key = S.theme + kind;
    let k = Math.floor(Math.random() * c); if (c > 1 && k === last[key]) k = (k + 1 + Math.floor(Math.random() * (c - 1))) % c; last[key] = k;
    return fire(`${S.theme}_${kind}_${k + 1}`, true);
  }
  const alert = (n, delay) => S.alert && fire(`${S.theme}_${n}`, false, delay);
  if (root.document) ['pointerdown', 'pointerup', 'keydown'].forEach(e => root.document.addEventListener(e, () => { if (!ctx || ctx.state !== 'running') wake(); }, true));
  root.TBSounds = {
    configure(o) { Object.assign(S, o); if (!TAKES[S.theme]) S.theme = 'felt'; if (ctx) names(S.theme).forEach(load); },
    press: () => touch('press'), release: () => touch('release'), undo: () => touch('undo'),
    barout: () => alert('barout'), missed: () => alert('missed'), reply: () => alert('reply', .12),
    state: () => ({ ...S, audio: ctx ? ctx.state : 'none', loaded: names(S.theme).filter(n => buf[n] && buf[n].ready).length, of: names(S.theme).length })
  };
})(typeof self !== 'undefined' ? self : this);
