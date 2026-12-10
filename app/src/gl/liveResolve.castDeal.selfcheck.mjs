// node src/gl/liveResolve.castDeal.selfcheck.mjs
// the CAST deal-on-enable slice (2728; ruled by Matt 2026-12-09) — turning CAST on deals a cast, immediately:
// the cast list never sits empty waiting for the first press. The loop counts the gate's off→on transitions
// (buildFrame, beside the C6 stamp) and rides the count on the input as `castDeal`; castForLayer folds it into
// the cast's seed through the same castSeedFor the QUEEN's epoch uses — a press's reseed, cast-scoped. No new
// dealing rules, no new randomness path: the dealt cast is shaped by the chapter stock, the hand and the stamp
// exactly as any cast is. This suite drives the real resolver under the loop's discipline (the castTake pattern):
// the transition is counted before the frame's input is built, and the casts the last resolve stood on are
// stamped onto the next input.
//   1. off→on deals exactly one cast with no press: the first on-frame stands a cast, steady frames keep the
//      one stamp (no re-deal), and the dealt cast is a FRESH cast — not the standing derivation the same
//      inputs give without the deal
//   2. CAST off is unchanged: no gate, no deal, no stamp on the input, nothing published, and the off frames
//      hash exactly as a recording that never turned on
//   3. a take recorded across both toggles replays frame-identical, and a take that starts mid-session (CAST
//      already on, the deal already counted) replays its deal from the recorded count
//   4. re-toggling off→on deals again: a second, different cast
//   5. the deal lives on the input only — never in the scene layout params
import assert from 'node:assert/strict';
import { createLiveResolver, getLastCasts } from './liveResolve.mjs';
import { createHashChain } from './performanceFile.mjs';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';
import { sanitizeCast } from '../engine/cast.js';

let n = 0;
const ok = (name) => console.log(`  ok ${++n} — ${name}`);
const W = 1000;
const H = 700;
const HEROES = [
  { id: 'user:cn-00000001', category: 'construct', weight: 'medium', svg: '<g><circle cx="50" cy="50" r="30"/></g>' },
  {
    id: 'user:cn-00000003',
    category: 'construct',
    weight: 'medium',
    svg: '<g><rect x="20" y="20" width="60" height="60"/></g>',
  },
];
const L = { id: 'lyr-a', name: 'a', visible: true, layerBlendMode: 'normal', layerOpacity: 1 };
const FRAMES = 60;
const ON1 = 10; // CAST turns on here — deal 1
const OFF2 = 30; // CAST turns off here
const ON2 = 40; // CAST turns on again — deal 2
const base = (f, over = {}) => ({
  canvasW: W,
  canvasH: H,
  layers: [L],
  activeLayerId: 'lyr-a',
  layerSnapshots: {},
  seed: 7, // the seed NEVER moves in this suite: no press, no reseed — only the toggle deals
  paletteId: 'bone',
  userPalettes: [],
  enabledAssets: {
    geo_circle_01: true,
    geo_square_01: true,
    org_blob_01: true,
    [HEROES[0].id]: true,
    [HEROES[1].id]: true,
  },
  assetWeightOverrides: {},
  customAssets: HEROES,
  lockedParams: {},
  scaleMul: 1,
  alphaBoost: 0,
  assetAttach: {},
  loopTimeMs: (f + 1) * (1000 / 60),
  dtSec: 1 / 60,
  layoutParams: {
    ...DEFAULT_LAYOUT_PARAMS,
    mode: 'grid',
    count: 60,
    scale: [0.4, 0.8],
    kinemeBreath: 0,
    kinemePulse: 0,
    kinemeDrift: 0,
  },
  ...over,
});
const gateAt = (f) => (f >= ON1 && f < OFF2) || f >= ON2; // the store's CAST gate, frame by frame

/** A single frame's hash (a fresh chain per frame): cross-sequence comparisons use these, never the cumulative
 *  chain — a chain carries every earlier frame, so one dealt cast would mark every later frame, off included. */
const frameHash = (resolved) => {
  const c = createHashChain();
  c.push(resolved);
  return c.value();
};

/**
 * Record under the loop's discipline: the off→on transition is counted before the input is built (buildFrame),
 * the count rides the input while CAST is on, and the casts the last resolve stood on stamp the next input (C6).
 * Returns the stored inputs, the cumulative chain (the take's own record), the per-frame hashes, and what
 * each frame published.
 */
function record() {
  const resolver = createLiveResolver();
  const chain = createHashChain();
  const inputs = [];
  const hashes = [];
  const frames = [];
  const published = []; // getLastCasts() after each frame
  let stamp = null;
  let castWasOn = false;
  let castDealCount = 0;
  for (let f = 0; f < FRAMES; f++) {
    const on = gateAt(f);
    if (on && !castWasOn) castDealCount += 1;
    castWasOn = on;
    const input = base(f, {
      ...(on ? { castOn: true } : {}),
      ...(on && castDealCount > 0 ? { castDeal: castDealCount } : {}),
      ...(on && stamp ? { casts: stamp } : {}),
    });
    inputs.push(JSON.parse(JSON.stringify(input))); // what the take stores
    const resolved = resolver.resolveLayers(input);
    chain.push(resolved);
    hashes.push(chain.value());
    frames.push(frameHash(resolved));
    published.push(getLastCasts() ? JSON.parse(JSON.stringify(getLastCasts())) : null);
    stamp = on ? getLastCasts() : null;
  }
  resolver.dispose();
  return { inputs, hashes, frames, published };
}
/** The control: the same frames with the gate never on (per-frame hashes). */
function recordOff() {
  const resolver = createLiveResolver();
  const frames = [];
  for (let f = 0; f < FRAMES; f++) frames.push(frameHash(resolver.resolveLayers(base(f))));
  resolver.dispose();
  return frames;
}
/** Replay: a fresh resolver over recorded inputs (the cumulative chain, as a take is checked). */
function replay(inputs) {
  const resolver = createLiveResolver();
  const chain = createHashChain();
  const hashes = [];
  for (const input of inputs) {
    chain.push(resolver.resolveLayers(JSON.parse(JSON.stringify(input))));
    hashes.push(chain.value());
  }
  resolver.dispose();
  return hashes;
}

const take = record();
const offFrames = recordOff();
const stampOf = (input) => input.casts && input.casts['lyr-a'];
const castOf = (pub) => pub && pub['lyr-a'] && pub['lyr-a'].cast;

{
  // 2 — CAST off, both windows: the input carries nothing of the gate, nothing is published, frames as never-on.
  for (const f of [...Array(ON1).keys(), ...Array.from({ length: ON2 - OFF2 }, (_, i) => OFF2 + i)]) {
    const i = take.inputs[f];
    assert.ok(i.castOn === undefined && i.castDeal === undefined && i.casts === undefined, `frame ${f}: off is off`);
    assert.equal(take.published[f], null, `frame ${f}: nothing published while off`);
    assert.equal(take.frames[f], offFrames[f], `frame ${f}: the off frame is the never-on frame`);
  }
  ok('CAST off unchanged: no gate, no deal, no stamp, nothing published — the frames are the never-on frames');
}

{
  // 1 — the first turn-on deals exactly one cast, with no press (the seed never moved).
  const first = take.inputs[ON1];
  assert.equal(first.castOn, true);
  assert.equal(first.castDeal, 1, 'the deal count rides the first on-frame');
  assert.equal(first.casts, undefined, 'nothing to stamp yet on the deal frame itself');
  const dealt = castOf(take.published[ON1]);
  assert.ok(sanitizeCast(dealt) && dealt.heroes.length > 0, 'a cast stands on the very first on-frame');
  const s = stampOf(take.inputs[ON1 + 1]);
  assert.ok(s && s.sig === take.published[ON1]['lyr-a'].sig, 'the next frame stamps the dealt cast (C6)');
  assert.ok(
    take.inputs.slice(ON1 + 1, OFF2).every((i) => JSON.stringify(stampOf(i)) === JSON.stringify(s)),
    'steady on-frames carry the one stamp: exactly one deal, no re-deal per frame',
  );
  // a FRESH cast: the same inputs without the deal derive a different cast (the standing derivation).
  const resolver = createLiveResolver();
  const undealt = JSON.parse(JSON.stringify(first));
  delete undealt.castDeal;
  resolver.resolveLayers(undealt);
  const standing = castOf(getLastCasts());
  resolver.dispose();
  assert.notEqual(
    JSON.stringify(standing),
    JSON.stringify(dealt),
    'the deal is a fresh cast, not the standing derivation',
  );
  ok('off→on deals exactly one cast with no press — a fresh cast, stamped from the next frame, steady after');
}

{
  // 4 — re-toggling deals again.
  const first2 = take.inputs[ON2];
  assert.equal(first2.castDeal, 2, 'the second turn-on counts a second deal');
  const dealt1 = castOf(take.published[ON1]);
  const dealt2 = castOf(take.published[ON2]);
  assert.ok(sanitizeCast(dealt2) && dealt2.heroes.length > 0, 'a cast stands on the re-deal frame');
  assert.notEqual(
    JSON.stringify(dealt2),
    JSON.stringify(dealt1),
    'the re-deal is a different cast, as a fresh press would deal',
  );
  assert.notEqual(take.published[ON2]['lyr-a'].sig, take.published[ON1]['lyr-a'].sig, 'and its signature moved');
  ok('re-toggling off→on deals again — a second, different cast');
}

{
  // 3 — the take across both toggles replays frame-identical; a mid-session take replays its deal.
  assert.deepEqual(replay(take.inputs), take.hashes, 'the toggle take replays frame-identical');
  const slice = take.inputs.slice(ON1, OFF2); // a take that begins with CAST already on, deal already counted
  const resolver = createLiveResolver();
  const seen = [];
  for (const input of slice) {
    resolver.resolveLayers(JSON.parse(JSON.stringify(input)));
    seen.push(getLastCasts() ? JSON.parse(JSON.stringify(getLastCasts())) : null);
  }
  resolver.dispose();
  assert.deepEqual(
    seen,
    take.published.slice(ON1, OFF2),
    'the mid-session take stands the same casts, from the recorded deal',
  );
  ok('a take recorded across the toggle replays frame-identical — and one that starts on replays its deal');
}

{
  const doc = JSON.stringify(take.inputs[ON1].layoutParams);
  assert.ok(
    !doc.includes('castDeal') && !doc.includes('"casts"'),
    'neither the deal nor the cast is in the layout params',
  );
  ok('the deal lives on the input only — never in the scene layout params');
}

console.log(`liveResolve.castDeal.selfcheck: ${n} checks ok`);
