// Tile art + names copied unchanged from ../02a_plans/plans.html lines 366-524 (2026-12-02) for the 02q mockup. Do not edit here.
(function(){
const A = '../v6/assets/';
const D = 750;                                   // every clip: 750 ms
const EIN = 'cubic-bezier(.5,0,.8,.4)';          // ease-in on the fall
const CROUCH = 'cubic-bezier(.2,.7,.3,1)';
const T = (x, y, sx = 1, sy = 1, r = 0) => `translate(${x}%, ${y}%) rotate(${r}deg) scale(${sx}, ${sy})`;

// K = keyframes from rows [ms, x, y, sx, sy, rotate, easing]. delay shifts the start and squeezes the rest into 750 ms.
function K(rows, delay = 0) {
  return rows.map(([ms, x = 0, y = 0, sx = 1, sy = 1, r = 0, e]) => {
    const t = delay + ms * (D - delay) / D;
    const f = { offset: t / D, transform: T(x, y, sx, sy, r) };
    if (e) f.easing = e;
    return f;
  });
}
const hop = (up, lean = 0, d = 0) => K([[0], [95, 0, 0, 1.04, .92, 0, CROUCH], [315, 0, -up, .97, 1.05, lean, EIN], [525], [585, 0, 0, 1.06, .90, 0, 'ease-out'], [675, 0, -.5, .99, 1.02], [750]], d);
const pop = (up, d = 0) => K([[0], [130, 0, 3, .6, 1.1, 0, 'cubic-bezier(.2,1.4,.4,1)'], [345, 0, -up, 1.15, .92], [450, 0, -2, .97, 1.03, -6], [555, 0, 0, 1.02, .99, 4], [650, 0, 0, 1, 1, -2], [750]], d);
const swing = (a, b, c, d = 0) => K([[0], [200, 0, 0, 1, 1, a], [400, 0, 0, 1, 1, b], [580, 0, 0, 1, 1, c], [750]], d);
const PRESS = [{ offset: 0, transform: 'scale(1)' }, { offset: .1, transform: 'scale(0.95)', easing: 'cubic-bezier(.3,1.6,.5,1)' }, { offset: .3, transform: 'scale(1)' }, { offset: 1, transform: 'scale(1)' }];

// Element boxes in px of 512 (from measure.py): [x0, y0, x1, y1]
const BOX = {
  a01: [[102,29,405,481],[55,119,376,440],[303,168,453,355]],
  a02: [[22,23,489,489],[33,117,341,464],[266,167,470,370]],
  a03: [[77,43,434,376],[102,39,409,337],[240,163,488,347]],
  a04: [[92,29,386,477],[56,29,477,487],[412,76,452,433]],
  a05: [[118,32,391,487],[57,29,264,460],[263,151,485,357]],
  a06: [[32,47,479,453],[122,284,391,486],[246,71,485,327]],
  a07: [[57,62,453,450],[52,18,208,489],[305,157,472,352]],
  a08: [[99,57,399,456],[252,173,464,346],[164,11,344,155]],
  a09: [[44,35,490,482],[35,99,482,437],[310,165,474,405]],
  a10: [[31,35,472,460],[56,110,455,318],[27,105,210,287]],
  a11: [[161,20,354,492],[23,30,492,482],[60,141,463,370]],
  a12: [[181,33,330,476],[273,175,471,355],[27,182,260,319]],
  a13: [[110,32,425,478],[100,287,411,480],[274,169,479,360]],
  a14: [[71,47,440,472],[57,28,205,475],[248,0,481,448]],
  a15: [[22,23,493,478],[43,124,255,393],[51,41,458,467]],
  a16: [[122,31,386,483],[138,65,472,446],[31,36,481,475]]
};
const BG_SCALE = { 1: 1, 2: 1.037, 3: 1.22 };    // makes the 3 patch variants the same size

// Element spec: e = 1..3, r = target rect in px of 512 (patch inside ≈ 80..432), a = anchor (b = bottom centre, c = centre),
// pv = tap pivot inside the element box (0..1, 0..1), idle = breathe / sway, clip = clip to the patch, track = tap motion.
const TILES = {
  a09: { title: 'Work', els: [
    { e: 2, r: [82,230,250,400], a: 'b', pv: [.5,1], track: K([[0],[200,0,0,1.05,1.05,1.5],[280,0,0,1.05,1.05,-1.5],[360,0,0,1.03,1.03,1],[450],[750]]) },
    { e: 1, r: [150,130,420,420], a: 'b', pv: [.5,1], idle: 'breathe', track: K([[0],[150,0,2,1.01,.98],[300,0,-1],[450],[750]]) },
    { e: 3, r: [345,105,432,230], a: 'c', pv: [.5,1], track: K([[0],[330,0,-8,1,1,10,EIN],[520,0,0,1,1,-6],[640,0,0,1.04,.95],[750]], 120) } ] },
  a08: { title: 'Commute', els: [
    { e: 1, r: [110,95,410,425], a: 'b', pv: [.2,1], clip: true, track: K([[0],[95,-2,0,1,1,0,'cubic-bezier(.6,0,.9,.5)'],[280,80,0,1,1,-6],[280.1,-80,0,1,1,-3,'cubic-bezier(.15,.8,.3,1)'],[525,3],[585,0,1.2,1.02,.97,0,'ease-out'],[750]]) } ] },
  a01: { title: 'Family', els: [
    { e: 1, r: [170,100,385,425], a: 'b', pv: [.5,1], idle: 'breathe', track: hop(4) },
    { e: 2, r: [82,245,250,425], a: 'b', pv: [.5,1], idle: 'breathe', track: hop(6, 0, 60) },
    { e: 3, r: [350,300,428,405], a: 'b', pv: [.5,1], idle: 'sway', track: pop(6, 120) } ] },
  a02: { title: 'Friends', els: [
    { e: 1, r: [150,95,400,425], a: 'b', pv: [.5,1], idle: 'breathe', track: hop(7) },
    { e: 2, r: [82,210,240,425], a: 'b', pv: [.5,1], idle: 'breathe', track: hop(6, -4, 60) },
    { e: 3, r: [330,110,432,215], a: 'c', pv: [.5,.2], idle: 'sway', track: pop(8, 120) } ] },
  a05: { title: 'Chores', els: [
    { e: 2, r: [82,190,200,425], a: 'b', pv: [.5,1], track: K([[0],[190,-6],[380,4],[560,-2],[750]]) },
    { e: 1, r: [160,95,350,425], a: 'b', pv: [.5,1], idle: 'breathe', track: hop(5) },
    { e: 3, r: [325,215,432,325], a: 'c', pv: [.5,0], idle: 'sway', track: K([[0],[200,0,0,1.1,.92],[380,0,0,1,1,5],[560,0,0,1,1,-3],[750]]) } ] },
  a06: { title: 'Food', els: [
    { e: 2, r: [165,335,345,432], a: 'b', pv: [.5,1], track: K([[0],[150,0,0,1,1.15],[300,0,0,1,.95],[450,0,0,1,1.1],[750]]) },
    { e: 1, r: [95,85,365,370], a: 'b', pv: [.5,1], track: K([[0],[100,0,0,1.06,.9],[300,0,-5,.97,1.05,0,EIN],[525],[585,0,0,1.05,.92],[750]]) },
    { e: 3, r: [330,215,432,330], a: 'c', pv: [.25,.8], track: swing(12, -12, 5) } ] },
  a07: { title: 'Shopping', els: [
    { e: 1, r: [140,170,420,420], a: 'b', pv: [.5,1], track: hop(4) },
    { e: 2, r: [92,120,180,420], a: 'b', pv: [.5,1], idle: 'breathe', track: hop(9, 8, 60) },
    { e: 3, r: [355,110,422,180], a: 'c', pv: [.5,.5], idle: 'sway', track: K([[0],[330,0,-6,1,1,10],[560,0,0,1,1,-5],[750]], 120) } ] },
  a10: { title: 'Admin', els: [
    { e: 1, r: [120,140,400,405], a: 'b', pv: [.5,1], idle: 'breathe', track: hop(6) },
    { e: 2, r: [260,340,432,425], a: 'b', pv: [0,.5], track: K([[0],[230,0,0,1,1,6],[420,0,0,1,1,-4],[750]]) },
    { e: 3, r: [98,102,160,164], a: 'c', pv: [.5,.5], track: K([[0],[200,0,-6,.15,1],[330,0,-10,1,1],[460,0,-6,.15,1],[600],[750]], 120) } ] },
  a11: { title: 'Bureaucracy', els: [
    { e: 2, r: [270,110,432,400], a: 'b', pv: [.5,1], track: K([[0],[200],[275,-1],[350,1],[425,-1],[500,1],[575],[750]]) },
    { e: 1, r: [185,90,310,425], a: 'b', pv: [.5,1], idle: 'breathe', track: K([[0],[180,0,-3,.98,1.03],[300,0,0,1.04,.95],[450,0,-3,.98,1.03],[560,0,0,1.04,.95],[750]]) },
    { e: 3, r: [82,180,235,270], a: 'c', pv: [.9,.7], track: K([[0],[300,0,-5,1,1,8],[480,0,0,1,1,-6],[750]]) } ] },
  a12: { title: 'Health appointment', els: [
    { e: 1, r: [200,90,300,425], a: 'b', pv: [.5,1], track: K([[0],[300,0,0,.97,1.08],[450,0,0,1.02,.96],[580,0,0,.99,1.02],[750]]) },
    { e: 2, r: [310,190,428,300], a: 'c', pv: [.5,.5], track: K([[0],[150,0,0,1.18,1.18],[260],[370,0,0,1.12,1.12],[480],[750]]) },
    { e: 3, r: [84,250,215,330], a: 'c', pv: [.5,.5], track: K([[0],[200,3],[320],[450,3],[570],[750]]) } ] },
  a13: { title: 'House repairs', els: [
    { e: 2, r: [88,345,250,432], a: 'b', pv: [.5,1], track: K([[0],[300,0,0,1.06,.9],[420,0,-1,.98,1.03],[550],[750]]) },
    { e: 1, r: [140,95,370,425], a: 'b', pv: [.5,1], idle: 'breathe', track: hop(5) },
    { e: 3, r: [330,285,432,385], a: 'c', pv: [.1,.9], track: K([[0],[150,0,0,1,1,-25],[300,0,0,1,1,8],[450,0,0,1,1,-15],[560,0,0,1,1,5],[750]]) } ] },
  a15: { title: 'Car repairs', els: [
    { e: 1, r: [95,110,430,425], a: 'b', pv: [.5,1], track: K([[0],[300,0,-4,1,1,-3,EIN],[525],[585,0,0,1.04,.95],[750]]) },
    { e: 2, r: [84,290,165,425], a: 'b', pv: [.5,1], track: K([[0],[95,0,0,1.04,.92],[315,0,-6,1,1,6,EIN],[525,0,0,1,1,-6],[600,0,0,1.05,.93],[750]], 60) } ] },
  a16: { title: 'Maintenance', els: [
    { e: 3, r: [175,74,430,250], a: 'c', pv: [.5,.5], track: K([[0],[150,-1],[225,1],[300,-1],[375,1],[450],[750]]) },
    { e: 1, r: [140,130,320,425], a: 'b', pv: [.5,1], idle: 'breathe', track: K([[0],[95,0,0,1.03,.94],[315,0,-5,.98,1.04],[525],[585,0,0,1.05,.92],[750]]) },
    { e: 2, r: [300,215,432,425], a: 'b', pv: [.5,1], idle: 'breathe', track: K([[0],[200,0,0,1,1,8],[400,0,0,1,1,-8],[580,0,0,1,1,3],[750]]) } ] },
  a04: { title: 'Hobbies', els: [
    { e: 2, r: [82,120,225,425], a: 'b', pv: [.5,0], idle: 'sway', track: K([[0],[230,0,0,1,1,6],[420,0,0,1,1,-4],[600,0,0,1,1,2],[750]]) },
    { e: 1, r: [160,95,375,425], a: 'b', pv: [.5,1], idle: 'breathe', track: hop(4) },
    { e: 3, r: [380,130,425,410], a: 'b', pv: [.5,1], track: K([[0],[300,0,-8,1,1,-15],[480,0,0,1,1,8],[750]]) } ] },
  a03: { title: 'Chilling', els: [
    { e: 2, r: [95,90,200,190], a: 'c', pv: [.5,.5], track: K([[0],[300,0,0,1.12,1.12,15],[550,0,0,1,1,-4],[750]]) },
    { e: 1, r: [120,200,395,420], a: 'b', pv: [.5,.8], idle: 'breathe', track: K([[0],[150,0,2,1,1,3],[400,0,-3,1,1,-2],[600,0,1],[750]]) },
    { e: 3, r: [320,240,432,330], a: 'c', pv: [.5,.5], track: K([[0],[330,0,-8,1,1,-20,EIN],[560,0,0,1,1,15],[630,0,0,1.08,.9],[750]], 120) } ] },
  a14: { title: 'Problem solving', els: [
    { e: 2, r: [84,140,180,425], a: 'b', pv: [.5,1], track: K([[0],[250,0,0,1,1,2],[375,0,0,1,1,-2],[500],[750]]) },
    { e: 1, r: [165,140,365,425], a: 'b', pv: [.5,1], idle: 'breathe', track: hop(8) },
    { e: 3, r: [355,85,432,300], a: 'b', pv: [.5,0], idle: 'sway', track: swing(14, -8, 3) } ] }
};

// Tile order for backgrounds: same as the contact sheet (a01 = 1, a02 = 2, a03 = 3, a04 = 1, ...)
const bgOf = id => TILES[id] ? ((parseInt(id.slice(1), 10) - 1) % 3) + 1 : 1;
const groupOf = tid => GROUPS.find(g => g.tiles.includes(tid));

function bgLayer(n) {
  return `<div class="layer bgwrap" style="transform:scale(${BG_SCALE[n]})"><img src="${A}background_rgba_0000${n}_.png" alt=""></div>`;
}
function placeOf(box, r, a) {
  const bw = box[2] - box[0], bh = box[3] - box[1];
  const s = Math.min((r[2] - r[0]) / bw, (r[3] - r[1]) / bh);
  const tx = (r[0] + r[2]) / 2 - s * (box[0] + box[2]) / 2;
  const ty = a === 'c' ? (r[1] + r[3]) / 2 - s * (box[1] + box[3]) / 2 : r[3] - s * box[3];
  return { s, tx, ty };
}
const pct = px => (px / 512 * 100).toFixed(2) + '%';

function tileArt(tid) {
  if (TEXT_TILES[tid]) return bgLayer(1) + `<div class="tile-text">${TEXT_TILES[tid]}</div>`;
  const t = TILES[tid], boxes = BOX[tid];
  let h = bgLayer(bgOf(tid));
  t.els.forEach(el => {
    const box = boxes[el.e - 1], p = placeOf(box, el.r, el.a);
    const pvx = p.tx + p.s * (box[0] + el.pv[0] * (box[2] - box[0]));
    const pvy = p.ty + p.s * (box[1] + el.pv[1] * (box[3] - box[1]));
    const ipx = box[0] + el.pv[0] * (box[2] - box[0]), ipy = box[1] + el.pv[1] * (box[3] - box[1]);
    h += `<div class="layer${el.clip ? ' patchclip' : ''}">
      <div class="tap" data-el="${tid}-${el.e}" style="transform-origin:${pct(pvx)} ${pct(pvy)}">
        <div class="place" style="transform:translate(${pct(p.tx)}, ${pct(p.ty)}) scale(${p.s.toFixed(4)})">
          <div class="idle ${el.idle || ''}" style="transform-origin:${pct(ipx)} ${pct(ipy)}"><img src="${A}${tid}_e${el.e}_00001_.png" alt=""></div>
        </div>
      </div>
    </div>`;
  });
  return h;
}

// ================= Plans v2 =================
const TEXT_TILES = {};
const TITLE = { a09: 'Work', a08: 'Commute', a05: 'Chores', a06: 'Food', a01: 'Family', a02: 'Friends', a04: 'Hobby', a03: 'Self Care' };
const TINT = { a09: '#7E9BB6', a08: '#4FA3A0', a05: '#C9A98A', a06: '#E0A25A', a01: '#C77FA3', a02: '#D88A72', a04: '#9C88CC', a03: '#E0B45F' };
const ALL8 = ['a09', 'a08', 'a05', 'a06', 'a01', 'a02', 'a04', 'a03'];
const DETAIL = {
  a09: ['Client work', 'Production', 'Emails & calls', 'Problem solving'],
  a08: ['Picking up kids', 'Drive to friends', 'Drive to family', 'Appointments'],
  a05: ['Cleaning, dishes', 'Laundry', 'Admin & paperwork', 'Shopping', 'Repairs', 'Appointments'],
  a06: ['Coffee / breakfast', 'Lunch break', 'Dinner', 'Cooking'],
  a01: ['Watching TV', 'Kids', 'Partner', 'Outing'],
  a02: ['Meeting', 'Call', 'Helping out', 'Party'],
  a04: ['Making music', 'Synths', 'Problem solving'],
  a03: ['TV', 'Games', 'Sofa', 'Walk']
};
const PALETTE = ['#6E8CA8', '#B77393', '#8A77BC', '#B08D6C', '#4FA3A0', '#D0904A', '#C9765E', '#6F9A5C'];
function art(tid, cls){ return '<span class="art '+(cls||'')+'" data-art="'+tid+'"><span class="press">'+tileArt(tid)+'</span></span>'; }
window.T02A = { art, TITLE, TINT, ALL8, DETAIL, PALETTE };
})();
