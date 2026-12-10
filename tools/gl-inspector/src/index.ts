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
import { installHook, type HookHandle } from './hook.js';
import { Overlay } from './overlay.js';
import { ResourceTracker } from './resources.js';
import { GpuTimer, StatsCollector } from './stats.js';
import type { CapturedFrame, FrameSample, FrameStats, GL, ResourceTotals } from './types.js';

export type { CapturedCall, CapturedFrame, CapturePhaseSummary, DrawState, FrameSample, FrameStats, GL, ResourceTotals, SerializedArg } from './types.js';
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
  readonly overlay: Overlay;
  setEnabled(on: boolean): void;
  dispose(): void;
}

class LiveInspector implements Inspector {
  readonly overlay: Overlay;
  private hook: HookHandle;
  private capture: FrameCapture | null;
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
    // The capture patches AFTER the hook, so at any call the tracker
    // is already up to date when the capture snapshots state from it.
    this.capture =
      opts.capture === false ? null : new FrameCapture(gl, this.tracker, { maxCalls: opts.captureMaxCalls });
    this.overlay = new Overlay(() => ({
      stats: this.collector.stats(),
      resources: this.tracker.totals(),
      gpuTimerAvailable: this.timer.available,
      capture: this.capture?.lastCapture()?.summary ?? null,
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

  setEnabled(on: boolean): void {
    this.enabled = on;
  }

  dispose(): void {
    this.unbindKey();
    this.overlay.dispose();
    // Unwrap in reverse install order: capture first, then the hook.
    this.capture?.dispose();
    this.hook.dispose();
  }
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
    overlay,
    setEnabled() {},
    dispose() {},
  };
}

export function createInspector(gl: GL, opts: InspectorOptions = {}): Inspector {
  if (opts.enabled === false) return createNoopInspector();
  return new LiveInspector(gl, opts);
}
