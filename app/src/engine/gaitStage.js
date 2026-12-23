// engine/gaitStage.js — #2329 (GAIT M3): a construct wearing a moving gait, posed piece by piece. Pure.
//
// The stage hook (gl/liveResolve.mjs → engine/constructStage.js) deals a construct as its pieces only when `moving`
// says so (Matt's 2026-11-18 ruling: at rest a construct IS its flat tile). This module supplies both halves:
//   moving(item)  true only for a construct tile whose assigned gait has a non-zero amount
//   pose(...)     the pieces' marks, moved by the gait's per-node amounts through the REGISTERED kineme drivers
//
// The drivers are the KINEME drivers themselves (engine/kineme.js evaluateKineme), not a re-derivation: each node is
// evaluated with ITS role's amounts at ITS beat time (engine/gait.js evaluateGait: the wearer's phase plus
// depth × cascade, so a leaf follows the root). Only the channels a piece can show are read: scale (breath, pulse)
// and position (drift). brush-wobble has no stage consumer on main and palette-breath needs the bind-cache colour
// arrays, so a gait's amounts for those two are evaluated and left unapplied here — the Canon defaults name neither.
//
// The parent transform: each node's motion is a similarity about its own centre (scale by 1 + dScale, move by
// dx, dy), and a child wears its parent's motion before its own — map(child) = map(parent) ∘ local(child). A
// wandering root carries the whole shape; a breathing joint carries its leaves with it, so the joins hold.
//
// Hard gate: no stamp, or no moving gait → no options at all (the hook then sees no `moving` and returns the same
// array). Anchored drivers: at beat time where every node's driver time is 0 the pose is the rest pose.
import { evaluateGait, gaitBeatTime, GAIT_DEFAULT_BPM } from './gait.js';
import { evaluateKineme } from './kineme.js';
import { composeJoint, POSE_IDENTITY } from './motionCore/index.js'; // #2825: one rule for a pose and for a child on its parent
import { gaitsOfStamp } from './gaitAssign.js';
import { gaitFeel } from './feel.mjs'; // #2827: the 12 principles on the gait
import { CANON_GAITS } from '../data/canon/gaits.js';

/** Driver id → the kineme ctx amount key. */
const AMOUNT_KEY = Object.freeze({
  breath: 'breath',
  drift: 'drift',
  pulse: 'pulse',
  'brush-wobble': 'brushWobble',
  'palette-breath': 'paletteBreath',
});
/** Kineme phase slots per wearer: a construct has at most this many pieces (CONSTRUCT_MAX_PARTS is 16). */
const SLOTS_PER_WEARER = 64;

function hash32(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** A dealt construct's pieces as a gait tree (node k ↔ piece k). */
function treeOfPieces(pieces) {
  const at = new Map(pieces.map((p, k) => [p.id, k]));
  let maxDepth = 0;
  const nodes = pieces.map((p, k) => {
    const d = p.depth | 0;
    if (d > maxDepth) maxDepth = d;
    return { id: k, parent: p.parent == null ? -1 : (at.get(p.parent) ?? -1), depth: d };
  });
  return { nodes, maxDepth };
}

/**
 * One node's own motion under a gait (a Motion Core pose, #2825): the amounts its role gives it, at its beat time, through
 * the registered drivers. at: { x, y, slot } its centre and phase slot; o: { seed, bpm, canvasW, canvasH }.
 * @param {Array<[string, number]>} drivers  [driver id, amount]
 */
export function gaitNodePose(drivers, beat, at, o) {
  const amounts = {};
  let any = false;
  for (const [id, amount] of drivers) {
    const key = AMOUNT_KEY[id];
    if (key && amount > 0) {
      amounts[key] = amount;
      any = true;
    }
  }
  if (!any) return POSE_IDENTITY;
  const secPerBeat = 60 / (o.bpm > 0 ? o.bpm : 120);
  const d = evaluateKineme(
    { n: 1, index: Int32Array.of(at.slot), x: Float64Array.of(at.x), y: Float64Array.of(at.y) },
    {
      seed: o.seed | 0,
      driverSec: beat * secPerBeat,
      boilStep: 0,
      amounts,
      canvasW: o.canvasW,
      canvasH: o.canvasH,
      anchored: true,
    },
  );
  const s = 1 + d.dScale[0];
  return { dx: d.dx[0], dy: d.dy[0], dRot: 0, sx: s, sy: s, dAlpha: 0 };
}

/**
 * Pose one construct's piece marks by a gait. Returns NEW marks, or the same `marks` when the gait moves nothing here.
 * @param marks    [{ assetId, x, y, rotation, scale }] — pieceMark of each piece, in piece order
 * @param pieces   expandConstructPieces(...).pieces (ids, parents, depths)
 * @param gait     a sanitized gait
 * @param o        { beatTime, bpm, wearerSeed, seed, slot, canvasW, canvasH, feel?, style? } — feel (#2827): absent or 0 =
 *                 the gait alone, the very same marks
 */
export function poseConstruct(marks, pieces, gait, o) {
  const n = Array.isArray(marks) ? marks.length : 0;
  if (!n || !Array.isArray(pieces) || pieces.length !== n) return marks;
  const tree = treeOfPieces(pieces);
  const ev = evaluateGait({ n }, gait, tree, o.beatTime, o.wearerSeed >>> 0);
  if (!ev || !ev.active) return marks;
  const base = ((o.slot | 0) % 1024) * SLOTS_PER_WEARER;
  const ids = Object.keys(ev.amounts);
  const maps = new Array(n); // the composed map of each node: p → s·p + t
  const out = new Array(n);
  for (let k = 0; k < n; k++) {
    const { x: cx, y: cy } = marks[k];
    const own = ids.map((id) => [id, ev.amounts[id][k]]);
    const p = gaitNodePose(own, ev.beat[k], { x: cx, y: cy, slot: base + k }, o);
    const par = tree.nodes[k].parent;
    const m = composeJoint(par >= 0 && par < k ? maps[par] : null, { cx, cy, s: p.sx, dx: p.dx, dy: p.dy });
    maps[k] = m;
    out[k] = { ...marks[k], x: m.s * cx + m.tx, y: m.s * cy + m.ty, scale: marks[k].scale * m.s };
  }
  return o.feel > 0 ? wearFeel(out, tree, gait, o) : out;
}

const topAmount = (gait) => {
  let top = 0;
  for (const r of Object.values((gait && gait.roles) || {}))
    for (const d of r.drivers || []) top = Math.max(top, d.amount);
  return top;
};

/**
 * #2827 — the feel layer over a posed construct: the bar's accent (engine/feel.mjs), handed down the tree the way the gait
 * is. A piece swings about its parent's centre and carries its own children; its stretch is its own. The accent counts the
 * show's beat, not the wearer's phase, so every construct lands on the downbeat together, and a tip a cascade later.
 */
function wearFeel(posed, tree, gait, o) {
  const loudest = (style) => topAmount(CANON_GAITS[style]?.performing);
  const styles = typeof o.style === 'string' ? [[o.style, 1]] : (o.style ?? []); // several while one eases into the next
  const full = styles.reduce((sum, [id, w]) => sum + loudest(id) * w, 0);
  if (!(full > 0)) return posed;
  const level = Math.min(1, topAmount(gait) / full);
  const cascade = Number.isFinite(gait.cascade) ? gait.cascade : 0;
  const ride = []; // each node's turn: p → rot(p, deg) + t
  return posed.map((m, k) => {
    const { parent, depth } = tree.nodes[k];
    const up = parent >= 0 && parent < k ? ride[parent] : { deg: 0, tx: 0, ty: 0 };
    const f = gaitFeel(o.beatTime - depth * cascade, {
      style: styles,
      feel: o.feel,
      level,
      side: ((o.wearerSeed >>> 0) + k) & 1 ? 1 : -1,
      depth01: tree.maxDepth ? depth / tree.maxDepth : 0,
    });
    const pivot = parent >= 0 && parent < k ? posed[parent] : m;
    const own = f ? f.rot : 0;
    // where the pivot goes with the parent's turn, then this piece about it
    const at = turn(pivot.x, pivot.y, up.deg);
    const deg = up.deg + own;
    const back = turn(pivot.x, pivot.y, deg);
    ride[k] = { deg, tx: at.x + up.tx - back.x, ty: at.y + up.ty - back.y };
    if (!f && deg === 0) return m;
    const p = turn(m.x, m.y, deg);
    return {
      ...m,
      x: p.x + ride[k].tx,
      y: p.y + ride[k].ty,
      rotation: (m.rotation || 0) + deg,
      ...(f ? { scale: m.scale * f.sx, scaleY: m.scale * f.sy } : {}),
    };
  });
}
function turn(x, y, deg) {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: x * c - y * s, y: x * s + y * c };
}

/**
 * The stage options for one frame: { moving, pose } for constructPieceItems, or null when no moving gait stands
 * (pass nothing: the hook's hard gate).
 * @param stamp   the frame input's `gaits` (engine/gaitAssign.js gaitInputStamp)
 * @param frame   { driverSec, beatPos?, seed, canvasW, canvasH } — the kineme clock, the integrated beat (BC0 #2812:
 *                the frame clock's beatPos; absent = driverSec × bpm / 60, as a take recorded before it replays) and the seed
 */
export function gaitStageOptions(stamp, frame = {}) {
  const gaits = gaitsOfStamp(stamp);
  if (!gaits) return null;
  const worn = new Map();
  for (const [target, gait] of gaits) worn.set(target, { gait, bpm: stamp.bpm });
  return gaitStageOptionsFor(worn, frame);
}

/**
 * #2329 follow-up — the same options from what each wearer wears this frame (engine/gaitBlend.js step(): a Map
 * target → { gait, bpm }, a cross-fade mid-swap or the stamped record itself). Each wearer's beat counts at its own
 * tempo, so a wearer easing to still after the stamp is gone keeps the beat it was moving on.
 */
export function gaitStageOptionsFor(
  worn,
  { driverSec = 0, beatPos = null, seed = 0, canvasW = 0, canvasH = 0, feel = 0 } = {},
) {
  if (!(worn instanceof Map) || !worn.size) return null;
  return {
    moving: (item) => !!item && worn.has(item.assetId),
    pose: (marks, pieces, tile, slot) => {
      const w = worn.get(tile.assetId);
      if (!w) return marks;
      const who = `${tile.assetId}|${tile.key ?? slot}`;
      return poseConstruct(marks, pieces, w.gait, {
        beatTime: gaitBeatTime({ beatPos, bpm: w.bpm, driverSec }), // BC0 (#2812): the integrated beat when one stands
        // BC0: on the integrated beat the beat→seconds scale is the fixed default (an integrated clock never re-scales its
        // past; w.bpm would re-scale every driver's time at a tap). Without a beatPos: the wearer's own tempo, as ever.
        bpm: Number.isFinite(beatPos) ? GAIT_DEFAULT_BPM : w.bpm,
        wearerSeed: (seed ^ hash32(who)) >>> 0,
        seed,
        slot,
        canvasW,
        canvasH,
        feel, // #2827
        style: w.style ?? w.gait.canon,
      });
    },
  };
}
