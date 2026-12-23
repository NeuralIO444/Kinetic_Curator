// wideColor.selfcheck.mjs — #2799 Part A: Display P3 on the live canvas.
//   A numbers  the matrix keeps white, black and grey, and knows sRGB red's P3 numbers; when the stage asks for P3
//   B browser  (skipped with no Playwright browser) the real live renderer, on a screen that says it has P3: a palette
//              colour is the same colour; light pushed past sRGB is more saturated; the readback is untouched; FILM off
//              stays sRGB; turning FILM on or off starts from exactly the picture that was on the glass
import assert from 'node:assert/strict';
import { LIN_TO_P3, lin2p3, wideFold, askedForWide, wideScreen, holdStandardColor } from './wideColor.mjs';
import { RESOLVE_FS, FILM_DISPLAY_FS } from './resolveFs.mjs';
import { srgb2lin3, lin2srgb3, lin2oklch } from './filmCurve.mjs';
import { buildSceneContract } from './sceneContract.js';

let n = 0;
const ok = (name) => {
  n++;
  console.log(`  [ok] ${name}`);
};

// ---- A
{
  for (const v of [0, 0.18, 1]) for (const c of lin2p3([v, v, v])) assert.ok(Math.abs(c - v) < 1e-6, 'grey stays grey');
  const red = lin2srgb3(lin2p3([1, 0, 0]));
  for (const [i, v] of [0.9175, 0.2003, 0.1386].entries()) assert.ok(Math.abs(red[i] - v) < 5e-4, `sRGB red (${red})`);
  ok('greys keep their numbers, and sRGB red has its known P3 ones');

  for (const [name, src] of Object.entries({ RESOLVE_FS, FILM_DISPLAY_FS })) {
    const wide = wideFold(src, name);
    assert.ok(!wide.includes('kc_lin2srgb(filmMap(c))') && wide.includes('c = kc_lin2p3(c);'), name);
  }
  assert.throws(() => wideFold('void main() {}', 'other'), /the curve moved/);
  ok('both FILM shaders have a P3 form, and a moved curve is caught when the program is built');

  assert.ok(askedForWide('') && askedForWide('?dev=1') && !askedForWide('?p3=0') && !askedForWide('?p3=off'));
  const screen = { matches: false };
  globalThis.matchMedia = () => screen;
  assert.equal(wideScreen(), false);
  screen.matches = true; // the window is dragged to the other screen
  assert.equal(wideScreen(), true);
  const [one, two] = [holdStandardColor(), holdStandardColor()];
  assert.equal(wideScreen(), false, 'a recording holds the canvas in sRGB');
  one();
  one();
  assert.equal(wideScreen(), false, 'let go twice counts once');
  two();
  assert.equal(wideScreen(), true);
  delete globalThis.matchMedia;
  ok('it follows the screen, `?p3=0` keeps sRGB, and so does a recording');
}

// ---- B
let skipped = false;
try {
  const { chromium } = await import('playwright');
  await (await chromium.launch({ args: ['--no-sandbox'] })).close();
} catch (e) {
  if (!/Executable doesn't exist|Cannot find (package|module) 'playwright'/.test(String(e?.message || e))) throw e;
  skipped = true;
}
if (!skipped) {
  const { presentProbeViaGL, closeGlDriver } = await import('./parity/glDriver.mjs');
  const [W, H] = [400, 280];
  const contractOf = (color, film = true) =>
    buildSceneContract({
      doc: { seed: 1, film, palette: { swatches: ['#101010', color], bg: '#e8e4dc' } },
      resolvedLayers: [
        {
          id: 'A',
          isFx: false,
          layer: { id: 'A' },
          layoutParams: {},
          items: [
            {
              assetId: 'geo_square_01',
              x: 500,
              y: 350,
              scale: 3,
              rotation: 0,
              alpha: 100,
              color,
              accent: color,
              key: 'k',
              seedOffset: 0,
            },
          ],
        },
      ],
    });
  const show = (color, opts = {}, film = true) =>
    presentProbeViaGL(contractOf(color, film), {
      width: W,
      height: H,
      bg: '#e8e4dc',
      ...opts,
      resolveOpts: { fxaa: 1, dither: 0, ...opts.resolveOpts },
    });
  // the mark's centre, linear sRGB numbers whichever way the canvas wrote it
  const [m, det] = [LIN_TO_P3, (a, b, c, d) => a * d - b * c];
  const toLinear = ({ shown, space }) => {
    const at = ((H >> 1) * W + (W >> 1)) * 4;
    const [r, g, b] = srgb2lin3([0, 1, 2].map((c) => shown[at + c] / 255));
    if (space !== 'display-p3') return [r, g, b];
    const k = 1 / det(m[0][0], m[0][1], m[1][0], m[1][1]);
    const lr = k * (m[1][1] * r - m[0][1] * g);
    const lg = k * (m[0][0] * g - m[1][0] * r);
    return [lr, lg, (b - m[2][0] * lr - m[2][1] * lg) / m[2][2]];
  };
  const chroma = (shot) => lin2oklch(toLinear(shot))[1];
  const far = (a, b) => a.reduce((most, v, i) => Math.max(most, Math.abs(v - b[i])), 0);
  try {
    for (const color of ['#3b6ea5', '#c8553d', '#808080']) {
      const [std, wide] = [await show(color), await show(color, { p3: true })];
      assert.deepEqual([std.space, wide.space], ['srgb', 'display-p3']);
      const [a, b] = [lin2srgb3(toLinear(std)), lin2srgb3(toLinear(wide))];
      assert.ok(far(a, b) < 2.5 / 255, `${color} is the same colour (${far(a, b) * 255} of 255)`);
      assert.ok(std.readback.equals(wide.readback), 'the readback is the same bytes');
    }
    ok('a palette colour is the same colour on both screens, and exports are the same bytes');

    for (const fxaa of [0, 1]) {
      const push = { resolveOpts: { exposureStops: 2, fxaa } };
      const [std, wide] = [await show('#ff2020', push), await show('#ff2020', { ...push, p3: true })];
      assert.ok(chroma(wide) > chroma(std) * 1.05, `more colour (${chroma(std)} then ${chroma(wide)}, FXAA ${fxaa})`);
      const c = toLinear(wide);
      assert.ok(Math.max(...c) > 1.02 || Math.min(...c) < -0.005, `outside what sRGB can say (${c})`);
    }
    ok('light pushed past sRGB is more saturated, with FXAA on and off');

    assert.equal((await show('#ff2020', { p3: true }, false)).space, 'srgb');
    ok('with FILM off the canvas stays sRGB');

    const push = { p3: true, resolveOpts: { exposureStops: 2 } };
    for (const film of [true, false]) {
      const before = await show('#ff2020', push, film);
      const after = await show('#ff2020', push, !film);
      const first = await show('#ff2020', { ...push, melt: 0.9999 }, film);
      const last = await show('#ff2020', { ...push, melt: 0.0001 }, film);
      assert.equal(first.space, 'display-p3', 'the melt is written in one kind of numbers');
      const [x, y] = [far(toLinear(before), toLinear(first)), far(toLinear(after), toLinear(last))];
      assert.ok(x < 0.02 && y < 0.02, `FILM ${film ? 'off' : 'on'}: neither end jumps (${x}, ${y})`);
    }
    ok('turning FILM on or off starts and ends on the picture itself, with no jump in colour');

    assert.equal((await show('#ff2020', { p3Before: true })).space, 'srgb', 'a context found in P3 goes back');
    const cut = await show('#ff2020', { ...push, melt: 0.5, p3Lost: true }, false);
    const plain = await show('#ff2020', { resolveOpts: push.resolveOpts }, true);
    assert.equal(cut.space, 'srgb');
    assert.ok(far(toLinear(cut), toLinear(plain)) < 0.02, 'and none of the P3 picture is left in it');
    ok('a restored context and a recording that begins in a melt both end in sRGB');
  } finally {
    await closeGlDriver();
  }
}
console.log(`wideColor.selfcheck: ${n} checks passed${skipped ? ' (browser section skipped)' : ''}`);
