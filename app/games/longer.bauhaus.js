/* What took longer?, design B: Bauhaus poster. Both activities ride up on towers of basic shapes; the longer one keeps climbing. */
TBG.ART.longer_b = (g, W) => {
  'use strict';
  const { path, rr, dot, line } = TBG.kit(g), R = TBG.rnd, K = '#161412', RED = '#d8321f', BLU = '#1f4e9e', YEL = '#f2b41b', BG = '#efe6d3', B = 38;
  const block = (x, y, i) => { const a = [RED, BLU, YEL, K][Math.floor(R(i) * 4)], b = [YEL, BG, K, RED][Math.floor(R(i) * 4)], s = B, h = s * 1.0; rr(x, y, s, h, 0, a); [() => path(b, () => { g.moveTo(x, y + h); g.arc(x, y + h, s, -1.5708, 0); }), () => dot(x + s / 2, y + h / 2, s * .34, b), () => path(b, () => { g.moveTo(x, y + h); g.lineTo(x + s, y + h); g.lineTo(x + s, y); }), () => path(b, () => g.arc(x + s / 2, y + h, s / 2, 3.1416, 0)), () => [0, 1, 2].forEach(k => rr(x, y + 5 + k * 12, s, 5, 0, b)), () => path(b, () => { g.moveTo(x + s, y); g.arc(x + s, y, s, 1.5708, 3.1416); })][Math.floor(R(i + 40) * 6)](); };
  const text = (s, x, y, z, c, w = 800, al = 'left') => { g.font = `${w} ${z}px Jost, sans-serif`; g.textAlign = al; g.fillStyle = c; g.fillText(s, x, y); };
  return v => {
    const { H, T } = v, base = H - 74, max = base - 178; g.fillStyle = BG; g.fillRect(0, 0, W, H);
    // poster: one big circle, bars and a quarter ring
    dot(180, H * .4, 128, v.s > .75 && v.right ? YEL : '#e4d6ba'); g.save(); g.translate(180, H * .4); g.rotate(-.785 + (v.s > 0 ? Math.sin(Math.min(1, v.s) * 3.14) * .1 : 0)); [[-250, -16, 500, 7], [-250, 0, 500, 3], [-250, 12, 500, 14]].forEach(([a, b, c, d]) => rr(a, b, c, d, 0, '#d9c9a8')); g.restore(); g.strokeStyle = '#d9c9a8'; g.lineWidth = 22; g.beginPath(); g.arc(W, base, 108, 3.1416, 4.7124); g.stroke(); rr(0, base, W, H, 0, K); 
    [0, 1].forEach(i => { const p = v.pair[i], x = i ? 218 : 66, share = p ? v.share[i] : .6 + i * .3, up = v.pair.length ? 24 + Math.min(v.s / .92 * 1, share) * max * (v.s > 0 ? 1 : 0) : 60 + i * 60;
      g.save(); g.beginPath(); g.rect(x, base - up, B * 2, up); g.clip(); for (let r = 0; r * B < up + B; r++) [0, 1].forEach(c => block(x + c * B, base - up + r * B, i * 100 + r * 2 + c + (p ? p.name.length * 7 : 0))); g.restore(); rr(x - 8, base - up - 6, B * 2 + 16, 6, 0, K);
      if (!p) return; const y = base - up - 6; if (v.pick === i) rr(x - 7, y - 90, 90, 90, 0, RED); if (p.img.complete && p.img.naturalWidth) g.drawImage(p.img, x - 2, y - 85, 80, 80);
      const cx = i ? 270 : 90; g.font = '800 21px Jost, sans-serif'; const z = Math.min(21, 21 * 164 / g.measureText(p.name.toLowerCase()).width); text(p.name.toLowerCase(), cx, base + 29, z, BG, 800, 'center'); if (v.s > .92) text(p.time, cx, base + 57, 23, v.win === i ? YEL : '#b9ad97', 800, 'center'); }); rr(178, base, 4, H, 0, BG);
  };
};
