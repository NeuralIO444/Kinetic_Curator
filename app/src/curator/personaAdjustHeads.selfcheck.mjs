// node src/curator/personaAdjustHeads.selfcheck.mjs
// #2362 slice 2 — the per-persona stage-adjustment heads' rails (spec #2362, Matt's five
// rulings, 2026-11-29): one tree head per director (LOIS discrete, DAVIS continuous),
// trained offline on Matt's kept/overridden rulings over slice 1's attributed action
// record, ranking that persona's candidate adjustments in binding order above the A2
// earn-in bar and not existing below it. Rails only, gate CLOSED: zero labeled rows
// exist, no artifact is shipped or fabricated, and nothing in the live app calls the
// ranker — this suite pins the format, the gate, the domain law and the no-behavior-
// change property of everything the slice adds.
//   1. the two universes: declared names in binding order; the context domains disjoint (ruling 5)
//   2. the extractor: a candidate encodes in its persona's naming, context read from its own domain only
//   3. direction and family derivation, from the tap sites' own parameter naming (slice 1)
//   4. artifact validation: a well-formed adjust section validates and cleans; an absent one changes nothing
//   5. domain law at the trust boundary: a head declaring the other persona's feature refuses the section
//   6. neutralization: a malformed section drops, the taste itself stands (validateTaste)
//   7. the earn-in law read from its doctrine source: the count IS EARN_IN_MIN_LABELED_TURNS; the gate at both edges, per head separately
//   8. gate state reporting: unloaded and shut today; stamps reflected when an entry loads
//   9. the scorer contract: null below the gate; scores in [0, 1], deterministic; cross-domain scores null
//  10. the binding order (ruling 4): gate shut returns rules order untouched; gate open ranks, rules break ties, the unscorable are covered last in rules order, nothing is dropped
//  11. the labeled-row contract: a row is never fabricated (no asserted ruling / not live-true → no row); labels are the rulings' own; foreign features refuse
import assert from 'node:assert/strict';
import {
  PERSONA_ADJUST_FEATURES_VERSION,
  PERSONA_ADJUST_IDS,
  loisAdjustFeatureNames,
  davisAdjustFeatureNames,
  personaAdjustFeatures,
  personaAdjustFamily,
  adjustDirection,
} from './personaAdjustFeatures.mjs';
import {
  validateTaste,
  validateAdjustSection,
  adjustHeadEarnedIn,
  personaAdjustGateState,
  makePersonaAdjustScorer,
  rankPersonaAdjustments,
  collectPersonaAdjustRow,
  personaAdjustRowFromAction,
  validatePersonaAdjustRow,
  ADJUST_MIN_LABELED_ROWS,
  PERSONA_ADJUST_ROW_KIND,
  PERSONA_ADJUST_ROW_VERSION,
  EARN_IN_MIN_LABELED_TURNS,
  HEAD_MIN_FIDELITY,
} from './tasteHead.js';
import { FEATURES_VERSION } from './recipeFeatures.js';

let checks = 0;
const ok = (name) => {
  checks++;
  console.log(`  ok ${checks} — ${name}`);
};

// ── fixtures ────────────────────────────────────────────────────────────────
// A one-split LOIS head on the move's direction: raises score high, everything else low.
// sigmoid(±2) ≈ 0.881 / 0.119.
const loisHead = () => ({
  objective: 'binary:logistic',
  baseScore: 0,
  fidelity: 0.5,
  fitOn: 250,
  features: ['direction'],
  trees: [{ f: 0, op: '=', v: 'raise', y: { leaf: 2 }, n: { leaf: -2 }, gain: 1 }],
});
// A one-split DAVIS head on shimmer: past the line scores high.
const davisHead = () => ({
  objective: 'binary:logistic',
  baseScore: 0,
  fidelity: 0.5,
  fitOn: 250,
  features: ['num.shimmer'],
  trees: [{ f: 0, op: '<', v: 0.5, y: { leaf: -2 }, n: { leaf: 2 }, gain: 1 }],
});
const entry = (persona, head, over = {}) => ({
  version: 1,
  kind: persona,
  head,
  labeledRows: 250,
  heldOut: 0.5,
  trainedAt: '2026-12-06',
  featuresVersion: PERSONA_ADJUST_FEATURES_VERSION,
  ...over,
});
const tasteFile = (adjust) => ({
  kind: 'kc-taste',
  version: 1,
  featuresVersion: FEATURES_VERSION,
  model: 'fixture',
  dims: 0,
  trainedAt: '',
  labels: { likes: 0, passes: 0 },
  head: { terms: {}, num: {}, bias: 0, fidelity: 0 },
  ...(adjust !== undefined ? { adjust } : {}),
});
const tasteWith = (adjust) => {
  const v = validateTaste(tasteFile(adjust));
  assert.ok(v.ok, 'fixture taste validates');
  return v.taste;
};

// ── 1. the two universes ────────────────────────────────────────────────────
ok('the universes declare their names in binding order, version 1, ids are the two directors', () => {
  assert.equal(PERSONA_ADJUST_FEATURES_VERSION, 1);
  assert.deepEqual(PERSONA_ADJUST_IDS, ['lois', 'davis']);
  assert.deepEqual(loisAdjustFeatureNames().slice(0, 3), ['parameter', 'family', 'direction']);
  assert.deepEqual(davisAdjustFeatureNames().slice(0, 3), ['parameter', 'family', 'direction']);
  assert.ok(loisAdjustFeatureNames().includes('num.absDelta'));
  assert.ok(davisAdjustFeatureNames().includes('num.absDelta'));
});

ok('domain law: the context domains are disjoint — no density in DAVIS’s universe, no shimmer in LOIS’s', () => {
  const lois = new Set(loisAdjustFeatureNames());
  const davis = new Set(davisAdjustFeatureNames());
  for (const k of ['density', 'compositionPressure', 'typeCrowding', 'population']) {
    assert.ok(lois.has(`num.${k}`), `lois has num.${k}`);
    assert.ok(!davis.has(`num.${k}`), `davis has no num.${k}`);
  }
  for (const k of ['motionContinuity', 'decay', 'shimmer']) {
    assert.ok(davis.has(`num.${k}`), `davis has num.${k}`);
    assert.ok(!lois.has(`num.${k}`), `lois has no num.${k}`);
  }
});

// ── 2. the extractor ────────────────────────────────────────────────────────
ok('a LOIS candidate encodes in her naming, and her vector never carries a DAVIS context key', () => {
  const v = personaAdjustFeatures('lois', {
    parameter: 'review.scale',
    before: 1,
    after: 0.8,
    context: { density: 0.4, typeCrowding: 0.7, shimmer: 0.9 },
  });
  assert.equal(v.parameter, 'review.scale');
  assert.equal(v.family, 'review');
  assert.equal(v.direction, 'lower');
  assert.equal(v.num.before, 1);
  assert.equal(v.num.after, 0.8);
  assert.ok(Math.abs(v.num.delta - -0.2) < 1e-12);
  assert.ok(Math.abs(v.num.absDelta - 0.2) < 1e-12);
  assert.equal(v.num.density, 0.4);
  assert.equal(v.num.typeCrowding, 0.7);
  assert.ok(!('shimmer' in v.num), 'shimmer stays out of a LOIS vector');
});

ok('a DAVIS candidate encodes in his naming, and his vector never carries a LOIS context key', () => {
  const v = personaAdjustFeatures('davis', {
    parameter: 'route:audio>marks',
    before: 0.1,
    after: 0.9,
    context: { shimmer: 0.8, density: 0.3 },
  });
  assert.equal(v.family, 'route');
  assert.equal(v.direction, 'raise');
  assert.equal(v.num.shimmer, 0.8);
  assert.ok(!('density' in v.num), 'density stays out of a DAVIS vector');
});

// ── 3. direction and family derivation ──────────────────────────────────────
ok('direction derives from the values around the act', () => {
  assert.equal(adjustDirection(null, 1), 'appear');
  assert.equal(adjustDirection(1, null), 'removed');
  assert.equal(adjustDirection(0.2, 0.4), 'raise');
  assert.equal(adjustDirection(0.4, 0.2), 'lower');
  assert.equal(adjustDirection(0.4, 0.4), 'hold');
  assert.equal(adjustDirection(false, true), 'on');
  assert.equal(adjustDirection(true, false), 'off');
  assert.equal(adjustDirection('a', 'b'), 'swap');
  assert.equal(adjustDirection(null, null), 'hold');
});

ok('family derives from the tap sites’ own parameter naming', () => {
  assert.equal(personaAdjustFamily('lois', 'review.dx'), 'review');
  assert.equal(personaAdjustFamily('lois', 'fieldForm.piece'), 'form');
  assert.equal(personaAdjustFamily('lois', 'density'), 'layout');
  assert.equal(personaAdjustFamily('davis', 'route:mic>marks'), 'route');
  assert.equal(personaAdjustFamily('davis', 'trait.wing'), 'trait');
  assert.equal(personaAdjustFamily('davis', 'marksGlow'), 'marks');
  assert.equal(personaAdjustFamily('nobody', 'density'), null);
});

// ── 4. artifact validation ──────────────────────────────────────────────────
ok('a well-formed adjust section validates and cleans — entries rebuilt from known fields only', () => {
  const s = validateAdjustSection({
    lois: entry('lois', loisHead(), { stray: 'dropped' }),
    davis: entry('davis', davisHead()),
  });
  assert.ok(s);
  assert.deepEqual(Object.keys(s).sort(), ['davis', 'lois']);
  assert.equal(s.lois.kind, 'lois');
  assert.equal(s.lois.labeledRows, 250);
  assert.ok(!('stray' in s.lois), 'unknown fields do not survive validation');
  assert.equal(s.lois.head.kind, 'xgboost-trees');
});

ok('an absent or empty section is null, and single-persona sections are lawful', () => {
  assert.equal(validateAdjustSection(null), null);
  assert.equal(validateAdjustSection({}), null);
  assert.equal(validateAdjustSection('nope'), null);
  const s = validateAdjustSection({ lois: entry('lois', loisHead()) });
  assert.ok(s && s.lois && !s.davis);
});

// ── 5. domain law at the trust boundary ─────────────────────────────────────
ok('a LOIS head declaring a DAVIS feature refuses the whole section', () => {
  const bad = entry('lois', { ...loisHead(), features: ['num.shimmer'] });
  assert.equal(validateAdjustSection({ lois: bad, davis: entry('davis', davisHead()) }), null);
});

ok('a DAVIS head declaring a LOIS feature refuses the whole section', () => {
  const bad = entry('davis', { ...davisHead(), features: ['num.density'] });
  assert.equal(validateAdjustSection({ davis: bad }), null);
});

ok('structural malformations refuse the section: unknown persona, kind ≠ key, unstamped universe', () => {
  assert.equal(validateAdjustSection({ carson: entry('lois', loisHead()) }), null);
  assert.equal(validateAdjustSection({ lois: entry('davis', loisHead()) }), null);
  const unstamped = entry('lois', loisHead());
  delete unstamped.featuresVersion;
  assert.equal(validateAdjustSection({ lois: unstamped }), null);
  assert.equal(validateAdjustSection({ lois: entry('lois', loisHead(), { labeledRows: -1 }) }), null);
  assert.equal(validateAdjustSection({ lois: entry('lois', loisHead(), { heldOut: 2 }) }), null);
});

// ── 6. neutralization through validateTaste ─────────────────────────────────
ok('a taste with no adjust section validates to exactly the object it always did', () => {
  const a = validateTaste(tasteFile(undefined));
  assert.ok(a.ok);
  assert.ok(!('adjust' in a.taste), 'no adjust key materializes');
});

ok('a malformed adjust section neutralizes — the taste stands, the section drops', () => {
  const v = validateTaste(tasteFile({ lois: entry('lois', { ...loisHead(), features: ['num.shimmer'] }) }));
  assert.ok(v.ok, 'the taste itself validates');
  assert.ok(!('adjust' in v.taste), 'the section is dropped whole');
});

ok('a well-formed adjust section rides the taste, cleaned', () => {
  const t = tasteWith({ lois: entry('lois', loisHead()), davis: entry('davis', davisHead()) });
  assert.ok(t.adjust && t.adjust.lois && t.adjust.davis);
  assert.equal(t.adjust.davis.heldOut, 0.5);
});

// ── 7. the earn-in law ──────────────────────────────────────────────────────
ok(
  'the earn-in count is read from the doctrine source, not re-typed: ADJUST_MIN_LABELED_ROWS IS EARN_IN_MIN_LABELED_TURNS',
  () => {
    assert.equal(ADJUST_MIN_LABELED_ROWS, EARN_IN_MIN_LABELED_TURNS);
    assert.equal(ADJUST_MIN_LABELED_ROWS, 200);
    assert.equal(HEAD_MIN_FIDELITY, 0.3);
  },
);

ok('the gate at both edges: 199 rows stays shut, 0.29 stays shut, 200 rows at 0.30 opens', () => {
  assert.equal(adjustHeadEarnedIn(entry('lois', loisHead(), { labeledRows: 199, heldOut: 1 })), false);
  assert.equal(adjustHeadEarnedIn(entry('lois', loisHead(), { labeledRows: 200, heldOut: 0.29 })), false);
  assert.equal(adjustHeadEarnedIn(entry('lois', loisHead(), { labeledRows: 200, heldOut: 0.3 })), true);
  assert.equal(adjustHeadEarnedIn(null), false);
  assert.equal(adjustHeadEarnedIn(undefined), false);
});

ok('earn-in is per head separately (ruling 1): LOIS in, DAVIS shut, on the same taste', () => {
  const t = tasteWith({
    lois: entry('lois', loisHead(), { labeledRows: 400, heldOut: 0.6 }),
    davis: entry('davis', davisHead(), { labeledRows: 12, heldOut: 0.9 }),
  });
  const state = personaAdjustGateState(t);
  assert.equal(state.lois.earnedIn, true);
  assert.equal(state.davis.earnedIn, false);
  assert.ok(makePersonaAdjustScorer(t, 'lois'));
  assert.equal(makePersonaAdjustScorer(t, 'davis'), null);
});

// ── 8. gate state reporting ─────────────────────────────────────────────────
ok('gate state on today’s taste: both personas unloaded and shut', () => {
  const state = personaAdjustGateState(tasteWith(undefined));
  assert.deepEqual(state, {
    lois: { loaded: false, version: null, labeledRows: 0, heldOut: null, earnedIn: false },
    davis: { loaded: false, version: null, labeledRows: 0, heldOut: null, earnedIn: false },
  });
  assert.deepEqual(personaAdjustGateState(null), state);
});

ok('gate state reflects a loaded entry’s stamps', () => {
  const t = tasteWith({ davis: entry('davis', davisHead(), { labeledRows: 42, heldOut: 0.11 }) });
  const state = personaAdjustGateState(t);
  assert.deepEqual(state.davis, { loaded: true, version: 1, labeledRows: 42, heldOut: 0.11, earnedIn: false });
  assert.equal(state.lois.loaded, false);
});

// ── 9. the scorer contract ──────────────────────────────────────────────────
ok('below the gate there is no scorer for either persona', () => {
  const t = tasteWith({
    lois: entry('lois', loisHead(), { labeledRows: 0, heldOut: 0 }),
    davis: entry('davis', davisHead(), { labeledRows: 199, heldOut: 0.99 }),
  });
  assert.equal(makePersonaAdjustScorer(t, 'lois'), null);
  assert.equal(makePersonaAdjustScorer(t, 'davis'), null);
  assert.equal(makePersonaAdjustScorer(null, 'lois'), null);
  assert.equal(makePersonaAdjustScorer(t, 'carson'), null);
});

ok('an earned-in scorer scores in [0, 1], deterministically, with stamp provenance in meta', () => {
  const t = tasteWith({ lois: entry('lois', loisHead()) });
  const scorer = makePersonaAdjustScorer(t, 'lois');
  assert.equal(scorer.id, 'xgb-adjust-lois-v1');
  assert.deepEqual(scorer.meta, { tasteVersion: 1, headKind: 'xgboost-trees' });
  const cand = { parameter: 'density', before: 0.2, after: 0.4 };
  const s1 = scorer.score(cand);
  assert.ok(s1 > 0.8 && s1 <= 1, `raise scores high (${s1})`);
  assert.equal(scorer.score(cand), s1, 'the walk is deterministic');
  const s2 = scorer.score({ parameter: 'density', before: 0.4, after: 0.2 });
  assert.ok(s2 < 0.2 && s2 >= 0, `lower scores low (${s2})`);
});

ok('a cross-domain candidate scores null — the head cannot score outside its domain (ruling 5)', () => {
  const t = tasteWith({ lois: entry('lois', loisHead()), davis: entry('davis', davisHead()) });
  const lois = makePersonaAdjustScorer(t, 'lois');
  const davis = makePersonaAdjustScorer(t, 'davis');
  assert.equal(lois.score({ parameter: 'route:audio>marks', before: 0, after: 1 }), null);
  assert.equal(lois.score({ parameter: 'trait.wing', before: 0, after: 1 }), null);
  assert.equal(davis.score({ parameter: 'review.scale', before: 1, after: 0.8 }), null);
  assert.equal(davis.score({ persona: 'lois', parameter: 'spectrumGlow', before: 0, after: 1 }), null);
  assert.equal(lois.score({}), null);
  assert.equal(lois.score(null), null);
});

// ── 10. the binding order ───────────────────────────────────────────────────
const candidates = () => [
  { parameter: 'density', before: 0.2, after: 0.4 }, // raise → high
  { parameter: 'scale', before: 0.5, after: 0.3 }, // lower → low (tie, rules-first)
  { parameter: 'review.scale', before: 1, after: 0.8 }, // lower → low (tie, rules-second)
  { parameter: 'route:audio>marks', before: 0.1, after: 0.9 }, // cross-domain → covered
];

ok('gate shut: the ranker returns the candidates in rules order, untouched, input unmutated', () => {
  const cands = candidates();
  const snapshot = JSON.stringify(cands);
  for (const t of [null, tasteWith(undefined), tasteWith({ lois: entry('lois', loisHead(), { labeledRows: 3 }) })]) {
    const out = rankPersonaAdjustments(t, 'lois', cands);
    assert.deepEqual(out, cands, 'same candidates, same order');
    assert.notEqual(out, cands, 'a new array — the caller’s list is never mutated in place');
  }
  assert.equal(JSON.stringify(cands), snapshot, 'the input stands exactly as handed in');
});

ok(
  'gate open: ranked order descends, rules break ties, the unscorable are covered last in rules order, nothing drops',
  () => {
    const t = tasteWith({ lois: entry('lois', loisHead()) });
    const cands = candidates();
    const out = rankPersonaAdjustments(t, 'lois', cands);
    assert.equal(out.length, cands.length, 'every candidate is handed back — the head never gates or drops');
    assert.deepEqual(out, [cands[0], cands[1], cands[2], cands[3]]);
    // a stronger demonstration: rules order shuffled, the head re-orders by score
    const shuffled = [cands[1], cands[3], cands[0], cands[2]];
    const out2 = rankPersonaAdjustments(t, 'lois', shuffled);
    assert.deepEqual(out2, [cands[0], cands[1], cands[2], cands[3]]);
  },
);

ok('gate open for one persona only: the other still works in rules order', () => {
  const t = tasteWith({
    lois: entry('lois', loisHead()),
    davis: entry('davis', davisHead(), { labeledRows: 10, heldOut: 0.1 }),
  });
  const davisCands = [
    { parameter: 'spectrumGlow', before: 0, after: 1, context: { shimmer: 0.9 } },
    { parameter: 'spectrumGlow', before: 0, after: 1, context: { shimmer: 0.1 } },
  ];
  assert.deepEqual(rankPersonaAdjustments(t, 'davis', davisCands), davisCands, 'DAVIS shut: rules order');
  const t2 = tasteWith({ davis: entry('davis', davisHead()) });
  const out = rankPersonaAdjustments(t2, 'davis', davisCands);
  assert.deepEqual(out, [davisCands[0], davisCands[1]], 'DAVIS open: high shimmer ranks first');
  const outRev = rankPersonaAdjustments(t2, 'davis', [davisCands[1], davisCands[0]]);
  assert.deepEqual(outRev, [davisCands[0], davisCands[1]], 'the head’s order, not the rules order, once earned in');
});

// ── 11. the labeled-row contract ────────────────────────────────────────────
ok('a row is never fabricated: no asserted ruling, an unknown ruling, or a non-live-true take yields no row', () => {
  const base = { persona: 'lois', parameter: 'density', before: 0.2, after: 0.4, liveTrue: true };
  assert.equal(personaAdjustRowFromAction({ ...base }), null);
  assert.equal(personaAdjustRowFromAction({ ...base, ruling: 'maybe' }), null);
  assert.equal(personaAdjustRowFromAction({ ...base, ruling: 'kept', liveTrue: false }), null);
  assert.equal(personaAdjustRowFromAction({ ...base, ruling: 'kept', persona: 'carson' }), null);
  assert.equal(personaAdjustRowFromAction({ persona: 'lois', ruling: 'kept', liveTrue: true }), null);
});

ok('a ruled, live-true action builds a row in the persona’s universe, label = the ruling’s own', () => {
  const kept = personaAdjustRowFromAction({
    persona: 'lois',
    parameter: 'review.scale',
    before: 1,
    after: 0.8,
    context: { density: 0.4 },
    ruling: 'kept',
    liveTrue: true,
  });
  assert.ok(kept);
  assert.equal(kept.kind, PERSONA_ADJUST_ROW_KIND);
  assert.equal(kept.version, PERSONA_ADJUST_ROW_VERSION);
  assert.equal(kept.label, 1);
  assert.equal(kept.features.family, 'review');
  assert.equal(kept.features.num.density, 0.4);
  assert.equal(kept.takeSeed, null, 'an unasserted take seed stays null, never invented');
  const seeded = personaAdjustRowFromAction({
    persona: 'lois',
    parameter: 'density',
    before: 0.2,
    after: 0.4,
    ruling: 'kept',
    liveTrue: true,
    takeSeed: 4242,
  });
  assert.equal(seeded.takeSeed, 4242, 'an asserted take seed rides the row (the split unit)');
  const over = personaAdjustRowFromAction({
    persona: 'davis',
    parameter: 'trait.wing',
    before: 0,
    after: 2,
    ruling: 'overridden',
    liveTrue: true,
  });
  assert.equal(over.label, 0);
  assert.equal(over.features.family, 'trait');
});

ok('row validation refuses a foreign feature, a label that is not its ruling’s, and a non-live-true row', () => {
  const good = personaAdjustRowFromAction({
    persona: 'lois',
    parameter: 'density',
    before: 0.2,
    after: 0.4,
    ruling: 'kept',
    liveTrue: true,
  });
  assert.deepEqual(validatePersonaAdjustRow(good), good);
  const foreign = structuredClone(good);
  foreign.features.num.shimmer = 0.5; // a DAVIS feature in a LOIS row
  assert.equal(validatePersonaAdjustRow(foreign), null);
  const mismatched = { ...good, label: 0 };
  assert.equal(validatePersonaAdjustRow(mismatched), null);
  const notLive = { ...good, liveTrue: false };
  assert.equal(validatePersonaAdjustRow(notLive), null);
  const collection = [];
  collectPersonaAdjustRow(collection, good);
  collectPersonaAdjustRow(collection, foreign);
  collectPersonaAdjustRow(collection, null);
  assert.equal(collection.length, 1, 'only the valid row collects');
});

console.log(`personaAdjustHeads.selfcheck: ${checks} checks passed`);
