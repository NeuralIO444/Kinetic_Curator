// perfLive.selfcheck.mjs — #1719: the ?perf=1 capture's pure core.
// The recorder itself is browser rAF; what a suite can pin is the math
// and the reading: the probe's statistics over known gaps, the window
// parsing, the flag states off a fake window, the flag toggles (the
// displayed state is the effective state), the governor windowing,
// and the silence-is-default law (no window → no capture flag).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PERF_CAPTURE,
  PERF_FLAGS,
  governorEventsSince,
  perfFlagStates,
  perfWindowSecs,
  setPerfFlag,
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
  // gpuSwarm reads ON here since Matt's 2026-12-10 default flip (#2801):
  // its property was never set on this window, and only an explicit
  // false turns the default-on flag off.
  gpuSwarm: true,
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

// The toggle table: exactly the five displayed flags, each with the
// window property its host actually reads (liveLoop for the K flags,
// the Wanted functions for the swarm/contacts flags).
assert.deepEqual(
  PERF_FLAGS.map((f) => [f.key, f.prop]),
  [
    ['gpuFluid', '__KC_GPU_FLUID'],
    ['gpuCulture', '__KC_GPU_CULTURE'],
    ['gpuSwarm', '__KC_GPU_SWARM'],
    ['gpuSwarmLive', '__KC_GPU_SWARM_LIVE'],
    ['gpuContacts', '__KC_GPU_CONTACTS'],
  ],
);

// Flipping a toggle sets/clears the matching window property, and the
// displayed state (perfFlagStates) is the effective state after every
// flip — the other four flags are never disturbed. A fresh window's
// states are the defaults: gpuSwarm ON (Matt's 2026-12-10 ruling on
// #2801), the other four off — and the toggle row can still turn
// gpuSwarm off, because the off writes an explicit false.
const FRESH_STATES = {
  gpuFluid: false,
  gpuCulture: false,
  gpuSwarm: true,
  gpuSwarmLive: false,
  gpuContacts: false,
};
assert.deepEqual(perfFlagStates({ location: { search: '?perf=1' } }), FRESH_STATES);
for (const { key, prop } of PERF_FLAGS) {
  const win = { location: { search: '?perf=1' } };
  assert.equal(perfFlagStates(win)[key], FRESH_STATES[key]);
  assert.equal(setPerfFlag(win, key, true), true);
  assert.equal(win[prop], true);
  assert.equal(perfFlagStates(win)[key], true);
  assert.deepEqual(perfFlagStates(win), { ...FRESH_STATES, [key]: true });
  assert.equal(setPerfFlag(win, key, false), false);
  assert.equal(win[prop], false);
  assert.equal(perfFlagStates(win)[key], false);
  assert.deepEqual(perfFlagStates(win), { ...FRESH_STATES, [key]: false });
}

// A URL param that asks for a flag keeps the EFFECTIVE state on even
// with the property cleared — the setter reports that honestly
// instead of claiming an off the hosts would not honor.
const urlAsked = { location: { search: '?perf=1&gpuSwarm=1' } };
assert.equal(setPerfFlag(urlAsked, 'gpuSwarm', false), true);
assert.equal(perfFlagStates(urlAsked).gpuSwarm, true);

// No window, no toggle: a null window and an unknown key are no-ops.
assert.equal(setPerfFlag(null, 'gpuFluid', true), false);
const untouched = { location: { search: '' } };
assert.equal(setPerfFlag(untouched, 'gpuNope', true), false);
assert.deepEqual(perfFlagStates(untouched), {
  gpuFluid: false,
  gpuCulture: false,
  gpuSwarm: true, // the default-on flag (#2801): an untouched window runs the shadow
  gpuSwarmLive: false,
  gpuContacts: false,
});

// The toggle surface exists only under ?perf=1: PerfReadout (the only
// home of the toggle row) is mounted in App.jsx solely behind
// PERF_CAPTURE, and the row itself is wired to PERF_FLAGS/setPerfFlag.
const appSrc = readFileSync(new URL('../App.jsx', import.meta.url), 'utf8');
assert.match(appSrc, /\{PERF_CAPTURE && <PerfReadout \/>\}/);
const readoutSrc = readFileSync(new URL('../curator/PerfReadout.jsx', import.meta.url), 'utf8');
assert.match(readoutSrc, /setPerfFlag/);
assert.match(readoutSrc, /id="kc-perf-flags"/);

console.log(
  '[selfcheck] perfLive: OK — probe statistics, window parsing, flag states, flag toggles (displayed == effective), governor windowing, silent by default',
);
