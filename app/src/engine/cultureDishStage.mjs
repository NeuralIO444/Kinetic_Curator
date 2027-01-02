// cultureDishStage.mjs — #2828 (CULTURE takeover 1: the dish creature). Pure.
//
// Matt's rulings (2026-12-11, + WEAVE #2903 2026-12-18):
//   - CULTURE takes over creature kinds one at a time, dish creature first.
//   - Live stage poses dish creatures from CULTURE bodies (physics + 12-Principles feel layer:
//     cultureMotion.mjs `cultureFeelPose`, volume-preserving squash & stretch, follow-through,
//     damped arcs) instead of the legacy posed path in engine/dishCreature.js.
//   - Exact replay: driven solely by the BC6 (#2818) `input.culture` stamp via `replayCultureFrame`,
//     so live and playback produce bit-identical world hashes and stage items, and snapshot/restore
//     reconstructs the world bit-identically on rewind or mid-take restore.
//   - Old takes without `input.culture` fall back to engine/dishCreature.js byte-identically.
//   - Respects the dish hosting gate (`dishHosted` + `dishFormed`) while stepping the CULTURE world
//     unconditionally whenever `input.culture` is present so `born` stamps are never missed.
//   - WEAVE (#2903) & DO3 (#2897, drawLaw: 1): parts keep strict `limbs → body (tail → spine) → head`
//     draw order; figure ground carries `band: 'floor'` for the shared FLOOR band.
//   - Smoothness: normalized soil wither (`CULTURE_SOIL_WITHER_STEPS`), wrap-edge alpha fade,
//     no Math.random, no wall clock, no DOM, no GL.
import { registerCostTier } from '../gl/costTiers.mjs';
import { replayCultureFrame } from './cultureClock.mjs';
import { CULTURE_PLAN_DISH } from './cultureBody.mjs';
import { CULTURE_SWARM_WORLD_W, CULTURE_SWARM_WORLD_H, CULTURE_SWARM_WRAP_PAD } from './cultureSwarm.mjs';
import { cultureCitizenAt, cultureWorldHash } from './cultureWorld.mjs';
import { dealPart, dealBodyPart, davisFitOf, figureInkFamily } from './creatureRig.js';
import { groundTreatment } from './creature.js';
import { creaturePose } from './creaturePose.js';
import { mothRigShed } from './mothRig.mjs';
import { hexToRgb255, rgb255ToHex } from './colorHex.mjs';

export const CULTURE_DISH_TAKEOVER_LAW = 1;

/** Max items posed by CULTURE dish takeover (3 dish citizens × (11 parts + 1 floor shadow) = 36). */
export const CULTURE_DISH_ITEM_BOUND = 36;

/** Visual rig fill ratio (matches DISH_RIG.partFill in engine/dishCreature.js). */
const PART_FILL = 1.15;
/** Fallback pilot asset id when stage has no placed marks yet (matches DISH_RIG.pilot). */
const PILOT_ASSET = 'geo_circle_01';
/** Dry-mix strength when band material dims the creature (matches DISH_CREATURE.dryMix). */
const DRY_MIX = 0.55;
/** Smooth fade margin (px in CULTURE world space) near the wrap boundary so crossing never pops. */
const WRAP_FADE_MARGIN = 36;
/** Per-limb segment depth kept under Governor `'trimmed'` shed (symmetric across left & right limbs). */
const TRIM_DEPTH = 2;

registerCostTier('engine/culture-dish-stage', {
  tier: 0,
  memoryBytes: 0,
  timeMs: 0.18,
  notes: 'CULTURE takeover 1 (#2828): poses dish creatures from CULTURE physics + 12-Principles feel layer.',
});

const clamp01 = (v) => (v <= 0 ? 0 : v >= 1 ? 1 : v);
const smoothstep = (x) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};

/** Instantiate Davis's trait-fit lookup once (matches dishCreature.js:183-188). */
const dishFitOf = davisFitOf(new Map());

function mixHex(a, b, t) {
  const k = clamp01(t);
  if (k <= 0) return a;
  if (k >= 1) return b;
  const ra = hexToRgb255(a);
  const rb = hexToRgb255(b);
  return rgb255ToHex([
    Math.round(ra[0] + (rb[0] - ra[0]) * k),
    Math.round(ra[1] + (rb[1] - ra[1]) * k),
    Math.round(ra[2] + (rb[2] - ra[2]) * k),
  ]);
}

function dealCultureDishOutfit(pile, seed, idx, limbCount, spineCount) {
  const hand = `cd${idx}`;
  const fallback = pile[0] || PILOT_ASSET;
  const roleDeal = { fitOf: dishFitOf };
  const head = dealPart(pile, seed, hand, { role: 'head', id: 'h', len: 0 }, null, 0, roleDeal) || fallback;
  const worn = [];
  const body = [];
  for (let k = 0; k < spineCount; k += 1) {
    const left = pile.length > k ? pile.filter((id) => !worn.includes(id)) : pile;
    const id = dealBodyPart(left, seed, `${hand}|s${k}`, dishFitOf) || fallback;
    worn.push(id);
    body.push(id);
  }
  const limbs = [];
  for (let k = 0; k < limbCount; k += 1) {
    const id = dealPart(pile, seed, hand, { role: 'limb', chain: 0, id: `0.${k}`, len: 0 }, null, k, roleDeal);
    limbs.push(id || fallback);
  }
  return { head, body, limbs };
}

/** Upper bound on stage items CULTURE dish takeover may emit for `input` (for liveResolve construct-cap budget). */
export function cultureDishItemBound(input) {
  if (!input || !input.culture) return 0;
  const hosted = input.dishHosted;
  const formed = input.dishFormed;
  const hasHosted =
    input.cultureDishForce === true ||
    (Array.isArray(hosted) && Array.isArray(formed) && hosted.some((h, i) => h && formed[i]));
  return hasHosted ? CULTURE_DISH_ITEM_BOUND : 0;
}

/**
 * Smooth wrap-edge opacity [0..1] in CULTURE world space so a citizen crossing the
 * dish wrap seam fades smoothly instead of popping across the canvas.
 */
function wrapEdgeAlpha(x, y) {
  const pad = CULTURE_SWARM_WRAP_PAD;
  const dLeft = x + pad;
  const dRight = CULTURE_SWARM_WORLD_W + pad - x;
  const dTop = y + pad;
  const dBot = CULTURE_SWARM_WORLD_H + pad - y;
  const minEdge = Math.min(dLeft, dRight, dTop, dBot);
  return smoothstep(minEdge / WRAP_FADE_MARGIN);
}

/**
 * Pure per-citizen posing helper: converts one CULTURE `dish` citizen layout into
 * stage items in strict WEAVE (#2903) draw order: `limbs → body (tail → spine) → head`.
 */
export function poseCultureDishCitizen(
  layout,
  citizenIdx,
  {
    W,
    H,
    seed = 1,
    pile = [PILOT_ASSET],
    swatches = [],
    bg = '#000000',
    ink = '#101418',
    shed = 'full',
    matScale = 1,
    dryT = 0,
    ground = null,
    seedOffsets = null,
    drawLaw = 1,
    outfitCache = null,
    pileSig = '',
  } = {},
) {
  if (!layout || !layout.alive || !Array.isArray(layout.parts) || layout.parts.length === 0) return [];
  if (!(W > 0) || !(H > 0)) return [];

  const sxWorld = W / CULTURE_SWARM_WORLD_W;
  const syWorld = H / CULTURE_SWARM_WORLD_H;
  const rScale = Math.min(sxWorld, syWorld);

  // Partition parts into strict WEAVE (#2903) roles: limbs → spine (tail-first) → head
  const limbs = [];
  const spine = [];
  let head = null;
  for (let k = 0; k < layout.parts.length; k += 1) {
    const p = layout.parts[k];
    if (!p || !p.alive) continue;
    if (p.role === 'head') head = p;
    else if (p.role === 'limb') limbs.push(p);
    else spine.push(p);
  }
  if (!head) return [];

  const outfit = figureInkFamily('dish', `cd${citizenIdx}:${seed}`, { swatches, bg }) || {
    body: ink,
    head: ink,
    limb: ink,
  };
  const dealKey = `${seed}|${citizenIdx}|${pileSig}|${limbs.length}|${spine.length}`;
  let dealt = outfitCache?.get(dealKey);
  if (!dealt) {
    dealt = dealCultureDishOutfit(pile, seed, citizenIdx, limbs.length, spine.length);
    if (outfitCache) {
      if (outfitCache.size > 128) outfitCache.clear();
      outfitCache.set(dealKey, dealt);
    }
  }

  const headCanvasX = head.x * sxWorld;
  const headCanvasY = head.y * syWorld;
  const gt = groundTreatment(ground, headCanvasX, headCanvasY, citizenIdx, seed, seedOffsets);
  const edgeFade = wrapEdgeAlpha(head.x, head.y);
  if (!(edgeFade > 1e-3)) return [];

  const items = [];

  // WEAVE DO3 (#2897, drawLaw: 1): optional soft figure-ground floor shadow carries `band: 'floor'`
  if (drawLaw >= 1 && ground && ground.shadow > 0 && head.radius > 0) {
    const floorScale = ((2 * head.radius * rScale * 1.45) / 100) * matScale;
    items.push({
      x: headCanvasX + gt.dx,
      y: headCanvasY + gt.dy,
      scale: floorScale,
      scaleY: floorScale,
      rotation: head.rot + 90,
      alpha: Math.round(18 * edgeFade * clamp01(ground.shadow)),
      assetId: dealt.head,
      color: ink,
      accent: outfit.body,
      key: `culture:dish:${citizenIdx}:floor`,
      zTier: 0,
      seedOffset: 0,
      glass: false,
      band: 'floor',
      _creature: true,
    });
  }

  const pushPart = (p, assetId, role) => {
    const pose = p.pose || { dx: 0, dy: 0, dRot: 0, sx: 1, sy: 1, dAlpha: 0 };
    const [wet, accent] = gt.recolor(
      role === 'head' ? outfit.head : role === 'limb' ? outfit.limb : outfit.body,
      role === 'body' ? outfit.head : outfit.body,
    );
    const baseS = ((2 * p.radius * rScale * PART_FILL) / 100) * matScale;
    const alpha = Math.round(100 * edgeFade * clamp01(1 + (pose.dAlpha || 0)));
    if (alpha <= 0) return;
    items.push({
      x: p.x * sxWorld + (pose.dx || 0) * sxWorld + gt.dx,
      y: p.y * syWorld + (pose.dy || 0) * syWorld + gt.dy,
      scale: baseS * (pose.sx || 1),
      scaleY: baseS * (pose.sy || 1),
      rotation: p.rot + 90 + (pose.dRot || 0),
      alpha,
      assetId,
      color: mixHex(wet, ink, dryT),
      accent,
      key: `culture:dish:${citizenIdx}:${p.id}`,
      zTier: 0,
      seedOffset: 0,
      glass: false,
      _creature: true,
    });
  };

  // 1. Limbs first (under body); shed under 'frozen' and 'collapsed'; 'trimmed' trims tip depth symmetrically
  if (shed !== 'frozen' && shed !== 'collapsed') {
    for (let j = 0; j < limbs.length; j += 1) {
      if (shed === 'trimmed') {
        const depth = Number(
          String(limbs[j].id ?? '')
            .split('.')
            .pop(),
        );
        if (Number.isFinite(depth) && depth >= TRIM_DEPTH) continue;
      }
      pushPart(limbs[j], dealt.limbs[j], 'limb');
    }
  }
  // 2. Spine tail-first so segments overlap cleanly toward the head; skipped under 'collapsed'
  if (shed !== 'collapsed') {
    for (let k = spine.length - 1; k >= 0; k -= 1) {
      pushPart(spine[k], dealt.body[k], 'body');
    }
  }
  // 3. Head last (always on top)
  pushPart(head, dealt.head, 'head');

  return items;
}

function cloneStamp(s) {
  return {
    ...(s.born ? { born: { seed: s.born.seed, motionLaw: s.born.motionLaw ?? 0 } } : {}),
    dtS: s.dtS,
    room: s.room ? { ...s.room } : null,
    rock: s.rock ? { ...s.rock } : null,
    trails: s.trails ?? 0,
  };
}

/**
 * Stateful per-resolver CULTURE dish creature stage driver (#2828).
 * Advances its own deterministic `cultureWorld` strictly from `input.culture` stamps
 * via `replayCultureFrame`, guaranteeing exact live-vs-playback and snapshot/restore parity.
 */
export function createCultureDishStage() {
  let world = null;
  let frame = 0;
  let lastHash = 0;
  let stamps = [];
  const outfitCache = new Map();

  function stepClock(stamp) {
    if (!stamp) return false;
    if (stamp.born) {
      stamps = [cloneStamp(stamp)];
      frame = 0;
    } else if (stamps.length > 0) {
      stamps.push(cloneStamp(stamp));
    }
    world = replayCultureFrame(world, stamp);
    if (!world || !world.citizens || !Array.isArray(world.citizens.list)) return false;
    lastHash = cultureWorldHash(world);
    return true;
  }

  return {
    /**
     * Advance the deterministic CULTURE world unconditionally whenever `input.culture` is present,
     * so `born` stamps are never missed even if `dishAllowed(input)` toggles off→on mid-take.
     */
    stepClock,

    /**
     * Append posed CULTURE dish creatures to the top content layer when a dish pin is hosted & formed.
     * Assumes `stepClock(input.culture)` was already called this frame (or calls it if `world` is null).
     * Returns `true` if CULTURE handled this frame, or `false` when `input.culture` is absent
     * (all pre-#2828 takes replay legacy dishCreature.js byte-identically).
     */
    append(input, out, pool, groundFor) {
      if (!input || !input.culture) return false;
      if (!world && !stepClock(input.culture)) return false;
      if (!world || !world.citizens || !Array.isArray(world.citizens.list)) return false;

      frame += 1;

      const pins = input.dishPins;
      const formed = input.dishFormed;
      const hosted = input.dishHosted;
      const hasHostedPin =
        Array.isArray(pins) &&
        Array.isArray(formed) &&
        Array.isArray(hosted) &&
        hosted.some((h, i) => h && formed[i] && pins[i] && Number.isFinite(pins[i].x) && Number.isFinite(pins[i].y));
      if (!hasHostedPin && input.cultureDishForce !== true) return true;

      const dishCitizens = [];
      for (let i = 0; i < world.citizens.list.length; i += 1) {
        const c = world.citizens.list[i];
        if (c && c.alive === 1 && c.plan === CULTURE_PLAN_DISH) dishCitizens.push({ c, idx: i });
      }
      if (dishCitizens.length === 0) return true;

      let top = null;
      for (let i = out.length - 1; i >= 0; i -= 1) {
        const e = out[i];
        if (e && !e.isFx && !e.isPattern && Array.isArray(e.items)) {
          top = e;
          break;
        }
      }
      if (!top) return true;

      const W = Number.isFinite(input.canvasW) && input.canvasW > 0 ? input.canvasW : 1000;
      const H = Number.isFinite(input.canvasH) && input.canvasH > 0 ? input.canvasH : 700;
      const pal = top.palette || {};
      const swatches = Array.isArray(pal.swatches) ? pal.swatches : [];
      const bg = typeof pal.bg === 'string' ? pal.bg : '#000000';
      const ink = typeof pal.ink === 'string' ? pal.ink : '#101418';
      const shed = mothRigShed(input);
      const pose = creaturePose({ band: input.band, stress: input.smoothed, frame });
      const matScale = pose ? pose.bodyScale : 1;
      const matDim = pose ? pose.dim : 1;
      const dryT = (1 - matDim) * DRY_MIX;
      const ground = typeof groundFor === 'function' ? groundFor(top) : null;
      const drawLaw = Number.isInteger(input.drawLaw) ? input.drawLaw : 1;

      const stagePile = [
        ...new Set(top.items.filter((it) => it && !it._creature && it.assetId).map((it) => String(it.assetId))),
      ].sort();
      const pile = stagePile.length ? stagePile : [PILOT_ASSET];
      const pileSig = pile.join(',');

      const extra = [];
      for (const { idx } of dishCitizens) {
        const layout = cultureCitizenAt(world, idx);
        const items = poseCultureDishCitizen(layout, idx, {
          W,
          H,
          seed: input.seed ?? 1,
          pile,
          swatches,
          bg,
          ink,
          shed,
          matScale,
          dryT,
          ground,
          seedOffsets: input.seedOffsets || null,
          drawLaw,
          outfitCache,
          pileSig,
        });
        for (let i = 0; i < items.length; i += 1) extra.push(items[i]);
      }

      if (extra.length) top.items = [...top.items, ...extra];
      return true;
    },

    snapshotState() {
      if (!world || stamps.length === 0) return null;
      return { stamps: stamps.map(cloneStamp), frame };
    },

    restoreState(snap) {
      if (snap == null) {
        world = null;
        frame = 0;
        lastHash = 0;
        stamps = [];
        return true;
      }
      if (
        !snap ||
        typeof snap !== 'object' ||
        !Array.isArray(snap.stamps) ||
        !Number.isInteger(snap.frame) ||
        snap.frame < 0
      )
        return false;
      let rebuilt = null;
      const cloned = [];
      for (const s of snap.stamps) {
        if (!s || typeof s !== 'object') return false;
        const c = cloneStamp(s);
        cloned.push(c);
        rebuilt = replayCultureFrame(rebuilt, c);
      }
      if (!rebuilt) return false;
      world = rebuilt;
      stamps = cloned;
      frame = snap.frame;
      lastHash = cultureWorldHash(world);
      return true;
    },

    lastWorldHash() {
      return lastHash;
    },

    getWorld() {
      return world;
    },

    dispose() {
      world = null;
      frame = 0;
      lastHash = 0;
      stamps = [];
      outfitCache.clear();
    },
  };
}
