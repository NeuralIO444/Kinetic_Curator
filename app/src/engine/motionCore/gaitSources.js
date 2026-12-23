// engine/motionCore/gaitSources.js — #2825: the gaits a construct or creature wears on the live stage, as Motion Core sources.
//
// One source per Canon gait (`gait-stage:<style>-<kind>`). It answers for ONE node through engine/gaitStage.js gaitNodePose, the
// function poseConstruct itself calls for every piece. (The `gait:` sources in rigSources.js are a different thing: the
// assembled creature's own walk.)
//
// The node says where it stands in the tree: `depth` and `maxDepth` (default: a lone root), and `phase01`, its wearer's phase.
// TIME: a gait counts beats, so its base is the musical clock; t is in bars.
// ANCHOR LAW: a phased wearer starts part way through its cycle by design (#2113), so the rest probed is the phase-0 root.
import { registerCostTier } from '../kernel/costRegistry.mjs';
import { CANON_GAITS } from '../../data/canon/gaits.js';
import { PHRASE_BEATS_PER_BAR } from '../../data/kinemePhrases.js';
import { GAIT_DEFAULT_BPM, roleOfDepth } from '../gait.js';
import { gaitNodePose } from '../gaitStage.js';
import { registerMotionSource } from './index.js';

export const GAIT_COST_TIER = 'motionCore/gait-adapter';
registerCostTier(GAIT_COST_TIER, { tier: 0, notes: '#2825: one node read from a gait. No per-frame caller; the stage poses whole constructs' });

/** The source id of a Canon gait on the live stage. */
export const gaitStageSourceId = (style, kind) => `gait-stage:${style}-${kind}`;

const ANCHOR_NODES = Object.freeze([Object.freeze({ key: 'gait-anchor', seedOffset: 0, phase01: 0 })]);

const poseOf = (gait) => (node, tBars, ctx) => {
  const depth = node.depth | 0;
  const role = gait.roles[roleOfDepth(depth, node.maxDepth | 0)];
  const drivers = (role?.drivers ?? []).map((d) => [d.id, d.amount]);
  const beat = tBars * PHRASE_BEATS_PER_BAR - ((node.phase01 || 0) + depth * (gait.cascade || 0));
  const at = { x: node.x ?? 0, y: node.y ?? 0, slot: Math.max(0, node.seedOffset | 0) };
  return gaitNodePose(drivers, beat, at, { seed: 0, bpm: GAIT_DEFAULT_BPM, canvasW: 1000, canvasH: 1000, ...ctx });
};

for (const [style, kinds] of Object.entries(CANON_GAITS)) {
  for (const [kind, gait] of Object.entries(kinds)) {
    registerMotionSource({
      id: gaitStageSourceId(style, kind),
      family: 'gait',
      layer: 'breeze',
      kind: 'free',
      timeBase: 'bars',
      costTier: GAIT_COST_TIER,
      anchorNodes: ANCHOR_NODES,
      evaluate: poseOf(gait),
    });
  }
}
