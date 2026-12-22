// node src/gl/glowPass.selfcheck.mjs
// GARDEN (#2842, spec G6/G21) — the per-mark glow: a moving GARDEN mark's bloom weight draws a soft additive halo.
//   A  contract: `glow` rides only on a tagged mark (rounded, clamped to (0, 1]); an untagged contract is byte-identical
//   B  validator: a glow outside (0, 1] is refused
//   C  rows: one halo per glowing instance, 7 floats — radius from the mark's box, alpha = glow × opacity × gain, own ink
//   D  GL: the halo lights the mark's surround in its ink; deterministic; no glow key = the frame without the pass
//   E  wiring: the renderer draws it after the layer's marks; the print path's divergence is signed; the bloom rung is fed
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { buildSceneContract, assertSceneContract } from './sceneContract.js';
import { glowRows, GLOW_FLOATS, GLOW_REACH, GLOW_GAIN, GLOW_MIN, GLOW_MAX_PX } from './glowPass.mjs';
import { KNOWN_DIVERGENCES } from './parity/corpus.mjs';
import { GARDEN_SHED_FED } from '../engine/gardenShed.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n += 1;
  console.log(`  ✓ ${name}`);
};
const okAsync = async (name, fn) => {
  await fn();
  n += 1;
  console.log(`  ✓ ${name}`);
};

const doc = { seed: 7, layers: [{ id: 'A', type: 'content' }] };
const mark = {
  assetId: 'geo_square_01',
  x: 500,
  y: 350,
  scale: 0.6,
  rotation: 0,
  color: '#8a8f98',
  accent: '#8a8f98',
  alpha: 100,
  key: 'k',
  seedOffset: 0,
};
const contractOf = (items) =>
  buildSceneContract({ doc, resolvedLayers: [{ id: 'A', type: 'content', items }], caps: null, accum: null });

ok('A contract: `glow` rides only on a tagged mark; untagged is byte-identical', () => {
  const bare = contractOf([mark]);
  assert.ok(!('glow' in bare.instances[0]));
  assert.equal(
    JSON.stringify(contractOf([{ ...mark, gardenBloom: 0 }])),
    JSON.stringify(bare),
    'a zero weight is no key',
  );
  assert.equal(contractOf([{ ...mark, gardenBloom: 0.4567 }]).instances[0].glow, 0.457);
  assert.equal(contractOf([{ ...mark, gardenBloom: 3 }]).instances[0].glow, 1, 'clamped');
  assert.ok(!('glow' in contractOf([{ ...mark, gardenBloom: 0.0002 }]).instances[0]), 'under the rounding: no key');
});

ok('B validator: a glow outside (0, 1] is refused', () => {
  const c = contractOf([{ ...mark, gardenBloom: 0.5 }]);
  assertSceneContract(c);
  for (const bad of [0, 1.5, -1, NaN, '0.5']) {
    const x = structuredClone(c);
    x.instances[0].glow = bad;
    assert.throws(() => assertSceneContract(x), /glow/, String(bad));
  }
});

ok(
  'C rows: one halo per fast mover; radius from the box (capped past the edge), alpha from glow × opacity × gain, own ink',
  () => {
    const inst = contractOf([
      mark,
      { ...mark, key: 'slow', gardenBloom: GLOW_MIN, color: '#00ff00' },
      { ...mark, key: 'g', gardenBloom: 0.75, alpha: 80, color: '#ff0000' },
    ]).instances;
    const g = glowRows(inst);
    assert.equal(g.count, 1);
    assert.equal(g.data.length, GLOW_FLOATS);
    const [x, y, r, a, cr, cg, cb] = g.data;
    assert.equal(x, 500);
    assert.equal(y, 350);
    assert.ok(Math.abs(r - (30 + Math.min(30 * (GLOW_REACH - 1), GLOW_MAX_PX))) < 1e-4, `radius ${r}`);
    const big = glowRows(contractOf([{ ...mark, scale: 3, gardenBloom: 1 }]).instances);
    assert.equal(big.data[2], 150 + GLOW_MAX_PX, 'a big mark: a glint past its edge, not a fog');
    assert.ok(Math.abs(a - ((0.75 - GLOW_MIN) / (1 - GLOW_MIN)) * 0.8 * GLOW_GAIN) < 1e-6, `alpha ${a}`);
    assert.deepEqual([cr, cg, cb], [1, 0, 0]);
    assert.equal(glowRows(contractOf([mark]).instances), null, 'nothing glows: no rows');
    assert.equal(glowRows(null), null);
  },
);

ok('E wiring: drawn after the marks; the print divergence is signed; the bloom rung is fed', () => {
  const r = readFileSync(new URL('./renderer.mjs', import.meta.url), 'utf8');
  const marksDone = r.indexOf('    flushMesh();\n    drawGlow(instances, groupOpacity);');
  assert.ok(marksDone > 0, 'the halo pass follows the layer’s marks');
  assert.ok(KNOWN_DIVERGENCES.some((d) => d.id === 'glow-gl-only'));
  assert.ok(GARDEN_SHED_FED.includes('bloom'), 'the governor now spends a step on bloom: it buys frames back');
});

// ─── D: GL (browser section) ───
let skipped = false;
try {
  const { renderViaGL, closeGlDriver } = await import('./parity/glDriver.mjs');
  const W = 400;
  const H = 280;
  const opts = { width: W, height: H, bg: '#101010' };
  // the harness canvas is 400x280 over the default 1000x700 scene: a scene point (sx, sy) lands at (0.4 sx, 0.4 sy)
  const px = (img, sx, sy) => {
    const x = Math.round(sx * 0.4);
    const y = Math.round(sy * 0.4);
    return [...img.pixels.slice((y * W + x) * 4, (y * W + x) * 4 + 4)];
  };
  const bare = await renderViaGL(contractOf([mark]), opts);
  const red = await renderViaGL(contractOf([{ ...mark, color: '#ff2020', gardenBloom: 1 }]), opts);
  const redBare = await renderViaGL(contractOf([{ ...mark, color: '#ff2020' }]), opts);
  const blue = await renderViaGL(contractOf([{ ...mark, color: '#2040ff', gardenBloom: 1 }]), opts);
  // just outside the mark's box (half-box 30 scene px), inside the halo's reach (48)
  const ring = [500 + 38, 350];

  await okAsync("D GL: the halo lights the mark's surround, in its ink; far away nothing changes", async () => {
    const a = px(redBare, ...ring);
    const r = px(red, ...ring);
    const b = px(blue, ...ring);
    assert.ok(r[0] > a[0] + 8, `red halo lifts R (${a} → ${r})`);
    assert.ok(b[2] > px(bare, ...ring)[2] + 8, `blue halo lifts B (${px(bare, ...ring)} → ${b})`);
    assert.ok(b[0] < r[0], 'the two inks differ');
    assert.deepEqual(px(red, 500, 100), px(redBare, 500, 100), 'beyond the reach nothing changes');
  });

  await okAsync('D GL: deterministic, and no glow key is the frame without the pass', async () => {
    const again = await renderViaGL(contractOf([{ ...mark, color: '#ff2020', gardenBloom: 1 }]), opts);
    assert.ok(Buffer.compare(again.pixels, red.pixels) === 0, 'same glow → same frame');
    const none = await renderViaGL(contractOf([mark]), opts);
    assert.ok(Buffer.compare(none.pixels, bare.pixels) === 0, 'no glow → byte-identical');
  });

  await closeGlDriver();
} catch (e) {
  if (/Executable doesn't exist/.test(String(e?.message || e))) {
    skipped = true;
    console.log('  [skip] browser section — no Playwright browser in this environment');
  } else throw e;
}

console.log(`glowPass.selfcheck: ok (${n} groups${skipped ? ', browser skipped' : ''})`);
