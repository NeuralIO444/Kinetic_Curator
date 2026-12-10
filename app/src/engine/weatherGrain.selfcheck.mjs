// node src/engine/weatherGrain.selfcheck.mjs
// #2474 weather slice 2 — grain as settle, at the buildPlacements level: the marks THIN by the
// settle field under them (weatherAlphaScale — the dish's existing thin verb, the same one the
// mist uses), only where the field settles, and nothing else about the mark changes: no colour
// shift (grain has no veil), no position change (no jitter — Matt's ruling). At rest — strength
// 0, no sampler, no dish — the items are the baseline's, value for value. The connection itself
// (which FX layer's grain, the dial gate) is pinned in gl/dishWeather.selfcheck.mjs.
import assert from 'node:assert/strict';
import { buildPlacements } from './buildPlacements.js';
import { weatherAlphaScale } from './weatherAir.mjs';
import { createResolverDish } from '../gl/dishGround.mjs';

const assets = [
  { id: 'a', weight: 'heavy' },
  { id: 'b', weight: 'medium' },
  { id: 'c', weight: 'light' },
];
const palette = { swatches: ['#112233', '#445566', '#778899', '#aabbcc'] };
const layoutParams = {
  mode: 'grid',
  composition: 'default',
  count: 40,
  scale: [0.4, 0.8],
  rotate: [0, 45],
  alpha: [60, 100],
  jitter: 10,
  density: 100,
  zTiers: 1,
  bleed: false,
  mirror: false,
  overlap: true,
  displacement: 0,
  noiseFreq: 0.005,
  noiseSpeed: 0.5,
};
const caps = { maxCount: 420, maxCountMirrored: 360, maxParticles: 200, allowMirror: true };
const base = { layoutParams, seed: 0x1a4f, activeAssets: assets, palette, caps, canvasW: 1000, canvasH: 700 };
const off = buildPlacements(base).items;
assert.ok(off.length > 0);

// A settle field that varies across the frame, so "only where it settles" is observable.
const settle = (x) => 0.2 + 0.6 * ((x % 250) / 250);
const dishWith = (sampler) => {
  const dish = createResolverDish();
  dish.grain = sampler;
  return dish;
};

// 1. Grain on: alpha thins by exactly weatherAlphaScale(strength × settle at the mark), and
//    colour, position, scale and asset are the baseline's.
{
  const strength = 0.8;
  const on = buildPlacements({ ...base, dish: dishWith(settle), grain: strength }).items;
  assert.equal(on.length, off.length);
  const ratios = new Set();
  for (let k = 0; k < off.length; k++) {
    const want = off[k].alpha * weatherAlphaScale(strength * settle(off[k].x));
    // 1e-5, not exact: the fade rides a Float32 scratch (the air fade's discipline), so the
    // last float64 bits of the product are the scratch's rounding, not the formula's.
    assert.ok(Math.abs(on[k].alpha - want) < 1e-5, `mark ${k}: alpha is the thin verb applied to the settle`);
    assert.equal(on[k].color, off[k].color, 'grain changes no colour');
    assert.equal(on[k].accent, off[k].accent);
    assert.equal(on[k].x, off[k].x, 'no jitter: x is the baseline\u2019s');
    assert.equal(on[k].y, off[k].y, 'no jitter: y is the baseline\u2019s');
    assert.equal(on[k].scale, off[k].scale);
    assert.equal(on[k].assetId, off[k].assetId);
    assert.ok(on[k].alpha < off[k].alpha, 'the settle only ever thins');
    ratios.add(Math.round((on[k].alpha / off[k].alpha) * 1e6));
  }
  assert.ok(ratios.size > 1, 'the thinning follows the field — it is not a flat fade');
}

// 2. At rest, every off shape is the baseline: strength 0 with a sampler standing, a strength
//    with no sampler, a sampler with no dish at all.
{
  for (const extra of [
    { dish: dishWith(settle), grain: 0 },
    { dish: dishWith(settle), grain: Number.NaN },
    { dish: createResolverDish(), grain: 1 },
    { grain: 1 },
  ]) {
    const items = buildPlacements({ ...base, ...extra }).items;
    assert.deepEqual(
      items.map((i) => [i.x, i.y, i.alpha, i.color]),
      off.map((i) => [i.x, i.y, i.alpha, i.color]),
      `inactive shape is the baseline: ${Object.keys(extra).join('+')}`,
    );
  }
}

// 3. The two weathers compose: mist fade and settle thin multiply on the same mark, and with
//    no veil the mist changes no colour either.
{
  const dish = dishWith(settle);
  dish.air = () => 0.5;
  const on = buildPlacements({ ...base, dish, air: 0.5, grain: 0.8 }).items;
  for (let k = 0; k < off.length; k++) {
    const want = off[k].alpha * weatherAlphaScale(0.25) * weatherAlphaScale(0.8 * settle(off[k].x));
    assert.ok(Math.abs(on[k].alpha - want) < 1e-5, `mark ${k}: the thins compose multiplicatively`);
    assert.equal(on[k].color, off[k].color);
  }
}

// 4. A pooled second build re-derives from the base alpha — the thin never compounds.
{
  const cache = {};
  const args = { ...base, cache, dish: dishWith(settle), grain: 0.8 };
  const first = buildPlacements(args).items;
  const second = buildPlacements(args).items;
  assert.deepEqual(
    second.map((i) => i.alpha),
    first.map((i) => i.alpha),
    'the second frame thins from the base alpha, not the first frame\u2019s',
  );
}

console.log('engine/weatherGrain.selfcheck: ok');
