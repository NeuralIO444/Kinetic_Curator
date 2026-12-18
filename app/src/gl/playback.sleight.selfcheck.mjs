// #2868 — Sleight moves to the play timeline. Motion law 2: the live stage plans no item morph (the loop's pixel
// dissolve is the live transition); playback plans the morph fresh for a law-2 take's board changes at the one
// playback MIX. A law 0/1 take keeps its recorded morph at its recorded MIX (ruling 2). reviewMorph is not touched
// (ruling 3). Run: node src/gl/playback.sleight.selfcheck.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createLiveResolver } from './liveResolve.mjs';
import { withResolveTap } from './resolveTap.mjs';
import {
  createPerformanceRecorder,
  frameHash,
  verifyPerformance,
  packPerformance,
  unpackPerformance,
} from './performanceFile.mjs';
import {
  startPlayback,
  stopPlayback,
  seekPlayback,
  playbackStep,
  overlayScene,
  setPlaybackMix,
  setPlaybackColorMode,
  getPlaybackTimeline,
  PLAYBACK_MIX_DEFAULT,
} from './playback.mjs';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';
import { LIVE_MOTION_LAW, lawFor } from '../engine/motionLaw.mjs';

let n = 0;
const ok = async (name, fn) => {
  await fn();
  n++;
  console.log(`  [ok] ${name}`);
};

const FRAMES = 420; // kept: 361 (to the last checkpoint) — room for a 3 s morph from frame 120
const CHANGE = 120; // the board-changing click: a seed roll at frame 120 moves the morph signature
const L = { id: 'a', name: 'a', visible: true, layerBlendMode: 'normal', layerOpacity: 1 };
const input = (f, law, mix) => ({
  layers: [L],
  activeLayerId: 'a',
  layerSnapshots: {},
  seed: f < CHANGE ? 1234 : 5678,
  seedOffsets: null,
  paletteId: 'praystation',
  userPalettes: [],
  caGrid: null,
  enabledAssets: null,
  assetWeightOverrides: {},
  customAssets: [],
  lockedParams: {},
  quality: 'high',
  loopTimeMs: (f * 1000) / 60,
  dtSec: 1 / 60,
  beatMs: 500,
  mixSeconds: mix,
  scaleMul: 1,
  alphaBoost: 0,
  effectiveScale: [0.5, 1.5],
  effectiveAlpha: [20, 100],
  phraseWrapGen: 0,
  attractor: null,
  world: null,
  motionLaw: law,
  layoutParams: { ...DEFAULT_LAYOUT_PARAMS, mode: 'grid', count: 60 },
});

/** Record a take live, the way the loop does: a resolver on the live law, every frame stamped with `law`. */
async function recordTake(law, mix) {
  const rec = createPerformanceRecorder({ motionLaw: law });
  const live = createLiveResolver();
  const hashes = [];
  for (let f = 0; f < FRAMES; f++) {
    const i = input(f, law, mix);
    rec.onInput(i);
    const o = live.resolveLayers(i);
    rec.onOutput(o);
    hashes.push(frameHash(o));
  }
  const take = await unpackPerformance(await packPerformance(rec.finish()));
  // a take keeps the frames up to its last checkpoint (241 of 300 here); playback holds its end frame after that
  return { take, hashes: hashes.slice(0, take.frames) };
}

/**
 * Play a take through the real seam. Returns the played hashes and how many frames are in transition: the played frame
 * against the same input with no playback morph (what the live stage shows for it).
 */
function play(take, { seekTo = null } = {}) {
  const FR = take.frames;
  assert.equal(startPlayback(take), true);
  const r = withResolveTap(createLiveResolver);
  const plain = createLiveResolver();
  const hashes = [];
  let moving = 0;
  let first = -1;
  for (let f = 0; f < FR; f++) {
    if (seekTo !== null && f === seekTo) seekPlayback(seekTo);
    const o = r.resolveLayers({});
    hashes.push(frameHash(o));
  }
  stopPlayback();
  // the plain twin: the same played inputs, playbackMorph removed
  assert.equal(startPlayback(take), true);
  for (let f = 0; f < FR; f++) {
    const s = playbackStep({});
    const { playbackMorph: _drop, ...bare } = s.input;
    const h = frameHash(plain.resolveLayers(bare));
    if (seekTo === null && h !== hashes[f]) {
      moving++;
      if (first < 0) first = f;
    }
  }
  stopPlayback();
  return { hashes, moving, first };
}

const law1 = await recordTake(1, 1.5);
const law2 = await recordTake(LIVE_MOTION_LAW, 1.5);

await ok('S1 new takes stamp law 2; law 2 keeps the stage plain, law 0/1 morph live', () => {
  assert.equal(LIVE_MOTION_LAW, 2);
  assert.equal(law2.take.motionLaw, 2, 'a take recorded on the live law carries v2');
  assert.deepEqual([lawFor(0).liveMorph, lawFor(1).liveMorph, lawFor(2).liveMorph], [true, true, false]);
});

await ok(
  'S2 a law-1 take verifies and replays its recorded morph at its recorded MIX, whatever the timeline MIX',
  () => {
    assert.ok(verifyPerformance(law1.take).ok, 'the law-1 take verifies');
    const plainLive = createLiveResolver();
    let liveMoving = 0;
    for (let f = 0; f < law1.hashes.length; f++) {
      const h = frameHash(plainLive.resolveLayers({ ...input(f, 1, 1.5), mixSeconds: 0, motionLaw: 0 }));
      if (h !== law1.hashes[f]) liveMoving++;
    }
    assert.ok(liveMoving > 60, `the law-1 take morphed live (${liveMoving} frames)`);
    for (const mix of [0.5, 3, 8]) {
      setPlaybackMix(mix);
      const { hashes } = play(law1.take);
      const bad = hashes.map((h, i) => (h !== law1.hashes[i] ? i : -1)).filter((i) => i >= 0);
      assert.deepEqual(bad, [], `MIX ${mix}: the law-1 take plays exactly as recorded`);
    }
    setPlaybackMix(PLAYBACK_MIX_DEFAULT);
  },
);

await ok('S3 a law-2 take: no live morph (it verifies), playback morphs from the click at the playback MIX', () => {
  assert.ok(verifyPerformance(law2.take).ok, 'the law-2 take verifies');
  const plainLive = createLiveResolver();
  for (let f = 0; f < law2.hashes.length; f++) {
    const h = frameHash(plainLive.resolveLayers({ ...input(f, 2, 0) }));
    assert.equal(h, law2.hashes[f], `frame ${f}: the live stage planned no item morph (MIX ignored under law 2)`);
  }
  const lens = {};
  for (const mix of [1, 2, 3]) {
    setPlaybackMix(mix);
    const { moving, first } = play(law2.take);
    assert.equal(first, CHANGE, `MIX ${mix}: the morph starts on the click frame`);
    lens[mix] = moving;
    assert.ok(Math.abs(moving - mix * 60) <= 2, `MIX ${mix}: ${moving} frames in transition, ~${mix * 60} expected`);
  }
  assert.ok(lens[1] < lens[2] && lens[2] < lens[3], 'a longer playback MIX is a longer morph');
  setPlaybackMix(PLAYBACK_MIX_DEFAULT);
});

await ok('S4 the same take at the same playback MIX plays identical frames — again, and after a seek mid-morph', () => {
  setPlaybackMix(2);
  const a = play(law2.take).hashes;
  const b = play(law2.take).hashes;
  assert.deepEqual(a, b, 'two plays, one picture');
  const seekAt = CHANGE + 30; // inside the 2 s morph
  const c = play(law2.take, { seekTo: seekAt }).hashes;
  assert.deepEqual(c.slice(seekAt), a.slice(seekAt), 'a seek lands on the same morph frames');
  setPlaybackMix(PLAYBACK_MIX_DEFAULT);
});

await ok('S5 the timeline: MIX default and range; the set-level colour override and its stand-down', () => {
  assert.equal(PLAYBACK_MIX_DEFAULT, 2, 'Choice for Matt: the default playback MIX');
  assert.equal(getPlaybackTimeline().mixSeconds, 2);
  assert.equal(setPlaybackMix(99), 8);
  assert.equal(setPlaybackMix('x'), 2);
  assert.equal(setPlaybackColorMode('nope'), null);
  startPlayback(law2.take);
  const state = { colorMode: 'FADE', motionLaw: 2 };
  assert.equal(overlayScene(state).colorMode, law2.take.colorMode ?? 'FADE', 'null: each take plays its own mode');
  assert.equal(overlayScene(state).playbackActive, true, 'the loop sees playback (its live dissolve stands down)');
  setPlaybackColorMode('WASH');
  assert.equal(overlayScene(state).colorMode, 'WASH', 'the override lays over every take');
  assert.equal(playbackStep({}).input.stateWave, true, 'WASH rides the state wave into the planned morph');
  setPlaybackColorMode('INJECT');
  assert.ok(!('stateWave' in playbackStep({}).input), 'another override clears it');
  setPlaybackColorMode(null);
  stopPlayback();
  assert.equal(overlayScene(state), state, 'not playing: identity');
});

await ok('S6 the fence: the granted sites only; reviewMorph reads neither the law row nor the playback MIX', () => {
  const resolve = readFileSync(new URL('./liveResolve.mjs', import.meta.url), 'utf8');
  // Matt's grant: liveResolve 2192–2245 (the board-change morph branch). Every mention of the law row or the playback
  // MIX sits in one five-line span there.
  const at = resolve.split('\n').flatMap((l, i) => (/playbackMorph|liveMorph/.test(l) ? [i + 1] : []));
  assert.equal(at.length, 4, 'two names, two lines each (comment + code)');
  assert.ok(at.at(-1) - at[0] <= 5, `one site, not scattered: lines ${at.join(', ')}`);
  const review = resolve.slice(resolve.indexOf('// stamps input.reviewMorph'));
  assert.ok(!/playbackMorph|liveMorph/.test(review.slice(0, 4000)), 'reviewMorph is untouched (ruling 3)');
  const loop = readFileSync(new URL('./liveLoop.mjs', import.meta.url), 'utf8');
  assert.equal((loop.match(/s\.playbackActive/g) || []).length, 1, 'the loop reads playback at the dissolve only');
});

console.log(`playback.sleight.selfcheck: ${n} checks passed`);
