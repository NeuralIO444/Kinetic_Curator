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

// ---- frame capture (slice 2) ------------------------------------------

/** A GL call argument after serialization. Captures are plain
 *  JSON-safe data: GL objects become {kind, id} references, typed
 *  arrays become a header + short preview — never the full contents,
 *  so a capture stays small enough to download and diff. */
export type SerializedArg =
  | number
  | string
  | boolean
  | null
  | {
      kind:
        | 'texture'
        | 'buffer'
        | 'program'
        | 'shader'
        | 'framebuffer'
        | 'renderbuffer'
        | 'vertexArray'
        | 'sampler'
        | 'sync'
        | 'object';
      id: number | null;
      label: string;
    }
  | { kind: 'uniformLocation'; program: number | null; name: string }
  | { kind: 'typedarray'; type: string; length: number; byteLength: number; preview: number[] }
  | { kind: 'array'; type: string; length: number; preview: SerializedArg[] }
  | { kind: 'source'; type: string; width: number | null; height: number | null };

/** The state that matters at a draw call, snapshotted from the
 *  capture's shadow state (which mirrors the stream — the capture
 *  never issues GL queries of its own). */
export interface DrawState {
  /** Active program + the shader sources attached to it. */
  program: { id: number; shaders: { type: 'vertex' | 'fragment' | 'other'; source: string }[] } | null;
  /** Non-empty texture units at the draw. */
  textures: { unit: number; target: string; id: number | null; width: number; height: number }[];
  buffers: { target: string; id: number | null; bytes: number }[];
  /** Bound framebuffer id; null = the default framebuffer (canvas). */
  framebuffer: number | null;
  vertexArray: number | null;
  viewport: [number, number, number, number] | null;
  clearColor: [number, number, number, number] | null;
}

export interface CapturedCall {
  i: number;
  /** GL method name, or 'phase' for a host phase marker. */
  name: string;
  args: SerializedArg[];
  /** Host phase this call belongs to (markPhase; default 'frame'). */
  phase: string;
  /** Present on draw* calls only. */
  draw?: DrawState & { mode: string };
}

export interface CapturePhaseSummary {
  name: string;
  calls: number;
  drawCalls: number;
}

export interface CapturedFrame {
  version: 1;
  /** ISO timestamp of the moment the frame finished recording. */
  capturedAt: string;
  canvas: { width: number; height: number } | null;
  calls: CapturedCall[];
  summary: {
    calls: number;
    drawCalls: number;
    triangles: number;
    phases: CapturePhaseSummary[];
  };
  /** True when the call cap stopped the recording early — the stream
   *  is incomplete and says so, never silently truncated. */
  truncated: boolean;
}

// ---- shader helpers (slice 3) ------------------------------------------

export type ShaderKind = 'vertex' | 'fragment' | 'other';

/** One located line of a driver info log. `text` is the source line. */
export interface ShaderErrorEntry {
  line: number;
  column: number | null;
  severity: 'error' | 'warning';
  message: string;
  text: string;
}

/** A compile or link failure, explained. `message` is the plain-language
 *  reading; `rawLog` is the driver's log, unchanged — always attached. */
export interface ShaderError {
  kind: 'compile' | 'link';
  /** The failing shader's display name (link: the shader of the first
   *  declaration the log names, or the one that failed to compile). */
  shader: string | null;
  shaderKind: ShaderKind | null;
  /** The program's display name (link failures only). */
  program: string | null;
  /** The failing source line (1-based), or null when the log names none. */
  line: number | null;
  lineText: string | null;
  message: string;
  entries: ShaderErrorEntry[];
  rawLog: string;
  /** Link failures: every declaration the log names, in either shader. */
  related: { shader: string; shaderKind: ShaderKind; line: number; text: string; identifier: string }[];
}

/** A static warning computed from a shader's source. */
export interface ShaderWarning {
  rule: 'highp-unneeded' | 'sample-in-loop' | 'sample-in-branch' | 'unused-uniform';
  shader: string;
  shaderKind: ShaderKind;
  line: number;
  lineText: string;
  message: string;
}

/** The outcome of a live reload. On failure nothing live changed. */
export interface ReloadResult {
  ok: boolean;
  shader: string | null;
  /** Programs re-linked with the new source. */
  relinked: string[];
  /** Why the reload did not happen (off, unknown shader, compile/link). */
  reason: string | null;
  error: ShaderError | null;
  /** Things the host may need to know after a successful reload (an
   *  attribute location that moved under a cached value, …). */
  notes: string[];
}
