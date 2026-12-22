// node src/gl/motionTransitions.selfcheck.mjs
// teamLab TL1.2 (#2733, epic #2717, slice #2718) — the motion law's TRANSITION rows bind, and the replay law holds.
//
// Matt's rulings (2026-12-12, on #2733): this slice owns liveResolve.mjs; liveLoop.mjs is unfenced for ONE line (the
// resolver input carries the BEAT clock's beat, `beatMs`); the MIX floor is the stored value's minimum and the
// resolver floors again at play; nothing rewrites a stored value on load; BEAT's glitch zone retires (R1).
//
// One scripted session (the same inputs) runs through a v0 resolver and a v1 resolver side by side. v0 is today's
// instrument; v1 is the law. A transition's LANDING is the first frame the v1 stage equals the v0 stage again (v0 has
// either snapped already or landed its own, shorter, transition), so every duration below is measured, not assumed.
//
//   A  the arithmetic: lawMixSeconds / lawSqueezedSeconds / lawBeatHardCut are today's exactly under v0, floor under v1
//   B  the stage under v1: a chip click at MIX 0 dissolves over the floor; a SHUFFLE (seed) at MIX 0 dissolves over
//      the floor; a mashed run of presses lands no sooner than one beat after the last press — and under v0 each of
//      those is still exactly today's (the click and the shuffle cut, the mash lands at ×0.5 of MIX)
//   C  the replay law, both ways: a v1 take verifies under v1 and FAILS when relabelled v0; a v0 take verifies under
//      v0 and FAILS when relabelled v1 — the stamp, not the build, decides. Playback (the live resolver) plays each
//      take under its own law, seek catch-up included; the retro ring stamps its law; the fixture refresher re-records
//      under the take's law
//   D  the store: the BEAT clock never writes a hard cut under v1 (fast tempos give the floor), the MIX setter floors
//      at max(1 beat, 0.75 s) for the current tempo, a value above the floor passes untouched
//   E  the loop's one line: the resolver input carries beatMs = 60000 / BPM
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLiveResolver } from './liveResolve.mjs';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';
import { createPerformanceRecorder, verifyPerformance, createHashChain } from './performanceFile.mjs';
import { startPlayback, playbackStep, seekPlayback, stopPlayback } from './playback.mjs';
import { createRetroCapture } from './retroCapture.mjs';
import { refreshCheckpoints } from '../../scripts/refreshFixtureCheckpoints.mjs';
import { lawStoredMixSeconds, sanitizeMixSeconds } from './paletteMix.mjs';
import { beatSeconds, BEAT_GLITCH_CEILING_S } from './beatClock.mjs';
import {
  LIVE_MOTION_LAW,
  lawFor,
  lawMixSeconds,
  lawSqueezedSeconds,
  lawBeatHardCut,
  mixFloorSecondsFor,
} from '../engine/motionLaw.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const V0 = lawFor(0);
const V1 = lawFor(1);
const FPS = 60;
const FRAME_MS = 1000 / FPS;

let passed = 0;
function ok(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}
console.log('motionTransitions.selfcheck');

// ── the script ───────────────────────────────────────────────────────────────────────────────────────────────────
// Phase 1 (MIX 0, 120 BPM): a chip click scatter → grid at CLICK.
// Phase 2 (MIX 0, 120 BPM): a SHUFFLE — the seed changes, focusSwap false — at SHUFFLE.
// Phase 3 (MIX 1 s, 60 BPM): four presses (seed changes) 100 ms apart, the last at MASH_LAST.
const CLICK = 30;
const SHUFFLE = 120;
const MASH = [210, 216, 222, 228];
const MASH_LAST = MASH[MASH.length - 1];
const FRAMES = 330;
const BEAT_120 = 500;
const BEAT_60 = 1000;

function seedAt(f) {
  if (f < SHUFFLE) return 1234;
  if (f < MASH[0]) return 777;
  let s = 777;
  for (const m of MASH) if (f >= m) s += 1;
  return s;
}

function inputAt(f) {
  const phase3 = f >= MASH[0] - 30; // MIX and BEAT change a beat ahead of the mash, while nothing is moving
  return {
    layers: [
      { id: 'lyr-a', name: 'A', visible: true, layerBlendMode: 'normal', layerOpacity: 1 },
      { id: 'lyr-fx', name: 'FX', visible: true, type: 'fx', layerBlendMode: 'normal', layerOpacity: 1 },
    ],
    activeLayerId: 'lyr-a',
    layerSnapshots: {},
    seed: seedAt(f),
    paletteId: 'bone',
    paletteOverrides: null,
    userPalettes: [],
    layoutParams: {
      ...DEFAULT_LAYOUT_PARAMS,
      mode: f < CLICK ? 'scatter' : 'grid',
      count: 24,
      lifeDrift: 0,
      kinemeBreath: 0,
      kinemeDrift: 0,
    },
    caGrid: null,
    enabledAssets: null,
    assetWeightOverrides: {},
    customAssets: [],
    quality: 'balanced',
    lockedParams: {},
    batchPaused: false,
    focusSwap: false,
    loopTimeMs: f * FRAME_MS,
    dtSec: 1 / FPS,
    perfClampOverride: null,
    perfTier1: false,
    assetThin: false,
    slowRender: false,
    scaleMul: 1,
    alphaBoost: 0,
    effectiveScale: [0.5, 1.5],
    effectiveAlpha: [20, 100],
    phraseWrapGen: 0,
    attractor: null,
    mixSeconds: phase3 ? 1 : 0,
    beatMs: phase3 ? BEAT_60 : BEAT_120,
  };
}

const INPUTS = Array.from({ length: FRAMES }, (_, f) => inputAt(f));
const itemsOf = (out) => JSON.stringify(out.find((l) => l.id === 'lyr-a').items);

/** The presented stage of lyr-a, every frame, under one law. */
function run(motionLaw) {
  const r = createLiveResolver({ motionLaw });
  try {
    return INPUTS.map((inp) => itemsOf(r.resolveLayers(inp)));
  } finally {
    r.dispose();
  }
}

const S0 = run(0);
const S1 = run(1);
const S1again = run(1);
/** The same script with every MIX at 0 under v0: each frame presents its raw target at once (the landing reference). */
const CUT = (() => {
  const r = createLiveResolver({ motionLaw: 0 });
  try {
    return INPUTS.map((inp) => itemsOf(r.resolveLayers({ ...inp, mixSeconds: 0 })));
  } finally {
    r.dispose();
  }
})();

/** First frame ≥ from where v1's stage equals v0's and stays equal through `until` (exclusive). */
function landing(from, until) {
  for (let f = from; f < until; f++) {
    let held = true;
    for (let g = f; g < until; g++)
      if (S1[g] !== S0[g]) {
        held = false;
        break;
      }
    if (held) return f;
  }
  return null;
}
/** The frame a transition of `sec` seconds started at `start` lands (the resolver: raw = elapsed / dur ≥ 1). */
const landsAt = (start, sec) => {
  let f = start;
  while ((f * FRAME_MS - start * FRAME_MS) / (sec * 1000) < 1) f += 1; // the resolver's own arithmetic
  return f;
};
/**
 * A measured landing is the law's duration to the frame: the stage can equal its target one frame before the
 * bookkeeping lands (elapsed/dur = 0.9999999999999997 eases to exactly 1), never later and never sooner than that.
 */
function assertLands(L, start, sec, what) {
  const want = landsAt(start, sec);
  assert.ok(
    L === want || L === want - 1,
    `${what}: lands on frame ${L}, the law says ${want} (${sec} s after ${start})`,
  );
}

// ── A ────────────────────────────────────────────────────────────────────────────────────────────────────────────
ok('A1 under v0 the arithmetic is today’s exactly (the replay law depends on it)', () => {
  const vals = [0, -1, 0.0001, 0.25, 0.5, 0.75, 1, 2.5, 8, 9, NaN, '0.6', null, undefined, Infinity];
  for (const v of vals)
    for (const beatMs of [null, 0, 200, 500, 1000, NaN])
      assert.ok(Object.is(lawMixSeconds(V0, v, beatMs), Math.max(0, Number(v) || 0)), `mix ${String(v)}`);
  for (const mix of [0, 0.4, 1, 2])
    for (const sq of [1, 0.65, 0.5])
      for (const beatMs of [null, 300, 1000])
        assert.ok(Object.is(lawSqueezedSeconds(V0, mix, sq, beatMs), mix * sq), `squeeze ${mix}×${sq}`);
  for (const bpm of [30, 60, 120, 160, 161, 200, 300])
    assert.strictEqual(lawBeatHardCut(V0, beatSeconds(bpm)), beatSeconds(bpm) < BEAT_GLITCH_CEILING_S, `bpm ${bpm}`);
  for (const v of [0, 0.3, 1, 8, 9, -2, NaN])
    assert.strictEqual(lawStoredMixSeconds(v, 120, V0), sanitizeMixSeconds(v));
});

ok('A2 under v1 the floors are max(1 beat, 0.75 s) for MIX and one beat for a squeeze; BEAT never hard-cuts', () => {
  assert.strictEqual(mixFloorSecondsFor(V1, 500), 0.75, '120 BPM: a beat is 0.5 s, the 0.75 s floor stands');
  assert.strictEqual(mixFloorSecondsFor(V1, 1000), 1, '60 BPM: a beat is 1 s, the beat floor stands');
  assert.strictEqual(mixFloorSecondsFor(V1, 200), 0.75, '300 BPM');
  assert.strictEqual(mixFloorSecondsFor(V1, null), 0.75, 'beat unknown: the seconds floor alone');
  assert.strictEqual(lawMixSeconds(V1, 0, 500), 0.75);
  assert.strictEqual(lawMixSeconds(V1, 2, 500), 2, 'a MIX above the floor is untouched');
  assert.strictEqual(lawSqueezedSeconds(V1, 1, 0.5, 1000), 1, '60 BPM: ×0.5 of 1 s floors at one beat');
  assert.strictEqual(lawSqueezedSeconds(V1, 2, 0.65, 1000), 1.3, 'above the floor the squeeze is untouched');
  for (const bpm of [30, 120, 160, 200, 300]) assert.strictEqual(lawBeatHardCut(V1, beatSeconds(bpm)), false);
});

// ── B ────────────────────────────────────────────────────────────────────────────────────────────────────────────
ok('B0 both laws are deterministic on the script, and nothing differs before the first transition', () => {
  assert.deepStrictEqual(S1again, S1, 'v1 replays itself');
  for (let f = 0; f < CLICK; f++) assert.strictEqual(S1[f], S0[f], `frame ${f}`);
});

ok('B1 a chip click at MIX 0: v0 cuts in one frame; v1 dissolves over the floor (0.75 s at 120 BPM) and lands', () => {
  assert.notStrictEqual(S0[CLICK], S0[CLICK - 1], 'v0: the click changes the stage on the click frame (a cut)');
  assert.strictEqual(S1[CLICK], S0[CLICK - 1], 'v1: the click frame still shows the old stage (t = 0)');
  const L = landing(CLICK, SHUFFLE);
  assertLands(L, CLICK, mixFloorSecondsFor(V1, BEAT_120), 'v1 click');
  for (let f = CLICK + 1; f < L; f++) {
    assert.notStrictEqual(S1[f], S0[CLICK - 1], `frame ${f}: not the old stage`);
    assert.notStrictEqual(S1[f], S0[f], `frame ${f}: not the new stage — a dissolve, never a cut`);
  }
});

ok('B2 a SHUFFLE (seed) at MIX 0: v0 re-rolls in one frame; v1 dissolves over the floor and lands', () => {
  assert.notStrictEqual(S0[SHUFFLE], S0[SHUFFLE - 1], 'v0: the shuffle cuts');
  assert.strictEqual(S1[SHUFFLE], S0[SHUFFLE - 1], 'v1: the shuffle frame still shows the old stage');
  const L = landing(SHUFFLE, MASH[0] - 30);
  assertLands(L, SHUFFLE, mixFloorSecondsFor(V1, BEAT_120), 'v1 shuffle');
  for (let f = SHUFFLE + 1; f < L; f++) assert.notStrictEqual(S1[f], S0[f], `frame ${f}: mid-dissolve`);
});

ok('B3 a mashed run of presses at MIX 1 s, 60 BPM: v0 lands at ×0.5 of MIX; v1 never sooner than one beat', () => {
  // v0's own landing: the fourth press squeezes to max(0.5, 0.65³) = 0.5 → 0.5 s after the last press. Measured
  // against CUT, the same script with every MIX at 0 under v0 (each frame shows its raw target at once): a transition
  // has landed on the first frame its stage equals the raw target and stays there.
  const settled = (S, from) => {
    for (let f = from; f < FRAMES; f++) {
      let held = true;
      for (let g = f; g < FRAMES; g++)
        if (S[g] !== CUT[g]) {
          held = false;
          break;
        }
      if (held) return f;
    }
    return null;
  };
  const v0Land = settled(S0, MASH_LAST);
  assertLands(v0Land, MASH_LAST, 1 * 0.5, 'v0 mash (today’s ×0.5 squeeze floor)');
  const L = settled(S1, MASH_LAST);
  assert.strictEqual(lawSqueezedSeconds(V1, 1, 0.5, BEAT_60), 1, 'one beat at 60 BPM is 1 s');
  assertLands(L, MASH_LAST, 1, 'v1 mash (one beat)');
  assert.ok(L > v0Land + 20, 'v1 holds the mash visibly longer than v0');
  for (let f = MASH_LAST + 1; f < L; f++) assert.notStrictEqual(S1[f], CUT[f], `frame ${f}: not yet on its target`);
});

// ── C ────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** Record the script under one law: the resolver runs `law`, the recorder stamps it. */
function record(law) {
  const r = createLiveResolver({ motionLaw: law });
  const rec = createPerformanceRecorder({ motionLaw: law });
  try {
    for (const inp of INPUTS) {
      rec.onInput(inp);
      rec.onOutput(r.resolveLayers(inp));
    }
  } finally {
    r.dispose();
  }
  return rec.finish();
}
const TAKE_V1 = record(1);
const TAKE_V0 = record(0);

ok('C1 replay law, both ways: each take verifies under its own stamp and fails under the other', () => {
  assert.strictEqual(TAKE_V1.motionLaw, 1, 'a v1 take carries the stamp');
  assert.ok(!('motionLaw' in TAKE_V0), 'a v0 take carries no key');
  assert.deepStrictEqual(TAKE_V1.inputs, TAKE_V0.inputs, 'same inputs: only the law differs');
  assert.notDeepStrictEqual(TAKE_V1.checkpoints, TAKE_V0.checkpoints, 'the law changes the outputs');
  const v1 = verifyPerformance(TAKE_V1);
  const v0 = verifyPerformance(TAKE_V0);
  assert.ok(v1.ok && v1.checked === TAKE_V1.checkpoints.length, 'v1 take replays under v1');
  assert.ok(v0.ok && v0.checked === TAKE_V0.checkpoints.length, 'v0 take replays under v0');
  const v1as0 = verifyPerformance({ ...TAKE_V1, motionLaw: 0 });
  const v0as1 = verifyPerformance({ ...TAKE_V0, motionLaw: 1 });
  assert.strictEqual(v1as0.ok, false, 'the v1 take relabelled v0 does NOT verify');
  assert.strictEqual(v0as1.ok, false, 'the v0 take relabelled v1 does NOT verify');
  assert.strictEqual(v0as1.firstMismatchFrame, 60, 'the first checkpoint after the click is where they part');
});

/** Play a take through the LIVE resolver (the live law) the way the loop does, hashing every played frame. */
function playThroughLive(take) {
  assert.strictEqual(startPlayback(take), true);
  const live = createLiveResolver(); // the loop's resolver: the live law
  const chain = createHashChain(null);
  const marks = new Map();
  const want = new Map(take.checkpoints.map((c) => [c.frame, c.hash]));
  const laws = new Set();
  try {
    for (let f = 0; f < take.frames; f++) {
      const pb = playbackStep({});
      laws.add(pb.input.motionLaw);
      chain.push(live.resolveLayers(pb.input));
      if (want.has(f)) marks.set(f, chain.value() === want.get(f));
    }
  } finally {
    live.dispose();
    stopPlayback();
  }
  return { marks, laws };
}

ok('C2 playback on the live (v1) resolver plays each take under its own law, every checkpoint', () => {
  assert.strictEqual(LIVE_MOTION_LAW, 1);
  for (const [take, law] of [
    [TAKE_V0, 0],
    [TAKE_V1, 1],
  ]) {
    const { marks, laws } = playThroughLive(take);
    assert.deepStrictEqual([...laws], [law], `every played frame names law ${law}`);
    assert.strictEqual(marks.size, take.checkpoints.length);
    assert.ok([...marks.values()].every(Boolean), `the law-${law} take plays onto every checkpoint`);
  }
});

ok('C3 a seek’s catch-up frames carry the take’s law too', () => {
  for (const [take, law] of [
    [TAKE_V0, 0],
    [TAKE_V1, 1],
  ]) {
    assert.strictEqual(startPlayback(take), true);
    try {
      seekPlayback(100);
      const pb = playbackStep({});
      assert.ok(pb.rewind && Array.isArray(pb.catchUp) && pb.catchUp.length === 100, 'a rewind with catch-up');
      assert.ok(
        pb.catchUp.every((i) => i.motionLaw === law),
        `catch-up frames name law ${law}`,
      );
      assert.strictEqual(pb.input.motionLaw, law);
    } finally {
      stopPlayback();
    }
  }
});

ok('C4 the retro ring stamps the law its resolver ran, and its take verifies', () => {
  const ring = createRetroCapture({ snapshotProvider: () => null });
  const r = createLiveResolver();
  try {
    for (const inp of INPUTS) {
      ring.onInput(inp);
      ring.onOutput(r.resolveLayers(inp));
    }
  } finally {
    r.dispose();
  }
  const perf = ring.saveLast(FRAMES);
  assert.ok(perf, 'the ring saved a take');
  assert.strictEqual(perf.motionLaw, LIVE_MOTION_LAW, 'stamped with the live law');
  assert.strictEqual(verifyPerformance(perf).ok, true, 'and it verifies under that law');
  assert.throws(() => createRetroCapture({ snapshotProvider: () => null, motionLaw: 9 }), /not a known law version/);
});

ok('C5 the fixture refresher re-records each take under its own law (nothing to refresh on either)', () => {
  assert.deepStrictEqual(refreshCheckpoints(TAKE_V0).checkpoints, TAKE_V0.checkpoints);
  assert.deepStrictEqual(refreshCheckpoints(TAKE_V1).checkpoints, TAKE_V1.checkpoints);
});

// ── D ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const { useStore } = await import('../state/store.js');
const store = () => useStore.getState();

ok('D1 the BEAT clock never writes a hard cut under v1: fast tempos give the floor, slow ones keep 2 beats', () => {
  for (const [bpm, want] of [
    [30, 4],
    [60, 2],
    [120, 1],
    [160, 0.75],
    [161, 0.75],
    [200, 0.75],
    [300, 0.75],
  ]) {
    store().setBeatBpm(bpm);
    assert.strictEqual(store().paletteMixSeconds, want, `${bpm} BPM → ${want} s (v0 cut past 160)`);
  }
});

ok('D2 the MIX setter floors at max(1 beat, 0.75 s) for the current tempo; above the floor passes untouched', () => {
  store().setBeatBpm(120);
  store().setPaletteMixSeconds(0);
  assert.strictEqual(store().paletteMixSeconds, 0.75, '120 BPM: 0 → 0.75 s');
  store().setBeatBpm(60);
  store().setPaletteMixSeconds(0);
  assert.strictEqual(store().paletteMixSeconds, 1, '60 BPM: 0 → one beat (1 s)');
  store().setPaletteMixSeconds(0.9);
  assert.strictEqual(store().paletteMixSeconds, 1, '60 BPM: 0.9 → 1 s');
  store().setPaletteMixSeconds(3);
  assert.strictEqual(store().paletteMixSeconds, 3, 'above the floor');
  store().setPaletteMixSeconds(99);
  assert.strictEqual(store().paletteMixSeconds, 8, 'the 8 s ceiling still holds');
});

// ── E ────────────────────────────────────────────────────────────────────────────────────────────────────────────
ok('E1 the loop’s one line: the resolver input carries the BEAT clock’s beat', () => {
  const loop = readFileSync(join(HERE, 'liveLoop.mjs'), 'utf8');
  const call = loop.slice(loop.indexOf('resolver.resolveLayers({'));
  const body = call.slice(0, call.indexOf('\n    });'));
  assert.ok(
    /\n {6}beatMs: clockRec\.bpm > 0 \? 60000 \/ clockRec\.bpm : null,/.test(body),
    'beatMs rides the resolver input, at the tempo in force (BC4 #2816)',
  );
});

console.log(`motionTransitions.selfcheck: ${passed} checks passed`);
