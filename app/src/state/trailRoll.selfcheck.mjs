// trailRoll.selfcheck.mjs — teamLab TL4.4 (#2745): KINETIC may deal the TRAILS amount. Module law first, then the
// store wiring (the chaos roll and the VOICE tap): a standing amount is re-dealt from the dial's own stops, off is
// never turned on, a lock holds, and the deal draws none of the pass's dice.
import assert from 'node:assert';
import { rollTrailsParams, TRAIL_DEAL_STOPS, TRAIL_DRIFT, DEAL_FLOOR } from './trailRoll.mjs';
import { mkRng } from '../engine/prng.js';
import { useStore } from './store.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

ok('off (absent, 0, negative, junk) is returned untouched: the same object, no key written, no die drawn', () => {
  for (const lp of [{}, { trails: 0 }, { trails: -1 }, { trails: 'x' }, { trails: NaN }, { trails: undefined }]) {
    for (const kind of ['chaos', 'curate', 'weather', 'rules']) {
      let drawn = 0;
      const r = rollTrailsParams(lp, kind, () => (drawn++, 0.5));
      assert.strictEqual(r.layoutParams, lp, `${JSON.stringify(lp)} / ${kind}`);
      assert.strictEqual(r.changed, false);
      assert.strictEqual(drawn, 0, 'off draws nothing');
    }
  }
  assert.ok(!('trails' in rollTrailsParams({ count: 5 }, 'chaos', () => 0.1).layoutParams));
});

ok('chaos / curate deal a different stop from the dial; never 0, never outside the stops', () => {
  assert.deepStrictEqual([...TRAIL_DEAL_STOPS], [0.25, 0.55, 1]);
  for (const standing of [0.1, 0.25, 0.55, 0.8, 1]) {
    for (let s = 1; s <= 40; s++) {
      for (const kind of ['chaos', 'curate']) {
        const lp = { trails: standing, count: 7 };
        const r = rollTrailsParams(lp, kind, mkRng(s * 2654435761));
        assert.ok(TRAIL_DEAL_STOPS.includes(r.layoutParams.trails), `${standing} -> ${r.layoutParams.trails}`);
        assert.ok(r.layoutParams.trails > 0);
        assert.notStrictEqual(r.layoutParams.trails, standing, 'a fresh deal moves it');
        assert.strictEqual(r.changed, true);
        assert.strictEqual(r.layoutParams.count, 7, 'only trails moves');
        assert.strictEqual(lp.trails, standing, 'the input is not mutated');
      }
    }
  }
});

ok('weather drifts a standing amount a little: within TRAIL_DRIFT, inside [floor, 1], 2-decimal', () => {
  for (const standing of [0.1, 0.25, 0.55, 0.9, 1]) {
    for (let s = 1; s <= 60; s++) {
      const r = rollTrailsParams({ trails: standing }, 'weather', mkRng(s * 40503));
      const t = r.layoutParams.trails;
      assert.ok(t >= DEAL_FLOOR && t <= 1, `${standing} -> ${t}`);
      assert.ok(Math.abs(t - Math.max(DEAL_FLOOR, standing)) <= TRAIL_DRIFT + 1e-9, `${standing} -> ${t}`);
      assert.strictEqual(t, Math.round(t * 100) / 100);
    }
  }
});

ok('a locked TRAILS dial is left alone, whatever the kind', () => {
  for (const kind of ['chaos', 'curate', 'weather']) {
    const lp = { trails: 0.55 };
    const r = rollTrailsParams(lp, kind, () => 0.9, { locked: { trails: true } });
    assert.strictEqual(r.layoutParams, lp);
    assert.strictEqual(r.changed, false);
  }
  assert.strictEqual(rollTrailsParams({ trails: 0.55 }, 'chaos', () => 0.9, { locked: { count: true } }).changed, true);
});

ok('deterministic: the same rng gives the same amount; an unknown kind changes nothing', () => {
  const a = rollTrailsParams({ trails: 0.55 }, 'chaos', mkRng(77));
  const b = rollTrailsParams({ trails: 0.55 }, 'chaos', mkRng(77));
  assert.deepStrictEqual(a, b);
  const lp = { trails: 0.55 };
  assert.strictEqual(rollTrailsParams(lp, 'rules', () => 0.5).layoutParams, lp);
});

// ── store wiring ────────────────────────────────────────────────────────────────────────────────────────────
const S = () => useStore.getState();
const baseLayers = () => [
  { id: 'kc1', name: 'KC-1', type: 'content', visible: true, effects: [], layerBlendMode: 'normal', layerOpacity: 1 },
];
/** Run `fn` with Math.random replaced by a fixed stream, so two runs draw the same dice. */
function withDice(seed, fn) {
  const real = Math.random;
  const rng = mkRng(seed);
  Math.random = () => rng();
  try {
    return fn();
  } finally {
    Math.random = real;
  }
}
const BASE = S(); // every run starts from the same whole store, so two runs differ only by what the test changes
const reset = (trails, extra = {}) => {
  const lp = { ...BASE.layoutParams };
  delete lp.trails;
  useStore.setState(BASE, true);
  useStore.setState({
    seed: 4242,
    layers: baseLayers(),
    layoutParams: trails === undefined ? lp : { ...lp, trails },
    lockedParams: {},
    stageDealPress: 3,
    kineticBirthPress: 3,
    ...extra,
  });
};
const keep = () => {
  const s = S();
  const { layoutParams, ...rest } = s;
  return JSON.stringify({
    lp: { ...layoutParams, trails: undefined },
    seed: s.seed,
    paletteId: s.paletteId,
    enabled: s.enabledAssets,
    layers: s.layers,
    voice: s.kineticVoiceId,
    press: s.kineticBirthPress,
    rest: Object.keys(rest).length,
  });
};

ok(
  'store: a chaos roll re-deals a standing TRAILS amount from the stops, and never writes trails when it is off',
  () => {
    let moved = 0;
    for (let s = 1; s <= 16; s++) {
      reset(0.55);
      withDice(900 + s, () => S().kineticRoll());
      const t = S().layoutParams.trails;
      assert.ok(TRAIL_DEAL_STOPS.includes(t), `roll ${s}: ${t}`);
      if (t !== 0.55) moved++;
      reset(undefined);
      withDice(900 + s, () => S().kineticRoll());
      assert.ok(!('trails' in S().layoutParams) || S().layoutParams.trails === undefined, `roll ${s}: off stays off`);
      reset(0);
      withDice(900 + s, () => S().kineticRoll());
      assert.ok((S().layoutParams.trails ?? 0) === 0, `roll ${s}: 0 stays 0`);
    }
    assert.ok(moved > 0, `some roll deals a different amount (${moved}/16)`);
  },
);

ok("store: the deal draws none of the roll's dice — everything but trails is identical with TRAILS on, off", () => {
  for (const s of [1, 2, 3, 5, 8]) {
    reset(undefined);
    withDice(s, () => S().kineticRoll());
    const off = keep();
    reset(0.55);
    withDice(s, () => S().kineticRoll());
    assert.strictEqual(keep(), off, `seed ${s}: the roll is the same roll`);
  }
});

ok('store: the VOICE tap drifts a standing amount (stays > 0), leaves off alone, and draws no pass die', () => {
  let drifted = 0;
  for (let s = 0; s < 20; s++) {
    reset(0.55, { seed: ((s + 1) * 2654435761) >>> 0, kineticBirthPress: s });
    withDice(300 + s, () => S().kineticVoicePass());
    const t = S().layoutParams.trails;
    assert.ok(t > 0 && t <= 1, `${t}`);
    if (t !== 0.55) drifted++;
    const onState = keep();
    reset(undefined, { seed: ((s + 1) * 2654435761) >>> 0, kineticBirthPress: s });
    withDice(300 + s, () => S().kineticVoicePass());
    assert.ok(S().layoutParams.trails === undefined, 'off stays off');
    assert.strictEqual(keep(), onState, `seed ${s}: the voice tap is the same tap`);
  }
  assert.ok(drifted > 0, `the amount drifted on ${drifted}/20 seeds`);
});

ok('store: a locked TRAILS dial holds through both', () => {
  reset(0.55, { lockedParams: { trails: true } });
  withDice(11, () => S().kineticRoll());
  assert.strictEqual(S().layoutParams.trails, 0.55);
  reset(0.55, { lockedParams: { trails: true } });
  withDice(12, () => S().kineticVoicePass());
  assert.strictEqual(S().layoutParams.trails, 0.55);
});

console.log(`trailRoll.selfcheck: ${n} checks passed`);
