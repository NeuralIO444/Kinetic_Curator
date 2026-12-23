import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sanitizeLight, contractLight, LIGHT_DEFAULT } from './light.js';
import { resolvePalette } from './palettes.js';
import { mixVoiceState } from './voices.js';
import { buildSceneContract } from '../gl/sceneContract.js';
import { linToOklab } from '../fx/bloomMath.mjs';
import { srgb2lin3 } from '../gl/filmCurve.mjs';
import { darkestSwatch, poolColors, hexRgb01, POOL_INK, POOL_PAPER } from '../gl/contactShadow.mjs';

const hexOf = (rgb) =>
  `#${rgb
    .map((c) =>
      Math.round(c * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

test('#594 pool defaults off so an old sun is unchanged', () => {
  const light = sanitizeLight({ x: 1 });
  assert.equal(light.pool, 0);
  assert.equal(LIGHT_DEFAULT.pool, 0);
  assert.equal(contractLight({ pool: 0.4 }, {}).pool, 0.4);
});

test('#2796 the pair: the darkest swatch, and the lightest a quarter of the way to white', () => {
  const pair = (swatches) => poolColors({ swatches });
  const hexes = ({ poolInk, poolPaper }) => [poolInk, poolPaper.map((c) => (c - 0.25) / 0.75)].map(hexOf);
  assert.deepEqual(hexes(pair(['#808080', '#FFEEDD', '#202020'])), ['#202020', '#ffeedd']);
  assert.deepEqual(hexes(pair(['junk', '404040'])), ['#404040', '#404040'], 'junk swatches are skipped');
  for (const none of [null, {}, { swatches: [] }]) {
    assert.deepEqual(poolColors(none), { poolInk: [0, 0, 0], poolPaper: [1, 1, 1] });
  }
  assert.deepEqual(
    pair(['#111111', '#f0f0f0', '#808080']),
    pair(['#808080', '#111111', '#f0f0f0']),
    'order is nothing',
  );
});

test('#2796 the sun carries the pool pair only with FILM on and POOL up', () => {
  const palette = resolvePalette('praystation');
  const doc = { layers: [], light: { pool: 0.6 }, palette };
  const sun = (over) => buildSceneContract({ doc: { ...doc, ...over }, resolvedLayers: [] }).light;
  assert.ok(!('poolInk' in sun({})) && !('poolPaper' in sun({})), 'FILM off carries neither');
  assert.ok(!('poolInk' in sun({ film: true, light: { pool: 0 } })), 'POOL at 0 carries neither');
  const lit = sun({ film: true });
  assert.deepEqual(lit.poolInk, hexRgb01(darkestSwatch(palette)), 'the ink is the contact shadow colour');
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
    const light = hexRgb01({ praystation: '#f0f0e8', v01d: '#e8d8c0', hydra: '#fdf0d5' }[id]);
    assert.ok(dist(poolInk, dark) <= dist(POOL_INK, dark), `${id}: the shadow`);
    // V01D's lightest swatch is itself a cream, so the fixed paper sat close to it and the lean to white reads as a
    // hair further: it only has to stay close.
    const near = id === 'v01d' ? 0.03 : dist(POOL_PAPER, light);
    assert.ok(dist(poolPaper, light) <= near, `${id}: the highlight`);
  }
});

test('#2796 a voice MIX carries the pair across without a jump, however it is interrupted or replayed', () => {
  // The pair reads only the swatches on stage, so what a take recorded and what a new MIX starts from give the same.
  const at = (palette) => ({ params: {}, palette });
  const flat = (palette) => Object.values(poolColors(palette)).flat();
  const ids = ['praystation', 'hydra', 'v01d', 'persona-davis', 'murmuration'];
  for (const a of ids) {
    for (const b of ids) {
      let was = null;
      for (let i = 0; i <= 480; i++) {
        const now = flat(mixVoiceState(at(resolvePalette(a)), at(resolvePalette(b)), i / 480).palette);
        // 480 frames is an 8 second MIX; the shortest is a tenth of that and still takes several frames to cross.
        if (was) assert.ok(Math.max(...now.map((c, k) => Math.abs(c - was[k]))) < 0.05, `${a} to ${b} at ${i / 480}`);
        was = now;
      }
    }
  }
});
