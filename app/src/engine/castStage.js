// engine/castStage.js — Casting C2 (#2597; spec docs/design/casting-spec.md §3): the casting step. Picks the heroes,
// the lead, their sizes and where they stand, before placement deals the ordinary marks around them. Pure: no store,
// no clock, no Math.random — the same inputs give the same cast. Nothing on stage calls it yet (C3/C4 wire it).
//
// Seed streams: WHO is cast is an asset decision — one index-stable draw per pick on the string channel 'cast',
// registered to the ASSET group (kernel/rng.js), so re-rolling ASSET recasts who and re-rolling colour never does.
// WHERE they stand spends no draw at all: spots are a deterministic greedy pass over the layout's own stage-A points,
// which already ride the SPATIAL stream — re-rolling spatial moves the points and so the spots.
import { sanitizeCast, heroKindOf, heroRoleOf, CAST_MAX, CAST_VERSION } from './cast.js';
import { CAST_COUNT_DEFAULT, CAST_ROOM_DEFAULT, CAST_SUPPORT_STEP } from './cast.js';
import { hashU01 } from './kernel/rng.js';
import { fieldRoomZonePx, SELECTION_WEIGHT } from './buildPlacements.js';
import { sanitizeFieldForm, reviewAdjustedForm } from '../poets/fieldForm.js';
import { rayGunForm } from '../poets/rayGunForm.js';
import { creatureGaitStyle } from './creatureGait.mjs';
import { ASSETS } from '../data/assets/index.js';

/** The hash channel the hero pick draws on (kernel/rng.js STRING_CHANNEL_GROUPS → 'asset'). */
export const CAST_CHANNEL = 'cast';

const finite = (n) => typeof n === 'number' && Number.isFinite(n);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// ── Footprint ────────────────────────────────────────────────────────────────────────────────────────────────────
// Every pool asset is drawn in the 0..100 asset box; an item at scale s maps one box unit to s canvas px, centred
// on the item (the scene contract's central cell: centre ± 50·s — buildPlacements' plate-room test). A hero's
// footprint is a CIRCLE about that centre whose radius is the farthest point of the tile's own geometry from the
// box centre (50, 50), in box units:
//   - the box itself (its corners: 50√2 — a circle that covers the whole ink box, never just its middle);
//   - a construct tile's parts: each `<g transform="translate(x y) rotate(r) scale(s)">` group the assembler writes
//     (constructTileSvg) is a 0..100 piece box placed by that transform — its four corners, clamped to the atlas
//     cell (-50..150, gl/atlas.mjs CELL_UNITS: ink outside the cell is never drawn);
//   - a creature tile's rig: each bone's joint and tip, walked parents-first in the tile frame (the limbs a figure
//     grows at expansion reach past the body; parts dealt onto a tip overhang it by their own size, which the room
//     covers, not the footprint).
// The final footprint is then radius × the hero's scale (a cast hero is not grown by HERO_CREATURE_SCALE — C4).
const BOX_CORNERS = [
  [0, 0],
  [100, 0],
  [0, 100],
  [100, 100],
];
const CELL_LO = -50;
const CELL_HI = 150;
const NUM = '([+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[+-]?\\d+)?)';
const PART_RE = new RegExp(
  `<g transform="translate\\(${NUM}[ ,]+${NUM}\\)(?: rotate\\(${NUM}\\))? scale\\(${NUM}\\)"`,
  'gi',
);

/** The farthest reach of a pool asset's own geometry from its box centre, in asset-box units (≥ 50√2). */
export function footprintUnits(asset) {
  let r2 = 0;
  const reach = (x, y) => {
    const d = (x - 50) ** 2 + (y - 50) ** 2;
    if (d > r2) r2 = d;
  };
  for (const [x, y] of BOX_CORNERS) reach(x, y);
  const svg = asset && typeof asset.svg === 'string' ? asset.svg : '';
  if (svg && heroKindOf(asset) === 'construct') {
    PART_RE.lastIndex = 0;
    for (let m = PART_RE.exec(svg); m; m = PART_RE.exec(svg)) {
      const tx = Number(m[1]);
      const ty = Number(m[2]);
      const rot = m[3] === undefined ? 0 : (Number(m[3]) * Math.PI) / 180;
      const s = Number(m[4]);
      if (![tx, ty, rot, s].every(Number.isFinite)) continue;
      const c = Math.cos(rot);
      const sn = Math.sin(rot);
      for (const [px, py] of BOX_CORNERS) {
        const x = tx + s * (c * px - sn * py);
        const y = ty + s * (sn * px + c * py);
        reach(clamp(x, CELL_LO, CELL_HI), clamp(y, CELL_LO, CELL_HI));
      }
    }
  }
  const bones = asset && asset.rig && Array.isArray(asset.rig.bones) ? asset.rig.bones : [];
  const tipOf = new Map();
  for (const b of bones) {
    if (!b || !finite(b.angle) || !finite(b.len)) continue;
    const parent = b.parent == null ? null : tipOf.get(b.parent);
    if (b.parent != null && !parent) continue;
    const x0 = parent ? parent.x : b.x;
    const y0 = parent ? parent.y : b.y;
    if (!finite(x0) || !finite(y0)) continue;
    const abs = (parent ? parent.abs : 0) + b.angle;
    const rad = (abs * Math.PI) / 180;
    const tip = { x: x0 + b.len * Math.cos(rad), y: y0 + b.len * Math.sin(rad), abs };
    tipOf.set(b.id, tip);
    reach(x0, y0);
    reach(tip.x, tip.y);
  }
  return Math.sqrt(r2);
}

/**
 * A hero's final footprint radius in canvas px at a given cast scale. A cast hero is drawn at exactly its cast scale —
 * the rig does not grow it by HERO_CREATURE_SCALE (C4, #2599) — so the keep-out matches the drawn size (Matt's ruling,
 * 2026-12-07: the footprint drops the 1.6).
 */
export function heroFootprintPx(asset, scale) {
  return footprintUnits(asset) * scale;
}

// ── Inputs ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** The layout's stage-A points as [{ x, y, i }]: an array of { x, y }, or the SoA ({ x, y, n }). Non-finite dropped. */
function readPoints(points) {
  const out = [];
  if (Array.isArray(points)) {
    points.forEach((p, i) => {
      if (p && finite(p.x) && finite(p.y)) out.push({ x: p.x, y: p.y, i });
    });
  } else if (points && points.x && points.y) {
    const n = Math.min(finite(points.n) ? points.n : points.x.length, points.x.length, points.y.length);
    for (let i = 0; i < n; i++)
      if (finite(points.x[i]) && finite(points.y[i])) out.push({ x: points.x[i], y: points.y[i], i });
  }
  return out;
}

/** The lead's size: the top of the scale range ([lo, hi] or a single number); 1 when unusable. */
function topOf(scaleRange) {
  const vals = (Array.isArray(scaleRange) ? scaleRange : [scaleRange]).filter((v) => finite(v) && v > 0);
  return vals.length ? Math.max(...vals) : 1;
}

const LIBRARY_BY_ID = new Map(ASSETS.map((a) => [a.id, a]));

/**
 * The style a hero is leaned by: a construct's own field; a creature's or beast's from creatureGaitStyle (#2694 — a
 * creature reads its body's assetStyle, the pool's record first, then the library; a beast reads the fixed beast style).
 */
function heroStyleOf(asset, poolById) {
  if (typeof asset.style === 'string') return asset.style;
  return creatureGaitStyle(asset, (id) => poolById.get(id) || LIBRARY_BY_ID.get(id) || null);
}

/** The pool's own selection weight for an asset (buildPlacements' rule), times the style lean. */
function weightOf(asset, lean, poolById) {
  const own = asset.mixWeight > 0 ? asset.mixWeight : SELECTION_WEIGHT[asset.weight] || 1;
  const style = lean ? heroStyleOf(asset, poolById) : null;
  const l = style ? lean[style] : undefined;
  return own * (finite(l) && l >= 0 ? l : 1);
}

/** The symmetry axis a single lead stands on: 'x' (the vertical centre line), 'y', or 'xy' (the centre). */
function axisOf(symmetry) {
  if (symmetry === true || symmetry === 'x') return 'x';
  if (symmetry === 'y') return 'y';
  if (symmetry === 'xy' || symmetry === 'center' || symmetry === 'centre' || symmetry === 'radial') return 'xy';
  return null;
}

/** An armed poem's zone as a circle about its padded ink box ({ x, y, r } canvas px), or null. */
function poemZone(form, canvasW, canvasH) {
  const treated = form.raygun ? rayGunForm(form, form.raygun) : form;
  const drawn = form.review ? reviewAdjustedForm(treated) : treated;
  const box = drawn && fieldRoomZonePx(drawn.stamps, form.aspect, canvasW, canvasH);
  if (!box) return null;
  const [x0, y0, x1, y1] = box;
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, r: Math.hypot(x1 - x0, y1 - y0) / 2 };
}

const SLOTS = Array.from({ length: CAST_MAX }, (_, i) => `h${i}`);

/**
 * The casting step (spec §3). Returns a sanitized cast record { v, lead, heroes, zones }.
 *
 *   points      the layout's own stage-A positions for this seed (array of { x, y } or the placement SoA)
 *   pool        the active asset pool; only hero-role assets (heroRoleOf) are cast
 *   count       heroes wanted, the poem included (clamped 0..CAST_MAX; absent → CAST_COUNT_DEFAULT; 0 → empty)
 *   room        clearance as a multiple of a hero's footprint radius (absent → CAST_ROOM_DEFAULT)
 *   poem        the layer's armed field form (layoutParams.fieldForm, raw — the door runs here)
 *   scaleRange  the layer's scale range; the lead takes its top, supporting heroes CAST_SUPPORT_STEP × that
 *   symmetry    the layer's mirror/symmetry state; with one, the lead stands on the axis / centre
 *   seed, seedOffsets   the take seed and its sub-seed offsets (the pick rides the ASSET stream)
 *   canvasW, canvasH    canvas px
 *   locks       heroes held from an earlier cast (records or a cast); each keeps its slot, asset and spot
 *   supportStep supporting scale as a fraction of the lead's (C10: DAVIS's contrast step lowers it); default CAST_SUPPORT_STEP
 *   lean        optional chapter / Voice style lean: { [style]: multiplier } over the pool's own weights (heroStyleOf)
 */
export function castStage({
  points,
  pool,
  count,
  room,
  poem = null,
  scaleRange = null,
  symmetry = null,
  seed = 0,
  seedOffsets = null,
  canvasW,
  canvasH,
  locks = null,
  lean = null,
  supportStep = CAST_SUPPORT_STEP,
} = {}) {
  const empty = { v: CAST_VERSION, lead: null, heroes: [], zones: [] };
  const n = clamp(Math.round(finite(count) ? count : CAST_COUNT_DEFAULT), 0, CAST_MAX);
  if (n === 0 || !(canvasW > 0) || !(canvasH > 0)) return sanitizeCast(empty);
  const roomK = clamp(finite(room) ? room : CAST_ROOM_DEFAULT, 0, 1);
  const top = topOf(scaleRange);
  const support = (finite(supportStep) ? supportStep : CAST_SUPPORT_STEP) * top;
  const heroAssets = (Array.isArray(pool) ? pool : []).filter(
    (a) => a && typeof a.id === 'string' && heroRoleOf(a) === 'hero',
  );
  const byId = new Map(heroAssets.map((a) => [a.id, a]));
  const poolById = new Map((Array.isArray(pool) ? pool : []).filter(Boolean).map((a) => [a.id, a]));

  const heroes = []; // { slot, kind, assetId, x, y, scale, room, zone }
  const zones = []; // every standing keep-out circle
  const taken = new Set();

  // 1 — Type first. An armed poem is a hero; it leads unless it whispers (ruling 7). It stands where the poet
  // placed it: its zone is its ink box padded by PLATE_ZONE_PAD_EM (that pad is its room, so the record's room is 0).
  const form = sanitizeFieldForm(poem);
  const pz = form ? poemZone(form, canvasW, canvasH) : null;
  const poemLeads = !!pz && form.register !== 'whisper';
  let typeHero = null;
  if (pz) {
    typeHero = {
      kind: 'type',
      assetId: `poem:${form.poetId}/${form.pieceId}`.slice(0, 120),
      x: pz.x,
      y: pz.y,
      scale: poemLeads ? top : support,
      room: 0,
      zone: pz,
    };
    zones.push(pz);
  }
  const objectSlots = n - (typeHero ? 1 : 0);

  // 2 — Locks hold slot, asset and spot (spec §3.5). A locked hero whose asset left the pool cannot stand; a
  // locked type hero is meaningless (the poem stands where the poet put it). Locks take slots before anyone else.
  const lockList = Array.isArray(locks) ? locks : locks && Array.isArray(locks.heroes) ? locks.heroes : [];
  const held = sanitizeCast({ v: CAST_VERSION, heroes: lockList });
  const lockedHeroes = [];
  for (const h of held ? held.heroes : []) {
    if (lockedHeroes.length >= objectSlots) break;
    const asset = h.kind === 'type' ? null : byId.get(h.assetId);
    if (!asset || taken.has(asset.id)) continue;
    taken.add(asset.id);
    lockedHeroes.push({ slot: h.slot, asset, x: h.x, y: h.y });
  }
  const lockedSlots = new Set(lockedHeroes.map((h) => h.slot));
  // The poem's slot: h0 when free (the spec's h0), else the lowest free slot — a user lock wins its slot.
  const freeSlots = SLOTS.filter((s) => !lockedSlots.has(s));
  if (typeHero) typeHero.slot = poemLeads ? freeSlots.shift() : null;
  // The lead: the leading poem, else whoever holds h0.
  const leadSlot = poemLeads ? typeHero.slot : 'h0';
  const scaleFor = (slot) => (slot === leadSlot ? top : support);

  for (const h of lockedHeroes) {
    const scale = scaleFor(h.slot);
    const r = heroFootprintPx(h.asset, scale) * (1 + roomK);
    const zone = { x: h.x, y: h.y, r };
    zones.push(zone);
    heroes.push({
      slot: h.slot,
      kind: heroKindOf(h.asset),
      assetId: h.asset.id,
      x: h.x,
      y: h.y,
      scale,
      room: roomK,
      zone,
    });
  }

  // 3 — Who: a seeded weighted pick without repeats (the pool's own weights, the Voice's lean), one index-stable
  // draw per pick. A pool with fewer heroes than slots casts fewer.
  const want = objectSlots - lockedHeroes.length;
  const cands = heroAssets.filter((a) => !taken.has(a.id)).map((a) => ({ a, w: weightOf(a, lean, poolById) }));
  const picks = [];
  for (let k = 0; k < want && cands.length; k++) {
    const total = cands.reduce((s, c) => s + c.w, 0);
    let idx = cands.length - 1;
    if (total > 0) {
      let r = hashU01(seed, CAST_CHANNEL, k, seedOffsets) * total;
      for (let i = 0; i < cands.length; i++) {
        r -= cands[i].w;
        if (r < 0) {
          idx = i;
          break;
        }
      }
    } else {
      idx = 0;
    }
    picks.push(cands[idx].a);
    cands.splice(idx, 1);
  }

  // 4 — Where: greedy farthest-point over the layout's own points, slot order (the lead first). A spot must hold
  // the hero's whole footprint on canvas and its whole room clear of every standing zone; among those, the point
  // with the largest clearance (to every zone's edge and to the canvas edge) wins, ties to the lower index. Under
  // symmetry a single free lead takes the clear point nearest the axis / centre instead. No clear point → the hero
  // is not cast.
  const pts = readPoints(points);
  const axis = axisOf(symmetry);
  const cx = canvasW / 2;
  const cy = canvasH / 2;
  const pickSlots = poemLeads ? freeSlots : SLOTS.filter((s) => !lockedSlots.has(s));
  let si = 0;
  for (const asset of picks) {
    const slot = pickSlots[si++];
    if (!slot) break;
    const scale = scaleFor(slot);
    const foot = heroFootprintPx(asset, scale);
    const reserve = foot * (1 + roomK);
    const onAxis = axis && slot === leadSlot;
    let best = null;
    let bestScore = -Infinity;
    let bestTie = Infinity;
    for (const p of pts) {
      const edge = Math.min(p.x, canvasW - p.x, p.y, canvasH - p.y);
      if (edge < foot) continue;
      let clear = edge;
      let ok = true;
      for (const z of zones) {
        const gap = Math.hypot(p.x - z.x, p.y - z.y) - z.r;
        if (gap < reserve) {
          ok = false;
          break;
        }
        if (gap < clear) clear = gap;
      }
      if (!ok) continue;
      if (onAxis) {
        const d =
          axis === 'x' ? Math.abs(p.x - cx) : axis === 'y' ? Math.abs(p.y - cy) : Math.hypot(p.x - cx, p.y - cy);
        const tie = Math.hypot(p.x - cx, p.y - cy);
        if (best === null || d < -bestScore || (d === -bestScore && tie < bestTie)) {
          best = p;
          bestScore = -d;
          bestTie = tie;
        }
      } else if (clear > bestScore) {
        best = p;
        bestScore = clear;
      }
    }
    if (!best) {
      si--; // the slot stays free for the next pick
      continue;
    }
    const zone = { x: best.x, y: best.y, r: reserve };
    zones.push(zone);
    heroes.push({ slot, kind: heroKindOf(asset), assetId: asset.id, x: best.x, y: best.y, scale, room: roomK, zone });
  }

  // A whispered poem takes the first slot left (it never leads).
  if (typeHero && !poemLeads) {
    const used = new Set(heroes.map((h) => h.slot));
    typeHero.slot = SLOTS.find((s) => !used.has(s)) || null;
  }
  if (typeHero && typeHero.slot) heroes.push(typeHero);

  heroes.sort((a, b) => SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot));
  // A whispered poem never leads, even when it is all that stands in h0.
  const lead = heroes.some((h) => h.slot === leadSlot && (poemLeads || h.kind !== 'type')) ? leadSlot : null;
  return sanitizeCast({
    v: CAST_VERSION,
    lead,
    heroes: heroes.map((h) => ({
      slot: h.slot,
      kind: h.kind,
      assetId: h.assetId,
      x: h.x,
      y: h.y,
      scale: h.scale,
      room: h.room,
    })),
    zones: heroes.map((h) => h.zone),
  });
}
