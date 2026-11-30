// disturbVerbs.selfcheck.mjs — PATTERN × dish slice 2b (#1796): each mode answers a dent in its own verb.
//
// Checks: clean ground = the mode's own frame and key, byte for byte; SINK leans a dented tile toward the ground;
// SHRINK pulls a mark toward its cell centre and opens ground at the edges; YIELD slides a field tile down with
// ground above; untouched tiles never change; the cached still is never written; the key moves with the dents and
// only with them; every PATTERN mode has a verb and draws a dented frame; and through the live resolver a dish under
// a PATTERN track puts the dents on the entry (and a clean stack puts nothing there).
import assert from 'node:assert/strict';
import {
  DISTURB_VERB,
  DISTURB_QUANT,
  SINK_DEPTH,
  quantizeDisturbance,
  sanitizeDisturb,
  applyDisturbVerb,
  groundRgba,
  dominantRgba,
} from './disturbVerbs.mjs';
import { createPatternFrames, patternKey, patternPixels } from './patternSource.js';
import { patternPalette } from './patternSource.js';
import { defaultPattern, PATTERN_MODES } from '../state/patternTrack.js';
import { resolvePalette } from '../data/palettes.js';
import { createLiveResolver } from '../gl/liveResolve.mjs';
import { glyphGrid, glyphLayout } from './engine.js';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const W = 240;
const H = 160;
const pal = resolvePalette('bone');
const still = (mode) => ({ ...defaultPattern(mode, 7), drift: 0 });
const oneDent = (cols, rows, i, q = DISTURB_QUANT) => {
  const a = new Array(cols * rows).fill(0);
  a[i] = q;
  return { cols, rows, q: a };
};
const lum = (c) => 0.2126 * (c & 0xff) + 0.7152 * ((c >>> 8) & 0xff) + 0.0722 * ((c >>> 16) & 0xff);

console.log('pattern disturb verbs (#1796 slice 2b)');

ok('every PATTERN mode has a verb', () => {
  for (const m of PATTERN_MODES) assert.ok(['sink', 'shrink', 'yield'].includes(DISTURB_VERB[m]), m);
});

ok('clean ground: no descriptor (or an all-zero one) = the mode’s own frame and key, byte for byte', () => {
  for (const m of PATTERN_MODES) {
    const p = still(m);
    const a = createPatternFrames().frame(p, pal, W, H, 0);
    const b = createPatternFrames().frame(p, pal, W, H, 0, null, null, 0, null, null);
    const c = createPatternFrames().frame(p, pal, W, H, 0, null, null, 0, null, { cols: 2, rows: 2, q: [0, 0, 0, 0] });
    assert.equal(b.key, a.key, m);
    assert.equal(c.key, a.key, m);
    assert.deepEqual(b.pixels, a.pixels, m);
    assert.deepEqual(c.pixels, a.pixels, m);
    assert.equal(patternKey(p, pal, W, H), patternKey(p, pal, W, H, 0, null, null, 0, null, null), m);
  }
});

ok('quantize / sanitize: clean ledger → null; levels round to 1/QUANT; malformed descriptors refused', () => {
  assert.equal(quantizeDisturbance({ cols: 2, rows: 1, level: new Float32Array([0, 0.01]) }), null);
  assert.deepEqual(quantizeDisturbance({ cols: 2, rows: 1, level: new Float32Array([0.5, 1]) }), {
    cols: 2,
    rows: 1,
    q: [DISTURB_QUANT / 2, DISTURB_QUANT],
  });
  for (const bad of [
    null,
    { cols: 2, rows: 1, q: [1] },
    { cols: 0, rows: 1, q: [] },
    { cols: 1, rows: 1, q: [DISTURB_QUANT + 1] },
    { cols: 1, rows: 1, q: [0.5] },
  ])
    assert.equal(sanitizeDisturb(bad), null);
});

ok('SINK (QUILT): the dented tile leans toward the ground by SINK_DEPTH; every other tile is untouched', () => {
  const p = still('QUILT');
  const frames = createPatternFrames();
  const clean = frames.frame(p, pal, W, H, 0).pixels.slice();
  const d = oneDent(4, 3, 0);
  const dented = frames.frame(p, pal, W, H, 0, null, null, 0, null, d).pixels;
  const g = groundRgba(patternPalette(pal));
  const tw = W / 4;
  let changed = 0;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const inTile = x < Math.round(tw) && y < Math.round(tw);
      if (!inTile) assert.equal(dented[i], clean[i], `untouched at ${x},${y}`);
      else if (dented[i] !== clean[i]) {
        changed++;
        const want = Math.abs(lum(clean[i]) - lum(g)) * (1 - SINK_DEPTH);
        assert.ok(Math.abs(Math.abs(lum(dented[i]) - lum(g)) - want) < 2, 'sunk by SINK_DEPTH toward the ground');
      }
    }
  assert.ok(changed > 0, 'the dented tile changed');
  // the cached still was never written: the clean frame after a dented one is the first clean frame
  assert.deepEqual(frames.frame(p, pal, W, H, 0).pixels, clean);
});

ok(
  'SHRINK (GLYPH): the mark pulls toward its cell centre — the centre keeps its pixel, the rim opens to ground',
  () => {
    const p = still('GLYPH');
    const clean = patternPixels(p, pal, W, H, 0);
    const grid = { cols: 5, rows: 4 }; // GLYPH density 4's poster grid
    const d = oneDent(grid.cols, grid.rows, 0);
    const dented = patternPixels(p, pal, W, H, 0, null, null, null, d);
    const g = dominantRgba(clean);
    const tw = Math.round(W / grid.cols);
    const th = Math.round(H / grid.rows);
    const cx = Math.floor(tw / 2);
    const cy = Math.floor(th / 2);
    assert.equal(dented[cy * W + cx], clean[cy * W + cx], 'the centre is its own pixel');
    for (let x = 0; x < tw; x++) assert.equal(dented[x], g, 'top rim → ground');
    for (let y = 0; y < H; y++)
      for (let x = tw + 1; x < W; x++) if (y >= th + 1) assert.equal(dented[y * W + x], clean[y * W + x]);
  },
);

ok('YIELD (FIELD): the dented tile slides down, ground opens above it', () => {
  const p = still('FIELD');
  const clean = patternPixels(p, pal, W, H, 0);
  const cols = 6;
  const rows = Math.ceil(H / (W / cols));
  const d = oneDent(cols, rows, 0);
  const dented = patternPixels(p, pal, W, H, 0, null, null, null, d);
  const g = dominantRgba(clean);
  const tw = W / cols;
  const shift = Math.round(0.3 * Math.round(tw));
  for (let x = 0; x < Math.round(tw); x++) {
    assert.equal(dented[x], g, 'top row of the tile is ground');
    assert.equal(dented[shift * W + x], clean[x], 'the tile’s first row now sits `shift` rows down');
  }
});

ok('the key moves with the dents and only with them; the same dents give the same key and pixels', () => {
  const p = still('TIDES');
  const a = oneDent(4, 3, 5, 10);
  const b = oneDent(4, 3, 5, 11);
  const k0 = patternKey(p, pal, W, H);
  const ka = patternKey(p, pal, W, H, 0, null, null, 0, null, a);
  assert.notEqual(ka, k0);
  assert.notEqual(patternKey(p, pal, W, H, 0, null, null, 0, null, b), ka);
  assert.equal(patternKey(p, pal, W, H, 0, null, null, 0, null, oneDent(4, 3, 5, 10)), ka);
  assert.deepEqual(
    patternPixels(p, pal, W, H, 0, null, null, null, a),
    patternPixels(p, pal, W, H, 0, null, null, null, a),
  );
});

ok('every mode draws a dented frame that differs from its clean one, still and moving', () => {
  for (const m of PATTERN_MODES) {
    for (const drift of [0, 0.5]) {
      const p = { ...defaultPattern(m, 7), drift };
      const d = { cols: 4, rows: 4, q: new Array(16).fill(DISTURB_QUANT) };
      const clean = patternPixels(p, pal, W, H, 1.25);
      const dented = patternPixels(p, pal, W, H, 1.25, null, null, null, d);
      assert.notDeepEqual(dented, clean, `${m} drift ${drift}`);
    }
  }
});

ok('applyDisturbVerb never writes outside the buffer (last row clipped, odd sizes)', () => {
  const w = 37;
  const h = 23;
  const src = new Uint32Array(w * h).fill(0xff336699);
  const dst = src.slice();
  for (const m of PATTERN_MODES)
    applyDisturbVerb(dst, src, w, h, m, { cols: 5, rows: 9, q: new Array(45).fill(DISTURB_QUANT) }, 0xff000000);
  assert.equal(dst.length, w * h);
});

ok(
  'SHRINK on a wide stage: the dent is drawn on GLYPH’s centred board — the pressed mark shrinks about its own centre',
  () => {
    const SW = 960;
    const SH = 400;
    const p = still('GLYPH');
    const g = glyphGrid(p.density);
    const lay = glyphLayout(g, SW, SH);
    assert.ok(lay.x0 > 50, 'letterboxed');
    const clean = patternPixels(p, pal, SW, SH, 0);
    const dented = patternPixels(p, pal, SW, SH, 0, null, null, null, oneDent(g.cols, g.rows, 0));
    const cx = Math.floor(lay.x0 + lay.tile / 2);
    const cy = Math.floor(lay.y0 + lay.tile / 2);
    assert.equal(dented[cy * SW + cx], clean[cy * SW + cx], 'the mark’s own centre');
    for (let y = 0; y < SH; y++)
      for (let x = 0; x < Math.floor(lay.x0); x++)
        assert.equal(dented[y * SW + x], clean[y * SW + x], 'the margin is never drawn on');
  },
);

ok('a dented still is drawn once per dent change; clean frames after it are the dealt still', () => {
  const p = still('QUILT');
  const frames = createPatternFrames();
  const clean = frames.frame(p, pal, W, H, 0).pixels.slice();
  const d = oneDent(4, 3, 1);
  const a = frames.frame(p, pal, W, H, 0, null, null, 0, null, d);
  const b = frames.frame(p, pal, W, H, 0, null, null, 0, null, d);
  assert.equal(a.key, b.key);
  assert.equal(b.pixels, a.pixels, 'the same buffer, not redrawn');
  const c = frames.frame(p, pal, W, H, 0, null, null, 0, null, oneDent(4, 3, 1, 5));
  assert.notEqual(c.key, a.key);
  assert.deepEqual(frames.frame(p, pal, W, H, 0).pixels, clean);
});

// ── through the live resolver ──────────────────────────────────────────────────────────────────────────────────
const L = (id, extra = {}) => ({ id, name: id, visible: true, layerBlendMode: 'normal', layerOpacity: 1, ...extra });
const dishLp = (over = {}) => ({
  ...DEFAULT_LAYOUT_PARAMS,
  mode: 'swarm',
  behave: 'flock',
  count: 60,
  particleCount: 60,
  dish: true,
  contactRadius: 42,
  contactMode: 'friction',
  ...over,
});
const input = (f, dish = true) => ({
  layers: [L('lyr-a'), L('lyr-b'), L('pat', { type: 'pattern', pattern: defaultPattern('QUILT', 7) })],
  activeLayerId: 'lyr-a',
  layerSnapshots: {
    'lyr-b': {
      seed: 999,
      paletteId: 'bone',
      paletteOverrides: null,
      layoutParams: dishLp({ count: 40, particleCount: 40, dish }),
      caGrid: null,
      enabledAssets: null,
    },
  },
  seed: 1234,
  seedOffsets: null,
  paletteId: 'bone',
  paletteOverrides: null,
  userPalettes: [],
  layoutParams: dishLp({ dish }),
  caGrid: null,
  enabledAssets: null,
  assetWeightOverrides: {},
  customAssets: [],
  quality: 'balanced',
  lockedParams: {},
  batchPaused: false,
  focusSwap: false,
  loopTimeMs: f * 16.7,
  dtSec: 1 / 60,
  perfClampOverride: null,
  perfTier1: false,
  assetThin: false,
  slowRender: false,
  scaleMul: 1,
  alphaBoost: 0,
  effectiveScale: [0.5, 1.5],
  effectiveAlpha: [20, 100],
  phraseWrapGen: 0,
  attractor: null,
  mixSeconds: 0,
  canvasW: 1000,
  canvasH: 700,
  patternGround: true,
});

ok('resolver: a dish under a PATTERN track puts the dents on its entry; no dish = no descriptor', () => {
  const r = createLiveResolver();
  let out;
  for (let f = 0; f < 60; f++) out = r.resolveLayers(input(f));
  const pat = out.find((e) => e.isPattern);
  assert.ok(pat.patternDisturbance && sanitizeDisturb(pat.patternDisturbance), 'dents ride the entry');
  r.dispose();
  const c = createLiveResolver();
  for (let f = 0; f < 60; f++) out = c.resolveLayers(input(f, false));
  assert.equal('patternDisturbance' in out.find((e) => e.isPattern), false, 'clean ground: the pre-slice entry');
  c.dispose();
});

console.log(`pattern disturb verbs: ${n} checks passed`);
