// perfLive.mjs — #1719: the ?perf=1 stage-measurement capture (the
// STAGE_MEASUREMENT_CHECKLIST's named follow-up: "a small dev-only
// ?perf=1 capture"). The checklist's probe is a console paste; this is
// the same measurement with the results rendered into the page, so a
// measurement sitting can be run and read without a console — and the
// governor's tier changes across the window ride along from its flight
// recorder (governorEventLog), which the checklist could only record
// by eye.
//
// Dev-only and silent by default (the silence-is-default law): with no
// perf=1 on the URL nothing mounts, nothing records, no cost. With it,
// the capture starts when the readout mounts, records rAF gaps for one
// window (perfSecs, default 120 — the probe's window), and publishes
// one result object. The statistics are the probe's own math, including
// dropping the first gap (the settle artifact).

import { getGovernorEvents } from './governorEventLog.mjs';

export const PERF_SCHEMA = 'kc-perf-capture/1';

export const PERF_CAPTURE =
  typeof window !== 'undefined' &&
  !!window.location &&
  new URLSearchParams(window.location.search || '').get('perf') === '1';

/** The capture window in seconds: perfSecs on the URL, clamped to
 *  [10, 600], default 120 (the checklist probe's window). */
export function perfWindowSecs(search) {
  const raw = Number(new URLSearchParams(search || '').get('perfSecs'));
  if (!Number.isFinite(raw) || raw <= 0) return 120;
  return Math.min(600, Math.max(10, Math.floor(raw)));
}

/** The console probe's statistics over raw rAF gaps (ms): the first gap
 *  is dropped, the rest sorted; p50/p95 by the probe's index rule;
 *  over16_7 counts gaps beyond 16.7 + 1 ms, over33 beyond 33.4 ms.
 *  Returns null when there is nothing to summarize. */
export function summarizeGaps(gaps) {
  if (!Array.isArray(gaps) || gaps.length < 2) return null;
  const s = gaps.slice(1).sort((a, b) => a - b);
  const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  return {
    frames: s.length,
    p50: Number(q(0.5).toFixed(2)),
    p95: Number(q(0.95).toFixed(2)),
    max: Number(s[s.length - 1].toFixed(2)),
    over16_7: s.filter((g) => g > 16.7 + 1).length,
    over33: s.filter((g) => g > 33.4).length,
  };
}

/** The GPU flag states a measurement run is judged by, read off a
 *  window-like object: the two console-set K flags (run E's post-probe
 *  check) and the three URL-read swarm/contacts flags. */
export function perfFlagStates(win) {
  const search = (win && win.location && win.location.search) || '';
  const params = new URLSearchParams(search);
  return {
    gpuFluid: !!(win && win.__KC_GPU_FLUID),
    gpuCulture: !!(win && win.__KC_GPU_CULTURE),
    gpuSwarm: params.get('gpuSwarm') === '1',
    gpuSwarmLive: params.get('gpuSwarmLive') === '1',
    gpuContacts: params.get('gpuContacts') === '1',
  };
}

/** Governor events at or after an ISO timestamp (the log's `t` is an
 *  ISO string, so lexicographic order is chronological). */
export function governorEventsSince(events, startISO) {
  if (!Array.isArray(events)) return [];
  return events.filter((e) => e && typeof e.t === 'string' && e.t >= startISO);
}

let capture = { state: 'idle' };

/** The current capture: { state: 'idle' } | { state: 'running',
 *  startedAt, windowSecs, elapsedSecs, frames } | { state: 'done',
 *  result }. The result carries the schema, the probe statistics, the
 *  governor events inside the window, and the flag states at finish. */
export function getPerfCapture() {
  return capture;
}

/** Begin the one capture (a second call while running or done is a
 *  no-op — a sitting is one window per page load, like the probe).
 *  Browser-only: drives its own rAF loop. */
export function startPerfCapture(win) {
  if (capture.state !== 'idle') return capture;
  const w = win || (typeof window !== 'undefined' ? window : null);
  if (!w || typeof w.requestAnimationFrame !== 'function') return capture;
  const windowSecs = perfWindowSecs(w.location && w.location.search);
  const startedAt = new Date().toISOString();
  const gaps = [];
  let last = w.performance.now();
  const end = last + windowSecs * 1000;
  capture = { state: 'running', startedAt, windowSecs, elapsedSecs: 0, frames: 0 };
  const tick = (t) => {
    gaps.push(t - last);
    last = t;
    if (t < end) {
      capture = {
        state: 'running',
        startedAt,
        windowSecs,
        elapsedSecs: (t - (end - windowSecs * 1000)) / 1000,
        frames: gaps.length,
      };
      w.requestAnimationFrame(tick);
    } else {
      capture = {
        state: 'done',
        result: {
          schema: PERF_SCHEMA,
          startedAt,
          windowSecs,
          ...summarizeGaps(gaps),
          governorEvents: governorEventsSince(getGovernorEvents(), startedAt),
          flags: perfFlagStates(w),
        },
      };
    }
  };
  w.requestAnimationFrame(tick);
  return capture;
}
