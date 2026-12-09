// perfLive.selfcheck.mjs — #1719: the ?perf=1 capture's pure core.
// The recorder itself is browser rAF; what a suite can pin is the math
// and the reading: the probe's statistics over known gaps, the window
// parsing, the flag states off a fake window, the governor windowing,
// and the silence-is-default law (no window → no capture flag).
import assert from 'node:assert/strict';
import {
  PERF_CAPTURE,
  governorEventsSince,
  perfFlagStates,
  perfWindowSecs,
  startPerfCapture,
  summarizeGaps,
} from './perfLive.mjs';

// Silence is default: under node there is no window, so no capture.
assert.equal(PERF_CAPTURE, false);
assert.equal(startPerfCapture(null).state, 'idle');

// Window parsing: default 120, perfSecs honored, clamped [10, 600].
assert.equal(perfWindowSecs(''), 120);
assert.equal(perfWindowSecs('?perf=1'), 120);
assert.equal(perfWindowSecs('?perf=1&perfSecs=45'), 45);
assert.equal(perfWindowSecs('?perfSecs=3'), 10);
assert.equal(perfWindowSecs('?perfSecs=9999'), 600);
assert.equal(perfWindowSecs('?perfSecs=abc'), 120);

// Probe statistics: first gap dropped; sorted percentiles by the
// probe's index rule; over-threshold counts as the probe counts them.
assert.equal(summarizeGaps([]), null);
assert.equal(summarizeGaps([16.7]), null);
const stats = summarizeGaps([999, 10, 16, 17, 20, 40, 8, 12, 14, 18, 22]);
// sorted after the drop: [8,10,12,14,16,17,18,20,22,40] (10 frames)
assert.equal(stats.frames, 10);
assert.equal(stats.p50, 17); // index floor(0.5*10)=5 → 17
assert.equal(stats.p95, 40); // index floor(0.95*10)=9 → 40
assert.equal(stats.max, 40);
assert.equal(stats.over16_7, 4); // >17.7 ms: 18, 20, 22, 40
assert.equal(stats.over33, 1); // only 40

// Flag states off a fake window (run E's post-probe check, as data).
const fake = {
  __KC_GPU_FLUID: true,
  __KC_GPU_CULTURE: false,
  location: { search: '?gpuSwarmLive=1&gpuContacts=1&perf=1' },
};
assert.deepEqual(perfFlagStates(fake), {
  gpuFluid: true,
  gpuCulture: false,
  gpuSwarm: false,
  gpuSwarmLive: true,
  gpuContacts: true,
});
assert.deepEqual(perfFlagStates(null), {
  gpuFluid: false,
  gpuCulture: false,
  gpuSwarm: false,
  gpuSwarmLive: false,
  gpuContacts: false,
});

// Governor windowing: ISO timestamps compare chronologically.
const events = [
  { t: '2026-12-08T10:00:00.000Z', type: 'shed', cutKind: 'quality' },
  { t: '2026-12-08T10:01:00.000Z', type: 'shed', cutKind: 'assetThin' },
  { t: '2026-12-08T10:03:00.000Z', type: 'restore', cutKind: 'quality' },
];
assert.equal(governorEventsSince(events, '2026-12-08T10:01:00.000Z').length, 2);
assert.equal(governorEventsSince(events, '2026-12-08T11:00:00.000Z').length, 0);
assert.deepEqual(governorEventsSince(null, '2026-12-08T10:00:00.000Z'), []);

console.log(
  '[selfcheck] perfLive: OK — probe statistics, window parsing, flag states, governor windowing, silent by default',
);
