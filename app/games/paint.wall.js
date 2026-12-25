/* Paint it, design B: a wall at night. Spray cans with soft edges, speckles and drips. */
TBG.ART.paint_b = (() => {
  const R = TBG.rnd; let bricks = null;
  const brush = (g, s, i) => {
    const p = s.p, x = p[i * 2], y = p[i * 2 + 1], a = i ? p[i * 2 - 2] : x, b = i ? p[i * 2 - 1] : y, n = Math.max(1, Math.ceil(Math.hypot(x - a, y - b) / Math.max(2, s.w * .22))), r = s.w * .62; g.fillStyle = s.c;
    for (let j = 1; j <= n; j++) { const X = a + (x - a) * j / n, Y = b + (y - b) * j / n; g.globalAlpha = .55; g.beginPath(); g.arc(X, Y, r * .72, 0, 7); g.fill(); g.globalAlpha = .22; g.beginPath(); g.arc(X, Y, r, 0, 7); g.fill(); g.globalAlpha = .6; for (let q = 0; q < 5; q++) { const e = i * 31 + j * 7 + q, t = R(e) * 6.283, d = r * (.8 + R(e + 3) ** 2 * 1.3); g.fillRect(X + Math.cos(t) * d, Y + Math.sin(t) * d, 1.1, 1.1); } }
    if (R(i * 3.7 + s.p[0]) > .93 && s.w > 6) { const l = 10 + R(i + s.p[1]) * 34; g.globalAlpha = .85; g.beginPath(); g.roundRect(x - 1.3, y, 2.6, l, 1.3); g.fill(); g.beginPath(); g.arc(x, y + l, 2.2, 0, 7); g.fill(); } g.globalAlpha = 1;
  };
  const brick = () => bricks || (bricks = TBG.sprite(360, 720, x => { x.fillStyle = '#2b2430'; x.fillRect(0, 0, 360, 720); for (let r = 0; r < 45; r++) for (let c = -1; c < 10; c++) { const q = r * 11 + c, m = Math.round(R(q) * 20); x.fillStyle = `rgb(${88 + m},${52 + m * .7},${62 + m * .6})`; x.beginPath(); x.roundRect(c * 40 + r % 2 * 20 + 1.2, r * 16 + 1.2, 37.6, 13.6, 1.5); x.fill(); x.fillStyle = '#ffffff10'; x.fillRect(c * 40 + r % 2 * 20 + 2, r * 16 + 1.6, 36, 1.6); } }));
  return { colours: ['#ff2f6d', '#ffe600', '#ff7a1a', '#18c8ff', '#4dff5c', '#ffffff', '#141019', '#a44dff'], brush,
    paper(g, s) { g.drawImage(brick(), 0, 0, 800, 800, 0, 0, s, s); g.fillStyle = '#d9d2de'; g.globalAlpha = .2; g.fillRect(0, 0, s, s); g.globalAlpha = 1; },
    room(g, v) {
      g.drawImage(brick(), 0, 0, 360, 720); g.fillStyle = '#120a1e99'; g.fillRect(0, 0, v.W, v.H); const L = g.createRadialGradient(180, 20, 20, 180, 190, 330); L.addColorStop(0, '#ffd98a88'); L.addColorStop(.5, '#ffb04a2e'); L.addColorStop(1, '#ffb04a00'); g.fillStyle = L; g.fillRect(0, 0, v.W, v.H);
      g.fillStyle = '#17141c'; g.fillRect(0, v.H - 128, v.W, 128); g.fillStyle = '#3a3542'; g.fillRect(0, v.H - 128, v.W, 10); for (let i = 0; i < 9; i++) { g.fillStyle = '#17141c'; g.fillRect(i * 45 - 1, v.H - 128, 2, 10); } },
    front(g, v) { g.strokeStyle = '#f2ecf5'; g.lineWidth = 5; g.lineCap = 'butt'; [[0, 0, 1, 1], [1, 0, -1, 1], [0, 1, 1, -1], [1, 1, -1, -1]].forEach(([a, b, c, d]) => { const x = v.x + a * v.s, y = v.y + b * v.s; g.beginPath(); g.moveTo(x + c * 26, y); g.lineTo(x, y); g.lineTo(x, y + d * 26); g.stroke(); }); } };
})();
