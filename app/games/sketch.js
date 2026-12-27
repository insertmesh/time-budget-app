/* Drawing part shared by Paint it and Copy it: line originals, judging a copy, and a sketch layer.
   A stroke = { c: colour, w: width, p: [x, y, x, y, ...] }. Pictures are kept as strokes: small, and they can be replayed. */
(root => {
  'use strict';
  const arc = (x, y, rx, ry = rx, a = 0, b = 360) => { const o = [], n = Math.max(6, Math.ceil(Math.abs(b - a) / 12)); for (let i = 0; i <= n; i++) { const t = (a + (b - a) * i / n) * Math.PI / 180; o.push([x + Math.cos(t) * rx, y + Math.sin(t) * ry]); } return o; };
  const L = (...n) => { const o = []; for (let i = 0; i < n.length; i += 2) o.push([n[i], n[i + 1]]); return o; };
  const wave = (x, y, h) => Array.from({ length: 13 }, (_, i) => [x + Math.sin(i / 12 * 6.283) * 4, y - i / 12 * h]);
  // originals in a 100 x 100 field; first number = level: 1 = 1-2 lines, 2 = 2-3, 3 = 4-6, 4 = 7-9, 5 = 10 or more
  const ORIG = {
    heart: [1, arc(29, 35, 21, 21, 150, 360).concat(arc(71, 35, 21, 21, 180, 390), L(50, 90, 10.8, 45.5))],
    moon: [1, arc(46, 50, 40, 40, -62, -298).concat(arc(68, 50, 34, 36, 262, 98).reverse())],
    drop: [1, L(50, 8, 27, 47).concat(arc(50, 62, 28, 28, 213, -33), L(50, 8))],
    star: [1, Array.from({ length: 11 }, (_, i) => { const a = i * .62832 - 1.5708, r = i % 2 ? 18 : 44; return [50 + Math.cos(a) * r, 52 + Math.sin(a) * r]; })],
    balloon: [1, arc(50, 36, 27, 31), [[50, 67], [53, 74], [47, 82], [51, 90], [49, 97]]],
    leaf: [1, arc(20, 78, 62, 66, -90, 0).map(p => [p[0], p[1]]).concat(arc(82, 12, 62, 66, 90, 180)), L(8, 90, 70, 28)],
    cup: [2, L(18, 30, 24, 84, 64, 84, 70, 30, 18, 30), arc(70, 53, 15, 15, -80, 95)],
    house: [2, L(20, 90, 20, 45, 80, 45, 80, 90, 20, 90), L(10, 48, 50, 12, 90, 48)],
    fish: [2, arc(42, 50, 32, 21), L(72, 50, 94, 30, 94, 70, 72, 50), arc(25, 44, 3)],
    boat: [2, L(10, 66, 90, 66, 74, 88, 26, 88, 10, 66), L(50, 66, 50, 10, 82, 56, 50, 56)],
    mushroom: [2, arc(50, 48, 38, 34, 180, 360), L(12, 48, 88, 48), L(38, 48, 35, 88, 65, 88, 62, 48)],
    umbrella: [3, arc(50, 48, 42, 36, 180, 360), arc(22, 48, 14, 8, 180, 360), arc(50, 48, 14, 8, 180, 360), arc(78, 48, 14, 8, 180, 360), L(50, 40, 50, 84), arc(42, 84, 8, 8, 0, 180)],
    snail: [3, arc(56, 46, 28), arc(56, 48, 15), arc(56, 50, 4), L(88, 78, 20, 78, 12, 62, 16, 46, 26, 50, 32, 62), L(16, 46, 8, 30), L(24, 48, 24, 30)],
    car: [3, L(6, 70, 6, 52, 24, 48, 36, 28, 66, 28, 78, 48, 94, 54, 94, 70, 6, 70), arc(27, 72, 10), arc(74, 72, 10), L(52, 28, 52, 70), L(24, 48, 78, 48)],
    flower: [3, arc(50, 32, 9), arc(50, 32, 26, 24), L(50, 56, 50, 94), arc(36, 78, 14, 7, 0, 360), arc(64, 70, 14, 7, 0, 360)],
    teacup: [3, L(20, 40, 28, 74, 60, 74, 68, 40, 20, 40), arc(68, 54, 11, 11, -80, 95), arc(44, 82, 38, 6), wave(34, 32, 20), wave(54, 32, 20)],
    cat: [5, arc(50, 52, 32, 28), L(22, 38, 20, 10, 42, 26), L(58, 26, 80, 10, 78, 38), arc(38, 48, 4), arc(62, 48, 4), L(46, 58, 54, 58, 50, 63, 46, 58), L(24, 60, 4, 56), L(24, 66, 4, 70), L(76, 60, 96, 56), L(76, 66, 96, 70)],
    guitar: [4, arc(32, 70, 22, 20), arc(48, 54, 14, 13), arc(38, 64, 6), L(54, 42, 82, 14), L(60, 48, 88, 20), L(82, 14, 90, 6, 96, 12, 88, 20), L(22, 72, 32, 82)],
    bicycle: [4, arc(22, 66, 18), arc(78, 66, 18), L(22, 66, 38, 34, 66, 34, 50, 66, 22, 66), L(38, 34, 50, 66), L(78, 66, 64, 24, 76, 20), L(30, 30, 46, 30), arc(50, 66, 6)],
    owl: [4, arc(50, 54, 32, 38), arc(38, 42, 11), arc(62, 42, 11), L(45, 52, 55, 52, 50, 61, 45, 52), L(26, 32, 22, 10, 42, 18), L(74, 32, 78, 10, 58, 18), arc(50, 82, 17, 14, 200, 340), L(24, 94, 76, 94)],
    train: [4, L(10, 74, 10, 24, 40, 24, 40, 74, 10, 74), L(40, 46, 86, 46, 86, 74, 40, 74), L(18, 34, 32, 34, 32, 50, 18, 50, 18, 34), L(68, 46, 66, 28, 80, 28, 78, 46), arc(24, 82, 9), arc(50, 82, 9), arc(76, 82, 9), L(86, 62, 97, 76, 86, 76)],
    rocket: [4, [[50, 6], [36, 24], [34, 46], [36, 70], [64, 70], [66, 46], [64, 24], [50, 6]], arc(50, 38, 8), L(35, 50, 18, 72, 36, 70), L(65, 50, 82, 72, 64, 70), L(42, 70, 38, 84, 62, 84, 58, 70), L(42, 88, 40, 97), L(58, 88, 60, 97)],
    robot: [5, L(28, 40, 28, 12, 72, 12, 72, 40, 28, 40), arc(41, 24, 5), arc(59, 24, 5), L(40, 34, 60, 34), L(50, 12, 50, 2), L(24, 46, 76, 46, 76, 76, 24, 76, 24, 46), L(24, 50, 8, 68), L(76, 50, 92, 68), L(38, 76, 38, 95, 26, 95), L(62, 76, 62, 95, 74, 95), arc(50, 61, 8)],
    castle: [5, L(6, 90, 6, 40, 28, 40, 28, 90), L(72, 90, 72, 40, 94, 40, 94, 90), L(6, 90, 94, 90), L(28, 56, 72, 56), L(2, 40, 17, 16, 32, 40), L(68, 40, 83, 16, 98, 40), arc(50, 78, 11, 13, 180, 360), L(39, 78, 39, 90), L(61, 78, 61, 90), L(50, 56, 50, 28), L(50, 28, 66, 34, 50, 41), arc(17, 54, 5), arc(83, 54, 5)],
    ship: [5, L(8, 68, 92, 68, 80, 90, 20, 90, 8, 68), L(34, 68, 34, 10), L(66, 68, 66, 16), L(18, 18, 50, 18, 46, 36, 22, 36, 18, 18), L(18, 42, 50, 42, 48, 60, 20, 60, 18, 42), L(56, 24, 84, 24, 80, 40, 58, 40, 56, 24), L(56, 45, 86, 45, 83, 61, 58, 61, 56, 45), L(34, 10, 20, 5), arc(32, 79, 4), arc(50, 79, 4), arc(68, 79, 4)],
    cake: [5, L(14, 90, 14, 64, 86, 64, 86, 90, 14, 90), L(26, 64, 26, 42, 74, 42, 74, 64), arc(26, 64, 12, 8, 0, 180), arc(50, 64, 12, 8, 0, 180), arc(74, 64, 12, 8, 0, 180), L(36, 42, 36, 24), L(50, 42, 50, 24), L(64, 42, 64, 24), arc(36, 16, 3.5, 6), arc(50, 16, 3.5, 6), arc(64, 16, 3.5, 6), L(4, 94, 96, 94)],
    home: [4, L(16, 90, 16, 48, 76, 48, 76, 90, 16, 90), L(8, 50, 46, 18, 84, 50), L(60, 30, 60, 14, 70, 14, 70, 38), L(38, 90, 38, 66, 54, 66, 54, 90), L(22, 56, 34, 56, 34, 68, 22, 68, 22, 56), L(58, 56, 70, 56, 70, 68, 58, 68, 58, 56), wave(65, 11, 10)]
  };
  const fields = Object.fromEntries(Object.entries(ORIG).map(([k, v]) => [k, v.slice(1)]));
  // even points along lines: [x, y, direction as sin and cos of the double angle, number of the line]
  function walk(lines, step) { const o = []; lines.forEach((l, id) => { let left = 0; for (let i = 1; i < l.length; i++) { const [a, b] = l[i - 1], [c, d] = l[i], n = Math.hypot(c - a, d - b), q = 2 * Math.atan2(d - b, c - a); let t = step - left; while (t <= n) { o.push([a + (c - a) * t / n, b + (d - b) * t / n, Math.sin(q), Math.cos(q), id]); t += step; } left = (left + n) % step; } }); return o; }
  const long = lines => lines.reduce((s, l) => s + l.reduce((q, p, i) => i ? q + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0, 0), 0);
  const box = p => { const x = p.map(q => q[0]), y = p.map(q => q[1]), a = Math.min(...x), b = Math.max(...x), c = Math.min(...y), d = Math.max(...y); return { x: (a + b) / 2, y: (c + d) / 2, s: Math.max(b - a, d - c, 1) }; };
  const TURN = 70;                                           // a line that runs crosswise counts as about 12 units away
  const near = (p, set) => { let m = 1e9, q = null; for (const s of set) { const d = (s[0] - p[0]) ** 2 + (s[1] - p[1]) ** 2 + TURN * (1 - s[2] * p[2] - s[3] * p[3]); if (d < m) { m = d; q = s; } } return [Math.sqrt(m), q]; };
  const credit = d => d < 4.5 ? 1 : d > 12 ? 0 : (12 - d) / 7.5;
  /* Judge: 1. lay the drawing over the original (same middle, same size), then improve that fit step by step; place and size on the page do not count.
     2. how much of the original was drawn, every line also counted by itself (cov)  3. how much of the drawing belongs there (own)  4. far more ink than needed counts down, so filling the page does not help. */
  function judge(orig, lines) {
    lines = lines.filter(l => l.length > 1); const len = long(lines); if (len < 30) return { score: 0, cov: 0, own: 0, k: 1, x: 0, y: 0 };
    const O = walk(orig, 3.2), bo = box(O), raw = walk(lines, Math.max(len / 260, .5)), bd = box(raw), k0 = bo.s / bd.s; let k = k0, x = bo.x - bd.x * k, y = bo.y - bd.y * k, best = null;
    for (let n = 0; n < 14; n++) {
      const D = raw.map(p => [p[0] * k + x, p[1] * k + y, p[2], p[3]]), a = O.map(p => near(p, D)), b = D.map(p => near(p, O)), each = orig.map((_, id) => { let n = 0, s = 0; O.forEach((p, i) => { if (p[4] === id) { n++; s += credit(a[i][0]); } }); return n ? s / n : 1; }), cov = (a.reduce((s, q) => s + credit(q[0]), 0) / O.length + each.reduce((s, q) => s + q, 0) / each.length) / 2, own = b.reduce((s, q) => s + credit(q[0]), 0) / D.length;
      const score = cov * own ** .4 * Math.min(1, 2.4 / (len * k / long(orig))); if (!best || score > best.score) best = { score, cov, own, k, x, y };
      const P = []; a.forEach(([d, q], i) => { if (d < 22) P.push([(q[0] - x) / k, (q[1] - y) / k, O[i][0], O[i][1]]); }); b.forEach(([d, q], i) => { if (d < 22) P.push([raw[i][0], raw[i][1], q[0], q[1]]); }); if (P.length < 8) break;
      const m = [0, 1, 2, 3].map(j => P.reduce((s, q) => s + q[j], 0) / P.length); let u = 0, v = 0; P.forEach(q => { u += (q[0] - m[0]) * (q[2] - m[2]) + (q[1] - m[1]) * (q[3] - m[3]); v += (q[0] - m[0]) ** 2 + (q[1] - m[1]) ** 2; }); k = Math.max(k0 * .7, Math.min(k0 * 1.5, u / v || k0)); x = m[2] - m[0] * k; y = m[3] - m[1] * k;
    }
    return best;
  }
  const stars = s => s >= .86 ? 3 : s >= .74 ? 2 : s >= .6 ? 1 : 0;
  const pairs = p => { const o = []; for (let i = 0; i < p.length; i += 2) o.push([p[i], p[i + 1]]); return o; };
  const api = { ORIG, fields, judge, stars, long, pairs, walk };
  if (typeof module !== 'undefined') { module.exports = api; return; }

  /* Sketch layer: keeps strokes, draws them with a brush(context, stroke, i) that paints the piece from point i - 1 to i. */
  api.layer = (size, brush, z = 2) => {
    const c = document.createElement('canvas'); c.width = c.height = size * z; const g = c.getContext('2d'), me = { c, size, list: [], live: null };
    me.wipe = () => { g.setTransform(z, 0, 0, z, 0, 0); g.clearRect(0, 0, size, size); };
    me.piece = (s, i) => brush(g, s, i);
    me.all = (list, upto = 1e9) => { me.wipe(); let n = 0; for (const s of list) for (let i = 0; i < s.p.length / 2; i++) { if (n++ >= upto) return; brush(g, s, i); } };
    me.down = (x, y, col, w) => { me.live = { c: col, w, p: [Math.round(x), Math.round(y)] }; me.list.push(me.live); brush(g, me.live, 0); };
    me.move = (x, y) => { const p = me.live && me.live.p; if (!p) return; x = Math.round(Math.max(0, Math.min(size, x))); y = Math.round(Math.max(0, Math.min(size, y))); if (Math.hypot(x - p[p.length - 2], y - p[p.length - 1]) < 3) return; p.push(x, y); brush(g, me.live, p.length / 2 - 1); };
    me.up = () => { me.live = null; }; me.undo = () => { me.live = null; me.list.pop(); me.all(me.list); }; me.clear = () => { me.list = []; me.live = null; me.wipe(); }; me.wipe(); return me;
  };
  root.TBG.SKETCH = api;
})(typeof window === 'undefined' ? {} : window);
