// engine/castLive.js — Casting C4 (#2599; spec docs/design/casting-spec.md §3–§4): the live seam. One pure function the
// live resolver and the studio still share: given a layer's resolved placement inputs, run the layout's own stage A
// (zone-free), hand those points to castStage, and return the cast record buildPlacements takes (or null = CAST off).
// Held per layer by the caller (castHold) so a steady frame never recasts; the cast is a pure function of its inputs,
// so a held cast and a fresh one are always equal (the hold is a saving, never a source of truth).
import { computeGeometrySoA } from './placement.js';
import { castStage } from './castStage.js';
import {
  heroRoleOf,
  heroKindOf,
  sanitizeCast,
  CAST_COUNT_DEFAULT,
  CAST_ROOM_DEFAULT,
  CAST_MAX,
  CAST_SUPPORT_STEP,
  supportStepFor,
} from './cast.js';
import { pickFillOutline } from './fillShape.mjs'; // #2980
import { mutePool } from './castHand.js';
import { clampCount } from './buildPlacements.js';

export { isCastHeroKey } from './cast.js';

const idsOf = (pool) => (Array.isArray(pool) ? pool.map((a) => a && a.id).join(',') : '');

/** The signature a held cast is good for: everything castStage reads. Cheap string, compared by equality. */
function castSignature({
  layoutParams,
  seed,
  seedOffsets,
  activeAssets,
  canvasW,
  canvasH,
  count,
  room,
  hold,
  epoch = 0,
  deal = 0,
  lockSlots = null,
  support = CAST_SUPPORT_STEP,
  muted = null,
  leanMap = null,
  outline = null,
}) {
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
    // C9 (#2604) — appended only when a QUEEN recast or a lock stands, so a stamp from before C9 still matches.
    ...(lp.layoutLaw ? ['law', lp.layoutLaw] : []), // #2924 — only when a layout law stands
    ...(lp.gaussianSigma ? ['sigma', lp.gaussianSigma] : []), // #2930 — only when GAUS SPREAD is set
    ...(outline ? ['fill', outline.key] : []), // #2980 — only under FILL
    ...(lp.phylloForm ? ['phyllo', lp.phylloForm] : []), // #2931 — only when a PHYLLO preset is set
    ...(epoch > 0 || (lockSlots && lockSlots.length) ? [epoch, lockSlots || null] : []),
    ...(leanMap ? ['lean', Object.entries(leanMap).sort(([a], [b]) => (a < b ? -1 : 1))] : []), // #2691 — only when a style leans
    ...(muted ? ['mute', muted] : []), // C11 — only when the hand has muted something
    ...(support !== CAST_SUPPORT_STEP ? ['support', support] : []), // C10 — only when DAVIS has stepped the contrast
    ...(deal > 0 ? ['deal', deal] : []), // the deal-on-enable slice (2728) — only when a turn-on deal stands
  ]);
}

/** The lean map as castStage reads it: `{ [style]: multiplier ≥ 0 }`, junk dropped; null when nothing leans (so the pick is today's). */
function cleanLean(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  for (const [k, v] of Object.entries(raw)) if (typeof k === 'string' && k && Number.isFinite(v) && v >= 0) out[k] = v;
  return Object.keys(out).length ? out : null;
}

/** The cast's seed for a QUEEN recast epoch: epoch 0 IS the seed (byte-identical), later epochs fold in a fixed odd constant. */
export const castSeedFor = (seed, epoch) => (epoch > 0 ? (seed ^ Math.imul(epoch, 0x9e3779b1)) >>> 0 || 1 : seed);

/**
 * The cast for one layer, or null when CAST is off / the layout is a live swarm (no stage A) / the pool has no hero.
 *
 *   castOn          the scene's CAST gate (false/absent → null: the pipeline runs exactly as it did)
 *   hold            the caller's per-layer holder `{}` — reused while the signature stands
 *   locks           heroes held from an earlier cast (C9); absent → none
 *   epoch           C9 (#2604) — the QUEEN's recast count: a new epoch is a new cast (the seed folds it in); 0 → today
 *   deal            the deal-on-enable slice (2728) — the loop's count of CAST turn-ons: each off→on deals one fresh
 *                   cast, folded into the seed by the same castSeedFor the epoch uses (a press's reseed, cast-scoped);
 *                   0 / absent → the standing derivation, byte-identical
 *   steps           C10 (#2605) — TASTE's recorded steps `{ count, room, contrast }` (counts of steps handed to LOIS / DAVIS): the
 *                   effective count and room move by them (the signature sees that), the supporting scale by supportStepFor
 *   lean            #2691 — the hero-style weights (`heroStyleWeights`: chapter style 2, each Voice style +1) as castStage's `lean`:
 *                   a multiplier per style over the pool's own selection weights; absent or empty → the pick as before
 *   mute            C11 (#2606) — the Cast list's muted kinds (`['construct', 'type', …]`): dropped from the NEXT cast
 *   lockSlots       C9 — hero slots the hand pinned: a recast keeps those heroes (slot, asset, spot) from the standing cast
 *   stamp           C6 (#2601): the take's recorded `{ sig, cast }` for this layer. A stamp whose signature is the one the
 *                   inputs give is read verbatim and never re-derived (replay); a stamp for other inputs (a recast) is
 *                   ignored and the cast is derived afresh.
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
  stamp = null,
  epoch = 0,
  deal = 0,
  lockSlots = null,
  steps = null,
  mute = null,
  lean = null,
  uploads = null, // #2980 — the player's own marks, for the FILL layout
  library = null, // #2980 — every mark there is
}) {
  if (castOn !== true || !layoutParams || !Array.isArray(activeAssets)) return null;
  if (!activeAssets.some((a) => a && heroRoleOf(a) === 'hero')) return null;
  const lp = layoutParams;
  const st = steps && typeof steps === 'object' ? steps : null;
  const count0 = Number.isFinite(lp.castCount) ? lp.castCount : CAST_COUNT_DEFAULT;
  const room0 = Number.isFinite(lp.castRoom) ? lp.castRoom : CAST_ROOM_DEFAULT;
  const count =
    st && Number.isFinite(st.count) && st.count ? Math.min(CAST_MAX, Math.max(0, count0 + st.count)) : count0;
  const room = st && Number.isFinite(st.room) && st.room ? Math.min(1, Math.max(0, room0 + st.room)) : room0;
  const support = supportStepFor(st ? st.contrast : 0);
  const leanMap = cleanLean(lean);
  const muted = Array.isArray(mute) && mute.length ? [...mute].filter((x) => typeof x === 'string').sort() : null;
  const ep = Number.isFinite(epoch) && epoch > 0 ? Math.floor(epoch) : 0;
  const dl = Number.isFinite(deal) && deal > 0 ? Math.floor(deal) : 0;
  const slots =
    Array.isArray(lockSlots) && lockSlots.length ? [...lockSlots].filter((x) => typeof x === 'string').sort() : null;
  const outline =
    lp.mode === 'fill'
      ? pickFillOutline({ chosen: lp.fillShape, uploaded: uploads, library, pool: activeAssets, seed })
      : null;
  const sig = castSignature({
    layoutParams: lp,
    seed,
    seedOffsets,
    activeAssets,
    canvasW,
    canvasH,
    count,
    room,
    hold,
    epoch: ep,
    deal: dl,
    lockSlots: slots,
    support,
    muted,
    leanMap,
    outline,
  });
  if (!locks && stamp && stamp.sig === sig) {
    const stamped = sanitizeCast(stamp.cast);
    if (stamped) {
      if (hold) {
        hold.sig = sig;
        hold.cast = stamped;
      }
      return stamped;
    }
  }
  if (hold && !locks && hold.sig === sig) return hold.cast;
  // C9 — a pinned slot keeps its hero through any recast (a press, the QUEEN): the standing cast's hero, by slot.
  const pinned = slots && hold && hold.cast ? hold.cast.heroes.filter((h) => slots.includes(h.slot)) : null;
  const useLocks = locks || (pinned && pinned.length ? pinned : null);
  const mirrorState = typeof lp.mirror === 'boolean' ? (lp.mirror ? 'x' : 'off') : (lp.mirror ?? 'off');
  const safeCount = caps ? clampCount(lp.count, mirrorState, caps) : lp.count;
  // 2728 — the deal folds after the epoch through the same castSeedFor: dl 0 is the identity, so an undealt cast
  // derives exactly as today; each turn-on deal re-seeds the cast (and only the cast), as a press's reseed would.
  const dealSeed = castSeedFor(castSeedFor(seed, ep), dl);
  const points = computeGeometrySoA({
    mode: lp.mode,
    count: Math.ceil(safeCount),
    seed: dealSeed,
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
    layoutLaw: lp.layoutLaw,
    gaussianSigma: lp.gaussianSigma,
    phylloForm: lp.phylloForm,
    fillShape: outline, // #2980
    attractorCount: lp.attractorCount ?? 0,
    attractorRadius: lp.attractorRadius,
  });
  const cast = sanitizeCast(
    castStage({
      points,
      pool: muted ? mutePool(activeAssets, muted, heroKindOf) : activeAssets, // C11 — muted kinds leave the next cast
      count,
      room,
      poem: muted && (muted.includes('type') || muted.includes('heroes')) ? null : lp.fieldForm || null,
      scaleRange: Array.isArray(lp.scale) ? lp.scale : lp.scale && lp.scale.x ? lp.scale.x : null,
      symmetry: mirrorState === 'off' ? null : mirrorState,
      seed: dealSeed,
      seedOffsets,
      canvasW,
      canvasH,
      locks: useLocks,
      supportStep: support,
      lean: leanMap,
    }),
  );
  if (hold) {
    hold.sig = sig;
    hold.cast = cast;
    hold.derived = (hold.derived || 0) + 1; // how many times this layer's cast was derived (a stamped replay derives none)
  }
  return cast;
}

const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);

/**
 * C9 — the swap ease (the gait-swap rule: no one-frame snap). A hero in the same slot with the same asset glides from
 * where it stood to where it goes; a hero that is new grows in from nothing; one that left shrinks away. Zones follow the
 * eased heroes. Pure: `t` 0..1 (smoothstepped here); 1 → `to` itself.
 */
export function easeCast(from, to, t) {
  if (!to) return to;
  if (!from || t >= 1) return to;
  const k = smooth(Math.max(0, Math.min(1, t)));
  const fromBySlot = new Map(from.heroes.map((h) => [h.slot, h]));
  const heroes = to.heroes.map((h) => {
    const f = fromBySlot.get(h.slot);
    if (!f) return { ...h, scale: h.scale * k };
    if (f.assetId !== h.assetId) return { ...h, scale: h.scale * k }; // the new asset grows in at its spot
    return {
      ...h,
      x: lerp(f.x, h.x, k),
      y: lerp(f.y, h.y, k),
      scale: lerp(f.scale, h.scale, k),
      room: lerp(f.room, h.room, k),
    };
  });
  // Zones: the eased heroes' keep-outs (ordinary marks never sit under a mid-glide hero); the type zone is not a hero's glide.
  const zones = to.zones.map((z, i) => {
    const f = from.zones[i];
    return f ? { x: lerp(f.x, z.x, k), y: lerp(f.y, z.y, k), r: lerp(f.r, z.r, k) } : z;
  });
  return { ...to, heroes, zones };
}

/**
 * C9 — the per-layer ease state `ez` (the caller's `{}`), stepped once a frame on the BASE cast (the stamped one — the
 * stamp never carries the eased frame, so replay re-eases from the same inputs). `recast = { epoch, beatMs }` is the QUEEN's
 * input; a new epoch starts an ease over one beat from what was shown. Anything else that changes the cast (a press)
 * snaps — presses recast immediately.
 */
export function castEaseStep(ez, base, { sig, recast = null, nowMs }) {
  if (!ez || !base) return base;
  const epoch = recast && Number.isFinite(recast.epoch) ? recast.epoch : 0;
  if (ez.sig !== sig) {
    const queenRecast = ez.sig !== undefined && epoch > (ez.epoch || 0) && recast && recast.beatMs > 0;
    ez.from = queenRecast ? ez.shown || null : null;
    ez.startMs = nowMs;
    ez.ms = queenRecast ? recast.beatMs : 0;
    ez.sig = sig;
  }
  ez.epoch = epoch;
  const t = ez.ms > 0 ? (nowMs - ez.startMs) / ez.ms : 1;
  const shown = ez.from && t < 1 ? easeCast(ez.from, base, t) : base;
  ez.shown = shown;
  return shown;
}

/** #2957 — the test still rewinds the caller's clock: `at` maps the moment an ease began (gl/liveResolve.mjs restamp). */
export function castEaseRestamp(ez, at) {
  if (ez && Number.isFinite(ez.startMs)) ez.startMs = at(ez.startMs);
}
