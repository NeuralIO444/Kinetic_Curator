// drawLawLive.selfcheck.mjs — WEAVE DO1 (#2895): the draw law on the live resolver and through a take.
// The stage paints in bands (LIVE_DRAW_LAW 1); a resolver is built under a law (createLiveResolver({ drawLaw })); a
// frame may name its own (input.drawLaw: playback of a take on the live resolver); a take is stamped with the law it
// was painted under and verifies under that stamp, absent = 0. The placement law itself is engine/drawLawPlacements.
import assert from 'node:assert/strict';
import { createLiveResolver } from './liveResolve.mjs';
import { createPerformanceRecorder, verifyPerformance } from './performanceFile.mjs';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';
import { LIVE_DRAW_LAW } from '../engine/drawBands.mjs';

let passed = 0;
function ok(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}
console.log('drawLawLive.selfcheck');

const FRAMES = 6;
/** One resolver input: 24 still marks under the given layout params; `extra` rides every frame. */
function inputAt(f, params, extra = {}) {
  return {
    layers: [{ id: 'lyr-a', name: 'A', visible: true, layerBlendMode: 'normal', layerOpacity: 1 }],
    activeLayerId: 'lyr-a',
    layerSnapshots: {},
    seed: 1234,
    paletteId: 'bone',
    paletteOverrides: null,
    userPalettes: [],
    layoutParams: {
      ...DEFAULT_LAYOUT_PARAMS,
      mode: 'scatter',
      count: 24,
      lifeDrift: 0,
      kinemeBreath: 0,
      kinemeDrift: 0,
      ...params,
    },
    caGrid: null,
    enabledAssets: null,
    assetWeightOverrides: {},
    customAssets: [],
    quality: 'balanced',
    lockedParams: {},
    batchPaused: false,
    focusSwap: false,
    loopTimeMs: f * (1000 / 60),
    dtSec: 1 / 60,
    perfClampOverride: null,
    perfTier1: false,
    assetThin: false,
    slowRender: false,
    scaleMul: 1,
    alphaBoost: 0,
    effectiveScale: [0.5, 1.5],
    effectiveAlpha: [20, 100],
    phraseWrapGen: 0,
    attractor: null,
    mixSeconds: 2,
    beatMs: 500,
    ...extra,
  };
}
const MIRROR = { mirror: 'x' };
const PLAIN = {};
/** The frames of one run, each as JSON. */
function frames(params, { drawLaw, extra } = {}) {
  const r = createLiveResolver(drawLaw === undefined ? {} : { drawLaw });
  const out = [];
  try {
    for (let f = 0; f < FRAMES; f++) out.push(JSON.stringify(r.resolveLayers(inputAt(f, params, extra))));
  } finally {
    r.dispose();
  }
  return out;
}
function record(params, drawLaw) {
  const r = createLiveResolver({ drawLaw });
  const rec = createPerformanceRecorder({ drawLaw });
  try {
    for (let f = 0; f < FRAMES; f++) {
      const input = inputAt(f, params);
      rec.onInput(input);
      rec.onOutput(r.resolveLayers(input));
    }
  } finally {
    r.dispose();
  }
  return rec.finish();
}

ok('A the stage paints in bands: the live law is 1, the default resolver runs it, an unknown law is refused', () => {
  assert.equal(LIVE_DRAW_LAW, 1);
  assert.deepEqual(frames(MIRROR), frames(MIRROR, { drawLaw: 1 }));
  for (const bad of [2, -1, 1.5, '1'])
    assert.throws(() => createLiveResolver({ drawLaw: bad }), /not a known draw law/);
});
ok('B a mirrored scene paints differently under the two laws; a plain scene is the same frames under both', () => {
  assert.notDeepEqual(frames(MIRROR, { drawLaw: 1 }), frames(MIRROR, { drawLaw: 0 }), 'D1: the copies moved');
  assert.deepEqual(frames(PLAIN, { drawLaw: 1 }), frames(PLAIN, { drawLaw: 0 }), 'pure marks: no change');
});
ok('C a frame names its own law: input.drawLaw wins over the resolver’s, so a played take paints as recorded', () => {
  assert.deepEqual(frames(MIRROR, { drawLaw: 1, extra: { drawLaw: 0 } }), frames(MIRROR, { drawLaw: 0 }));
  assert.deepEqual(frames(MIRROR, { drawLaw: 0, extra: { drawLaw: 1 } }), frames(MIRROR, { drawLaw: 1 }));
  assert.deepEqual(
    frames(MIRROR, { drawLaw: 1, extra: { drawLaw: 'x' } }),
    frames(MIRROR, { drawLaw: 1 }),
    'junk: the resolver’s',
  );
});
ok(
  'D a take carries its law and verifies under it: law 1 stamped, law 0 absent, a stripped stamp is another take',
  () => {
    const t1 = record(MIRROR, 1);
    const t0 = record(MIRROR, 0);
    assert.equal(t1.drawLaw, 1);
    assert.ok(!('drawLaw' in t0), 'a law-0 take carries no key');
    assert.ok(verifyPerformance(t1).ok, 'law 1 verifies');
    assert.ok(verifyPerformance(t0).ok, 'law 0 verifies on a law-1 build');
    const stripped = { ...t1 };
    delete stripped.drawLaw;
    assert.equal(verifyPerformance(stripped).ok, false, 'without its stamp the take replays in the old order');
  },
);

console.log(`drawLawLive.selfcheck: OK (${passed} checks)`);
