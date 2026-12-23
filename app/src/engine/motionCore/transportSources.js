// engine/motionCore/transportSources.js — #2824: FLOW and the four PATH families as Motion Core sources.
//
// The stage runs them in engine/kineme.js applyTransport, over whole arrays and a caller-owned store. This file reads ONE mark
// through the same code: a path is a pure function of the step count, so the pass itself is asked at that step; FLOW is a
// walk, so it is walked again from home (flowOffsetAt). Nothing is re-derived.
//
// TIME: t is seconds of TRAVEL (whole locked steps), not the loop's seconds: the integrator holds while the stage does.
// ANCHOR LAW: at step 0 the stage shows every mark at home and does not ask the path, so every source is at rest there. That
// matters for SWEEP, whose lane does not pass through home.
import { registerCostTier } from '../kernel/costRegistry.mjs';
import { applyTransport, createTravelStore, flowOffsetAt, PATH_FAMILIES, TRAVEL_STEP_SEC } from '../kineme.js';
import { POSE_IDENTITY, registerMotionSource } from './index.js';

export const TRANSPORT_COST_TIER = 'motionCore/transport-adapter';
registerCostTier(TRANSPORT_COST_TIER, { tier: 0, notes: '#2824: one mark read from the transport pass. No per-frame caller; the stage runs the pass over arrays' });

const DEFAULTS = Object.freeze({ seed: 0, canvasW: 1000, canvasH: 1000, leash: 60, flow: 1, speed: 1, radius: 60 });
const homeOf = (node) => ({ x: node?.x ?? 0, y: node?.y ?? 0 });
const stepsAt = (t) => Math.max(0, Math.round(t / TRAVEL_STEP_SEC));

function flowPose(node, t, ctx) {
  const o = flowOffsetAt(homeOf(node), stepsAt(t), { ...DEFAULTS, ...ctx });
  return { dx: o.x, dy: o.y };
}

const pathPose = (path) => (node, t, ctx) => {
  const { seed, canvasW, canvasH, leash, speed, radius } = { ...DEFAULTS, ...ctx };
  const home = homeOf(node);
  const store = createTravelStore();
  store.scenes.set('one', { seed: seed | 0, acc: 0, steps: stepsAt(t), states: new Map() });
  const delta = {};
  const soa = { n: 1, index: [node?.seedOffset | 0], x: [home.x], y: [home.y] };
  const travel = { mode: 'path', path, leash, speed, radius, store, sceneId: 'one', frameMs: 0, delta };
  return applyTransport(soa, { seed, canvasW, canvasH, travel }) ? { dx: delta.dx[0], dy: delta.dy[0] } : POSE_IDENTITY;
};

const SPECS = [['transport:flow', flowPose], ...PATH_FAMILIES.map((f) => [`transport:path-${f}`, pathPose(f)])];
for (const [id, evaluate] of SPECS)
  registerMotionSource({ id, family: 'transport', layer: 'breeze', kind: 'free', timeBase: 'travel', costTier: TRANSPORT_COST_TIER, evaluate });

/** The ids registered here, in order. */
export const TRANSPORT_SOURCE_IDS = Object.freeze(SPECS.map(([id]) => id));
