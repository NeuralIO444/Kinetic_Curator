// stbn.selfcheck.mjs — #2795: the spatiotemporal blue-noise mask itself.
//
// The mask is a committed generated artifact (app/tools/stbn/generate.mjs,
// void-and-cluster, fixed seed). This suite holds it to the issue's
// acceptance, in the artifact's own terms:
//   1. the PNG of record and the runtime data module carry the SAME bytes
//   2. each slice's histogram covers 0–255 uniformly (exactly 16 per value —
//      the ±2% band, met exactly by the per-slice rank normalisation)
//   3. each slice's 2D DFT has low energy near DC (blue in space): the
//      low-band fraction is pinned against a white-noise baseline computed
//      here, not against a magic number alone
//   4. a pixel's values across the 32 slices are blue over time (low-band
//      temporal DFT fraction vs the same white baseline), and the TPDF
//      pair the resolve reads (s, s+16) is decorrelated
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import zlib from 'node:zlib';
import { loadStbnBytes, stbnBytes, stbnAtlasBytes, STBN_W, STBN_H, STBN_SLICES } from './stbn.mjs';
import { mulberry32 } from '../../tools/stbn/generate.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

// --- minimal grey8 PNG decoder (all five row filters) ---
function decodePngGray8(buf) {
  assert.equal(buf.readUInt32BE(0), 0x89504e47, 'PNG signature');
  let pos = 8;
  let w = 0;
  let h = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0);
      h = data.readUInt32BE(4);
      assert.equal(data[8], 8, 'bit depth 8');
      assert.equal(data[9], 0, 'greyscale');
    } else if (type === 'IDAT') idat.push(data);
    pos += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const out = new Uint8Array(w * h);
  let prev = new Uint8Array(w);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (w + 1)];
    const row = raw.subarray(y * (w + 1) + 1, (y + 1) * (w + 1));
    const cur = new Uint8Array(w);
    for (let x = 0; x < w; x++) {
      const a = x > 0 ? cur[x - 1] : 0;
      const b = prev[x];
      const c = x > 0 ? prev[x - 1] : 0;
      let v = row[x];
      if (f === 1) v = (v + a) & 0xff;
      else if (f === 2) v = (v + b) & 0xff;
      else if (f === 3) v = (v + ((a + b) >> 1)) & 0xff;
      else if (f === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 0xff;
      } else assert.equal(f, 0, `row filter ${f}`);
      cur[x] = v;
    }
    out.set(cur, y * w);
    prev = cur;
  }
  return { w, h, pixels: out };
}

const bytes = await loadStbnBytes();
const S = STBN_W; // 64
const SLICE = STBN_W * STBN_H;

ok('stbnData.mjs is loaded lazily (no static import in stbn.mjs, #2941)', () => {
  const src = readFileSync(new URL('./stbn.mjs', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
  assert.ok(!/from\s+['"]\.\/stbnData\.mjs['"]/.test(src), 'stbn.mjs must not statically import stbnData.mjs');
  assert.match(src, /import\(\s*['"]\.\/stbnData\.mjs['"]\s*\)/, 'stbn.mjs dynamically imports stbnData.mjs');
  assert.equal(stbnBytes(), bytes, 'stbnBytes() returns cached bytes after loadStbnBytes()');
});

ok('the data module decodes to the full volume', () => {
  assert.equal(bytes.length, SLICE * STBN_SLICES);
});

ok('the PNG of record carries the same bytes as the data module', () => {
  const png = decodePngGray8(readFileSync(new URL('./stbnAtlas.png', import.meta.url)));
  assert.equal(png.w, 512);
  assert.equal(png.h, 256);
  assert.deepEqual(
    png.pixels,
    stbnAtlasBytes(bytes),
    'PNG (atlas order) == data module (volume order), through the layout',
  );
});

ok('each slice covers 0–255 uniformly: exactly 16 of every value (the ±2% band, met exactly)', () => {
  for (let z = 0; z < STBN_SLICES; z++) {
    const hist = new Int32Array(256);
    for (let i = 0; i < SLICE; i++) hist[bytes[z * SLICE + i]]++;
    for (let v = 0; v < 256; v++)
      assert.equal(hist[v], 16, `slice ${z} value ${v}: ${hist[v]} (16 ± 2% admits only 16)`);
  }
});

// Low-band DFT energy fraction. Total power comes from Parseval
// (Σ|V|² = N·Σ|v−mean|²), so only the low band is transformed directly.
function spatialLowFrac(sliceValues) {
  let mean = 0;
  for (let i = 0; i < SLICE; i++) mean += sliceValues[i];
  mean /= SLICE;
  let total = 0;
  for (let i = 0; i < SLICE; i++) total += (sliceValues[i] - mean) ** 2;
  total *= SLICE; // Parseval
  let low = 0;
  for (let fy = 0; fy < S; fy++)
    for (let fx = 0; fx < S; fx++) {
      const wx = Math.min(fx, S - fx);
      const wy = Math.min(fy, S - fy);
      if (wx * wx + wy * wy === 0 || wx * wx + wy * wy > 16) continue;
      let sr = 0;
      let si = 0;
      for (let y = 0; y < S; y++)
        for (let x = 0; x < S; x++) {
          const v = sliceValues[y * S + x] - mean;
          const ang = (-2 * Math.PI * (fx * x + fy * y)) / S;
          sr += v * Math.cos(ang);
          si += v * Math.sin(ang);
        }
      low += sr * sr + si * si;
    }
  return low / total;
}

function temporalLowFrac(seqOf) {
  let totAll = 0;
  let lowAll = 0;
  for (let p = 0; p < SLICE; p++) {
    let mean = 0;
    const seq = new Float64Array(STBN_SLICES);
    for (let z = 0; z < STBN_SLICES; z++) {
      seq[z] = seqOf(z, p);
      mean += seq[z];
    }
    mean /= STBN_SLICES;
    let tot = 0;
    for (let z = 0; z < STBN_SLICES; z++) tot += (seq[z] - mean) ** 2;
    tot *= STBN_SLICES;
    let low = 0;
    for (const f of [1, 2, 3, STBN_SLICES - 3, STBN_SLICES - 2, STBN_SLICES - 1]) {
      let sr = 0;
      let si = 0;
      for (let z = 0; z < STBN_SLICES; z++) {
        const ang = (-2 * Math.PI * f * z) / STBN_SLICES;
        sr += (seq[z] - mean) * Math.cos(ang);
        si += (seq[z] - mean) * Math.sin(ang);
      }
      low += sr * sr + si * si;
    }
    totAll += tot;
    lowAll += low;
  }
  return lowAll / totAll;
}

// White-noise baselines, same sizes, seeded — the fractions blue must beat.
const rand = mulberry32(0x9e3779b9);
const whiteSlice = new Float64Array(SLICE);
for (let i = 0; i < SLICE; i++) whiteSlice[i] = rand() * 255;
const whiteSpatial = spatialLowFrac(whiteSlice);
const whiteVol = new Uint8Array(SLICE * STBN_SLICES);
for (let i = 0; i < whiteVol.length; i++) whiteVol[i] = (rand() * 256) | 0;
const whiteTemporal = temporalLowFrac((z, p) => whiteVol[z * SLICE + p]);

ok('each slice is blue in space: low-band DFT fraction far under white noise', () => {
  assert.ok(whiteSpatial > 0.008 && whiteSpatial < 0.02, `baseline sanity (white ${whiteSpatial.toFixed(4)})`);
  for (let z = 0; z < STBN_SLICES; z++) {
    const frac = spatialLowFrac(bytes.subarray(z * SLICE, (z + 1) * SLICE));
    assert.ok(frac < 0.002, `slice ${z}: ${frac.toExponential(2)} under the 2e-3 cap`);
    assert.ok(frac < whiteSpatial * 0.15, `slice ${z}: ${frac.toExponential(2)} vs white ${whiteSpatial.toFixed(4)}`);
  }
});

ok('a pixel across the 32 slices is blue over time', () => {
  const frac = temporalLowFrac((z, p) => bytes[z * SLICE + p]);
  assert.ok(frac < 0.05, `temporal low-band fraction ${frac.toFixed(4)} under the 0.05 cap`);
  assert.ok(frac < whiteTemporal * 0.3, `temporal ${frac.toFixed(4)} vs white ${whiteTemporal.toFixed(4)}`);
});

ok('the TPDF pair (s, s+16) is decorrelated; adjacent slices anti-correlate', () => {
  const corr = (lag) => {
    let sxy = 0;
    let sxx = 0;
    let syy = 0;
    for (let z = 0; z < STBN_SLICES; z++) {
      const z2 = (z + lag) % STBN_SLICES;
      for (let i = 0; i < SLICE; i++) {
        const a = bytes[z * SLICE + i] - 127.5;
        const b = bytes[z2 * SLICE + i] - 127.5;
        sxy += a * b;
        sxx += a * a;
        syy += b * b;
      }
    }
    return sxy / Math.sqrt(sxx * syy);
  };
  assert.ok(Math.abs(corr(16)) < 0.05, `lag-16 correlation ${corr(16).toFixed(3)}`);
  assert.ok(corr(1) < -0.3, `lag-1 correlation ${corr(1).toFixed(3)} (temporal blue = neighbours repel)`);
});

console.log(`stbn.selfcheck: ${n} checks passed`);
