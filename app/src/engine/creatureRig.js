// engine/creatureRig.js — #1851 (creatures, slice 3: body language) — the creature RIG.
//
// Matt's ruling (2026-11-02, on #1851): the head and limbs are INVISIBLE animation bones (a cut-out rig, as in Spine
// or Godot's 2D skeletons), not drawn parts. The visible parts come from the asset pool:
//
//   1. parts are DEALT FROM THE STAGE — each bone carries a pool asset chosen from the shapes the stage is already
//      placing, so the creature is made of the room's own material (and the room's colours) and redresses when the
//      stage changes;
//   2. RIGID CUT-OUT — each part turns stiffly about its joint, child bones follow their parent (forward kinematics);
//   3. CHAINS — a limb is 2 bones (thigh, shin), 3 when a plain ATTACH point is put to it (it becomes the knee);
//   4. DAVIS PICKS, LOIS MOVES — Davis deals which asset rides which bone (dealPart); Lois's gait table sets the
//      motion: stride speed, swing, knee, head and posture (LOIS_GAITS).
//
// The pool tile (creatureTile, in the assembler) draws only the body and carries its bones as data (`rig`). At contract
// time (gl/sceneContract.js, every frame, the one seam every render path shares — live loop, GL stills, exports) a
// placed creature tile expands into its body + one ordinary instance per bone (expandCreatureInstances). The parts are
// honest instances: the atlas bakes them, the governor counts them, takes record them. Nothing in the resolver, the
// renderer, or the loop knows a creature exists.
//
// Units: the tile's 100-unit box, y down, angles in degrees clockwise (the SVG / contract convention). Browser-safe,
// pure, deterministic: same record → same bones; same seed + same stage → same parts; same time → same pose.

import { wearCreatureGait, sanitizeGaitWorn, beastBoneParent } from './creatureGait.mjs'; // #2475 — the QUEEN's gait picks, worn over the pose
import { roleFits } from '../assets/assetRoles.js'; // #1945 — Davis reads role fits, never re-derives them
import {
  sanitizeLinkage,
  poseLinkage,
  restBarLengths,
  strideTileUnits,
  LINKAGE_BAR_NAMES,
  BEAM_ID,
} from './beastRig.js';
import { roamAt, sanitizeRoam } from './beastRoam.js'; // #1867 — the travelling home
import { lawRoamOpt } from './beastRoamLaw.mjs'; // teamLab TL1.3 (#2734)
import { LIVE_MOTION_LAW, lawFor } from './motionLaw.mjs'; // teamLab TL1.3 (#2734)
const LIVE_LAW = lawFor(LIVE_MOTION_LAW);
import { traceMarks } from './beastTrace.js'; // #1868 S5b — the dish writing
import { COMPOSITION_PRESETS } from '../data/presets.js'; // #2568 slice 1 — the LOOK deck the figure gate validates against
import { libraryTraits } from '../data/assetDescriptor.js'; // the baked traits of the library
import { KINEMES, KINEME_STACKS } from '../data/kinemes.js'; // #2119 §2 — a bone's kineme source must name a real library id
import { isWetlabTile } from './creatureTileId.js'; // #2709 — a creature or a beast tile
import { isCastHeroKey } from './cast.js'; // Casting C4 (#2599) — a cast hero is never scaled twice
import { bonePullDelta } from './dishFluidPull.mjs'; // #2178 — the ferrofluid's pull read (stage-space); this module owns the tile transform that converts it to rig terms

/** Where the body sits inside the tile's 100-unit box: small enough that the bones have room to reach. */
export const TILE_BODY_SCALE = 0.55;
const OFF = (100 * (1 - TILE_BODY_SCALE)) / 2;
/** How far a limb chain reaches from its root, and how long the head bone is (tile units). */
export const LIMB_REACH = 36;
export const HEAD_LEN = 14;
/** At most this many bones in one rig (4 ATTACH points max → head 1 + limbs up to 3 bones each). */
export const MAX_BONES = 12;
/** A part's size along its bone: the part's 100-unit box spans this much of the bone's length. */
const PART_FILL = 1.7;
/**
 * #2568 slice 2 — hierarchy grading: for a figure-gated tile (slice 1's gate), PART_FILL becomes a
 * per-role/depth factor so the skeleton reads as layout rhythm — the head heaviest, chain roots heavy,
 * a steady taper down each chain to the tip. The bones stay invisible; nothing is drawn between parts.
 * Ungated tiles (and the beast path, which shares placePart) keep the flat PART_FILL, byte for byte.
 */
export const PART_FILL_HEAD = 2.1;
export const PART_FILL_ROOT = 1.9;
export const PART_FILL_TAPER = 0.25;
export const PART_FILL_TIP_MIN = 1.4;
/** The graded fill for one bone: head > chain root > tip, tapering PART_FILL_TAPER per depth. */
export const partFillFor = (role, depth = 0) =>
  role === 'head' ? PART_FILL_HEAD : Math.max(PART_FILL_TIP_MIN, PART_FILL_ROOT - PART_FILL_TAPER * (depth || 0));

const r3 = (n) => Math.round(n * 1000) / 1000;
const toTile = (p) => ({ x: OFF + p.x * TILE_BODY_SCALE, y: OFF + p.y * TILE_BODY_SCALE });
const deg = (rad) => (rad * 180) / Math.PI;
const rad = (d) => (d * Math.PI) / 180;
function outwardDeg(p) {
  const dx = p.x - 50;
  const dy = p.y - 50;
  return Math.hypot(dx, dy) > 1 ? deg(Math.atan2(dy, dx)) : 90; // the centre itself points down
}

/** FNV-1a over a string — the house's seedable string hash shape (no Math.random anywhere). */
function hash32(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}
const u01 = (str) => hash32(str) / 4294967296;

/**
 * The tile's SVG: the body asset's own drawing, scaled into the middle of the box. Nothing else is drawn — the bones
 * are invisible; their parts are dealt from the stage at contract time.
 */
export function creatureTileSvg(record, bodySvg) {
  if (!record || typeof bodySvg !== 'string' || !bodySvg) return null;
  return `<g transform="translate(${r3(OFF)} ${r3(OFF)}) scale(${TILE_BODY_SCALE})">${bodySvg}</g>`;
}

/**
 * The rig for a record: { bones: [{ id, role, chain, parent, x, y, angle, len }] }. A root bone (parent null) carries
 * its joint (x, y) on the body and its rest angle in the tile's frame; a child bone's angle is relative to its parent
 * and it hangs from the parent's tip. Bones are listed parents first.
 *
 *   head   one bone from the H point, pointing away from the body's centre.
 *   limbs  one chain per L point, rooted on it and reaching outward: thigh + shin, plus a third bone when a plain
 *          (joint) point is put to that limb — each plain point goes to the nearest L point, one per limb, so the
 *          artist's extra points become knees. Rest pose: the knee bends alternately left and right, so neighbours
 *          never mirror.
 */
export function buildRig(record) {
  if (!record || !Array.isArray(record.limbs)) return null;
  const bones = [];
  if (record.head) {
    const h = toTile(record.head);
    bones.push({
      id: 'h',
      role: 'head',
      chain: -1,
      parent: null,
      x: r3(h.x),
      y: r3(h.y),
      angle: r3(outwardDeg(record.head)),
      len: HEAD_LEN,
    });
  }
  const knees = new Array(record.limbs.length).fill(0);
  for (const j of record.joints || []) {
    let best = -1;
    let bd = Infinity;
    record.limbs.forEach((l, i) => {
      const d = (l.x - j.x) ** 2 + (l.y - j.y) ** 2;
      if (knees[i] === 0 && d < bd) {
        bd = d;
        best = i;
      }
    });
    if (best >= 0) knees[best] = 1;
  }
  record.limbs.forEach((l, i) => {
    const root = toTile(l);
    const segs = 2 + knees[i];
    const len = r3(LIMB_REACH / segs);
    const bend = (i % 2 ? -1 : 1) * 24; // the knee's rest bend, alternating side
    for (let k = 0; k < segs; k++) {
      bones.push({
        id: `l${i}.${k}`,
        role: 'limb',
        chain: i,
        parent: k === 0 ? null : `l${i}.${k - 1}`,
        x: k === 0 ? r3(root.x) : 0,
        y: k === 0 ? r3(root.y) : 0,
        angle: r3(k === 0 ? outwardDeg(l) - bend / 2 : bend),
        len,
      });
    }
  });
  // #2119 §2 — the record's motion map (keyed by bone id) bakes onto the bones it names; only the two fields ride.
  // sanitizeRig validates the baked form at the door, so an invalid entry never survives a load.
  if (record.motion && typeof record.motion === 'object') {
    for (const b of bones) {
      const m = record.motion[b.id];
      if (m && typeof m === 'object') {
        b.motion = { source: m.source };
        if (m.amount !== undefined) b.motion.amount = m.amount;
      }
    }
  }
  // the body's own asset id rides along: when the stage places nothing else (the creature soloed), Davis deals from
  // the shape the creature is made of
  return bones.length ? { body: String(record.body || ''), bones: bones.slice(0, MAX_BONES) } : null;
}

const isNum = (n) => typeof n === 'number' && Number.isFinite(n);

// #2119 (figures-spec §2) — a bone's motion source, baked form: { source, amount? }. The source grammar is the
// spec's; a kineme id must exist in the library (singles and P5 stacks alike — `rock` and `rock+bob` are both just
// ids); a phrase id is syntax only until P6 (#2118) defines the namespace. The source must fit the figure's
// skeleton: 'gait' is a tree figure's native, 'linkage' a linkage figure's. An invalid entry is dropped, never
// the rig — the bone falls back to absent (its native source). `amount` must be finite and clamps to [0, 2]
// (§11 ruling 3).
const MOTION_SOURCE_RE = /^(gait|linkage|kineme:[a-z0-9][a-z0-9+_-]*|phrase:[a-z0-9][a-z0-9+_-]*)$/;
const LIBRARY_KINEME_IDS = new Set([...KINEMES, ...KINEME_STACKS].map((k) => k.id));
function sanitizeBoneMotion(raw, skeleton) {
  if (!raw || typeof raw !== 'object' || typeof raw.source !== 'string' || !MOTION_SOURCE_RE.test(raw.source))
    return null;
  if (raw.source === 'gait' && skeleton !== 'tree') return null;
  if (raw.source === 'linkage' && skeleton !== 'linkage') return null;
  if (raw.source.startsWith('kineme:') && !LIBRARY_KINEME_IDS.has(raw.source.slice('kineme:'.length))) return null;
  if (raw.amount !== undefined && !isNum(raw.amount)) return null;
  const out = { source: raw.source };
  if (raw.amount !== undefined) out.amount = Math.min(2, Math.max(0, raw.amount));
  return out;
}

/**
 * The trust boundary for a tile's rig (the overlay door re-runs it on every load): bones with known shapes only,
 * parents listed before children, numbers inside sane bounds. Null when nothing valid remains.
 */
export function sanitizeRig(raw) {
  if (raw && typeof raw === 'object' && raw.linkage) {
    // #1960 — a beast: the linkage is the skeleton (bars are the bones), so it carries no `bones` of its own
    const linkage = sanitizeLinkage(raw.linkage);
    if (!linkage) return null;
    const lbody = typeof raw.body === 'string' && raw.body.length <= 120 && !/[<>"'&]/.test(raw.body) ? raw.body : '';
    // #2119 §2 — a beast's motion map rides the rig itself (a linkage has no baked bone records to hang the field
    // on), keyed by bar name; the beam is a name of its own. Only the names a bar can carry are read.
    const motion = {};
    if (raw.motion && typeof raw.motion === 'object') {
      for (const name of [...LINKAGE_BAR_NAMES, BEAM_ID]) {
        const m = sanitizeBoneMotion(raw.motion[name], 'linkage');
        if (m) motion[name] = m;
      }
    }
    return { body: lbody, bones: [], linkage, ...(Object.keys(motion).length ? { motion } : {}) };
  }
  // #2119 step 3.2 — the mobile: this door's second shape (§11 ruling 6 — one door for all rigs). A figure with
  // no gait and no linkage has no native source to fall back to, so every bone must name a valid source: a bone
  // whose motion is absent or invalid DROPS, and its subtree drops with it — a child cannot hang from a dropped
  // parent, and the parents-first check below makes that mechanical. 'gait' and 'linkage' are invalid here
  // (sanitizeBoneMotion under the 'mobile' skeleton drops both, exactly as it drops a tree's 'linkage'), the
  // head grammar is invalid (ruling 5: limb grammar only, role 'limb'), and a mobile whose bones all drop is
  // null, like a rig with no valid bones. A record that declares itself a mobile never falls through to the
  // tree shape below.
  if (raw && typeof raw === 'object' && raw.figure === 'mobile') {
    if (!Array.isArray(raw.bones)) return null;
    const out = [];
    const seen = new Set();
    for (const b of raw.bones) {
      if (out.length >= MAX_BONES) break;
      if (!b || typeof b !== 'object' || typeof b.id !== 'string' || !/^l\d\.\d$/.test(b.id) || seen.has(b.id))
        continue;
      if (b.role !== 'limb') continue;
      if (b.parent !== null && !seen.has(b.parent)) continue;
      if (![b.chain, b.x, b.y, b.angle, b.len].every(isNum)) continue;
      if (b.x < -50 || b.x > 150 || b.y < -50 || b.y > 150 || b.len <= 0 || b.len > 100 || Math.abs(b.angle) > 720)
        continue;
      const motion = sanitizeBoneMotion(b.motion, 'mobile');
      if (!motion) continue; // no valid source → the bone drops, and its subtree with it
      seen.add(b.id);
      out.push({
        id: b.id,
        role: b.role,
        chain: b.chain,
        parent: b.parent,
        x: b.x,
        y: b.y,
        angle: b.angle,
        len: b.len,
        motion,
      });
    }
    if (!out.length) return null;
    const mbody = typeof raw.body === 'string' && raw.body.length <= 120 && !/[<>"'&]/.test(raw.body) ? raw.body : '';
    return { figure: 'mobile', body: mbody, bones: out };
  }
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.bones)) return null;
  const out = [];
  const seen = new Set();
  for (const b of raw.bones) {
    if (out.length >= MAX_BONES) break;
    if (!b || typeof b !== 'object' || typeof b.id !== 'string' || !/^(h|l\d\.\d)$/.test(b.id) || seen.has(b.id))
      continue;
    if (b.role !== 'head' && b.role !== 'limb') continue;
    if (b.parent !== null && !seen.has(b.parent)) continue;
    if (![b.chain, b.x, b.y, b.angle, b.len].every(isNum)) continue;
    if (b.x < -50 || b.x > 150 || b.y < -50 || b.y > 150 || b.len <= 0 || b.len > 100 || Math.abs(b.angle) > 720)
      continue;
    seen.add(b.id);
    // #2119 §2 — the bone's baked motion entry, validated; an invalid one is dropped and the bone keeps no field
    const motion = sanitizeBoneMotion(b.motion, 'tree');
    out.push({
      id: b.id,
      role: b.role,
      chain: b.chain,
      parent: b.parent,
      x: b.x,
      y: b.y,
      angle: b.angle,
      len: b.len,
      ...(motion ? { motion } : {}),
    });
  }
  if (!out.length) return null;
  const body = typeof raw.body === 'string' && raw.body.length <= 120 && !/[<>"'&]/.test(raw.body) ? raw.body : '';
  return { body, bones: out };
}

/** #1947 — a tile's family: the founder record id its skeleton descends from (cr-xxxxxxxx), or null. */
export const sanitizeKin = (raw) => (typeof raw === 'string' && /^cr-[0-9a-f]{8}$/.test(raw) ? raw : null);

// ─── #2568 slice 1 — FIGURE INK ──────────────────────────────────────────────────────────────────────────────────
// The figure gate (creatures-spec §10's pattern): a creature tile stamped with its record's LOOK gene (`look`,
// stamped by creatureTile, re-validated at the overlay door below) is a figure-gated tile. A tile WITHOUT the
// field — every take recorded before this work — expands exactly as it always has, byte for byte. The gate
// alone changes nothing: the ink applies only when the expansion is also handed the stage palette (per layer,
// through the contract seam; the WetLab miniature hands its own), and with no palette the inheritance stands.
const FIGURE_LOOK_IDS = new Set(COMPOSITION_PRESETS.map((p) => p.id));
/** The figure gate's door: a LOOK gene value that names a real deck entry, or null (the gate stays shut). */
export const sanitizeFigureLook = (raw) => (typeof raw === 'string' && FIGURE_LOOK_IDS.has(raw) ? raw : null);

/**
 * #2568 QA fix 2 — the figure gate's rig half, ONE definition for every consumer: the rig must be a
 * TREE rig. A beast (its sanitized rig carries `linkage`) or a mobile (its carries `figure: 'mobile'`)
 * is never figure-gated, however valid a stray look on its record is. Takes the SANITIZED rig
 * (sanitizeRig's output). Consumers: the expansion's figTreeRigOf below and the resolver fold's
 * standing gate (liveResolve's figureGateIdsOf) — the exclusion lives here and nowhere else.
 */
export const isFigureTreeRig = (rig) => !!(rig && !rig.linkage && rig.figure !== 'mobile');

const normHex = (raw) => {
  if (typeof raw !== 'string') return null;
  const h = raw.trim().toLowerCase();
  return /^#[0-9a-f]{6}$/.test(h) ? h : null;
};
/**
 * The figure palette's door: { swatches: [#rrggbb…], bg? } re-validated — hex only, deduped, capped, and any
 * swatch equal to the palette's own bg dropped (a part the colour of the ground is no part). Null when no
 * usable swatch remains — the caller then makes no ink change at all.
 */
export function sanitizeFigurePalette(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.swatches)) return null;
  const bg = normHex(raw.bg);
  const swatches = [];
  for (const c of raw.swatches) {
    const h = normHex(c);
    if (h && h !== bg && !swatches.includes(h)) swatches.push(h);
    if (swatches.length >= 32) break;
  }
  return swatches.length ? { swatches, ...(bg ? { bg } : {}) } : null;
}

/** sRGB relative luminance of a #rrggbb hex, 0..1 (the contact shadow's measure, restated for this module). */
function hexLum(hex) {
  const n = parseInt(hex.slice(1), 16);
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(((n >> 16) & 255) / 255) + 0.7152 * lin(((n >> 8) & 255) / 255) + 0.0722 * lin((n & 255) / 255);
}
/** HSL of a #rrggbb hex: { h: degrees or null (a grey has no hue), s, l } in 0..1 for s/l. */
function hexHsl(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: null, s: 0, l };
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s, l };
}
const hueDist = (a, b) => (a === null || b === null ? 0 : Math.min(Math.abs(a - b), 360 - Math.abs(a - b)));

/**
 * #2568 slice 1 — the outfit: a coherent swatch family from the stage palette, picked by the creature's own
 * LOOK gene. Pure and deterministic in (look, family, palette): a seeded swatch anchors the family, the
 * nearest hues join it (at most three — body, head, limbs), and the roles are worn by weight:
 *   body  the family's darkest swatch (the heaviest mark of the figure);
 *   head  the family's most saturated remaining swatch — the accent of the outfit (ties: the lighter);
 *   limbs the remaining swatch nearest the family's median luminance (the mid tone); with only two swatches
 *         the limbs share the head's, and with one swatch every role wears it — what's there, never invented.
 * No colour outside the palette is ever produced, and no slot is reserved in the palette for creatures.
 * @returns {{ body: string, head: string, limb: string } | null} null when the palette offers nothing.
 */
export function figureInkFamily(look, family, palette) {
  const pal = sanitizeFigurePalette(palette);
  if (!pal) return null;
  const sw = pal.swatches.map((hex) => ({ hex, lum: hexLum(hex), ...hexHsl(hex) }));
  const seed = sw[Math.floor(u01(`fig-ink|${look}|${family}`) * sw.length) % sw.length];
  const fam = [...sw]
    .sort(
      (a, b) =>
        hueDist(a.h, seed.h) - hueDist(b.h, seed.h) ||
        Math.abs(a.lum - seed.lum) - Math.abs(b.lum - seed.lum) ||
        (a.hex < b.hex ? -1 : 1),
    )
    .slice(0, Math.min(3, sw.length));
  const body = [...fam].sort((a, b) => a.lum - b.lum || (a.hex < b.hex ? -1 : 1))[0];
  const rest = fam.filter((c) => c.hex !== body.hex);
  if (!rest.length) return { body: body.hex, head: body.hex, limb: body.hex };
  const head = [...rest].sort((a, b) => b.s - a.s || b.lum - a.lum || (a.hex < b.hex ? -1 : 1))[0];
  const others = rest.filter((c) => c.hex !== head.hex);
  let limb = head;
  if (others.length) {
    const median = [...fam].sort((a, b) => a.lum - b.lum)[Math.floor(fam.length / 2)].lum;
    limb = [...others].sort(
      (a, b) => Math.abs(a.lum - median) - Math.abs(b.lum - median) || (a.hex < b.hex ? -1 : 1),
    )[0];
  }
  return { body: body.hex, head: head.hex, limb: limb.hex };
}
// ─── #2568 slice 4 — ORNAMENT DENSITY ───────────────────────────────────────────────────────────────────
// Bounded satellite marks along the bones, dealt from the same pile, wearing the figure's ink. The count
// is hereditary (ruling 4): it is a pure function of the creature's own GENOME — the canonical genome
// (every gene's family, id, value and source, in record order) is hashed and binned into the band below,
// so bred and mutated records, whose genomes differ from their founders', carry their own density, and
// two records with the same genome always carry the same count. The count rides the tile as a second
// gated field (`ornament`, stamped by creatureTile, re-validated at the overlay door exactly like
// `look`); the expansion reads it only on a figure-gated tile — the count channel belongs to the figure
// gate, so a tile without `look` is ungated for every device, and a tile without either field (every
// pre-#2568 take) expands byte-identically.
/** A satellite's size along its bone: graded small — well below the tip fill (PART_FILL_TIP_MIN 1.4). */
export const ORNAMENT_FILL = 0.55;
/** The ruled band the genome derivation lands in: spare genomes stay spare, dense ones stay bounded. */
export const ORNAMENT_COUNT_MIN = 2;
export const ORNAMENT_COUNT_MAX = 10;
/** At most this many satellites on one figure, however the count was stamped (the door's bound too). */
export const ORNAMENT_PER_FIGURE_MAX = 12;
/** At most this many satellites across one whole expansion — the stage's item budget stays honest. */
export const ORNAMENT_STAGE_MAX = 96;
/** The ornament count's door: a bounded non-negative integer, or null (the channel stays shut). */
export const sanitizeFigureOrnament = (raw) =>
  Number.isInteger(raw) && raw >= 0 && raw <= ORNAMENT_PER_FIGURE_MAX ? raw : null;
/** The derivation: a pure function of the canonical genome, binned into [ORNAMENT_COUNT_MIN, ORNAMENT_COUNT_MAX]. */
export function ornamentCountForGenome(genome) {
  if (!Array.isArray(genome) || !genome.length) return null;
  const text = genome
    .map((g) =>
      g && typeof g === 'object' ? `${g.family}.${g.id}=${JSON.stringify(g.value ?? null)}@${g.source}` : '',
    )
    .join('|');
  if (!text) return null;
  return ORNAMENT_COUNT_MIN + Math.floor(u01(`fig-orn-count|${text}`) * (ORNAMENT_COUNT_MAX - ORNAMENT_COUNT_MIN + 1));
}
/** A record's ornament count, read off its genome (null when the record carries no genome). */
export const figureOrnamentCount = (record) => (record ? ornamentCountForGenome(record.genome) : null);

// ─── #2568 slice 5 — BIRTH BEAT ─────────────────────────────────────────────────────────────────────────
// On the deal frame the figure's parts gather into place instead of appearing (ruling Q5 — motion
// only, no text anywhere). The channel is engine/figureBirths.mjs's fold in the resolver: a births
// map { tile instance key → the driver time of the tile's first standing frame }, published per frame
// and handed here by the contract seam as the figureBirths opt together with the frame's own driver
// time. The envelope and the seeded offsets below are a pure function of that channel, so a take
// replays the identical gather; at an age of BEAT_SECONDS the envelope is exactly 0 and the expansion
// is byte-identical to the same frame without the beat.
/** The gather's run, in seconds of driver time (a feel-gate tuning number, like the hero factor). */
export const BEAT_SECONDS = 0.45;
/** A part's seeded start offset reaches at most this far from its posed place, in tile units. */
export const BEAT_REACH = 26;
/**
 * The figure-births channel through the door: { births: { key → driverSec } (a Map reads too),
 * driverSec } re-validated — bounded keys, finite times, capped entries. Null when unusable: the
 * caller then makes no beat at all (old takes, stills/exports and the miniature hand nothing in).
 */
export function sanitizeFigureBirths(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const t = Number(raw.driverSec);
  if (!Number.isFinite(t)) return null;
  const src = raw.births instanceof Map ? [...raw.births.entries()] : Object.entries(raw.births || {});
  const births = new Map();
  for (const [k, v] of src) {
    if (typeof k !== 'string' || !k || k.length > 128) continue;
    const bt = Number(v);
    if (Number.isFinite(bt)) births.set(k, bt);
    if (births.size >= 256) break;
  }
  return births.size ? { births, t } : null;
}
/** The gather envelope at a birth's age: 1 at the birth frame, exactly 0 at BEAT_SECONDS, smooth between. */
export const beatEnvelope = (age) => {
  const u = Math.min(1, Math.max(0, (Number(age) || 0) / BEAT_SECONDS));
  return 1 - u * u * (3 - 2 * u);
};

// ─── #2568 slice 6 — HERO SCALE ─────────────────────────────────────────────────────────────────────────
// A dealt creature lands at ≈1.6× an ordinary mark (ruling Q3; the exact factor is tuned by eye at the
// feel gate — this constant is the starting value). The scale applies at the expansion, stage only:
// the tile instance is scaled about its own centre before the figure is built, so body, parts, ground
// and ornament all derive from the scaled transform and the figure grows about its tile centre. The
// WetLab miniature never scales (its frame is fixed): the factor resolves only under the figure-stage
// opt. The seam stamps the factor from the doc (creatureHeroScale; 0 or false ⇒ 1, the A/B switch,
// with the window override beside it — the beastRoam pattern); unstamped ⇒ this default for gated
// tiles. Pre-change takes carry no `look` gate, so they stay byte-identical.
/** The hero factor a dealt creature tile places at, relative to an ordinary mark. */
export const HERO_CREATURE_SCALE = 1.6;
/** The stamped hero factor through the door: a positive finite number, 0/false ⇒ 1 (off), unstamped ⇒ the default. */
const heroFactorOf = (raw) => {
  if (raw === undefined || raw === null) return HERO_CREATURE_SCALE;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : 1;
};

/**
 * One satellite as an instance: seeded along its bone (a fraction between joint and tip, a small seeded
 * lateral offset), its box spanning ORNAMENT_FILL of the bone's length, its "up" along the bone — a small
 * sibling of placePart, riding the same tile transform.
 */
function placeOrnament(it, p, asset, glow, co, si, flip, j, frac, lat) {
  const th = rad(p.angle);
  const px = p.x + Math.cos(th) * p.len * frac - Math.sin(th) * lat;
  const py = p.y + Math.sin(th) * p.len * frac + Math.cos(th) * lat;
  const lx = (px - 50) * it.scaleX;
  const ly = (py - 50) * it.scaleY;
  const s = (p.len * ORNAMENT_FILL) / 100;
  return {
    ...it,
    asset,
    opacity: r3(it.opacity * glow),
    key: `${it.key}#${p.id}s${j}`,
    x: r3(it.x + lx * co - ly * si),
    y: r3(it.y + lx * si + ly * co),
    scaleX: r3(Math.abs(it.scaleX) * s * flip),
    scaleY: r3(it.scaleY * s),
    rotation: r3(it.rotation + flip * (p.angle + 90)),
  };
}

/** The shimmer's depth: at most this much opacity dips at the trough (subtle — ruling 4). */
export const SHIMMER_DEPTH = 0.12;
/**
 * #1947 — the family shimmer: a faint opacity pulse whose period and phase come from the family key alone, so kin on
 * stage breathe in unison and strangers do not. 1 at the crest, 1 - SHIMMER_DEPTH at the trough.
 */
export function kinShimmer(family, t) {
  const period = 2.6 + 1.4 * u01(`kin-period|${family}`);
  const phase = u01(`kin-phase|${family}`);
  return 1 - SHIMMER_DEPTH * (0.5 + 0.5 * Math.sin(2 * Math.PI * ((Number(t) || 0) / period + phase)));
}

/** #1949 — Davis's mood → how varied his deal is. BLOOM / FLOW open it up; STUCK / SIFT (UGLY) tighten it; any other
 * state (SEEDLING, none) deals as the rig always has. */
export const DAVIS_VARIETY = Object.freeze({ BLOOM: 'wide', FLOW: 'wide', STUCK: 'tight', UGLY: 'tight' });
export const varietyFor = (davis) => DAVIS_VARIETY[davis] || null;

/**
 * LOIS's gait table — how the creatures move in each of his moods (curator/loisFace.js codes). period = one stride
 * (s); swing = the thigh's swing (±°); knee = the lower bones' flex (±°); head = the head's look about (±°);
 * crouch = the rest bend's multiplier (posture: >1 hunched, <1 reaching). NOD is the default walk.
 */
export const LOIS_GAITS = Object.freeze({
  NOD: Object.freeze({ period: 1.4, swing: 22, knee: 26, head: 12, crouch: 1 }),
  VIBE: Object.freeze({ period: 0.9, swing: 30, knee: 34, head: 18, crouch: 0.8 }),
  BURN: Object.freeze({ period: 0.6, swing: 36, knee: 42, head: 22, crouch: 1.3 }),
  CUT: Object.freeze({ period: 2.2, swing: 10, knee: 12, head: 6, crouch: 1.4 }),
  AWAY: Object.freeze({ period: 3.0, swing: 6, knee: 8, head: 24, crouch: 1 }),
});
export const DEFAULT_GAIT = 'NOD';
/** The gait for a face code; unknown or absent → the default walk. */
export const gaitFor = (face) => LOIS_GAITS[face] || LOIS_GAITS[DEFAULT_GAIT];

/**
 * Pose a rig at time t (seconds): every bone's world joint, tip and angle in the tile's frame. Forward kinematics —
 * a child hangs from its parent's tip and adds its own angle to its parent's. `phase` (0..1) offsets this copy's
 * stride, so a herd of one creature never walks in lockstep. Chains alternate half a stride apart (a gait); each
 * bone down a chain lags its parent by a quarter-stride (the knee follows the hip). t = 0 / a frozen frame → the rest
 * pose, bent by the gait's crouch.
 *
 * @returns {Array<{ id, role, x, y, tx, ty, angle, len }>} in the rig's order
 */
export function poseRig(rig, t, gait = gaitFor(null), phase = 0) {
  if (!rig || !Array.isArray(rig.bones)) return [];
  const byId = new Map();
  const out = [];
  const limbs = new Set(rig.bones.filter((b) => b.role === 'limb').map((b) => b.chain)).size || 1;
  const w = (2 * Math.PI * (Number(t) || 0)) / gait.period;
  for (const b of rig.bones) {
    let angle;
    let x;
    let y;
    if (b.role === 'head') {
      angle = b.angle + gait.head * Math.sin(w * 0.6 + 2 * Math.PI * phase + 1.3);
      x = b.x;
      y = b.y;
    } else {
      const depth = Number(b.id.split('.')[1]) || 0;
      const ph = 2 * Math.PI * (phase + b.chain / limbs) - depth * (Math.PI / 2);
      const swing = depth === 0 ? gait.swing : gait.knee;
      const rest = depth === 0 ? b.angle : b.angle * gait.crouch;
      const local = rest + swing * Math.sin(w + ph);
      const p = b.parent ? byId.get(b.parent) : null;
      angle = p ? p.angle + local : local;
      x = p ? p.tx : b.x;
      y = p ? p.ty : b.y;
    }
    const tx = x + Math.cos(rad(angle)) * b.len;
    const ty = y + Math.sin(rad(angle)) * b.len;
    const posed = { id: b.id, role: b.role, x, y, tx, ty, angle, len: b.len };
    byId.set(b.id, posed);
    out.push(posed);
  }
  return out;
}

/**
 * DAVIS deals the part for one bone: an asset from the stage's own placed shapes, by the seed and the creature's
 * identity — every copy of one creature on one stage wears the same parts (a species look), a new stage or a new seed
 * redresses it. The head and the limbs draw from the same pile; each bone gets its own deal, but a chain's bones are
 * dealt together (thigh, shin, foot of one limb share a hand) so a limb reads as one design.
 */
export function dealPart(stageAssets, seed, tileId, bone, variety = null, index = 0, roleDeal = null) {
  if (!stageAssets.length) return null;
  if (roleDeal && typeof roleDeal.fitOf === 'function') {
    return dealPartByRole(stageAssets, seed, tileId, bone, variety, index, roleDeal.fitOf);
  }
  // #1949 — Davis's mood sets how varied the deal is (Matt, 2026-11-03)
  if (variety === 'wide') {
    // open: every bone its own shape — a seeded order of the pile, one per bone (distinct while the pile allows)
    const order = stageAssets
      .map((id) => ({ id, k: u01(`davis-wide|${seed >>> 0}|${tileId}|${id}`) }))
      .sort((a, b) => a.k - b.k || (a.id < b.id ? -1 : 1));
    return order[index % order.length].id;
  }
  if (variety === 'tight' && bone.role === 'limb') {
    // stuck / sifting: every limb of the creature wears one shape — a tight, graphic look
    return stageAssets[
      Math.floor(u01(`davis-tight|${seed >>> 0}|${tileId}`) * stageAssets.length) % stageAssets.length
    ];
  }
  const hand = bone.role === 'head' ? 'h' : `l${bone.chain}`;
  const depth = bone.role === 'head' ? 0 : Number(bone.id.split('.')[1]) || 0;
  const base = Math.floor(u01(`davis|${seed >>> 0}|${tileId}|${hand}`) * stageAssets.length);
  // down a chain, Davis steps through the pile by a seeded stride — related parts, not one shape repeated
  const step = 1 + Math.floor(u01(`davis-step|${seed >>> 0}|${tileId}|${hand}`) * Math.max(1, stageAssets.length - 1));
  return stageAssets[(base + depth * step) % stageAssets.length];
}

// ─── #1945 — Davis deals by role fit ─────────────────────────────────────────────────────────────────────────────
/** The draw is over fit^k: sharp enough that long thin shapes win the limbs, soft enough that the choice stays varied. */
export const ROLE_DEAL_K = 2;
/** A fit of 0 (or an asset with no traits) still has this much weight: nothing is ever impossible, only unlikely. */
export const ROLE_FIT_FLOOR = 0.05;
/** Down a chain, a part's weight is scaled by (1 − this × its mass): lower bones prefer lighter shapes than the thigh. */
export const LOWER_MASS_PENALTY = 0.9;
/** A bar at least this long (tile units) also leans toward elongated shapes. */
export const LONG_BAR = 15;

/** What Davis needs from a descriptor: { limb, head, mass, elong } (role fits are precomputed data), or null. */
export function partFit(traits) {
  if (!traits || typeof traits !== 'object') return null;
  const r = roleFits(traits);
  return { limb: r.limb, head: r.head, body: r.body, mass: Number(traits.mass) || 0, elong: Number(traits.elong) || 0 };
}

/**
 * The one id → fit lookup the contract AND the wet lab's part preview (#1946) deal with: an import's traits ride its
 * overlay record, the library's are baked. `overlayById` = Map<id, overlay record>.
 */
export const davisFitOf = (overlayById) => (id) => partFit(overlayById.get(id)?.traits || libraryTraits(String(id)));

/** The weight of one asset for one bar. `bar` = { role: 'limb' | 'head', len, depth }. Pure. */
export function partWeight(fit, bar) {
  const f = fit ? (bar.role === 'head' ? fit.head : bar.role === 'body' ? fit.body : fit.limb) : 0;
  let w = Math.pow(Math.max(ROLE_FIT_FLOOR, f), ROLE_DEAL_K);
  if (fit && bar.role === 'limb') {
    if ((Number(bar.len) || 0) >= LONG_BAR) w *= 0.5 + fit.elong;
    if (bar.depth > 0) w *= 1 - LOWER_MASS_PENALTY * fit.mass;
  }
  return w;
}

/** Seeded weighted pick (Efraimidis–Spirakis): argmax of u^(1/w). `skip` = ids already worn down the chain. */
function weightedPick(pile, keyOf, weightOf, skip = null) {
  let best = null;
  let bestK = -1;
  for (const id of pile) {
    if (skip && skip.has(id)) continue;
    const k = Math.pow(u01(keyOf(id)), 1 / weightOf(id));
    if (k > bestK || (k === bestK && (best === null || id < best))) {
      best = id;
      bestK = k;
    }
  }
  return best;
}

/**
 * The role-weighted deal. The API is a bar — `{ role, len, chain, id }` — not a creature bone: the Strandbeest's linkage
 * bars (#1863) deal through the same call. Deterministic: the pile is the caller's (sorted) list, the draw is a seeded
 * hash. Mood still applies: `wide` = every bone its own shape (a weighted seeded order), `tight` = one shape on all limbs.
 */
function dealPartByRole(pile, seed, tileId, bone, variety, index, fitOf) {
  const fits = new Map(pile.map((id) => [id, fitOf(id) || null]));
  const wOf = (depth) => (id) => partWeight(fits.get(id), { role: bone.role, len: bone.len, depth });
  if (variety === 'wide') {
    // every bone its own shape. The head takes the pile's best head fit (a seeded weighted pick); the limbs take
    // consecutive places in one seeded, limb-weighted order of what is left — distinct while the pile allows
    const headKey = (id) => `davis-wide-h|${seed >>> 0}|${tileId}|${id}`;
    const headPick = weightedPick(pile, headKey, (id) =>
      partWeight(fits.get(id), { role: 'head', len: bone.len, depth: 0 }),
    );
    if (bone.role === 'head') return headPick;
    const rest = pile.length > 1 ? pile.filter((id) => id !== headPick) : pile;
    const w = wOf(0);
    const order = rest
      .map((id) => ({ id, k: Math.pow(u01(`davis-wide|${seed >>> 0}|${tileId}|${id}`), 1 / w(id)) }))
      .sort((a, b) => b.k - a.k || (a.id < b.id ? -1 : 1));
    return order[index % order.length].id;
  }
  if (variety === 'tight' && bone.role === 'limb') {
    return weightedPick(pile, (id) => `davis-tight|${seed >>> 0}|${tileId}|${id}`, wOf(0));
  }
  const hand = bone.role === 'head' ? 'h' : `l${bone.chain}`;
  const depth = bone.role === 'head' ? 0 : Number(bone.id.split('.')[1]) || 0;
  // a chain's bones are dealt together from one hand: each depth draws from the same hashes, and never repeats a part
  // already worn higher up the same limb while the pile allows
  const worn = new Set();
  let pick = null;
  for (let d = 0; d <= depth; d++) {
    const skip = pile.length > d ? worn : null;
    pick = weightedPick(pile, (id) => `davis-role|${seed >>> 0}|${tileId}|${hand}|${id}`, wOf(d), skip);
    worn.add(pick);
  }
  return pick;
}

/** One bone's part as an instance: centred on the bone, its box spanning PART_FILL of the bone's length, its "up" along it. */
function placePart(it, p, asset, glow, co, si, flip, fill = PART_FILL) {
  const lx = ((p.x + p.tx) / 2 - 50) * it.scaleX;
  const ly = ((p.y + p.ty) / 2 - 50) * it.scaleY;
  const s = (p.len * fill) / 100;
  return {
    ...it,
    asset,
    opacity: r3(it.opacity * glow),
    key: `${it.key}#${p.id}`,
    x: r3(it.x + lx * co - ly * si),
    y: r3(it.y + lx * si + ly * co),
    scaleX: r3(Math.abs(it.scaleX) * s * flip),
    scaleY: r3(it.scaleY * s),
    // the part's "up" (its box's -y) runs along the bone, root to tip
    rotation: r3(it.rotation + flip * (p.angle + 90)),
  };
}

/**
 * #1960 — Davis deals the beast's body beam by BODY fit (the pile's best body-shaped shapes win the beam). Seeded and
 * hand-keyed, so every copy of one beast on one stage wears the same beam; without a fit table (the role-deal switch
 * off) the pile is dealt by a plain seeded hash, as the rest of the legacy deal is.
 */
export function dealBodyPart(pile, seed, tileId, fitOf = null) {
  if (!pile.length) return null;
  if (typeof fitOf !== 'function') {
    return pile[Math.floor(u01(`davis-body|${seed >>> 0}|${tileId}`) * pile.length) % pile.length];
  }
  const fits = new Map(pile.map((id) => [id, fitOf(id) || null]));
  return weightedPick(
    pile,
    (id) => `davis-body|${seed >>> 0}|${tileId}|${id}`,
    (id) => partWeight(fits.get(id), { role: 'body', len: 0, depth: 0 }),
  );
}

/**
 * #2119 step 3.3 — DAVIS deals a bone's motion SOURCE (figures-spec §8, as ruled): a bone with no recorded
 * `motion` gets its source from Davis at expansion time, a seeded pick keyed on (seed, the tile's family
 * hand, the bone's hand) over the figure's source palette — a chain's bones share a hand, as in dealPart,
 * so a whole chain takes one source. §11 ruling 1 sets the palette: the kinemes the stage is already
 * running (the contract seam resolves them; an empty palette deals nothing and the bone poses natively).
 * The deal is derived in the expansion and never stored back into the record. Precedence, highest first:
 * the record (artist) → Davis's deal → the native default. Davis's mood varies his PART deal only — the
 * spec does not extend it to sources, so `variety` plays no part here.
 *
 * @param {string[]|null} palette source ids ('kineme:<id>'), in the caller's canonical (sorted) order
 * @param {string} boneHand 'h' for a head, 'l<chain>' for a limb chain, a bar name for a linkage figure
 * @returns {string|null} the dealt source, or null when the palette is empty
 */
export function dealBoneSource(palette, seed, hand, boneHand) {
  if (!Array.isArray(palette) || !palette.length) return null;
  return palette[Math.floor(u01(`davis-motion|${seed >>> 0}|${hand}|${boneHand}`) * palette.length) % palette.length];
}

/** A tree bone's deal hand: the head is 'h'; a limb chain shares 'l<chain>' (dealPart's hands). */
const boneHandOf = (bone) => (bone.role === 'head' ? 'h' : `l${bone.chain}`);

/**
 * The figure the re-pipe actually poses, for a tree rig or a mobile: under `frozen` it is the rig with
 * every bone's motion stripped — sources are never evaluated on a frozen frame (§7's shed ladder), so a
 * still of a figure is its rest pose regardless of what its bones carry. Live, it is the rig with Davis's
 * deal filled into the bones that carry no recorded motion (a mobile's bones all carry one — the door
 * saw to that — so a mobile is never dealt). The record's own rig is never mutated: a copy is built only
 * when something actually changes, so a motionless, palette-less figure poses its very own rig.
 */
function effectiveFigureRig(rig, { frozen, palette, seed, hand }) {
  if (frozen) {
    if (!rig.bones.some((b) => b.motion)) return rig;
    return {
      ...rig,
      bones: rig.bones.map((b) => {
        if (!b.motion) return b;
        const copy = { ...b };
        delete copy.motion;
        return copy;
      }),
    };
  }
  if (!palette || !palette.length) return rig;
  let dealt = false;
  const bones = rig.bones.map((b) => {
    if (b.motion) return b; // the record wins over the deal, always
    const source = dealBoneSource(palette, seed, hand, boneHandOf(b));
    if (!source) return b;
    dealt = true;
    return { ...b, motion: { source } };
  });
  return dealt ? { ...rig, bones } : rig;
}

/**
 * The same, for a linkage figure's motion map (keyed by bar name, the beam included): frozen → no map at
 * all (the bars ride the linkage exactly); live → the recorded map with Davis's deal filled into the
 * names that carry no entry. Returns the rig's own map untouched when nothing is dealt.
 */
function effectiveLinkageMotion(rig, { frozen, palette, seed, hand }) {
  if (frozen) return undefined;
  const recorded = rig.motion || {};
  if (!palette || !palette.length) return rig.motion;
  let out = null;
  for (const name of [...LINKAGE_BAR_NAMES, BEAM_ID]) {
    if (recorded[name]) continue; // the record wins over the deal, always
    const source = dealBoneSource(palette, seed, hand, name);
    if (source) (out ??= { ...recorded })[name] = { source };
  }
  return out || rig.motion;
}

/**
 * #2178 — one placed tile's ferrofluid pull sampler, in the shape poseFigure reads
 * (engine/motionCore/rigSources.js): (boneKey, jointX, jointY, tipX, tipY) in RIG units →
 * { dx, dy, dRot } in rig units, or null. The field read itself is engine/dishFluidPull.mjs's
 * (stage-space, ruled: toward the magnet, gated on the published density at the bone); this
 * module owns the tile transform (placePart's mapping), so the conversion lives here: joint
 * and tip go to stage px through the tile's own transform, the stage delta comes back, its
 * rotation is flip-signed into rig terms (placePart applies a rig angle change as
 * flip × Δ on stage), and its offset un-rotates and un-scales (the mapping's inverse — the
 * posers read it only at a root's free joint). Returns null when the field cannot pull this
 * tile at all (no field, no magnets, dial at 0, a degenerate tile transform) — the caller
 * then hands poseFigure no sampler and the figure poses exactly as it did before #2178.
 */
function tilePullSampler(it, field) {
  if (!field || !field.density || !Array.isArray(field.magnets) || !field.magnets.length) return null;
  if (!(Number(field.pull) > 0)) return null;
  if (!it.scaleX || !it.scaleY) return null;
  const W = Number(field.W) || 0;
  const H = Number(field.H) || 0;
  if (!(W > 0) || !(H > 0)) return null;
  const th = rad(it.rotation);
  const co = Math.cos(th);
  const si = Math.sin(th);
  const flip = it.scaleX < 0 ? -1 : 1;
  const toStage = (x, y) => {
    const lx = (x - 50) * it.scaleX;
    const ly = (y - 50) * it.scaleY;
    return [it.x + lx * co - ly * si, it.y + lx * si + ly * co];
  };
  return (key, jx, jy, tx, ty) => {
    const [sjx, sjy] = toStage(jx, jy);
    const [stx, sty] = toStage(tx, ty);
    const pd = bonePullDelta(field, sjx, sjy, stx, sty);
    if (!pd) return null;
    const ox = pd.offX * co + pd.offY * si;
    const oy = -pd.offX * si + pd.offY * co;
    return { dRot: flip * pd.dRot, dx: ox / it.scaleX, dy: oy / it.scaleY };
  };
}

/**
 * #1960 — a beast tile's expansion: the linkage posed bar by bar, each bar bone wearing a part. The 12 bar NAMES are dealt
 * once (a bar is dealt as a depth-0 limb of its own hand) and every leg wears the same set; the beam takes a body-fit
 * deal and stands in for the tile's own mark (the beast IS the linkage, so `it` is not pushed). A stillbirth → [].
 */
function expandBeast(
  it,
  rig,
  pile,
  {
    seed,
    t,
    frozen,
    variety,
    roleDeal,
    hand,
    glow,
    phase,
    roamOpt,
    roamLaw = LIVE_LAW,
    trace,
    poseFigureFn,
    motion,
    seedOffset,
    tileKey,
    pullSampler,
    wear = null,
    clockLaw, // Beat clock BC3 (#2815): which period table the kineme bone sources play; none = the live law
    floor = false, // WEAVE DO3 (#2897): under drawLaw 1 the trace is tagged for the shared FLOOR
  },
) {
  const linkage = { ...rig.linkage, phase: rig.linkage.phase + phase };
  // #1867 — the travelling home: the body advances by its own stance stroke and steers by differential crank phase
  // (engine/beastRoam.js). A frozen frame is home at rest; `roamOpt === false` is the A/B switch (S3b's walk in place).
  // teamLab TL1.3 (#2734): the motion law caps the roam's crank rate and turn gain (engine/beastRoamLaw.mjs). The beast is
  // drawn from the scene contract, never replayed, so the stage hands the live law (expandCreatureInstances' motionLaw
  // option; a pinned golden can name v0); an option the law doesn't bind comes back untouched.
  const params = sanitizeRoam(lawRoamOpt(roamOpt, roamLaw));
  const spec = { seedKey: `${seed >>> 0}|${hand}|${it.key}`, stride: strideTileUnits(rig.linkage.measures), params };
  const roam = roamOpt === false ? null : roamAt(spec, frozen ? 0 : t);
  const crank = roam ? { a: roam.phaseA, b: roam.phaseB } : null;
  // #2119 step 3.3 — through poseFigure when the seam hands it in (the motion map is the effective one:
  // recorded entries plus Davis's deal, or none under frozen); the native solver call otherwise
  let pose = poseFigureFn
    ? poseFigureFn(linkage, frozen ? 0 : t, { drive: 1, crank, motion, seedOffset, tileKey, pullSampler, clockLaw })
    : poseLinkage(linkage, frozen ? 0 : t, 1, crank);
  if (!pose) return [];
  if (roam && (roam.x || roam.y || roam.heading)) {
    // lay the body's place and heading over the posed bones: rotate about the tile's centre, then travel
    const c = Math.cos(roam.heading);
    const s = Math.sin(roam.heading);
    const to = (x, y) => ({
      x: 50 + (x - 50) * c - (y - 50) * s + roam.x,
      y: 50 + (x - 50) * s + (y - 50) * c + roam.y,
    });
    const deg = (roam.heading * 180) / Math.PI;
    pose = pose.map((p) => {
      const a = to(p.x, p.y);
      const b = to(p.tx, p.ty);
      return { ...p, x: a.x, y: a.y, tx: b.x, ty: b.y, angle: p.angle + deg };
    });
  }
  const lens = restBarLengths(rig.linkage);
  const dealt = new Map();
  LINKAGE_BAR_NAMES.forEach((name, i) => {
    const b = { id: `l${i}.0`, role: 'limb', chain: i, len: lens[name] };
    dealt.set(name, dealPart(pile, seed, hand, b, variety, i, roleDeal));
  });
  dealt.set(BEAM_ID, dealBodyPart(pile, seed, hand, roleDeal && roleDeal.fitOf));
  const th = rad(it.rotation);
  const co = Math.cos(th);
  const si = Math.sin(th);
  const flip = it.scaleX < 0 ? -1 : 1;
  const legBones = pose.filter((p) => p.role === 'limb');
  let legs = legBones.map((p) => placePart(it, p, dealt.get(p.name), glow, co, si, flip));
  let beam = placePart(it, pose[0], dealt.get(BEAM_ID), glow, co, si, flip);
  // #2475 — the QUEEN's gait, worn OVER the linkage's own pose: the beam is the root, each bar hangs off the bar it
  // pivots on. A frozen frame, or a beast nobody picked, keeps the very instances above.
  if (wear && !frozen) {
    const worn = wearCreatureGait(
      [
        { inst: beam, id: pose[0].id, parent: null },
        ...legBones.map((p, i) => ({ inst: legs[i], id: p.id, parent: beastBoneParent(p.id) })),
      ],
      it,
      wear,
      seed,
    );
    if (worn) {
      beam = worn[0];
      legs = worn.slice(1);
    }
  }
  // #1868 S5b — the feet's signed trace: a fading ovoid per crank turn, set down behind the beast's own legs and beam
  // (it paints at the beast's slot, so earlier marks show through it — "behind everything" it was not, D6). WEAVE DO3
  // (#2897): under drawLaw 1 each trace mark carries band 'floor', and the scene contract sets the floor under every
  // mark of the layer (the shared FLOOR, W4). A frozen frame, a beast walking in place, and `trace === false` (the A/B
  // switch) leave none.
  const trail =
    roam && !frozen && trace !== false
      ? traceMarks(rig.linkage.measures, spec, t, trace).map((m, i) => {
          const mark = placeMark(it, m, i, glow, co, si, flip);
          return floor ? { ...mark, band: 'floor' } : mark;
        })
      : [];
  return [...trail, ...legs, beam]; // the trace behind, the legs, the body beam over them
}

/** One trace mark as an instance: an ellipse of the signature's extent, its long axis along the beast's heading. */
function placeMark(it, m, i, glow, co, si, flip) {
  const lx = (m.x - 50) * it.scaleX;
  const ly = (m.y - 50) * it.scaleY;
  const sx = Math.abs(it.scaleX) * (Math.max(m.w, 2) / 80);
  const sy = it.scaleY * (Math.max(m.h, 2) / 80);
  return {
    ...it,
    asset: BEAST_TRACE_MARK,
    opacity: r3(it.opacity * glow * m.alpha),
    key: `${it.key}#trace${i}`,
    x: r3(it.x + lx * co - ly * si),
    y: r3(it.y + lx * si + ly * co),
    scaleX: r3(sx * flip),
    scaleY: r3(sy),
    rotation: r3(it.rotation + flip * ((m.heading * 180) / Math.PI)),
  };
}

/**
 * The contract-time expansion: every placed creature tile (an instance whose overlay record carries a rig) becomes
 * its body + one instance per bone. Limb parts draw behind the body, the head in front of it. A part takes the body's
 * layer, colours, opacity and blend — the stage dresses it — and sits along its bone (centred on the bone, its box
 * spanning PART_FILL of the bone's length, its "up" along the bone) through the body mark's own transform.
 *
 * The governor's rungs (the #1433 region ladder, the same flags): `frozen` holds the rest pose; `collapsed` drops the
 * parts — the body alone, the cheapest creature. One exception (#2119 §11 ruling 7): a collapsed MOBILE leaves the
 * stage entirely — its tile is dropped from the list, no hub remains. No other stage shapes to deal from (the
 * creature soloed) → Davis deals from the creature's own body shape.
 *
 * @param {Array} instances the contract's instances (not mutated)
 * @param {Map<string, object>|null} overlayById customAssets by id
 * @param {{ seed: number, t: number, frozen: boolean, collapsed: boolean, face?: string, davis?: string,
 *   fitOf?: (id: string) => object|null, pileOnly?: Set<string>|null,
 *   poseFigure?: Function|null, sourcePalette?: string[]|null, pullField?: object|null }} opts
 *   fitOf = #1945's id → { limb, head, mass, elong } (absent = Davis deals as he always did, byte for byte);
 *   pileOnly = #1945's kit triad pool: the pile is the stage's assets ∩ it, and with no overlap the stage's pile
 *   face = Lois's live face (his gait), davis = Davis's live state (how varied his deal is) — #1949
 *   poseFigure = #2119 step 3.3: the Motion Core figure poser (motionCore/rigSources), handed in by the
 *   scene-contract seam — the same injection shape as fitOf, and for the same reason: the adapter reads
 *   this module (poseRig, LOIS_GAITS), so this module cannot import it back. When it is handed in, posing
 *   flows through it — tree figures, linkage figures and mobiles alike — honouring each bone's recorded
 *   motion and Davis's dealt sources; when it is absent, the native calls pose exactly as they always have.
 *   sourcePalette = Davis's source palette for the deal (dealBoneSource): the kinemes the stage is already
 *   running, resolved by the seam (§11 ruling 1); absent or empty deals nothing.
 *   figurePalette / figurePalettes = #2568 slice 1: the stage palette(s) a figure-gated tile's ink is
 *   picked from — one palette, or a Map<layerId, palette> (the contract seam hands the per-layer map;
 *   a tile wears its own layer's palette). Absent or unusable → no ink change, exactly as before.
 *   figureStage = #2568 slice 3: the figure-stage opt — set by the contract seam only. It enables the
 *   figure ground (and slice 4's ornament); the WetLab miniature path never sets it, so the miniature
 *   keeps exactly its Stage A behaviour. Absent → no ground, exactly as before.
 *   figureGroundShed = #2568 slice 3: the Governor's deeper presentation rung, computed by the seam
 *   (sceneContract's figureGroundShed) — the ground is gone, the figure stands on ink + grading.
 *   figureOrnamentShed = #2568 slice 4: the Governor's shallower presentation rung (sceneContract's
 *   figureOrnamentShed) — ornament sheds BEFORE the ground, so under it the ground may still stand.
 *   figureHeroScale = #2568 slice 6: the hero factor the seam stamps from the doc (creatureHeroScale;
 *   0 or false ⇒ 1, a positive number overrides, unstamped ⇒ HERO_CREATURE_SCALE). Resolves only under
 *   figureStage and only for figure-gated tiles; the miniature never grows.
 *   figureBirths = #2568 slice 5: the birth-beat channel ({ births: { tileKey → driverSec }, driverSec },
 *   engine/figureBirths.mjs's fold, handed in by the seam from the resolver's publication) — a
 *   figure-gated tile inside its BEAT_SECONDS window gathers: each part (and its bone's satellites) is
 *   translated by a seeded per-part offset × the age envelope, converging onto the exact posed
 *   position. The body and the ground never offset (the body is the anchor; the ground is its field).
 *   Absent (old takes, stills, the miniature), frozen, or past the window → byte-identical to no beat.
 *   pullField = #2178: the ferrofluid's published read for this frame ({ density, magnets, pull,
 *   aspectHW, W, H } — engine/dishFluidPull.mjs's field), handed in by the seam from the resolver's
 *   plan. Per placed tile it becomes a pullSampler for poseFigure (tilePullSampler above); absent,
 *   magnet-less or dial-0 it builds no sampler and every figure poses exactly as before. A frozen
 *   frame never pulls — frozen is the exact rest pose, the §7 shed law.
 * @returns {Array} the original array when nothing expands, else a new one
 */
/** The library solid a beast's trace marks are drawn with (a plain ellipse when stretched). */
export const BEAST_TRACE_MARK = 'geo_circle_01';

/**
 * #2568 slice 3 — FIGURE GROUND. One ground instance per figure-gated creature, beneath its parts: a solid
 * disc in the palette's background colour at the figure's footprint, at the dish moth's halo proportion
 * (creatures-spec §4: the halo spans 1.14×, in the palette's bg). Negative space is the mechanism — the
 * WetLab miniature reads because its dark frame carves the figure out of the field; the ground gives the
 * stage figure the same carve. It therefore rides at the tile's FULL opacity (a translucent disc would let
 * the field ghost through and carve nothing), and it is emitted only on the figure-stage opt: the contract
 * seam sets it, the miniature path never does (the miniature already has its frame).
 */
export const GROUND_HALO = 1.14;
const REST_GAIT = Object.freeze({ period: 1, swing: 0, knee: 0, head: 0, crouch: 1 });
/**
 * The figure's footprint radius, in tile units: the farthest rest-pose joint or tip from the tile's centre,
 * floored at the body's own radius — so the ground spans the whole figure at rest, and a gait that reaches
 * wider for a frame never makes the field breathe.
 */
export function figureFootprintRadius(rig) {
  let r = (TILE_BODY_SCALE * 100) / 2;
  for (const p of poseRig(rig, 0, REST_GAIT, 0)) {
    r = Math.max(r, Math.hypot(p.x - 50, p.y - 50), Math.hypot(p.tx - 50, p.ty - 50));
  }
  return r;
}
/** The ground as an instance: the plain ellipse (the BEAST_TRACE_MARK precedent), centred on the tile, turned with the tile's own transform. */
function placeGround(it, radius, bg, flip, floor = false) {
  const s = (2 * radius * GROUND_HALO) / 100;
  return {
    ...it,
    asset: BEAST_TRACE_MARK,
    tint: bg,
    accent: bg,
    opacity: r3(it.opacity),
    key: `${it.key}#ground`,
    scaleX: r3(Math.abs(it.scaleX) * s * flip),
    scaleY: r3(it.scaleY * s),
    rotation: r3(it.rotation),
    ...(floor ? { band: 'floor' } : null), // WEAVE DO3 (#2897): the shared FLOOR under drawLaw 1
  };
}
/** The library stroke a beast wears when no other shape is on the stage. */
export const BEAST_BARE_BAR = 'line_solid_01';

export function expandCreatureInstances(
  instances,
  overlayById,
  {
    seed = 0,
    t = 0,
    frozen = false,
    collapsed = false,
    face = null,
    davis = null,
    fitOf = null,
    pileOnly = null,
    beastRoam = null,
    beastTrace = null,
    motionLaw = LIVE_MOTION_LAW, // teamLab TL1.3 (#2734): the law the beast roams under (the live stage: the live law)
    drawLaw = 0, // WEAVE DO3 (#2897): 1 tags the figure ground and the beast trace band 'floor'; 0 / absent = untagged, as before
    poseFigure = null,
    sourcePalette = null,
    pullField = null,
    gaitWorn = null,
    figurePalette = null,
    figurePalettes = null,
    figureStage = false,
    figureGroundShed = false,
    figureOrnamentShed = false,
    figureBirths = null,
    figureHeroScale = undefined,
    clockLaw, // Beat clock BC3 (#2815): the law the kineme bone sources play (the scene contract names it); none = live
  } = {},
) {
  if (!overlayById) return instances;
  const wear = sanitizeGaitWorn(gaitWorn); // #2475 — null (no creature pick) = every tile poses exactly as before
  const birthsChan = sanitizeFigureBirths(figureBirths); // #2568 slice 5 — null (no channel) = no beat, exactly as before
  const heroScale = figureStage ? heroFactorOf(figureHeroScale) : 1; // #2568 slice 6 — stage only; the miniature never grows
  const rigOf = (id) => {
    const rec = overlayById.get(id);
    return isWetlabTile(rec) ? sanitizeRig(rec.rig) : null; // #2709: a creature or a beast tile
  };
  // #2119 §11 ruling 7 — under the collapsed rung a mobile leaves the stage ENTIRELY: no hub remains. A creature
  // or a beast keeps its body (the unexpanded tile, below), so only mobile tiles are dropped here; with no mobile
  // placed, the very array that came in goes back — a mobileless scene's contract is untouched.
  if (collapsed) {
    const mobileIds = new Set();
    for (const it of instances) {
      const rig = rigOf(it.asset);
      if (rig && rig.figure === 'mobile') mobileIds.add(it.asset);
    }
    if (!mobileIds.size) return instances;
    return instances.filter((it) => !mobileIds.has(it.asset));
  }
  // #1947 — the family: the founder whose skeleton this creature carries (a founder is its own); its parts are dealt
  // by the founder's hand, so kin resemble each other, and kin shimmer together
  const familyOf = (id) => sanitizeKin(overlayById.get(id)?.kin) || String(id).replace(/^user:/, '');
  // #2568 slice 1 — the figure gate, read off the tile entry exactly as the rig and the kin are: only a wet-lab
  // creature tile can carry a validated LOOK gene. The palette is the tile's OWN layer's (figurePalettes, a
  // Map<layerId, palette> from the contract seam), falling back to a single handed palette (the miniature).
  // #2568 QA fix — the gate ALSO requires a tree rig: a beast (linkage) or a mobile flows through this same
  // expansion, and a stray valid look/ornament on such an entry (they survive the overlay door, which keeps
  // them on any wet-lab creature record) must not open the gate. Every figure device below — ink, grading,
  // ground, ornament, hero scale, the birth beat, and (through heroIt) the pull sampler's tile — is keyed on
  // these two accessors. The tree-rig test itself is the shared isFigureTreeRig (above), whose only other
  // consumer is the resolver fold's standing gate (liveResolve's figureGateIdsOf) — one definition, both gates.
  const figTreeRigOf = (id) => {
    const rig = rigOf(id);
    return isFigureTreeRig(rig) ? rig : null;
  };
  const figLookOf = (id) => {
    const rec = overlayById.get(id);
    return isWetlabTile(rec) && figTreeRigOf(id) ? sanitizeFigureLook(rec.look) : null;
  };
  // #2568 slice 4 — the ornament count channel, read off the tile entry exactly like the gate beside it
  const figOrnamentOf = (id) => {
    const rec = overlayById.get(id);
    return isWetlabTile(rec) && figTreeRigOf(id) ? sanitizeFigureOrnament(rec.ornament) : null;
  };
  const figPaletteOf = (it) => {
    if (figurePalettes && typeof figurePalettes.get === 'function') {
      const pal = sanitizeFigurePalette(figurePalettes.get(it.layer));
      if (pal) return pal;
    }
    return sanitizeFigurePalette(figurePalette);
  };
  if (!instances.some((it) => rigOf(it.asset))) return instances;
  let stageAssets = [
    ...new Set(instances.map((it) => it.asset).filter((id) => !rigOf(id) && id !== 'creature')),
  ].sort();
  if (pileOnly && pileOnly.size) {
    const inKits = stageAssets.filter((id) => pileOnly.has(id));
    if (inKits.length) stageAssets = inKits; // no overlap → the stage pile, untouched
  }
  const roleDeal = typeof fitOf === 'function' ? { fitOf } : null;
  const poseFigureFn = typeof poseFigure === 'function' ? poseFigure : null;
  const gait = gaitFor(face);
  const variety = varietyFor(davis);
  const out = [];
  let stageOrnamentUsed = 0; // #2568 slice 4 — the per-stage ornament cap, spent in instance order
  for (const it of instances) {
    const rig = rigOf(it.asset);
    if (!rig) {
      out.push(it);
      continue;
    }
    // the stage's shapes; with none (the creature soloed), the shape it is made of; with neither, the body alone
    // a beast alone on a bare stage (every other shape off) wears plain bars, so it still walks — never an empty tile
    const pile = stageAssets.length
      ? stageAssets
      : rig.linkage
        ? [BEAST_BARE_BAR]
        : rig.body && !rigOf(rig.body)
          ? [rig.body]
          : [];
    if (!pile.length) {
      out.push(it);
      continue;
    }
    const phase = u01(`lois|${it.key}|${it.seedOffset}`);
    const family = familyOf(it.asset);
    const hand = `user:${family}`; // a founder's own tile id — so a founder's deal is exactly what it always was
    const glow = frozen ? 1 : kinShimmer(family, t);
    // #2568 slice 6 — hero scale: a figure-gated tile on a figure stage is scaled about its own centre
    // before the figure is built, so the pull sampler below and every placement (parts, ground,
    // ornament — all derive their geometry from the tile instance's transform) grow with it. Ungated
    // tiles, beasts and mobiles carry no gate, so heroIt is the very instance that came in for them.
    // Casting C4 (#2599) — a cast hero is not scaled again: castStage already sized it (spec §4). Keyed `h<slot>-…`.
    const figLook = figLookOf(it.asset);
    const heroIt =
      figLook && heroScale !== 1 && !isCastHeroKey(it.key)
        ? { ...it, scaleX: r3(it.scaleX * heroScale), scaleY: r3(it.scaleY * heroScale) }
        : it;
    // #2178 — this tile's pull sampler: only through the poseFigure seam (the native calls have
    // no slot for it), never on a frozen frame (the exact rest pose), and null whenever the
    // field cannot pull this tile — the figure then poses exactly as it did before #2178.
    const pullSampler = poseFigureFn && !frozen ? tilePullSampler(heroIt, pullField) : null;
    if (rig.linkage) {
      out.push(
        ...expandBeast(it, rig, pile, {
          seed,
          t,
          frozen,
          variety,
          roleDeal,
          hand,
          glow,
          phase,
          roamOpt: beastRoam,
          roamLaw: lawFor(motionLaw), // TL1.3 (#2734)
          trace: beastTrace,
          floor: drawLaw === 1, // WEAVE DO3 (#2897)
          poseFigureFn,
          motion: poseFigureFn
            ? effectiveLinkageMotion(rig, { frozen, palette: sourcePalette, seed, hand })
            : rig.motion,
          seedOffset: it.seedOffset,
          tileKey: it.key,
          pullSampler,
          wear,
          clockLaw,
        }),
      );
      continue;
    }
    // #2119 step 3.3 — through poseFigure when the seam hands it in: the effective rig carries the
    // record's motion plus Davis's deal (or no motion at all under frozen), and a placed mobile poses
    // from its authored rest instead of through the gait — 3.2's stated limitation, retired. Lois's
    // face still chooses the gait, through the adapter's own gaitFor read of opts.face.
    const pose = poseFigureFn
      ? poseFigureFn(effectiveFigureRig(rig, { frozen, palette: sourcePalette, seed, hand }), frozen ? 0 : t, {
          face,
          phase,
          seedOffset: it.seedOffset,
          tileKey: it.key,
          pullSampler,
          clockLaw,
        })
      : poseRig(rig, frozen ? 0 : t, gait, phase);
    const th = rad(it.rotation);
    const co = Math.cos(th);
    const si = Math.sin(th);
    const flip = it.scaleX < 0 ? -1 : 1;
    // #2568 slice 1 — figure ink: a figure-gated tile (it carries its LOOK gene) with a stage palette to wear
    // dresses its body and parts in the LOOK's outfit (figureInkFamily): the body wears the family's darkest
    // swatch with the head's as its accent; each part's tint is its role's swatch and its accent the body's, so
    // the whole figure reads as one outfit against the room. No gate or no palette → figIt is the very instance
    // that came in and every part inherits exactly as before.
    const figPal = figLook ? figPaletteOf(it) : null;
    const outfit = figLook ? figureInkFamily(figLook, family, figPal) : null;
    const figIt = outfit ? { ...heroIt, tint: outfit.body, accent: outfit.head } : heroIt;
    // #2568 slice 5 — the birth beat: a figure-gated tile inside its window gathers. Each posed bone
    // (limb + head) is translated by a seeded per-part offset (the tile's hand + the bone id, bounded
    // by BEAT_REACH) × the age envelope, applied to the posed bone before placement, so the part and
    // its bone's satellites (placed from the same pose below) converge onto the exact posed position.
    // The body and the ground do NOT offset — the body is the anchor the parts gather onto, the ground
    // is its field. Frozen (which at the seam already includes reducedMotion) → no offsets: the exact
    // rest pose. No birth entry → beatPose is the very pose array, byte-identical. Like the ground and
    // the ornament, the beat rides the figure-stage opt: the miniature path never sets it (and never
    // hands a channel in), so the miniature cannot beat.
    let beatPose = pose;
    if (birthsChan && figLook && figureStage && !frozen) {
      const born = birthsChan.births.get(it.key);
      if (born !== undefined) {
        const e = beatEnvelope(birthsChan.t - born);
        if (e > 0) {
          beatPose = pose.map((p) => {
            const ang = u01(`fig-beat-a|${hand}|${p.id}`) * 2 * Math.PI;
            const mag = BEAT_REACH * (0.55 + 0.45 * u01(`fig-beat-m|${hand}|${p.id}`)) * e;
            const ox = Math.cos(ang) * mag;
            const oy = Math.sin(ang) * mag;
            return { ...p, x: p.x + ox, y: p.y + oy, tx: p.tx + ox, ty: p.ty + oy };
          });
        }
      }
    }
    const parts = beatPose.map((p, boneIndex) => {
      const bone = rig.bones.find((b) => b.id === p.id);
      // #2568 slice 2 — hierarchy grading rides the same gate (palette or none): a gated tile's parts are
      // sized by role and depth (partFillFor); an ungated tile keeps the flat PART_FILL inside placePart.
      const depth = p.role === 'head' ? 0 : Number(p.id.split('.')[1]) || 0;
      const placed = placePart(
        figIt,
        p,
        dealPart(pile, seed, hand, bone, variety, boneIndex, roleDeal),
        glow,
        co,
        si,
        flip,
        ...(figLook ? [partFillFor(p.role, depth)] : []),
      );
      return {
        role: p.role,
        id: p.id,
        parent: bone && bone.parent != null ? bone.parent : null,
        inst: outfit ? { ...placed, tint: p.role === 'head' ? outfit.head : outfit.limb, accent: outfit.body } : placed,
      };
    });
    // #2475 — the QUEEN's gait, worn OVER the creature's own pose ("Creature pose still composes UNDER the gait"): the
    // body is the root, each bone hangs off its parent bone (a head or a chain's first bone off the body). A frozen
    // frame, or a creature nobody picked, keeps the very instances above.
    let body = figIt;
    if (wear && !frozen) {
      const worn = wearCreatureGait(
        [
          { inst: figIt, id: '#body', parent: null },
          ...parts.map((p) => ({ inst: p.inst, id: p.id, parent: p.parent ?? '#body' })),
        ],
        it,
        wear,
        seed,
      );
      if (worn) {
        body = worn[0];
        parts.forEach((p, i) => {
          p.inst = worn[i + 1];
        });
      }
    }
    // #2568 slice 3 — the figure ground, beneath the whole figure: figure-gated, figure-stage only, a
    // palette bg to paint, and the deeper shed rung not taken. It is a field, not a part — the Queen's
    // gait wear above never moves it, and a frozen frame keeps it (it is not motion).
    const ground =
      figureStage && !figureGroundShed && figPal && figPal.bg
        ? placeGround(heroIt, figureFootprintRadius(rig), figPal.bg, flip, drawLaw === 1)
        : null;
    // #2568 slice 4 — the ornament: satellites along the bones, dealt from the same pile through the
    // same deal machinery under their own hand (`${hand}|orn`, a running index), wearing the limb role's
    // ink. The count is the tile's genome channel, capped per figure and per stage (spent in instance
    // order — when the stage cap is hit, later figures simply get fewer, then none). Figure-gated (the
    // count channel belongs to the `look` gate), figure-stage only, and shed on the SHALLOWER rung —
    // before the ground. The count is spread over the bones in rig order, the remainder to the earlier
    // bones; each satellite sits at a seeded fraction along its bone with a small seeded lateral offset.
    const ornaments = [];
    const ornCount = figLook ? figOrnamentOf(it.asset) : null;
    if (figureStage && !figureOrnamentShed && ornCount) {
      const budget = Math.min(ornCount, ORNAMENT_PER_FIGURE_MAX, ORNAMENT_STAGE_MAX - stageOrnamentUsed);
      const nb = beatPose.length;
      let ornIndex = 0;
      for (let bi = 0; bi < nb && ornaments.length < budget; bi++) {
        const k = Math.floor(budget / nb) + (bi < budget % nb ? 1 : 0);
        const p = beatPose[bi];
        const bone = rig.bones.find((b) => b.id === p.id);
        for (let j = 0; j < k; j++) {
          const frac = (j + 0.5 + (u01(`fig-orn-f|${hand}|${p.id}|${j}`) - 0.5) * 0.6) / k;
          const lat = (u01(`fig-orn-l|${hand}|${p.id}|${j}`) - 0.5) * 0.44 * p.len;
          const placed = placeOrnament(
            figIt,
            p,
            dealPart(pile, seed, `${hand}|orn`, bone, variety, ornIndex, roleDeal),
            glow,
            co,
            si,
            flip,
            j,
            frac,
            lat,
          );
          ornaments.push({
            role: p.role,
            inst: outfit ? { ...placed, tint: outfit.limb, accent: outfit.body } : placed,
          });
          ornIndex++;
        }
      }
      stageOrnamentUsed += ornaments.length;
    }
    if (ground) out.push(ground);
    for (const p of parts) if (p.role === 'limb') out.push(p.inst);
    for (const o of ornaments) if (o.role === 'limb') out.push(o.inst);
    out.push(body);
    for (const p of parts) if (p.role === 'head') out.push(p.inst);
    for (const o of ornaments) if (o.role === 'head') out.push(o.inst);
  }
  return out;
}
