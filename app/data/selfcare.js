/* Settings "Self care: how thorough?" (key selfcare: log = default · dontcare), 04l 2026-12-01; fixed in 04q5 2026-12-03.
   The setting is about BODY CARE (hygiene, toilet …), the "Body care" activity under Chores (a05), not the Self Care tile (a03: Sofa, TV, Walk).
   dontcare = Body care is not tapped and is counted automatically in the short gaps between activities:
   an unplanned stretch (the ? tile the app started on its own) that ends after at most `gap` minutes (Settings "Gaps shorter than", default 10)
   becomes Chores → Body care, approved, src 'selfcare'. Longer stretches stay unplanned time. Stuck you tapped yourself is never changed.
   04q5 bug fix (Samuel 2026-12-03, Self Care tile vanished from Pick): no setting ever hides a tile; pickTiles returns all tiles. */
(function (root) {
  'use strict';
  const SELF = 'a03';                                   // Self Care tile (internal id kept from "Chill"); never hidden, never auto-filled
  const BODY = { tile: 'a05', detail: 'Body care' };    // where short gaps go in "Don't care"
  const on = v => v === 'dontcare';
  const isAutoUnplanned = e => !!e && e.tile === 'stuck' && e.src === 'unplanned';
  // true + changes e when the stretch e (ending at `end`) counts as Body care
  function absorb(e, end, o) {
    o = o || {};
    if (!on(o.selfcare) || !isAutoUnplanned(e)) return false;
    const lim = (parseFloat(o.gap) > 0 ? parseFloat(o.gap) : 10) * 60000;
    if (!(end >= e.start) || end - e.start > lim) return false;
    e.tile = BODY.tile; e.detail = BODY.detail; e.src = 'selfcare'; e.approved = true;
    return true;
  }
  // Kept for callers: every tile stays in Pick, whatever the setting (Body care is an activity, not a tile).
  const pickTiles = (all) => all.slice();
  const api = { SELF, BODY, on, absorb, pickTiles };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TBSelfCare = api;
})(typeof self !== 'undefined' ? self : this);
