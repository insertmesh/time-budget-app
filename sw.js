/* Time Budget service worker (step 04d_pwa_install, 2026-11-24).
   Keeps a copy of the app on the device so it opens without internet.
   Lives at the site root so it also covers ../mockup/ (the preview tabs).
   - Pages (HTML): try the network first (3 s), else the saved copy -> updates arrive by themselves when online.
   - Everything else (pictures, scripts, fonts): saved copy first, refreshed in the background.
   Your taps are NOT here: they stay in the browser's localStorage (key sam10.timeBudget.v1). */
const VERSION = 'tb-2027-01-02b-v0.15.004';         // change this to force every device to re-download the core files
const CACHE = VERSION;
const TILES = ['a01', 'a02', 'a03', 'a04', 'a05', 'a06', 'a08', 'a09'];
const APP_ASSETS = ['a01_e1_00001_.png','a01_e2_00001_.png','a01_e3_00001_.png','a02_e1_00001_.png','a02_e2_00001_.png','a02_e3_00001_.png',
  'a03_e1_00001_.png','a03_e2_00001_.png','a03_e3_00001_.png','a04_e1_00001_.png','a04_e2_00001_.png','a04_e3_00001_.png',
  'a05_e1_00001_.png','a05_e2_00001_.png','a05_e3_00001_.png','a06_e1_00001_.png','a06_e2_00001_.png','a06_e3_00001_.png',
  'a08_e1_00001_.png','a08_e2_00001_.png','a08_e3_00001_.png','a09_e1_00001_.png','a09_e2_00001_.png','a09_e3_00001_.png',
  'background_rgba_00001_.png','background_rgba_00002_.png','background_rgba_00003_.png',
  'stuck_background.png','stuck_person.png','stuck_question.png','stuck_yarn.png',
  'sleep_background.png','sleep_moon.png','sleep_sleeper.png','sleep_star.png'];
const CORE = [
  'app/index.html', 'app/timer.html', 'app/manifest.webmanifest',
  // real screens (04h); files that don't exist yet are skipped by the install
  'app/data/defaults.js', 'app/data/reward_store.js', 'app/data/holidays.js', 'app/data/plan_engine.js', 'app/data/missed.js', 'app/data/time24.js', 'app/data/sleep.js', 'app/screens/slider.js', 'app/screens/abar.js', 'app/screens/rewards.css', 'app/screens/rewards.fx.js', ...['categories', 'plans', 'checkin', 'rewards', 'overviews', 'settings', 'journey', 'yes_check'].flatMap(n => [`app/screens/${n}.html`, `app/screens/${n}.logic.js`]),
  'app/sync.html', 'app/data/store.js', 'app/sync/merge.js', 'app/sync/google.js', 'app/sync/engine.js', 'app/calendar/calendar.logic.js', 'app/calendar/calendar.js',   // sync (04f) + calendar (05b); Google's own sign-in script is never cached
  'app/themes.data.js', 'app/themes.js', 'app/haptics.js', 'app/data/selfcare.js', 'app/notify.js', 'app/screens/rules.html', 'app/screens/tour.html', 'app/screens/games.html', 'app/screens/games.list.js',   // 04l: themes, vibration, self care, Rules + Tour
  // mini games (F-128), test version: every file of app/games/, fonts and licence texts included
  ...['copy.beach.js', 'copy.cave.js', 'copy.js', 'fonts/COPYRIGHT.txt', 'fonts/LICENSE-amaticsc.txt', 'fonts/LICENSE-bowlbyone.txt', 'fonts/LICENSE-caesardressing.txt', 'fonts/LICENSE-chango.txt', 'fonts/LICENSE-cinzel.txt', 'fonts/LICENSE-dotgothic16.txt', 'fonts/LICENSE-figtree.txt', 'fonts/LICENSE-gochihand.txt', 'fonts/LICENSE-imfelldwpicasc.txt', 'fonts/LICENSE-jost.txt', 'fonts/LICENSE-librecaslontext.txt', 'fonts/LICENSE-limelight.txt', 'fonts/LICENSE-pacifico.txt', 'fonts/LICENSE-permanentmarker.txt', 'fonts/LICENSE-rye.txt', 'fonts/LICENSE-sharetechmono.txt', 'fonts/LICENSE-specialelite.txt', 'fonts/LICENSE-uncialantiqua.txt', 'fonts/LICENSE-vt323.txt', 'fonts/amatic-sc.woff2', 'fonts/bowlby-one.woff2', 'fonts/caesar-dressing.woff2', 'fonts/chango.woff2', 'fonts/cinzel.woff2', 'fonts/dotgothic16-symbols.woff2', 'fonts/dotgothic16.woff2', 'fonts/figtree.woff2', 'fonts/fonts.css', 'fonts/gochi-hand.woff2', 'fonts/im-fell-dw-pica-sc.woff2', 'fonts/jost.woff2', 'fonts/libre-caslon-text-italic.woff2', 'fonts/limelight.woff2', 'fonts/pacifico.woff2', 'fonts/permanent-marker.woff2', 'fonts/rye.woff2', 'fonts/share-tech-mono.woff2', 'fonts/special-elite.woff2', 'fonts/uncial-antiqua.woff2', 'fonts/vt323.woff2', 'games.css', 'index.html', 'jam.js', 'jam.monsters.js', 'jam.rack.js', 'longer.bauhaus.js', 'longer.js', 'longer.papyrus.js', 'music.js', 'notnow.garden.js', 'notnow.glass.js', 'notnow.js', 'paint.js', 'paint.museum.js', 'paint.wall.js', 'party.doodle.js', 'party.js', 'party.shadow.js', 'quarters.js', 'road.js', 'road.poster.js', 'road.xray.js', 'shared.js', 'sketch.js', 'sound.data.js', 'sound.js', 'switch.js', 'switch.lcd.js', 'switch.post.js', 'tiles/chalk_a01.webp', 'tiles/chalk_a02.webp', 'tiles/chalk_a03.webp', 'tiles/chalk_a04.webp', 'tiles/chalk_a05.webp', 'tiles/chalk_a06.webp', 'tiles/chalk_a08.webp', 'tiles/chalk_a09.webp', 'tiles/felt_a01.webp', 'tiles/felt_a02.webp', 'tiles/felt_a03.webp', 'tiles/felt_a04.webp', 'tiles/felt_a05.webp', 'tiles/felt_a06.webp', 'tiles/felt_a08.webp', 'tiles/felt_a09.webp', 'tiles/riso_a01.webp', 'tiles/riso_a02.webp', 'tiles/riso_a03.webp', 'tiles/riso_a04.webp', 'tiles/riso_a05.webp', 'tiles/riso_a06.webp', 'tiles/riso_a08.webp', 'tiles/riso_a09.webp', 'tower.china.js', 'tower.js', 'tower.pop.js'].map(f => 'app/games/' + f),
  'app/icons/icon-192.png', 'app/icons/icon-512.png', 'app/icons/icon-maskable-512.png', 'app/icons/apple-touch-icon.png',
  ...APP_ASSETS.map(f => 'app/assets/' + f),
  // sounds: per theme 8 press, 8 release, undo takes and 3 alerts (same list as TAKES in app/sounds.js)
  'app/sounds.js', ...Object.entries({ felt: 4, chalk: 1, riso: 4 }).flatMap(([th, undo]) => [['press', 8], ['release', 8], ['undo', undo]].flatMap(([k, n]) => Array.from({ length: n }, (_, i) => `${th}_${k}_${i + 1}`)).concat(['barout', 'missed', 'reply'].map(a => `${th}_${a}`))).map(n => `app/assets/sounds/${n}.wav`),
  // preview tabs (designs only) + the shared bar they load
  'mockup/02b_categories/categories.html', 'mockup/02c_overviews/overviews.html',
  'mockup/02d_rewards/rewards.html', 'mockup/02e_settings/settings.html', 'mockup/02f_content/content.html',
  'mockup/06_checkin/checkin.html', 'mockup/07_journey/journey.html', 'mockup/02q_plan_rethink/plans.html', 'mockup/02q_plan_rethink/tiles_02a.js',
  'mockup/_shared/nav.js', 'mockup/_shared/nav.css',
  // tile art used by the tab bar's running tile
  ...TILES.flatMap(t => [1, 2, 3].map(e => `mockup/v6/assets/${t}_e${e}_00001_.png`)),
  ...[1, 2, 3].map(n => `mockup/v6/assets/background_rgba_0000${n}_.png`)
];
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
  // one missing file must not block the install, so add them one by one
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(CORE.map(p => c.add(new Request(p, { cache: 'reload' })).catch(() => null))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('tb-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

function keep(req, res) {
  if (res && (res.ok || res.type === 'opaque')) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
  return res;
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const same = url.origin === self.location.origin;
  if (!same && !FONT_HOSTS.includes(url.hostname)) return;

  if (req.mode === 'navigate' || req.destination === 'document' || req.destination === 'iframe') {
    // network first, 3 s limit, then the saved copy (ignore ?fast / #hash so test links still open offline)
    e.respondWith(new Promise(resolve => {
      let done = false;
      const fallback = () => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('app/index.html'));
      const timer = setTimeout(() => { fallback().then(r => { if (r && !done) { done = true; resolve(r); } }); }, 3000);
      fetch(req).then(res => { keep(req, res); clearTimeout(timer); if (!done) { done = true; resolve(res); } })
        .catch(() => { clearTimeout(timer); fallback().then(r => { if (!done) { done = true; resolve(r || Response.error()); } }); });
    }));
    return;
  }

  // saved copy first, refresh in the background
  e.respondWith(caches.match(req).then(hit => {
    const net = fetch(req).then(res => keep(req, res)).catch(() => hit);
    return hit || net;
  }));
});
