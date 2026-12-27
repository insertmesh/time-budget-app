// The mini games (F-127): one list for the Games page and the app shell. Only these keys may be opened.
// optionsPage: true = a tap shows the game's options page with "Start" first (testing phase); false = the game starts at once, full screen.
const GAMES = [
  { key: 'switch', name: 'Switch!', group: 'earn', optionsPage: true },
  { key: 'quarters', name: 'Quarters', group: 'earn', optionsPage: true },
  { key: 'notnow', name: 'Not now!', group: 'earn', optionsPage: true },
  { key: 'longer', name: 'What took longer?', group: 'earn', optionsPage: true },
  { key: 'copy', name: 'Copy it', group: 'earn', optionsPage: true },
  { key: 'tower', name: 'Dish tower', group: 'reward', optionsPage: true },
  { key: 'jam', name: 'Jam session', group: 'reward', optionsPage: true },
  { key: 'party', name: 'Late for the party', group: 'reward', optionsPage: true },
  { key: 'road', name: 'Road trip', group: 'reward', optionsPage: true },
  { key: 'paint', name: 'Paint it', group: 'reward', optionsPage: true }
];

// F-146: the game sounds. localStorage 'tbg.sound' = { <game key>: true|false }, this device only; missing = off. Used by the game pages (sound.js) and Settings.
// TEST BUILDS: true = all games are switched on ONCE per device, at the first start (a later off, mute or "Reset all" stays). FINAL RELEASE: set to false.
const GAME_SOUNDS_ON_FOR_TESTING = true;
const TBGameSounds = (() => {
  const KEY = 'tbg.sound', ONCE = 'sam10.timeBudget.local.gameSoundsTestOn';
  const ls = () => window.localStorage;
  // one '1' or '0' per game, in the order of GAMES
  function read() { let m = {}; try { m = JSON.parse(ls().getItem(KEY)) || {}; } catch (e) { m = {}; } return GAMES.map(g => (m[g.key] === true ? '1' : '0')).join(''); }
  function write(bits) { const m = {}; GAMES.forEach((g, i) => { m[g.key] = bits[i] === '1'; }); try { ls().setItem(KEY, JSON.stringify(m)); } catch (e) { /* not kept */ } }
  const all = on => (on ? '1' : '0').repeat(GAMES.length);
  const anyOn = bits => String(bits).includes('1');
  function start(testing) { if (!testing) return; try { if (ls().getItem(ONCE)) return; write(all(true)); ls().setItem(ONCE, '1'); } catch (e) { /* no storage */ } }
  start(GAME_SOUNDS_ON_FOR_TESTING);
  return { KEY, ONCE, read, write, all, anyOn, start };
})();
