// patternKinds.selfcheck.mjs — #2709 patterns slice 1: one shared pattern-kind list.
//   node src/pattern/patternKinds.selfcheck.mjs
import assert from 'node:assert/strict';
import { PATTERN_MODES, PATTERN_DEAL_MODES } from '../state/patternTrack.js';
import {
  PATTERN_KIND_VOCAB,
  PATTERN_TASTE_KINDS,
  PATTERN_HAND_ONLY_MODES,
  isPatternKind,
  isDealtPatternMode,
  isHandOnlyPatternMode,
  scenePatternLayers,
  scenePatternModes,
} from './patternKinds.mjs';
import { dealPattern } from './patternRoll.js';
import { recipeFeatures, FEATURES_VERSION } from '../curator/recipeFeatures.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n += 1;
  console.log(`  ✓ ${name}`);
};

// Adding or removing a mode changes this pin: update it only with the vocabulary itself.
ok('the shared list is exactly the 8 modes, and it IS the canonical PATTERN_MODES list (not a copy)', () => {
  assert.deepEqual(
    [...PATTERN_KIND_VOCAB],
    ['QUILT', 'GLYPH', 'FIELD', 'TIDES', 'REWRITE', 'BLOCKS', 'PICTURE', 'LIVING'],
  );
  assert.equal(PATTERN_KIND_VOCAB.length, 8);
  assert.equal(PATTERN_KIND_VOCAB, PATTERN_MODES);
  assert.ok(Object.isFrozen(PATTERN_KIND_VOCAB));
  for (const m of PATTERN_KIND_VOCAB) assert.ok(isPatternKind(m), m);
  assert.ok(!isPatternKind('READOUT'), 'the legacy alias is not a kind');
  assert.ok(!isPatternKind('ESCHER'));
  assert.ok(!isPatternKind(undefined));
});

ok('the dealt subset is exactly the modes dealt today, and every dealt mode is on the list', () => {
  assert.deepEqual([...PATTERN_DEAL_MODES], ['QUILT', 'GLYPH', 'FIELD']);
  for (const m of PATTERN_DEAL_MODES) {
    assert.ok(isPatternKind(m), m);
    assert.ok(isDealtPatternMode(m), m);
    assert.ok(!isHandOnlyPatternMode(m), m);
  }
});

ok('the 5 hand-only modes are on the list but flagged out-of-deal, in vocabulary order', () => {
  assert.deepEqual([...PATTERN_HAND_ONLY_MODES], ['TIDES', 'REWRITE', 'BLOCKS', 'PICTURE', 'LIVING']);
  assert.ok(Object.isFrozen(PATTERN_HAND_ONLY_MODES));
  for (const m of PATTERN_HAND_ONLY_MODES) {
    assert.ok(isPatternKind(m), m);
    assert.ok(isHandOnlyPatternMode(m), m);
    assert.ok(!isDealtPatternMode(m), m);
    assert.ok(!PATTERN_DEAL_MODES.includes(m), m);
  }
  // dealt + hand-only partition the vocabulary: nothing missing, nothing in both
  assert.deepEqual([...PATTERN_DEAL_MODES, ...PATTERN_HAND_ONLY_MODES].sort(), [...PATTERN_KIND_VOCAB].sort());
});

ok('a scene reads only its visible pattern tracks, in vocabulary order', () => {
  const pt = (mode, over) => ({
    id: `pt-${mode}`,
    type: 'pattern',
    visible: true,
    pattern: { mode, seed: 7 },
    ...over,
  });
  const content = { id: 'kc0', type: 'content', visible: true };
  assert.deepEqual(scenePatternModes([content, pt('PICTURE'), pt('GLYPH'), pt('GLYPH')]), ['GLYPH', 'PICTURE']);
  assert.deepEqual(scenePatternModes([content, pt('TIDES', { visible: false })]), []);
  assert.deepEqual(scenePatternModes([content]), []);
  assert.deepEqual(scenePatternModes(undefined), []);
  const [layer] = scenePatternLayers([pt('BLOCKS')]);
  assert.equal(layer.pattern.mode, 'BLOCKS');
  assert.equal(layer.pattern.seed, 7);
});

ok('no dealing behavior moved: a default deal still deals only the dealt subset, never a hand-only mode', () => {
  let s = 123456789;
  const rng = () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x80000000;
  };
  const seen = new Set();
  for (let i = 0; i < 400; i++) {
    const dealt = dealPattern(undefined, rng);
    seen.add(dealt.mode);
    assert.ok(isDealtPatternMode(dealt.mode), dealt.mode);
    assert.ok(!isHandOnlyPatternMode(dealt.mode), dealt.mode);
  }
  assert.deepEqual([...seen].sort(), [...PATTERN_DEAL_MODES].sort(), 'all three dealt modes still come up');
});

ok('TASTE reads this list (the v5 batch, #2709): one pt_<MODE> per mode, present and absent', () => {
  assert.equal(FEATURES_VERSION, 5, 'the batch joined v5: one bump for one retrain');
  const layers = [{ id: 'pt-1', type: 'pattern', visible: true, pattern: { mode: 'QUILT', seed: 7 } }];
  const { num } = recipeFeatures({ layers });
  for (const m of PATTERN_TASTE_KINDS) assert.equal(num[`pt_${m}`], m === 'QUILT' ? 1 : 0, m);
  // a later kind waits for the next feature version, or every trained taste file would stop fitting
  assert.deepEqual(
    PATTERN_KIND_VOCAB.filter((m) => !PATTERN_TASTE_KINDS.includes(m)),
    ['LIVING'],
  );
  assert.ok(!('pt_LIVING' in num));
});

console.log(`patternKinds selfcheck: ${n} passed`);
