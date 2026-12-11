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

/** The five GPU flags a measurement run is judged by: each key, the
 *  window property its host reads, and the URL param that also asks
 *  for it (null where no param exists). `defaultOn` marks the one
 *  flag whose host runs it without being asked — gpuSwarm, on by
 *  default since Matt's 2026-12-10 ruling on #2801 (an explicit
 *  property of false is its off). This table is the single source
 *  the readout's display and its toggle row both read, so what
 *  the panel shows is what the hosts see. */
export const PERF_FLAGS = [
  { key: 'gpuFluid', prop: '__KC_GPU_FLUID', param: null },
  { key: 'gpuCulture', prop: '__KC_GPU_CULTURE', param: null },
  { key: 'gpuSwarm', prop: '__KC_GPU_SWARM', param: 'gpuSwarm', defaultOn: true },
  { key: 'gpuSwarmLive', prop: '__KC_GPU_SWARM_LIVE', param: 'gpuSwarmLive' },
  { key: 'gpuContacts', prop: '__KC_GPU_CONTACTS', param: 'gpuContacts' },
];

/** The GPU flag states a measurement run is judged by, read off a
 *  window-like object. A flag is on when its window property is set
 *  OR its URL param asks — the hosts' own rule (gpuSwarmWanted and
 *  kin), so the displayed state is the effective state. gpuSwarm is
 *  the one default-on flag: it also reads on whenever its property
 *  has not been explicitly set to false (the toggle row's off),
 *  mirroring gpuSwarmWanted exactly. (A per-Look layout param can
 *  also ask for the swarm/contacts flags; that channel is per-Look
 *  data, not window state, and is not read here.) The fluid/culture
 *  hosts also clear their own property on a GPU failure (fail
 *  soft), so a flag that reads off here is really off. */
export function perfFlagStates(win) {
  const search = (win && win.location && win.location.search) || '';
  const params = new URLSearchParams(search);
  const states = {};
  for (const { key, prop, param, defaultOn } of PERF_FLAGS) {
    states[key] =
      !!(win && win[prop]) ||
      (param !== null && params.get(param) === '1') ||
      (!!defaultOn && !!win && win[prop] !== false);
  }
  return states;
}

/** Flip one flag's window property — the toggle row's one move.
 *  Every host reads its property LIVE (liveLoop checks the fluid and
 *  culture properties each frame; the swarm/contacts Wanted functions
 *  run per resolve/frame), so the flip is effective from the next
 *  frame: no reload, no persisted state. Returns the flag's effective
 *  state after the flip, read back through perfFlagStates — honest
 *  when a URL param also asks for the flag, since that keeps the
 *  effective state on even with the property cleared. */
export function setPerfFlag(win, key, on) {
  const flag = PERF_FLAGS.find((f) => f.key === key);
  if (!flag || !win) return false;
  win[flag.prop] = !!on;
  return perfFlagStates(win)[key];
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
