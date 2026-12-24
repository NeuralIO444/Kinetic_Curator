// engine/creature.js — #1355 / #1206 Phase 3 step 4: the first creature, the MOTH. Pure but for its own grow-in ages.
//
// #2168 (Matt, 2026-11-13): the moth is now a pure RIG, like the creatures and the beast. A formed pin
// (curator/formation.js decided it) becomes an invisible rig (engine/mothRig.mjs converts the moth
// skeleton into a mobile figure; Motion Core's poseFigure poses it) and every visible part is DEALT
// FROM THE STAGE by Davis's role deal (engine/creatureRig.js dealPart / dealBodyPart) and rides its
// bone rigidly — body included (ruling 2: nothing of its own remains but the rig). The mesh-bent wings
// (wingWarp skinning) and the feather fan are retired from the moth: no item leaves with a mesh, and
// no fan parts are grown. The moth's colour law is the STAGE-colour law (the #2568 figure law): the
// parts wear a coherent swatch family picked from the stage palette by role (figureInkFamily) — the
// old law that ranked swatches by vividness so the moth would NOT read as stage material is gone.
// Ruling 6: this rewrites old takes too — there is no gate; a recorded take replays through the new
// builder and draws the rig moth. The Governor's rungs stand on the rig like every other family's
// (engine/mothRig.mjs mothRigShed: tips shed, then rest-pose freeze, then body alone).
// Everything is a function of the resolver's input and its own frame count: no clock, no chance, so a
// recorded take replays the same moth.
import { creatureInWind } from './choreo/flockWind.mjs';
import { buildSkeleton, transformSkeleton, MOTH_SKELETON_PLAN } from './skeleton.js';
import { mothRigFromSkeleton, poseMothRig, mothRigShed, MOTH_GROUND_ASSET } from './mothRig.mjs';
import { dealPart, dealBodyPart, davisFitOf, figureInkFamily, partFillFor, LONG_BAR } from './creatureRig.js';
import { creaturePose } from './creaturePose.js';
import { glitchFrame, applyGlitch } from './glitch.js';
import { attachPointsFor } from './autoAttach.js';
import { emberField, emberSteerStep, emberRelaxStep, trailDriveField, trailSteerStep } from './emberDrive.mjs';
import { kinemePhase } from '../data/kinemes.js';
import { normalizeTraits } from './creatureTraits.mjs';
export { TRAIT_DEFAULTS, TRAIT_RANGES, normalizeTraits } from './creatureTraits.mjs';
import { groundTreatment } from './groundTreatment.mjs';
export { groundTreatment } from './groundTreatment.mjs';

/**
 * The moth's PILOT assets — no longer a wardrobe. The pilot body still lends the rig its proportions
 * (its attach points are where the skeleton's chains root, as they always were), and the pilot pair is
 * the fallback pile of one when the stage places no shapes at all to deal from (the beast's bare-bar
 * precedent: a moth alone on an empty stage still appears). On any real stage the parts are dealt.
 */
// #2168 — the moth's role-deal fit lookup, memoized module-wide: davisFitOf over the library traits
// is a pure function of the asset id, and the deal runs per frame — an uncached fitOf per bone made
// the builder's cost scale with the whole stage pile (creatureCost caught it: ~20x the declared tier).
const mothFitBase = davisFitOf(new Map());
const mothFitCache = new Map();
const mothFitOf = (id) => {
  let v = mothFitCache.get(id);
  if (v === undefined) {
    v = mothFitBase(id);
    mothFitCache.set(id, v);
  }
  return v;
};

export const MOTH_PARTS = Object.freeze({ body: 'org_pod_02', wing: 'org_leaf_02' });

/**
 * #2327 (the shared piece cap), restated for #2168 — the most items one moth can append in a frame:
 * the dealt body part, one part per rig bone (head + 4 chains x 3), and the ground disc under it; while
 * a glitch band rides the pin, two ghosts beside each part (the ground is not ghosted). The construct
 * stage counts this against the shared budget BEFORE it deals pieces, because the moths are appended
 * after it (gl/liveResolve.mjs).
 */
export const MOTH_PARTS_MAX = 14; // 1 dealt body part + 13 rig bones (mothRig.mjs MOTH_RIG_BONES_MAX) — a literal, not the import: creatureRig's graph cycles back to this module through beastBuilder, so an imported const here would evaluate before its module in some entry orders
export const MOTH_ITEMS_MAX = MOTH_PARTS_MAX + 1;
export const MOTH_ITEMS_MAX_GLITCHED = 3 * MOTH_PARTS_MAX + 1;

/**
 * An upper bound on the items createCreatureBuilder().append will add for this input: a pure function of the input
 * (the pins that grow a moth this frame — formed, not hosted by the dish creature, at a finite place). Never below
 * the real count; the caller decides whether moths may append at all (mothsAllowed).
 */
export function mothItemBound(input) {
  const pins = input && input.dishPins;
  const formed = input && input.dishFormed;
  if (!Array.isArray(pins) || !Array.isArray(formed)) return 0;
  let n = 0;
  for (let i = 0; i < pins.length; i++) {
    const pin = pins[i];
    if (!formed[i] || (input.dishHosted && input.dishHosted[i]) || !pin) continue;
    if (!Number.isFinite(pin.x) || !Number.isFinite(pin.y)) continue;
    n += input.dishGlitch && input.dishGlitch[i] ? MOTH_ITEMS_MAX_GLITCHED : MOTH_ITEMS_MAX;
  }
  return n;
}

export const MOTH = Object.freeze({
  bodyScale: 1.7, // canvas px per asset unit (an asset box is 100 units)
  wingScale: 1.7,
  spread: 58, // degrees each wing is turned out from straight up
  flap: 9, // degrees of wing beat
  flapMs: 1700, // one beat, on the loop clock
  growFrames: 45, // resolver frames from spore to full size
  // The second pair (step 5): hind wings, smaller, set lower on the body and turned further down, beating against the
  // fore pair. They grow in and shrink out over pairFrames as the crowd (curator/limbs.js) gives and takes them.
  hindScale: 0.78, // of a fore wing
  hindSpread: 122, // degrees from straight up: pointing down and out
  hindAlong: 0.45, // where on the body: this far from the side point toward the bottom point
  hindFlap: 0.7, // of the fore pair's beat, in counterphase
  pairFrames: 45, // resolver frames for a pair to grow in or out
  halo: 1.14, // the bg-coloured outline under body and wings, as a multiple of their size: it lifts the moth off a busy dish
});

const CENTRE = 50;
const TAU = Math.PI * 2;

/**
 * HOVER (Matt, 2026-10-13, option A): the moth drifts near its pin the way every asset does. It reads the SAME dials
 * and the SAME anchored clock as the assets' living-motion floor (engine/kineme.js): DRIFT sets how far it wanders,
 * BREATH how much it swells, and KINEME RATE / pause / the governor's freeze stop it exactly when they stop the
 * assets. The pin stays its home: the offset is measured from rest (anchored), so the first frame sits on the pin.
 */
export const HOVER = Object.freeze({
  reach: 0.06, // wander, as a fraction of the smaller canvas side, at DRIFT = 1 (so about 21 px at the default 0.5)
  tilt: 12, // degrees of sway of the whole body, at DRIFT = 1
  hzX: 0.09, // a slow loop: about 11 s across,
  hzY: 0.12, // 8 s up and down,
  hzTilt: 0.15, // 7 s of sway; the three never line up
  breathDepth: 0.09, // the floor's own breath: +-9% size at BREATH = 1
  breathHz: 0.11,
});

const num01 = (v) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

/**
 * One creature's hover pose from the living-motion context the resolver already builds for its layer
 * ({ driverSec, amounts: { breath, drift }, canvasW, canvasH }, or null when nothing moves).
 * Pure. Returns { dx, dy, rot, scale }: a position offset (scene units), a tilt (degrees) and a size multiplier.
 */
export function hoverPose(motion, seed, pinIndex, pin = null) {
  const rest = { dx: 0, dy: 0, rot: 0, scale: 1 };
  if (!motion || !Number.isFinite(motion.driverSec)) return rest;
  // CHOREO (#3060), garden law 14: the stage's one wind, in place of the three waves below
  if (motion.wind && pin) return creatureInWind(motion.wind, pin, pinIndex, !!motion.stillAssets?.has('creature'));
  const t = motion.driverSec;
  const a = motion.amounts || {};
  const drift = num01(a.drift);
  const breath = num01(a.breath);
  const m = Math.min(Number(motion.canvasW) || 0, Number(motion.canvasH) || 0);
  const u = (tag) => kinemePhase(seed, `moth:${tag}${pinIndex}`);
  // anchored: each wave is measured from where it stood at driver time 0, so the creature is on its pin at rest
  const wave = (hz, tag) => {
    const p = u(tag);
    return Math.sin(TAU * (hz * t + p)) - Math.sin(TAU * p);
  };
  // #1694 slice 2, Q1 (Matt's ruling): the citizen pinned still — the ANCHOR holds, the animal keeps
  // living. assetStill names the citizen ('creature', the pool entry's id — curator/creatureCitizen.js),
  // and the floor ctx already carries the still set: the home stops drifting (no dx/dy/rot) while the
  // breath scale below still breathes. Wings, limbs and band reactions live outside this pose and are
  // untouched. Both families read this one function, so one check stills both.
  const citizenStill = !!(motion.stillAssets && motion.stillAssets.has('creature'));
  if (drift > 0 && m > 0 && !citizenStill) {
    rest.dx = drift * HOVER.reach * m * wave(HOVER.hzX, 'x');
    rest.dy = drift * HOVER.reach * m * wave(HOVER.hzY, 'y');
    rest.rot = drift * HOVER.tilt * wave(HOVER.hzTilt, 'r');
  }
  if (breath > 0) rest.scale = 1 + breath * HOVER.breathDepth * wave(HOVER.breathHz, 'b');
  return rest;
}
/** The point of `points` furthest toward a side, as an offset from the asset's centre. No points: the centre. */
export function pointToward(points, side) {
  if (!Array.isArray(points) || points.length === 0) return { x: 0, y: 0 };
  const score = { right: (p) => p.x, left: (p) => -p.x, bottom: (p) => p.y, top: (p) => -p.y }[side];
  let best = points[0];
  for (const p of points) if (score(p) > score(best)) best = p;
  return { x: best.x - CENTRE, y: best.y - CENTRE };
}

/**
 * The wings' clock from garden law 14, in ms: the stage's own less what MOTION held back; in a loop capture a whole number
 * of beats of the wing, always forward, so the last frame meets the first. `loop` is the frame clock's, or nothing.
 */
export function wingTimeMs(loop, loopTimeMs, lostMs = 0) {
  if (!loop) return (loopTimeMs ?? 0) - lostMs;
  const flaps = Math.round((loop.sec * 1000) / MOTH.flapMs);
  return loop.anchor.ms - lostMs + loop.p * flaps * MOTH.flapMs;
}

const easeOut = (t) => 1 - (1 - t) * (1 - t) * (1 - t);

/**
 * The builder the resolver owns. `append(input, entries, pool)` adds the moths to the TOP content layer's items.
 * With no pin formed it does nothing at all (byte-identical, and the grow-in ages reset).
 */
export function createCreatureBuilder() {
  const ages = []; // frames each pin's creature has been formed
  const pair2 = []; // how far each pin's second pair has grown in: 0 (none) to 1 (full)
  // #1837 — the trail drive's borrowed offsets, per pin (scene px from the pin). Steering state,
  // so it rides the snapshot like the ages: a take restored mid-drift continues the same drift.
  const steerX = [];
  const steerY = [];
  let fieldFor = null; // the trail grid the cached ember field was derived from (identity-keyed)
  let fieldCached = null; // the cached ember field — derived state, recomputed, never snapshotted
  let driveFor = null; // #1838 — the trail grid the cached combined drive field was derived from
  let driveKey = null; // the (ember, fresh) weights that field was built with — the field carries them
  let driveCached = null; // the cached combined trail-drive field (fresh pole declared only)
  const outfitCache = new Map(); // #2168 — dealt outfits by (seed, hand, pile signature, rig signature); the deal is pure, a standing stage is dealt once
  let wingBeat = null; // #1469 — the last appended frame's wing beat as 0..1 openness; null when no moth was appended
  let frameSkeletons = []; // Phase 2 S1 — the last appended frame's skeletons (world space), per pin; null where unformed
  let framePoses = []; // Phase 2 S5 — the last appended frame's band poses (engine/creaturePose.js), per pin; null where unformed or bandless
  let frame = 0; // S5 — the builder's own frame count: the pose's time. Advances once per append, formed or not,
  // so a take's pose sequence is a pure function of its input sequence, exactly like the grow-in ages.
  const pointsOf = (pool, assetAttach, id) => {
    const asset = pool.find((a) => a && a.id === id);
    return asset ? attachPointsFor(asset, assetAttach) : [];
  };
  return {
    append(input, entries, pool, motionFor = null, groundFor = null) {
      const myFrame = frame;
      frame += 1; // S5 — every resolver frame counts, even one that appends nothing
      wingBeat = null; // #1469 — re-earned below only if this call actually appends a moth
      frameSkeletons = []; // S1 — likewise: only a frame that appends moths publishes skeletons
      framePoses = []; // S5 — likewise for poses
      const pins = input && input.dishPins;
      const formed = input && input.dishFormed;
      if (!Array.isArray(pins) || !Array.isArray(formed) || !formed.some(Boolean)) {
        if (ages.length) ages.length = 0;
        if (pair2.length) pair2.length = 0;
        if (steerX.length) steerX.length = 0;
        if (steerY.length) steerY.length = 0;
        return;
      }
      let top = null;
      for (let i = entries.length - 1; i >= 0; i--) {
        const e = entries[i];
        if (e && !e.isFx && !e.isPattern && Array.isArray(e.items)) {
          top = e;
          break;
        }
      }
      if (!top) return;
      const swatches = (top.palette && top.palette.swatches) || [];
      // Read against the dish: the palette's ink and bg frame the outfit the stage-colour law picks.
      const pal = top.palette || {};
      const ink = typeof pal.ink === 'string' ? pal.ink : swatches[0] || '#ffffff';
      const bg = typeof pal.bg === 'string' ? pal.bg : '#000000';
      // #2168 — DAVIS'S DEAL: the pile is the stage's own placed shapes on this layer (the marks the
      // resolver just placed, distinct and sorted — the creature expansion's pile rule), dealt by role
      // fit (davisFitOf over the library traits; the moth's pool entries are built-ins). With no shapes
      // on the layer the pile is the pilot pair, so a moth alone on an empty stage still appears.
      const stagePile = [
        ...new Set(top.items.filter((it) => it && !it._creature && it.assetId).map((it) => String(it.assetId))),
      ].sort();
      // #2168 — the deal is a pure function of (seed, hand, pile, rig): cache each moth's dealt outfit
      // by pile signature AND rig signature so a standing stage is dealt once, not re-dealt every frame
      // (the wardrobe it replaces cost nothing per frame; creatureCost holds the builder to its declared
      // tier). The rig signature is load-bearing, not decoration: dealPart reads the bone itself — its
      // id carries role / chain / depth, and partWeight's long-bar gate (creatureRig LONG_BAR) reads
      // whether the bone's length reaches the bar — so an outfit dealt for one bone set is NOT the
      // outfit another bone set is dealt. The pile alone standing while the rig changes (a second pair
      // growing in adds the hind bones; a pose shift moves a bone across the long-bar line) must miss
      // the cache and re-deal, or the new bones wear nothing and the flipped bones wear a stale pick.
      const pileSig = (pile) => pile.join(',');
      const rigSig = (rig) =>
        rig ? rig.bones.map((bn) => `${bn.id}${(Number(bn.len) || 0) >= LONG_BAR ? '~L' : ''}`).join(',') : '';
      const pile = stagePile.length ? stagePile : [MOTH_PARTS.body, MOTH_PARTS.wing];
      const roleDeal = { fitOf: mothFitOf };
      const bodyPoints = pointsOf(pool, input.assetAttach, MOTH_PARTS.body);
      // #2168 — the rig's Governor rungs for this frame (mothRigShed): tips shed / rest freeze / body alone.
      const shed = mothRigShed(input);
      const t = Number.isFinite(input.loopTimeMs) ? input.loopTimeMs : 0;
      const beat = MOTH.flap * Math.sin((2 * Math.PI * t) / MOTH.flapMs);
      // the layer's living-motion context (null when nothing moves, when the instrument is held, or under reduced motion)
      const motion = input.reducedMotion || typeof motionFor !== 'function' ? null : motionFor(top);
      // the dials and ground this layer rests on (null when it rests on none: the moth is exactly as before)
      const ground = typeof groundFor === 'function' ? groundFor(top) : null;
      // #1837 — the TRAIL DRIVE (ACCUM rung 2 slice 2): the trail grid and the look's declared
      // weight ride the resolver input like every other decision (the loop derives the grid from
      // the live buffer at cadence and stamps it; a take records both, so a take replays its
      // steering exactly). The drive is OFF — and any borrowed offset walks home below — when
      // there is no grid on the input (every take from before this slice; ACCUM off), no weight
      // is declared, the governor's steering shed is stamped (input.trailSteerShed), the citizen
      // is pinned still (its anchor holds, #1694 Q1), or reduced motion is on. The ember field
      // is derived from the grid once per grid and cached on its identity (derived state).
      // #1838 — slice 3 adds the drive's FRESH pole: input.trailFresh, SIGNED (positive seeks
      // fresh light, negative flees it), declared per look beside trailEmber. One drive, two
      // poles: with the fresh pole declared the moth steers on the combined field
      // (trailDriveField); without it, slice 2's ember path runs untouched, bit-for-bit.
      const trailGrid =
        input.trailGrid &&
        Number.isInteger(input.trailGrid.cols) &&
        input.trailGrid.cols > 0 &&
        Number.isInteger(input.trailGrid.rows) &&
        input.trailGrid.rows > 0 &&
        input.trailGrid.energy &&
        input.trailGrid.g &&
        input.trailGrid.b &&
        input.trailGrid.age
          ? input.trailGrid
          : null;
      const emberWeight =
        trailGrid && !input.trailSteerShed ? Math.min(1, Math.max(0, Number(input.trailEmber) || 0)) : 0;
      const freshWeight =
        trailGrid && !input.trailSteerShed ? Math.min(1, Math.max(-1, Number(input.trailFresh) || 0)) : 0;
      const citizenStill = !!(motion && motion.stillAssets && motion.stillAssets.has('creature'));
      const emberOn = (emberWeight > 0 || freshWeight !== 0) && !citizenStill && !input.reducedMotion;
      let ember = null;
      let drive = null;
      if (emberOn) {
        if (fieldFor !== trailGrid) {
          fieldFor = trailGrid;
          fieldCached = emberField(trailGrid);
          driveFor = null;
          driveKey = null;
          driveCached = null;
        }
        ember = fieldCached;
        if (freshWeight !== 0) {
          const key = `${emberWeight}|${freshWeight}`;
          if (driveFor !== trailGrid || driveKey !== key) {
            driveFor = trailGrid;
            driveKey = key;
            driveCached = trailDriveField(trailGrid, emberWeight, freshWeight);
          }
          drive = driveCached;
        }
      }
      // Phase 2 S5 — the room's POSTURE for this frame, from the band the reader settled on. The band rides
      // the resolver input (input.band + input.smoothed, the stress tracker's filtered outputs) like every
      // other decision; no band on the input — every take recorded before S5, every golden — means NO pose,
      // and the skeleton below is built with exactly the numbers it always was. The pose module consumes
      // the filtered band; the thresholds and the hysteresis stay in curator/stress.js, in one place (#1636).
      const pose = creaturePose({ band: input.band, stress: input.smoothed, frame: myFrame });
      const extra = [];
      for (let i = 0; i < pins.length; i++) {
        const pin = pins[i];
        // #1634 slice 2 — a pin the input marks hosted grows the DISH creature there instead (the second
        // family, engine/dishCreature.js); the moth builder leaves it entirely: no moth, no skeleton, no
        // pose. No dishHosted on the input (every take from before the slice) and nothing changes.
        if (
          !formed[i] ||
          (input.dishHosted && input.dishHosted[i]) ||
          !pin ||
          !Number.isFinite(pin.x) ||
          !Number.isFinite(pin.y)
        ) {
          ages[i] = 0;
          pair2[i] = 0;
          steerX[i] = 0;
          steerY[i] = 0;
          frameSkeletons[i] = null;
          framePoses[i] = null;
          continue;
        }
        ages[i] = (ages[i] || 0) + 1;
        // the second pair eases toward what the crowd decided (1 pair = none, 2 = full), a step per resolver frame
        const want = input.dishLimbs && input.dishLimbs[i] >= 2 ? 1 : 0;
        const have = pair2[i] || 0;
        pair2[i] = want > have ? Math.min(1, have + 1 / MOTH.pairFrames) : Math.max(0, have - 1 / MOTH.pairFrames);
        const g = Math.max(0.02, easeOut(Math.min(1, ages[i] / MOTH.growFrames)));
        const hover = hoverPose(motion, top.morphSeed ?? input.seed, i, pin);
        // this moth's traits (a persona's small shifts, recorded in the input); none given = today's moth
        const traits = normalizeTraits(input.dishTraits && input.dishTraits[i]);
        // #2168 — the STAGE-COLOUR law (#2568's figure law, applied to the moth): the outfit is a
        // coherent swatch family picked FROM this layer's palette by the moth's own seed (its pin and
        // its swatch trait, which shifts the family pick as it always shifted the colour rank): body
        // wears the family's darkest swatch, head its accent, limbs its mid tone. No palette swatches:
        // every role wears the ink, as a paletteless mark does.
        const outfit = figureInkFamily('moth', `m${i}:${traits.swatch}`, { swatches, bg }) || {
          body: ink,
          head: ink,
          limb: ink,
        };
        const hindAmt = easeOut(pair2[i]);
        // the ground beneath the PIN (its home), so a hovering moth does not change colour with every wobble
        const gt = groundTreatment(ground, pin.x, pin.y, i, input.seed, input.seedOffsets || null);
        // #1837 — this moth's trail-drive step: with the drive on, the borrowed offset climbs
        // the field's gradient sampled at the moth's steered position (pin + offset), capped
        // and leashed by emberDrive; with it off, the offset walks home (emberRelaxStep) and
        // the moth falls back to today's drives. An offset of exactly 0 with the drive off is
        // never touched, so a steering-less frame stays bit-identical. #1838: the combined
        // field (drive) steers when the look declares the fresh pole; the ember field alone
        // steers exactly as slice 2 when it does not.
        let sox = steerX[i] || 0;
        let soy = steerY[i] || 0;
        if (drive) {
          const s = trailSteerStep({
            grid: trailGrid,
            field: drive,
            emberField: ember,
            x: pin.x + sox,
            y: pin.y + soy,
            canvasW: input.canvasW,
            canvasH: input.canvasH,
            emberWeight,
            freshWeight,
            off: { x: sox, y: soy },
          });
          sox = s.x;
          soy = s.y;
        } else if (ember) {
          const s = emberSteerStep({
            grid: trailGrid,
            field: ember,
            x: pin.x + sox,
            y: pin.y + soy,
            canvasW: input.canvasW,
            canvasH: input.canvasH,
            weight: emberWeight,
            off: { x: sox, y: soy },
          });
          sox = s.x;
          soy = s.y;
        } else if (sox !== 0 || soy !== 0) {
          const s = emberRelaxStep({ x: sox, y: soy });
          sox = s.x;
          soy = s.y;
        }
        steerX[i] = sox;
        steerY[i] = soy;
        // #2168 — this moth's RIG for the frame. The skeleton is built exactly as it always was (the
        // same attach points, the same angles: spread + traits + beat, the band pose's deltas on top) —
        // but it is now only the rig's REST SHAPE: mothRig converts it to a mobile figure and poseFigure
        // poses it; the parts below are dealt and ride the posed bones rigidly. No flex is built (the
        // mesh bend is retired): the chains are rigid, bone to bone, like every other figure's.
        // The 'frozen' shed rung holds the REST pose: the beat reads 0 for the skeleton's directions.
        const beatG = (shed === 'frozen' ? 0 : beat) * g; // NOT `bg` — that name is the palette background above
        const rootT = {
          x: pin.x + hover.dx + gt.dx + sox, // #1837: + the ember drive's borrowed offset (0 = today's moth)
          y: pin.y + hover.dy + gt.dy + soy,
          rotDeg: hover.rot,
          scale: MOTH.bodyScale * traits.body * g * hover.scale,
        };
        const skelPose = {
          bodyScale: traits.body,
          wingScale: traits.wing,
          foreDirDeg: MOTH.spread + traits.spread + beatG,
          hindDirDeg: MOTH.hindSpread + traits.spread * 0.5 - (shed === 'frozen' ? 0 : beat) * MOTH.hindFlap * g,
          hindAmount: hindAmt,
        };
        if (pose) {
          skelPose.bodyScale *= pose.bodyScale;
          skelPose.wingScale *= pose.wingScale;
          skelPose.foreDirDeg += pose.foreDirDeg;
          skelPose.hindDirDeg += pose.hindDirDeg;
          skelPose.chainCurlDeg = pose.chainCurlDeg;
        }
        framePoses[i] = pose;
        const skel = buildSkeleton({
          seed: input.seed,
          creatureId: `m${i}`,
          plan: MOTH_SKELETON_PLAN,
          attach: bodyPoints,
          pose: skelPose,
          seedOffsets: input.seedOffsets || null,
        });
        // The world skeleton is published only for the debug overlay (input.wantSkeletons): with the
        // skin gone there is no standing consumer left, so a plain frame builds no world copy.
        frameSkeletons[i] = input.wantSkeletons ? transformSkeleton(skel, rootT) : null;
        const rig = mothRigFromSkeleton(skel);
        const posed = poseMothRig(rig);
        const hand = `m${i}`;
        // #2168 — this moth's dealt outfit (body + one part per rig bone), from the cache when the
        // stage that deals it has not changed.
        const dealKey = `${input.seed}|${hand}|${pileSig(pile)}|${rigSig(rig)}`;
        let dealt = outfitCache.get(dealKey);
        if (!dealt) {
          const partIds = new Map();
          rig.bones.forEach((bn, bi) => partIds.set(bn.id, dealPart(pile, input.seed, hand, bn, null, bi, roleDeal)));
          dealt = { bodyId: dealBodyPart(pile, input.seed, hand, roleDeal.fitOf), partIds };
          if (outfitCache.size > 128) outfitCache.clear();
          outfitCache.set(dealKey, dealt);
        }
        const rootScale = rootT.scale;
        const cosR = Math.cos((hover.rot * Math.PI) / 180);
        const sinR = Math.sin((hover.rot * Math.PI) / 180);
        // A moth-local point (centred units) in scene space, through the root transform.
        const toScene = (lx, ly) => ({
          x: rootT.x + (lx * cosR - ly * sinR) * rootScale,
          y: rootT.y + (lx * sinR + ly * cosR) * rootScale,
        });
        const mine = [];
        if (shed !== 'collapsed') {
          // The ground first (under everything of this creature): one bg disc at the figure's
          // footprint — the #2568 figure ground's mechanism, at the moth's standing halo proportion.
          let foot = 50;
          for (const p of posed) foot = Math.max(foot, Math.hypot(p.x, p.y), Math.hypot(p.tx, p.ty));
          const gc = toScene(0, 0);
          const groundColor = gt.halo || bg;
          mine.push({
            x: gc.x,
            y: gc.y,
            scale: (2 * foot * MOTH.halo * rootScale) / 100,
            scaleY: (2 * foot * MOTH.halo * rootScale) / 100,
            rotation: hover.rot,
            alpha: 100,
            assetId: MOTH_GROUND_ASSET,
            color: groundColor,
            accent: groundColor,
            key: `creature:${i}:halo:ground`, // the halo's successor: glitch.js's isHalo reads the ':halo:' in the key — the ground grows no ghosts
            zTier: 0,
            seedOffset: 0,
            glass: false,
            _creature: true,
          });
        }
        // The dealt BODY part, over the spine at the creature's centre (the beast's beam pattern):
        // dealt by BODY fit from the same pile, wearing the outfit's body swatch. It stands even on
        // the collapsed rung — body alone is that rung's whole moth.
        {
          const [color, accent] = gt.recolor(outfit.body, outfit.head);
          const bc = toScene(0, 0);
          mine.push({
            x: bc.x,
            y: bc.y,
            scale: rootScale,
            scaleY: rootScale,
            rotation: hover.rot,
            alpha: 100,
            assetId: dealt.bodyId,
            color,
            accent,
            key: `creature:${i}:body`,
            zTier: 0,
            seedOffset: 0,
            glass: false,
            _creature: true,
          });
        }
        // One dealt part per rig bone, rigid on its bone (placePart's law: centred on the bone, its
        // box spanning a graded fill of the bone's length — #2568 slice 2's partFillFor, head heaviest,
        // tapering down each chain — its "up" along the bone). Limb parts draw before the head part,
        // as in the creature expansion. The 'trimmed' rung sheds each chain's tip bone.
        if (shed !== 'collapsed') {
          const rigBoneOf = new Map((rig ? rig.bones : []).map((bn) => [bn.id, bn]));
          const placeBone = (p) => {
            const bone = rigBoneOf.get(p.id);
            if (!bone) return null;
            const depth = p.role === 'head' ? 0 : Number(p.id.split('.')[1]) || 0;
            if (shed === 'trimmed' && p.role === 'limb' && depth >= 2) return null;
            const c = toScene((p.x + p.tx) / 2, (p.y + p.ty) / 2);
            const sc = rootScale * ((p.len * partFillFor(p.role, depth)) / 100);
            const [color, accent] = gt.recolor(p.role === 'head' ? outfit.head : outfit.limb, outfit.body);
            return {
              x: c.x,
              y: c.y,
              scale: sc,
              scaleY: sc,
              rotation: hover.rot + p.angle + 90,
              alpha: 100,
              assetId: dealt.partIds.get(p.id),
              color,
              accent,
              key: `creature:${i}:rig:${p.id}`,
              zTier: 0,
              seedOffset: 0,
              glass: false,
              _creature: true,
            };
          };
          const placed = posed.map((p) => ({ p, item: placeBone(p) })).filter((e) => e.item);
          for (const e of placed) if (e.p.role === 'limb') mine.push(e.item);
          for (const e of placed) if (e.p.role === 'head') mine.push(e.item);
        }
        // Phase 2 S8 — the GLITCH: a pin carrying a band (input.dishGlitch[i], the per-pin band the band
        // reader will feed — S5's hookup; nothing supplies it yet) has its material corrupted by
        // engine/glitch.js as a pure function of (seed, creature, frame, band): render-side only, the
        // skeleton above stays true. No band, or a band at/below the Tighten bar, and gf is null — the
        // items go out exactly as built, the uncorrupted path byte-identical.
        const gf = glitchFrame({
          seed: input.seed,
          creatureId: `m${i}`,
          frameIndex: ages[i],
          band: input.dishGlitch && input.dishGlitch[i],
          seedOffsets: input.seedOffsets || null,
        });
        if (gf)
          extra.push(
            ...applyGlitch(
              mine,
              { cx: pin.x + hover.dx + gt.dx + sox, cy: pin.y + hover.dy + gt.dy + soy, rotDeg: hover.rot },
              gf,
            ),
          );
        else extra.push(...mine);
      }
      ages.length = pins.length;
      pair2.length = pins.length;
      steerX.length = pins.length;
      steerY.length = pins.length;
      frameSkeletons.length = pins.length;
      framePoses.length = pins.length;
      // #1469 — publish the wing beat this frame actually used (the global beat above, before the
      // per-moth grow-in scaling), as 0..1 openness, for the MOTION strip's MOTH bar. No moth
      // appended → stays null: the bar is absent, not zeroed.
      if (extra.length) wingBeat = (beat / MOTH.flap + 1) / 2;
      if (extra.length) top.items = [...top.items, ...extra];
    },
    /** #1469 — the last appended frame's wing beat (0..1 openness), or null when no moths are on stage. */
    // #1367 — the builder's accumulative state: per-pin grow-in ages, second-pair
    // growth, and its own frame count. (wingBeat/skeletons/poses are per-frame
    // publications, re-earned by the next append; assetCache is derived.)
    // #1837 — the ember offsets ride along (steerX/steerY). OPTIONAL keys, in
    // the resolver snapshot's own convention: a snapshot from before this slice
    // carries neither, and restores with every moth on its pin.
    snapshotState() {
      return { ages: [...ages], pair2: [...pair2], frame, steerX: [...steerX], steerY: [...steerY] };
    },
    restoreState(s) {
      if (!s || !Array.isArray(s.ages) || !Array.isArray(s.pair2) || !Number.isInteger(s.frame) || s.frame < 0)
        return false;
      if (!s.ages.every(Number.isFinite) || !s.pair2.every(Number.isFinite)) return false;
      const hasSteer = s.steerX !== undefined || s.steerY !== undefined;
      if (
        hasSteer &&
        (!Array.isArray(s.steerX) ||
          !Array.isArray(s.steerY) ||
          !s.steerX.every(Number.isFinite) ||
          !s.steerY.every(Number.isFinite))
      )
        return false;
      ages.length = 0;
      ages.push(...s.ages);
      pair2.length = 0;
      pair2.push(...s.pair2);
      steerX.length = 0;
      steerY.length = 0;
      if (hasSteer) {
        steerX.push(...s.steerX);
        steerY.push(...s.steerY);
      }
      frame = s.frame;
      return true;
    },
    lastWingBeat() {
      return wingBeat;
    },
    /** Phase 2 S1 — the last appended frame's skeletons in world (scene) space, per pin; null where no moth. */
    lastSkeletons() {
      return frameSkeletons;
    },
    /** Phase 2 S5 — the last appended frame's band poses, per pin (one shared object: the pose is the room's);
     *  null where no moth, and all null when no band rode the input. S2's skinning and S4's material read the
     *  pose (dim above all) from here; the drawn items do not yet. */
    lastPoses() {
      return framePoses;
    },
    dispose() {
      ages.length = 0;
      pair2.length = 0;
      steerX.length = 0;
      steerY.length = 0;
      fieldFor = null;
      fieldCached = null;
      wingBeat = null;
      frameSkeletons = [];
      framePoses = [];
      frame = 0;
    },
  };
}
