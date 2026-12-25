/* Time Budget – all-day events and public holidays (v0.11.013 F-109). Load before plan_engine.js.
   Browser: window.TBHolidays · Node: require('../app/data/holidays.js')

   Records (TBData, synced):
     holiday_list 'main'  { country, region, year, at, days: [{ date, name, t }] }   t = the date runs on the day type Holiday
     allday_event         one per event and day { id: 'ga_<event>_<date>', date, d, sourceId, source: 'google' } (calendar.logic.js writes them)
   Old allday_hidden records (the ✕ of v0.11.013) are ignored since v0.12.001 (F-122).
   Settings: holiday_country ('' = off), holiday_region ('' = national holidays only), allday_show (false = no all-day events; holidays stay).
   All-day events and holiday names take no time: nothing of the plan or goal maths reads them.
   The only server: openholidaysapi.org (no key), asked only once a country is chosen: country, region, language, dates. */
(function (root) {
  'use strict';
  const API = 'https://openholidaysapi.org', LANG = 'EN', RKEY = 'sam10.timeBudget.records';
  const MAX_AGE = 30 * 864e5;
  const SOURCE_NOTE = { name: 'OpenHolidays (ODbL)', url: 'https://www.openholidaysapi.org/en/' };
  /* The countries the service covers (its /Countries list, 2026-12). Kept here so that nothing is requested before a country
     is chosen; after a choice the list is read again from the service. */
  const COUNTRIES = [['AL', 'Albania'], ['AD', 'Andorra'], ['AT', 'Austria'], ['BY', 'Belarus'], ['BE', 'Belgium'], ['BR', 'Brazil'], ['BG', 'Bulgaria'],
    ['HR', 'Croatia'], ['CZ', 'Czechia'], ['EE', 'Estonia'], ['FR', 'France'], ['DE', 'Germany'], ['HU', 'Hungary'], ['IE', 'Ireland'], ['IT', 'Italy'],
    ['LV', 'Latvia'], ['LI', 'Liechtenstein'], ['LT', 'Lithuania'], ['LU', 'Luxembourg'], ['MT', 'Malta'], ['MX', 'Mexico'], ['MD', 'Moldova'],
    ['MC', 'Monaco'], ['NL', 'Netherlands'], ['PL', 'Poland'], ['PT', 'Portugal'], ['RO', 'Romania'], ['SM', 'San Marino'], ['RS', 'Serbia'],
    ['SK', 'Slovakia'], ['SI', 'Slovenia'], ['ZA', 'South Africa'], ['ES', 'Spain'], ['SE', 'Sweden'], ['CH', 'Switzerland'], ['VA', 'Vatican City']]
    .map(([code, name]) => ({ code, name }));

  const pad = n => String(n).padStart(2, '0');
  const addDays = (iso, n) => { const [y, m, d] = iso.split('-').map(Number), t = new Date(Date.UTC(y, m - 1, d + n)); return t.getUTCFullYear() + '-' + pad(t.getUTCMonth() + 1) + '-' + pad(t.getUTCDate()); };
  const textOf = list => { const a = list || []; const x = a.find(n => n.language === LANG) || a[0]; return x ? String(x.text || '').trim() : ''; };

  // ---------- the service ----------
  const qs = p => Object.keys(p).filter(k => p[k]).map(k => k + '=' + encodeURIComponent(p[k])).join('&');
  const url = {
    countries: () => API + '/Countries?' + qs({ languageIsoCode: LANG }),
    regions: country => API + '/Subdivisions?' + qs({ countryIsoCode: country, languageIsoCode: LANG }),
    holidays: (country, region, from, to) => API + '/PublicHolidays?' + qs({ countryIsoCode: country, subdivisionCode: region, languageIsoCode: LANG, validFrom: from, validTo: to })
  };
  const byName = (a, b) => a.name.localeCompare(b.name);
  const parseCountries = json => (json || []).map(c => ({ code: c.isoCode, name: textOf(c.name) || c.isoCode })).filter(c => c.code).sort(byName);
  const parseRegions = json => (json || []).map(r => ({ code: r.code, name: textOf(r.name) || r.shortName || r.code, children: parseRegions(r.children) })).filter(r => r.code).sort(byName);
  // → the path [top, …, node] to a region code in the tree, or []
  function regionPath(tree, code) {
    for (const r of tree || []) {
      if (r.code === code) return [r];
      const p = regionPath(r.children, code); if (p.length) return [r].concat(p);
    }
    return [];
  }
  /* The answer of /PublicHolidays → [{ date, name }], one per date. Days off only (no half days, no optional or school days).
     A holiday counts when it is nationwide or names the chosen region (or one above it): the service also lists
     the holidays of single places inside the region, and without a region those of every region. */
  function parseHolidays(json, region) {
    const by = {};
    (json || []).forEach(h => {
      if (!h || !h.startDate || (h.type && h.type !== 'Public' && h.type !== 'Bank') || h.temporalScope === 'HalfDay') return;
      const here = h.nationwide || (!!region && (h.subdivisions || []).some(s => region === s.code || region.startsWith(s.code + '-')));
      const name = textOf(h.name); if (!here || !name) return;
      for (let d = h.startDate, n = 0; d <= (h.endDate || h.startDate) && n < 40; d = addDays(d, 1), n++) {
        const l = by[d] = by[d] || []; if (!l.includes(name)) l.push(name);
      }
    });
    return Object.keys(by).sort().map(date => ({ date, name: by[date].join(' · ') }));
  }

  /* The stored list after a refresh (or, with fetched = [], after the choice changed or was switched off).
     Past dates that ran as Holiday stay as they are. running = something was already tapped today: today stays as it is. */
  function mergeDays(old, fetched, today, running) {
    const keep = (old || []).filter(x => (x.t && x.date < today) || (running && x.date === today));
    const have = new Set(keep.map(x => x.date));
    const add = (fetched || []).filter(x => !have.has(x.date))
      .map(x => ({ date: x.date, name: x.name, t: x.date > today || (x.date === today && !running) }));
    return keep.concat(add).sort((a, b) => a.date.localeCompare(b.date));
  }

  /* deps: data (TBData), fetch, today() → app day 'YYYY-MM-DD', now() → ms, online() → boolean */
  function createService(deps) {
    const data = deps.data, now = deps.now || (() => Date.now());
    let busy = null, again = false;
    const choice = () => {
      const country = String(data.setting('holiday_country', '') || ''), region = String(data.setting('holiday_region', '') || '');
      return { country, region: country && region.startsWith(country + '-') ? region : '' };
    };
    const running = today => {
      const [y, m, d] = today.split('-').map(Number), [h, mi] = String(data.setting('daystart', '04:00')).split(':').map(Number);
      const from = new Date(y, m - 1, d, h || 0, mi || 0).getTime();
      return data.entries().some(e => e.start >= from);
    };
    const same = (a, b) => a.country === b.country && a.region === b.region;
    async function once() {
      const c = choice(), today = deps.today();
      let rec = data.get('holiday_list', 'main');
      const changed = rec ? !same(rec, c) : !!c.country;
      if (changed && rec) rec = data.put('holiday_list', { id: 'main', country: c.country, region: c.region, year: 0, at: 0, days: mergeDays(rec.days, [], today, running(today)) });
      if (!c.country) return 'off';
      const year = +today.slice(0, 4);
      if (!changed && rec && rec.at && rec.year === year && now() - rec.at < MAX_AGE) return 'fresh';
      if (deps.online && !deps.online()) return 'offline';
      let fetched;
      try {
        const res = await deps.fetch(url.holidays(c.country, c.region, year + '-01-01', (year + 1) + '-12-31'));
        if (!res.ok) return 'failed';
        const json = await res.json(); if (!Array.isArray(json)) return 'failed';
        fetched = parseHolidays(json, c.region);
      } catch (e) { return 'failed'; }   // the old list stays
      if (!same(choice(), c)) { again = true; return 'changed'; }
      const cur = data.get('holiday_list', 'main');
      data.put('holiday_list', { id: 'main', country: c.country, region: c.region, year, at: now(), days: mergeDays(cur ? cur.days : [], fetched, deps.today(), running(deps.today())) });
      return 'updated';
    }
    function update() {
      if (busy) { again = true; return busy; }
      busy = (async () => { let r; do { again = false; r = await once(); } while (again); return r; })().finally(() => { busy = null; });
      return busy;
    }
    return { update };
  }

  // ---------- what a date shows ----------
  let source = null, lastRaw, lastList = null;
  function browserList() {
    let raw = null; try { raw = root.localStorage.getItem(RKEY); } catch (e) { return null; }
    if (raw !== lastRaw) {
      lastRaw = raw;
      try { const r = JSON.parse(raw).holiday_list.main; lastList = r && !r.deleted ? r : null; } catch (e) { lastList = null; }
    }
    return lastList;
  }
  const list = () => (source ? source() : browserList());
  const use = fn => { source = fn; };   // tests: where the stored list comes from
  // does this date run on the day type Holiday (when it has no own day type)?
  const typeDay = iso => { const l = list(); return !!(l && l.days && l.days.some(x => x.date === iso && x.t)); };
  const holidayOn = (rec, iso) => ((rec && rec.days) || []).find(x => x.date === iso) || null;
  const holidayId = x => 'hol_' + x.date + '_' + x.name.replace(/[^A-Za-z0-9]+/g, '-');

  // → [{ id, date, title, kind: 'holiday'|'event' }] of one date: the holiday first, then by title
  function items(iso, rec, events) {
    const h = holidayOn(rec, iso);
    const out = (events || []).filter(e => e.date === iso).map(e => ({ id: e.id, date: iso, title: e.d || 'All-day event', kind: 'event' }))
      .sort((a, b) => a.title.localeCompare(b.title));
    if (h) out.unshift({ id: holidayId(h), date: iso, title: h.name, kind: 'holiday' });
    return out;
  }
  // the events to show: none when "Show all-day events" is off (they stay stored)
  const eventsOf = TB => (TB.setting('allday_show', true) === false ? [] : TB.list('allday_event'));
  const dayItems = (TB, iso) => items(iso, TB.get('holiday_list', 'main'), eventsOf(TB));

  const api = { API, LANG, COUNTRIES, SOURCE_NOTE, MAX_AGE, url, parseCountries, parseRegions, regionPath, parseHolidays, mergeDays, createService, use, typeDay, holidayId, items, eventsOf, dayItems };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TBHolidays = api;
})(typeof self !== 'undefined' ? self : this);
