/* Time Budget – Overviews: every number computed from taps + plans + goals (step 04h4_overviews, 2026-11-26).
   Nothing here is stored (DATA_MODEL rule 7, D7, D8). Pure functions, no DOM → tests in tests\overviews.test.js.
   Browser: window.TBOverviews · node: module.exports.

   data = { entries, cats, subs, goals, days, templates, checkins, settings: {wake, bed}, now }
     entries   = TBData.entries()                       (taps; end null = still running → counts up to now)
     cats      = TBData.list('category')                subs = TBData.list('subcategory')   goals = TBData.list('goal')
     days      = { 'YYYY-MM-DD': day record }           templates = { id: template record }
   Day = 04:00 → 04:00 (like timer.html ldKey / TBDefaults.dayKey). Times inside a day = minutes since that date's midnight (> 1440 after midnight).
   Overtime (Decision 2026-11-13) = awake time past the planned bedtime OR past 16 h awake, whichever comes first. */
(function (root) {
  'use strict';
  const MIN = 60000, AWAKE_MAX = 16 * 60, SAME = 10;

  /* ---------- dates ---------- */
  const pad = n => String(n).padStart(2, '0');
  const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const parse = k => { const [y, m, d] = k.split('-').map(Number); return [y, m - 1, d]; };
  const midnightMs = k => { const [y, m, d] = parse(k); return new Date(y, m, d).getTime(); };
  const dayStartMs = k => { const [y, m, d] = parse(k); return new Date(y, m, d, 4).getTime(); };
  const dayKey = ms => { const d = new Date(ms); if (d.getHours() < 4) d.setDate(d.getDate() - 1); return iso(d); };
  const addDays = (k, n) => { const [y, m, d] = parse(k); return iso(new Date(y, m, d + n)); };
  const weekday = k => (new Date(...parse(k)).getDay() + 6) % 7;          // 0 = Mon … 6 = Sun
  const weekStart = k => addDays(k, -weekday(k));
  const monthStart = k => k.slice(0, 8) + '01';
  const daysInMonth = k => { const [y, m] = parse(k); return new Date(y, m + 1, 0).getDate(); };
  const addMonths = (k, n) => { const [y, m] = parse(k); return iso(new Date(y, m + n, 1)); };
  const daysBetween = (a, b) => Math.round((midnightMs(b) - midnightMs(a)) / 864e5);
  const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const fmtDay = k => { const [, m, d] = parse(k); return `${WD[weekday(k)]} ${d} ${MON[m]}`; };
  const fmtDate = k => { const [, m, d] = parse(k); return `${d} ${MON[m]}`; };
  const fmtMonth = k => { const [y, m] = parse(k); return `${MONTH[m]} ${y}`; };

  /* ---------- words ---------- */
  const hm = m => { m = Math.round(m); const h = Math.floor(m / 60), r = m % 60; return h && r ? `${h} h ${r} min` : h ? `${h} h` : `${r} min`; };
  const clock = m => { m = ((Math.round(m) % 1440) + 1440) % 1440; return pad(Math.floor(m / 60)) + ':' + pad(m % 60); };
  const T = s => { const [h, m] = String(s).split(':').map(Number); return h * 60 + (m || 0); };
  // plain words or numbers only (setting `words`); never a verdict
  function diffTxt(d, plain) {
    if (Math.abs(d) < SAME) return { cls: 'same', t: 'right on plan' };
    return d > 0 ? { cls: 'more', t: plain ? `${hm(d)} more than planned` : `+${hm(d)}` }
                 : { cls: 'less', t: plain ? `${hm(-d)} less than planned` : `−${hm(-d)}` };
  }

  /* ---------- taps → segments ---------- */
  const catOf = e => e.cat || e.tile;
  function subResolver(subs) {
    const byName = {};
    (subs || []).forEach(s => { byName[s.cat + '|' + s.name] = s; });
    const byId = {}; (subs || []).forEach(s => { byId[s.id] = s; });
    return e => {                                                        // → { key, name } ; key null = "No detail"
      if (e.sub && byId[e.sub]) return { key: e.sub, name: byId[e.sub].name };
      const c = catOf(e), s = e.detail ? byName[c + '|' + e.detail] : null;
      if (s) return { key: s.id, name: s.name };
      if (e.detail) return { key: 'd:' + e.detail, name: e.detail };
      return { key: null, name: 'No detail' };
    };
  }
  function clip(entries, a, b, now) {
    const out = [];
    for (const e of entries || []) {
      const end = e.end == null ? now : e.end;
      const s = Math.max(e.start, a), t = Math.min(end, b);
      if (t > s) out.push({ e, cat: catOf(e), s, t, min: (t - s) / MIN });
    }
    return out.sort((x, y) => x.s - y.s);
  }
  const overlapMin = (s, t, a, b) => Math.max(0, Math.min(t, b) - Math.max(s, a)) / MIN;

  /* ---------- plans ---------- */
  // 04r: planOf (optional) = the Plans engine's day (TBPlansLogic.planCache): the same "planned" as Plans, the tap screen
  // and Rewards. Without it (tests, no goal entries) the old day-record / template blocks are used.
  function planFor(k, days, templates, planOf) {
    if (planOf) { const p = planOf(k); if (p) return { source: 'engine', base: p.base || null, theme: null, wake: p.wake, bed: p.bed, blocks: p.blocks || [] }; }
    const d = days && days[k];
    if (d) return { source: 'day', base: d.base || null, theme: d.theme || null, wake: d.wake, bed: d.bed, blocks: d.blocks || [] };
    const H = (typeof module !== 'undefined' && module.exports ? require('../data/holidays.js') : typeof self !== 'undefined' && self.TBHolidays);   // v0.11.013 F-109: public holiday → Holiday
    const id = H && H.typeDay(k) && templates && templates.holiday ? 'holiday' : weekday(k) >= 5 ? 'weekend' : 'work', t = templates && templates[id];
    if (!t) return null;
    return { source: 'template', base: id, theme: null, wake: t.wake, bed: t.bed, blocks: t.blocks || [] };
  }
  // blocks laid out from wake in order; a pinned block starts at its pin
  function planSegs(plan) {
    if (!plan) return [];
    let cur = plan.wake != null ? plan.wake : 420;
    return plan.blocks.map(b => { const s = b.pin != null ? b.pin : cur, t = s + (b.dur || 0); cur = t; return { k: b.k, d: b.d || null, sub: b.sub || null, s, t }; });
  }
  function planByCat(plan) { const o = {}; planSegs(plan).forEach(p => { o[p.k] = (o[p.k] || 0) + (p.t - p.s); }); return o; }

  /* ---------- one day ---------- */
  function summarizeDay(k, data) {
    const now = data.now, a = dayStartMs(k), b = dayStartMs(addDays(k, 1)), mid = midnightMs(k);
    const toMin = ms => (ms - mid) / MIN;
    const plan = planFor(k, data.days, data.templates, data.planOf);
    const set = data.settings || {};
    const bedPlan = plan && plan.bed != null ? plan.bed : T(set.bed || '22:30');
    const wakePlan = plan && plan.wake != null ? plan.wake : T(set.wake || '07:00');
    const out = { key: k, future: a > now, today: a <= now && now < b, plan, wakePlan, bedPlan, planCat: planByCat(plan),
      cat: {}, subs: {}, stuck: [], tapped: 0, untapped: 0, gaps: [], awake: 0, wake: null, end: null, bedActual: null,
      slept: null, ot: 0, otCat: {}, otLine: null, otWhy: null, over16: 0, act: [], hasData: false, score: null };
    // the day's check: closed in the evening, else the next morning (its record carries the same date)
    const cks = (data.checkins || []).filter(c => c.date === k && !c.open && c.score != null);
    const ck = cks.filter(c => c.kind === 'evening').pop() || cks.pop();
    if (ck) out.score = ck.score;
    // last night's sleep: sleep taps that end inside this day, before the first awake tap
    // 04k: unplanned time (entry src "unplanned") only counts inside the planned waking hours
    const isUn = x => x.e.tile === 'stuck' && x.e.src === 'unplanned' && !x.e.cat;
    const segs = clip(data.entries, a, Math.min(b, now), now).map(x => {
      if (!isUn(x)) return x;
      const s = Math.max(x.s, mid + wakePlan * MIN), t = Math.min(x.t, mid + bedPlan * MIN);
      return t > s ? { e: x.e, cat: 'un', s, t, min: (t - s) / MIN } : null;
    }).filter(Boolean);
    const awakeSegs = segs.filter(x => x.cat !== 'sleep');
    if (!awakeSegs.length) {
      const sl = (data.entries || []).filter(e => e.tile === 'sleep' && e.end != null && e.end > a && e.end <= b);
      if (sl.length) out.slept = sl.reduce((s, e) => s + (e.end - e.start) / MIN, 0);
      return out;
    }
    out.hasData = true;
    const wakeMs = awakeSegs[0].s;
    const sl = (data.entries || []).filter(e => e.tile === 'sleep' && e.end != null && e.end > a - 6 * 3600e3 && e.end < b && e.start < wakeMs);
    if (sl.length) out.slept = sl.reduce((s, e) => s + (e.end - e.start) / MIN, 0);
    const bedSeg = segs.find(x => x.cat === 'sleep' && x.s >= wakeMs);
    let endMs;
    if (bedSeg) { endMs = bedSeg.s; out.bedActual = toMin(bedSeg.s); }
    else if (out.today) endMs = now;
    else endMs = awakeSegs[awakeSegs.length - 1].t;
    out.wake = toMin(wakeMs); out.end = toMin(endMs); out.awake = (endMs - wakeMs) / MIN;
    // overtime line
    const bedMs = mid + bedPlan * MIN, maxMs = wakeMs + AWAKE_MAX * MIN;
    const lineMs = Math.min(bedMs, maxMs);
    out.otLine = toMin(lineMs); out.otWhy = bedMs <= maxMs ? 'bedtime' : '16h';
    out.ot = Math.max(0, (endMs - lineMs) / MIN);
    out.over16 = Math.max(0, out.awake - AWAKE_MAX);
    // categories, details, stuck reasons
    const res = subResolver(data.subs);
    for (const x of awakeSegs) {
      if (x.cat === 'un') continue;
      out.cat[x.cat] = (out.cat[x.cat] || 0) + x.min; out.tapped += x.min;
      const r = x.cat === 'stuck' ? { key: 'r:' + (x.e.reason || x.e.detail || ''), name: x.e.reason || x.e.detail || 'No reason given' } : res(x.e);
      const sk = r.key == null ? '-' : r.key;
      const S = out.subs[x.cat] = out.subs[x.cat] || {};
      S[sk] = S[sk] || { name: r.name, min: 0 }; S[sk].min += x.min;
      if (x.cat === 'stuck') out.stuck.push({ s: toMin(x.s), t: toMin(x.t), reason: r.name });
      const o = overlapMin(x.s, x.t, lineMs, endMs);
      if (o > 0) out.otCat[x.cat] = (out.otCat[x.cat] || 0) + o;
    }
    // untapped gaps between wake and end (sleep taps inside the day count as covered)
    let cur = wakeMs;
    for (const x of segs) {
      if (x.t <= cur) continue;
      if (x.s >= endMs) break;
      if (x.s > cur) { const g = (Math.min(x.s, endMs) - cur) / MIN; if (g >= 1) out.gaps.push({ s: toMin(cur), t: toMin(Math.min(x.s, endMs)) }); }
      cur = Math.max(cur, x.t);
      if (cur >= endMs) break;
    }
    if (cur < endMs && (endMs - cur) / MIN >= 1) out.gaps.push({ s: toMin(cur), t: toMin(endMs) });
    segs.filter(x => x.cat === 'un' && x.s < endMs).forEach(x => out.gaps.push({ s: toMin(x.s), t: toMin(Math.min(x.t, endMs)) }));
    out.gaps.sort((p, q) => p.s - q.s);
    for (let i = out.gaps.length - 1; i > 0; i--) if (out.gaps[i].s - out.gaps[i - 1].t < 1) { out.gaps[i - 1].t = Math.max(out.gaps[i - 1].t, out.gaps[i].t); out.gaps.splice(i, 1); }
    out.untapped = out.gaps.reduce((s, g) => s + g.t - g.s, 0);
    // timeline: tapped segments (split at the overtime line) + untapped gaps
    const line = out.otLine;
    for (const x of segs) {
      if (x.cat === 'sleep' || x.cat === 'un') continue;
      const s = toMin(x.s), t = toMin(x.t);
      if (t <= line) out.act.push({ cat: x.cat, s, t, ot: false });
      else if (s >= line) out.act.push({ cat: x.cat, s, t, ot: s < out.end });
      else { out.act.push({ cat: x.cat, s, t: line, ot: false }); out.act.push({ cat: x.cat, s: line, t, ot: true }); }
    }
    out.gaps.forEach(g => out.act.push({ cat: 'un', s: g.s, t: g.t, ot: g.s >= line }));
    out.act.sort((p, q) => p.s - q.s);
    return out;
  }

  /* ---------- several days ---------- */
  function sumCats(list, field) { const o = {}; list.forEach(d => Object.entries(d[field]).forEach(([c, m]) => { o[c] = (o[c] || 0) + m; })); return o; }
  function mergeSubs(list) {
    const o = {};
    list.forEach(d => Object.entries(d.subs).forEach(([c, S]) => { const O = o[c] = o[c] || {}; Object.entries(S).forEach(([k, v]) => { O[k] = O[k] || { name: v.name, min: 0 }; O[k].min += v.min; }); }));
    return o;
  }
  function summarizeRange(from, n, data, planUpTo) {
    const days = [];
    for (let i = 0; i < n; i++) days.push(summarizeDay(addDays(from, i), data));
    const planDays = planUpTo ? days.filter(d => d.key <= planUpTo) : days;
    return { from, days, cat: sumCats(days, 'cat'), plan: sumCats(planDays, 'planCat'), subs: mergeSubs(days),
      tapped: days.reduce((s, d) => s + d.tapped, 0), untapped: days.reduce((s, d) => s + d.untapped, 0), ot: days.reduce((s, d) => s + d.ot, 0),
      hasData: days.some(d => d.hasData) };
  }
  const summarizeWeek = (k, data) => summarizeRange(weekStart(k), 7, data);
  function summarizeMonth(k, data) {
    const first = monthStart(k), n = daysInMonth(first), today = dayKey(data.now);
    const r = summarizeRange(first, n, data, today);
    r.n = n; r.dayIdx = today < first ? 0 : today > addDays(first, n - 1) ? n : daysBetween(first, today) + 1;
    r.cal = r.days.map(d => {
      const top = Object.entries(d.cat).sort((p, q) => q[1] - p[1])[0];
      return { key: d.key, day: +d.key.slice(8), future: d.key > today, top: top ? top[0] : null, ot: d.ot >= 1, un: d.untapped >= 15 };
    });
    return r;
  }
  // last n weeks ending with the week of k: hours per week per category + untapped + average bedtime (minutes since midnight)
  // partial = taps started after that Monday (first week of use) or the week is not over yet → left out of trend lines by the screen
  function trends(k, data, n = 8) {
    const ws = weekStart(k), out = [], es = data.entries || [];
    const firstKey = es.length ? dayKey(Math.min(...es.map(e => e.start))) : null, today = dayKey(data.now);
    for (let i = n - 1; i >= 0; i--) {
      const w = summarizeRange(addDays(ws, -7 * i), 7, data);
      const beds = w.days.filter(d => d.bedActual != null).map(d => d.bedActual);
      const partial = !firstKey || firstKey > w.from || addDays(w.from, 6) >= today;
      out.push({ from: w.from, cat: w.cat, untapped: w.untapped, hasData: w.hasData, partial, bed:beds.length ? beds.reduce((s, x) => s + x, 0) / beds.length : null });
    }
    return out;
  }

  /* ---------- goals (model = Categories', D8; direction computed) ---------- */
  const wk = g => g.unit === 'day' ? g.amt * 7 : g.unit === 'month' ? g.amt * 7 / 30.4 : g.amt;
  const isDeadline = g => !!(g.until && g.mode === 'deadline');
  function goalMatcher(g, subs) {
    if (!g.sub) return e => catOf(e) === g.cat;
    const res = subResolver(subs);
    return e => catOf(e) === g.cat && res(e).key === g.sub;
  }
  function goalMinutes(g, data, fromKey, toKey) {                         // tapped minutes for a goal, days fromKey..toKey (incl.)
    const a = fromKey ? dayStartMs(fromKey) : -Infinity, b = dayStartMs(addDays(toKey, 1));
    const m = goalMatcher(g, data.subs);
    return clip((data.entries || []).filter(m), a, Math.min(b, data.now), data.now).reduce((s, x) => s + x.min, 0);
  }
  function weeksLeft(g, todayKey) { return Math.max(1, Math.ceil(daysBetween(todayKey, g.until) / 7)); }
  function deadlineDone(g, data, todayKey) { return goalMinutes(g, data, g.from || null, todayKey); }
  function effWk(g, data, todayKey) {
    if (!isDeadline(g)) return wk(g);
    return Math.max(0, (g.total || 0) - deadlineDone(g, data, todayKey)) / weeksLeft(g, todayKey);
  }
  function dirOf(eff, base) { const b = base || 0, d = eff - b, tol = Math.max(5, b * 0.02); return d > tol ? 'grow' : d < -tol ? 'reduce' : 'keep'; }
  const PACE_NEAR = 30;
  function paceLine(kind, so, pace, amt, left, plain) {
    const gap = so - pace;
    if (Math.abs(gap) < PACE_NEAR) return 'right on an even pace';
    if (kind === 'grow') return gap > 0 ? `${hm(gap)} ahead of an even pace` : `${hm(-gap)} behind an even pace · ${hm(Math.max(0, amt - so))} to go, ${left} ${left === 1 ? 'day' : 'days'} left`;
    if (kind === 'reduce') return gap < 0 ? `${hm(-gap)} under an even pace` : `${hm(gap)} above an even pace · ${amt > so ? hm(amt - so) + ' left before the cap' : hm(so - amt) + ' past the cap'}`;
    return gap > 0 ? `${hm(gap)} above an even pace` : `${hm(-gap)} below an even pace`;
  }
  // month goal stamps: amount this month, tapped so far, even pace today
  function goalsMonth(k, data) {
    const first = monthStart(k), n = daysInMonth(first), today = dayKey(data.now), last = addDays(first, n - 1);
    const dayIdx = today < first ? 0 : today > last ? n : daysBetween(first, today) + 1;
    const to = today < last ? today : last, left = n - dayIdx;
    // v0.12.001 F-106: goals kept per week (data.goalsAt) → every day of the month counts with its own week's goal
    let goals = data.goals || [], sums = null;
    if (data.goalsAt) {
      goals = data.goalsAt(weekStart(today < first ? first : today > last ? last : today)); sums = {};
      for (let i = 0; i < n; i++) data.goalsAt(weekStart(addDays(first, i))).forEach(g => { sums[g.id] = (sums[g.id] || 0) + (g.amt || 0) / 7; });
    }
    const list = goals.filter(g => g.amt != null || isDeadline(g)).map(g => {
      const eff = effWk(g, data, today), kind = dirOf(eff, g.base);
      const amt = sums ? Math.round(sums[g.id] || 0) : isDeadline(g) ? eff * n / 7 : g.unit === 'month' ? g.amt : g.unit === 'day' ? g.amt * n : g.amt * n / 7;
      const so = dayIdx ? goalMinutes(g, data, first, to) : 0, pace = amt * dayIdx / n;
      return { g, kind, eff, amt, so, pace, cap: g.type === 'cap', line: paceLine(kind, so, pace, amt, left) };
    });
    const tot = { eff: 0, base: 0, grow: 0, reduce: 0, keep: 0 };
    list.forEach(x => { tot.eff += x.eff; tot.base += x.g.base || 0; tot[x.kind]++; });
    return { n, dayIdx, left, list, tot };
  }
  // goals with an "until" date that has not passed: weekly pace and this week so far
  function goalsUntil(data) {
    const today = dayKey(data.now), ws = weekStart(today), wIdx = weekday(today) + 1;
    return (data.goals || []).filter(g => g.until && g.until >= today).sort((p, q) => p.until < q.until ? -1 : 1).map(g => {
      const deadline = isDeadline(g), done = deadline ? deadlineDone(g, data, today) : null;
      const perWk = effWk(g, data, today), week = goalMinutes(g, data, ws, today);
      return { g, deadline, done, total: deadline ? g.total || 0 : null, left: deadline ? Math.max(0, (g.total || 0) - done) : null,
        weeksLeft: weeksLeft(g, today), perWk, week, pace: perWk * wIdx / 7, kind: dirOf(perWk, g.base), after: g.after === 'zero' ? 'zero' : 'normal' };
    });
  }

  /* ---------- "what the data says" (plain facts, no verdicts) ---------- */
  function biggestDiff(cat, plan, ids) {
    let best = null;
    ids.forEach(id => { const d = (cat[id] || 0) - (plan[id] || 0); if (Math.abs(d) >= SAME && (!best || Math.abs(d) > Math.abs(best.d))) best = { id, d }; });
    return best;
  }
  function obsDay(D, name, ids) {
    const o = [];
    if (!D.hasData) return o;
    const b = biggestDiff(D.cat, D.planCat, ids);
    if (b) o.push(`${name(b.id)}: ${hm(D.cat[b.id] || 0)}, ${hm(Math.abs(b.d))} ${b.d > 0 ? 'more' : 'less'} than planned (${hm(D.planCat[b.id] || 0)}).`);
    if (D.bedActual != null && Math.abs(D.bedActual - D.bedPlan) >= SAME) o.push(`Bedtime was ${clock(D.bedActual)}, ${hm(Math.abs(D.bedActual - D.bedPlan))} ${D.bedActual > D.bedPlan ? 'later' : 'earlier'} than the planned ${clock(D.bedPlan)}.`);
    if (D.ot >= 1) { const top = Object.entries(D.otCat).sort((p, q) => q[1] - p[1])[0]; o.push(`${hm(D.ot)} of the day was past ${D.otWhy === 'bedtime' ? 'your bedtime' : '16 h awake'}${top ? `, most of it ${name(top[0])}` : ''}.`); }
    if (D.cat.stuck) o.push(`Stuck: ${hm(D.cat.stuck)} in total.`);
    if (D.untapped >= 1) o.push(`${hm(D.untapped)} was unplanned time.`);
    return o.slice(0, 4);
  }
  function obsWeek(W, name, ids) {
    const o = [];
    if (!W.hasData) return o;
    const long = W.days.filter(d => d.over16 >= 1);
    if (long.length) o.push(`${long.length} ${long.length === 1 ? 'day' : 'days'} went past 16 h awake (${long.map(d => WD[weekday(d.key)] + ' +' + hm(d.over16)).join(', ')}).`);
    const nights = W.days.filter(d => d.bedActual != null), late = nights.filter(d => d.bedActual - d.bedPlan > 30);
    if (nights.length) o.push(`Bedtime was more than 30 min later than planned on ${late.length} of ${nights.length} ${nights.length === 1 ? 'night' : 'nights'} with a sleep tap.`);
    const b = biggestDiff(W.cat, W.plan, ids);
    if (b) o.push(`${name(b.id)}: ${hm(W.cat[b.id] || 0)}, ${hm(Math.abs(b.d))} ${b.d > 0 ? 'above' : 'below'} the week plan.`);
    if (W.cat.stuck) { const top = W.days.slice().sort((p, q) => (q.cat.stuck || 0) - (p.cat.stuck || 0))[0]; o.push(`Stuck: ${hm(W.cat.stuck)} in total, ${hm(top.cat.stuck)} of it on ${WD[weekday(top.key)]}.`); }
    return o.slice(0, 4);
  }
  function obsMonth(TR, name, ids) {
    const o = [], have = TR.filter(w => w.hasData && !w.partial);
    if (have.length < 2) return o;
    const f = have[0], l = have[have.length - 1], weeks = have.length;
    let best = null;
    ids.forEach(id => { const d = (l.cat[id] || 0) - (f.cat[id] || 0); if (Math.abs(d) >= 60 && (!best || Math.abs(d) > Math.abs(best.d))) best = { id, d }; });
    if (best) o.push(`${name(best.id)} went from ${hm(f.cat[best.id] || 0)} to ${hm(l.cat[best.id] || 0)} a week over ${weeks} weeks.`);
    if ((f.cat.stuck || 0) !== (l.cat.stuck || 0) && (!best || best.id !== 'stuck')) o.push(`Stuck went from ${hm(f.cat.stuck || 0)} to ${hm(l.cat.stuck || 0)} a week.`);
    if (f.bed != null && l.bed != null && Math.abs(f.bed - l.bed) >= SAME) o.push(`Average bedtime moved from ${clock(f.bed)} to ${clock(l.bed)}.`);
    return o.slice(0, 4);
  }

  const api = { MIN, AWAKE_MAX, dayKey, addDays, weekday, weekStart, monthStart, daysInMonth, addMonths, daysBetween, midnightMs, dayStartMs,
    fmtDay, fmtDate, fmtMonth, WD, hm, clock, T, diffTxt, catOf, subResolver, clip, planFor, planSegs, planByCat,
    summarizeDay, summarizeRange, summarizeWeek, summarizeMonth, trends, wk, effWk, dirOf, goalMinutes, goalsMonth, goalsUntil, paceLine,
    obsDay, obsWeek, obsMonth };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TBOverviews = api;
})(typeof self !== 'undefined' ? self : this);
