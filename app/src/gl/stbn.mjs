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
 * #2941: gl/stbnData.mjs (~180 KB base64) is loaded lazily via dynamic import()
 * so it splits into its own chunk and never blocks the first-frame download.
 * createStbnTexture() uploads a neutral mid-grey placeholder synchronously and
 * swaps in the real blue-noise atlas as soon as the chunk resolves.
 *
 * Layout: volume order is slice-major (slice s at bytes [s·4096, (s+1)·4096),
 * row-major within a slice). The texture is uploaded in ATLAS order —
 * slice s occupies the 64×64 cell at ((s mod 8)·64, ⌊s/8⌋·64) — and the
 * resolve reads it with texelFetch (resolveFs.mjs stbnTap).
 */

export const STBN_W = 64;
export const STBN_H = 64;
export const STBN_SLICES = 32;
export const STBN_ATLAS_COLS = 8;
export const STBN_ATLAS_W = STBN_W * STBN_ATLAS_COLS; // 512
export const STBN_ATLAS_H = STBN_H * (STBN_SLICES / STBN_ATLAS_COLS); // 256

let cached = null;
let inflight = null;

function decodeB64(b64) {
  let bin;
  if (typeof atob === 'function') {
    bin = atob(b64);
  } else {
    bin = Buffer.from(b64, 'base64').toString('binary');
  }
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Lazily load and decode the mask bytes in volume order (slice-major).
 * Cached after first load; concurrent callers share one in-flight promise.
 */
export function loadStbnBytes() {
  if (cached) return Promise.resolve(cached);
  if (!inflight) {
    inflight = import('./stbnData.mjs')
      .then(({ STBN_DATA_B64 }) => {
        cached = decodeB64(STBN_DATA_B64);
        return cached;
      })
      .catch((err) => {
        inflight = null;
        throw err;
      });
  }
  return inflight;
}

/** Synchronous accessor once loaded (null before loadStbnBytes() resolves). */
export function stbnBytes() {
  return cached;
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
 *
 * If the STBN chunk is already cached, uploads the real atlas synchronously.
 * Otherwise uploads a neutral mid-grey placeholder (128) immediately and
 * replaces it via texSubImage2D once loadStbnBytes() resolves.
 */
export function createStbnTexture(gl) {
  const tex = gl.createTexture();
  const initial = cached ? stbnAtlasBytes(cached) : new Uint8Array(STBN_ATLAS_W * STBN_ATLAS_H).fill(128);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, STBN_ATLAS_W, STBN_ATLAS_H, 0, gl.RED, gl.UNSIGNED_BYTE, initial);
  gl.bindTexture(gl.TEXTURE_2D, null);

  if (!cached) {
    loadStbnBytes()
      .then((bytes) => {
        if (typeof gl.isContextLost === 'function' && gl.isContextLost()) return;
        if (typeof gl.isTexture === 'function' && !gl.isTexture(tex)) return;
        const atlas = stbnAtlasBytes(bytes);
        const prev = typeof gl.getParameter === 'function' ? gl.getParameter(gl.TEXTURE_BINDING_2D) : null;
        gl.bindTexture(gl.TEXTURE_2D, tex);
        try {
          gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, STBN_ATLAS_W, STBN_ATLAS_H, gl.RED, gl.UNSIGNED_BYTE, atlas);
        } finally {
          gl.bindTexture(gl.TEXTURE_2D, prev);
        }
      })
      .catch(() => {
        // Keep neutral placeholder if chunk load fails (offline/context loss)
      });
  }
  return tex;
}
