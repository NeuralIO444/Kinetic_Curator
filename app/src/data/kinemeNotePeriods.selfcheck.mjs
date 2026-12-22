// kinemeNotePeriods.selfcheck.mjs — Beat clock BC3 (#2815, spec C2 / C6): under clock law 2 every kineme library and
// strip period is a note value; laws 0 and 1 keep the old periods, so their takes replay as recorded.
//
//   A mapping    each period: old seconds → old beats at 120 → the nearest note value by ratio → new seconds.
//   B frozen     the law 0 / 1 library and strip periods are exactly the old ones.
//   C table      the contract's GPU kineme table plays the view's law: singles, stacks, regions; absent = live.
//   D phrases    under law 2 the phrase cycle and the GPU kineme of the same id count the same beats (rock included);
//                a law change restarts the phrase clock's anchors, so a v1 take counts exactly as a fresh v1 clock.
//   E CPU        the Motion Core CPU reference at node.law equals the pose of the contract's table entry, per law.
//   F strips     the contract marks note cells only under law 2 with a strip on stage.
//   G playback   a v1 take's frames tick law 1, and the trigger fold takes the take's assemble times.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  KINEMES,
  NOTE_KINEMES,
  NOTE_VALUES,
  KINEME_NOTE_BEATS,
  KINEME_KINDS,
  kinemeForLaw,
  kinemesForLaw,
  rotateSpinKineme,
} from './kinemes.js';
import { CELL_KINEMES, CELL_KINEME_NOTE_BEATS, ASSET_CELL_KINEME, cellPeriodForLaw } from './cellKinemes.js';
import { BAKED_REGIONS as REGION_ASSETS } from './assets/regions.generated.js';
import { createPhraseClock, phraseCycleAt, musicalView } from './kinemePhrases.js';
import { MOTION_SEC_PER_BEAT, LIVE_CLOCK_LAW } from '../engine/clockLaw.mjs';
import { createFrameClock, phraseViewOf } from '../gl/frameClock.mjs';
import { buildSceneContract } from '../gl/sceneContract.js';
import { createPerformanceRecorder } from '../gl/performanceFile.mjs';
import { startPlayback, stopPlayback, overlayScene } from '../gl/playback.mjs';
import { createBreakTrigger, breakTimes } from '../engine/motionCore/breakTrigger.js';
import { kinemePose, kinemeSourceId } from '../engine/motionCore/kinemeSources.js';
import { getMotionSource } from '../engine/motionCore/index.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

const OLD = { spin: 4, rock: 2.4, pulse: 1.6, blink: 1, bob: 3, bend: 3.6, scatter: 3.2, orbit: 4, assemble: 1.6 };
const OLD_CELLS = {
  'dial-sweep': 4,
  'wave-scroll': 2.4,
  'chevron-chase': 1.6,
  'spec-chase': 2,
  'line-boil': 2.8,
  'wave-roll': 3.2,
};
const nearest = (beats) =>
  NOTE_VALUES.reduce((a, b) => (Math.abs(Math.log2(beats / b)) < Math.abs(Math.log2(beats / a)) ? b : a));

ok('A mapping: every period snaps to the nearest note value (ratio), under law 2', () => {
  assert.deepEqual(Object.keys(KINEME_NOTE_BEATS).sort(), KINEMES.map((k) => k.id).sort(), 'no kineme unmapped');
  assert.deepEqual(Object.keys(CELL_KINEME_NOTE_BEATS).sort(), CELL_KINEMES.map((k) => k.id).sort());
  for (const k of NOTE_KINEMES) {
    const beats = k.period / MOTION_SEC_PER_BEAT;
    assert.ok(NOTE_VALUES.includes(beats), `${k.id}: ${beats} beats`);
    assert.equal(beats, nearest(OLD[k.id] / MOTION_SEC_PER_BEAT), k.id);
  }
  for (const k of CELL_KINEMES) {
    const beats = cellPeriodForLaw(k, 2) / MOTION_SEC_PER_BEAT;
    assert.equal(beats, nearest(OLD_CELLS[k.id] / MOTION_SEC_PER_BEAT), k.id);
  }
});

ok('B frozen: laws 0 and 1 keep the old periods; a non-library record is never touched', () => {
  for (const law of [0, 1]) {
    assert.equal(kinemesForLaw(law), KINEMES);
    for (const k of KINEMES) assert.equal(kinemeForLaw(k, law).period, OLD[k.id]);
    for (const k of CELL_KINEMES) assert.equal(cellPeriodForLaw(k, law), OLD_CELLS[k.id]);
  }
  assert.deepEqual(Object.fromEntries(KINEMES.map((k) => [k.id, k.period])), OLD);
  const spin = rotateSpinKineme(0.3);
  assert.equal(kinemeForLaw(spin, 2), spin, 'the ROTATE spin is the dial, not a library period');
  assert.equal(kinemesForLaw(undefined), LIVE_CLOCK_LAW >= 2 ? NOTE_KINEMES : KINEMES);
});

const contractOf = (ids, assetKineme, extra = {}) =>
  buildSceneContract({
    doc: { seed: 1, kinemeTime: 3.3, assetKineme, ...extra },
    resolvedLayers: [
      {
        id: 'L',
        isFx: false,
        items: ids.map((assetId, i) => ({
          assetId,
          x: 100 + i * 50,
          y: 100,
          scale: 2,
          rotation: 0,
          color: '#ffffff',
          accent: '#ff4444',
          alpha: 100,
          key: `L:${i}`,
          seedOffset: i,
        })),
      },
    ],
  });
const MAP = { mic_plus: 'rock', mic_arrow: 'rock+bob' };
const ASSETS = ['mic_plus', 'mic_arrow'];
const view = (law) => ({ musical: { pos: 6.25, bpm: 120, law } });
const periods = (c) => c.kinemes.flatMap((e) => [e.period, ...(e.b ? [e.b.period] : [])]);

ok('C table: the GPU kineme table plays the view\u2019s law; absent = the live law', () => {
  for (const law of [0, 1]) assert.deepEqual(periods(contractOf(ASSETS, MAP, view(law))).sort(), [2.4, 2.4, 3]);
  assert.deepEqual(periods(contractOf(ASSETS, MAP, view(2))).sort(), [2, 2, 4]);
  assert.deepEqual(contractOf(ASSETS, MAP), contractOf(ASSETS, MAP, view(LIVE_CLOCK_LAW)));
  for (const clockLaw of [1, 2])
    assert.deepEqual(
      contractOf(ASSETS, MAP, { clockLaw }),
      contractOf(ASSETS, MAP),
      'a still of a saved project plays the live law',
    );
  // regions join the same table
  const id = Object.keys(REGION_ASSETS).find((a) => REGION_ASSETS[a].regionKinemes);
  for (const [law, table] of [
    [1, KINEMES],
    [2, NOTE_KINEMES],
  ]) {
    const c = contractOf([id], {}, view(law));
    assert.ok(
      Object.values(c.regionAnim.assets[id]).some((s) => s > 0),
      `${id}: a region moves`,
    );
    for (const e of c.kinemes)
      assert.ok(
        table.some((k) => k.period === e.period && k.amp === e.amp),
        `law ${law}`,
      );
  }
});

ok('D phrases: law 2 phrase cycles = the GPU kineme\u2019s; a law change restarts the anchors', () => {
  const rock = KINEMES.find((k) => k.id === 'rock');
  const clock = createPhraseClock();
  const fc = createFrameClock({ law: 2 });
  for (let t = 0; t < 20000; t += 137) {
    const rec = fc.tick({ loopTimeMs: t, bpm: 120, kinemeRate: 1 });
    const c = clock.at(phraseViewOf(rec)).cyc.rock;
    const gpu = (rec.kinemeTime / kinemeForLaw(rock, 2).period) % 1;
    const d = Math.abs(c - gpu);
    assert.ok(Math.min(d, 1 - d) < 1e-9, `t=${t}: phrase ${c} vs gpu ${gpu}`);
  }
  const view1 = { pos: 41.7, bpm: 120, law: 1 };
  assert.equal(clock.at(view1).cyc.rock, createPhraseClock().at(view1).cyc.rock, 'v1 counts as a fresh v1 clock');
  assert.equal(phraseCycleAt(rock, musicalView(view1)), (41.7 / 5) % 1, 'law 1: rock in 5 beats, as recorded');
});

ok('E CPU: the Motion Core reference at node.law matches the table entry\u2019s pose, per law', () => {
  const names = Object.fromEntries(Object.entries(KINEME_KINDS).map(([k, v]) => [v, k]));
  for (const law of [0, 1, 2]) {
    for (const k of KINEMES.filter((x) => !x.regionOnly)) {
      const c = contractOf(['mic_plus'], { mic_plus: k.id }, view(law));
      const e = c.kinemes[0];
      const want = kinemePose({ kind: names[e.kind], period: e.period, amp: e.amp }, 3.3, 0.21);
      const got = getMotionSource(kinemeSourceId(k.id)).evaluate({ phase01: 0.21, law }, 3.3);
      assert.deepEqual(got, want, `${k.id} law ${law}`);
      if (law === LIVE_CLOCK_LAW)
        assert.deepEqual(
          getMotionSource(kinemeSourceId(k.id)).evaluate({ phase01: 0.21 }, 3.3),
          want,
          `${k.id}: a preview that names no law plays the live one`,
        );
    }
  }
});

ok('F strips: note cells are marked only under law 2 with a strip asset on stage', () => {
  const strip = Object.keys(ASSET_CELL_KINEME)[0];
  assert.equal(contractOf([strip], {}, view(2)).noteCells, true);
  assert.equal('noteCells' in contractOf([strip], {}, view(1)), false);
  assert.equal('noteCells' in contractOf(['mic_plus'], {}, view(2)), false);
  const renderer = readFileSync(new URL('../gl/renderer.mjs', import.meta.url), 'utf8');
  assert.ok(renderer.includes('cellPeriodForLaw(stripK, cellFrame.noteCells ? NOTE_PERIOD_LAW : 0)'));
});

ok('G playback: a v1 take keeps law 1 and its assemble times', () => {
  const r = createPerformanceRecorder({ clockLaw: 1 });
  r.onInput({ seed: 1, loopTimeMs: 0 });
  r.onOutput({ i: 0 });
  startPlayback(r.finish());
  const laid = overlayScene({ layers: [], seed: 1, breakSeq: { out: 0, in: 0 } });
  stopPlayback();
  assert.equal(laid.clockLaw, 1);
  assert.equal(laid.breakSeq.law, 1);
  assert.deepEqual(breakTimes(1), { settledAfter: 1.5 * 1.6, holdMax: 2 * 1.6 });
  assert.deepEqual(breakTimes(2), { settledAfter: 3, holdMax: 4 });
  const settle = (law) => {
    const t = createBreakTrigger();
    t.at({ out: 0, in: 0, law }, 0);
    t.at({ out: 1, in: 0, law }, 1);
    return t.at({ out: 1, in: 0, law }, 4.5);
  };
  assert.deepEqual(settle(1), [1, 1 + 3.2]);
  assert.deepEqual(settle(undefined), [1, -1e30], 'live (law 2): still out at 3.5 s, holds 4 s');
});

console.log(`kinemeNotePeriods.selfcheck: ok (${n} checks)`);
