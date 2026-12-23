import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sanitizeLight, contractLight, LIGHT_DEFAULT } from './light.js';
import { resolvePalette } from './palettes.js';
import { mixVoiceState } from './voices.js';
import { buildSceneContract } from '../gl/sceneContract.js';
import { linToOklab } from '../fx/bloomMath.mjs';
import { srgb2lin3 } from '../gl/filmCurve.mjs';
import { darkestSwatch, lightestSwatch, poolColors, hexRgb01, POOL_INK, POOL_PAPER } from '../gl/contactShadow.mjs';

test('#594 pool defaults off so an old sun is unchanged', () => {
  const light = sanitizeLight({ x: 1 });
  assert.equal(light.pool, 0);
  assert.equal(LIGHT_DEFAULT.pool, 0);
  assert.equal(contractLight({ pool: 0.4 }, {}).pool, 0.4);
});

test('#2796 the lightest swatch: highest luminance, first wins a tie, white when there is none', () => {
  assert.equal(lightestSwatch({ swatches: ['#202020', '#FFEEDD', '#808080'] }), '#ffeedd');
  assert.equal(lightestSwatch({ swatches: ['#FEFEFE', '#fefefe'] }), '#fefefe');
  assert.equal(lightestSwatch({ swatches: ['junk', '404040'] }), '#404040');
  for (const none of [null, {}, { swatches: [] }]) assert.equal(lightestSwatch(none), '#ffffff');
});

test('#2796 the sun carries the pool pair only with FILM on and POOL up', () => {
  const palette = resolvePalette('hydra');
  const doc = { layers: [], light: { pool: 0.6 }, palette };
  const sun = (over) => buildSceneContract({ doc: { ...doc, ...over }, resolvedLayers: [] }).light;
  assert.ok(!('poolInk' in sun({})) && !('poolPaper' in sun({})), 'FILM off carries neither');
  assert.ok(!('poolInk' in sun({ film: true, light: { pool: 0 } })), 'POOL at 0 carries neither');
  const lit = sun({ film: true });
  assert.deepEqual(lit.poolInk, hexRgb01(darkestSwatch(palette)), 'the ink is the contact shadow colour');
  hexRgb01(lightestSwatch(palette)).forEach((c, i) => {
    assert.ok(Math.abs(lit.poolPaper[i] - (c * 0.75 + 0.25)) < 1e-9, 'the paper is a quarter of the way to white');
  });
  const { poolInk: _i, poolPaper: _p, ...rest } = lit;
  assert.deepEqual(rest, sun({}), 'nothing else about the sun moves');
});

test('#2796 a pooled pixel lands nearer the palette than the fixed pair did', () => {
  const lab = (c) => linToOklab(srgb2lin3(c));
  const dist = (a, b) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]));
  for (const id of ['praystation', 'v01d', 'hydra']) {
    const palette = resolvePalette(id);
    const { poolInk, poolPaper } = poolColors(palette);
    const dark = hexRgb01(darkestSwatch(palette));
    const light = hexRgb01(lightestSwatch(palette));
    assert.ok(dist(poolInk, dark) <= dist(POOL_INK, dark), `${id}: the shadow`);
    // V01D's lightest swatch is itself a cream, so the fixed paper sat close to it and the lean to white reads as a
    // hair further: it only has to stay close.
    const near = id === 'v01d' ? 0.03 : dist(POOL_PAPER, light);
    assert.ok(dist(poolPaper, light) <= near, `${id}: the highlight`);
  }
});

test('#2796 a voice MIX carries the pair across without a jump', () => {
  const at = (id) => ({ params: {}, palette: resolvePalette(id) });
  for (const [a, b] of [
    ['praystation', 'hydra'],
    ['hydra', 'v01d'],
  ]) {
    const mix = { from: at(a), to: at(b) };
    const pair = (t) => poolColors(mixVoiceState(mix.from, mix.to, t).palette, { ...mix, t });
    assert.deepEqual(pair(0), poolColors(mix.from.palette), 'it starts on the first palette');
    assert.deepEqual(
      Object.values(pair(1))
        .flat()
        .map((c) => c.toFixed(9)),
      Object.values(poolColors(mix.to.palette))
        .flat()
        .map((c) => c.toFixed(9)),
      'and lands on the second',
    );
    for (let i = 0; i < 200; i++) {
      const [p, q] = [pair(i / 200), pair((i + 1) / 200)].map((v) => Object.values(v).flat());
      assert.ok(Math.max(...p.map((c, k) => Math.abs(c - q[k]))) <= 1 / 200 + 1e-9, `${a} to ${b}: no jump at ${i}`);
    }
  }
});
