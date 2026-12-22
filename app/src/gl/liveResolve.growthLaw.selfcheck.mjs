// liveResolve.growthLaw.selfcheck.mjs — #2924: under layout law 1 a grown CORAL or BLOOM stands; under law 0 the lifecycle (#793) still
// ends a generation and grows it again. Run through the real resolver, frame by frame.
import assert from 'node:assert/strict';
import { createLiveResolver } from './liveResolve.mjs';
import { getLifecycleState } from '../biology/lifecycle.js';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';

const layer = { id: 'a', name: 'A', visible: true, layerBlendMode: 'normal', layerOpacity: 1 };
const FRAMES = 2400; // 40 s; law 0 regrows within 25

/** Plays the scene; returns how often the growth clock went back, and the farthest a mark moved in one frame once all were out. */
const play = (mode, law) => {
  const resolver = createLiveResolver({ motionLaw: 1 });
  let restarts = 0;
  let tick = 0;
  let far = 0;
  let was = null;
  for (let f = 0; f < FRAMES; f++) {
    const [e] = resolver.resolveLayers({
      layers: [layer],
      activeLayerId: 'a',
      layerSnapshots: {},
      seed: 5,
      seedOffsets: { spatial: 0, color: 0, asset: 0, noise: 0 },
      layoutParams: { ...DEFAULT_LAYOUT_PARAMS, mode, count: 120, density: 100, lifeDrift: 0, ...law },
      caGrid: null,
      paletteId: 'hydra',
      paletteOverrides: null,
      userPalettes: [],
      customAssets: [],
      assetWeightOverrides: {},
      enabledAssets: { geo_circle_01: true },
      quality: 'balanced',
      lockedParams: {},
      scaleMul: 1,
      alphaBoost: 0,
      effectiveScale: [0.2, 0.3],
      effectiveAlpha: [80, 100],
      phraseWrapGen: 0,
      attractor: null,
      loopTimeMs: (f * 1000) / 60,
      dtSec: 1 / 60,
      mixSeconds: 2,
      beatMs: 500,
    });
    if (f % 30 === 0) {
      const now = resolver.snapshotState().growthTick[0][1].tick;
      if (now < tick) restarts++;
      tick = now;
    }
    const at = new Map(e.items.map((it) => [it.key, it]));
    if (was && f > FRAMES / 2)
      for (const [k, p] of at) if (was.has(k)) far = Math.max(far, Math.hypot(p.x - was.get(k).x, p.y - was.get(k).y));
    was = at;
  }
  resolver.dispose();
  return { restarts, far };
};

for (const mode of ['dla', 'eden']) {
  assert.ok(play(mode, {}).restarts >= 1, `${mode}: law 0 still regrows`);
  assert.ok(getLifecycleState().has('a'), `${mode}: law 0 reports its lifecycle`);
  const now = play(mode, { layoutLaw: 1 });
  assert.equal(getLifecycleState().has('a'), false, `${mode}: the DEV panel keeps no row for a form with no lifecycle`);
  assert.equal(now.restarts, 0, `${mode}: law 1 never starts over`);
  assert.ok(now.far < 12, `${mode}: a grown form jumps ${now.far} px in one frame`);
  console.log(`  ok ${mode}: grows once and stands; law 0 keeps its lifecycle`);
}
console.log('liveResolve.growthLaw.selfcheck: 2 checks passed');
