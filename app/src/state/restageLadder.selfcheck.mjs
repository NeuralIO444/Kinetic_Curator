// node src/state/restageLadder.selfcheck.mjs
//
// #2536 — never pause, restage instead (Matt's five ladder rulings,
// 2026-11-25, SPEC COMPLETE). Pins:
//   (a) the pure ladder law (state/restageLadder.mjs): order, floor,
//       stepwise recovery, badge-for-every-level, freeze lifted;
//   (b) the slice wiring (globalSlice): a restage never writes
//       running/evolve/the Look; a TRUE FAULT trip still hard-stops;
//       a simulated GPU context loss still reads as a fault stop;
//   (c) the performer's own pause: Space-resume law keys on the fault
//       stop only — a restage does not claim Space (watchdogLaw);
//   (d) source shape of the governor hook: no perf path trips the
//       watchdog any more; all three perf paths escalate the restage.

import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { createGlobalSlice } from './slices/globalSlice.js';
import {
  RESTAGE_MAX_LEVEL,
  RESTAGE_SKELETON_COUNT,
  RESTAGE_STAGES,
  clampRestageLevel,
  restageStage,
  restageActive,
  restageBadgeLabel,
  nextRestageEscalation,
  nextRestageRecovery,
  restageLiftsFreeze,
  restageCountForLevel,
} from './restageLadder.mjs';
import { shouldSpaceResume } from './watchdogLaw.mjs';

function makeStore() {
  let state = {};
  const set = (patch) => {
    const next = typeof patch === 'function' ? patch(state) : patch;
    state = { ...state, ...next };
  };
  state = { ...createGlobalSlice(set), evolveMode: true };
  return { get: () => state };
}

// ── (a) order (ruling 1): governor → thin → directors, floor last ──────
{
  assert.deepStrictEqual(
    RESTAGE_STAGES.map((s) => s.id),
    ['none', 'governor', 'thin', 'simplify', 'skeleton'],
    'stage order is the ruled order',
  );
  assert.strictEqual(RESTAGE_STAGES[1].directors, false, 'governor rung is not a directors rung');
  assert.strictEqual(RESTAGE_STAGES[2].directors, false, 'node thinning precedes the directors');
  assert.strictEqual(RESTAGE_STAGES[3].directors, true, 'directors restage last (simplify)');
  assert.strictEqual(RESTAGE_STAGES[4].directors, true, 'directors own the floor (skeleton)');
  // Node counts strictly descend down the ladder; the governor rung
  // applies no clamp of its own (the governor ladder's cuts stand).
  const counts = [2, 3, 4].map((l) => restageCountForLevel(l));
  assert.ok(counts[0] > counts[1] && counts[1] > counts[2], `counts descend: ${counts}`);
  assert.strictEqual(restageCountForLevel(1), null, 'governor rung: no restage clamp');
  assert.strictEqual(restageCountForLevel(0), null, 'no restage, no clamp');
  console.log('[selfcheck] restageLadder (ruling 1 — order): passed');
}

// ── (a) authority (ruling 2): no stage names anything authored ─────────
{
  for (const stage of RESTAGE_STAGES) {
    const keys = Object.keys(stage).sort();
    assert.deepStrictEqual(
      keys,
      ['count', 'directors', 'id', 'label', 'level'],
      `stage ${stage.id} carries overlay fields only — no look/palette/layout/ceiling keys`,
    );
  }
  console.log('[selfcheck] restageLadder (ruling 2 — thin/simplify only, Look untouched by construction): passed');
}

// ── (a) recovery (ruling 3): one rung at a time, in both directions ────
{
  for (let l = 0; l < RESTAGE_MAX_LEVEL; l++) {
    assert.strictEqual(nextRestageEscalation(l), l + 1, `escalation from ${l} steps exactly one rung`);
  }
  assert.strictEqual(nextRestageEscalation(RESTAGE_MAX_LEVEL), RESTAGE_MAX_LEVEL, 'escalation stops at the floor');
  for (let l = 1; l <= RESTAGE_MAX_LEVEL; l++) {
    assert.strictEqual(nextRestageRecovery(l), l - 1, `recovery from ${l} climbs exactly one rung — never a jump`);
  }
  assert.strictEqual(nextRestageRecovery(0), 0, 'recovery at rest stays at rest');
  assert.strictEqual(clampRestageLevel(99), RESTAGE_MAX_LEVEL, 'junk high clamps to the floor');
  assert.strictEqual(clampRestageLevel(-3), 0, 'junk low clamps to rest');
  assert.strictEqual(clampRestageLevel(NaN), 0, 'NaN reads as no restage (the off direction)');
  console.log('[selfcheck] restageLadder (ruling 3 — rung-by-rung recovery): passed');
}

// ── (a) floor (ruling 4): same scene at skeleton count, in motion ──────
{
  const floor = restageStage(RESTAGE_MAX_LEVEL);
  assert.strictEqual(floor.id, 'skeleton', 'the floor is the skeleton stage');
  assert.strictEqual(floor.count, RESTAGE_SKELETON_COUNT, 'the floor clamps to the skeleton count');
  assert.ok(RESTAGE_SKELETON_COUNT > 0, 'the skeleton still has nodes — the piece survives');
  assert.strictEqual(restageLiftsFreeze(0), false, 'no restage, freeze law untouched');
  assert.strictEqual(restageLiftsFreeze(1), false, 'governor rung alone does not lift the freeze');
  assert.strictEqual(restageLiftsFreeze(2), true, 'from the thin rung the freeze lifts — no held still');
  assert.strictEqual(restageLiftsFreeze(RESTAGE_MAX_LEVEL), true, 'the floor moves');
  console.log('[selfcheck] restageLadder (ruling 4 — skeleton floor, in motion): passed');
}

// ── (a) indication (ruling 5): a badge label for EVERY active level ────
{
  assert.strictEqual(restageBadgeLabel(0), null, 'no restage, no badge');
  assert.strictEqual(restageActive(0), false);
  for (let l = 1; l <= RESTAGE_MAX_LEVEL; l++) {
    assert.strictEqual(restageActive(l), true, `level ${l} is an active restage`);
    assert.ok(restageBadgeLabel(l)?.startsWith('RESTAGED'), `level ${l} has a badge for the whole restage`);
  }
  console.log('[selfcheck] restageLadder (ruling 5 — badge present for the whole restage): passed');
}

// ── (b) slice wiring: a restage never pauses, never touches the Look ───
{
  const s = makeStore();
  assert.strictEqual(s.get().restageLevel, 0, 'restage defaults off');
  assert.strictEqual(s.get().restageReason, null);
  const layoutBefore = s.get().layoutParams;
  const qualityBefore = s.get().quality;
  const ceilingBefore = s.get().qualityCeiling;
  s.get().setRestageLevel(1, 'fps-critical');
  assert.strictEqual(s.get().restageLevel, 1);
  assert.strictEqual(s.get().running, true, 'restage entry does NOT pause running — the show keeps moving');
  assert.strictEqual(s.get().evolveMode, true, 'restage entry does NOT stop evolve');
  assert.strictEqual(s.get().slowRender, false, 'restage entry does not freeze motion');
  s.get().setRestageLevel(RESTAGE_MAX_LEVEL, 'fps-crawl');
  assert.strictEqual(s.get().restageLevel, RESTAGE_MAX_LEVEL, 'the floor is reachable');
  assert.strictEqual(s.get().running, true, 'even at the floor the show is not paused');
  assert.strictEqual(
    s.get().layoutParams,
    layoutBefore,
    'the Look/layout is never written by a restage (same reference)',
  );
  assert.strictEqual(s.get().quality, qualityBefore, 'the live tier is the governor’s shed, not the restage’s');
  assert.strictEqual(s.get().qualityCeiling, ceilingBefore, 'the performer’s ceiling is never written');
  s.get().setRestageLevel(0);
  assert.strictEqual(s.get().restageReason, null, 'reason clears when the restage ends');
  s.get().setRestageLevel(99);
  assert.strictEqual(s.get().restageLevel, RESTAGE_MAX_LEVEL, 'slice clamps junk to the floor');
  console.log('[selfcheck] restageLadder (slice — restage sheds instead of pausing; Look unmoved): passed');
}

// ── (b) true faults still hard-stop: correctness trip + context loss ───
{
  const s = makeStore();
  s.get().setRestageLevel(2, 'fps-critical');
  s.get().tripWatchdog('accum-nan');
  assert.strictEqual(s.get().running, false, 'a correctness fault still hard-stops running');
  assert.strictEqual(s.get().slowRenderSource, 'watchdog', 'the fault stop is the watchdog stop');
  assert.strictEqual(s.get().evolveMode, false, 'a correctness fault still stops evolve');
}
{
  // Simulated GPU context loss: the context state flips to 'lost' and
  // the fault path (render fault / watchdog) is what stops the show —
  // never the restage, which does not touch glContext at all.
  const s = makeStore();
  s.get().setGlContext('lost');
  assert.strictEqual(s.get().glContext, 'lost', 'context loss registers as a fault state');
  s.get().setRestageLevel(3, 'fps-stalled');
  assert.strictEqual(s.get().glContext, 'lost', 'a restage neither masks nor clears a context loss');
  s.get().tripWatchdog('render-error (Shell)');
  assert.strictEqual(s.get().running, false, 'the fault stop still lands during a restage');
  console.log(
    '[selfcheck] restageLadder (true faults — accum-nan / render-error / context loss still hard-stop): passed',
  );
}

// ── (c) the performer's pause is untouched ──────────────────────────────
{
  // Space claims the global resume ONLY while a fault stop stands.
  // A restage sets slowRenderSource to nothing — it is not a stop — so
  // Space keeps its normal toggle meaning throughout a restage.
  const s = makeStore();
  s.get().setRestageLevel(4, 'fps-critical');
  const watchdogStopped = !!s.get().slowRender && s.get().slowRenderSource === 'watchdog';
  assert.strictEqual(watchdogStopped, false, 'a restage is not a watchdog stop');
  assert.strictEqual(
    shouldSpaceResume({ key: ' ', watchdogStopped }),
    false,
    'Space is NOT claimed as a watchdog resume during a restage',
  );
  // And a plain performer pause during a restage behaves as before:
  // setRunning(false) changes nothing about the restage or the stop state.
  s.get().setRunning(false);
  assert.strictEqual(s.get().running, false, 'the performer can still pause deliberately');
  assert.strictEqual(s.get().restageLevel, 4, 'the restage stands under the performer’s own pause');
  s.get().setRunning(true);
  assert.strictEqual(s.get().watchdogGraceUntil, 0, 'resuming a performer pause arms no watchdog grace');
  console.log('[selfcheck] restageLadder (performer pause — Space/RUN exactly as before): passed');
}

// ── (d) source shape: the governor hook's perf paths never trip ────────
{
  const hook = readFileSync(new URL('../hooks/usePerformanceGovernor.js', import.meta.url), 'utf8');
  assert.ok(!/tripWatchdog\(/.test(hook), 'usePerformanceGovernor contains no tripWatchdog call — perf never trips');
  assert.ok(!/useStore\(\(s\) => s\.tripWatchdog\)/.test(hook), 'the hook does not even subscribe to tripWatchdog');
  for (const reason of ['fps-critical', 'fps-crawl', 'fps-stalled']) {
    assert.ok(new RegExp(`escalateRestage\\(\\s*'${reason}'`).test(hook), `${reason} escalates the restage`);
  }
  assert.ok(hook.includes('nextRestageRecovery'), 'recovery climbs through the stepwise law');
  const tape = readFileSync(new URL('../components/TapeCounter.jsx', import.meta.url), 'utf8');
  assert.ok(tape.includes('restageBadgeLabel'), 'TapeCounter renders the restage badge (ruling 5)');
  assert.ok(
    tape.indexOf('restageActive(restageLevel)') > tape.indexOf('PERF PAUSED{'),
    'the badge stands where PERF PAUSED stood — after the fault pill, in its place',
  );
  console.log('[selfcheck] restageLadder (source shape — hook escalates, badge in place): passed');
}

console.log('restageLadder.selfcheck: OK (#2536 never pause — restage instead)');
