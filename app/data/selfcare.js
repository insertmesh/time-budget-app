/* Settings "Self care: how thorough?" (key selfcare: log = default · dontcare), 04l 2026-12-01.
   dontcare = Self care is not tapped (its tile is left out of Pick) and is counted automatically in the short gaps between activities:
   an unplanned stretch (the ? tile the app started on its own) that ends after at most `gap` minutes (Settings "Gaps shorter than", default 10)
   becomes Self care, approved, src 'selfcare'. Longer stretches stay unplanned time. Stuck you tapped yourself is never changed. */
(function (root) {
  'use strict';
  const SELF = 'a03';                                   // Self Care (internal id kept from "Chill")
  const on = v => v === 'dontcare';
  const isAutoUnplanned = e => !!e && e.tile === 'stuck' && e.src === 'unplanned';
  // true + changes e when the stretch e (ending at `end`) counts as Self care
  function absorb(e, end, o) {
    o = o || {};
    if (!on(o.selfcare) || !isAutoUnplanned(e)) return false;
    const lim = (parseFloat(o.gap) > 0 ? parseFloat(o.gap) : 10) * 60000;
    if (!(end >= e.start) || end - e.start > lim) return false;
    e.tile = SELF; e.detail = null; e.src = 'selfcare'; e.approved = true;
    return true;
  }
  const pickTiles = (all, selfcare) => on(selfcare) ? all.filter(k => k !== SELF) : all.slice();
  const api = { SELF, on, absorb, pickTiles };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TBSelfCare = api;
})(typeof self !== 'undefined' ? self : this);
