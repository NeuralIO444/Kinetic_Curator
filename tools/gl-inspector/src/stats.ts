// stats.ts — rolling frame statistics + the GPU timer.
//
// Frame stats are kept over a bounded window of recent samples (default
// 120 — two seconds at 60 fps) so the overlay reads "now", not "since
// page load". Percentiles use the sorted-index rule.
//
// GPU time comes from EXT_disjoint_timer_query_webgl2 when the context
// offers it. Two honesty rules, learned the hard way on KC-1 (the
// parked diagnostics brief, issue #2156):
//   - a DISJOINT result means the GPU clock was unreliable for that
//     span — the sample is DISCARDED, never shown;
//   - results arrive frames late; an unready query is skipped, never
//     waited on (waiting would stall the pipeline we are measuring).

import type { FrameSample, FrameStats, GL } from './types.js';

const WINDOW = 120;

export class StatsCollector {
  private samples: FrameSample[] = [];

  push(sample: FrameSample): void {
    this.samples.push(sample);
    if (this.samples.length > WINDOW) this.samples.splice(0, this.samples.length - WINDOW);
  }

  stats(): FrameStats | null {
    if (this.samples.length === 0) return null;
    const sorted = (pick: (s: FrameSample) => number | null) => {
      const vals = this.samples.map(pick).filter((v): v is number => v !== null).sort((a, b) => a - b);
      return vals.length ? vals : null;
    };
    const pct = (vals: number[], p: number) => vals[Math.min(vals.length - 1, Math.floor(p * vals.length))];
    const frame = sorted((s) => s.frameMs)!;
    const cpu = sorted((s) => s.cpuMs)!;
    const gpu = sorted((s) => s.gpuMs);
    const last = this.samples[this.samples.length - 1];
    const meanFrame = frame.reduce((a, b) => a + b, 0) / frame.length;
    return {
      fps: meanFrame > 0 ? 1000 / meanFrame : 0,
      frameMs: { p50: pct(frame, 0.5), p95: pct(frame, 0.95), max: frame[frame.length - 1] },
      cpuMs: { p50: pct(cpu, 0.5), p95: pct(cpu, 0.95) },
      gpuMs: gpu ? { p50: pct(gpu, 0.5), p95: pct(gpu, 0.95) } : null,
      drawCalls: last.drawCalls,
      triangles: last.triangles,
      textureBinds: last.textureBinds,
      samples: this.samples.length,
    };
  }
}

interface PendingQuery {
  query: WebGLQuery;
  /** The sample (by identity) this query's result belongs to. We keep a
   *  mutable reference so the late GPU number lands on its own frame. */
  sample: FrameSample;
}

/** Brackets each frame's GL work with a timer query. One query in
 *  flight at a time (the conservative pattern — some drivers serialize
 *  poorly with deep query pipelines; depth is a later tuning knob). */
export class GpuTimer {
  private ext: any = null;
  private gl2: WebGL2RenderingContext | null = null;
  private pending: PendingQuery[] = [];
  private active: WebGLQuery | null = null;

  constructor(gl: GL) {
    if (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) {
      this.gl2 = gl;
      this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    }
  }

  get available(): boolean {
    return !!this.ext;
  }

  begin(): void {
    if (!this.ext || !this.gl2 || this.active) return;
    const q = this.gl2.createQuery();
    if (!q) return;
    this.gl2.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this.active = q;
  }

  end(sample: FrameSample): void {
    if (!this.ext || !this.gl2 || !this.active) return;
    this.gl2.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.pending.push({ query: this.active, sample });
    this.active = null;
    this.poll();
  }

  /** Collect any finished queries. Disjoint results are dropped. */
  poll(): void {
    if (!this.ext || !this.gl2) return;
    const gl = this.gl2;
    const disjoint = gl.getParameter(this.ext.GPU_DISJOINT_EXT);
    this.pending = this.pending.filter(({ query, sample }) => {
      const ready = gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE);
      if (!ready) return true;
      if (!disjoint) {
        const ns = gl.getQueryParameter(query, gl.QUERY_RESULT) as number;
        sample.gpuMs = ns / 1e6;
      }
      gl.deleteQuery(query);
      return false;
    });
  }
}
