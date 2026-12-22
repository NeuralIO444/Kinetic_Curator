/**
 * bloom.selfcheck.mjs — #2736 TL2.1, the `bloom` FX kind (colour as light).
 *
 * Two halves. The MATHS half is node-only and runs against fx/bloomMath.mjs (the CPU statement of the law).
 * The GL half serves src over HTTP, runs the REAL bridge with the REAL registered effects in headless
 * Chromium (gl/debug/bloom.page.mjs), and holds the shader to the CPU reference and to the issue's
 * done-when properties:
 *   - halo is untouched and the two stack;
 *   - "full chroma, never white": a bloom over a coloured mark never leaves that mark's hue, and a hot sum
 *     scales back ALONG THE RAY (channel ratios survive), never per-channel clipped;
 *   - chroma-gated sources: grey and white marks emit nothing, but they still RECEIVE bloom;
 *   - the readout the issue asks for: mean OKLCH C of the top 5% luminance pixels, halo vs bloom, over black;
 *   - no blur pass, no pyramid of passes (one gated glow base + the hardware mip chain);
 *   - off / intensity 0 is an early return: the chain's read target passes through untouched;
 *   - the SVG print path carries the kind (an unknown kind would be DROPPED by sanitizeFxEffects).
 */
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { glStaticHandler } from '../gl/parity/glStaticServer.mjs';
import {
  GLOW_DIV,
  GLOW_LEVELS,
  levelWeights,
  gateWeight,
  gateSource,
  bloomAdd,
  bloomPixel,
  bloomImage,
  linToOklch,
  linToOklab,
  oklabToLin,
  topLuminanceChroma,
} from './bloomMath.mjs';
import { FX_EFFECT_DEFS, FX_EFFECT_KINDS, compileFxPrimitives, sanitizeFxEffects } from './fxFilters.js';
import {
  FX_SHADER_EFFECTS,
  FX_SHADER_KINDS,
  FX_BLOOM_FS,
  FX_BLOOM_GLOW_FS,
  FX_BLOOM_DESCRIPTOR,
} from '../gl/effects/fxShaders.mjs';
import { validateDescriptor } from '../gl/effects/template.mjs';

const SIZE = 128;
const results = [];
const failures = [];
async function ok(name, fn) {
  try {
    await fn();
    results.push(`  [ok] ${name}`);
  } catch (e) {
    failures.push(name);
    results.push(`  [FAIL] ${name}: ${String((e && e.message) || e).slice(0, 400)}`);
  }
}

/* ------------------------------ scenes (premultiplied linear, row 0 = bottom) ------------------------------ */
function blank(a = 1) {
  const img = new Float32Array(SIZE * SIZE * 4);
  for (let i = 3; i < img.length; i += 4) img[i] = a;
  return img;
}
function disc(img, cx, cy, r, rgb, a = 1) {
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      if (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) <= r) {
        const o = (y * SIZE + x) * 4;
        img[o] = rgb[0] * a;
        img[o + 1] = rgb[1] * a;
        img[o + 2] = rgb[2] * a;
        img[o + 3] = a;
      }
    }
  }
  return img;
}
const ORANGE = [0.9, 0.3, 0.02];
const MAGENTA = [0.8, 0.05, 0.5];
const TEAL = [0.02, 0.5, 0.45];
const INDIGO = [0.12, 0.05, 0.9];
const sceneColour = () => {
  const s = blank();
  disc(s, 32, 32, 11, ORANGE);
  disc(s, 96, 32, 11, MAGENTA);
  disc(s, 32, 96, 11, TEAL);
  disc(s, 96, 96, 11, INDIGO);
  return s;
};
const sceneGreyWhite = () => {
  const s = blank();
  disc(s, 40, 64, 12, [0.5, 0.5, 0.5]);
  disc(s, 88, 64, 12, [1, 1, 1]);
  return s;
};
const sceneRedBesideGrey = () => {
  const s = blank();
  disc(s, 48, 64, 10, [0.9, 0.04, 0.02]);
  disc(s, 78, 64, 10, [0.5, 0.5, 0.5]);
  return s;
};
const sceneOrangeOnly = () => disc(blank(), 64, 64, 12, ORANGE);
const sceneTransparent = () => disc(blank(0), 64, 64, 10, ORANGE, 1);

const P = { gate: 0.08, intensity: 1, radius: 24, soften: 0.35 };
const px = (img, x, y) => {
  const o = (y * SIZE + x) * 4;
  return [img[o], img[o + 1], img[o + 2], img[o + 3]];
};
const maxAbsDiff = (a, b) => {
  let m = 0;
  for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i]));
  return m;
};
const hueOf = (r, g, b) => linToOklch([r, g, b]).h;
const hueGap = (h1, h2) => Math.abs(Math.atan2(Math.sin(h1 - h2), Math.cos(h1 - h2)));

/* ================================================ MATHS HALF ================================================ */
await ok('the OKLab pair round-trips, so the gate reads real OKLCH chroma', () => {
  for (const c of [ORANGE, MAGENTA, TEAL, INDIGO, [0.5, 0.5, 0.5]]) {
    const back = oklabToLin(linToOklab(c));
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(back[i] - c[i]) < 1e-5);
  }
});

await ok('the gate: grey and white are chroma ~0 and weigh 0; a saturated mark weighs 1', () => {
  assert.ok(linToOklch([0.5, 0.5, 0.5]).C < 1e-4);
  assert.equal(gateWeight([0.5, 0.5, 0.5], 0.08), 0);
  assert.equal(gateWeight([1, 1, 1], 0.08), 0);
  assert.equal(gateWeight(ORANGE, 0.08), 1);
  assert.deepEqual(gateSource([0.5, 0.5, 0.5, 1], 0.08), [0, 0, 0, 0]);
  assert.deepEqual(gateSource([0, 0, 0, 0], 0.08), [0, 0, 0, 0]);
  // the ramp is soft: a mark just over the gate is partly in
  const mid = gateWeight(oklabToLin([0.6, 0.09, 0]), 0.08);
  assert.ok(mid > 0 && mid < 1, `soft edge, got ${mid}`);
});

await ok('level weights sum to 1, reach grows with radius, and the core stays the heaviest', () => {
  for (const r of [4, 24, 64, 128]) {
    const w = levelWeights(r);
    assert.equal(w.length, GLOW_LEVELS);
    assert.ok(Math.abs(w.reduce((a, b) => a + b, 0) - 1) < 1e-9);
    assert.ok(w[0] >= w[GLOW_LEVELS - 1]);
  }
  const far = (r) =>
    levelWeights(r)
      .slice(3)
      .reduce((a, b) => a + b, 0);
  assert.ok(far(128) > far(24) && far(24) > far(4), 'a larger radius puts more of the light in the far levels');
});

await ok('the ray fit: a hot sum keeps its channel ratios — never a per-channel clip', () => {
  const src = [0.9, 0.3, 0.02, 1];
  const glow = [0.9, 0.3, 0.02, 1];
  const out = bloomAdd(src, glow, 2); // sum = (2.7, .9, .06): far over the gamut
  const peak = Math.max(out[0], out[1], out[2]);
  assert.ok(Math.abs(peak - 1) < 1e-9, 'scaled so the peak lands on the alpha ceiling');
  assert.ok(Math.abs(out[1] / out[0] - 0.3 / 0.9) < 1e-9, 'g/r survives');
  assert.ok(Math.abs(out[2] / out[0] - 0.02 / 0.9) < 1e-9, 'b/r survives');
  // a per-channel clip would have pulled g/r UP toward white: (1, .9, .06)
  assert.ok(out[1] < 0.5);
  assert.ok(hueGap(hueOf(out[0], out[1], out[2]), hueOf(0.9, 0.3, 0.02)) < 1e-6, 'hue does not move');
});

await ok('the premultiplied invariant: rgb <= a at every output, including glow over transparent ground', () => {
  const out = bloomAdd([0, 0, 0, 0], [0.6, 0.2, 0, 0.7], 1.5);
  assert.ok(out[3] > 0 && out[3] <= 1);
  for (let c = 0; c < 3; c++) assert.ok(out[c] <= out[3] + 1e-12);
});

await ok('off is an early return: intensity 0 gives the source back, not a weight-0 blend', () => {
  const src = [0.2, 0.1, 0.05, 1];
  const levels = Array.from({ length: GLOW_LEVELS }, () => [1, 1, 1, 1]);
  assert.deepEqual(bloomPixel(src, levels, { ...P, intensity: 0 }), src);
  const img = sceneColour();
  assert.equal(maxAbsDiff(bloomImage(img, SIZE, SIZE, { ...P, intensity: 0 }), img), 0);
});

await ok('a coloured mark over black blooms at ITS OWN hue everywhere (CPU reference)', () => {
  const src = sceneOrangeOnly();
  const out = bloomImage(src, SIZE, SIZE, P);
  const h0 = hueOf(...ORANGE);
  let lit = 0;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const [r, g, b] = px(out, x, y);
      if (Math.max(r, g, b) < 1e-3) continue;
      lit++;
      assert.ok(hueGap(hueOf(r, g, b), h0) < 0.02, `hue drifted at ${x},${y}`);
    }
  }
  assert.ok(lit > 400, `the glow reaches beyond the mark (lit ${lit})`);
});

/* ============================================== STATIC / SVG HALF ============================================== */
await ok('bloom is a registered FX kind with identity defaults, and the shader descriptor agrees with the def', () => {
  assert.ok(FX_EFFECT_KINDS.includes('bloom'));
  assert.ok(FX_SHADER_KINDS.includes('bloom'));
  const def = FX_EFFECT_DEFS.bloom;
  assert.equal(def.params.intensity.def, 0, 'identity at defaults');
  for (const [name, p] of Object.entries(FX_BLOOM_DESCRIPTOR.params)) {
    const d = def.params[name];
    assert.ok(d, `def has ${name}`);
    for (const k of ['min', 'max', 'step', 'def']) assert.equal(d[k], p[k], `${name}.${k}`);
  }
  assert.deepEqual(Object.keys(def.params).sort(), Object.keys(FX_BLOOM_DESCRIPTOR.params).sort());
  // no chroma dial, no luminance threshold: a dial that can wash to white contradicts the ruling
  assert.ok(!('chroma' in def.params) && !('threshold' in def.params));
});

await ok('halo is untouched: same params, same defaults, still registered', () => {
  const h = FX_EFFECT_DEFS.halo;
  assert.deepEqual(Object.keys(h.params).sort(), ['amount', 'radius', 'threshold', 'vignette']);
  assert.equal(h.params.amount.def, 0);
  assert.ok(FX_SHADER_KINDS.includes('halo'));
});

await ok('the shaders: no blur pass, no per-channel clip, one gated base + hardware mips', () => {
  for (const [name, src] of [
    ['FX_BLOOM_FS', FX_BLOOM_FS],
    ['FX_BLOOM_GLOW_FS', FX_BLOOM_GLOW_FS],
  ]) {
    assert.ok(!/gauss|blur\(|ring|spiral/i.test(src.replace(/\/\/.*$/gm, '')), `${name}: no blur loop`);
  }
  assert.ok(/textureLod\(u_glow/.test(FX_BLOOM_FS), 'reads the mip chain');
  assert.ok(/peak > a \? a \/ peak : 1\.0/.test(FX_BLOOM_FS), 'one scalar ray fit');
  assert.ok(!/min\(lit/.test(FX_BLOOM_FS) && !/clamp\(rgb/.test(FX_BLOOM_FS), 'no per-channel clip');
  assert.ok(/u_intensity <= 0\.0\) \{ o = src; return; \}/.test(FX_BLOOM_FS), 'off is an early return');
  const entry = FX_SHADER_EFFECTS.find(([k]) => k === 'bloom')[1];
  assert.equal(entry.descriptor.glow.div, GLOW_DIV, 'the glow base divisor matches the reference');
  assert.equal(entry.descriptor.inert, 'intensity');
});

await ok('the template contract: a glow descriptor is validated, a bad divisor is refused', () => {
  const base = { ...FX_BLOOM_DESCRIPTOR };
  assert.doesNotThrow(() => validateDescriptor('x', base));
  assert.throws(() => validateDescriptor('x', { ...base, glow: { div: 0 } }), /glow/);
  assert.throws(() => validateDescriptor('x', { ...base, glow: { div: 64 } }), /glow/);
  assert.throws(() => validateDescriptor('x', { ...base, inert: 'nope' }), /inert/);
});

await ok(
  'the print path carries bloom: sanitize keeps the kind, a gated glow is built, intensity 0 is the identity',
  () => {
    const kept = sanitizeFxEffects([{ kind: 'bloom', params: { intensity: 1 } }]);
    assert.equal(kept.length, 1, 'an unknown kind would have been dropped');
    const on = JSON.stringify(compileFxPrimitives([{ kind: 'bloom', params: { intensity: 1 } }]));
    assert.ok(/feGaussianBlur/.test(on) && /feColorMatrix/.test(on), 'chroma gate + glow are built');
    const off = JSON.stringify(compileFxPrimitives([{ kind: 'bloom', params: { intensity: 0 } }]));
    assert.ok(!/feGaussianBlur/.test(off), 'intensity 0 builds no blur');
  },
);

/* ================================================== GL HALF ================================================== */
const SRC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const GL_DIR = path.join(SRC_DIR, 'gl');
const server = http.createServer(glStaticHandler(GL_DIR));
let browser = null;
try {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  try {
    browser = await chromium.launch();
  } catch (e) {
    if (/Executable doesn't exist/.test(String((e && e.message) || ''))) {
      console.log('[skip] bloom.selfcheck GL half: Playwright browser not installed in this environment');
      browser = null;
    } else throw e;
  }
  if (browser) {
    const page = await browser.newPage();
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(String((e && e.stack) || e)));
    await page.goto(`http://127.0.0.1:${port}/debug/bloom.html`);
    await page.waitForFunction('window.__kcBloomReady === true', null, { timeout: 60000 });
    const initErr = await page.evaluate('window.__kcBloomError || null');
    if (initErr) throw new Error(`bloom page failed to start: ${initErr}`);
    const gl = (img, steps) =>
      page
        .evaluate(([i, s]) => window.__kcBloom.run(i, s), [Array.from(img), steps])
        .then((r) => ({
          ...r,
          data: Float32Array.from(r.data),
        }));
    const bloom = (extra = {}) => ({ kind: 'bloom', params: { ...P, ...extra } });
    const halo = (extra = {}) => ({
      kind: 'halo',
      params: { amount: 1, radius: 24, threshold: 0.3, vignette: 0, ...extra },
    });

    await ok('GL: bloom is registered in the real bridge and compiles clean (both programs)', async () => {
      assert.equal(await page.evaluate('window.__kcBloom.hasBloom'), true);
      const r = await gl(sceneColour(), [bloom()]);
      assert.equal(r.error, 0, 'no GL error');
      assert.ok(r.data.some((v) => v > 0));
      assert.deepEqual(pageErrors, []);
    });

    await ok('GL: intensity 0 draws nothing — the read target passes through, byte for byte', async () => {
      const src = sceneColour();
      const r = await gl(src, [bloom({ intensity: 0 })]);
      const through = await gl(src, []); // the upload alone (float32 -> the chain's RGBA16F)
      assert.equal(r.sameTarget, true, 'the very same target comes back: no pass ran');
      assert.equal(maxAbsDiff(r.data, through.data), 0, 'identical to the untouched upload');
    });

    await ok('GL: the shader matches the CPU reference (colour scene, defaults-on)', async () => {
      const src = sceneColour();
      const r = await gl(src, [bloom()]);
      const ref = bloomImage(src, SIZE, SIZE, P);
      const d = maxAbsDiff(r.data, ref);
      assert.ok(d < 0.02, `max |gpu - cpu| = ${d.toFixed(5)}`);
    });

    await ok('GL: the shader matches the CPU reference across radius / gate / soften', async () => {
      const src = sceneColour();
      for (const q of [
        { radius: 4 },
        { radius: 96, intensity: 0.7 },
        { gate: 0.2, soften: 0 },
        { soften: 1, intensity: 1.5 },
      ]) {
        const r = await gl(src, [bloom(q)]);
        const d = maxAbsDiff(r.data, bloomImage(src, SIZE, SIZE, { ...P, ...q }));
        assert.ok(d < 0.03, `${JSON.stringify(q)}: max diff ${d.toFixed(5)}`);
      }
    });

    await ok('GL: grey and white marks emit nothing (a grey/white-only image is unchanged)', async () => {
      const src = sceneGreyWhite();
      const r = await gl(src, [bloom({ intensity: 2, soften: 1 })]);
      assert.ok(maxAbsDiff(r.data, src) < 1e-3, `moved by ${maxAbsDiff(r.data, src)}`);
    });

    await ok('GL: a grey mark still RECEIVES bloom from a coloured neighbour', async () => {
      const src = sceneRedBesideGrey();
      const through = await gl(src, []);
      const r = await gl(src, [bloom({ intensity: 2, radius: 24 })]);
      const before = px(through.data, 69, 64);
      const after = px(r.data, 69, 64); // inside the grey disc, nearest the red one
      const dR = after[0] - before[0];
      const dG = after[1] - before[1];
      assert.ok(dR > 0.005, `red light landed on grey: +${dR.toFixed(4)}`);
      assert.ok(dR > dG * 3, `and it is RED light, not grey (dR ${dR.toFixed(4)} vs dG ${dG.toFixed(4)})`);
    });

    await ok('GL: a bloom over a coloured mark never leaves that mark’s hue', async () => {
      const r = await gl(sceneOrangeOnly(), [bloom({ intensity: 1.2 })]);
      const h0 = hueOf(...ORANGE);
      let lit = 0;
      for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
          const [pr, pg, pb] = px(r.data, x, y);
          if (Math.max(pr, pg, pb) < 2e-3) continue;
          lit++;
          assert.ok(hueGap(hueOf(pr, pg, pb), h0) < 0.05, `hue drifted at ${x},${y}`);
        }
      }
      assert.ok(lit > 400);
    });

    await ok(
      'GL: a hot sum scales along the ray — channel ratios survive, nothing is clipped toward white',
      async () => {
        const r = await gl(sceneOrangeOnly(), [bloom({ intensity: 2, soften: 0 })]);
        const [cr, cg, cb] = px(r.data, 64, 64);
        assert.ok(cr <= 1.001 && cr > 0.85, `core red lands on the ceiling, got ${cr}`);
        assert.ok(Math.abs(cg / cr - ORANGE[1] / ORANGE[0]) < 0.02, `g/r ${cg / cr}`);
        assert.ok(Math.abs(cb / cr - ORANGE[2] / ORANGE[0]) < 0.02, `b/r ${cb / cr}`);
      },
    );

    await ok('GL: the premultiplied invariant holds everywhere, including glow over a transparent ground', async () => {
      const r = await gl(sceneTransparent(), [bloom({ intensity: 2, radius: 64 })]);
      let glowOutside = 0;
      for (let i = 0; i < r.data.length; i += 4) {
        const a = r.data[i + 3];
        assert.ok(a >= -1e-6 && a <= 1 + 1e-3, `alpha ${a}`);
        for (let c = 0; c < 3; c++) assert.ok(r.data[i + c] <= a + 2e-3, `rgb ${r.data[i + c]} > a ${a}`);
      }
      const edge = px(r.data, 64 + 20, 64);
      if (edge[3] > 0.01) glowOutside++;
      assert.ok(glowOutside > 0, 'the light spills past the mark onto the transparent ground');
    });

    await ok('GL: SOFTEN dissolves a coloured mark’s edge, and leaves a grey mark crisp', async () => {
      const edgeStep = (img, cx) =>
        Math.abs(px(img, cx - 1, 64)[0] - px(img, cx + 1, 64)[0]) +
        Math.abs(px(img, cx - 1, 64)[1] - px(img, cx + 1, 64)[1]);
      const col = sceneOrangeOnly();
      const a = await gl(col, [bloom({ soften: 0 })]);
      const b = await gl(col, [bloom({ soften: 1 })]);
      // orange disc centre (64,64) r12: edge at x = 76
      assert.ok(edgeStep(b.data, 76) < edgeStep(a.data, 76) * 0.9, 'softened edge steps less');
      const grey = sceneGreyWhite();
      const g0 = await gl(grey, [bloom({ soften: 0, intensity: 1 })]);
      const g1 = await gl(grey, [bloom({ soften: 1, intensity: 1 })]);
      assert.ok(maxAbsDiff(g0.data, g1.data) < 1e-3, 'a grey mark ignores soften');
    });

    await ok('GL: RADIUS reaches farther through the mip chain', async () => {
      const src = sceneOrangeOnly();
      const reach = async (radius) => {
        const r = await gl(src, [bloom({ radius, intensity: 1 })]);
        let far = 0;
        for (let y = 0; y < SIZE; y++) {
          for (let x = 0; x < SIZE; x++) {
            if (Math.hypot(x - 64, y - 64) > 40) far += r.data[(y * SIZE + x) * 4];
          }
        }
        return far;
      };
      const [small, mid, big] = [await reach(8), await reach(32), await reach(96)];
      assert.ok(small < mid && mid < big, `far light grows with radius: ${small} < ${mid} < ${big}`);
    });

    // The readout the issue asks for.
    let readout = null;
    await ok('GL: THE READOUT — bloom keeps the top-5% luminance pixels at full chroma; halo washes them', async () => {
      const src = sceneColour();
      const base = topLuminanceChroma(src);
      const withBloom = topLuminanceChroma((await gl(src, [bloom({ intensity: 1.2 })])).data);
      const withHalo = topLuminanceChroma((await gl(src, [halo({ amount: 1.5 })])).data);
      readout = { source: base, bloom: withBloom, halo: withHalo };
      assert.ok(withBloom >= base * 0.95, `bloom ${withBloom.toFixed(4)} vs source ${base.toFixed(4)}`);
      assert.ok(withBloom > withHalo, `bloom ${withBloom.toFixed(4)} must beat halo ${withHalo.toFixed(4)}`);
    });
    if (readout)
      results.push(
        `  [readout] mean OKLCH C, top 5% luminance, over black: source ${readout.source.toFixed(4)} · bloom ${readout.bloom.toFixed(4)} · halo ${readout.halo.toFixed(4)}`,
      );

    await ok('GL: bloom and halo stack (both in one chain), and halo still renders as before', async () => {
      const src = sceneColour();
      const both = await gl(src, [halo({ amount: 0.5 }), bloom({ intensity: 0.8 })]);
      const haloOnly = await gl(src, [halo({ amount: 0.5 })]);
      assert.equal(both.error, 0);
      assert.ok(maxAbsDiff(both.data, haloOnly.data) > 0.01, 'bloom adds light on top of halo');
      assert.ok(haloOnly.data.some((v) => v > 0));
    });

    await ok(
      'GL: a fading effect is laid over its input, also when it reads a smaller target than it writes',
      async () => {
        for (const wet of [0.1, 0.5]) {
          const r = await page.evaluate((w) => window.__kcBloom.fadeOverHalfSize(w), wet);
          assert.equal(r.error, 0);
          for (const px of [r.low, r.high]) {
            [0.8, 0.8, 0.8, 1].forEach((v, i) => assert.ok(Math.abs(px[i] - v) < 0.002, `wet ${wet}: ${px}`));
          }
        }
        const src = disc(blank(), 64, 64, 20, [0.9, 0.1, 0.1]);
        const step = { kind: 'invert', params: {} };
        const full = (await gl(src, [step])).data;
        const part = (await gl(src, [{ ...step, wet: 0.25 }])).data;
        assert.ok(
          part.every((v, i) => Math.abs(v - (src[i] + (full[i] - src[i]) * 0.25)) < 0.003),
          'a quarter of the way',
        );
      },
    );

    await ok('GL: no page errors across the whole run', () => {
      assert.deepEqual(pageErrors, []);
    });
  }
} finally {
  try {
    await browser?.close();
  } catch {
    /* noop */
  }
  server.close();
}

for (const l of results) console.log(l);
if (failures.length) {
  console.error(`bloom selfcheck: FAIL (${failures.length}): ${failures.join(' | ')}`);
  process.exitCode = 1;
} else {
  console.log(`bloom selfcheck: OK (${results.filter((l) => l.startsWith('  [ok]')).length} checks)`);
}
