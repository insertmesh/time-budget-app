/* Tile themes for the tap screen (04l, 2026-12-01). Felt stays inside timer.html; chalk and riso come from themes.data.js
   (generated from the approved 02i prototypes). Setting key: theme = felt (default) · chalk · riso.
   Markup per tile (same as the prototypes): .art[data-art][data-theme] > (.slip for riso) > .press > .layer > .tap > .place > (.rot) > .idle > img */
(function (root) {
  'use strict';
  const DATA = (root && root.TBThemeTiles) || (typeof module !== 'undefined' && module.exports ? require('./themes.data.js').TBThemeTiles : null) || {};   // node (tests): load the data file directly
  const BASE = { chalk: 'assets/themes/chalk/', riso: 'assets/themes/riso/' };   // 256 px copies (04l, 2026-12-01; was ../mockup/02i_theme_animation/<theme>/ at 512 px)
  // app tile id → prototype folder
  const FOLDER = { a09: '01_work', a08: '02_commute', a05: '03_chores', a06: '04_food', a01: '05_family', a02: '06_friends', a04: '07_hobby', a03: '08_chill', stuck: '09_stuck', sleep: '10_sleep' };
  const DUR = 750, SPRING = 'cubic-bezier(.3,1.6,.5,1)';
  const PRESS = [{ offset: 0, transform: 'scale(1)' }, { offset: 0.1, transform: 'scale(0.95)', easing: SPRING }, { offset: 0.3, transform: 'scale(1)' }, { offset: 1, transform: 'scale(1)' }];
  // riso "misregister": the whole tile slips sideways like paper in a printer (same keys as the prototype)
  const SLIP = [0, 40, 90, 140, 190, 750].map((t, i) => ({ offset: t / DUR, transform: `translate(${[0, 1.2, -.8, .3, 0, 0][i]}%, 0%)` }));
  const pct = px => (px / 512 * 100).toFixed(2) + '%';

  const OFFERED = ['felt', 'chalk', 'riso'];
  function norm(theme) { return OFFERED.includes(theme) ? theme : 'felt'; }
  function tileOf(theme, tid) { const f = FOLDER[tid], list = DATA[theme]; return f && list ? list.find(t => t.id === f) : null; }
  function has(theme, tid) { return !!tileOf(theme, tid); }

  function inner(theme, tid) {
    const t = tileOf(theme, tid); if (!t) return '';
    const dir = BASE[theme] + t.id + '/';
    let h = `<span class="layer bgwrap">${t.navy ? '<span class="navy"></span>' : ''}<img src="${dir}background.png" alt=""></span>`;
    t.els.forEach((el, i) => {
      const [s, tx, ty] = el.p, b = el.box;
      const pvx = el.pv ? el.pv[0] : .5, pvy = el.pv ? el.pv[1] : 1;
      const ix = b[0] + pvx * (b[2] - b[0]), iy = b[1] + pvy * (b[3] - b[1]);
      const [px, py] = el.pt || [tx + s * ix, ty + s * iy];
      const rot = el.rot ? `<span class="rot" style="transform-origin:${pct(el.rot[1])} ${pct(el.rot[2])};transform:rotate(${el.rot[0]}deg)">` : '';
      h += `<span class="layer"><span class="tap" data-ti="${i}" style="transform-origin:${pct(px)} ${pct(py)}">` +
        `<span class="place" style="transform:translate(${pct(tx)}, ${pct(ty)}) scale(${s})">${rot}` +
        `<span class="idle ${el.rot ? '' : (el.idle || '')}" style="transform-origin:${pct(ix)} ${pct(iy)}"><img src="${dir}${el.f}.png" alt=""></span>` +
        `${el.rot ? '</span>' : ''}</span></span></span>`;
    });
    return h;
  }
  // the whole tile: same outer shape as the felt art() in timer.html
  function art(theme, tid) {
    const press = `<span class="press">${inner(theme, tid)}</span>`;
    return `<span class="art" data-art="${tid}" data-theme="${theme}">${theme === 'riso' ? `<span class="slip">${press}</span>` : press}</span>`;
  }
  function play(rootEl) {
    if (!rootEl) return;
    const theme = rootEl.dataset.theme, t = tileOf(theme, rootEl.dataset.art); if (!t) return;
    (rootEl._anims || []).forEach(a => a.cancel());
    const an = [];
    const go = (el, frames) => { if (el) an.push(el.animate(frames, { duration: DUR, easing: 'linear' })); };
    if (theme === 'riso') go(rootEl.querySelector('.slip'), SLIP);
    go(rootEl.querySelector('.press'), PRESS);
    t.els.forEach((el, i) => go(rootEl.querySelector(`.tap[data-ti="${i}"]`), el.track));
    rootEl._anims = an;
  }
  // CSS the theme tiles need on top of the timer's felt CSS
  const CSS = `.art .slip, .art .rot { position: absolute; inset: 0; width: 100%; height: 100%; }
.art .navy { position: absolute; left: 13.7%; top: 12.1%; width: 74.2%; height: 74.8%; border-radius: 50%; background: #1c2b4a; }`;

  const api = { OFFERED, FOLDER, norm, has, art, play, CSS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TBThemes = api;
})(typeof self !== 'undefined' ? self : this);
