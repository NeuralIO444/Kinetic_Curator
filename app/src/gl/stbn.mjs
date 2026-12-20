/**
 * stbn.mjs — the spatiotemporal blue-noise mask (#2795), runtime side.
 *
 * The mask itself is generated ONCE by app/tools/stbn/generate.mjs
 * (void-and-cluster, fixed seed) and committed twice: as the atlas of
 * record (gl/stbnAtlas.png, 512×256 grey8, slices in an 8×4 grid) and as
 * the raw bytes in gl/stbnData.mjs, which is what this module decodes and
 * the renderer uploads. gl/stbn.selfcheck.mjs holds the two byte-equal
 * and pins the mask's spectra, so neither can drift.
 *
 * Layout: volume order is slice-major (slice s at bytes [s·4096, (s+1)·4096),
 * row-major within a slice). The texture is uploaded in ATLAS order —
 * slice s occupies the 64×64 cell at ((s mod 8)·64, ⌊s/8⌋·64) — and the
 * resolve reads it with texelFetch (resolveFs.mjs stbnTap).
 */
import { STBN_DATA_B64 } from './stbnData.mjs';

export const STBN_W = 64;
export const STBN_H = 64;
export const STBN_SLICES = 32;
export const STBN_ATLAS_COLS = 8;
export const STBN_ATLAS_W = STBN_W * STBN_ATLAS_COLS; // 512
export const STBN_ATLAS_H = STBN_H * (STBN_SLICES / STBN_ATLAS_COLS); // 256

let cached = null;

/** The mask bytes in volume order (slice-major). Decoded once, then cached. */
export function stbnBytes() {
  if (cached) return cached;
  const b64 = STBN_DATA_B64;
  let bin;
  if (typeof atob === 'function') {
    bin = atob(b64);
  } else {
    bin = Buffer.from(b64, 'base64').toString('binary');
  }
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  cached = out;
  return out;
}

/** Volume-order bytes → atlas-order bytes (the texture / PNG layout). */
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

/**
 * Upload the mask as an R8 texture: NEAREST (the resolve texelFetches, so
 * filtering never applies), CLAMP_TO_EDGE. One texture per renderer,
 * created at init beside the resolve program (renderer.mjs).
 */
export function createStbnTexture(gl) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.R8,
    STBN_ATLAS_W,
    STBN_ATLAS_H,
    0,
    gl.RED,
    gl.UNSIGNED_BYTE,
    stbnAtlasBytes(stbnBytes()),
  );
  gl.bindTexture(gl.TEXTURE_2D, null);
  return tex;
}
