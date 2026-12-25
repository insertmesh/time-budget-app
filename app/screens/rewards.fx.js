/* Time Budget – skins + FX for Checkout and Rewards (step 04h3, 2026-11-26). Copied from mockup\02d_rewards\rewards.html v3
   (approved FX timings: 1 points fly, 2 day piece, 3 week complete, 4 theme unlock, 5 new badge; tap anywhere skips).
   Browser only: window.TBFX. Call TBFX.init(phoneEl, pageEl) once. */
(function (root) {
  'use strict';
  const ICON = {
    felt: '<svg viewBox="0 0 26 26"><rect x="5" y="3" width="16" height="4" rx="1.5" fill="#8A5A2B"/><rect x="5" y="19" width="16" height="4" rx="1.5" fill="#8A5A2B"/><rect x="7" y="7" width="12" height="12" fill="#C9572F"/><path d="M7 10h12M7 13h12M7 16h12" stroke="#E98A5F" stroke-width="1.2"/></svg>',
    lino: '<svg viewBox="0 0 26 26"><rect x="4" y="9" width="18" height="13" rx="1" fill="#1F1F1F"/><rect x="9" y="3" width="8" height="7" rx="1" fill="#8A5A2B"/><path d="M8 13l3 3 3-4 4 5" stroke="#B3261E" stroke-width="2" fill="none"/></svg>',
    chalk: '<svg viewBox="0 0 26 26"><rect x="3" y="10" width="20" height="7" rx="3" fill="#F3EFE0" transform="rotate(-25 13 13)"/><rect x="3" y="10" width="6" height="7" rx="3" fill="#F3D98B" transform="rotate(-25 13 13)"/></svg>',
    riso: '<svg viewBox="0 0 26 26"><path d="M11 3c4 6 8 9 8 13a7 7 0 0 1-14 0c0-4 4-7 6-13z" fill="#1C8C86" opacity=".8" transform="translate(2 1)"/><path d="M11 3c4 6 8 9 8 13a7 7 0 0 1-14 0c0-4 4-7 6-13z" fill="#E23E7F" opacity=".85"/></svg>',
    neutral: '<svg viewBox="0 0 26 26"><path d="M13 2l3.3 6.9 7.5 1-5.5 5.2 1.4 7.5L13 19l-6.7 3.6 1.4-7.5L2.2 9.9l7.5-1z" fill="#3D6B5E"/></svg>'
  };
  const SKINS = {
    felt:    { pts: 'stitches', coll: 'quilt',       piece: 'patch',  verb: 'Sew',      week: 'Week quilted!',     month: 'Month quilt',  conf: 'scrap',  cols: ['#C9572F', '#E0A25A', '#C77FA3', '#4FA3A0', '#9C88CC', '#7E9BB6'] },
    lino:    { pts: 'prints',   coll: 'print sheet', piece: 'print',  verb: 'Print',    week: 'Week printed!',     month: 'Month sheet',  conf: 'square', cols: ['#1F1F1F', '#B3261E', '#1F1F1F', '#C9A98A'] },
    chalk:   { pts: 'chalk marks', coll: 'board',    piece: 'mark',   verb: 'Chalk up', week: 'Week chalked up!',  month: 'Full board',   conf: 'dust',   cols: ['#F3EFE0', '#F3D98B', '#F2B5C7', '#A9D8C8'] },
    riso:    { pts: 'inks',     coll: 'poster',      piece: 'print',  verb: 'Print',    week: 'Week pressed!',     month: 'Month poster', conf: 'dot',    cols: ['#E23E7F', '#1C8C86', '#F2C230', '#4E61B5'] },
    neutral: { pts: 'points',   coll: 'calendar',    piece: 'square', verb: 'Add',      week: 'Week complete!',    month: 'Month complete', conf: 'paper', cols: ['#3D6B5E', '#E0A25A', '#C77FA3', '#9C88CC', '#4FA3A0', '#D88A72'] }
  };
  const REDUCE = root.matchMedia ? root.matchMedia('(prefers-reduced-motion: reduce)').matches : false;
  let phone = null, page = null, skin = 'felt', skipping = false, fxRunning = 0;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // skin = the theme in use (setting `theme`, only if owned) or "neutral" when setting `plain` is on
  function pickSkin(TBData) {
    if (TBData.setting('plain', false)) return 'neutral';
    const t = TBData.setting('theme', 'felt');
    const free = (root.TBDefaults && root.TBDefaults.freeThemes ? root.TBDefaults.freeThemes() : []);   // v0.10 r2 (F-013): themes free while testing count as owned, so "in use" follows the pick
    const unlocks = root.TBRewardStore && root.TBRewardStore.test ? root.TBRewardStore : TBData;   // v0.13.003 F-132
    return t === 'felt' || (SKINS[t] && (free.includes(t) || unlocks.get('reward_unlock', 'theme_' + t))) ? t : 'felt';
  }
  const S = () => SKINS[skin];
  const ico = (cls = 'ico') => `<span class="${cls}">${ICON[skin]}</span>`;
  const mini = () => ico('ico mini');

  const wait = ms => new Promise(r => skipping || REDUCE ? r() : setTimeout(r, ms));
  function anim(el, kf, opt) { const a = el.animate(kf, Object.assign({ fill: 'forwards' }, opt)); if (skipping || REDUCE) a.finish(); return a.finished.catch(() => {}); }
  async function runFX(fn) { fxRunning++; try { await fn(); } finally { fxRunning--; if (!fxRunning) skipping = false; } }
  function posIn(el) { const p = phone.getBoundingClientRect(), r = el.getBoundingClientRect(); return { x: r.left - p.left + r.width / 2, y: r.top - p.top + r.height / 2, w: r.width, h: r.height }; }
  function confettiAt(x, y, n = 36) {
    if (REDUCE) return;
    const sk = S();
    for (let i = 0; i < n; i++) {
      const c = document.createElement('div'); c.className = 'conf';
      const col = sk.cols[i % sk.cols.length], size = sk.conf === 'dust' ? 4 + Math.random() * 4 : sk.conf === 'dot' ? 6 + Math.random() * 5 : 8;
      Object.assign(c.style, { left: x + 'px', top: y + 'px', width: size + 'px', height: (sk.conf === 'paper' || sk.conf === 'square' ? size * 1.4 : size) + 'px', background: col,
        borderRadius: sk.conf === 'dust' || sk.conf === 'dot' ? '50%' : sk.conf === 'scrap' ? '40% 60% 30% 70%' : sk.conf === 'square' ? '0' : '2px',
        opacity: sk.conf === 'dust' ? .8 : 1, boxShadow: sk.conf === 'dot' ? '1px 1px 0 rgba(0,0,0,.15)' : 'none' });
      phone.appendChild(c);
      const a = Math.random() * Math.PI * 2, d = 70 + Math.random() * 120;
      c.animate([{ transform: 'translate(-50%,-50%)', opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d + 70}px)) rotate(${Math.random() * 720 - 360}deg)`, opacity: 0 }],
        { duration: 1400, easing: 'cubic-bezier(.2,.6,.4,1)', fill: 'forwards' }).finished.then(() => c.remove()).catch(() => c.remove());
    }
  }
  // FX 1: points fly from the stamp to the wallet; the wallet counts from `start` to `start + gain`
  async function fxFly(from, start, gain) {
    const st = from || page.querySelector('.stamp'), wl = page.querySelector('.wallet'); if (!st || !wl || gain <= 0) return;
    const nEl = wl.querySelector('.n'), N = 8;
    await wait(450);
    const a = posIn(st), b = posIn(wl.querySelector('.ico'));
    const flights = [];
    for (let i = 0; i < N; i++) {
      const f = document.createElement('div'); f.className = 'fly'; f.innerHTML = ICON[skin];
      f.style.left = (a.x - 10 + (i - N / 2) * 6) + 'px'; f.style.top = (a.y - 10) + 'px'; f.style.opacity = 0;
      phone.appendChild(f);
      const dx = b.x - a.x - (i - N / 2) * 6, dy = b.y - a.y, bend = -60 - i * 6;
      flights.push(wait(i * 60).then(() => anim(f, [
        { transform: 'translate(0,0) scale(.4)', opacity: 0 },
        { transform: `translate(${dx * .15}px, -24px) scale(1.1)`, opacity: 1, offset: .15 },
        { transform: `translate(${dx * .55 + bend}px, ${dy * .5}px) scale(1)`, opacity: 1, offset: .6 },
        { transform: `translate(${dx}px, ${dy}px) scale(.6)`, opacity: .9 }], { duration: 500, easing: 'cubic-bezier(.45,0,.55,1)' }).then(() => {
          f.remove(); nEl.textContent = start + Math.round(gain * (i + 1) / N);
          anim(wl, [{ transform: 'scale(1)' }, { transform: 'scale(1.15)' }, { transform: 'scale(1)' }], { duration: 150, fill: 'none' });
        })));
    }
    await Promise.all(flights);
    nEl.textContent = start + gain;
  }
  // FX 2: today's piece drops in, edge line draws, sparkle
  async function fxPiece(el) {
    if (!el) return;
    el.style.opacity = 0; await wait(200); el.style.opacity = '';
    await anim(el, [{ transform: 'scale(1.4)', opacity: 0 }, { transform: 'scale(.94)', opacity: 1, offset: .7 }, { transform: 'scale(1)', opacity: 1 }], { duration: 300, easing: 'ease-out' });
    const path = el.querySelector('.edge .draw');
    if (path) await anim(path, [{ strokeDashoffset: 100 }, { strokeDashoffset: 0 }], { duration: 600, easing: 'linear' }); else await wait(600);
    const p = posIn(el), sp = document.createElement('div'); sp.className = 'sparkle'; sp.textContent = '✦';
    sp.style.left = (p.x + p.w / 2 - 4) + 'px'; sp.style.top = (p.y - p.h / 2 + 4) + 'px'; phone.appendChild(sp);
    await anim(sp, [{ transform: 'translate(-50%,-50%) scale(0) rotate(0)' }, { transform: 'translate(-50%,-50%) scale(1.3) rotate(90deg)', offset: .5 }, { transform: 'translate(-50%,-50%) scale(0) rotate(180deg)' }], { duration: 300 });
    sp.remove();
  }
  // FX 3: week complete: wave, ribbon, confetti
  async function fxWeek(bonus) {
    const ps = [...page.querySelectorAll('.week .patch')]; if (!ps.length) return;
    await Promise.all(ps.map((p, i) => wait(i * 70).then(() => anim(p, [{ transform: 'translateY(0)' }, { transform: 'translateY(-6px)', offset: .4 }, { transform: 'translateY(0)' }], { duration: 260, easing: 'ease-in-out', fill: 'none' }))));
    const wk = page.querySelector('.week'), r = posIn(wk);
    const rb = document.createElement('div'); rb.className = 'ribbon'; rb.innerHTML = `${S().week} +${bonus} ${mini()}`;
    rb.style.top = (r.y - 20) + 'px'; phone.appendChild(rb);
    await anim(rb, [{ transform: 'translateX(-105%)' }, { transform: 'translateX(4%)', offset: .8 }, { transform: 'translateX(0)' }], { duration: 300, easing: 'ease-out' });
    confettiAt(r.x, r.y, 30);
    await wait(800);
    await anim(rb, [{ opacity: 1 }, { opacity: 0 }], { duration: 300 }); rb.remove();
  }
  // FX 5: new badge spins in + shine
  async function fxBadge(icon, name, sub) {
    const nb = document.createElement('div'); nb.className = 'newbadge';
    nb.innerHTML = `<div class="badge">${icon}<i class="shine"></i></div><div><b>New badge: ${esc(name)}</b><div class="small muted">${esc(sub)}</div></div>`;
    phone.appendChild(nb);
    await anim(nb, [{ transform: 'translateY(20px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 160, easing: 'ease-out' });
    await anim(nb.querySelector('.badge'), [{ transform: 'rotate(0) scale(0)' }, { transform: 'rotate(330deg) scale(1.15)', offset: .75 }, { transform: 'rotate(360deg) scale(1)' }], { duration: 500, easing: 'ease-out' });
    await anim(nb.querySelector('.shine'), [{ transform: 'translateX(-120%)' }, { transform: 'translateX(120%)' }], { duration: 400, easing: 'ease-in-out' });
    await wait(1600);
    await anim(nb, [{ opacity: 1 }, { opacity: 0 }], { duration: 250 }); nb.remove();
  }
  // FX 4: theme unlock
  async function fxUnlock(card) {
    if (!card) return;
    await anim(card, [{ transform: 'translateX(0)' }, { transform: 'translateX(-4px) rotate(-1deg)' }, { transform: 'translateX(4px) rotate(1deg)' }, { transform: 'translateX(0)' }], { duration: 80, iterations: 2, fill: 'none' });
    const wr = card.querySelector('.wrapper');
    if (wr) { await anim(wr, [{ transform: 'none', opacity: 1 }, { transform: 'translate(60%, -70%) rotate(35deg) scale(.6)', opacity: 0 }], { duration: 400, easing: 'cubic-bezier(.5,0,.8,.4)' }); wr.remove(); }
    const imgs = [...card.querySelectorAll('.tiles img')];
    await Promise.all(imgs.map((im, i) => wait(i * 120).then(async () => {
      await anim(im, [{ transform: 'rotateY(0)' }, { transform: 'rotateY(90deg)' }], { duration: 120, easing: 'ease-in' });
      im.style.filter = 'none';
      await anim(im, [{ transform: 'rotateY(90deg)' }, { transform: 'rotateY(0)' }], { duration: 120, easing: 'ease-out' });
    })));
    const tn = card.querySelector('[data-use]'); if (tn) { tn.hidden = false; anim(tn, [{ transform: 'scale(.6)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 200, easing: 'ease-out' }); }
  }
  // small "+1" pop where you tapped (checkout + game); text is plain or HTML from this file only
  function pop(btn, html) {
    const pr = page.getBoundingClientRect(), br = btn.getBoundingClientRect();
    const p = document.createElement('div'); p.className = 'pop'; p.innerHTML = html;
    p.style.left = (br.left - pr.left + br.width / 2) + 'px'; p.style.top = (br.top - pr.top + page.scrollTop - 6) + 'px';
    page.appendChild(p); setTimeout(() => p.remove(), 1150);
  }
  function beep(kind) {
    try {
      const ac = new (root.AudioContext || root.webkitAudioContext)(), o = ac.createOscillator(), g = ac.createGain();
      const f = { felt: [420, 'sine'], synth: [660, 'square'], chalk: [1800, 'sawtooth'], silly: [220, 'triangle'], good: [660, 'sine'], neutral: [440, 'sine'], bad: [220, 'sine'] }[kind] || [440, 'sine'];
      o.type = f[1]; o.frequency.setValueAtTime(f[0], ac.currentTime); o.frequency.exponentialRampToValueAtTime(f[0] * (kind === 'silly' ? 2.5 : kind === 'bad' ? .7 : 1.5), ac.currentTime + .12);
      g.gain.setValueAtTime(.18, ac.currentTime); g.gain.exponentialRampToValueAtTime(.001, ac.currentTime + .25);
      o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + .26);
    } catch (e) { /* no sound */ }
  }
  function init(ph, pg) {
    phone = ph; page = pg;
    phone.addEventListener('pointerdown', () => { if (fxRunning) { skipping = true; document.getAnimations().forEach(a => { try { a.finish(); } catch (e) { /* */ } }); } }, true);
  }
  // other screens: go() inside the app frame; standalone (double-click / preview) falls back to the file next door
  function goTo(key, hash) {
    if (root.parent && root.parent !== root && root.TBDefaults) { root.TBDefaults.go(key, hash); return; }
    const file = { checkin: 'checkin.html', rewards: 'rewards.html', tap: '../timer.html' }[key];
    if (file) root.location.href = file + (hash ? '#' + hash : '');
    else if (root.TBDefaults) root.TBDefaults.go(key, hash);
  }

  root.TBFX = { ICON, SKINS, REDUCE, esc, init, pickSkin, setSkin: s => { skin = SKINS[s] ? s : 'felt'; }, get skin() { return skin; }, S, ico, mini,
    wait, anim, runFX, get busy() { return fxRunning > 0; }, posIn, confettiAt, fxFly, fxPiece, fxWeek, fxBadge, fxUnlock, pop, beep, goTo };
})(typeof self !== 'undefined' ? self : this);
