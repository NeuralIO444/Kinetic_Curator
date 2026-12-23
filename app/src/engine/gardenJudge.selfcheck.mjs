// gardenJudge.selfcheck.mjs — GARDEN GD7 (#2843): TASTE, LOIS, the seasons and "still". Wired as garden law 7 (2026-12-21).
//
//   A taste     the reading: clutter (over half the marks busy), hierarchy (ground out-travels lead), the busiest pool.
//   B damp      a failing phrase hands LOIS one damp (−25%) on the busiest pool only, floor 25%; clean phrases recover
//               one notch each; a locked pool is exempt.
//   C seasons   early sparse small oscillators; middle everything; late amplitudes fall and trails linger.
//   D off       SET off (no season, or a season at rest) is the endless middle.
//   E order     the multipliers in spec §3 order; an absent one is 1.
//   F still     the input: the next phrase, held on a repeat, gone a beat after; the pools stand down for that phrase
//               and come back with no jump.
//   G parity    no judge = GD2 byte for byte; a middle season with nothing to judge = GD2.
//   H jumps     no mark jumps across phrases with seasons changing, damps stepping and a still.
//   I same      determinism, and a mid-phrase snapshot restored into a fresh judge replays exactly.
//   J stage     nothing wires the judge yet; its law is past the live one; TASTE's features are not registered.
import assert from 'node:assert/strict';
import { createLiveResolver } from '../gl/liveResolve.mjs';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';
import { readFileSync } from 'node:fs';
import {
  createGardenJudge,
  scoreGardenMotion,
  gardenTasteNumerics,
  GARDEN_TASTE_FEATURES_ON,
  JUDGE_GARDEN_LAW,
  CLUTTER_TRAVEL,
} from './gardenJudge.mjs';
import { gardenSeason, EARLY_AMP, LATE_AMP, LATE_LINGER, MIDDLE_SEASON } from './gardenSeasons.mjs';
import { createGardenStill } from './gardenStill.mjs';
import { AMP_ORDER, gardenAmpScale } from './gardenAmp.mjs';
import { applyGarden } from './gardenOscillate.mjs';
import { PHRASE_BEATS, GARDEN_LAW_VERSION } from './garden.js';
import { lawFor, LIVE_MOTION_LAW } from './motionLaw.mjs';
import { CANON_STYLE_IDS } from '../data/canon/styles.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

const W = 1920;
const H = 1080;
const styleOf = (it) => it.style;
const marksOf = (style, count, extra = {}) =>
  Array.from({ length: count }, (_, i) => ({
    key: `${style}-${i}`,
    assetId: 'a',
    style,
    x: 200 + i * 90,
    y: 200 + (i % 4) * 150,
    rotation: 0,
    scale: 1,
    alpha: 100,
    ...extra,
  }));
// grunge ground travels far (x, big amplitude); japanese is gentle
const CLUTTERED = [...marksOf('grunge', 12, { castLead: true }), ...marksOf('japanese', 4)];
const CALM = [...marksOf('japanese', 8), ...marksOf('engraved', 4)];
const base = (t, extra = {}) => ({
  t,
  seed: 7,
  W,
  H,
  styleOf,
  secPerBeat: 0.5,
  law: lawFor(LIVE_MOTION_LAW),
  gardenLaw: 2,
  ...extra,
});
/** One frame through a judge. */
const step = (judge, items, t, input = {}, extra = {}) =>
  applyGarden(items, base(t, { ...extra, judge: judge.frame({ t, ...input }).layer('L') }));
/** Oscillators only: a follow phrase travels little, so the damp checks do not hang on DAVIS's family deal. */
const OSC = { gardenLaw: 1 };
const travel = (out, items) => out.reduce((s, m, i) => s + Math.hypot(m.x - items[i].x, m.y - items[i].y), 0);
const notches = (judge) => judge.readout().L.now.notch;
const first = (ph) => ph * PHRASE_BEATS + 0.01;

ok('A taste: clutter, hierarchy, the busiest pool', () => {
  const m = (style, role, t) => ({ style, role, travel: t });
  assert.equal(scoreGardenMotion([]).pass, true);
  const busy = scoreGardenMotion([
    m('grunge', 'ground', CLUTTER_TRAVEL),
    m('grunge', 'ground', 0.2),
    m('op', 'ground', 0),
  ]);
  assert.deepEqual(busy.fails, ['clutter']);
  assert.equal(busy.busiest, 'grunge');
  assert.equal(scoreGardenMotion([m('op', 'ground', 0.2), m('op', 'ground', 0)]).pass, true, 'exactly half is clean');
  const flat = scoreGardenMotion([m('japanese', 'lead', 0.01), m('op', 'ground', 0.05)]);
  assert.deepEqual(flat.fails, ['hierarchy']);
  assert.equal(flat.busiest, 'op');
});

ok('B damp: one notch a failing phrase on the busiest pool, floor 25%, recovery, locks', () => {
  const judge = createGardenJudge();
  const amps = (ph) => judge.frame({ t: first(ph) }).layer('L');
  const marks = (items) => () => {
    step(judge, items, first(0), {}, OSC);
    return judge.readout().L;
  };
  assert.deepEqual(marks(CLUTTERED)().now.notch, {}, 'nothing has been judged in the first phrase');
  step(judge, CLUTTERED, first(1), {}, OSC);
  assert.equal(judge.readout().L.reading.pass, false);
  assert.deepEqual(notches(judge), { grunge: 1 }, 'one damp, on the busiest pool only');
  const shape = amps(1)({});
  assert.equal(shape('grunge', 1).amp, 0.75);
  assert.equal(shape('japanese', 1).amp, 1);
  assert.equal(shape('grunge', 0).amp, 1, 'the phrase before keeps its own shape (the crossfade)');
  // clean phrases step it back one notch each
  step(judge, CALM.concat(marksOf('grunge', 1)), first(2), {}, OSC);
  assert.equal(judge.readout().L.reading.pass, true);
  assert.deepEqual(notches(judge), {});
  // the floor: a pool that keeps failing never stands lower than 25%
  const all = createGardenJudge();
  // a lead that barely moves under a ground that travels far: hierarchy fails all the way down
  const loud = [...marksOf('techno', 1, { castLead: true }), ...marksOf('marks', 8)];
  let lowest = 1;
  for (let ph = 0; ph < 40; ph++) {
    step(all, loud, first(ph), {}, OSC);
    lowest = Math.min(lowest, all.frame({ t: first(ph) }).layer('L')({})('marks', ph).amp);
  }
  assert.equal(lowest, 0.25, 'the floor');
  // a locked pool is exempt
  const locked = createGardenJudge();
  for (let ph = 0; ph < 4; ph++) step(locked, CLUTTERED, first(ph), { locked: ['pool:style:grunge'] }, OSC);
  assert.equal(notches(locked).grunge, undefined);
});

ok('C seasons: early sparse small oscillators, middle open, late settles', () => {
  const early = gardenSeason(0.1);
  assert.deepEqual([early.amp, early.families.join()], [EARLY_AMP, 'oscillate']);
  assert.ok(early.poolShare < 1);
  assert.equal(gardenSeason(0.5), MIDDLE_SEASON);
  assert.deepEqual(MIDDLE_SEASON.families, ['oscillate', 'follow', 'morph']);
  const late = gardenSeason(1);
  assert.ok(Math.abs(late.amp - LATE_AMP) < 1e-9);
  assert.equal(late.linger, LATE_LINGER);
  assert.ok(gardenSeason(0.8).amp > gardenSeason(0.9).amp, 'amplitudes fall');
  for (let p = 0.001; p < 1; p += 0.001)
    assert.ok(Math.abs(gardenSeason(p + 0.001).amp - gardenSeason(p).amp) < 0.01, `no step at ${p}`);
  // on the stage: an early set stands some pools down, and never all of them
  const items = ['grunge', 'japanese', 'op', 'memphis'].flatMap((s) => marksOf(s, 3));
  const movedPools = new Set();
  for (let ph = 1; ph < 9; ph++) {
    const judge = createGardenJudge();
    const t = first(ph) + 5.3;
    const out = step(judge, items, t, { season: { phase: 0.1 } });
    const moving = new Set(out.filter((m, i) => m !== items[i]).map((m) => m.style));
    assert.ok(moving.size >= 1 && moving.size <= 2, `${moving.size} pools move`);
    moving.forEach((s) => movedPools.add(s));
    assert.equal(judge.readout().L.now.standing.length, 2);
  }
  assert.ok(movedPools.size > 2, 'which pools move changes by phrase');
});

ok('D SET off is the endless middle', () => {
  for (const p of [undefined, null, 0, -1, NaN]) assert.equal(gardenSeason(p), MIDDLE_SEASON);
  assert.equal(MIDDLE_SEASON.amp, 1);
});

ok('E the multipliers stack in the spec order', () => {
  assert.deepEqual(AMP_ORDER, ['lifecycle', 'season', 'damp', 'swell', 'relax']);
  assert.equal(gardenAmpScale({}), 1);
  assert.equal(gardenAmpScale({ season: 0.5, damp: 0.75, swell: 1.6, junk: 9 }), 0.5 * 0.75 * 1.6);
  assert.equal(gardenAmpScale({ lifecycle: -1 }), 0);
});

ok('F "still": the next phrase, one input, pools stand down and return', () => {
  const room = createGardenStill();
  assert.deepEqual(room.input(20), {});
  room.request();
  assert.deepEqual(room.input(21), { gardenStill: [2] });
  assert.equal(room.input(30), room.input(31), 'a standing stamp is one value');
  room.request();
  assert.deepEqual(room.input(33), { gardenStill: [2, 3] }, 'asked again inside it: the next one too');
  assert.deepEqual(room.input(48.5), { gardenStill: [2, 3] });
  assert.deepEqual(room.input(53.9), { gardenStill: [2, 3] }, 'held while the breeze rises again');
  assert.deepEqual(room.input(54), { gardenStill: [3] });
  assert.deepEqual(room.input(70.1), {});
  room.request();
  assert.deepEqual(room.input(null), {}, 'no v1 clock, no key');
  assert.deepEqual(room.input(72), { gardenStill: [5] });
  assert.deepEqual(room.input(2), {}, 'the clock started over');
  const judge = createGardenJudge();
  const still = [2];
  step(judge, CALM, first(1) + 8);
  assert.ok(travel(step(judge, CALM, first(1) + 9, {}), CALM) > 1);
  for (let t = 2 * PHRASE_BEATS + 1; t < 3 * PHRASE_BEATS; t += 0.7) {
    const out = step(judge, CALM, t, { still });
    out.forEach((m, i) => assert.equal(m, CALM[i], `a still mark is the placed mark at ${t}`));
  }
  assert.ok(travel(step(judge, CALM, 3 * PHRASE_BEATS + 3, { still }), CALM) > 1, 'it comes back');
});

ok('G parity: no judge is GD2; a middle season with a clean stage is GD2', () => {
  const judge = createGardenJudge();
  const quiet = marksOf('japanese', 6);
  for (let t = 0.5; t < 6 * PHRASE_BEATS; t += 1.3) {
    const plain = applyGarden(CALM, base(t));
    assert.deepEqual(applyGarden(CALM, base(t, { judge: null })), plain);
    assert.deepEqual(step(judge, quiet, t), applyGarden(quiet, base(t)), `clean middle at ${t}`);
    assert.deepEqual(step(createGardenJudge(), CALM, t, { season: { phase: 0 } }), plain);
  }
});

/** A run through phrases with a season turning, damps stepping and a still. */
const script = (t) => ({
  season: { phase: Math.min(1, t / (12 * PHRASE_BEATS)) },
  still: t >= 5 * PHRASE_BEATS && t < 7 * PHRASE_BEATS + 1 ? [6] : null,
});
// every style, under a ground heavy enough to fail TASTE against a small lead
const EVERY = [
  ...CANON_STYLE_IDS.flatMap((s) => marksOf(s, 3)),
  ...marksOf('marks', 30).map((m) => ({ ...m, key: `${m.key}-more` })),
  ...marksOf('techno', 1, { castLead: true, key: 'lead' }),
];

ok('H no jumps across seasons, damps and a still', () => {
  const judge = createGardenJudge();
  const dt = 1 / 120; // beats
  let prev = null;
  let worst = 0;
  let damped = 0;
  for (let t = dt; t < 13 * PHRASE_BEATS; t += dt) {
    const out = step(judge, EVERY, t, script(t));
    if (prev) out.forEach((m, i) => (worst = Math.max(worst, Math.hypot(m.x - prev[i].x, m.y - prev[i].y))));
    damped = Math.max(damped, Object.keys(notches(judge)).length);
    prev = out;
  }
  assert.ok(damped > 0, 'the run damped something');
  // the motion law's GARDEN class per 60 fps frame, at 120 samples a beat (one frame at 120 BPM is 1/30 beat)
  assert.ok(worst <= lawFor(LIVE_MOTION_LAW).speed.garden, `worst step ${worst}px`);
});

ok('I deterministic; a snapshot resumes', () => {
  const run = (judge, from, to) => {
    const out = [];
    for (let t = from; t < to; t += 0.37) out.push(step(judge, EVERY, t, script(t)));
    return out;
  };
  const ts = 0.5 + 0.37 * 300;
  const a = createGardenJudge();
  run(a, 0.5, ts - 0.01);
  const snap = JSON.parse(JSON.stringify(a.snapshotState()));
  const rest = run(a, ts, 200);
  const b = createGardenJudge();
  assert.equal(b.snapshotState(), null);
  b.restoreState(snap);
  assert.deepEqual(run(b, ts, 200), rest);
  assert.deepEqual(run(createGardenJudge(), 0.5, 100), run(createGardenJudge(), 0.5, 100));
});

const liveInput = (mb) => ({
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
  loopTimeMs: mb * 500,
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
  lifecycle: true,
  frameClock: { law: 1, beatPos: mb, motionBeats: mb, bpm: 120, rateStep: 1 },
});
ok('J wired at law 7: the resolver judges, "still" reaches the input; TASTE features staged behind a flag', () => {
  assert.equal(JUDGE_GARDEN_LAW, 7);
  assert.ok(GARDEN_LAW_VERSION >= JUDGE_GARDEN_LAW, 'the live law stamps the judge');
  const src = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const lr = src('../gl/liveResolve.mjs');
  assert.ok(lr.includes('frameGarden >= JUDGE_GARDEN_LAW'));
  assert.ok(lr.includes('still: input.gardenStill'));
  assert.ok(lr.includes('judge: gardenJudged ? gardenJudged.layer(layer.id) : null,'));
  assert.ok(
    src('../gl/liveLoop.mjs').includes('...gardenStillInput(choreoBeatsOf(clockRec)),'),
    'recorded with the input',
  );
  // a stilled phrase: the pools stand down, so the marks travel less from their placed spots than under law 6
  const run = (garden, still) => {
    const r = createLiveResolver({ garden });
    const out = [];
    for (let f = 0; f < 150; f++) {
      const mb = 18 + f / 30; // inside phrase 1, past its deal blend
      const res = r.resolveLayers({ ...liveInput(mb), ...(still ? { gardenStill: [1] } : {}) });
      out.push((Array.isArray(res) ? res : res.layers)[0].items.map((it) => [it.x, it.y]));
    }
    return out;
  };
  const placed = run(0, false);
  const off = (a) =>
    a.reduce(
      (n, fr, f) => n + fr.reduce((m, [x, y], k) => m + Math.hypot(x - placed[f][k][0], y - placed[f][k][1]), 0),
      0,
    );
  const moving = off(run(6, false));
  const stilled = off(run(7, true));
  assert.ok(moving > 0, 'law 6 moves the marks');
  assert.ok(stilled < moving, `"still" stands the pools down (${stilled.toFixed(1)} < ${moving.toFixed(1)})`);
  assert.deepEqual(run(7, true), run(7, true), 'deterministic');
  assert.equal(GARDEN_TASTE_FEATURES_ON, false);
  assert.ok(!/gardenTaste/.test(src('../curator/recipeFeatures.js')));
  assert.deepEqual(gardenTasteNumerics(null), { garden_clutter: 0, garden_hierarchy: 0 });
  assert.deepEqual(gardenTasteNumerics({ parts: { clutter: 0.25, lead: 0.3, ground: 0.1 } }), {
    garden_clutter: 0.25,
    garden_hierarchy: 0.75,
  });
});

console.log(`gardenJudge.selfcheck: ${n} checks passed`);
