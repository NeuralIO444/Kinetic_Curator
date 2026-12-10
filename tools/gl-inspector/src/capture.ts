// capture.ts — frame capture (slice 2 of the suite).
//
// Spector-style, scoped to one frame: arm the capture and the NEXT
// full frame's command stream is recorded — every state/draw call the
// host makes, with JSON-safe serialized arguments, plus a snapshot of
// the state that matters at each draw call (active program and its
// shader sources, bound textures/buffers, framebuffer, viewport).
// The result is plain data: render it in the overlay, download it as
// JSON from the demo, or assert against it in the package selfcheck.
//
// Design rules, same as the hook's:
//   - IDLE MEANS QUIET: while no capture is recording, nothing is
//     recorded — the wrappers only keep the shadow state current
//     (the same bind bookkeeping the foundation hook already does),
//     so a capture armed later still snapshots the true state.
//   - THE CAPTURE NEVER QUERIES: state snapshots come from a shadow
//     state the capture maintains out of the stream itself. Issuing
//     getParameter-style queries mid-frame would change the very
//     stream being recorded (and cost real time).
//   - HONEST ABOUT LOSS: recording stops at a call cap and the frame
//     is flagged `truncated` — a partial stream never poses as whole.
//   - SHADER SOURCES are retained per shader (from shaderSource) so a
//     draw snapshot can name the exact code that ran. They are the
//     only bulky payload in a capture, and they are the point of one.
//
// Scope of the recorded surface: the state-changing + draw + resource
// calls of WebGL1/2. Pure getters are excluded — they do not change
// the frame — except getUniformLocation, whose result flows into the
// uniform calls that follow it (locations are serialized with the
// program id and uniform name they were minted for).

import { trianglesFor } from './hook.js';
import type { ResourceTracker } from './resources.js';
import type { CapturedCall, CapturedFrame, DrawState, GL, SerializedArg } from './types.js';

/** State/draw/resource entry points the capture records. Uniform
 *  setters are generated below (too many spellings to hand-list
 *  without a typo). */
const RECORDED_CALLS: string[] = [
  // resources
  'createBuffer', 'deleteBuffer', 'bindBuffer', 'bufferData', 'bufferSubData',
  'bindBufferBase', 'bindBufferRange', 'copyBufferSubData',
  'createTexture', 'deleteTexture', 'bindTexture', 'activeTexture',
  'texImage2D', 'texImage3D', 'texSubImage2D', 'texSubImage3D',
  'texStorage2D', 'texStorage3D', 'copyTexImage2D', 'copyTexSubImage2D',
  'compressedTexImage2D', 'compressedTexImage3D', 'compressedTexSubImage2D', 'compressedTexSubImage3D',
  'texParameteri', 'texParameterf', 'generateMipmap',
  'createProgram', 'deleteProgram', 'attachShader', 'detachShader',
  'shaderSource', 'compileShader', 'linkProgram', 'useProgram', 'createShader', 'deleteShader',
  'bindAttribLocation', 'uniformBlockBinding',
  'createFramebuffer', 'deleteFramebuffer', 'bindFramebuffer',
  'framebufferTexture2D', 'framebufferTextureLayer', 'framebufferRenderbuffer',
  'createRenderbuffer', 'deleteRenderbuffer', 'bindRenderbuffer',
  'renderbufferStorage', 'renderbufferStorageMultisample',
  'createVertexArray', 'deleteVertexArray', 'bindVertexArray',
  'createSampler', 'deleteSampler', 'bindSampler', 'samplerParameteri', 'samplerParameterf',
  'createTransformFeedback', 'deleteTransformFeedback', 'bindTransformFeedback',
  'beginTransformFeedback', 'endTransformFeedback',
  'createQuery', 'deleteQuery', 'beginQuery', 'endQuery',
  'fenceSync',
  // vertex state
  'enableVertexAttribArray', 'disableVertexAttribArray',
  'vertexAttribPointer', 'vertexAttribIPointer', 'vertexAttribLPointer', 'vertexAttribDivisor',
  // fixed state
  'viewport', 'scissor', 'clearColor', 'clearDepth', 'clearStencil',
  'clear', 'clearBufferfv', 'clearBufferiv', 'clearBufferuiv', 'clearBufferfi',
  'enable', 'disable', 'blendFunc', 'blendFuncSeparate', 'blendEquation', 'blendEquationSeparate',
  'blendColor', 'depthFunc', 'depthMask', 'depthRange',
  'stencilFunc', 'stencilFuncSeparate', 'stencilOp', 'stencilOpSeparate', 'stencilMask', 'stencilMaskSeparate',
  'colorMask', 'cullFace', 'frontFace', 'lineWidth', 'polygonOffset', 'sampleCoverage', 'hint',
  'pixelStorei',
  // draws + frame-level ops
  'drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced',
  'drawArraysInstancedANGLE', 'drawElementsInstancedANGLE', 'drawRangeElements', 'drawBuffers',
  'blitFramebuffer', 'invalidateFramebuffer', 'invalidateSubFramebuffer', 'readBuffer', 'readPixels',
  'flush', 'finish',
];
// uniform1f, uniform2fv, uniformMatrix4fv, uniform1ui, … — the full
// setter family, spelled by pattern instead of by hand.
for (const n of [1, 2, 3, 4]) {
  for (const suffix of ['f', 'i', 'ui']) RECORDED_CALLS.push(`uniform${n}${suffix}`, `uniform${n}${suffix}v`);
  RECORDED_CALLS.push(`uniformMatrix${n}fv`);
}
RECORDED_CALLS.push('uniformMatrix3x2fv', 'uniformMatrix4x2fv', 'uniformMatrix2x3fv', 'uniformMatrix4x3fv', 'uniformMatrix2x4fv', 'uniformMatrix3x4fv');
// vertexAttrib*fv constant-attribute setters.
for (const n of [1, 2, 3, 4]) RECORDED_CALLS.push(`vertexAttrib${n}f`, `vertexAttrib${n}fv`);

const DRAW_CALLS = new Set([
  'drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced',
  'drawArraysInstancedANGLE', 'drawElementsInstancedANGLE', 'drawRangeElements',
]);

type ObjectKind = 'texture' | 'buffer' | 'program' | 'shader' | 'framebuffer' | 'renderbuffer' | 'vertexArray' | 'sampler' | 'sync';

/** Which resource kind a create* call mints (for arg serialization). */
const CREATE_KIND: Record<string, ObjectKind> = {
  createTexture: 'texture',
  createBuffer: 'buffer',
  createProgram: 'program',
  createShader: 'shader',
  createFramebuffer: 'framebuffer',
  createRenderbuffer: 'renderbuffer',
  createVertexArray: 'vertexArray',
  createSampler: 'sampler',
  fenceSync: 'sync',
};

const TYPED_ARRAY_PREVIEW = 8;
const ARRAY_PREVIEW = 8;

interface ShaderRecord {
  id: number;
  type: number;
  source: string;
}

export interface CaptureOptions {
  /** Recording stops after this many calls (frame flagged truncated). */
  maxCalls?: number;
}

export class FrameCapture {
  private originals = new Map<string, Function>();
  /** Capture-local ids for the object kinds the resource tracker does
   *  not census (shaders, framebuffers, renderbuffers, VAOs, …). */
  private objectKinds = new WeakMap<object, ObjectKind>();
  private objectIds = new WeakMap<object, number>();
  private nextLocalId = 1;
  private locations = new WeakMap<object, { program: WebGLProgram | null; name: string }>();
  private enumNames = new Map<number, string>();

  // ---- shader bookkeeping (sources are the capture's payload) ------
  private shaders = new Map<WebGLShader, ShaderRecord>();
  private programShaders = new Map<WebGLProgram, WebGLShader[]>();

  // ---- shadow state (mirrors the stream; never queried) ------------
  private currentProgram: WebGLProgram | null = null;
  private activeUnit = 0;
  private boundTextures = new Map<number, { target: number; tex: WebGLTexture | null }>();
  private boundBuffers = new Map<number, WebGLBuffer | null>();
  private boundFramebuffer: WebGLFramebuffer | null = null;
  private boundVertexArray: WebGLVertexArrayObject | null = null;
  private viewport: [number, number, number, number] | null = null;
  private clearColor: [number, number, number, number] | null = null;

  // ---- recording state ----------------------------------------------
  private armed = false;
  private recording = false;
  private calls: CapturedCall[] = [];
  private phase = 'frame';
  private drawCalls = 0;
  private triangles = 0;
  private truncated = false;
  private last: CapturedFrame | null = null;
  private maxCalls: number;

  constructor(
    private gl: GL,
    private tracker: ResourceTracker,
    opts: CaptureOptions = {},
  ) {
    this.maxCalls = opts.maxCalls ?? 100_000;
    // Reverse map of the context's own constants, for naming draw
    // modes and texture targets in snapshots (TRIANGLES, TEXTURE_2D…).
    // for..in on purpose: a real context carries its constants on the
    // prototype, not as own properties — Object.keys would miss them
    // (the headless demo smoke caught exactly that).
    for (const key in gl) {
      const v = (gl as any)[key];
      if (typeof v === 'number' && /^[A-Z][A-Z0-9_]*$/.test(key) && !this.enumNames.has(v)) {
        this.enumNames.set(v, key);
      }
    }
    this.install();
  }

  // ---- public control -------------------------------------------------

  /** Record the NEXT full frame (from its beginFrame to its endFrame). */
  requestCapture(): void {
    this.armed = true;
  }

  get capturing(): boolean {
    return this.recording;
  }

  /** The most recently finished capture, or null if none has run. */
  lastCapture(): CapturedFrame | null {
    return this.last;
  }

  /** Host phase marker: subsequent calls are grouped under `name` in
   *  the capture's summary (KC marks its sim / render / FX stages
   *  this way). Markers outside a recording are ignored. */
  markPhase(name: string): void {
    if (!this.recording) return;
    this.phase = name;
    this.push({ i: this.calls.length, name: 'phase', args: [name], phase: name });
  }

  /** Called by the inspector at its own frame boundaries. */
  beginFrame(): void {
    if (!this.armed || this.recording) return;
    this.recording = true;
    this.calls = [];
    this.phase = 'frame';
    this.drawCalls = 0;
    this.triangles = 0;
    this.truncated = false;
  }

  endFrame(): void {
    if (!this.recording) return;
    this.recording = false;
    this.armed = false;
    const phases: CapturedFrame['summary']['phases'] = [];
    for (const c of this.calls) {
      let p = phases.find((x) => x.name === c.phase);
      if (!p) {
        p = { name: c.phase, calls: 0, drawCalls: 0 };
        phases.push(p);
      }
      p.calls++;
      if (c.draw) p.drawCalls++;
    }
    const cv: any = (this.gl as any).canvas;
    this.last = {
      version: 1,
      capturedAt: new Date().toISOString(),
      canvas: cv && typeof cv.width === 'number' ? { width: cv.width, height: cv.height } : null,
      calls: this.calls,
      summary: { calls: this.calls.length, drawCalls: this.drawCalls, triangles: this.triangles, phases },
      truncated: this.truncated,
    };
    this.calls = [];
  }

  dispose(): void {
    for (const [name, orig] of this.originals) (this.gl as any)[name] = orig;
    this.originals.clear();
  }

  // ---- installation ----------------------------------------------------

  private install(): void {
    for (const name of RECORDED_CALLS) this.patch(name);
    this.patchUniformLocation();
  }

  private patch(name: string): void {
    const orig = (this.gl as any)[name];
    if (typeof orig !== 'function') return;
    if (this.originals.has(name)) return;
    this.originals.set(name, orig);
    const bound = orig.bind(this.gl);
    const self = this;
    (this.gl as any)[name] = function (...args: any[]) {
      const result = bound(...args);
      const kind = CREATE_KIND[name];
      if (kind && result && typeof result === 'object') self.registerObject(result, kind);
      if (name === 'createShader' && result) {
        self.shaders.set(result, { id: self.localId(result), type: args[0], source: '' });
      }
      // Shadow state tracks EVERY call, recording or not — a capture
      // armed mid-session must snapshot the program/textures/buffers
      // bound during setup, not only binds inside the captured frame.
      self.updateShadow(name, args);
      if (self.recording) self.record(name, args);
      return result;
    };
  }

  /** getUniformLocation is the one getter recorded: its result is an
   *  argument to every uniform call that follows. */
  private patchUniformLocation(): void {
    const name = 'getUniformLocation';
    const orig = (this.gl as any)[name];
    if (typeof orig !== 'function') return;
    this.originals.set(name, orig);
    const bound = orig.bind(this.gl);
    const self = this;
    (this.gl as any)[name] = function (...args: any[]) {
      const result = bound(...args);
      if (result && typeof result === 'object') {
        self.locations.set(result, { program: args[0] ?? null, name: String(args[1] ?? '') });
      }
      if (self.recording) self.record(name, args);
      return result;
    };
  }

  private registerObject(obj: object, kind: ObjectKind): void {
    this.objectKinds.set(obj, kind);
    if (!this.objectIds.has(obj)) this.objectIds.set(obj, this.nextLocalId++);
  }

  private localId(obj: object): number {
    let id = this.objectIds.get(obj);
    if (id === undefined) {
      id = this.nextLocalId++;
      this.objectIds.set(obj, id);
    }
    return id;
  }

  // ---- recording ---------------------------------------------------------

  private push(call: CapturedCall): void {
    if (this.calls.length >= this.maxCalls) {
      this.truncated = true;
      return;
    }
    this.calls.push(call);
  }

  private record(name: string, args: any[]): void {
    // Shadow state was already updated by the wrapper (it tracks
    // every call), so a draw snapshots the state it ran under —
    // including a useProgram earlier in this same stream.
    const call: CapturedCall = {
      i: this.calls.length,
      name,
      args: args.map((a) => this.serialize(a)),
      phase: this.phase,
    };
    if (DRAW_CALLS.has(name)) {
      this.drawCalls++;
      // Triangle math reuses the hook's honest mode counting;
      // instanced draws multiply the per-instance count by the
      // instance count (drawElements' count is args[1], the arrays
      // family's is args[2]; instances are args[4] / args[3]).
      const isElements = name === 'drawElements' || name === 'drawRangeElements' || name.startsWith('drawElementsInstanced');
      const perInstance = isElements ? args[1] : args[2];
      const instances = name.startsWith('drawArraysInstanced') ? args[3] : name.startsWith('drawElementsInstanced') ? args[4] : 1;
      this.triangles += trianglesFor(this.gl, args[0], perInstance) * instances;
      call.draw = { ...this.snapshot(), mode: this.enumName(args[0]) };
    }
    this.push(call);
  }

  private updateShadow(name: string, args: any[]): void {
    const gl = this.gl;
    switch (name) {
      case 'useProgram':
        this.currentProgram = args[0] ?? null;
        break;
      case 'shaderSource': {
        const rec = this.shaders.get(args[0]);
        if (rec) rec.source = String(args[1] ?? '');
        break;
      }
      case 'attachShader': {
        const list = this.programShaders.get(args[0]) ?? [];
        if (!list.includes(args[1])) list.push(args[1]);
        this.programShaders.set(args[0], list);
        break;
      }
      case 'detachShader': {
        const list = this.programShaders.get(args[0]);
        if (list) this.programShaders.set(args[0], list.filter((s) => s !== args[1]));
        break;
      }
      case 'deleteShader':
        this.shaders.delete(args[0]);
        break;
      case 'activeTexture':
        this.activeUnit = Math.max(0, (args[0] ?? gl.TEXTURE0) - gl.TEXTURE0);
        break;
      case 'bindTexture':
        this.boundTextures.set(this.activeUnit, { target: args[0], tex: args[1] ?? null });
        break;
      case 'bindBuffer':
        this.boundBuffers.set(args[0], args[1] ?? null);
        break;
      case 'bindFramebuffer':
        // READ_FRAMEBUFFER binds are a read-side detail; the draw
        // snapshot reports the DRAW_FRAMEBUFFER binding (the default
        // target when only FRAMEBUFFER is used).
        if (args[0] === gl.FRAMEBUFFER || (gl as any).DRAW_FRAMEBUFFER === args[0]) {
          this.boundFramebuffer = args[1] ?? null;
        }
        break;
      case 'bindVertexArray':
        this.boundVertexArray = args[0] ?? null;
        break;
      case 'viewport':
        this.viewport = [args[0], args[1], args[2], args[3]];
        break;
      case 'clearColor':
        this.clearColor = [args[0], args[1], args[2], args[3]];
        break;
    }
  }

  private snapshot(): DrawState {
    const textures: DrawState['textures'] = [];
    for (const [unit, b] of [...this.boundTextures.entries()].sort((a, b2) => a[0] - b2[0])) {
      if (!b.tex) continue;
      const info = this.tracker.textureInfo(b.tex);
      textures.push({
        unit,
        target: this.enumName(b.target),
        id: this.tracker.idOf(b.tex),
        width: info?.width ?? 0,
        height: info?.height ?? 0,
      });
    }
    const buffers: DrawState['buffers'] = [];
    for (const [target, buf] of this.boundBuffers) {
      if (!buf) continue;
      buffers.push({ target: this.enumName(target), id: this.tracker.idOf(buf), bytes: this.tracker.bufferInfo(buf)?.bytes ?? 0 });
    }
    let program: DrawState['program'] = null;
    if (this.currentProgram) {
      const shaders = (this.programShaders.get(this.currentProgram) ?? []).map((s) => {
        const rec = this.shaders.get(s);
        return {
          type: (rec?.type === this.gl.VERTEX_SHADER ? 'vertex' : rec?.type === this.gl.FRAGMENT_SHADER ? 'fragment' : 'other') as
            | 'vertex'
            | 'fragment'
            | 'other',
          source: rec?.source ?? '',
        };
      });
      program = { id: this.tracker.idOf(this.currentProgram) ?? this.localId(this.currentProgram), shaders };
    }
    return {
      program,
      textures,
      buffers,
      framebuffer: this.boundFramebuffer ? this.localId(this.boundFramebuffer) : null,
      vertexArray: this.boundVertexArray ? this.localId(this.boundVertexArray) : null,
      viewport: this.viewport ? [...this.viewport] : null,
      clearColor: this.clearColor ? [...this.clearColor] : null,
    };
  }

  // ---- serialization ------------------------------------------------------

  private enumName(v: number): string {
    return this.enumNames.get(v) ?? String(v);
  }

  private serialize(arg: any): SerializedArg {
    if (arg === null || arg === undefined) return null;
    const t = typeof arg;
    if (t === 'number' || t === 'string' || t === 'boolean') return arg;
    if (ArrayBuffer.isView(arg)) {
      const view = arg as ArrayBufferView & { length?: number };
      const len = typeof view.length === 'number' ? view.length : view.byteLength;
      const nums: number[] = [];
      for (let k = 0; k < Math.min(TYPED_ARRAY_PREVIEW, len); k++) nums.push(Number((view as any)[k] ?? 0));
      return { kind: 'typedarray', type: arg.constructor?.name ?? 'TypedArray', length: len, byteLength: view.byteLength, preview: nums };
    }
    if (Array.isArray(arg)) {
      return {
        kind: 'array',
        type: 'Array',
        length: arg.length,
        preview: arg.slice(0, ARRAY_PREVIEW).map((a) => this.serialize(a)),
      };
    }
    if (t === 'object') {
      const loc = this.locations.get(arg);
      if (loc) {
        return { kind: 'uniformLocation', program: loc.program ? this.tracker.idOf(loc.program) : null, name: loc.name };
      }
      const kind = this.objectKinds.get(arg);
      if (kind) {
        const tracked = kind === 'texture' || kind === 'buffer' || kind === 'program' ? this.tracker.idOf(arg) : null;
        return { kind, id: tracked ?? this.localId(arg), label: kind };
      }
      // Image/canvas sources for texImage2D & friends: report the
      // source's identity and size, never its pixels.
      const w = (arg as any).width;
      const h = (arg as any).height;
      const ctorName: string = arg.constructor?.name ?? '';
      if (typeof w === 'number' && typeof h === 'number' && /^(HTML|Image|Offscreen|Video|SVG)/.test(ctorName)) {
        return { kind: 'source', type: ctorName, width: w, height: h };
      }
      return { kind: 'object', id: null, label: ctorName || 'object' };
    }
    return String(arg);
  }
}

/** A finished capture as a JSON string (download / diff / archive). */
export function captureToJson(frame: CapturedFrame): string {
  return JSON.stringify(frame, null, 2);
}
