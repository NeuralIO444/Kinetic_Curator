// sunField.selfcheck.mjs — #2798: soft shadows and bounce from the one sun.
//   A contract  only with FILM on and the dial up; an old light has none; shed with the contact shadow; comes on with the
//               sun and moves without a jump
//   B browser   (skipped with no Playwright browser) through the real renderer: an empty stage is untouched; a shadow
//               falls away from the sun and its edge widens with distance; a red mark warms the paper beside it; the
//               same frame twice is the same picture; with trails on, shadows do not pile up
import assert from 'node:assert/strict';
import { shadowReach, FIELD_LIFT, FIELD_REACH } from './sunField.mjs';
import { createSwitchEase } from './switchEase.mjs';
import { buildSceneContract } from './sceneContract.js';
import { sanitizeLight, LIGHT_DEFAULT } from '../data/light.js';

let n = 0;
const ok = (name) => {
  n++;
  console.log(`  [ok] ${name}`);
};
const lightOf = (doc) => buildSceneContract({ doc: { layers: [], ...doc }, resolvedLayers: [] }).light;

// ---- A: the contract
{
  const light = { ...LIGHT_DEFAULT, shade: 0.6 };
  assert.ok(!('shade' in lightOf({ light })), 'FILM off: nothing');
  assert.ok(!('shade' in lightOf({ light: { ...light, shade: 0 }, film: true })), 'dial at 0: nothing');
  const { shade: _shade, ...old } = LIGHT_DEFAULT;
  assert.equal(sanitizeLight(old).shade, 0, 'a light saved before the dial casts nothing');
  assert.ok(LIGHT_DEFAULT.shade > 0, 'a new sun does');
  const lit = lightOf({ light, film: true });
  assert.equal(lit.shade, 0.6);
  assert.equal(lit.shadeInk.length, 3);
  const shed = { light, film: true, perfTier1: true, quality: 'performance' };
  assert.ok(!('shade' in lightOf(shed)), 'shed as one piece with the contact shadow');
  ok('carried only with FILM on and CAST up; an old light has none; shed with the contact shadow');

  const ease = createSwitchEase();
  ease.light(null);
  let was = 0;
  let worst = 0;
  const run = (raw, frames) => {
    for (let i = 0; i < frames; i++) {
      const now = ease.light(raw)?.shade ?? 0;
      worst = Math.max(worst, Math.abs(now - was));
      was = now;
      ease.advance(1 / 60);
    }
  };
  run(light, 90);
  assert.equal(was, 0.6);
  run({ ...light, shade: 0.1 }, 200);
  assert.ok(Math.abs(was - 0.1) < 1e-9);
  run(null, 90);
  assert.equal(was, 0);
  assert.ok(worst < 0.08, `no frame jumps (${worst.toFixed(3)})`);
  ok('it comes on and goes out with the sun, and the dial glides');

  assert.equal(shadowReach(400, 200), (FIELD_LIFT * 400) / 200);
  assert.equal(shadowReach(9000, 20), FIELD_REACH, 'capped');
  assert.ok(shadowReach(400, 100) > shadowReach(400, 300), 'a lower sun throws further');
  assert.equal(shadowReach(400, 200, 0), 0, 'a sun just coming on throws from under the mark');
  ok('a lower or further sun throws a longer shadow, up to its reach');
}

// ---- B: the picture
let skipped = false;
try {
  const { chromium } = await import('playwright');
  await (await chromium.launch({ args: ['--no-sandbox'] })).close();
} catch (e) {
  if (!/Executable doesn't exist|Cannot find (package|module) 'playwright'/.test(String(e?.message || e))) throw e;
  skipped = true;
}
if (!skipped) {
  const { renderViaGL, renderAccumViaGL, closeGlDriver } = await import('./parity/glDriver.mjs');
  const W = 1000;
  const H = 700;
  const contractOf = (shade, items, sun = {}) => {
    const light = { ...LIGHT_DEFAULT, x: -600, y: 350, height: 160, bevel: 0, shade, ...sun };
    const layer = { id: 'A', isFx: false, layer: { id: 'A' }, layoutParams: {} };
    const placed = items.map((it, i) => ({
      assetId: 'geo_square_01',
      rotation: 0,
      accent: it.color,
      alpha: 100,
      key: `k${i}`,
      seedOffset: 0,
      ...it,
    }));
    return buildSceneContract({
      doc: { seed: 1, light, film: true, palette: { swatches: ['#101010', '#ff2020', '#ffffff'], bg: '#e8e4dc' } },
      resolvedLayers: [{ ...layer, items: placed }],
    });
  };
  const opts = { width: W, height: H, bg: '#e8e4dc' };
  const shot = async (...a) => Buffer.from((await renderViaGL(contractOf(...a), opts)).pixels);
  const at = (px, x, y) => [0, 1, 2].map((c) => px[(y * W + x) * 4 + c]);
  try {
    assert.ok((await shot(1, [])).equals(await shot(0, [])), 'an empty stage: the light is even');
    ok('an empty stage is untouched');

    const grey = [{ x: 400, y: 350, scale: 2, color: '#808080' }];
    const off = await shot(0, grey);
    const on = await shot(1, grey);
    assert.ok(on.equals(await shot(1, grey)), 'the same frame twice');
    ok('the same frame twice is the same picture');

    const dark = (x, y) => at(off, x, y)[1] - at(on, x, y)[1];
    // the mark's box, from the frame itself
    const ground = at(off, 5, 5);
    const isMark = (x, y) => Math.abs(at(off, x, y)[1] - ground[1]) > 12;
    const row = Array.from({ length: W }, (_, x) => x).filter((x) => isMark(x, 350));
    const [left, right] = [row[0], row.at(-1)];
    const col = Array.from({ length: H }, (_, y) => y).filter((y) => isMark((left + right) >> 1, y));
    const top = col[0];
    assert.ok(dark(right + 12, 350) > 15, `a shadow falls away from the sun (${dark(right + 12, 350)})`);
    assert.ok(dark(left - 25, 350) <= 3, `and not towards it (${dark(left - 25, 350)})`);
    // its upper edge, near the mark and further out: how many pixels from a fifth of the shade to four fifths
    const width = (x) => {
      const full = dark(x, 350);
      let count = 0;
      for (let y = top - 70; y < 350; y++) {
        const v = dark(x, y) / full;
        if (v > 0.2 && v < 0.8) count++;
      }
      return count;
    };
    const [near, far] = [width(right + 6), width(right + 45)];
    assert.ok(far > near * 1.3, `the edge widens as it falls (${near} px, then ${far})`);
    ok('a shadow falls away from the sun, and its edge widens with distance');

    const red = [{ ...grey[0], color: '#ff2020' }];
    const warmth = (px, x) => at(px, x, 350)[0] - at(px, x, 350)[2];
    const [redOff, redOn] = [await shot(0, red), await shot(1, red)];
    for (const [where, x] of [
      ['in its shadow', right + 12],
      ['on lit paper', left - 12],
    ]) {
      const gain = warmth(redOn, x) - warmth(redOff, x);
      assert.ok(gain > warmth(on, x) - warmth(off, x) + 3, `a red mark warms the paper ${where} (${gain})`);
    }
    ok("a red mark's light lands on the paper round it and in its own shadow");

    const trail = async (shade) =>
      Buffer.from((await renderAccumViaGL(Array(8).fill(contractOf(shade, grey)), { ...opts, fade: 0.88 })).pixels);
    const [bare, cast] = [await trail(0), await trail(1)];
    const piled = at(bare, right + 12, 350)[1] - at(cast, right + 12, 350)[1];
    assert.ok(piled <= 1, `eight held frames with trails on: no dark pile beside the mark (${piled})`);
    ok('with trails on, shadows do not pile up on the ground');
  } finally {
    await closeGlDriver();
  }
}
console.log(`sunField.selfcheck: ${n} checks passed${skipped ? ' (browser section skipped)' : ''}`);
