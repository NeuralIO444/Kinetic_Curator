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

import { installHook, type HookHandle } from './hook.js';
import { Overlay } from './overlay.js';
import { ResourceTracker } from './resources.js';
import { GpuTimer, StatsCollector } from './stats.js';
import type { FrameSample, FrameStats, GL, ResourceTotals } from './types.js';

export type { FrameSample, FrameStats, GL, ResourceTotals } from './types.js';
export { Overlay } from './overlay.js';
export { ResourceTracker } from './resources.js';

export interface InspectorOptions {
  /** Master switch. False = wrappers pass through, nothing records. */
  enabled?: boolean;
  /** Show the overlay immediately (it can always be toggled). */
  overlay?: boolean;
  /** Toggle key for the overlay. Default '`'. Set null to skip. */
  toggleKey?: string | null;
}

export interface Inspector {
  beginFrame(): void;
  endFrame(): void;
  stats(): FrameStats | null;
  resources(): ResourceTotals;
  readonly overlay: Overlay;
  setEnabled(on: boolean): void;
  dispose(): void;
}

class LiveInspector implements Inspector {
  readonly overlay: Overlay;
  private hook: HookHandle;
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
    this.overlay = new Overlay(() => ({
      stats: this.collector.stats(),
      resources: this.tracker.totals(),
      gpuTimerAvailable: this.timer.available,
    }));
    this.unbindKey = opts.toggleKey === null ? () => {} : this.overlay.bindKey(opts.toggleKey ?? '`');
    if (opts.overlay) this.overlay.show();
  }

  beginFrame(): void {
    if (!this.enabled) return;
    const now = performance.now();
    this.frameStart = now;
    this.hook.resetCounters();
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
  }

  stats(): FrameStats | null {
    return this.collector.stats();
  }

  resources(): ResourceTotals {
    return this.tracker.totals();
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
  }

  dispose(): void {
    this.unbindKey();
    this.overlay.dispose();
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
    overlay,
    setEnabled() {},
    dispose() {},
  };
}

export function createInspector(gl: GL, opts: InspectorOptions = {}): Inspector {
  if (opts.enabled === false) return createNoopInspector();
  return new LiveInspector(gl, opts);
}
