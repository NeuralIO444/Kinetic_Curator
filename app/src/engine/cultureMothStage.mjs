// cultureMothStage.mjs — #2829 (CULTURE takeover 2: the moth). Pure.
//
// Matt's rulings (2026-12-11, + WEAVE #2903 2026-12-18):
//   - CULTURE takes over creature kinds one at a time: dish creature (#2828), then moth (#2829).
//   - Live stage poses moths from the SHARED stepped CULTURE world (`cultureDishStage.getWorld()`)
//     using CULTURE physics + 12-Principles feel layer (volume-preserving squash & stretch,
//     follow-through, damped arcs) instead of the legacy posed path in engine/creature.js.
//   - Exact replay: driven solely by the BC6 (#2818) `input.culture` stamp via `cultureDishStage.stepClock`,
//     so live and playback produce bit-identical stage items, and snapshot/restore keeps exact frame/beat state.
//   - Old takes without `input.culture` (or no shared world) fall back to engine/creature.js byte-identically.
//   - Respects the non-hosted formed moth pin gate (`formed[i] && !hosted[i] && finite(pins[i])`).
//   - WEAVE (#2903) & DO3 (#2897, drawLaw: 1): parts keep strict `floor → limbs (wings/antennae) →
//     body (spine tail-first) → head` draw order; figure ground carries `band: 'floor'` for the shared FLOOR band.
//   - Smoothness: wrap-edge alpha fade (`WRAP_FADE_MARGIN`), continuous `lastWingBeat()` in [0, 1],
//     no Math.random, no wall clock, no DOM, no GL.
import { registerCostTier } from '../gl/costTiers.mjs';
import { CULTURE_PLAN_MOTH } from './cultureBody.mjs';
import { CULTURE_SWARM_WORLD_W, CULTURE_SWARM_WORLD_H, CULTURE_SWARM_WRAP_PAD } from './cultureSwarm.mjs';
import { cultureCitizenAt } from './cultureWorld.mjs';
import { dealPart, dealBodyPart, davisFitOf, figureInkFamily } from './creatureRig.js';
import { groundTreatment, MOTH } from './creature.js';
import { creaturePose } from './creaturePose.js';
import { mothRigShed } from './mothRig.mjs';
import { hexToRgb255, rgb255ToHex } from './colorHex.mjs';

export const CULTURE_MOTH_TAKEOVER_LAW = 1;

/** Max moth citizens rendered per frame (matches CULTURE_TAKE_SHEET's 2 moths so breeding never breaches #2327 cap). */
export const CULTURE_MOTH_RENDER_CAP = 2;

/** Max items posed by CULTURE moth takeover (2 moth citizens × max 18 items: 1 floor + 6 wing + 4 ant + 3 free + 3 spine + 1 head). */
export const CULTURE_MOTH_ITEM_BOUND = 36;

/** Visual rig fill ratio (matches cultureDishStage.mjs / RIG.partFill). */
const PART_FILL = 1.15;
/** Fallback pilot asset id when stage has no placed marks yet. */
const PILOT_ASSET = 'org_leaf_02';
/** Fallback body pilot asset id when stage has no placed marks yet. */
const PILOT_BODY_ASSET = 'org_pod_02';
/** Dry-mix strength when band material dims the creature. */
const DRY_MIX = 0.55;
/** Smooth fade margin (px in CULTURE world space) near the wrap boundary so crossing never pops. */
const WRAP_FADE_MARGIN = 36;
/** Per-limb segment depth kept under Governor `'trimmed'` shed (symmetric across left & right limbs). */
const TRIM_DEPTH = 2;

registerCostTier('engine/culture-moth-stage', {
  tier: 0,
  memoryBytes: 0,
  timeMs: 0.18,
  notes: 'CULTURE takeover 2 (#2829): poses moth citizens from the shared CULTURE world + 12-Principles feel layer.',
});

const clamp01 = (v) => (!(v > 0) ? 0 : v >= 1 ? 1 : v);
const smoothstep = (x) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};

/** Instantiate Davis's trait-fit lookup once (matches cultureDishStage.mjs). */
const mothFitOf = davisFitOf(new Map());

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

function dealCultureMothOutfit(pile, seed, idx, limbCount, spineCount) {
  const hand = `cm${idx}`;
  const fallbackLimb = pile[0] || PILOT_ASSET;
  const fallbackBody = pile[0] || PILOT_BODY_ASSET;
  const roleDeal = { fitOf: mothFitOf };
  const head = dealPart(pile, seed, hand, { role: 'head', id: 'h', len: 0 }, null, 0, roleDeal) || fallbackBody;
  const worn = [];
  const body = [];
  for (let k = 0; k < spineCount; k += 1) {
    const left = pile.length > k ? pile.filter((id) => !worn.includes(id)) : pile;
    const id = dealBodyPart(left, seed, `${hand}|s${k}`, mothFitOf) || fallbackBody;
    worn.push(id);
    body.push(id);
  }
  const limbs = [];
  for (let k = 0; k < limbCount; k += 1) {
    const id = dealPart(pile, seed, hand, { role: 'limb', chain: 0, id: `0.${k}`, len: 0 }, null, k, roleDeal);
    limbs.push(id || fallbackLimb);
  }
  return { head, body, limbs };
}

/** Upper bound on stage items CULTURE moth takeover may emit for `input` (for liveResolve construct-cap budget). */
export function cultureMothItemBound(input) {
  if (!input || !input.culture) return 0;
  if (input.cultureMothForce === true) return CULTURE_MOTH_ITEM_BOUND;
  const pins = input.dishPins;
  const formed = input.dishFormed;
  const hosted = input.dishHosted;
  if (!Array.isArray(pins) || !Array.isArray(formed)) return 0;
  for (let i = 0; i < pins.length; i += 1) {
    const pin = pins[i];
    if (formed[i] && !(hosted && hosted[i]) && pin && Number.isFinite(pin.x) && Number.isFinite(pin.y)) {
      return CULTURE_MOTH_ITEM_BOUND;
    }
  }
  return 0;
}

/**
 * Smooth wrap-edge opacity [0..1] in CULTURE world space so a moth crossing the
 * wrap seam fades smoothly instead of popping across the canvas.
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
 * Smooth 0..1 wing openness derived from a CULTURE moth citizen's stroke phase (`phase0` + `age`).
 * Continuous and bounded in [0, 1] with no step jumps.
 */
function mothWingBeatOf(citizen) {
  if (!citizen || !citizen.alive) return null;
  const ageSec = (Number.isFinite(citizen.age) ? citizen.age : 0) / 60;
  const phase0 = Number.isFinite(citizen.phase0) ? citizen.phase0 : 0;
  const hz = 1000 / MOTH.flapMs;
  return clamp01(0.5 + 0.5 * Math.sin(Math.PI * 2 * (ageSec * hz + phase0)));
}

/**
 * Pure per-citizen posing helper: converts one CULTURE `moth` citizen layout into
 * stage items in strict WEAVE (#2903) draw order: `floor → limbs → body (tail → spine) → head`.
 */
export function poseCultureMothCitizen(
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

  // Partition parts into strict WEAVE (#2903) roles: limbs (wings/antennae) → spine (tail-first) → head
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

  const outfit = figureInkFamily('moth', `cm${citizenIdx}:${seed}`, { swatches, bg }) || {
    body: ink,
    head: ink,
    limb: ink,
  };
  const dealKey = `${seed}|${citizenIdx}|${pileSig}|${limbs.length}|${spine.length}`;
  let dealt = outfitCache?.get(dealKey);
  if (!dealt) {
    dealt = dealCultureMothOutfit(pile, seed, citizenIdx, limbs.length, spine.length);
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

  // WEAVE DO3 (#2897, drawLaw: 1): optional soft figure-ground floor shadow carries `band: 'floor'`; shed under 'collapsed'
  if (shed !== 'collapsed' && drawLaw >= 1 && ground && ground.shadow > 0 && head.radius > 0) {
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
      key: `culture:moth:${citizenIdx}:floor`,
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
      key: `culture:moth:${citizenIdx}:${p.id}`,
      zTier: 0,
      seedOffset: 0,
      glass: false,
      _creature: true,
    });
  };

  // 1. Limbs first (wings/antennae under body); shed under 'frozen' and 'collapsed'; 'trimmed' trims tip depth symmetrically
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

/**
 * Stateful per-resolver CULTURE moth stage driver (#2829).
 * Reads the shared `cultureWorld` already stepped by `cultureDishStage.stepClock(input.culture)` —
 * never advances the world a second time.
 */
export function createCultureMothStage() {
  let frame = 0;
  let lastBeat = null;
  let active = false;
  const outfitCache = new Map();

  return {
    /**
     * Append posed CULTURE moths to the top content layer when a non-hosted formed moth pin exists.
     * Returns `true` if CULTURE handled this frame, or `false` when `input.culture` or `sharedWorld` is absent
     * (all pre-#2829 takes replay legacy engine/creature.js byte-identically).
     */
    append(input, out, pool, groundFor, sharedWorld) {
      if (
        !input ||
        !input.culture ||
        !sharedWorld ||
        !sharedWorld.citizens ||
        !Array.isArray(sharedWorld.citizens.list)
      ) {
        lastBeat = null;
        return false;
      }

      active = true;
      if (input.culture.born) frame = 0;
      frame += 1;

      const pins = input.dishPins;
      const formed = input.dishFormed;
      const hosted = input.dishHosted;
      const hasMothPin =
        Array.isArray(pins) &&
        Array.isArray(formed) &&
        pins.some(
          (pin, i) => formed[i] && !(hosted && hosted[i]) && pin && Number.isFinite(pin.x) && Number.isFinite(pin.y),
        );
      if (!hasMothPin && input.cultureMothForce !== true) {
        lastBeat = null;
        return true;
      }

      const mothCitizens = [];
      for (let i = 0; i < sharedWorld.citizens.list.length && mothCitizens.length < CULTURE_MOTH_RENDER_CAP; i += 1) {
        const c = sharedWorld.citizens.list[i];
        if (c && c.alive === 1 && c.plan === CULTURE_PLAN_MOTH) mothCitizens.push({ c, idx: i });
      }
      if (mothCitizens.length === 0) {
        lastBeat = null;
        return true;
      }

      let top = null;
      for (let i = out.length - 1; i >= 0; i -= 1) {
        const e = out[i];
        if (e && !e.isFx && !e.isPattern && Array.isArray(e.items)) {
          top = e;
          break;
        }
      }
      if (!top) {
        lastBeat = null;
        return true;
      }

      lastBeat = mothWingBeatOf(mothCitizens[0].c);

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
      for (const { idx } of mothCitizens) {
        const layout = cultureCitizenAt(sharedWorld, idx);
        const items = poseCultureMothCitizen(layout, idx, {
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
        for (let i = 0; i < items.length; i += 1) {
          if (extra.length >= CULTURE_MOTH_ITEM_BOUND) break;
          extra.push(items[i]);
        }
      }

      if (extra.length) top.items = [...top.items, ...extra];
      return true;
    },

    lastWingBeat() {
      return lastBeat;
    },

    snapshotState() {
      if (!active) return null;
      return { frame, lastBeat };
    },

    restoreState(snap) {
      if (snap == null) {
        frame = 0;
        lastBeat = null;
        active = false;
        return true;
      }
      if (!snap || typeof snap !== 'object' || !Number.isInteger(snap.frame) || snap.frame < 0) return false;
      if (
        snap.lastBeat !== null &&
        snap.lastBeat !== undefined &&
        !(Number.isFinite(snap.lastBeat) && snap.lastBeat >= 0 && snap.lastBeat <= 1)
      )
        return false;
      frame = snap.frame;
      lastBeat = snap.lastBeat ?? null;
      active = true;
      return true;
    },

    dispose() {
      frame = 0;
      lastBeat = null;
      active = false;
      outfitCache.clear();
    },
  };
}
