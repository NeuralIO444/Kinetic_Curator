// index.ts — the public entry.
//
//   import { createInspector } from 'gl-inspector';
//   const inspector = createInspector(gl);            // dev
//   // per frame:
//   inspector.beginFrame();
//   renderer.render(scene);
//   inspector.endFrame();
//
// Production: pass { enabled: false } (or use createNoopInspector) and
// every call is a no-op — or gate the import itself behind your build's
// dev flag and tree-shake the whole package away. The inspector NEVER
// changes GL state beyond timer-query brackets, and it never touches
// the drawing buffer.

import { FrameCapture } from './capture.js';
import { ShaderTools, type ShaderToolsOptions } from './shaderTools.js';
import { installHook, type HookHandle } from './hook.js';
import { Overlay } from './overlay.js';
import { ResourceTracker } from './resources.js';
import { GpuTimer, StatsCollector } from './stats.js';
import type { CapturedFrame, FrameSample, FrameStats, GL, ReloadResult, ResourceTotals, ShaderError, ShaderKind, ShaderWarning } from './types.js';

export type {
  CapturedCall,
  CapturedFrame,
  CapturePhaseSummary,
  DrawState,
  FrameSample,
  FrameStats,
  GL,
  ReloadResult,
  ResourceTotals,
  SerializedArg,
  ShaderError,
  ShaderErrorEntry,
  ShaderKind,
  ShaderWarning,
} from './types.js';
export type { ShaderToolsOptions } from './shaderTools.js';
// The pure halves of the shader helpers work on any (source, log) pair.
export { explainCompileFailure, explainLinkFailure, parseInfoLog } from './shaderDiagnostics.js';
export { lintShader } from './shaderLint.js';
export { Overlay } from './overlay.js';
export { ResourceTracker } from './resources.js';
export { FrameCapture, captureToJson } from './capture.js';

export interface InspectorOptions {
  /** Master switch. False = wrappers pass through, nothing records. */
  enabled?: boolean;
  /** Show the overlay immediately (it can always be toggled). */
  overlay?: boolean;
  /** Toggle key for the overlay. Default '`'. Set null to skip. */
  toggleKey?: string | null;
  /** Install the frame-capture layer (slice 2). Default true; while
   *  no capture is armed its wrappers are one boolean check, like the
   *  hook's. False = the capture patches nothing at all. */
  capture?: boolean;
  /** Call cap for one capture (the frame flags itself truncated past
   *  it). Default 100_000. */
  captureMaxCalls?: number;
  /** Shader helpers (slice 3): plain-language compile/link errors and
   *  static warnings. Default on (eager checks); false = no checks and no
   *  warnings (the registry the capture reads is still kept). */
  shaders?: boolean | Omit<ShaderToolsOptions, 'liveReload'>;
  /** Allow reloadShader() — swap a shader's source and re-link in place.
   *  Default false; off, the uniform setters are not even wrapped. */
  liveReload?: boolean;
}

/** One shader as the registry sees it (for an editor's picker). */
export interface ShaderListing {
  id: number;
  name: string;
  kind: ShaderKind;
  source: string;
  programs: string[];
}

export interface Inspector {
  beginFrame(): void;
  endFrame(): void;
  stats(): FrameStats | null;
  resources(): ResourceTotals;
  /** Arm the frame capture: the NEXT full frame's command stream is
   *  recorded (slice 2). Read it back with lastCapture(). */
  requestCapture(): void;
  /** The most recent finished capture, or null if none has run. */
  lastCapture(): CapturedFrame | null;
  /** Group subsequent calls in a capture under a named phase
   *  (a host marks its own stages — sim / render / FX — this way). */
  markPhase(name: string): void;
  /** Explained compile/link failures, oldest first (slice 3). */
  shaderErrors(): ShaderError[];
  /** Static warnings for every live shader (slice 3). */
  shaderWarnings(): ShaderWarning[];
  /** Every shader the registry holds, with its source and programs. */
  listShaders(): ShaderListing[];
  /** Give a shader / program the name errors and warnings use. */
  nameShader(shader: WebGLShader, name: string): void;
  nameProgram(program: WebGLProgram, name: string): void;
  /** Live reload (liveReload: true only): compile `source` into the shader
   *  (object, registry id or name) and re-link every program holding it.
   *  All-or-nothing — on any failure the running program is untouched. */
  reloadShader(shader: WebGLShader | number | string, source: string): ReloadResult;
  readonly overlay: Overlay;
  setEnabled(on: boolean): void;
  dispose(): void;
}

class LiveInspector implements Inspector {
  readonly overlay: Overlay;
  private hook: HookHandle;
  private capture: FrameCapture | null;
  private shaderTools: ShaderTools | null;
  private tracker = new ResourceTracker();
  private collector = new StatsCollector();
  private timer: GpuTimer;
  private enabled: boolean;
  private frameStart = 0;
  private lastBegin = 0;
  private unbindKey: () => void;

  constructor(private gl: GL, opts: InspectorOptions) {
    this.enabled = opts.enabled !== false;
    this.timer = new GpuTimer(gl);
    this.hook = installHook(gl, this.tracker, () => this.enabled);
    // Install order: hook → shader registry → capture. Each layer sees
    // the one below it already up to date: the capture snapshots sources
    // the registry has just recorded.
    const shaderOpts = typeof opts.shaders === 'object' ? opts.shaders : {};
    const shadersOn = opts.shaders !== false;
    this.shaderTools =
      shadersOn || opts.capture !== false || opts.liveReload
        ? new ShaderTools(
            gl,
            this.tracker,
            shadersOn
              ? { ...shaderOpts, liveReload: opts.liveReload === true }
              : { checks: 'off', lint: false, logErrors: false, liveReload: opts.liveReload === true },
          )
        : null;
    this.capture =
      opts.capture === false || !this.shaderTools
        ? null
        : new FrameCapture(gl, this.tracker, this.shaderTools, { maxCalls: opts.captureMaxCalls });
    this.overlay = new Overlay(() => ({
      stats: this.collector.stats(),
      resources: this.tracker.totals(),
      gpuTimerAvailable: this.timer.available,
      capture: this.capture?.lastCapture()?.summary ?? null,
      shaders: this.shaderTools ? { errors: this.shaderTools.errors().length, warnings: this.shaderTools.warnings().length } : null,
    }));
    this.unbindKey = opts.toggleKey === null ? () => {} : this.overlay.bindKey(opts.toggleKey ?? '`');
    if (opts.overlay) this.overlay.show();
  }

  beginFrame(): void {
    if (!this.enabled) return;
    const now = performance.now();
    this.frameStart = now;
    this.hook.resetCounters();
    this.capture?.beginFrame();
    this.timer.begin();
    this.currentFrameMs = this.lastBegin ? now - this.lastBegin : 0;
    this.lastBegin = now;
  }

  private currentFrameMs = 0;

  endFrame(): void {
    if (!this.enabled) return;
    const cpuMs = performance.now() - this.frameStart;
    const sample: FrameSample = {
      frameMs: this.currentFrameMs,
      cpuMs,
      gpuMs: null, // filled in late by the timer poll, on this object
      drawCalls: this.hook.counters.drawCalls,
      triangles: this.hook.counters.triangles,
      textureBinds: this.hook.counters.textureBinds,
    };
    this.timer.end(sample);
    this.timer.poll();
    if (sample.frameMs > 0) this.collector.push(sample);
    this.capture?.endFrame();
  }

  stats(): FrameStats | null {
    return this.collector.stats();
  }

  resources(): ResourceTotals {
    return this.tracker.totals();
  }

  requestCapture(): void {
    if (this.enabled) this.capture?.requestCapture();
  }

  lastCapture(): CapturedFrame | null {
    return this.capture?.lastCapture() ?? null;
  }

  markPhase(name: string): void {
    if (this.enabled) this.capture?.markPhase(name);
  }

  shaderErrors(): ShaderError[] {
    return this.shaderTools?.errors() ?? [];
  }

  shaderWarnings(): ShaderWarning[] {
    return this.shaderTools?.warnings() ?? [];
  }

  listShaders(): ShaderListing[] {
    const t = this.shaderTools;
    if (!t) return [];
    return t.listShaders();
  }

  nameShader(shader: WebGLShader, name: string): void {
    this.shaderTools?.nameShader(shader, name);
  }

  nameProgram(program: WebGLProgram, name: string): void {
    this.shaderTools?.nameProgram(program, name);
  }

  reloadShader(shader: WebGLShader | number | string, source: string): ReloadResult {
    if (!this.shaderTools) return reloadOff('the shader layer is not installed');
    return this.shaderTools.reloadShader(shader, source);
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
  }

  dispose(): void {
    this.unbindKey();
    this.overlay.dispose();
    // Unwrap in reverse install order: capture first, then the hook.
    this.capture?.dispose();
    this.shaderTools?.dispose();
    this.hook.dispose();
  }
}

function reloadOff(reason: string): ReloadResult {
  return { ok: false, shader: null, relinked: [], reason, error: null, notes: [] };
}

/** The production stand-in: same shape, zero work. */
export function createNoopInspector(): Inspector {
  const overlay = null as unknown as Overlay;
  return {
    beginFrame() {},
    endFrame() {},
    stats: () => null,
    resources: () => ({ textures: 0, buffers: 0, programs: 0, gpuMemoryEstimateBytes: 0 }),
    requestCapture() {},
    lastCapture: () => null,
    markPhase() {},
    shaderErrors: () => [],
    shaderWarnings: () => [],
    listShaders: () => [],
    nameShader() {},
    nameProgram() {},
    reloadShader: () => reloadOff('the inspector is disabled (production no-op)'),
    overlay,
    setEnabled() {},
    dispose() {},
  };
}

export function createInspector(gl: GL, opts: InspectorOptions = {}): Inspector {
  if (opts.enabled === false) return createNoopInspector();
  return new LiveInspector(gl, opts);
}
