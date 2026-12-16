// node src/data/bloomPalettes.selfcheck.mjs
//
// #2738 (TL2.3) — three light-on-dark palette records for the bloom kind. Dealable material only: they are
// ordinary catalog records (the KIN roll pool reads PALETTES), no existing record is edited.
import assert from 'node:assert';
import { PALETTES, paletteRollPoolIds, getCatalogPalette, resolvePalette } from './palettes.js';
import { swatchWeights } from './swatchWeights.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  ✓ ${name}`);
};
const IDS = ['bloom-deep-field', 'bloom-lantern', 'bloom-gilt'];
const rec = (id) => PALETTES.find((p) => p.id === id);
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const luma = (hex) => {
  const [r, g, b] = rgb(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const hue = (hex) => {
  const [r, g, b] = rgb(hex).map((v) => v / 255);
  const mx = Math.max(r, g, b);
  const d = mx - Math.min(r, g, b);
  if (d === 0) return -1;
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
};
const sat = (hex) => {
  const v = rgb(hex).map((x) => x / 255);
  const mx = Math.max(...v);
  return mx === 0 ? 0 : (mx - Math.min(...v)) / mx;
};
const near = (h, lo, hi) => h >= lo && h <= hi;

ok('three records stand, unique ids, catalog shape, hand-authored source noted, no work title in a name', () => {
  for (const id of IDS) {
    const p = rec(id);
    assert.ok(p, id);
    assert.ok(/^#[0-9a-f]{6}$/.test(p.bg) && /^#[0-9a-f]{6}$/.test(p.ink), `${id} bg/ink hex`);
    assert.ok(p.swatches.length >= 5 && p.swatches.every((c) => /^#[0-9a-f]{6}$/.test(c)), `${id} swatches`);
    assert.ok(/hand-authored/.test(p.era), `${id} era notes its source`);
  }
  assert.equal(new Set(PALETTES.map((p) => p.id)).size, PALETTES.length);
  assert.equal(new Set(PALETTES.map((p) => p.name)).size, PALETTES.length, 'names unique');
  assert.deepEqual(
    IDS.map((id) => rec(id).name),
    ['DEEP FIELD', 'LANTERN DRIFT', 'GILT FIELD'],
  );
});

ok('the darkest swatch is bg, and bg is one of the swatches', () => {
  for (const id of IDS) {
    const p = rec(id);
    assert.ok(p.swatches.includes(p.bg), `${id}: bg is a swatch`);
    const darkest = Math.min(...p.swatches.map(luma));
    assert.equal(luma(p.bg), darkest, `${id}: bg is the darkest swatch`);
    assert.ok(luma(p.bg) < 40, `${id}: bg reads as a dark ground`);
    assert.ok(luma(p.ink) > 180, `${id}: ink is high contrast against bg`);
  }
});

ok('each record carries the colours its brief names', () => {
  const sw = (id) => rec(id).swatches.filter((c) => c !== rec(id).bg);
  const hasHue = (id, lo, hi, minSat = 0.5) => sw(id).some((c) => near(hue(c), lo, hi) && sat(c) >= minSat);
  // deep teal-black, with white / red-orange / indigo
  const df = rec('bloom-deep-field');
  assert.ok(near(hue(df.bg), 170, 200), 'teal-black ground');
  assert.ok(
    sw('bloom-deep-field').some((c) => sat(c) < 0.1 && luma(c) > 200),
    'a white',
  );
  assert.ok(hasHue('bloom-deep-field', 5, 25), 'a red-orange');
  assert.ok(hasHue('bloom-deep-field', 235, 255), 'an indigo');
  // amber, rose and violet light on black
  assert.ok(luma(rec('bloom-lantern').bg) < 12, 'black ground');
  assert.ok(hasHue('bloom-lantern', 30, 45), 'an amber');
  assert.ok(hasHue('bloom-lantern', 335, 350), 'a rose');
  assert.ok(hasHue('bloom-lantern', 260, 275), 'a violet');
  // sunflower yellow and cherry pink on dark gold
  assert.ok(near(hue(rec('bloom-gilt').bg), 35, 55), 'a dark-gold ground');
  assert.ok(hasHue('bloom-gilt', 44, 52), 'a sunflower yellow');
  assert.ok(hasHue('bloom-gilt', 335, 350), 'a cherry pink');
});

ok('the light swatches are chromatic: bloom is chroma-gated, so a record of greys would be mute', () => {
  for (const id of IDS) {
    const lit = rec(id).swatches.filter((c) => luma(c) > 40 && sat(c) > 0.4);
    assert.ok(lit.length >= 3, `${id}: at least three lit, saturated swatches`);
  }
});

ok('dealable: in the KIN roll pool, resolvable by id, weights baked and parallel to swatches', () => {
  const pool = paletteRollPoolIds();
  for (const id of IDS) {
    assert.ok(pool.includes(id), `${id} in the pool`);
    assert.equal(getCatalogPalette(id).id, id);
    assert.equal(resolvePalette(id).bg, rec(id).bg);
    assert.equal(rec(id).weights.length, rec(id).swatches.length);
    assert.equal(swatchWeights(rec(id)).length, rec(id).swatches.length);
  }
});

console.log(`bloomPalettes selfcheck: ${n} passed`);
