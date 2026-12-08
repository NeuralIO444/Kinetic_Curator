// #2362 slice 2 — the gate-closed equivalence probe, read by personaAdjustGateEquivalence.selfcheck.mjs.
// A fixed taste and fixed inputs through every neighbour of the adjust rails: validateTaste, steeringHeads, voiceHeads,
// queenTimingInclination, poemFitRequest, the K-deal scorers, scoreLayout, the persona action record, four stepBand steps.
// It imports ONLY modules that exist at ff61da93 (main before slice 2), so this same file can be run there to
// re-derive the baseline. A rebuild from slice 2's staging report: the original probe script was never committed.
import {
  validateTaste,
  steeringHeads,
  voiceHeads,
  queenTimingInclination,
  poemFitRequest,
  makeKDealScorers,
  scoreLayout,
} from './tasteHead.js';
import { FEATURES_VERSION } from './recipeFeatures.js';
import { DECISION_FEATURES_VERSION, decisionFeatureNames } from './decisionFeatures.mjs';
import { QUEEN_TIMING_FEATURES_VERSION, queenTimingFeatureNames, queenTimingFeatures } from './queenTimingFeatures.mjs';
import { POEMFIT_FEATURES_VERSION, poemFitFeatureNames } from './poemFitFeatures.mjs';
import { KDEAL_FEATURES_VERSION, creatureFeatureNames, constructFeatureNames } from './kDealFeatures.mjs';
import {
  createPersonaActionRecorder,
  setPersonaActionTap,
  notePersonaAction,
} from '../personas/personaActionRecord.mjs';
import { createBandState, stepBand, BAND_SOLOISTS, BAND_ANSWERERS } from '../personas/band.mjs';
import { TUNING_DEFAULTS, validateTuning } from '../personas/tuning.mjs';

const numeric = (names) => names.find((n) => n.startsWith('num.'));
const entry = (kind, names, featuresVersion, counts) => ({
  version: 1,
  kind,
  head: {
    kind: 'xgb',
    objective: 'binary:logistic',
    baseScore: 0,
    fidelity: 0.5,
    fitOn: 250,
    features: [numeric(names)],
    trees: [{ f: 0, op: '<', v: 0.5, y: { leaf: -2 }, n: { leaf: 2 }, gain: 1 }],
  },
  heldOut: 0.5,
  trainedAt: '2026-11-29',
  featuresVersion,
  ...counts,
});

const rawTaste = () => ({
  kind: 'kc-taste',
  version: 1,
  featuresVersion: FEATURES_VERSION,
  model: 'fixture',
  dims: 0,
  trainedAt: '',
  labels: { likes: 0, passes: 0 },
  head: { terms: {}, num: {}, bias: 0.25, fidelity: 0.5, fitOn: 0 },
  personas: {
    davis: { solo: entry('solo', decisionFeatureNames(), DECISION_FEATURES_VERSION, { labeledTurns: 250 }) },
  },
  kdeal: {
    creature: entry('creature', creatureFeatureNames(), KDEAL_FEATURES_VERSION, { labeledRows: 250 }),
    construct: entry('construct', constructFeatureNames(), KDEAL_FEATURES_VERSION, { labeledRows: 250 }),
  },
  poemfit: entry('poemfit', poemFitFeatureNames(), POEMFIT_FEATURES_VERSION, {
    labeledRows: 250,
    bands: { low: 0.35, high: 0.65 },
  }),
  queenTiming: entry('timing', queenTimingFeatureNames(), QUEEN_TIMING_FEATURES_VERSION, { labeledTakes: 250 }),
});

// A made-up, fully ruled band table (the shipped one is all null, so the band would not play at all).
function ruledTuning() {
  const t = JSON.parse(JSON.stringify(TUNING_DEFAULTS));
  t.band = { tradeRate: 1, maxHornsPerCall: 3, bandleaderCut: 0.8 };
  for (const id of BAND_SOLOISTS) Object.assign(t.personas[id], { soloLengthPhrases: 3, stepCap: 0.1, heat: 0.5 });
  for (const id of BAND_ANSWERERS)
    Object.assign(t.personas[id], { odds: { agree: 0.4, disagree: 0.3, layOut: 0.3 }, answersFirst: 'davis' });
  for (const k of Object.keys(t.relations)) t.relations[k] = 0;
  const problems = validateTuning(t);
  if (problems.length) throw new Error(`probe tuning invalid: ${problems.join('; ')}`);
  return t;
}

function actionRecord() {
  const recorder = createPersonaActionRecorder({ getFrame: () => 3 });
  setPersonaActionTap(recorder.update);
  notePersonaAction({ persona: 'lois', parameter: 'layout.count', before: 10, after: 12 });
  notePersonaAction({ persona: 'davis', parameter: 'decay', before: 0.2, after: 0.4 });
  setPersonaActionTap(null);
  return recorder.finish() ?? null;
}

export function probeGateClosed() {
  const validated = validateTaste(rawTaste());
  const { taste } = validated;
  const scorers = makeKDealScorers(taste);
  const pt = { x: 0, y: 0 };
  const tuning = ruledTuning();
  const heads = steeringHeads(taste);
  const out = {
    validate: validated,
    steering: heads,
    voice: voiceHeads(taste),
    queen: queenTimingInclination(taste, queenTimingFeatures({ kind: 'solo' })),
    poem: poemFitRequest(taste, {
      form: { poetId: 'greenleaf', pieceId: 'g1', layout: 'grid', stamps: new Array(40) },
    }),
    kdeal: {
      creature: scorers.creature.score({ limbs: [pt, pt, pt], joints: [pt], head: pt }),
      construct: scorers.construct.score({ parts: [{ asset: 'a' }, { asset: 'a' }, { asset: 'b' }], points: [pt] }),
    },
    layout: scoreLayout(taste.head, { mode: 'grid', count: 40 }),
    actions: actionRecord(),
    band: [],
  };
  let state = createBandState();
  for (let phrase = 0; phrase < 4; phrase++) {
    const step = stepBand(state, { phrase }, { seed: 7, tuning, heads });
    state = step.state;
    out.band.push(step);
  }
  return out;
}

export const serializeProbe = (out) => JSON.stringify(out, null, 1) + '\n';
