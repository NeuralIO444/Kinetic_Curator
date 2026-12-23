// stbnResolve.selfcheck.mjs — #2795: the STBN dither at the resolve,
// proven two ways (presentOrientation.selfcheck.mjs is the pattern):
//
//   A. probe level (parity/stbnProbe.html runs the production RESOLVE_FS
//      through the production bindResolveProbe over synthetic fields):
//        - Bayer is frame-blind: frame 0 and frame 7 resolve byte-identical
//        - STBN is frame-true: frame f == frame f+32, frame f != frame f+1,
//          and a repeat render is byte-identical (determinism)
//        - in a flat dark field the Bayer bytes repeat every 4 px in x
//          (the grid the issue kills); the STBN bytes do not
//        - under FILM the two modes differ (the FILM-on pair, probe level)
//   B. contract level (the real renderer via glDriver):
//        - a FILM contract selects STBN: it renders byte-identical to the
//          same contract with the ditherMode:'stbn' override, and differs
//          from the ditherMode:'bayer' override
//        - a plain contract defaults to Bayer (identical to the explicit
//          'bayer' override); a dither:'stbn' scene renders like the
//          'stbn' override; repeat renders are byte-identical
import assert from 'node:assert/strict';
import { openHarnessPage, renderViaGL, closeGlDriver } from './parity/glDriver.mjs';
import { buildSceneContract } from './sceneContract.js';
import { isBrowserMissingError } from './exportStill.mjs';

let n = 0;
const ok = (name, cond) => {
  assert.ok(cond, name);
  n++;
  console.log(`  [ok] ${name}`);
};
const eq = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;

try {
  // ── A. probe level ──────────────────────────────────────────────────
  const { page, close } = await openHarnessPage('/parity/stbnProbe.html');
  try {
    const render = async (p) => {
      const r = await page.evaluate((arg) => window.__kcStbnResolve(arg), p);
      return Buffer.from(r.pixelsB64, 'base64');
    };
    const flat = { w: 128, h: 64, flat: 0.02 };
    const bayer0 = await render({ ...flat, mode: 'bayer', frame: 0 });
    const bayer7 = await render({ ...flat, mode: 'bayer', frame: 7 });
    ok('Bayer is frame-blind: frame 0 == frame 7 byte for byte', eq(bayer0, bayer7));

    const stbn0 = await render({ ...flat, mode: 'stbn', frame: 0 });
    const stbn32 = await render({ ...flat, mode: 'stbn', frame: 32 });
    const stbn1 = await render({ ...flat, mode: 'stbn', frame: 1 });
    const stbn0b = await render({ ...flat, mode: 'stbn', frame: 0 });
    ok('STBN slice wraps: frame 0 == frame 32 byte for byte', eq(stbn0, stbn32));
    ok('STBN moves with the frame: frame 0 != frame 1', !eq(stbn0, stbn1));
    ok('STBN is deterministic: a repeat render is byte-identical', eq(stbn0, stbn0b));
    ok('STBN differs from Bayer in a flat dark field', !eq(stbn0, bayer0));

    // The 4 px grid: Bayer bytes repeat at x+4 for every pixel; STBN's must not.
    const periodic = (px) => {
      let same = 0;
      let total = 0;
      for (let y = 0; y < 64; y++)
        for (let x = 0; x + 4 < 128; x++) {
          total++;
          if (px[(y * 128 + x) * 4] === px[(y * 128 + x + 4) * 4]) same++;
        }
      return same / total;
    };
    ok('Bayer flat field is exactly 4-periodic in x (the grid)', periodic(bayer0) === 1);
    ok('STBN flat field is not 4-periodic in x (the grid is gone)', periodic(stbn0) < 0.75);

    const ramp = { w: 256, h: 32, max: 0.08 };
    const rampB = await render({ ...ramp, mode: 'bayer', frame: 3 });
    const rampS = await render({ ...ramp, mode: 'stbn', frame: 3 });
    ok('on the 0→8% ramp the two dithers differ', !eq(rampB, rampS));

    const filmB = await render({ ...flat, mode: 'bayer', frame: 5, film: 1 });
    const filmS = await render({ ...flat, mode: 'stbn', frame: 5, film: 1 });
    ok('under FILM the two dithers differ (probe level)', !eq(filmB, filmS));
  } finally {
    await close();
  }

  // ── B. contract level ───────────────────────────────────────────────
  const layers = [{ id: 'a', name: 'a', visible: true, layerBlendMode: 'normal', layerOpacity: 1 }];
  const item = {
    x: 220,
    y: 150,
    scale: 2.2,
    scaleY: 2.2,
    rotation: 0,
    alpha: 100,
    assetId: 'geo_tri_01',
    color: '#ffffff',
    accent: '#ffffff',
    key: 't',
    zTier: 0,
  };
  const resolved = [
    {
      id: 'a',
      layer: layers[0],
      items: [item],
      palette: { bg: '#0a0a0a', ink: '#ffffff', swatches: ['#ffffff'] },
      layoutParams: {},
      layerBlendMode: 'normal',
      layerOpacity: 1,
    },
  ];
  const contract = (docExtra) =>
    buildSceneContract({
      doc: { seed: 1, layers, quality: 'balanced', ...docExtra },
      resolvedLayers: resolved,
      caps: null,
      accum: null,
    });
  const opts = { width: 320, height: 200, bg: '#0a0a0a' };
  const px = async (c, o = {}) => (await renderViaGL(c, { ...opts, ...o })).pixels;

  const filmC = contract({ film: true });
  const filmAuto = await px(filmC);
  const filmStbn = await px(filmC, { resolveOpts: { ditherMode: 'stbn' } });
  const filmBayer = await px(filmC, { resolveOpts: { ditherMode: 'bayer' } });
  ok('FILM selects STBN: the FILM render == the explicit stbn override', eq(filmAuto, filmStbn));
  ok('FILM render != the bayer override (the FILM-on pair)', !eq(filmAuto, filmBayer));

  // FXAA under FILM draws the curve once and smooths that. On this plain scene it is the picture the curve in every tap
  // gave, to one step of 255; on a busy one FXAA's threshold falls the other way on a few edge pixels (staging report).
  const off = (a, b) => a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i])), 0);
  const smooth = await px(filmC, { resolveOpts: { fxaa: 1 } });
  const whole = await px(filmC, { resolveOpts: { fxaa: 1, whole: true } });
  ok('FILM with FXAA smooths the edges', off(smooth, filmAuto) > 8);
  ok(
    `FILM with FXAA in two passes is the one-pass picture (off by at most ${off(smooth, whole)})`,
    off(smooth, whole) <= 1,
  );
  const bright = await px(filmC, { resolveOpts: { fxaa: 1, exposureStops: 1 } });
  const brightWhole = await px(filmC, { resolveOpts: { fxaa: 1, exposureStops: 1, whole: true } });
  ok('and it takes the exposure once', off(bright, brightWhole) <= 1 && off(bright, smooth) > 4);

  const plainC = contract({});
  const plainAuto = await px(plainC);
  const plainBayer = await px(plainC, { resolveOpts: { ditherMode: 'bayer' } });
  ok("a plain contract defaults to Bayer: render == the explicit 'bayer' override", eq(plainAuto, plainBayer));

  const stbnC = contract({ dither: 'stbn' });
  const stbnAuto = await px(stbnC);
  const stbnOverride = await px(plainC, { resolveOpts: { ditherMode: 'stbn' } });
  ok("a dither:'stbn' scene renders like the 'stbn' override", eq(stbnAuto, stbnOverride));
  ok('an stbn scene differs from the plain (bayer) render', !eq(stbnAuto, plainAuto));
  const stbnAgain = await px(stbnC);
  ok('contract renders are deterministic: same contract, same bytes', eq(stbnAuto, stbnAgain));

  console.log(`stbnResolve.selfcheck: ${n} checks passed`);
} catch (e) {
  if (isBrowserMissingError(e)) {
    console.log('SKIP GL probe: headless Chromium not installed in this environment');
  } else {
    throw e;
  }
} finally {
  await closeGlDriver();
}
