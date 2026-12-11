// pboPool.mjs — a recycling pool for PIXEL_PACK_BUFFER readback buffers, shared by the GPU hosts
// (gpuFluidHost, gpuCultureHost, cultureFluidHost, cultureLifeHost).
//
// A buffer's storage is specified (bufferData) only when the pool hands it out at a size different
// from the one it already holds; a recycled right-sized buffer is reused exactly as it stands.
// Before this pool, each host re-specified its PBO on EVERY acquire, recycled buffers included —
// a fresh allocation per readback per frame (#2801 follow-up, the same family as the fluidSim
// setCulture in-place upload). The bytes read back, their size, and the fence/poll timing are
// unchanged; only the redundant re-allocation is gone. A size change allocates exactly once more.
export function createPboPool(gl) {
  const free = []; // buffers ready for reuse
  const sizes = new Map(); // every live pool buffer -> its allocated byte size
  return {
    /** A buffer holding `bytes` of storage (allocated on first use, re-allocated only on a size change). */
    acquire(bytes, usage) {
      const b = free.pop() || gl.createBuffer();
      if (sizes.get(b) !== bytes) {
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b);
        gl.bufferData(gl.PIXEL_PACK_BUFFER, bytes, usage);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
        sizes.set(b, bytes);
      }
      return b;
    },
    /** Return a buffer to the pool; its storage is kept for the next acquire. */
    release(b) {
      free.push(b);
    },
    /** Delete every buffer the pool ever created, free or still in flight. */
    dispose() {
      for (const b of sizes.keys()) gl.deleteBuffer(b);
      sizes.clear();
      free.length = 0;
    },
  };
}
