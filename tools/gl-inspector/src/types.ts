// types.ts — shared shapes for gl-inspector.
//
// The suite is framework-agnostic: everything here is plain data. Hosts
// (a game engine, a creative-coding sketch, the KC-1 stage) hand us a
// WebGL context and read plain snapshots back.

/** A WebGL1 or WebGL2 rendering context. WebGPU support is an adapter
 *  stub in this slice (see hook.ts) — the stats/resource shapes are
 *  designed to carry it when the adapter lands. */
export type GL = WebGLRenderingContext | WebGL2RenderingContext;

/** One frame's measured costs. Any field can be null: an unavailable
 *  measurement is ABSENT, never faked as zero. */
export interface FrameSample {
  /** Milliseconds between this frame's begin and the previous begin
   *  (the rAF gap — what the viewer actually experiences). */
  frameMs: number;
  /** Milliseconds of JS time inside beginFrame..endFrame (the host's
   *  own render submission cost). */
  cpuMs: number;
  /** Milliseconds the GPU spent on the frame's bracketed work, from
   *  EXT_disjoint_timer_query_webgl2. Null when the extension is
   *  missing, the result is not ready yet, or the timer was disjoint
   *  (clock unreliable — the sample is discarded, per spec). */
  gpuMs: number | null;
  drawCalls: number;
  triangles: number;
  textureBinds: number;
}

/** Rolling statistics over the recent frame window. */
export interface FrameStats {
  fps: number;
  frameMs: { p50: number; p95: number; max: number };
  cpuMs: { p50: number; p95: number };
  gpuMs: { p50: number; p95: number } | null;
  drawCalls: number;
  triangles: number;
  textureBinds: number;
  samples: number;
}

export interface TextureInfo {
  id: number;
  width: number;
  height: number;
  /** Estimated bytes on the GPU (w*h*bytesPerPixel, mip chain counted
   *  at ~1.33x when generateMipmap was seen). An estimate, labeled as
   *  such everywhere it is shown. */
  bytesEstimate: number;
}

export interface BufferInfo {
  id: number;
  bytes: number;
}

export interface ProgramInfo {
  id: number;
  /** Vertex + fragment source lengths; the sources themselves are
   *  captured by the frame-capture slice, not retained here. */
  shaderBytes: number;
}

export interface ResourceTotals {
  textures: number;
  buffers: number;
  programs: number;
  /** Sum of texture + buffer estimates, in bytes. */
  gpuMemoryEstimateBytes: number;
}
