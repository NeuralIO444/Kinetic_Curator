// mathRoll.selfcheck.mjs — #2709 math slice 2: KINETIC and CURATOR deal MATH tracks (deal freely,
// Matt's ruling 2026-12-09). Module law first, then the store wiring: a chaos roll re-deals a
// standing track and, on some rolls, adds one when none stands — never two (the track cap is one).
import assert from 'node:assert';
import { rollMathLayers, dealMath, dealMathChain, reseedMath, weatherMath, CHAOS_ADD_CHANCE } from './mathRoll.mjs';
import {
  MATH_EFFECT_DEFS,
  MATH_WET_CEILING,
  defaultMathParams,
  isMathLayer,
  mathTrackWetCeiling,
  sanitizeMathEffects,
} from './mathFilters.js';
import { MATH_KIND_VOCAB } from './mathKinds.mjs';
import { mkRng } from '../engine/prng.js';
import { rollMathParams } from './rollSafety.js';
import { useStore } from '../state/store.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

const mathLayer = (effects, extra = {}) => ({
  id: 'mt-test',
  name: 'M 1',
  type: 'math',
  visible: true,
  effects,
  layerBlendMode: 'normal',
  layerOpacity: 1,
  ...extra,
});
const content = { id: 'kc1', name: 'KC-1', type: 'content', visible: true, layerBlendMode: 'normal', layerOpacity: 1 };
const fxLayer = {
  id: 'fx1',
  name: 'FX 1',
  type: 'fx',
  visible: true,
  effects: [],
  layerBlendMode: 'normal',
  layerOpacity: 1,
};
const inRanges = (fx) => {
  const def = MATH_EFFECT_DEFS[fx.kind];
  assert.ok(def, `kind ${fx.kind} is in the catalog`);
  for (const [key, p] of Object.entries(def.params)) {
    const v = fx.params[key];
    assert.ok(Number.isFinite(v) && v >= p.min && v <= p.max, `${fx.kind}.${key}=${v} within [${p.min}, ${p.max}]`);
  }
};

ok('a dealt chain is 1–3 ops from the shared vocabulary, unique kinds, default params', () => {
  // Statistical loops hash their seeds: mkRng's first draw from a small raw seed is degenerate.
  for (let s = 1; s <= 60; s++) {
    const chain = dealMathChain(mkRng((s * 2654435761) >>> 0));
    assert.ok(chain.length >= 1 && chain.length <= 3, `chain length ${chain.length}`);
    assert.strictEqual(new Set(chain.map((f) => f.kind)).size, chain.length, 'kinds unique');
    for (const fx of chain) {
      assert.ok(MATH_KIND_VOCAB.includes(fx.kind), `${fx.kind} is on the shared list`);
      assert.deepStrictEqual(
        fx.params,
        rollMathParams(fx.kind),
        'a roll deals default params, softened where they would blank the picture',
      );
      assert.deepStrictEqual(fx.mod, {});
    }
  }
});

ok('chaos/curate re-deal: the standing chain is replaced by a dealt one, sanitized', () => {
  const before = mathLayer(sanitizeMathEffects([{ kind: 'gain', params: { gain: 9 }, mod: {} }]));
  for (let s = 1; s <= 40; s++) {
    const out = dealMath(before, mkRng(s));
    assert.ok(out.effects.length >= 1 && out.effects.length <= 3);
    for (const fx of out.effects) inRanges(fx); // gain 9 was out of range; a deal never carries it
    assert.strictEqual(out.id, 'mt-test', 'the track itself stands; only its chain is dealt');
  }
});

ok('a re-deal keeps a mod map where the op at that position keeps its kind', () => {
  const mod = { degrees: 'beatPulse' };
  const before = mathLayer([{ kind: 'hueRotate', params: defaultMathParams('hueRotate'), mod }]);
  let kept = 0;
  for (let s = 1; s <= 200 && kept < 3; s++) {
    const out = dealMath(before, mkRng((s * 2654435761) >>> 0));
    if (out.effects[0] && out.effects[0].kind === 'hueRotate') {
      assert.deepStrictEqual(out.effects[0].mod, mod, 'same kind at the position: the routing survives');
      kept++;
    }
  }
  assert.ok(kept > 0, 'some seed re-deals hueRotate at position 0');
});

ok('the hue-rotate ceiling survives any deal (it is the renderer clamp, read off the chain)', () => {
  let sawHue = 0;
  for (let s = 1; s <= 200; s++) {
    const out = dealMath(mathLayer([]), mkRng((s * 2654435761) >>> 0));
    if (out.effects.some((f) => f.kind === 'hueRotate')) {
      sawHue++;
      assert.strictEqual(mathTrackWetCeiling(out), MATH_WET_CEILING, 'ceiling reads 50% while hueRotate stands');
    }
  }
  assert.ok(sawHue > 0, 'some seed deals hueRotate');
});

ok('rules re-steps the settings: same ops in the same order, each param moved one step or clamped', () => {
  const before = mathLayer(
    sanitizeMathEffects([
      { kind: 'hueRotate', params: { degrees: 0 }, mod: {} },
      { kind: 'gain', params: defaultMathParams('gain'), mod: {} },
    ]),
  );
  for (let s = 1; s <= 40; s++) {
    const out = reseedMath(before, mkRng(s));
    assert.deepStrictEqual(
      out.effects.map((f) => f.kind),
      ['hueRotate', 'gain'],
      'kinds and order hold',
    );
    const deg = out.effects[0].params.degrees;
    assert.ok(deg === 1 || deg === -1, `degrees moved exactly one step, got ${deg}`);
    for (const fx of out.effects) inRanges(fx);
  }
});

ok('weather drifts the settings a little: same ops, every move within 5% of its range', () => {
  const before = mathLayer(sanitizeMathEffects([{ kind: 'hueRotate', params: { degrees: 0 }, mod: {} }]));
  for (let s = 1; s <= 40; s++) {
    const out = weatherMath(before, mkRng(s));
    assert.strictEqual(out.effects[0].kind, 'hueRotate');
    assert.ok(Math.abs(out.effects[0].params.degrees) <= 18, 'drift bounded by 5% of the 360 range');
  }
});

ok('rollMathLayers: no math track + a non-chaos kind changes nothing, same array back', () => {
  const layers = [content, fxLayer];
  for (const kind of ['rules', 'weather', 'curate']) {
    const r = rollMathLayers(layers, kind, mkRng(7));
    assert.strictEqual(r.changed, false);
    assert.strictEqual(r.layers, layers);
  }
});

ok('rollMathLayers chaos adds at most one track, only when none stands, at the ruled chance', () => {
  assert.ok(CHAOS_ADD_CHANCE > 0 && CHAOS_ADD_CHANCE < 1, 'some rolls, not every roll');
  let adds = 0;
  for (let s = 1; s <= 200; s++) {
    const r = rollMathLayers([content, fxLayer], 'chaos', mkRng((s * 2654435761) >>> 0), { makeId: () => `mt-${s}` });
    const maths = r.layers.filter(isMathLayer);
    assert.ok(maths.length <= 1, 'never two math tracks');
    if (maths.length === 1) {
      adds++;
      const m = maths[0];
      assert.strictEqual(m.id, `mt-${s}`);
      assert.strictEqual(m.name, 'M 1');
      assert.strictEqual(m.visible, true);
      assert.ok(r.layers.indexOf(m) > r.layers.indexOf(fxLayer), 'the math stratum folds after FX');
      assert.ok(m.effects.length >= 1, 'the born track carries a dealt chain');
    }
  }
  assert.ok(adds > 20 && adds < 120, `adds land near the chance (got ${adds}/200)`);
  // caps: chance 0 never adds; canAdd false never adds; a standing track is re-dealt, never doubled
  assert.strictEqual(
    rollMathLayers([content], 'chaos', mkRng(3), { addChance: 0 }).layers.filter(isMathLayer).length,
    0,
  );
  assert.strictEqual(
    rollMathLayers([content], 'chaos', mkRng(3), { canAdd: false }).layers.filter(isMathLayer).length,
    0,
  );
  const standing = rollMathLayers([content, mathLayer([])], 'chaos', mkRng(3), { addChance: 1 });
  assert.strictEqual(standing.layers.filter(isMathLayer).length, 1, 'one standing, one dealt — never two');
});

ok('determinism: the same seed deals the same layers, every kind', () => {
  const layers = [
    content,
    mathLayer(sanitizeMathEffects([{ kind: 'gain', params: defaultMathParams('gain'), mod: {} }])),
  ];
  for (const kind of ['chaos', 'curate', 'rules', 'weather']) {
    const a = rollMathLayers(layers, kind, mkRng(42));
    const b = rollMathLayers(layers, kind, mkRng(42));
    assert.deepStrictEqual(a.layers, b.layers, kind);
  }
  const other = [content, fxLayer];
  assert.deepStrictEqual(
    rollMathLayers(other, 'chaos', mkRng(9)).layers,
    rollMathLayers(other, 'chaos', mkRng(9)).layers,
  );
});

// ── store wiring: the chaos roll (kineticRoll) deals math now ────────────────────────────────
const S = () => useStore.getState();
const baseLayers = () => [
  { id: 'kc1', name: 'KC-1', type: 'content', visible: true, effects: [], layerBlendMode: 'normal', layerOpacity: 1 },
];

ok('store: a chaos roll re-deals a standing math track from the shared list', () => {
  let redealt = 0;
  for (let s = 1; s <= 12; s++) {
    useStore.setState({
      seed: 1000 + s,
      layers: [
        ...baseLayers(),
        mathLayer(sanitizeMathEffects([{ kind: 'gain', params: defaultMathParams('gain'), mod: {} }])),
      ],
    });
    S().kineticRoll();
    const maths = S().layers.filter(isMathLayer);
    assert.strictEqual(maths.length, 1, 'the standing track stands, re-dealt');
    for (const fx of maths[0].effects) assert.ok(MATH_KIND_VOCAB.includes(fx.kind), `${fx.kind} from the shared list`);
    if (maths[0].effects.some((f) => f.kind !== 'gain')) redealt++;
  }
  assert.ok(redealt > 0, 'some roll deals a different chain');
});

ok('store: chaos rolls add a math track on some rolls and never a second one', () => {
  let adds = 0;
  for (let s = 1; s <= 24; s++) {
    useStore.setState({ seed: 5000 + s, layers: baseLayers() });
    S().kineticRoll();
    const maths = S().layers.filter(isMathLayer);
    assert.ok(maths.length <= 1, `roll ${s}: never two math tracks`);
    if (maths.length === 1) adds++;
  }
  assert.ok(adds >= 1, `some roll adds (got ${adds}/24)`);
});

// ── store wiring, LOOK and VOICE passes (#2709) ─────────────────────────────
// The passes' math streams are pure functions of (seed, press counter), so
// they consume none of the passes' dice — the fieldReview census pins the
// poem landings those dice feed, and it stays exact.
{
  let restepped = 0;
  let drifted = 0;
  for (let s = 0; s < 24; s++) {
    useStore.setState({
      seed: ((s + 1) * 2654435761) >>> 0,
      // hueRotate's degrees carry the drift: a weather drift is ≤5% of range
      // and sanitize rounds to the param step, so a coarse integer param
      // (posterize levels) can lawfully drift back to itself.
      layers: [
        mathLayer([
          { kind: 'hueRotate', params: { degrees: 0 }, mod: {} },
          { kind: 'posterize', params: { levels: 4 }, mod: {} },
        ]),
      ],
      stageDealPress: s,
      kineticBirthPress: s,
    });
    const before = JSON.stringify(S().layers[0].effects);
    S().kineticLookPass();
    if (JSON.stringify(S().layers[0].effects) !== before) restepped++;
    const mid = JSON.stringify(S().layers[0].effects);
    S().kineticVoicePass();
    if (JSON.stringify(S().layers[0].effects) !== mid) drifted++;
  }
  ok('store wiring: the LOOK pass re-steps and the VOICE pass drifts a standing math track', () => {
    assert.ok(restepped > 0, `the look pass re-stepped on ${restepped}/24 seeds`);
    assert.ok(drifted > 0, `the voice pass drifted on ${drifted}/24 seeds`);
  });
}

console.log(`mathRoll.selfcheck: ${n} checks passed`);
