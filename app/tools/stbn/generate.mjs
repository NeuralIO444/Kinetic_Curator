#!/usr/bin/env node
/**
 * generate.mjs — the STBN mask generator (#2795).
 *
 * Builds the scalar spatiotemporal blue-noise mask the resolve dithers with
 * (gl/stbn.mjs): 64×64 px × 32 slices, R8, generated ONCE with a fixed seed
 * and committed — no runtime bake (the #1079 lesson), no third-party mask
 * file, so no licence question.
 *
 * Method: void-and-cluster (Ulichney; the method family of Wolfe, Morrical,
 * Akenine-Möller & Ramamoorthi, "Spatiotemporal Blue Noise Masks", EGSR
 * 2022). A binary pattern at 50% density is brought to equilibrium by
 * cluster→void swaps that strictly decrease the pair energy, then ranked:
 * phase 2 removes the tightest cluster one at a time (those voxels take the
 * low ranks, loosest last), phase 3 re-adds at the largest void one at a
 * time (the high ranks). Every threshold of the resulting rank field is
 * therefore a blue-noise point set. The volume is then rank-normalised PER
 * SLICE (each slice's 4096 ranks become 0..4095, byte = rank >> 4), so
 * every slice carries each byte value exactly 16 times.
 *
 * The energy kernel is Wolfe et al.'s Gaussian factored separably — a
 * spatial term within the slice (σ 1.5) plus a temporal term within the
 * pixel's column (σ 1.3, weight λ 2) — instead of one isotropic 3D
 * Gaussian. Measured on this volume (seed 0x2795, DFT low-band energy
 * fraction, white noise = 1.2e-2 spatial / 1.9e-1 temporal): the isotropic
 * kernel (σ 1.5 in all axes) gave spatial ≈ 5e-3 and temporal ≈ 1.5e-1 —
 * barely bluer than white in time, because a 3D ball's cross-sections are
 * not themselves blue in either plane. The factored kernel gives spatial
 * ≈ 2e-5 (worst slice 3e-5) and temporal ≈ 7e-3, with lag-1 slice
 * correlation −0.57 and lag-16 ≈ 0.00 (the TPDF pair s / s+16 the resolve
 * reads is decorrelated). gl/stbn.selfcheck.mjs pins all of these.
 *
 * Outputs (paths relative to this file):
 *   ../../src/gl/stbnAtlas.png — the atlas of record: 512×256 grey8 PNG,
 *     slices in an 8×4 grid of 64×64 cells.
 *   ../../src/gl/stbnData.mjs — the same values as base64 raw bytes in
 *     volume order (slice-major), the module the runtime uploads from.
 * The selfcheck decodes the PNG and holds it byte-equal to the data
 * module, so the two can never drift.
 *
 * Usage: node app/tools/stbn/generate.mjs   (deterministic; ~10 s)
 */
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

export const STBN_W = 64;
export const STBN_H = 64;
export const STBN_SLICES = 32;
export const STBN_SEED = 0x2795;
export const STBN_ATLAS_COLS = 8;
export const STBN_ATLAS_W = STBN_W * STBN_ATLAS_COLS; // 512
export const STBN_ATLAS_H = STBN_H * (STBN_SLICES / STBN_ATLAS_COLS); // 256

const N = STBN_W * STBN_H * STBN_SLICES;
const SIGMA_S = 1.5; // spatial Gaussian σ (within a slice)
const SIGMA_T = 1.3; // temporal Gaussian σ (within a column)
const LAMBDA_T = 2.0; // temporal term weight

/** Deterministic PRNG (mulberry32) — same seed, same mask, everywhere. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Void-and-cluster ranks for the whole volume: a permutation of 0..N-1.
 * Pure function of the seed.
 */
export function generateStbnRanks(seed = STBN_SEED) {
  const rand = mulberry32(seed);
  // Kernel offsets [dx, dy, dz, w]: spatial plane (dz = 0) + temporal line
  // (dx = dy = 0) + the self term. Toroidal in all three axes.
  const offs = [];
  const RS = Math.ceil(3 * SIGMA_S);
  for (let dy = -RS; dy <= RS; dy++)
    for (let dx = -RS; dx <= RS; dx++) {
      if (dx === 0 && dy === 0) continue;
      const w = Math.exp(-(dx * dx + dy * dy) / (2 * SIGMA_S * SIGMA_S));
      if (w > 1e-4) offs.push(dx, dy, 0, w);
    }
  const RT = Math.ceil(3 * SIGMA_T);
  for (let dz = -RT; dz <= RT; dz++) {
    if (dz === 0) continue;
    const w = LAMBDA_T * Math.exp(-(dz * dz) / (2 * SIGMA_T * SIGMA_T));
    if (w > 1e-4) offs.push(0, 0, dz, w);
  }
  offs.push(0, 0, 0, 1);

  // Initial binary pattern: exactly N/2 ones, seeded shuffle.
  const B = new Uint8Array(N);
  {
    const idx = new Int32Array(N);
    for (let i = 0; i < N; i++) idx[i] = i;
    for (let i = N - 1; i > 0; i--) {
      const j = (rand() * (i + 1)) | 0;
      const t = idx[i];
      idx[i] = idx[j];
      idx[j] = t;
    }
    for (let i = 0; i < N / 2; i++) B[idx[i]] = 1;
  }
  const nOnes = N / 2;

  // Energy field E = kernel * B, maintained incrementally.
  const E = new Float32Array(N);
  const splat = (v, sign, mark) => {
    const x = v & 63;
    const y = (v >> 6) & 63;
    const z = v >> 12;
    for (let o = 0; o < offs.length; o += 4) {
      const nx = (x + offs[o] + 64) & 63;
      const ny = (y + offs[o + 1] + 64) & 63;
      const nz = (z + offs[o + 2] + 32) & 31;
      const nv = (nz << 12) | (ny << 6) | nx;
      E[nv] += sign * offs[o + 3];
      if (mark) mark[(nv / BS) | 0] = 1;
    }
  };
  for (let v = 0; v < N; v++) if (B[v]) splat(v, 1, null);

  // Block aggregates so argmin/argmax stay exact without a full scan.
  const BS = 256;
  const NB = N / BS;
  const blockMaxOne = new Float32Array(NB);
  const blockMinZero = new Float32Array(NB);
  const dirty = new Uint8Array(NB);
  const recomputeBlock = (b) => {
    let mx = -Infinity;
    let mn = Infinity;
    const s = b * BS;
    for (let v = s; v < s + BS; v++) {
      if (B[v]) {
        if (E[v] > mx) mx = E[v];
      } else if (E[v] < mn) mn = E[v];
    }
    blockMaxOne[b] = mx;
    blockMinZero[b] = mn;
    dirty[b] = 0;
  };
  for (let b = 0; b < NB; b++) recomputeBlock(b);
  const flush = () => {
    for (let b = 0; b < NB; b++) if (dirty[b]) recomputeBlock(b);
  };
  const argmaxOne = () => {
    flush();
    let best = -Infinity;
    let bv = -1;
    for (let b = 0; b < NB; b++) {
      if (blockMaxOne[b] <= best) continue;
      const s = b * BS;
      for (let v = s; v < s + BS; v++) if (B[v] && E[v] > best) ((best = E[v]), (bv = v));
    }
    return bv;
  };
  const argminZero = () => {
    flush();
    let best = Infinity;
    let bv = -1;
    for (let b = 0; b < NB; b++) {
      if (blockMinZero[b] >= best) continue;
      const s = b * BS;
      for (let v = s; v < s + BS; v++) if (!B[v] && E[v] < best) ((best = E[v]), (bv = v));
    }
    return bv;
  };
  const flip = (v, on) => {
    B[v] = on ? 1 : 0;
    splat(v, on ? 1 : -1, dirty);
    dirty[(v / BS) | 0] = 1;
  };

  // Phase 1 — swap equilibrium. Removing cluster c changes the pair energy
  // by −(2·E[c] − 1); adding at void v (measured in the c-less pattern) by
  // +(2·E[v] + 1). Swap only on strict improvement: E[v] < E[c] − 1.
  for (;;) {
    const c = argmaxOne();
    if (c < 0) break;
    const Ec = E[c];
    flip(c, 0);
    const v = argminZero();
    if (v < 0 || E[v] >= Ec - 1 - 1e-9) {
      flip(c, 1);
      break;
    }
    flip(v, 1);
  }

  // Phase 2 — remove tightest clusters: the equilibrium pattern's ones take
  // ranks [0, nOnes), the last removed (loosest) taking rank 0.
  const ranks = new Int32Array(N).fill(-1);
  const Beq = Uint8Array.from(B);
  const Eeq = Float32Array.from(E);
  let remaining = nOnes;
  while (remaining > 0) {
    const c = argmaxOne();
    flip(c, 0);
    ranks[c] = --remaining;
  }
  // Phase 3 — from the equilibrium pattern again, add at the largest voids:
  // ranks [nOnes, N) in the order the voids fill.
  B.set(Beq);
  E.set(Eeq);
  for (let b = 0; b < NB; b++) recomputeBlock(b);
  let rank = nOnes;
  let zeros = N - nOnes;
  while (zeros > 0) {
    const v = argminZero();
    flip(v, 1);
    ranks[v] = rank++;
    zeros--;
  }
  return ranks;
}

/** Ranks → bytes: per-slice rank normalisation, byte = sliceRank >> 4. */
export function stbnBytesFromRanks(ranks) {
  const out = new Uint8Array(N);
  const order = new Int32Array(STBN_W * STBN_H);
  for (let z = 0; z < STBN_SLICES; z++) {
    const base = z * STBN_W * STBN_H;
    for (let i = 0; i < order.length; i++) order[i] = i;
    order.sort((a, b) => ranks[base + a] - ranks[base + b]);
    for (let pos = 0; pos < order.length; pos++) out[base + order[pos]] = pos >> 4;
  }
  return out;
}

export function generateStbnBytes(seed = STBN_SEED) {
  return stbnBytesFromRanks(generateStbnRanks(seed));
}

/** Volume-order bytes → atlas-order bytes (the PNG / texture layout). */
export function stbnAtlasBytes(volumeBytes) {
  const out = new Uint8Array(STBN_ATLAS_W * STBN_ATLAS_H);
  for (let s = 0; s < STBN_SLICES; s++) {
    const cx = (s % STBN_ATLAS_COLS) * STBN_W;
    const cy = Math.floor(s / STBN_ATLAS_COLS) * STBN_H;
    for (let y = 0; y < STBN_H; y++)
      for (let x = 0; x < STBN_W; x++)
        out[(cy + y) * STBN_ATLAS_W + cx + x] = volumeBytes[s * STBN_W * STBN_H + y * STBN_W + x];
  }
  return out;
}

// --- minimal grey8 PNG encoder (filter 0 rows, zlib deflate) ---
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
export function encodePngGray8(w, h, pixels) {
  const raw = Buffer.alloc(h * (w + 1));
  for (let y = 0; y < h; y++) {
    raw[y * (w + 1)] = 0;
    Buffer.from(pixels.buffer, pixels.byteOffset + y * w, w).copy(raw, y * (w + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 0; // colour type 0 = greyscale
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function dataModuleSource(bytes) {
  const b64 = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  const lines = [];
  for (let i = 0; i < b64.length; i += 120) lines.push(`  '${b64.slice(i, i + 120)}'`);
  return `// GENERATED by app/tools/stbn/generate.mjs (#2795) — do not edit by hand.
// The STBN mask: ${STBN_W}×${STBN_H}×${STBN_SLICES} R8 in volume order (slice-major),
// base64 of the raw bytes. Regenerate: node app/tools/stbn/generate.mjs
// gl/stbn.selfcheck.mjs holds these bytes equal to gl/stbnAtlas.png.
export const STBN_DATA_B64 = [
${lines.join(',\n')},
].join('');
`;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const bytes = generateStbnBytes();
  const png = encodePngGray8(STBN_ATLAS_W, STBN_ATLAS_H, stbnAtlasBytes(bytes));
  const pngPath = path.join(here, '../../src/gl/stbnAtlas.png');
  const dataPath = path.join(here, '../../src/gl/stbnData.mjs');
  writeFileSync(pngPath, png);
  writeFileSync(dataPath, dataModuleSource(bytes));
  console.log(
    `stbn: wrote ${pngPath} (${png.length} bytes) and ${dataPath} (${bytes.length} mask bytes, seed 0x${STBN_SEED.toString(16)})`,
  );
}
