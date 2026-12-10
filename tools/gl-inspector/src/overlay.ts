// overlay.ts — the toggleable debug overlay.
//
// Plain DOM, no framework: a fixed-position panel the host can show or
// hide with a key (default: backquote) or programmatically. It renders
// at 4 Hz from the inspector's snapshots — reading at full frame rate
// would make the measuring tool part of the measured cost.

import type { FrameStats, ResourceTotals } from './types.js';

export interface OverlayData {
  stats: FrameStats | null;
  resources: ResourceTotals;
  gpuTimerAvailable: boolean;
  /** The last finished frame capture's summary (slice 2), if any. */
  capture?: { calls: number; drawCalls: number; triangles: number } | null;
  /** Shader helpers (slice 3): explained failures + static warnings. */
  shaders?: { errors: number; warnings: number } | null;
}

const mb = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
const ms = (v: number | null | undefined) => (v === null || v === undefined ? '—' : v.toFixed(2));

export class Overlay {
  private el: HTMLDivElement;
  private timer: number | null = null;

  constructor(private read: () => OverlayData) {
    this.el = document.createElement('div');
    this.el.id = 'gl-inspector-overlay';
    this.el.style.cssText = [
      'position:fixed', 'top:12px', 'right:12px', 'z-index:99999',
      'padding:10px 12px', 'min-width:230px',
      'background:rgba(8,10,12,0.88)', 'color:#d7f0d0',
      'border:1px solid #3a4a3a', 'border-radius:6px',
      'font:11px/1.55 ui-monospace,SFMono-Regular,Menlo,monospace',
      'white-space:pre', 'pointer-events:none',
    ].join(';');
    this.el.style.display = 'none';
  }

  get visible(): boolean {
    return this.el.style.display !== 'none';
  }

  show(): void {
    if (!this.el.isConnected) document.body.appendChild(this.el);
    this.el.style.display = 'block';
    this.render();
    if (this.timer === null) this.timer = window.setInterval(() => this.render(), 250);
  }

  hide(): void {
    this.el.style.display = 'none';
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  toggle(): void {
    this.visible ? this.hide() : this.show();
  }

  /** Bind the toggle key (default '`'). Returns the unbind function. */
  bindKey(key = '`'): () => void {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === key) this.toggle();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }

  private render(): void {
    const { stats, resources, gpuTimerAvailable, capture, shaders } = this.read();
    if (!stats) {
      this.el.textContent = 'GL INSPECTOR\nwaiting for frames…';
      return;
    }
    const gpu = gpuTimerAvailable ? `${ms(stats.gpuMs?.p50)} / ${ms(stats.gpuMs?.p95)} ms` : 'n/a (no timer ext)';
    const lines = [
      'GL INSPECTOR',
      `fps            ${stats.fps.toFixed(0)}`,
      `frame p50/p95  ${ms(stats.frameMs.p50)} / ${ms(stats.frameMs.p95)} ms`,
      `cpu   p50/p95  ${ms(stats.cpuMs.p50)} / ${ms(stats.cpuMs.p95)} ms`,
      `gpu   p50/p95  ${gpu}`,
      `draw calls     ${stats.drawCalls}`,
      `triangles      ${stats.triangles.toLocaleString()}`,
      `texture binds  ${stats.textureBinds}`,
      `textures       ${resources.textures}`,
      `buffers        ${resources.buffers}`,
      `programs       ${resources.programs}`,
      `gpu mem (est)  ${mb(resources.gpuMemoryEstimateBytes)}`,
    ];
    if (shaders) {
      lines.push(`shaders        ${shaders.errors} error${shaders.errors === 1 ? '' : 's'} · ${shaders.warnings} warning${shaders.warnings === 1 ? '' : 's'}`);
    }
    if (capture) {
      lines.push(`last capture   ${capture.calls} calls · ${capture.drawCalls} draws`);
    }
    this.el.textContent = lines.join('\n');
  }

  dispose(): void {
    this.hide();
    this.el.remove();
  }
}
