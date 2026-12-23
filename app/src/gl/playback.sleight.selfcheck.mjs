// #2868 — the play timeline's own transitions. The live stage glides as it did (Matt, 2026-12-22: "Keep the glide, add the
// timeline"); a take recorded since plays its board changes at the timeline's one MIX; an older take plays as recorded.
// Run: node src/gl/playback.sleight.selfcheck.mjs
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
  getPlayback,
  startPlayback,
  stopPlayback,
  seekPlayback,
  playbackStep,
  overlayScene,
  setPlaybackMix,
  setPlaybackColorMode,
  setPlaybackStops,
  getPlaybackTimeline,
  PLAYBACK_MIX_DEFAULT,
} from './playback.mjs';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';
import { LIVE_MOTION_LAW } from '../engine/motionLaw.mjs';

let n = 0;
const ok = async (name, fn) => {
  await fn();
  n++;
  console.log(`  [ok] ${name}`);
};

const FRAMES = 420; // kept: 361 (to the last checkpoint) — room for a 3 s morph from frame 120
const CHANGE = 120; // the board-changing click: a seed roll at frame 120 moves the morph signature
const L = { id: 'a', name: 'a', visible: true, layerBlendMode: 'normal', layerOpacity: 1 };
const input = (f, sleight, mix) => ({
  ...(sleight ? { sleight: 1 } : {}),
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
  motionLaw: LIVE_MOTION_LAW,
  layoutParams: { ...DEFAULT_LAYOUT_PARAMS, mode: 'grid', count: 60 },
});

/** Record a take live, the way the loop does: `sleight` = as the loop stamps it now; without = a take from before. */
async function recordTake(sleight, mix) {
  const rec = createPerformanceRecorder();
  const live = createLiveResolver();
  const hashes = [];
  for (let f = 0; f < FRAMES; f++) {
    const i = input(f, sleight, mix);
    rec.onInput(i);
    const o = live.resolveLayers(i);
    rec.onOutput(o);
    hashes.push(frameHash(o));
  }
  const take = await unpackPerformance(await packPerformance(rec.finish()));
  // a take keeps the frames up to its last checkpoint (241 of 300 here); playback holds its end frame after that
  return { take, hashes: hashes.slice(0, take.frames) };
}

/** Play a take through the real seam: the played hashes. */
function play(take, { seekTo = null } = {}) {
  assert.equal(startPlayback(take), true);
  const r = withResolveTap(createLiveResolver);
  const hashes = [];
  for (let f = 0; f < take.frames; f++) {
    if (seekTo !== null && f === seekTo) seekPlayback(seekTo);
    hashes.push(frameHash(r.resolveLayers({})));
  }
  stopPlayback();
  return hashes;
}
/** How long the change at CHANGE glides: the frames until the picture is the one a cut would show. */
function glides(hashes, cut) {
  let last = CHANGE - 1;
  hashes.forEach((h, f) => {
    if (h !== cut[f]) last = f;
  });
  return last + 1 - CHANGE;
}

const LIVE_MIX = 1.5;
const now = await recordTake(true, LIVE_MIX);
const before = await recordTake(false, LIVE_MIX);
// the same take with no glide at all (a v0 frame at MIX 0 cuts), to measure a glide against
const cutter = createLiveResolver();
const cut = now.hashes.map((_, f) => frameHash(cutter.resolveLayers({ ...input(f, true, 0), motionLaw: 0 })));

await ok('S1 the live stage still glides at the live MIX, and the take verifies as it was played', () => {
  const live = glides(now.hashes, cut);
  assert.ok(Math.abs(live - LIVE_MIX * 60) <= 2, `live: ${live} frames, ~${LIVE_MIX * 60}`);
  assert.deepEqual(now.hashes, before.hashes, 'the stamp changes nothing on the live stage');
  assert.ok(verifyPerformance(now.take).ok);
});

await ok('S2 a take from before plays exactly as recorded, whatever the timeline says', () => {
  for (const mix of [0.75, 3, 8]) {
    setPlaybackMix(mix);
    setPlaybackColorMode('WASH');
    assert.deepEqual(play(before.take), before.hashes, `MIX ${mix}`);
  }
  setPlaybackMix(PLAYBACK_MIX_DEFAULT);
  setPlaybackColorMode(null);
});

await ok('S3 a take from now glides at the one timeline MIX, from the frame of the change', () => {
  for (const mix of [1, 2, 3]) {
    setPlaybackMix(mix);
    const hashes = play(now.take);
    assert.deepEqual(hashes.slice(0, CHANGE), cut.slice(0, CHANGE), 'before the change: the same picture');
    const frames = glides(hashes, cut);
    assert.ok(Math.abs(frames - mix * 60) <= 2, `MIX ${mix}: ${frames} frames, ~${mix * 60}`);
  }
  setPlaybackMix(PLAYBACK_MIX_DEFAULT);
});

await ok('S4 the same take at the same MIX is the same frames: again, and after a seek inside the glide', () => {
  const a = play(now.take);
  assert.deepEqual(play(now.take), a);
  const at = CHANGE + 30;
  assert.deepEqual(play(now.take, { seekTo: at }).slice(at), a.slice(at));
});

await ok('S5 the settings: 2 s until set, the MIX range, one colour mode over the take or its own', () => {
  assert.deepEqual(getPlaybackTimeline(), { mixSeconds: 2, stops: 0, colorMode: null });
  assert.equal(setPlaybackMix(99), 8);
  assert.equal(setPlaybackMix('x'), 2);
  assert.equal(setPlaybackColorMode('nope'), null);
  const state = { colorMode: 'FADE', paletteMixSeconds: 0.75 };
  startPlayback(now.take);
  assert.equal(getPlayback().onTimeline, true);
  assert.equal(overlayScene(state).colorMode, now.take.colorMode ?? 'FADE', "TAKE: the take's own mode");
  assert.equal(overlayScene(state).paletteMixSeconds, 2, 'colour changes run at the timeline MIX too');
  setPlaybackColorMode('WASH');
  assert.equal(overlayScene(state).colorMode, 'WASH');
  assert.equal(playbackStep({}).input.stateWave, true, 'WASH: the glide rides the wave');
  setPlaybackColorMode('INJECT');
  assert.ok(!('stateWave' in playbackStep({}).input));
  startPlayback(before.take);
  assert.equal(getPlayback().onTimeline, false);
  assert.equal(overlayScene(state).colorMode, before.take.colorMode ?? 'FADE');
  assert.equal(overlayScene(state).paletteMixSeconds, 0.75, 'an older take takes nothing from the timeline');
  setPlaybackColorMode(null);
  stopPlayback();
  assert.equal(overlayScene(state), state, 'not playing: identity');
});

await ok(
  'S7 STOPS (#2980): 0 is the glide as it was; with stops it is longer, repeats and seeks the same, old takes ignore it',
  () => {
    const plain = play(now.take);
    assert.equal(setPlaybackStops(9), 3);
    assert.equal(setPlaybackStops('x'), 0);
    assert.deepEqual(play(now.take), plain);
    for (const stops of [1, 2, 3]) {
      setPlaybackStops(stops);
      const a = play(now.take);
      assert.deepEqual(a.slice(0, CHANGE), plain.slice(0, CHANGE), 'before the change: the same picture');
      const frames = glides(a, cut);
      const want = Math.min(2 * (1 + 0.5 * stops) * 60, now.take.frames - CHANGE);
      assert.ok(Math.abs(frames - want) <= 2, `${stops} stops: ${frames} frames, ~${want}`);
      const at = CHANGE + 60;
      assert.deepEqual(play(now.take, { seekTo: at }).slice(at), a.slice(at), 'a seek lands on the same frames');
      assert.deepEqual(play(before.take), before.hashes, 'an older take plays as recorded');
    }
    setPlaybackStops(0);
  },
);

await ok('S6 wired: the loop stamps the take, and the strip sets the timeline', () => {
  const loop = readFileSync(new URL('./liveLoop.mjs', import.meta.url), 'utf8');
  assert.match(loop, /resolver\.resolveLayers\(\{\s*sleight: 1,/);
  const strip = readFileSync(new URL('../components/TakeStrip.jsx', import.meta.url), 'utf8');
  assert.match(strip, /\{pb\.onTimeline && <TimelineMix \/>\}/);
  assert.match(strip, /setPlaybackMix\(v\)/);
  assert.match(strip, /setPlaybackColorMode\(next\)/);
  assert.match(strip, /setPlaybackStops\(/);
});

console.log(`playback.sleight.selfcheck: ${n} checks passed`);
