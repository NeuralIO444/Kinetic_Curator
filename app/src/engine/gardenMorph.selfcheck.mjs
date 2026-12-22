// gardenMorph.selfcheck.mjs — GARDEN GD3 (#2839): layout morphs (garden law 3, live).
//
//   A deal      at most one morph per 4 phrases (G12), never the stage's first phrase (its fade-in), seeded and
//               deterministic; some blocks morph, some do not.
//   B layouts   grid, circle, spiral and scatter each give n distinct targets inside the stage, deterministically.
//   C envelope  out from the downbeat, hold, back, and home before the phrase ends (G12) — continuous throughout.
//   D speed     the motion law's GARDEN class caps the trip: legs lengthen (the hold gives way), and when even the
//               phrase is too short the trip shortens; never a snap.
//   E stage     outside a morph phrase: the SAME array; inside: the whole stage moves (G10), heroes and type at full
//               (G11), on a stable key-ordered assignment; it never jumps across the phrase.
//   F law       garden law 2 never morphs (a GD2 take replays as recorded); law 3 does.
//   G live      through the resolver: garden 3 differs from garden 2 in a morph phrase.
import assert from 'node:assert/strict';
import {
  morphPhraseIn,
  layoutTargets,
  fitTrip,
  morphEnvelope,
  applyMorph,
  MORPH_BLOCK_PHRASES,
  MORPH_HOME_MARGIN_BEATS,
} from './gardenMorph.mjs';
import { applyGarden } from './gardenOscillate.mjs';
import { MORPH_LAYOUTS, PHRASE_BEATS } from './garden.js';
import { CANON_BEHAVES } from '../data/canon/garden.js';
import { lawFor, LIVE_MOTION_LAW } from './motionLaw.mjs';
import { createLiveResolver } from '../gl/liveResolve.mjs';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const LAW = lawFor(LIVE_MOTION_LAW);
const morphRec = (style) => CANON_BEHAVES[style].find((r) => r.family === 'morph');
const firstMorph = (seed) => {
  for (let b = 0; b < 64; b++) {
    const p = morphPhraseIn(seed, b);
    if (p >= 0) return p;
  }
  return -1;
};

ok('A deal: at most one morph per 4 phrases, never the first phrase, seeded', () => {
  let morphs = 0;
  let still = 0;
  for (let b = 0; b < 200; b++) {
    const p = morphPhraseIn(42, b);
    assert.equal(morphPhraseIn(42, b), p, 'deterministic');
    if (p < 0) {
      still++;
      continue;
    }
    morphs++;
    assert.ok(p >= b * MORPH_BLOCK_PHRASES && p < (b + 1) * MORPH_BLOCK_PHRASES, 'inside its block: at most one per 4');
    assert.notEqual(p, 0, 'never the fade-in phrase');
  }
  assert.ok(morphs > 40 && still > 40, `both occur (${morphs} morph, ${still} still)`);
});

ok('B layouts: n distinct targets inside the stage, deterministic', () => {
  for (const layout of MORPH_LAYOUTS) {
    for (const count of [1, 7, 40]) {
      const t = layoutTargets(layout, count, 1600, 900, 9);
      assert.equal(t.length, count);
      assert.deepEqual(layoutTargets(layout, count, 1600, 900, 9), t);
      for (const p of t) assert.ok(p.x >= 0 && p.x <= 1600 && p.y >= 0 && p.y <= 900, `${layout} inside the stage`);
      if (count > 1 && layout !== 'scatter')
        assert.equal(new Set(t.map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`)).size, count, `${layout} distinct`);
    }
  }
});

ok('C envelope: out, hold, back, home before the phrase ends — continuous', () => {
  const trip = fitTrip(morphRec('swiss'), 100, 0.5, LAW);
  assert.equal(morphEnvelope(0, trip), 0, 'the downbeat is home');
  let prev = 0;
  let peak = 0;
  for (let b = 0.01; b < PHRASE_BEATS; b += 0.01) {
    const e = morphEnvelope(b, trip);
    assert.ok(Math.abs(e - prev) < 0.02, `continuous at ${b.toFixed(2)}`);
    peak = Math.max(peak, e);
    prev = e;
  }
  assert.ok(Math.abs(peak - trip.reach) < 1e-9, 'it reaches the layout');
  assert.equal(
    morphEnvelope(PHRASE_BEATS - MORPH_HOME_MARGIN_BEATS + 0.01, trip),
    0,
    'home before the next phrase (G12)',
  );
});

ok('D speed: the GARDEN cap lengthens legs, then shortens the trip; never a snap', () => {
  const cap = LAW.speed.garden * 60;
  for (const style of Object.keys(CANON_BEHAVES)) {
    for (const dist of [200, 1500, 4000]) {
      for (const spb of [0.125, 0.5, 1]) {
        const trip = fitTrip(morphRec(style), dist, spb, LAW);
        assert.ok(trip.out + trip.hold + trip.back <= PHRASE_BEATS - MORPH_HOME_MARGIN_BEATS + 1e-9, 'fits the phrase');
        const peakOut = (1.5 * dist * trip.reach) / (trip.out * spb);
        const peakBack = (1.5 * dist * trip.reach) / (trip.back * spb);
        assert.ok(peakOut <= cap * 1.0001 && peakBack <= cap * 1.0001, `${style} ${dist}px @${spb}: under the cap`);
        assert.ok(trip.reach > 0 && trip.reach <= 1);
      }
    }
  }
});

const ITEMS = [
  { key: 'k1', assetId: 'a', x: 100, y: 120 },
  { key: 'k2', assetId: 'a', x: 900, y: 700, castLead: true },
  { key: 'field-3', assetId: 'a', x: 500, y: 450 },
  { key: 'k4', assetId: 'a', x: 300, y: 800, castSlot: 1 },
];
const opts = (t, extra = {}) => ({
  t,
  seed: 42,
  W: 1000,
  H: 1000,
  styleOf: () => 'japanese',
  secPerBeat: 0.5,
  law: LAW,
  ...extra,
});

ok('E stage: the whole stage morphs (heroes and type at full); same array outside; no jump', () => {
  const p = firstMorph(42);
  assert.ok(p > 0);
  assert.equal(applyMorph(ITEMS, opts((p - 1) * PHRASE_BEATS + 8)), ITEMS, 'outside a morph phrase: the same array');
  const mid = applyMorph(ITEMS, opts(p * PHRASE_BEATS + 7));
  for (let i = 0; i < ITEMS.length; i++)
    assert.ok(mid[i].x !== ITEMS[i].x || mid[i].y !== ITEMS[i].y, `mark ${i} moves (G10/G11)`);
  let prev = applyMorph(ITEMS, opts(p * PHRASE_BEATS + 0.001));
  let worst = 0;
  for (let b = 0.01; b < PHRASE_BEATS; b += 0.01) {
    const cur = applyMorph(ITEMS, opts(p * PHRASE_BEATS + b));
    for (let i = 0; i < ITEMS.length; i++)
      worst = Math.max(worst, Math.hypot(cur[i].x - prev[i].x, cur[i].y - prev[i].y));
    prev = cur;
  }
  // 0.01 beat at 0.5 s/beat is 5 ms: under the 864 px/s cap a step is at most ~4.3 px
  assert.ok(worst <= LAW.speed.garden * 60 * 0.005 * 1.01, `biggest step ${worst.toFixed(2)} px (no snap)`);
  const reordered = applyMorph([...ITEMS].reverse(), opts(p * PHRASE_BEATS + 7));
  const byKey = (arr) => Object.fromEntries(arr.map((it) => [it.key, [it.x, it.y]]));
  assert.deepEqual(byKey(reordered), byKey(mid), 'the assignment is by key, not by stage order');
});

ok('F law: law 2 never morphs; law 3 does', () => {
  const p = firstMorph(42);
  const t = p * PHRASE_BEATS + 7;
  const o = opts(t);
  const two = applyGarden(ITEMS, { ...o, gardenLaw: 2 });
  const three = applyGarden(ITEMS, { ...o, gardenLaw: 3 });
  assert.deepEqual(applyMorph(two, o), three, 'law 3 = law 2 carried by the morph');
  assert.notDeepEqual(three, two);
});

const inputAt = (mb) => ({
  layers: [{ id: 'lyr-a', name: 'A', visible: true, layerBlendMode: 'normal', layerOpacity: 1 }],
  activeLayerId: 'lyr-a',
  layerSnapshots: {},
  seed: 1234,
  paletteId: 'bone',
  paletteOverrides: null,
  userPalettes: [],
  layoutParams: { ...DEFAULT_LAYOUT_PARAMS, mode: 'scatter', count: 24, lifeDrift: 0, kinemeBreath: 0, kinemeDrift: 0 },
  caGrid: null,
  enabledAssets: null,
  assetWeightOverrides: {},
  customAssets: [],
  quality: 'balanced',
  lockedParams: {},
  batchPaused: false,
  focusSwap: false,
  loopTimeMs: 0,
  dtSec: 1 / 60,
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
  mixSeconds: 2,
  beatMs: 500,
  frameClock: { law: 1, beatPos: mb, motionBeats: mb, bpm: 120, rateStep: 1 },
});
const itemsOf = (r, input) => {
  const out = r.resolveLayers(input);
  return (Array.isArray(out) ? out : out.layers)[0].items.map((it) => [it.x, it.y]);
};

ok('G live: garden 3 morphs the stage in a morph phrase; garden 2 does not', () => {
  const p = firstMorph(1234);
  assert.ok(p > 0);
  const at = inputAt(p * PHRASE_BEATS + 7);
  const two = itemsOf(createLiveResolver({ garden: 2 }), at);
  const three = itemsOf(createLiveResolver({ garden: 3 }), at);
  assert.notDeepEqual(three, two, 'the stage morphs under garden 3');
  const before = inputAt((p - 1) * PHRASE_BEATS + 7);
  if (morphPhraseIn(1234, Math.floor((p - 1) / MORPH_BLOCK_PHRASES)) !== p - 1)
    assert.deepEqual(
      itemsOf(createLiveResolver({ garden: 3 }), before),
      itemsOf(createLiveResolver({ garden: 2 }), before),
    );
});

console.log(`gardenMorph.selfcheck: ok (${n} checks)`);
