// cultureBeastStage.mjs — #2830 (CULTURE takeover 3: the strandbeest). Pure.
//
// Matt's rulings (2026-12-11, + WEAVE #2903 2026-12-18):
//   - CULTURE takes over creature kinds one at a time: dish (#2828), moth (#2829), strandbeest (#2830).
//   - Live stage poses strandbeests from the SHARED stepped CULTURE world (`cultureDishStage.getWorld()`)
//     using closed-form Jansen linkage bones (`cultureBeastBones`) and signed trail stamps (`cultureBeastTrailStamps`)
//     instead of the legacy `expandBeast` path when `input.culture` is present.
//   - Exact replay: driven solely by the BC6 (#2818) `input.culture` stamp via `cultureDishStage.stepClock`,
//     so live and playback produce bit-identical stage items, and snapshot/restore keeps exact frame state.
//   - Old takes without `input.culture` (or no shared world) fall back to legacy `expandBeast` byte-identically.
//   - WEAVE (#2903) & DO3 (#2897, drawLaw: 1): parts keep strict `trace (band: 'floor') → legs → beam` draw order.
//   - Smoothness: wrap-edge alpha fade (`WRAP_FADE_MARGIN`), NaN-safe `clamp01`,
//     no Math.random, no wall clock, no DOM, no GL.
import { registerCostTier } from '../gl/costTiers.mjs';
import { CULTURE_PLAN_STRANDBEEST } from './cultureBody.mjs';
import { CULTURE_SWARM_WORLD_W, CULTURE_SWARM_WORLD_H, CULTURE_SWARM_WRAP_PAD } from './cultureSwarm.mjs';
import { cultureCitizenAt } from './cultureWorld.mjs';
import { BEAST_TRACE_MARK, dealPart, dealBodyPart, davisFitOf, figureInkFamily } from './creatureRig.js';
import { groundTreatment } from './creature.js';
import { creaturePose } from './creaturePose.js';
import { mothRigShed } from './mothRig.mjs';
import { isBeastTileId } from './beastTile.js';
import { LINKAGE_BAR_NAMES } from './beastRig.js';
import { hexToRgb255, rgb255ToHex } from './colorHex.mjs';

export const CULTURE_BEAST_TAKEOVER_LAW = 1;

/** Max strandbeest citizens rendered per frame (matches CULTURE_TAKE_SHEET's 2 beasts so breeding never breaches #2327 cap). */
export const CULTURE_BEAST_RENDER_CAP = 2;

/** Freshest living trail stamps rendered per beast. */
export const CULTURE_BEAST_TRAIL_RENDER_CAP = 12;

/** Max items posed by CULTURE strandbeest takeover (2 × (12 trace + 72 leg bars + 1 beam) = 170). */
export const CULTURE_BEAST_ITEM_BOUND = 170;

/** Visual rig fill ratio along bone length. */
const PART_FILL = 1.1;
/** Fallback beam asset id when stage has no placed marks yet. */
const PILOT_BEAM_ASSET = 'geo_rect_01';
/** Fallback bar asset id when stage has no placed marks yet. */
const PILOT_BAR_ASSET = 'geo_line_01';
/** Dry-mix strength when band material dims the creature. */
const DRY_MIX = 0.55;
/** Smooth fade margin (px in CULTURE world space) near the wrap boundary so crossing never pops. */
const WRAP_FADE_MARGIN = 36;
/** Trail ink threshold below which a fading stamp is skipped. */
const TRAIL_INK_MIN = 0.02;

registerCostTier('engine/culture-beast-stage', {
  tier: 0,
  memoryBytes: 0,
  timeMs: 0.22,
  notes: 'CULTURE takeover 3 (#2830): poses strandbeest citizens from the shared CULTURE world + Jansen bones/trail.',
});

const clamp01 = (v) => (!(v > 0) ? 0 : v >= 1 ? 1 : v);
const smoothstep = (x) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};

/** Instantiate Davis's trait-fit lookup once (matches cultureDishStage.mjs / cultureMothStage.mjs). */
const beastFitOf = davisFitOf(new Map());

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

function dealCultureBeastOutfit(pile, seed, idx) {
  const hand = `cb${idx}`;
  const fallbackBar = pile[0] || PILOT_BAR_ASSET;
  const fallbackBeam = pile[0] || PILOT_BEAM_ASSET;
  const roleDeal = { fitOf: beastFitOf };
  const bars = {};
  LINKAGE_BAR_NAMES.forEach((name, i) => {
    const b = { id: `l${i}.0`, role: 'limb', chain: i, len: 0 };
    bars[name] = dealPart(pile, seed, hand, b, null, i, roleDeal) || fallbackBar;
  });
  const beam = dealBodyPart(pile, seed, `${hand}|beam`, beastFitOf) || fallbackBeam;
  return { beam, bars };
}

function hasEnabledBeast(enabled, pool) {
  if (enabled && typeof enabled === 'object') {
    for (const [id, on] of Object.entries(enabled)) {
      if (on && isBeastTileId(id)) return true;
    }
  }
  if (Array.isArray(pool)) {
    for (const a of pool) {
      if (a && isBeastTileId(a.id) && (!enabled || enabled[a.id])) return true;
    }
  }
  return false;
}

/** Upper bound on stage items CULTURE strandbeest takeover may emit for `input` (for liveResolve construct-cap budget). */
export function cultureBeastItemBound(input, pool = null) {
  if (!input || !input.culture) return 0;
  if (input.cultureBeastForce === true) return CULTURE_BEAST_ITEM_BOUND;
  if (hasEnabledBeast(input.enabledAssets, pool)) return CULTURE_BEAST_ITEM_BOUND;
  if (input.layerSnapshots && typeof input.layerSnapshots === 'object') {
    if (Array.isArray(input.layers)) {
      for (const l of input.layers) {
        if (!l || l.visible === false || l.type === 'pattern' || l.type === 'fx' || l.type === 'math') continue;
        const snap = input.layerSnapshots[l.id];
        if (snap?.enabledAssets && hasEnabledBeast(snap.enabledAssets, pool)) return CULTURE_BEAST_ITEM_BOUND;
      }
    } else {
      for (const snap of Object.values(input.layerSnapshots)) {
        if (snap?.enabledAssets && hasEnabledBeast(snap.enabledAssets, pool)) return CULTURE_BEAST_ITEM_BOUND;
      }
    }
  }
  return 0;
}

/**
 * Smooth wrap-edge opacity [0..1] in CULTURE world space so a beast crossing the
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
 * Pure per-citizen posing helper: converts one CULTURE `strandbeest` citizen layout into
 * stage items in strict WEAVE (#2903) & DO3 (#2897) draw order: `trace → legs → beam`.
 */
export function poseCultureBeastCitizen(
  layout,
  citizenIdx,
  {
    W,
    H,
    seed = 1,
    pile = [PILOT_BAR_ASSET],
    swatches = [],
    bg = '#000000',
    ink = '#101418',
    shed = 'full',
    matScale = 1,
    dryT = 0,
    ground = null,
    seedOffsets = null,
    drawLaw = 1,
    traceOn = true,
    outfitCache = null,
    pileSig = '',
  } = {},
) {
  if (!layout || !layout.alive || !Array.isArray(layout.bones) || layout.bones.length === 0) return [];
  if (!(W > 0) || !(H > 0)) return [];

  const sxWorld = W / CULTURE_SWARM_WORLD_W;
  const syWorld = H / CULTURE_SWARM_WORLD_H;
  const rScale = Math.min(sxWorld, syWorld);

  const beamBone = layout.bones[0];
  if (!beamBone) return [];
  const anchor =
    layout.parts && layout.parts[0] && layout.parts[0].alive
      ? layout.parts[0]
      : { x: (beamBone.x + beamBone.tx) * 0.5, y: (beamBone.y + beamBone.ty) * 0.5 };
  if (!Number.isFinite(anchor.x) || !Number.isFinite(anchor.y)) return [];

  const edgeFade = wrapEdgeAlpha(anchor.x, anchor.y);
  if (!(edgeFade > 1e-3)) return [];

  const outfit = figureInkFamily('beast', `cb${citizenIdx}:${seed}`, { swatches, bg }) || {
    body: ink,
    head: ink,
    limb: ink,
  };
  const dealKey = `${seed}|${citizenIdx}|${pileSig}`;
  let dealt = outfitCache?.get(dealKey);
  if (!dealt) {
    dealt = dealCultureBeastOutfit(pile, seed, citizenIdx);
    if (outfitCache) {
      if (outfitCache.size > 128) outfitCache.clear();
      outfitCache.set(dealKey, dealt);
    }
  }

  const gt = groundTreatment(ground, anchor.x * sxWorld, anchor.y * syWorld, citizenIdx, seed, seedOffsets);
  const items = [];

  // 1. Signed trace behind legs & beam; tagged `band: 'floor'` under WEAVE DO3 (drawLaw >= 1); omitted under 'collapsed'
  if (shed !== 'collapsed' && traceOn !== false && Array.isArray(layout.trail) && layout.trail.length > 0) {
    const liveStamps = [];
    for (let i = 0; i < layout.trail.length; i += 1) {
      const s = layout.trail[i];
      if (!s || !Number.isFinite(s.x) || !Number.isFinite(s.y) || !(s.ink > TRAIL_INK_MIN)) continue;
      liveStamps.push({ s, idx: i });
    }
    const start = Math.max(0, liveStamps.length - CULTURE_BEAST_TRAIL_RENDER_CAP);
    for (let k = start; k < liveStamps.length; k += 1) {
      const { s, idx } = liveStamps[k];
      const alpha = Math.round(100 * edgeFade * clamp01(s.ink));
      if (alpha <= 0) continue;
      const sx = 0.28 * rScale * matScale;
      const sy = 0.14 * rScale * matScale;
      items.push({
        x: s.x * sxWorld + gt.dx,
        y: s.y * syWorld + gt.dy,
        scale: sx,
        scaleY: sy,
        rotation: Number.isFinite(s.heading) ? (s.heading * 180) / Math.PI : 0,
        alpha,
        assetId: BEAST_TRACE_MARK,
        color: ink,
        accent: outfit.body,
        key: `culture:beast:${citizenIdx}:trace:${idx}`,
        zTier: 0,
        seedOffset: 0,
        glass: false,
        ...(drawLaw >= 1 ? { band: 'floor' } : {}),
        _creature: true,
      });
    }
  }

  const pushBone = (b, assetId, role, key, isBeam) => {
    if (!b || !b.alive) return;
    if (!Number.isFinite(b.x) || !Number.isFinite(b.y) || !Number.isFinite(b.tx) || !Number.isFinite(b.ty)) return;
    const g = b.gait || null;
    const [wet, accent] = gt.recolor(role === 'body' ? outfit.body : outfit.limb, outfit.head);
    const len = Number.isFinite(b.len) ? b.len : Math.hypot(b.tx - b.x, b.ty - b.y);
    const effLen = isBeam ? Math.max(len, 24) : len;
    if (!(effLen > 0)) return;
    const scaleX = Math.max(0.05, ((effLen * rScale * PART_FILL) / 100) * matScale);
    const scaleY = Math.max(0.04, ((effLen * rScale * (isBeam ? 0.36 : 0.24)) / 100) * matScale);
    const alpha = Math.round(100 * edgeFade * clamp01(1 + (g?.dAlpha || 0)));
    if (alpha <= 0) return;
    items.push({
      x: (b.x + b.tx) * 0.5 * sxWorld + (g?.dx || 0) * sxWorld + gt.dx,
      y: (b.y + b.ty) * 0.5 * syWorld + (g?.dy || 0) * syWorld + gt.dy,
      scale: scaleX * (g?.sx || 1),
      scaleY: scaleY * (g?.sy || 1),
      rotation: (Number.isFinite(b.rot) ? b.rot : 0) + (g?.dRot || 0),
      alpha,
      assetId,
      color: mixHex(wet, ink, dryT),
      accent,
      key,
      zTier: 0,
      seedOffset: 0,
      glass: false,
      _creature: true,
    });
  };

  // 2. Legs next (under beam); shed under 'frozen' and 'collapsed'; 'trimmed' drops rear leg pair (leg >= 4) symmetrically
  if (shed !== 'frozen' && shed !== 'collapsed') {
    for (let i = 1; i < layout.bones.length; i += 1) {
      const b = layout.bones[i];
      if (!b || !b.alive || !(b.leg >= 0) || !(b.len > 0)) continue;
      if (shed === 'trimmed' && b.leg >= 4) continue;
      const assetId = dealt.bars[b.name] || PILOT_BAR_ASSET;
      pushBone(b, assetId, 'limb', `culture:beast:${citizenIdx}:leg:${b.id}`, false);
    }
  }

  // 3. Beam last (always on top)
  pushBone(beamBone, dealt.beam, 'body', `culture:beast:${citizenIdx}:beam`, true);

  return items;
}

/**
 * Stateful per-resolver CULTURE strandbeest stage driver (#2830).
 * Reads the shared `cultureWorld` already stepped by `cultureDishStage.stepClock(input.culture)` —
 * never advances the world a second time.
 */
export function createCultureBeastStage() {
  let frame = 0;
  let active = false;
  const outfitCache = new Map();

  return {
    /**
     * Replace placed legacy beast tiles with posed CULTURE strandbeests when `input.culture` and `sharedWorld` stand.
     * Returns `true` if CULTURE handled this frame, or `false` when `input.culture` or `sharedWorld` is absent
     * (all pre-#2830 takes replay legacy `expandBeast` byte-identically).
     */
    append(input, out, pool, groundFor, sharedWorld) {
      if (
        !input ||
        !input.culture ||
        !sharedWorld ||
        !sharedWorld.citizens ||
        !Array.isArray(sharedWorld.citizens.list)
      ) {
        return false;
      }

      active = true;
      if (input.culture.born) frame = 0;
      frame += 1;

      const layersWithBeast = [];
      let topContent = null;
      for (let i = 0; i < out.length; i += 1) {
        const e = out[i];
        if (!e || e.isFx || e.isMath || e.isPattern || !Array.isArray(e.items)) continue;
        topContent = e;
        if (e.items.some((it) => it && isBeastTileId(it.assetId))) {
          layersWithBeast.push(e);
        }
      }

      if (layersWithBeast.length === 0 && input.cultureBeastForce !== true) return true;
      const target = layersWithBeast.length > 0 ? layersWithBeast[layersWithBeast.length - 1] : topContent;
      if (!target) return true;

      // Strip legacy beast tile placeholders so `creatureRig.expandBeast` never double-draws (or resurrects dead CULTURE beasts)
      for (const e of layersWithBeast) {
        if (e !== target) {
          e.items = e.items.filter((it) => !(it && isBeastTileId(it.assetId)));
        }
      }
      const targetKept =
        layersWithBeast.length > 0 ? target.items.filter((it) => !(it && isBeastTileId(it.assetId))) : target.items;

      const beastCitizens = [];
      for (let i = 0; i < sharedWorld.citizens.list.length && beastCitizens.length < CULTURE_BEAST_RENDER_CAP; i += 1) {
        const c = sharedWorld.citizens.list[i];
        if (c && c.alive === 1 && c.plan === CULTURE_PLAN_STRANDBEEST) beastCitizens.push({ c, idx: i });
      }
      if (beastCitizens.length === 0) {
        target.items = targetKept;
        return true;
      }

      const W = Number.isFinite(input.canvasW) && input.canvasW > 0 ? input.canvasW : 1000;
      const H = Number.isFinite(input.canvasH) && input.canvasH > 0 ? input.canvasH : 700;
      const pal = target.palette || {};
      const swatches = Array.isArray(pal.swatches) ? pal.swatches : [];
      const bg = typeof pal.bg === 'string' ? pal.bg : '#000000';
      const ink = typeof pal.ink === 'string' ? pal.ink : '#101418';
      const shed = mothRigShed(input);
      const pose = creaturePose({ band: input.band, stress: input.smoothed, frame });
      const matScale = pose ? pose.bodyScale : 1;
      const matDim = pose ? pose.dim : 1;
      const dryT = (1 - matDim) * DRY_MIX;
      const ground = typeof groundFor === 'function' ? groundFor(target) : null;
      const drawLaw = Number.isInteger(input.drawLaw) ? input.drawLaw : 1;
      const traceOn = input.beastTrace !== false;

      const stagePile = [
        ...new Set(targetKept.filter((it) => it && !it._creature && it.assetId).map((it) => String(it.assetId))),
      ].sort();
      const pile = stagePile.length ? stagePile : [PILOT_BAR_ASSET];
      const pileSig = pile.join(',');

      const extra = [];
      for (const { idx } of beastCitizens) {
        const layout = cultureCitizenAt(sharedWorld, idx);
        const items = poseCultureBeastCitizen(layout, idx, {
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
          traceOn,
          outfitCache,
          pileSig,
        });
        for (let i = 0; i < items.length; i += 1) {
          if (extra.length >= CULTURE_BEAST_ITEM_BOUND) break;
          extra.push(items[i]);
        }
      }

      target.items = [...targetKept, ...extra];
      return true;
    },

    snapshotState() {
      if (!active) return null;
      return { frame };
    },

    restoreState(snap) {
      if (snap == null) {
        frame = 0;
        active = false;
        return true;
      }
      if (!snap || typeof snap !== 'object' || !Number.isInteger(snap.frame) || snap.frame < 0) return false;
      frame = snap.frame;
      active = true;
      return true;
    },

    dispose() {
      frame = 0;
      active = false;
      outfitCache.clear();
    },
  };
}
