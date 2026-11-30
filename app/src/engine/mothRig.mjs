// engine/mothRig.mjs — #2168 (the moth slice): the moth as a pure RIG.
//
// Matt's ruling (2026-11-13, #2168): the moth becomes a full rigid cut-out rig like the creatures and
// the beast — invisible bones, parts dealt from the stage and riding their bones rigidly. The mesh-bent
// wings (engine/wingWarp.mjs skinning) and the feather fan (engine/featherFan.js) are retired from the
// moth: nothing here bends a mesh and nothing grows plumage on a surface.
//
// The rig's geometry still comes from the moth's skeleton (engine/skeleton.js, MOTH_SKELETON_PLAN — the
// spine and the fore/hind chains off the pilot body's attach points), but the skeleton is now only the
// rig's REST SHAPE. It is converted here into a figure in the creatureRig bone shape and posed through
// Motion Core's poseFigure (engine/motionCore/rigSources.js) — the same poser every other figure on
// the stage runs through (P7, #2119).
//
// Why a MOBILE figure: a moth has no gait and no linkage — its flap is authored into the rest pose each
// frame by the builder (the skeleton is rebuilt with the frame's beat, exactly as it always was), and
// the mobile path of poseFigure (figures-spec §4) composes each bone locally from that authored rest:
// root bones at their authored joints, children hanging from their parent's posed tip, rigidly. No
// LOIS gait ever touches a wing, so the left and right chains stay the mirror pair the skeleton built
// them as — a gait's per-chain phase would flap the two sides out of step and break the moth's symmetry
// by construction. Bones carry no `motion` entries: poseFigure reads an absent source as rest, which
// for a mobile is the authored hang itself.
//
// Bone map (skeleton → rig):
//   spine (4 segments)  → ONE head bone `h`: base = the spine's first joint, tip = the head point.
//                         The dealt BODY part (creatureRig's dealBodyPart, body role) is placed by the
//                         builder over the spine at the creature's centre — the beast's beam pattern:
//                         the body is a dealt part too, not a stamp of its own (ruling 2).
//   fore chain L / R    → limb chains 0 / 1, bones l<chain>.0..2 (root → tip)
//   hind chain L / R    → limb chains 2 / 3, present only while the second pair has size (the skeleton
//                         itself omits them below the same threshold the recipe always used).
// Angles: a root bone's `angle` is its authored direction (degrees, 0 = +x, the poseRig convention);
// a child's `angle` is its local angle against its parent — the skeleton's own localAngleDeg, which is
// exactly the mobile composition's authored local angle.
import { poseFigure } from './motionCore/rigSources.js';

/** The moth's ground disc asset (the figure ground's own mark, creatureRig's BEAST_TRACE_MARK). */
export const MOTH_GROUND_ASSET = 'geo_circle_01';

/** Chain indices in the rig, by skeleton chain + side. */
const CHAIN_INDEX = Object.freeze({ 'fore/L': 0, 'fore/R': 1, 'hind/L': 2, 'hind/R': 3 });

/**
 * Convert a built moth skeleton (creature-local centred units) into a mobile figure rig.
 * Pure: the same skeleton always converts to the same rig.
 * @returns {{ figure: 'mobile', body: string, bones: Array } | null} null when the skeleton has no chains.
 */
export function mothRigFromSkeleton(skel) {
  const bones = (skel && skel.bones) || [];
  const spine = bones.filter((b) => b.chain === null || b.chain === undefined);
  const chains = bones.filter((b) => b.chain);
  if (!chains.length) return null;
  const out = [];
  if (spine.length) {
    const first = spine[0];
    const last = spine[spine.length - 1];
    const len = spine.reduce((a, b) => a + b.length, 0);
    out.push({
      id: 'h',
      role: 'head',
      chain: -1,
      parent: null,
      x: first.base.x,
      y: first.base.y,
      angle: Math.atan2(last.tip.y - first.base.y, last.tip.x - first.base.x) * (180 / Math.PI),
      len,
    });
  }
  const byChain = new Map();
  for (const b of chains) {
    const key = `${b.chain}/${b.side}`;
    if (!byChain.has(key)) byChain.set(key, []);
    byChain.get(key).push(b);
  }
  for (const [key, list] of byChain) {
    const chain = CHAIN_INDEX[key];
    if (chain === undefined) continue;
    list.forEach((b, depth) => {
      out.push({
        id: `l${chain}.${depth}`,
        role: 'limb',
        chain,
        parent: depth === 0 ? null : `l${chain}.${depth - 1}`,
        x: depth === 0 ? b.base.x : 0,
        y: depth === 0 ? b.base.y : 0,
        angle: depth === 0 ? b.angleDeg : b.localAngleDeg,
        len: b.length,
      });
    });
  }
  return out.length ? { figure: 'mobile', body: '', bones: out } : null;
}

/**
 * Pose a moth rig through poseFigure (the mobile path: authored rest, rigid FK). Returns posed bones
 * { id, role, x, y, tx, ty, angle, len } in creature-local centred units — the shape the builder places
 * dealt parts from (placePart's shape, as in creatureRig).
 */
export function poseMothRig(rig, t = 0) {
  if (!rig) return [];
  return poseFigure(rig, t, {});
}

/** The most bone parts one moth can carry: 1 head + 4 chains × 3 bones. */
export const MOTH_RIG_BONES_MAX = 13;

/**
 * #2168 — the moth rig's Governor shed rungs, on the same ladder the other families stand on
 * (gl/sceneContract.js's #2568 / #1433 rungs, read off the resolver input's governor fields — the
 * resolver input carries the same perfTier1 / quality / assetThin / perfClamp / slowRender fields
 * the contract doc does):
 *   'trimmed'   tier 1 (perfTier1, any quality): the tip bone of every chain sheds — the rig keeps
 *               body, head, roots and knees. (Figure ornament's rung: decoration first.)
 *   'frozen'    tier 2 (perfTier1 + quality 'performance'): the rig holds its REST pose — the flap
 *               beat reads 0 — while the full rig still stands. (The region-kineme freeze's rung.)
 *   'collapsed' the collapse rung (frozen + assetThin / perfClamp / slowRender): the rig sheds to
 *               the dealt body part alone. (The creature expansion's collapsed rung, verbatim.)
 * Exports / stills / direct callers carry no governor fields and never shed.
 * @returns {'full'|'trimmed'|'frozen'|'collapsed'}
 */
export function mothRigShed(input) {
  if (!input || !input.perfTier1) return 'full';
  if (String(input.quality || '') !== 'performance') return 'trimmed';
  if (input.assetThin || input.perfClamp || input.slowRender) return 'collapsed';
  return 'frozen';
}
