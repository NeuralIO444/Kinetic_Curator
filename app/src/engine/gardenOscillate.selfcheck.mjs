// gardenOscillate.selfcheck.mjs — GARDEN GD1 (#2837): oscillators on stage (garden law 1, live).
//
//   A waves     every wave is 0 at phase 0, stays in [−1, 1], is periodic, and never jumps: square and saw edges ease
//               (G13), so a fine sweep's biggest step is a rounded edge's, not a cliff.
//   B deal      DAVIS deals per style pool per phrase: a seeded note value (½×, 1×, 2× the Canon period, never under a
//               beat) and amplitude (0.6–1.0); deterministic; pools and phrases deal independently.
//   C pose      rest at t ≤ 0; a fade-in over the first bar (the anchor law: the first frame is the placed picture);
//               no jump anywhere — across phrase boundaries the new deal crossfades in over a beat.
//   D amplitude the role scales it (lead 1 > supporting 0.75 > ground 0.5); type (poem) marks move at half.
//   E speed     the motion law's ceilings cap the peak speed (translation and rotation), at any tempo and rate step.
//   F stage     applyGarden moves only Canon-styled marks, returns the SAME array when nothing moves, never mutates
//               its input, and is deterministic.
//   G live      through the resolver: garden law 1 moves the stage's marks; law 0 (an off take) and no v1 clock leave
//               them exactly where they were; the Motion Core source is registered and anchored.
//   H wiring    the garden runs before constructs expand (G25: the gait animates parts inside the move), and the take,
//               verify and playback each carry the take's own garden law.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  waveAt,
  waveSlope,
  dealFor,
  speedScale,
  gardenOscillatePose,
  applyGarden,
  isTypeMark,
  ROLE_AMP,
  TYPE_AMP,
  DEAL_NOTES,
  DEAL_AMP,
  FADE_IN_BEATS,
  GARDEN_OSCILLATE_SOURCE_ID,
} from './gardenOscillate.mjs';
import { WAVES, PHRASE_BEATS, MIN_PERIOD_BEATS } from './garden.js';
import { CANON_BEHAVES } from '../data/canon/garden.js';
import { CANON_STYLE_IDS } from '../data/canon/styles.js';
import { POSE_IDENTITY, getMotionSource } from './motionCore/index.js';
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
const oscOf = (style) => CANON_BEHAVES[style].find((r) => r.family === 'oscillate');
const poseOpts = (style, extra = {}) => ({
  rec: oscOf(style),
  poolId: `pool:style:${style}`,
  seed: 1234,
  amp: 1,
  spread01: 0.3,
  unitPx: 1000,
  secPerBeat: 0.5,
  law: LAW,
  ...extra,
});
const poseStep = (p, q) =>
  Math.max(
    Math.abs(p.dx - q.dx),
    Math.abs(p.dy - q.dy),
    Math.abs(p.dRot - q.dRot),
    Math.abs(p.sx - q.sx) * 1000,
    Math.abs(p.dAlpha - q.dAlpha) * 1000,
  );

ok('A waves: 0 at phase 0, bounded, periodic, no cliffs', () => {
  for (const w of WAVES) {
    assert.ok(Math.abs(waveAt(w, 0, 0.0625)) < 1e-12, `${w} at 0`);
    let prev = waveAt(w, 0, 0.0625);
    let worst = 0;
    for (let i = 1; i <= 4000; i++) {
      const u = i / 4000;
      const v = waveAt(w, u, 0.0625);
      assert.ok(v >= -1 - 1e-12 && v <= 1 + 1e-12, `${w} bounded`);
      worst = Math.max(worst, Math.abs(v - prev));
      prev = v;
      assert.ok(Math.abs(waveAt(w, u + 3, 0.0625) - v) < 1e-9, `${w} periodic`);
    }
    // a 1/4000 step: a sine moves ≤ 2π/4000; an eased edge over 1/16 of a cycle moves ≤ ~1.5 × 2 / 250
    assert.ok(worst < 0.02, `${w}: biggest step ${worst} (no one-frame jump, G13)`);
  }
});

ok('B deal: seeded note values and amplitudes, per pool and phrase', () => {
  for (const style of CANON_STYLE_IDS) {
    const rec = oscOf(style);
    const seen = new Set();
    for (let ph = 0; ph < 48; ph++) {
      const d = dealFor(1234, `pool:style:${style}`, ph, rec);
      assert.deepEqual(dealFor(1234, `pool:style:${style}`, ph, rec), d, 'deterministic');
      const note = d.periodBeats / rec.periodBeats;
      assert.ok(
        DEAL_NOTES.some((m) => Math.abs(m - note) < 1e-9) || d.periodBeats === MIN_PERIOD_BEATS,
        `${style}: a note value`,
      );
      assert.ok(d.periodBeats >= MIN_PERIOD_BEATS, 'never under a beat (G3)');
      assert.ok(d.amp >= DEAL_AMP[0] && d.amp <= DEAL_AMP[1]);
      seen.add(d.periodBeats);
    }
    assert.ok(seen.size >= 2, `${style}: the deal varies across phrases`);
  }
  assert.notDeepEqual(
    [0, 1, 2, 3].map((ph) => dealFor(1, 'pool:style:swiss', ph, oscOf('swiss'))),
    [0, 1, 2, 3].map((ph) => dealFor(1, 'pool:style:op', ph, oscOf('swiss'))),
    'pools deal independently',
  );
});

ok('C pose: rest at 0, fades in over a bar, never jumps (phrase deals crossfade)', () => {
  for (const style of CANON_STYLE_IDS) {
    const o = poseOpts(style);
    assert.equal(gardenOscillatePose(0, o), POSE_IDENTITY);
    assert.equal(gardenOscillatePose(-3, o), POSE_IDENTITY);
    const dt = 1 / 120; // 120 samples a beat (a 60 fps frame at 120 BPM is 1/30 beat)
    let prev = gardenOscillatePose(dt, o);
    let worst = 0;
    for (let t = 2 * dt; t < PHRASE_BEATS * 5; t += dt) {
      const p = gardenOscillatePose(t, o);
      worst = Math.max(worst, poseStep(prev, p));
      prev = p;
    }
    // px per 1/120 beat at unit 1000 px: the biggest Canon swing, capped, eased — well under a few px
    assert.ok(worst < 6, `${style}: biggest step ${worst.toFixed(3)} (no jump, deals crossfade)`);
    const early = gardenOscillatePose(FADE_IN_BEATS * 0.05, o);
    const full = Math.max(
      ...Array.from(
        { length: 64 },
        (_, i) =>
          Math.abs(gardenOscillatePose(8 + i / 8, o).dy || 0) +
          Math.abs(gardenOscillatePose(8 + i / 8, o).dx || 0) +
          Math.abs(gardenOscillatePose(8 + i / 8, o).dRot || 0),
      ),
    );
    assert.ok(
      Math.abs(early.dx) + Math.abs(early.dy) + Math.abs(early.dRot) < full * 0.05 + 1e-9,
      `${style}: faded in`,
    );
  }
});

ok('D amplitude: role scales it; type moves at half', () => {
  assert.deepEqual({ ...ROLE_AMP }, { lead: 1, supporting: 0.75, ground: 0.5 });
  assert.equal(TYPE_AMP, 0.5);
  assert.ok(isTypeMark({ key: 'field-3' }) && isTypeMark({ key: 'x', band: 'type' }) && !isTypeMark({ key: 'a' }));
  const W = 1000;
  const H = 1000;
  const items = [
    { key: 'L', assetId: 'a', x: 700, y: 300, castLead: true },
    { key: 'S', assetId: 'a', x: 700, y: 300, castSlot: 1 },
    { key: 'G', assetId: 'a', x: 700, y: 300 },
    { key: 'field-1', assetId: 'a', x: 700, y: 300 },
  ];
  const moved = applyGarden(items, { t: 9.3, seed: 7, W, H, styleOf: () => 'swiss', secPerBeat: 0.5, law: LAW });
  const d = moved.map((it, i) => Math.hypot(it.x - items[i].x, it.y - items[i].y));
  assert.ok(d[0] > 0, 'the lead moves');
  assert.ok(Math.abs(d[1] / d[0] - 0.75) < 1e-9 && Math.abs(d[2] / d[0] - 0.5) < 1e-9, 'supporting ¾, ground ½');
  assert.ok(Math.abs(d[3] / d[2] - TYPE_AMP) < 1e-9, 'a poem mark (ground) at half');
});

ok('E speed: the motion law caps the peak speed at any tempo and step', () => {
  for (const w of WAVES) {
    // the stated peak slope bounds the real one (a fine numeric derivative)
    let worst = 0;
    for (let i = 0; i < 20000; i++)
      worst = Math.max(worst, Math.abs(waveAt(w, (i + 1) / 20000, 0.0625) - waveAt(w, i / 20000, 0.0625)) * 20000);
    assert.ok(
      worst <= waveSlope(w, 0.0625) * 1.001,
      `${w}: slope ${worst.toFixed(2)} ≤ ${waveSlope(w, 0.0625).toFixed(2)}`,
    );
  }
  const capPx = LAW.speed.garden * 60; // GARDEN's own class (Matt, 2026-12-21)
  for (const style of CANON_STYLE_IDS) {
    const rec = oscOf(style);
    for (const secPerBeat of [0.125, 0.25, 0.5, 1]) {
      for (const note of DEAL_NOTES) {
        const P = Math.max(MIN_PERIOD_BEATS, rec.periodBeats * note);
        const s = speedScale(rec, P, 1000, secPerBeat, LAW);
        assert.ok(s > 0 && s <= 1);
        const perSec = waveSlope(rec.wave, rec.edgeBeats / P) / (P * secPerBeat); // the wave's steepest part
        const t = rec.targets;
        assert.ok(Math.max(t.x || 0, t.y || 0) * 1000 * s * perSec <= capPx + 1e-6, `${style}: translation capped`);
        assert.ok((t.rot || 0) * s * perSec <= LAW.turn.gardenDegPerSec + 1e-6, `${style}: rotation capped`);
      }
    }
  }
  assert.equal(speedScale(oscOf('swiss'), 2, 1000, 0, LAW), 1, 'no beat length: no cap to compute');
});

ok('F stage: only Canon-styled marks move; same array when still; pure; deterministic', () => {
  const items = [
    { key: 'a', assetId: 'a', x: 100, y: 100 },
    { key: 'b', assetId: 'b', x: 900, y: 500 },
  ];
  const frozen = JSON.stringify(items);
  const o = {
    t: 11.7,
    seed: 3,
    W: 1000,
    H: 1000,
    styleOf: (it) => (it.key === 'a' ? 'organic' : 'vaporwave'),
    secPerBeat: 0.5,
    law: LAW,
  };
  const out = applyGarden(items, o);
  assert.equal(JSON.stringify(items), frozen, 'input untouched');
  assert.notEqual(out[0], items[0], 'the organic mark moved');
  assert.equal(out[1], items[1], 'an unknown style joins no pool: untouched, same object');
  assert.deepEqual(applyGarden(items, o), out, 'deterministic');
  assert.equal(applyGarden(items, { ...o, t: 0 }), items, 't = 0: the same array');
  assert.equal(applyGarden(items, { ...o, styleOf: () => null }), items, 'no pool: the same array');
  assert.equal(applyGarden([], o).length, 0);
  // alpha is 0..100 on items: an alpha oscillator dims it by a share, never past 0, never above the placed opacity
  const fade = { ...oscOf('organic'), targets: { alpha: 0.5 } };
  const dims = gardenOscillatePose(11.7, {
    rec: fade,
    poolId: 'p',
    seed: 3,
    amp: 1,
    spread01: 0,
    unitPx: 1000,
    secPerBeat: 0.5,
    law: LAW,
  });
  assert.ok(dims.dAlpha <= 0 && dims.dAlpha >= -0.5, 'a share, dimming only');
  const a = 80 * Math.max(0, 1 + dims.dAlpha);
  assert.ok(a >= 40 && a <= 80, 'on a 0..100 alpha the dim stays a share of it');
});

const inputAt = (mb, extra = {}) => ({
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
  ...extra,
});
const itemsOf = (r, input) => {
  const out = r.resolveLayers(input);
  return (Array.isArray(out) ? out : out.layers)[0].items.map((it) => [it.x, it.y, it.rotation, it.scale]);
};

ok('G live: law 1 moves the stage; law 0, an off frame and no v1 clock leave it where it was', () => {
  const at = inputAt(37.3);
  const off = itemsOf(createLiveResolver({ garden: 0 }), at);
  const on = itemsOf(createLiveResolver({ garden: 1 }), at);
  assert.equal(on.length, off.length);
  const moved = on.filter((p, i) => p.some((v, k) => Math.abs(v - off[i][k]) > 1e-9)).length;
  assert.ok(moved >= on.length / 2, `marks move under garden 1 (${moved}/${on.length})`);
  assert.deepEqual(
    itemsOf(createLiveResolver(), { ...at, garden: 0 }),
    off,
    'a frame naming garden 0 (an off take) wins',
  );
  const v0 = { ...at, frameClock: { law: 0, beatPos: 37.3, motionBeats: null, bpm: 120, rateStep: 1 } };
  assert.deepEqual(
    itemsOf(createLiveResolver({ garden: 1 }), v0),
    itemsOf(createLiveResolver({ garden: 0 }), v0),
    'no v1 clock: still',
  );
  assert.throws(() => createLiveResolver({ garden: 10 }), /not a known GARDEN law/);
  const src = getMotionSource(GARDEN_OSCILLATE_SOURCE_ID);
  assert.ok(src && src.timeBase === 'bars' && src.family === 'driver', 'Motion Core is law: the source is registered');
});

ok('H wiring: before constructs expand; take, verify and playback carry the take\u2019s garden', () => {
  const lr = readFileSync(new URL('../gl/liveResolve.mjs', import.meta.url), 'utf8');
  const at = lr.indexOf('const gardenPosed = applyGarden(gardenPlaced, gardenOpts);'); // GD6 (#2842) split the call to tag motion
  assert.ok(
    at > 0 && at < lr.indexOf('items = constructPieceItems(items, {'),
    'the garden moves the wearer first (G25)',
  );
  assert.ok(lr.includes('const frameGarden = isGardenLawVersion(input.garden) ? input.garden : garden;'));
  const pf = readFileSync(new URL('../gl/performanceFile.mjs', import.meta.url), 'utf8');
  assert.ok(pf.includes('garden: checkGardenStamp(p.garden),'), 'verify replays under the take\u2019s garden');
  const pb = readFileSync(new URL('../gl/playback.mjs', import.meta.url), 'utf8');
  assert.ok(pb.includes('const garden = checkGardenStamp(p.garden);'));
  assert.ok(pb.includes('drawLaw: a.drawLaw, garden: a.garden }'), 'every played frame names it');
});

console.log(`gardenOscillate.selfcheck: ok (${n} checks)`);
