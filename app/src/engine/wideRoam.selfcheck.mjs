// wideRoam.selfcheck.mjs — #2926: SWARM uses the whole stage, and its birds bank instead of twitching.
//
//   A law      a press on the tile, or its voice, stamps the roam; an unstamped scene flies as it was made.
//   B pull     soft: nothing at home, a cap far away, no step in between; places spread over the stage at any time.
//   C stage    on the real resolver the flock stands over much more of the stage at once, and still moves as fast.
//   D smooth   the hardest changes of speed fall far below today's.
//   E state    same in, same out.
import assert from 'node:assert/strict';
import { ROAM_FLIGHTS, ROAM_PULL, roamHome, roamPull, roamsWide } from './wideRoam.mjs';
import { landCalm } from './calmFlight.mjs';
import { DEFAULT_LAYOUT_PARAMS, withLayoutLaw } from '../data/layout-modes.js';
import { FLAGSHIP_VOICES } from '../data/voices.js';
import { createLiveResolver } from '../gl/liveResolve.mjs';
import { bakeParticles } from './kernel/bake/index.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const W = 1000;
const H = 700;
const cells = (list) =>
  new Set(
    list.filter(([x, y]) => x >= 0 && x < W && y >= 0 && y < H).map(([x, y]) => `${(x / 100) | 0},${(y / 100) | 0}`),
  ).size / 70;

ok('A a press or the voice stamps it, an old scene does not have it', () => {
  assert.equal(withLayoutLaw({ mode: 'swarm' }).layoutLaw, 1);
  const { params } = FLAGSHIP_VOICES.find((v) => v.params.mode === 'swarm');
  assert.equal(params.layoutLaw, undefined);
  assert.ok(roamsWide(landCalm(params)));
  assert.ok(!roamsWide(params) && !roamsWide({ mode: 'hype', layoutLaw: 1 }) && !roamsWide(null));
});
ok('B1 the pull is nothing at home, never past its cap, and has no step in it', () => {
  const home = roamHome(3, 10, W, H);
  assert.deepEqual(roamPull(3, home.x, home.y, 10, W, H), { x: 0, y: 0 });
  let last = 0;
  for (let d = 1; d < 900; d++) {
    const p = roamPull(3, home.x + d, home.y, 10, W, H);
    const f = Math.hypot(p.x, p.y);
    assert.ok(p.x < 0 && f <= ROAM_PULL + 1e-9 && f >= last - 1e-9 && f - last < 0.01, `at ${d}px`);
    last = f;
  }
});
ok('B2 the places cover the stage at any time, and move without a jump', () => {
  for (let s = 0; s < 180; s += 7) {
    const at = Array.from({ length: 150 }, (_, i) => roamHome(i, s, W, H)).map((p) => [p.x, p.y]);
    assert.ok(cells(at) > 0.5, `${s}s: ${cells(at)}`);
  }
  for (let i = 0; i < ROAM_FLIGHTS * 2; i++)
    for (let s = 0; s < 60; s += 0.5) {
      const a = roamHome(i, s, W, H);
      const b = roamHome(i, s + 1 / 60, W, H);
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 3);
    }
});

function flown(law, seconds = 34) {
  const { params } = FLAGSHIP_VOICES.find((v) => v.params.mode === 'swarm');
  const layoutParams = { ...DEFAULT_LAYOUT_PARAMS, ...params, ...(law ? { layoutLaw: 1 } : {}) };
  const r = createLiveResolver({ garden: 0 });
  const now = [];
  const speed = [];
  const change = [];
  let a = null;
  let b = null;
  let c = null;
  for (let f = 0; f < seconds * 60; f++) {
    c = r
      .resolveLayers({
        layers: [{ id: 'a', name: 'A', visible: true, layerBlendMode: 'normal', layerOpacity: 1 }],
        activeLayerId: 'a',
        layerSnapshots: {},
        seed: 2926,
        paletteId: 'neon-brood',
        paletteOverrides: null,
        userPalettes: [],
        layoutParams,
        caGrid: null,
        enabledAssets: { geo_tri_01: true },
        assetWeightOverrides: {},
        customAssets: [],
        quality: 'balanced',
        lockedParams: {},
        loopTimeMs: (f * 1000) / 60,
        dtSec: 1 / 60,
        scaleMul: 1,
        alphaBoost: 0,
        effectiveScale: params.scale,
        effectiveAlpha: params.alpha,
        phraseWrapGen: 0,
        attractor: null,
        mixSeconds: 0,
        beatMs: 500,
        frameClock: { law: 6, beatPos: f / 30, motionBeats: f / 30, bpm: 120, rateStep: 1 },
      })[0]
      .items.map((it) => [it.x, it.y]);
    if (f > 600) {
      if (f % 60 === 0) now.push(cells(c));
      c.forEach((q, i) => {
        const u = [b[i][0] - a[i][0], b[i][1] - a[i][1]];
        const v = [q[0] - b[i][0], q[1] - b[i][1]];
        if (Math.hypot(...u) > 60 || Math.hypot(...v) > 60) return; // off the stage it wraps round
        speed.push(Math.hypot(...v) * 60);
        change.push(Math.hypot(v[0] - u[0], v[1] - u[1]) * 3600);
      });
    }
    [a, b] = [b, c];
  }
  r.dispose();
  const q = (l, p) => l.sort((x, y) => x - y)[Math.floor((l.length - 1) * p)];
  return { now: now.reduce((x, y) => x + y, 0) / now.length, speed: q(speed, 0.5), change: q(change, 0.99), end: c };
}
const before = flown(false);
const after = flown(true);
ok('C the flock stands over at least half as much stage again, at the same speed', () => {
  console.log(`      stage in use at once: ${(100 * before.now).toFixed(0)}% -> ${(100 * after.now).toFixed(0)}%`);
  assert.ok(after.now > 0.45 && after.now > before.now * 1.5, `${before.now} -> ${after.now}`);
  assert.ok(Math.abs(after.speed / before.speed - 1) < 0.15, `${before.speed} -> ${after.speed}`);
});
ok('D the hardest changes of speed fall to less than half', () => {
  console.log(`      hardest 1% of changes: ${before.change.toFixed(0)} -> ${after.change.toFixed(0)} px/s²`);
  assert.ok(after.change < before.change * 0.5);
});
ok('E the same scene flies the same way twice', () => {
  assert.deepEqual(flown(true, 11).end, flown(true, 11).end);
});
ok('F a headless still roams too, on the JS engine, and an unstamped one is as it was', () => {
  const { params } = FLAGSHIP_VOICES.find((v) => v.params.mode === 'swarm');
  const layoutParams = { ...DEFAULT_LAYOUT_PARAMS, ...params };
  const opts = {
    seed: 2926,
    count: 120,
    activeAssets: [{ id: 'geo_tri_01' }],
    palette: { swatches: ['#ffffff'] },
    canvasW: W,
    canvasH: H,
    steps: 900,
  };
  const at = (lp, engine) => bakeParticles({ ...opts, layoutParams: lp, engine }).map((p) => [p.x, p.y]);
  const old = cells(at(layoutParams, 'js'));
  const wide = cells(at({ ...layoutParams, layoutLaw: 1 }, 'auto'));
  assert.ok(wide > old * 1.3, `${old} -> ${wide}`);
  assert.throws(() => at({ ...layoutParams, layoutLaw: 1 }, 'wasm'), /wide roam/);
});
console.log(`wideRoam.selfcheck: ${n} checks passed`);
