// gardenIdle.selfcheck.mjs — garden law 13 (CHOREO #3060, step 2) through the real resolver: DRIFT, BREATH and LIFE as the
// breeze's own dials. What a single pose shows is in engine/gardenBreeze.selfcheck.mjs.
import assert from 'node:assert/strict';
import { createLiveResolver } from './liveResolve.mjs';
import { createFrameClock } from './frameClock.mjs';
import { LIVE_CLOCK_LAW } from '../engine/clockLaw.mjs';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';
import { gardenBreezePose, windOf } from '../engine/gardenBreeze.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`ok ${name}`);
};

const marksOf = (o) => {
  if (Array.isArray(o) && o[0]?.key !== undefined && o[0]?.x !== undefined) return o;
  if (o && typeof o === 'object')
    for (const v of Object.values(o)) {
      const found = marksOf(v);
      if (found) return found;
    }
  return undefined;
};
/** The marks on frame `last`, twenty frames a second; `extra(frame)` lays keys over the input. */
function stage({ garden = 13, last = 200, dials = {}, extra = () => ({}) } = {}) {
  const resolver = createLiveResolver({ garden });
  const clock = createFrameClock({ law: LIVE_CLOCK_LAW });
  let out = null;
  for (let f = 0; f <= last; f++) {
    out = resolver.resolveLayers({
      layers: [{ id: 'a', name: 'A', visible: true, layerBlendMode: 'normal', layerOpacity: 1 }],
      activeLayerId: 'a',
      layerSnapshots: {},
      seed: 1234,
      paletteId: 'bone',
      paletteOverrides: null,
      userPalettes: [],
      layoutParams: { ...DEFAULT_LAYOUT_PARAMS, mode: 'grid', count: 24, ...dials },
      caGrid: null,
      enabledAssets: null,
      assetWeightOverrides: {},
      customAssets: [],
      quality: 'balanced',
      lockedParams: {},
      batchPaused: false,
      focusSwap: false,
      loopTimeMs: f * 50,
      dtSec: 0.05,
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
      frameClock: clock.tick({ loopTimeMs: f * 50, bpm: 120, kinemeRate: 1 }),
      ...extra(f),
    });
  }
  const marks = new Map(marksOf(structuredClone(out)).map((it) => [it.key, it]));
  resolver.dispose();
  return marks;
}
const most = (a, b, read) => Math.max(...[...a.keys()].map((k) => read(a.get(k), b.get(k))));
const shift = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const turn = (a, b) => Math.abs(a.rotation - b.rotation);

const live = stage();

ok('the dials reach the marks', () => {
  assert.ok(most(live, stage({ dials: { kinemeDrift: 0 } }), shift) > 2);
  assert.ok(most(live, stage({ dials: { kinemeBreath: 1 } }), (a, b) => Math.abs(a.scale / b.scale - 1)) > 0.02);
  assert.ok(most(live, stage({ dials: { lifeDrift: 1 } }), turn) > 0.5);
});

ok('pausing or freezing the stage leaves every mark where it is, at any loudness', () => {
  for (const loud of [0, 1]) {
    const choreo = loud ? { choreo: { loud } } : {};
    const runs = stage({ extra: () => choreo });
    const held = stage({ extra: (f) => ({ ...choreo, slowRender: f >= 200 }) });
    assert.equal(
      most(runs, held, (a, b) => shift(a, b) + turn(a, b) + Math.abs(a.scale - b.scale)),
      0,
    );
  }
});

ok('a calmed layer keeps half of its motion, once', () => {
  const far = (calm) => {
    const extra = () => ({ activeLayerId: 'other', calm });
    return most(stage({ extra }), stage({ extra, dials: { kinemeDrift: 0 } }), shift);
  };
  assert.ok(Math.abs(far(1) / far(0) - 0.5) < 1e-6);
});

ok('a mark told to hold still does, with the dials up or down', () => {
  const pinned = [...live.values()][0].assetId;
  const extra = () => ({ assetStill: { [pinned]: true } });
  for (const dials of [{}, { kinemeBreath: 0, kinemeDrift: 0, kinemePulse: 0, kinemePaletteBreath: 0 }]) {
    const a = stage({ extra, dials });
    const b = stage({ extra, dials, last: 230 });
    for (const [key, it] of a)
      if (it.assetId === pinned) assert.ok(turn(it, b.get(key)) + shift(it, b.get(key)) < 1e-9);
  }
});

ok('a law 12 take is drawn to the last bit as it was painted', () => {
  const o = { wind: windOf(77), px: 0.31, py: -0.22, weight: 0.4, key: 'm7', amp: 0.9, unitPx: 1080, gain: 1.1 };
  assert.deepEqual(
    [3.3, 41.7, 160.2].map((t) => {
      const p = gardenBreezePose(t, o);
      return [p.dx, p.dy, p.dRot, p.sx];
    }),
    [
      [0.6879398976982048, -0.11524679249091255, 0.3474443927768711, 1],
      [-4.0667275414798505, 2.9761301143662413, -2.053902798727197, 1],
      [-6.907111266687159, -2.067604443489273, -3.4884400336803836, 1],
    ],
  );
});

console.log(`gardenIdle.selfcheck: ${n} groups ok`);
