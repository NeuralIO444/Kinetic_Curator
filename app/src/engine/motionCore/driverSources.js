// engine/motionCore/driverSources.js — #2823: the CPU kineme drivers as Motion Core sources.
//
// The drivers themselves stay in engine/kineme.js (KINEME_DRIVERS, #2115) and the stage runs them there, over whole arrays;
// this file only reads one of them for ONE node, through the same evaluator, so a driver answers the contract's
// evaluate(node, t) like every other mover. Nothing is re-derived.
//
// Only a driver that moves the pose is a mover: breath, drift, pulse. brush-wobble writes an edge wobble and palette-breath a
// palette slot, which the Pose has no field for, so they are not sources. The rhythm patterns (ORGANIC, CADENCE) fold through
// the same composeChannels but have no clock at all: they are placement, not motion, and are not sources either.
//
// The pose is the drivers' own, before mark law 2 shapes a PULSE for the stage's marks (engine/kineme.js `weight`): the gaits,
// which add their own squash and stretch, use it as it is here.
//
// ANCHOR LAW: the drivers are evaluated ANCHORED (#1128), so every delta is exactly 0 at driver time 0 for every phase.
import { registerCostTier } from '../kernel/costRegistry.mjs';
import { KINEME_DRIVERS, evaluateKineme } from '../kineme.js';
import { registerMotionSource } from './index.js';

export const DRIVER_COST_TIER = 'motionCore/driver-adapter';
registerCostTier(DRIVER_COST_TIER, { tier: 0, notes: '#2823: one CPU driver read for one node. No per-frame caller; the stage runs the drivers over arrays' });

const POSE_TARGETS = new Set(['x', 'y', 'scale']);
/** The drivers that move the pose, in evaluation order. */
export const POSE_DRIVERS = Object.freeze(KINEME_DRIVERS.filter((d) => d.targets.every((t) => POSE_TARGETS.has(t))));

/** The source id a driver registers under. */
export const driverSourceId = (id) => `driver:${id}`;

/**
 * One driver's pose for one node. ctx: { amount (0..1, default 1), seed, canvasW, canvasH }; the node's `seedOffset` is its
 * slot on the stage, which is what the drivers hash their phase from.
 */
export function driverPose(id, node, tSec, { amount = 1, seed = 0, canvasW = 1000, canvasH = 1000 } = {}) {
  const at = { n: 1, index: [Math.max(0, node?.seedOffset | 0)], x: [node?.x ?? 0], y: [node?.y ?? 0] };
  const d = evaluateKineme(at, { seed, driverSec: tSec, amounts: { [id]: amount }, canvasW, canvasH, anchored: true });
  return { dx: d.dx[0], dy: d.dy[0], sx: 1 + d.dScale[0] };
}

for (const d of POSE_DRIVERS) {
  registerMotionSource({
    id: driverSourceId(d.id),
    family: 'driver',
    layer: d.id === 'pulse' ? 'beat' : 'breeze',
    kind: 'free',
    timeBase: 'driver',
    costTier: DRIVER_COST_TIER,
    evaluate: (node, t, ctx) => driverPose(d.id, node, t, ctx),
  });
}
