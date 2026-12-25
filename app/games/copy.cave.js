/* Copy it, design A: cave painting. A torch lights the old picture; when it has burnt down you draw on the rock with charcoal. */
TBG.ART.copy_a = (() => {
  const R = TBG.rnd; let rock = null;
  const rough = (g, p, c, w, seed) => { g.fillStyle = c; for (let i = 1; i < p.length; i++) { const [a, b] = p[i - 1], [x, y] = p[i], n = Math.max(1, Math.ceil(Math.hypot(x - a, y - b) / 1.6)); for (let j = 0; j < n; j++) { const e = seed + i * 17 + j * 3.3, r = w * (.34 + R(e) * .2); g.globalAlpha = .5 + R(e + 1) * .5; g.beginPath(); g.arc(a + (x - a) * j / n + (R(e + 2) - .5) * w * .4, b + (y - b) * j / n + (R(e + 4) - .5) * w * .4, r, 0, 7); g.fill(); if (R(e + 5) > .7) g.fillRect(a + (x - a) * j / n + (R(e + 6) - .5) * w * 2, b + (y - b) * j / n + (R(e + 7) - .5) * w * 2, 1.2, 1.2); } } g.globalAlpha = 1; };
  return { ink: '#1c1310', width: 7, gone: .55,
    brush(g, s, i) { const p = s.p; rough(g, i ? [[p[i * 2 - 2], p[i * 2 - 1]], [p[i * 2], p[i * 2 + 1]]] : [[p[0], p[1]], [p[0] + 1, p[1]]], s.c, s.w, i * 5 + p[0]); },
    line(g, p, how) { const dense = []; p.forEach((q, i) => { dense.push(q); }); if (how === 'over') rough(g, dense, '#ffcf5a', 4.5, 3); else rough(g, dense, '#8f2413', 9, 1); },
    back(g, v) {
      if (!rock) rock = TBG.sprite(360, 720, (x, k) => { x.fillStyle = '#c79a66'; x.fillRect(0, 0, 360, 720); for (let i = 0; i < 90; i++) { x.globalAlpha = .16; k.path(['#8a5a30', '#e8c493', '#a87443', '#f3d9ae'][i % 4], () => { x.ellipse(R(i) * 360, R(i + 100) * 720, 24 + R(i + 200) * 70, 10 + R(i + 300) * 34, R(i + 400) * 3, 0, 7); }); } x.globalAlpha = 1; for (let i = 0; i < 2600; i++) { x.fillStyle = i % 2 ? '#6b431f55' : '#ffe9c455'; x.fillRect(R(i) * 360, R(i + 5000) * 720, 1.4, 1.4); }
        for (let i = 0; i < 9; i++) k.line('#6b431f77', 1.5, () => { let a = R(i + 20) * 360, b = R(i + 30) * 720; x.moveTo(a, b); for (let j = 0; j < 6; j++) { a += (R(i * 9 + j) - .4) * 34; b += R(i * 7 + j) * 26; x.lineTo(a, b); } });
        // hands left on the wall
        [[42, 600, -.3, 1], [318, 640, .3, -1], [330, 28, .2, 1]].forEach(([a, b, t, f]) => { x.save(); x.translate(a, b); x.rotate(t); x.scale(f * .8, .8); for (let i = 0; i < 420; i++) { const q = R(i + 60) * 6.283, d = 14 + R(i + 70) * 32; x.fillStyle = '#8f241366'; x.beginPath(); x.arc(Math.cos(q) * d, Math.sin(q) * d - 6, 1 + R(i) * 2.4, 0, 7); x.fill(); } x.fillStyle = '#cda26e'; x.beginPath(); x.ellipse(0, 6, 13, 15, 0, 0, 7); x.fill(); [[-11, -14, -.25, 19], [-3.5, -19, -.08, 22], [4.5, -18, .08, 21], [12, -12, .28, 16], [-17, 4, -.95, 14]].forEach(([m, n, r, l]) => { x.beginPath(); x.ellipse(m, n, 3.7, l * .62, r, 0, 7); x.fill(); }); x.restore(); }); });
      g.drawImage(rock, 0, 0, 360, 720); },
    front(g, v) {
      const f = 1 + Math.sin(v.T * 13) * .02 + Math.sin(v.T * 7.7) * .025, r = v.phase === 'look' ? 95 + 260 * v.left ** .7 : v.phase === 'wipe' ? (v.wipe < .5 ? 95 * (1 - v.wipe * 2) : 360 * (v.wipe - .5) * 2) : 350, cy = v.y + v.s * .5; const G = g.createRadialGradient(180, cy, r * .3 * f, 180, cy, Math.max(4, r * f)); G.addColorStop(0, '#ff9a2e00'); G.addColorStop(.55, '#5a240a55'); G.addColorStop(1, '#0d0503f2'); g.fillStyle = G; g.fillRect(0, 0, v.W, v.H); }
  };
})();
