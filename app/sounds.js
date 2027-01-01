/* Time Budget sounds (09a). Web Audio, no library. Real files follow the tile theme; kinds without a file are a short tone.
   TBSounds.use(get, 'assets/sounds/')   reads the settings (get(key, default)) and configures the player; every page uses this one
   Each kind sounds only when its own switch AND its main switches are on:
     UI ("All UI sounds")                   press · release (Tile taps) · undo · answer (Daily check answers) · reward · reply
     Notifications ("All alarms and notifications" + "All notifications" + "All notification sounds") missed · check
   barout has its theme files but no trigger (so no switch); only test() plays it.
   This file also reads the notification and vibration switches; outputs(cfg, kind) says what an alert does.
   press() finger lands on a tile · release() finger lifts and the tap counts · ring(kind) waits for the audio · test(kind) ignores the switches
   Loudness is baked into the files; GAIN is the level used while choosing the sounds.
   A new theme file for a tone kind: put <theme>_<kind>.wav into assets/sounds, add the kind to EXTRA below and the file to sw.js. */
(function (root) {
  'use strict';
  const GAIN = .8, TONE = .08, TAKES = { felt: { press: 8, release: 8, undo: 4 }, chalk: { press: 8, release: 8, undo: 1 }, riso: { press: 8, release: 8, undo: 4 } };
  const FILED = ['barout', 'missed', 'reply'];             // one file per theme
  const EXTRA = { felt: [], chalk: [], riso: [] };         // tone kinds that have a theme file by now
  // notes [Hz, start s, length s], wave: heard while a theme has no file for the kind
  const TONES = {
    answer: [[[590, 0, .08], [790, .09, .1]], 'sine'],
    reward: [[[523, 0, .1], [659, .09, .1], [784, .18, .22]], 'triangle'],
    check: [[[622, 0, .14], [466, .16, .2]], 'triangle']
  };
  const NOTES = ['missed', 'check'];
  const NOTE_DEF = { missed: [false, true, true], check: [true, false, true] };   // [banner, sound, vibration]
  const DEF = { al_all: true, notif: true, snd_ui_all: true, snd_tap: true, snd_undo: false, snd_check: true, snd_reward: true, snd_reply: true, snd_note_all: true,
    nt_vib_all: true, vib_tap: true };
  NOTES.forEach(n => { DEF['nt_' + n + '_banner'] = NOTE_DEF[n][0]; DEF['nt_' + n + '_sound'] = NOTE_DEF[n][1]; DEF['nt_' + n + '_vib'] = NOTE_DEF[n][2]; });
  const OWN = { press: 'snd_tap', release: 'snd_tap', undo: 'snd_undo', reply: 'snd_reply', answer: 'snd_check', reward: 'snd_reward',
    missed: 'nt_missed_sound', check: 'nt_check_sound' };
  const KINDS = Object.keys(OWN);
  const bool = v => v !== false && v !== 'false' && v !== 0 && v !== '0';

  /* The saved switches → { key: true | false }. A key that was never saved takes over the choice saved under the old keys
     (read each time, nothing is written: a choice made on another device is never overwritten). */
  function read(get) {
    const raw = k => { const v = get(k, undefined); return v === null ? undefined : v; };
    const old = {};
    if (raw('snd_alert') !== undefined && !bool(raw('snd_alert'))) old.nt_missed_sound = old.snd_reply = false;
    if (raw('vibrate') !== undefined) old.nt_vib_all = old.vib_tap = bool(raw('vibrate'));   // v0.14: the old one switch
    ['check'].forEach(n => {
      const on = raw('al_' + n + '_on'), type = raw('al_' + n + '_type');
      let banner, sound;
      if (on !== undefined && !bool(on)) banner = sound = false;
      else if (type === 'banner') { banner = true; sound = false; }
      else if (type === 'sound' || type === 'alarm') banner = sound = true;
      else return;
      old['nt_' + n + '_banner'] = banner; old['nt_' + n + '_sound'] = sound;
    });
    const out = {};
    Object.keys(DEF).forEach(k => { const v = raw(k); out[k] = v !== undefined ? bool(v) : k in old ? old[k] : DEF[k]; });
    return out;
  }

  // the files sit next to this script, whichever page includes it
  const me = root.document && root.document.currentScript && root.document.currentScript.src;
  const S = Object.assign({ theme: 'felt', base: me ? me.replace(/sounds\.js.*$/, 'assets/sounds/') : 'assets/sounds/' }, DEF), buf = {}, last = {};
  let ctx = null, out = null;
  /* What one alert ('missed' | 'check') does with these switches. The three are independent of each other. */
  function outputs(cfg, kind) {
    const all = bool(cfg.al_all) && bool(cfg.notif), own = what => bool(cfg['nt_' + kind + '_' + what]);
    return { banner: all && own('banner'), sound: all && bool(cfg.snd_note_all) && own('sound'), vib: all && bool(cfg.nt_vib_all) && own('vib') };
  }
  const on = kind => !!OWN[kind] && (NOTES.includes(kind) ? outputs(S, kind).sound : S[OWN[kind]] && S.snd_ui_all);
  // the files of one kind in a theme; [] = it is a tone
  const files = (th, k) => (TAKES[th][k] ? Array.from({ length: TAKES[th][k] }, (_, i) => `${th}_${k}_${i + 1}`)
    : FILED.includes(k) || EXTRA[th].includes(k) ? [`${th}_${k}`] : []);
  const names = th => KINDS.filter(on).reduce((a, k) => a.concat(files(th, k)), []);   // only files of switched-on kinds load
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
  function tone(kind, delay) {
    if (!ctx || ctx.state !== 'running' || !TONES[kind]) return false;
    const [notes, wave] = TONES[kind], t0 = ctx.currentTime + .02 + (delay || 0);
    notes.forEach(([f, at, len]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = wave; o.frequency.value = f;
      g.gain.setValueAtTime(.0001, t0 + at);
      g.gain.exponentialRampToValueAtTime(TONE, t0 + at + .012);
      g.gain.exponentialRampToValueAtTime(.0001, t0 + at + len);
      o.connect(g); g.connect(ctx.destination);
      o.start(t0 + at); o.stop(t0 + at + len + .02);
    });
    return kind;
  }
  function sound(kind, delay) {                        // no switch check
    const list = files(S.theme, kind);
    if (!list.length) return tone(kind, delay);
    const takes = TAKES[S.theme][kind], key = S.theme + kind;
    if (!takes) return fire(list[0], false, delay);
    let k = Math.floor(Math.random() * takes); if (takes > 1 && k === last[key]) k = (k + 1 + Math.floor(Math.random() * (takes - 1))) % takes; last[key] = k;
    return fire(list[k], true, delay);
  }
  const play = (kind, delay) => on(kind) && sound(kind, delay);
  // plays as soon as the audio is awake and the files are there, at most `ms` later; never after that
  function soon(kind, ms, force) {
    if (!(force || on(kind)) || !wake()) return false;
    const until = Date.now() + ms, need = files(S.theme, kind);
    need.forEach(load);
    const go = () => {
      if (ctx.state === 'running' && need.every(n => buf[n] && buf[n].ready)) { sound(kind); if (kind === 'press') setTimeout(() => sound('release'), 95); return; }
      if (Date.now() < until) setTimeout(go, 50);
    };
    if (kind === 'press') files(S.theme, 'release').forEach(n => { need.push(n); load(n); });
    go(); return true;
  }
  function configure(o) {
    Object.keys(o || {}).forEach(k => { if (k === 'theme' || k === 'base') S[k] = o[k]; else if (k in DEF) S[k] = bool(o[k]); });
    if (!TAKES[S.theme]) S.theme = 'felt';
    if (ctx) names(S.theme).forEach(load);
  }
  if (root.document) ['pointerdown', 'pointerup', 'keydown'].forEach(e => root.document.addEventListener(e, () => {
    if (!ctx || ctx.state !== 'running') wake();
    // the app frame plays the notification sounds: a touch inside a screen wakes its player too
    try { if (root.parent && root.parent !== root && root.parent.TBSounds) root.parent.TBSounds.wake(); } catch (err) { /* not our page */ }
  }, true));
  const api = {
    DEF, KINDS, NOTES, read, outputs, configure, wake, on,
    use(get, base) { const t = get('theme', 'felt'); configure(Object.assign({ theme: t, base: base || S.base }, read(get))); },
    press: () => play('press'), release: () => play('release'), undo: () => play('undo'),
    missed: () => play('missed'), reply: () => play('reply', .12),
    answer: () => soon('answer', 800), reward: () => soon('reward', 1500),
    check: () => play('check'),
    ring: kind => soon(kind, 3000),
    test: kind => soon(kind === 'tap' ? 'press' : kind, 3000, true),
    state: () => ({ ...S, audio: ctx ? ctx.state : 'none', loaded: names(S.theme).filter(n => buf[n] && buf[n].ready).length, of: names(S.theme).length })
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TBSounds = api;
})(typeof self !== 'undefined' ? self : this);
