// engine/groundTreatment.mjs — the dish's ground treatment, shared by the creature builders and the
// beast builder. It lives in its own module (not creature.js) because beastBuilder imports it, and
// creature.js now imports creatureRig.js (#2168's Davis deal) whose graph reaches beastBuilder —
// keeping this function here breaks that import cycle for every entry order.
import { applyLean } from './kernel/color/index.js';
import { snapPair, snaps } from './groundSnap.js';
import { nudgeAxis } from './groundNudge.js';

const num01 = (v) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

/**
 * The dish's ground treatment for one moth (Matt, 2026-10-13, option A): the moth obeys the SAME dials the marks do
 * (GROUND lean, EDGE nudge, SNAP; SHADOW is the layer's and reaches it for free), through the same functions, so it
 * sits in the picture the way the marks do. `ground` is `{ dish, lean, nudge, snap, shadow }` where `dish` carries
 * { ground, groundRoles, groundCell } for this layer, or null when the layer rests on no ground (then, like a mark, the
 * moth gets nothing and is exactly as before).
 *
 * Returns { dx, dy, recolor(color, accent), halo } for a moth centred at (x, y): the EDGE nudge as an offset, the
 * recolouring (SNAP takes a tile colour exactly, else LEAN mixes toward the tile's colour), and the halo colour, which
 * becomes the tile's own colour so the outline stops reading as a sticker.
 */
export function groundTreatment(ground, x, y, slot, seed, seedOffsets = null) {
  const out = { dx: 0, dy: 0, recolor: (c, a) => [c, a], halo: null };
  if (!ground || !ground.dish) return out;
  const d = ground.dish;
  const lean = num01(ground.lean);
  const snap = num01(ground.snap);
  const nudge = num01(ground.nudge);
  if (nudge > 0 && typeof d.groundCell === 'function') {
    const c = d.groundCell(x, y);
    if (c && c.size > 0) {
      out.dx = nudgeAxis(c.u, nudge) * c.size;
      out.dy = nudgeAxis(c.v, nudge) * c.size;
    }
  }
  const tile =
    (lean > 0 || snap > 0 || num01(ground.shadow) > 0) && typeof d.ground === 'function' ? d.ground(x, y) : null;
  const roles = snap > 0 && typeof d.groundRoles === 'function' ? d.groundRoles(x, y) : null;
  // the whole moth snaps or does not, by its own slot in the same fixed per-seed set the marks use (an index past them)
  const snapped = !!(roles && roles.length) && snaps(seed >>> 0, 0x40000 + slot, snap, seedOffsets);
  if (snapped)
    out.recolor = (c, a) => {
      const s = snapPair(c, a, roles);
      return [s.color, s.accent];
    };
  else if (lean > 0 && typeof tile === 'string') out.recolor = (c, a) => [applyLean(c, tile, lean), a];
  if (typeof tile === 'string') out.halo = tile;
  return out;
}
