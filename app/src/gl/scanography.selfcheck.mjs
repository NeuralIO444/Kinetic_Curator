// scanography.selfcheck.mjs — #2252: literal slit-scan frame memory.
//
// Node-only: the recipe boundary (sanitisers, the arm), the delay/blend
// ramp derivations, the JS mirror (still = itself, motion = stretched,
// early ring = clamped), the hash law (no default keys), the catalogue
// law (exactly one Look arms it), and the Look-reset law on both roads
// (applyPreset and the KINETIC lookPass).
//
// Browser (skipped when the Playwright browser is absent): the GPU
// chain through parity/scanoProbe.html on synthetic frames vs the JS
// mirror — a still scene composites to itself, a moving band stretches
// across the rows its delay window spans, and the GPU's per-row moment
// selection agrees with mirrorScanoComposite.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import {
  SCANO_VERSION,
  SCANO_MIN_LENGTH,
  SCANO_MAX_LENGTH,
  SCANO_LUT_ROWS,
  SCANO_FEATHER,
  sanitizeScanoSmear,
  sanitizeScanoDisplace,
  sanitizeScanoLength,
  scanoKnobs,
  scanoKnobsFromLayout,
  scanoRampShape,
  scanoDelayRamp,
  scanoBlendRamp,
  scanoDelayAt,
  createScanoRing,
  mirrorScanoComposite,
  SCANO_PROGRAMS,
} from './scanography.mjs';
import { DEFAULT_LAYOUT_PARAMS, normalizeLayoutParams, SCANO_KEYS } from '../data/layout-modes.js';
import { COMPOSITION_PRESETS } from '../data/presets.js';
import { STYLE_LOOKS } from '../data/styleLooks.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const okAsync = async (name, fn) => {
  await fn();
  n++;
  console.log(`  [ok] ${name}`);
};

ok('sanitisers: clamps and garbage at the recipe boundary', () => {
  assert.equal(SCANO_VERSION, 1);
  assert.equal(sanitizeScanoSmear(0.85), 0.85);
  assert.equal(sanitizeScanoSmear(7), 1, 'smear clamps at 1');
  assert.equal(sanitizeScanoSmear(-1), 0);
  assert.equal(sanitizeScanoSmear('bogus'), 0, 'garbage smear -> 0 (unarmed)');
  assert.equal(sanitizeScanoDisplace(0.35), 0.35);
  assert.equal(sanitizeScanoDisplace(2), 1);
  assert.equal(sanitizeScanoDisplace(undefined), 0);
  assert.equal(sanitizeScanoLength(18), 18);
  assert.equal(sanitizeScanoLength(18.9), 18, 'length floors to whole frames');
  assert.equal(sanitizeScanoLength(1), SCANO_MIN_LENGTH, 'a 1-frame ring is no memory — clamps to the minimum');
  assert.equal(sanitizeScanoLength(1000), SCANO_MAX_LENGTH, 'length clamps at the ring ceiling');
  assert.equal(sanitizeScanoLength(0), 0, '0 = no ring');
  assert.equal(sanitizeScanoLength(-4), 0);
  assert.equal(sanitizeScanoLength('bogus'), 0);
  assert.equal(sanitizeScanoLength(undefined), 0, 'absent = no ring');
});

ok('the arm: a Look arms it, nothing else does (ruling 2)', () => {
  assert.deepEqual(scanoKnobsFromLayout(null), { armed: false, smear: 0, length: 0, displace: 0 });
  assert.deepEqual(scanoKnobsFromLayout({}), { armed: false, smear: 0, length: 0, displace: 0 });
  assert.equal(scanoKnobsFromLayout({ scanoSmear: 0.85 }).armed, false, 'smear without a ring is unarmed');
  assert.equal(scanoKnobsFromLayout({ scanoLength: 18 }).armed, false, 'a ring without smear is unarmed');
  assert.equal(scanoKnobsFromLayout({ scanoSmear: 0, scanoLength: 18 }).armed, false, 'smear 0 is unarmed');
  assert.deepEqual(scanoKnobsFromLayout({ scanoSmear: 0.85, scanoLength: 18, scanoDisplace: 0.35 }), {
    armed: true,
    smear: 0.85,
    length: 18,
    displace: 0.35,
  });
  assert.deepEqual(scanoKnobs({ smear: 2, length: 99, displace: -1 }), {
    armed: true,
    smear: 1,
    length: SCANO_MAX_LENGTH,
    displace: 0,
  });
});

ok('the catalogue law: exactly one Look carries the knobs (rulings 1 + 2)', () => {
  const slit = STYLE_LOOKS.find((p) => p.id === 'slit-scan');
  assert.ok(slit, 'the SLIT SCAN Look exists');
  assert.deepEqual(scanoKnobsFromLayout(slit.params), { armed: true, smear: 0.85, length: 18, displace: 0.35 });
  for (const p of COMPOSITION_PRESETS) {
    if (p.id === 'slit-scan') continue;
    assert.equal(scanoKnobsFromLayout(p.params).armed, false, `${p.id} does not arm scanography`);
    for (const k of SCANO_KEYS) assert.ok(!(k in (p.params || {})), `${p.id} does not declare ${k}`);
  }
});

ok('the hash law: the knobs hold no defaults, absence survives normalize', () => {
  for (const k of SCANO_KEYS) assert.ok(!(k in DEFAULT_LAYOUT_PARAMS), `${k} has no DEFAULT_LAYOUT_PARAMS entry`);
  const plain = normalizeLayoutParams({ ...DEFAULT_LAYOUT_PARAMS });
  for (const k of SCANO_KEYS) assert.ok(!(k in plain), `normalize leaves ${k} absent when unset`);
  const armed = normalizeLayoutParams({ scanoSmear: 2, scanoLength: 99, scanoDisplace: 0.35 });
  assert.equal(armed.scanoSmear, 1, 'normalize clamps a set smear');
  assert.equal(armed.scanoLength, 24, 'normalize clamps a set length');
  assert.equal(armed.scanoDisplace, 0.35);
  const garbage = normalizeLayoutParams({ scanoSmear: 'bogus', scanoLength: 18 });
  assert.ok(!('scanoSmear' in garbage), 'garbage drops at normalize, like the Casting keys');
  assert.equal(garbage.scanoLength, 18);
});

ok('delay ramp: the top edge is now, the bottom edge is the deep past', () => {
  const lut = scanoDelayRamp({ length: 18, smear: 1, displace: 0 });
  assert.equal(lut.length, SCANO_LUT_ROWS);
  assert.equal(lut[SCANO_LUT_ROWS - 1], 0, 'the top rows (v near 1) read the present moment');
  assert.equal(lut[0], 18, 'the bottom rows read the full smear window back');
  for (let i = 1; i < SCANO_LUT_ROWS; i++) {
    assert.ok(lut[i] <= lut[i - 1], `delay never grows toward the top (texel ${i})`);
  }
  assert.ok(
    scanoDelayRamp({ length: 18, smear: 0 }).every((v) => v === 0),
    'smear 0: every row reads now',
  );
  assert.equal(Math.max(...scanoDelayRamp({ length: 18, smear: 0.5 })), 9, 'smear 0.5 sweeps half the ring');
  assert.equal(Math.max(...scanoDelayRamp({ length: 4, smear: 1 })), 4, 'the ramp tops out at the ring depth');
});

ok('displacement bends the ramp: recent moments spread, old moments compress', () => {
  assert.equal(scanoRampShape(0, 1), 0);
  assert.equal(scanoRampShape(1, 1), 1, 'the far edge always reaches the full window');
  assert.equal(scanoRampShape(0.5, 0), 0.5, 'displace 0 is the linear scan');
  assert.ok(scanoRampShape(0.5, 1) < 0.2, 'displace 1 pushes the mid-frame delay toward now');
  const lin = scanoDelayRamp({ length: 18, smear: 1, displace: 0 });
  const bent = scanoDelayRamp({ length: 18, smear: 1, displace: 1 });
  const mid = SCANO_LUT_ROWS >> 1;
  assert.ok(bent[mid] < lin[mid], 'the bent ramp reads a newer moment mid-frame');
  assert.equal(bent[0], lin[0], 'both ramps agree at the far edge');
  assert.equal(bent[SCANO_LUT_ROWS - 1], 0);
});

ok('blend ramp: the band-edge feather, bounded and quiet at smear 0', () => {
  assert.equal(SCANO_FEATHER, 0.5);
  assert.ok(
    scanoBlendRamp({ length: 18, smear: 0 }).every((v) => v === 0),
    'no window, no feather',
  );
  const blend = scanoBlendRamp({ length: 18, smear: 1, displace: 0 });
  assert.ok(
    blend.some((v) => v > 0),
    'band edges feather when the window is open',
  );
  assert.ok(
    blend.every((v) => v >= 0 && v <= 255),
    'blend bytes stay bytes',
  );
  const delay = scanoDelayRamp({ length: 18, smear: 1, displace: 0 });
  assert.ok(
    delay.some((v, i) => blend[i] > 0 && v < 18),
    'the feather only eases into a moment that exists',
  );
});

ok('scanoDelayAt: the mirror reads the texel the GPU samples', () => {
  const lut = scanoDelayRamp({ length: 18, smear: 1, displace: 0 });
  assert.equal(scanoDelayAt(lut, 255, 256), lut[255]);
  assert.equal(scanoDelayAt(lut, 0, 256), lut[0]);
  assert.equal(scanoDelayAt(lut, 0, 12), lut[Math.floor((0.5 / 12) * SCANO_LUT_ROWS)], 'row 0 of a short frame');
  assert.equal(scanoDelayAt(lut, 11, 12), lut[Math.floor((11.5 / 12) * SCANO_LUT_ROWS)], 'the last row');
});

// --- the mirror ---------------------------------------------------------------

const W = 8;
const H = 12;
const frameOf = (fill) => {
  const f = new Float64Array(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    f[i * 4] = fill;
    f[i * 4 + 1] = fill;
    f[i * 4 + 2] = fill;
    f[i * 4 + 3] = 1;
  }
  return f;
};
const rowValue = (img, y) => img[(y * W + 3) * 4]; // mid-row red channel

ok('mirror: a still scene composites to itself exactly (still stays sharp)', () => {
  const ring = createScanoRing(18);
  const still = frameOf(0.4);
  // A structured still, not a flat fill: a bright block in one corner.
  for (let y = 8; y < 11; y++) for (let x = 1; x < 4; x++) still[(y * W + x) * 4] = 0.95;
  for (let i = 0; i < 24; i++) ring.push(still);
  const out = mirrorScanoComposite({ ring, w: W, h: H, knobs: { smear: 1, length: 18, displace: 0.35 } });
  assert.deepEqual(out, still, 'every row reads the same moment, so the still is byte-exact');
});

ok('mirror: each row reads its assigned moment (the gray-ramp proof)', () => {
  const ring = createScanoRing(12);
  // Frame f is a flat gray f/16: the value a row shows names its moment.
  for (let f = 0; f < 20; f++) ring.push(frameOf(f / 16));
  const knobs = { smear: 1, length: 12, displace: 0 };
  const out = mirrorScanoComposite({ ring, w: W, h: H, knobs });
  const newest = 19 / 16;
  // Delay 0 at the top row (pinned exactly in the ramp test); the value sits a
  // feather-step below newest because the top row lives inside the first band,
  // whose edge eases toward delay 1 — the feather working, not a wrong moment.
  assert.ok(Math.abs(rowValue(out, H - 1) - newest) < 0.002, 'the top row reads the newest frame (delay 0, feathered)');
  const bottom = rowValue(out, 0);
  assert.ok(
    bottom <= newest - 10 / 16 && bottom >= newest - 12 / 16,
    `the bottom row reads ~12 frames back, got ${bottom}`,
  );
  for (let y = 1; y < H; y++) {
    assert.ok(rowValue(out, y) >= rowValue(out, y - 1), `moments never run backwards down the frame (row ${y})`);
  }
  const half = mirrorScanoComposite({ ring, w: W, h: H, knobs: { smear: 0.5, length: 12, displace: 0 } });
  assert.ok(rowValue(half, 0) >= newest - 6 / 16 - 1 / 16, 'smear 0.5 halves the window the bottom row spans');
});

ok('mirror: a moving band stretches; the ring clamps while it fills', () => {
  const ring = createScanoRing(12);
  // A 2-row bright band travelling up the texture (+y) one row per frame.
  for (let f = 0; f < 12; f++) {
    const fr = frameOf(0.05);
    for (let y = f; y < Math.min(H, f + 2); y++) for (let x = 0; x < W; x++) fr[(y * W + x) * 4] = 0.9;
    ring.push(fr);
  }
  const out = mirrorScanoComposite({ ring, w: W, h: H, knobs: { smear: 1, length: 12, displace: 0 } });
  let lit = 0;
  for (let y = 0; y < H; y++) if (rowValue(out, y) > 0.3) lit++;
  assert.ok(lit > 2, `the 2-row band smears across the window (lit rows: ${lit})`);
  // Early ring: 3 frames held, deep delays clamp to the oldest held.
  const young = createScanoRing(12);
  for (let f = 0; f < 3; f++) young.push(frameOf(f / 16));
  const early = mirrorScanoComposite({ ring: young, w: W, h: H, knobs: { smear: 1, length: 12, displace: 0 } });
  assert.equal(rowValue(early, 0), 0, 'the bottom row reads the oldest held frame, not an error');
  assert.ok(Math.abs(rowValue(early, H - 1) - 2 / 16) < 0.002, 'the top row still reads now (feathered)');
});

ok('programs table: two passes, uniform audit sets declared', () => {
  assert.deepEqual(Object.keys(SCANO_PROGRAMS).sort(), ['composite', 'copy']);
  assert.ok(SCANO_PROGRAMS.composite.uniforms.includes('u_ring'));
  assert.ok(SCANO_PROGRAMS.copy.uniforms.includes('u_srcSize'));
});

// --- the Look-reset law, both roads --------------------------------------------

await okAsync('applyPreset: the next Look removes the ring (the #2102 reset)', async () => {
  const { useStore } = await import('../state/store.js');
  const S = () => useStore.getState();
  const slit = COMPOSITION_PRESETS.find((p) => p.id === 'slit-scan');
  const plain = COMPOSITION_PRESETS.find((p) => p.id !== 'slit-scan' && !('scanoSmear' in (p.params || {})));
  const land = (preset) => {
    S().applyPreset(preset);
    if (S().voiceMix) S().commitVoiceMix();
  };
  useStore.setState({
    layoutParams: { ...DEFAULT_LAYOUT_PARAMS },
    lockedParams: {},
    voiceMix: null,
    armedMotion: null,
  });
  land(slit);
  assert.equal(scanoKnobsFromLayout(S().layoutParams).armed, true, 'SLIT SCAN up: scanography armed');
  land(plain);
  assert.equal(scanoKnobsFromLayout(S().layoutParams).armed, false, 'the next Look stands it down');
  for (const k of SCANO_KEYS) assert.ok(!(k in S().layoutParams), `${k} removed, not defaulted`);
});

await okAsync('lookPass: a dealt non-scano Look removes standing knobs', async () => {
  const { lookPass } = await import('../state/kineticSweep.mjs');
  const { assetRecords } = await import('../data/assetStyle.js');
  const { ASSETS } = await import('../data/assets/index.js');
  const { mkRng } = await import('../engine/prng.js');
  const records = assetRecords(ASSETS);
  const plain = COMPOSITION_PRESETS.find((p) => p.id !== 'slit-scan' && !('scanoSmear' in (p.params || {})));
  const st = {
    layoutParams: {
      ...DEFAULT_LAYOUT_PARAMS,
      composition: 'slit-scan',
      scanoSmear: 0.85,
      scanoLength: 18,
      scanoDisplace: 0.35,
    },
    lockedParams: {},
    armedMode: null,
    armedMotion: null,
  };
  const r = lookPass(st, mkRng(77), { looks: [plain], records });
  assert.equal(r.lookId, plain.id);
  for (const k of SCANO_KEYS) assert.ok(!(k in r.layoutParams), `${k} removed by the deal`);
});

ok('loop wiring pins: ACCUM stands down, the chain is dropped on exit', () => {
  const loop = readFileSync(new URL('./liveLoop.mjs', import.meta.url), 'utf8');
  assert.ok(
    loop.includes('accumOn: !!layoutParams.accumulation && !s.perfTier1 && !scanoKnobs.armed'),
    'buildFrame excludes the armed state from accumOn (ruling 4)',
  );
  assert.ok(loop.includes('live.ensureScanography('), 'the loop creates the chain through the renderer');
  assert.ok(loop.includes('live.dropScanography()'), 'the loop drops the chain when the Look leaves');
  const renderer = readFileSync(new URL('./renderer.mjs', import.meta.url), 'utf8');
  assert.ok(renderer.includes('ensureScanography,'), 'the renderer exposes ensureScanography');
  assert.ok(renderer.includes('createScanography(gl, bridge,'), 'the renderer builds the chain with the shared bridge');
});

// --- browser: the GPU chain vs the mirror ---------------------------------------

async function runBrowserTests() {
  const { openHarnessPage, closeGlDriver } = await import('./parity/glDriver.mjs');
  const { page, close } = await openHarnessPage('/parity/scanoProbe.html');
  try {
    const bytesOf = (f64buf) => {
      const b = new Array(f64buf.length);
      for (let i = 0; i < f64buf.length; i++) b[i] = Math.max(0, Math.min(255, Math.round(f64buf[i] * 255)));
      return b;
    };
    const runProbe = (p) => page.evaluate((q) => window.__kcScanoProbe(q), p);

    await okAsync('GPU: a still scene composites to itself', async () => {
      const w = 32;
      const h = 32;
      const f = new Float64Array(w * h * 4);
      for (let i = 0; i < w * h; i++) {
        f[i * 4] = 0.25;
        f[i * 4 + 1] = 0.5;
        f[i * 4 + 2] = 0.75;
        f[i * 4 + 3] = 1;
      }
      for (let y = 16; y < 24; y++) for (let x = 8; x < 16; x++) f[(y * w + x) * 4] = 0.95;
      const bytes = bytesOf(f);
      const frames = Array.from({ length: 20 }, () => bytes);
      const res = await runProbe({ w, h, smear: 1, length: 12, displace: 0.35, frames });
      // Interior pixels (away from the block's edges, where the half-res
      // ring resample softens) must come back essentially exact.
      const px = (x, y, c) => res.pixels[(y * w + x) * 4 + c];
      assert.ok(Math.abs(px(28, 4, 0) - 0.25 * 255) <= 2, 'flat field survives the ring');
      assert.ok(Math.abs(px(28, 4, 2) - 0.75 * 255) <= 2, 'channels stay separate');
      assert.ok(Math.abs(px(11, 19, 0) - 0.95 * 255) <= 3, 'the block interior survives');
    });

    await okAsync('GPU vs mirror: the gray-ramp sequence agrees row for row', async () => {
      const w = 8;
      const h = 24;
      const knobs = { smear: 1, length: 12, displace: 0 };
      const ring = createScanoRing(12);
      const frames = [];
      // Frame values stay <= 1 (f/20): the ring is RGBA8, so anything
      // brighter would clamp on the GPU side and diverge from the
      // float mirror for reasons that are not the mechanism's fault.
      for (let f = 0; f < 20; f++) {
        const pf = new Float64Array(w * h * 4);
        for (let i = 0; i < w * h; i++) {
          pf[i * 4] = f / 20;
          pf[i * 4 + 1] = f / 20;
          pf[i * 4 + 2] = f / 20;
          pf[i * 4 + 3] = 1;
        }
        ring.push(pf);
        frames.push(bytesOf(pf));
      }
      const mirror = mirrorScanoComposite({ ring, w, h, knobs });
      const res = await runProbe({ w, h, ...knobs, frames });
      for (let y = 0; y < h; y++) {
        const gpu = res.pixels[(y * w + 3) * 4] / 255;
        const cpu = mirror[(y * w + 3) * 4];
        assert.ok(Math.abs(gpu - cpu) <= 2 / 255 + 1e-9, `row ${y}: GPU ${gpu} vs mirror ${cpu}`);
      }
    });

    await okAsync('GPU: a moving band stretches across the delay window', async () => {
      const w = 8;
      const h = 24;
      const frames = [];
      for (let f = 0; f < 16; f++) {
        const pf = new Float64Array(w * h * 4);
        for (let i = 0; i < w * h; i++) {
          pf[i * 4] = 0.05;
          pf[i * 4 + 1] = 0.05;
          pf[i * 4 + 2] = 0.05;
          pf[i * 4 + 3] = 1;
        }
        for (let y = f; y < Math.min(h, f + 2); y++) for (let x = 0; x < w; x++) pf[(y * w + x) * 4] = 0.9;
        frames.push(bytesOf(pf));
      }
      const res = await runProbe({ w, h, smear: 1, length: 12, displace: 0, frames });
      let lit = 0;
      for (let y = 0; y < h; y++) if (res.pixels[(y * w + 3) * 4] / 255 > 0.3) lit++;
      assert.ok(lit > 4, `the 2-row band smears across the window (lit rows: ${lit})`);
    });
  } finally {
    await close();
    await closeGlDriver();
  }
}

try {
  await runBrowserTests();
} catch (e) {
  if (/Executable doesn't exist/.test(e.message || '')) {
    console.log('  [skip] browser scanography tests: Playwright browser not installed in this environment');
  } else {
    throw e;
  }
}

console.log(`scanography.selfcheck: OK (${n} cases)`);
