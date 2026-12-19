// node src/gl/filmCurve.selfcheck.mjs
// #2794 FILM Part B — the filmic curve's acceptance math, measured on
// the JS mirror (gl/filmCurve.mjs), whose constants generate the GLSL
// the resolve runs: sRGB->linear->sRGB round trip exact at 8-bit, the
// sigmoid monotonic in L, no hue drift > 1 degree (OKLCH) on a
// saturated sweep 0-10x exposure, a saturated swatch at +2 EV stays
// chromatic (never reaches white), and mid swatches land within
// ~2 dE (OKLab) of their authored hex at exposure 0.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  FILM_L_MID,
  FILM_L_MAX,
  FILM_A_HI,
  FILM_A_LO,
  FILM_CONTRAST,
  srgb2lin,
  lin2srgb,
  srgb2lin3,
  lin2srgb3,
  lin2oklab,
  lin2oklch,
  filmCurveL,
  filmMapLinear,
  filmResolveMirror,
  filmCurveGlsl,
} from './filmCurve.mjs';

const here = dirname(fileURLToPath(import.meta.url));

let checks = 0;
const ok = (name, fn) => {
  fn();
  checks++;
  console.log(`  [ok] ${name}`);
};

ok('sRGB->linear->sRGB round trip is exact at 8-bit, every value', () => {
  for (let i = 0; i <= 255; i++) {
    assert.equal(Math.round(lin2srgb(srgb2lin(i / 255)) * 255), i, `value ${i} round-trips`);
  }
  assert.equal(srgb2lin(0), 0);
  assert.ok(Math.abs(srgb2lin(1) - 1) < 1e-12, 'white decodes to 1 (float dust only)');
  assert.equal(lin2srgb(0), 0);
  assert.ok(Math.abs(lin2srgb(1) - 1) < 1e-12, 'linear 1 encodes to white');
});

ok('curve: identity at the middle-grey anchor, black stays black', () => {
  assert.ok(Math.abs(filmCurveL(FILM_L_MID) - FILM_L_MID) < 1e-12, 'anchor is a fixed point');
  assert.equal(filmCurveL(0), 0);
  assert.equal(filmCurveL(-1), 0, 'below black has no lightness to map');
  // Unit slope at the anchor at the shipped contrast: mids are authored-true.
  const e = 1e-4;
  const slope = (filmCurveL(FILM_L_MID + e) - filmCurveL(FILM_L_MID - e)) / (2 * e);
  assert.ok(Math.abs(slope - FILM_CONTRAST) < 0.01, `anchor slope ${slope} ~= contrast ${FILM_CONTRAST}`);
});

ok('curve: monotonic in L across toe, mids and shoulder', () => {
  let prev = -1;
  for (let L = 0; L <= 4; L += 0.0005) {
    const y = filmCurveL(L);
    assert.ok(y >= prev, `monotonic at L=${L}`);
    prev = y;
  }
  assert.ok(filmCurveL(64) <= FILM_L_MAX, 'shoulder asymptotes at L_MAX, never paper white');
  assert.ok(filmCurveL(64) > 0.97, 'but unbounded exposure still approaches film white');
  assert.ok(Math.abs(FILM_L_MID * Math.pow(2, FILM_A_HI) - FILM_L_MAX) < 1e-12, 'A_HI derives from L_MAX');
  assert.ok(FILM_A_LO > FILM_A_HI, 'the toe is longer than the shoulder');
});

const SATURATED = [
  [1, 0, 0],
  [1, 0.5, 0],
  [1, 1, 0],
  [0, 1, 0],
  [0, 1, 1],
  [0, 0.3, 1],
  [0.6, 0, 1],
  [1, 0, 0.6],
  [0.9, 0.1, 0.2],
  [0.1, 0.8, 0.3],
].map(srgb2lin3);

const hueDriftDeg = (h0, h1) => {
  let d = (Math.abs(h1 - h0) * 180) / Math.PI;
  d %= 360;
  return d > 180 ? 360 - d : d;
};

ok('hue held: no drift > 1 degree on a saturated sweep, 0-10x exposure', () => {
  // The curve property, measured on the float output: the sigmoid
  // moves L only and the gamut scale-back rides the hue ray, so hue
  // is exact by construction — this pins that no future edit breaks it.
  let worst = 0;
  for (const sw of SATURATED) {
    const h0 = lin2oklch(sw)[2];
    for (let ev = 0; ev <= Math.log2(10) + 1e-9; ev += 0.1) {
      const out = filmMapLinear(sw.map((v) => v * Math.pow(2, ev)));
      worst = Math.max(worst, hueDriftDeg(h0, lin2oklch(out.map((v) => Math.max(v, 0)))[2]));
    }
  }
  assert.ok(worst <= 1, `worst float hue drift ${worst.toFixed(4)} deg <= 1`);
  // The same bound on the final 8-bit pixels wherever the output
  // chroma is measurable at 8-bit (C >= 0.08): below that the colour
  // is within a few LSB of neutral and 1 LSB of quantization swings
  // the angle by degrees — that is the byte grid, not the curve
  // (measured: 1.09 deg worst at C >= 0.05, all of it quantization).
  let worst8 = 0;
  for (const sw of SATURATED) {
    const h0 = lin2oklch(sw)[2];
    for (let ev = 0; ev <= Math.log2(10) + 1e-9; ev += 0.1) {
      const enc = lin2srgb3(filmMapLinear(sw.map((v) => v * Math.pow(2, ev)))).map(
        (v) => Math.round(Math.min(1, Math.max(0, v)) * 255) / 255,
      );
      const [, c, h] = lin2oklch(srgb2lin3(enc));
      if (c >= 0.08) worst8 = Math.max(worst8, hueDriftDeg(h0, h));
    }
  }
  assert.ok(worst8 <= 1, `worst 8-bit hue drift at C>=0.08 is ${worst8.toFixed(3)} deg <= 1`);
});

ok('chroma held: a saturated swatch at +2 EV stays chromatic, never white', () => {
  for (const sw of SATURATED) {
    const out = filmMapLinear(sw.map((v) => v * 4)); // +2 EV
    const [L, C] = lin2oklch(out.map((v) => Math.max(v, 0)));
    assert.ok(C >= 0.05, `chroma ${C.toFixed(3)} survives +2 EV (never reaches white)`);
    assert.ok(L < FILM_L_MAX, 'lightness stays under film white');
    const enc = lin2srgb3(out);
    assert.ok(Math.max(...enc) - Math.min(...enc) > 0.05, 'encoded output is visibly tinted, not grey');
  }
  // Even at 10x the gamut slice keeps a tint: no channel set collapses to neutral.
  for (const sw of SATURATED) {
    const enc = lin2srgb3(filmMapLinear(sw.map((v) => v * 10)));
    assert.ok(Math.max(...enc) - Math.min(...enc) > 0.02, 'still tinted at 10x exposure');
  }
});

ok('anchor: mid swatches land within ~2 dE of authored hex at exposure 0', () => {
  const hex2lin = (h) => [1, 3, 5].map((i) => srgb2lin(parseInt(h.slice(i, i + 2), 16) / 255));
  const mids = [
    '#808080',
    '#a33b2e',
    '#2e6da3',
    '#3fa34d',
    '#c9a227',
    '#7a4a8c',
    '#d96c33',
    '#4a7a7a',
    '#b0a696',
    '#5a5a72',
  ];
  for (const h of mids) {
    const lin = hex2lin(h);
    const a = lin2oklab(lin);
    const b = lin2oklab(filmMapLinear(lin).map((v) => Math.max(v, 0)));
    const dE = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * 100;
    assert.ok(dE <= 2, `${h} moves ${dE.toFixed(2)} dE <= 2`);
  }
});

ok('gamut: mapped output is always inside the sRGB cube, hue ray only', () => {
  for (const sw of SATURATED) {
    for (const gain of [0.25, 1, 4, 10, 64]) {
      const out = filmMapLinear(sw.map((v) => v * gain));
      for (const v of out) assert.ok(v >= -1e-9 && v <= 1 + 1e-9, `channel ${v} in gamut at gain ${gain}`);
    }
  }
  // In-gamut colours keep their exact chroma (scale 1): only L moves.
  const sw = srgb2lin3([0.42, 0.47, 0.52]);
  const [, c0] = lin2oklch(sw);
  const [, c1] = lin2oklch(filmMapLinear(sw));
  // 1e-6, not exact: the OKLab matrix round trip itself dusts chroma ~2e-8.
  assert.ok(Math.abs(c1 - c0) < 1e-6, 'in-gamut chroma is untouched');
});

ok('mirror: exposure in stops before the curve, encode last', () => {
  const grey = srgb2lin3([0.5, 0.5, 0.5]);
  const at0 = filmResolveMirror(grey, 0);
  assert.ok(Math.abs(at0[0] - 0.5) < 0.01, 'mid grey at 0 EV encodes back near authored');
  const at2 = filmResolveMirror(grey, 2);
  assert.ok(at2[0] > at0[0] && at2[0] < 1, '+2 EV brightens toward film white, never past it');
  assert.deepEqual(filmResolveMirror([0, 0, 0], 2), [0, 0, 0], 'black stays black at any exposure');
});

ok('GLSL: generated from these constants, chunk conversions only', () => {
  const glsl = filmCurveGlsl();
  assert.ok(glsl.includes('float filmCurveL(float L)'), 'curve function generated');
  assert.ok(glsl.includes('vec3 filmMap(vec3 lin)'), 'map function generated');
  assert.ok(glsl.includes('kc_lin2oklab') && glsl.includes('kc_oklab2lin'), 'rides the kc_ chunks');
  for (const v of [FILM_L_MID, FILM_A_HI, FILM_A_LO, FILM_CONTRAST]) {
    assert.ok(glsl.includes(Number(v).toPrecision(10)), `constant ${v} baked into the GLSL`);
  }
});

ok('manifest: the suite is wired into selfcheck.manifest', () => {
  const manifest = readFileSync(join(here, '../../selfcheck.manifest'), 'utf8');
  assert.ok(manifest.includes('node src/gl/filmCurve.selfcheck.mjs'), 'manifest line present');
});

console.log(`filmCurve.selfcheck: ${checks} checks passed`);
