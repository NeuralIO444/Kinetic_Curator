// engine/castLive.js — Casting C4 (#2599; spec docs/design/casting-spec.md §3–§4): the live seam. One pure function the
// live resolver and the studio still share: given a layer's resolved placement inputs, run the layout's own stage A
// (zone-free), hand those points to castStage, and return the cast record buildPlacements takes (or null = CAST off).
// Held per layer by the caller (castHold) so a steady frame never recasts; the cast is a pure function of its inputs,
// so a held cast and a fresh one are always equal (the hold is a saving, never a source of truth).
import { computeGeometrySoA } from './placement.js';
import { castStage } from './castStage.js';
import { heroRoleOf, sanitizeCast, CAST_COUNT_DEFAULT, CAST_ROOM_DEFAULT } from './cast.js';
import { clampCount } from './buildPlacements.js';

export { isCastHeroKey } from './cast.js';

const idsOf = (pool) => (Array.isArray(pool) ? pool.map((a) => a && a.id).join(',') : '');

/** The signature a held cast is good for: everything castStage reads. Cheap string, compared by equality. */
function castSignature({ layoutParams, seed, seedOffsets, activeAssets, canvasW, canvasH, count, room, hold }) {
  const lp = layoutParams || {};
  // The armed poem carries its stamps (large): it is serialised once per form object, not once per frame.
  let formSig = null;
  if (lp.fieldForm) {
    if (hold && hold.formRef === lp.fieldForm) formSig = hold.formSig;
    else {
      formSig = JSON.stringify(lp.fieldForm);
      if (hold) {
        hold.formRef = lp.fieldForm;
        hold.formSig = formSig;
      }
    }
  }
  return JSON.stringify([
    lp.mode,
    lp.count,
    lp.jitter,
    lp.density,
    lp.zTiers,
    lp.bleed,
    lp.mirror,
    lp.scale,
    formSig,
    lp.phylloDivergence,
    lp.lsysDepth,
    lp.lsysAngle,
    lp.attractorCount,
    lp.attractorRadius,
    seed,
    seedOffsets || null,
    idsOf(activeAssets),
    canvasW,
    canvasH,
    count,
    room,
  ]);
}

/**
 * The cast for one layer, or null when CAST is off / the layout is a live swarm (no stage A) / the pool has no hero.
 *
 *   castOn          the scene's CAST gate (false/absent → null: the pipeline runs exactly as it did)
 *   hold            the caller's per-layer holder `{}` — reused while the signature stands
 *   locks           heroes held from an earlier cast (C9); absent → none
 */
export function castForLayer({
  castOn,
  layoutParams,
  seed,
  seedOffsets = null,
  activeAssets,
  caps,
  canvasW,
  canvasH,
  hold = null,
  locks = null,
}) {
  if (castOn !== true || !layoutParams || !Array.isArray(activeAssets)) return null;
  if (!activeAssets.some((a) => a && heroRoleOf(a) === 'hero')) return null;
  const lp = layoutParams;
  const count = Number.isFinite(lp.castCount) ? lp.castCount : CAST_COUNT_DEFAULT;
  const room = Number.isFinite(lp.castRoom) ? lp.castRoom : CAST_ROOM_DEFAULT;
  const sig = castSignature({ layoutParams: lp, seed, seedOffsets, activeAssets, canvasW, canvasH, count, room, hold });
  if (hold && !locks && hold.sig === sig) return hold.cast;
  const mirrorState = typeof lp.mirror === 'boolean' ? (lp.mirror ? 'x' : 'off') : (lp.mirror ?? 'off');
  const safeCount = caps ? clampCount(lp.count, mirrorState, caps) : lp.count;
  const points = computeGeometrySoA({
    mode: lp.mode,
    count: Math.ceil(safeCount),
    seed,
    seedOffsets,
    jitter: lp.jitter,
    density: lp.density,
    zTiers: lp.zTiers,
    bleed: lp.bleed,
    canvasW,
    canvasH,
    phylloDivergence: lp.phylloDivergence,
    lsysDepth: lp.lsysDepth,
    lsysAngle: lp.lsysAngle,
    attractorCount: lp.attractorCount ?? 0,
    attractorRadius: lp.attractorRadius,
  });
  const cast = sanitizeCast(
    castStage({
      points,
      pool: activeAssets,
      count,
      room,
      poem: lp.fieldForm || null,
      scaleRange: Array.isArray(lp.scale) ? lp.scale : lp.scale && lp.scale.x ? lp.scale.x : null,
      symmetry: mirrorState === 'off' ? null : mirrorState,
      seed,
      seedOffsets,
      canvasW,
      canvasH,
      locks,
    }),
  );
  if (hold) {
    hold.sig = sig;
    hold.cast = cast;
  }
  return cast;
}
