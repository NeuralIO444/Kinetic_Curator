// gardenFollow.selfcheck.mjs — GARDEN GD2 (#2838): follow (garden law 2, live).
//
//   A paths     every leader path starts home (0 at u = 0), loops exactly once per FOLLOW_LOOP_BEATS (16 motion beats,
//               Matt 2026-12-21), stays bounded; the wander is seeded per pool.
//   B follow    the leader leads (no lag, full reach); a follower copies the leader's path late (lag 0.5–1.5 beats,
//               nearer = less) and less (its home spring keeps the rest); before its lag it stands home (no jump).
//   C speed     the motion law's GARDEN class caps the peak speed of every follow move, at any tempo.
//   D deal      law 1 deals oscillators only (a GD1 take replays exactly); law 2 deals oscillate or follow per pool
//               per phrase, seeded and deterministic, and both families occur.
//   E pose      under law 2 a mark never jumps — not at a family change (the phrase crossfade), not at the fade-in.
//   F stage     applyGarden under law 2: the leader is the pool's cast lead, else its first mark by key; law 1 (or no
//               law) is GD1 byte for byte; law 2 moves differently in a follow phrase.
//   G live      through the resolver: garden 2 differs from garden 1 in a follow phrase; garden 1 is GD1's output.
//   H wiring    the resolver hands the frame's garden law to applyGarden.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathAt, wanderPhases, pathPeakSlope, followDelta, FOLLOW_LOOP_BEATS, FOLLOW_LAG } from './gardenFollow.mjs';
import { familyFor, gardenMarkPose, gardenOscillatePose, applyGarden } from './gardenOscillate.mjs';
import { LEADER_PATHS, PHRASE_BEATS } from './garden.js';
import { CANON_BEHAVES } from '../data/canon/garden.js';
import { CANON_STYLE_IDS } from '../data/canon/styles.js';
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
const PH = wanderPhases(1234, 99);
const recOf = (style, fam) => CANON_BEHAVES[style].find((r) => r.family === fam);

ok('A paths: home at 0, one loop per 16 beats, bounded; the wander is seeded', () => {
  assert.equal(FOLLOW_LOOP_BEATS, 16);
  for (const p of LEADER_PATHS) {
    const z = pathAt(p, 0, PH);
    assert.ok(Math.abs(z.x) < 1e-12 && Math.abs(z.y) < 1e-12, `${p} starts home`);
    for (let i = 0; i <= 200; i++) {
      const a = pathAt(p, i / 200, PH);
      const b = pathAt(p, i / 200 + 1, PH);
      assert.ok(Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9, `${p} loops`);
      assert.ok(Math.hypot(a.x, a.y) <= 2.5, `${p} bounded`);
    }
  }
  assert.notDeepEqual(wanderPhases(1, 2), wanderPhases(1, 3), 'per pool');
  assert.deepEqual(wanderPhases(1, 2), wanderPhases(1, 2), 'deterministic');
});

ok('B follow: the leader leads; followers copy it late and less, from home', () => {
  const rec = recOf('organic', 'follow');
  const base = { rec, ph: PH, amp: 1, unitPx: 1000, secPerBeat: 0.5, law: LAW };
  const t = 21.3;
  const lead = followDelta(t, { ...base, lead: true });
  const p = pathAt(rec.follow.leaderPath, t / FOLLOW_LOOP_BEATS, PH);
  const ratio = lead.dx / p.x;
  assert.ok(Math.abs(lead.dy / p.y - ratio) < 1e-9, 'the leader is on its path');
  for (const lead01 of [0, 0.5, 1]) {
    const lag = FOLLOW_LAG[0] + (FOLLOW_LAG[1] - FOLLOW_LAG[0]) * lead01;
    const f = followDelta(t, { ...base, lead: false, lead01 });
    const q = pathAt(rec.follow.leaderPath, (t - lag) / FOLLOW_LOOP_BEATS, PH);
    const copy = 1 - rec.follow.homeSpring;
    assert.ok(Math.abs(f.dx - q.x * ratio * copy) < 1e-9 && Math.abs(f.dy - q.y * ratio * copy) < 1e-9, `lag ${lag}`);
  }
  assert.deepEqual(followDelta(1.2, { ...base, lead: false, lead01: 1 }), { dx: 0, dy: 0 }, 'home before its lag');
});

ok('C speed: every follow move stays under the motion law\u2019s GARDEN cap', () => {
  const cap = LAW.speed.garden * 60;
  for (const style of CANON_STYLE_IDS) {
    const rec = recOf(style, 'follow');
    for (const secPerBeat of [0.125, 0.25, 0.5, 1]) {
      const o = { rec, ph: PH, amp: 1, unitPx: 2000, secPerBeat, law: LAW, lead: true };
      let worst = 0;
      const dt = 1 / 64;
      let prev = followDelta(8, o);
      for (let t = 8 + dt; t < 8 + FOLLOW_LOOP_BEATS; t += dt) {
        const d = followDelta(t, o);
        worst = Math.max(worst, Math.hypot(d.dx - prev.dx, d.dy - prev.dy) / (dt * secPerBeat));
        prev = d;
      }
      assert.ok(worst <= cap * 1.001, `${style} at ${secPerBeat} s/beat: ${worst.toFixed(1)} ≤ ${cap} px/s`);
    }
    assert.ok(pathPeakSlope(rec.follow.leaderPath, PH) > 0);
  }
});

ok('D deal: law 1 is oscillators only; law 2 deals both families, seeded', () => {
  const fams = new Set();
  for (let ph = 0; ph < 64; ph++) {
    assert.equal(familyFor(7, 'pool:style:swiss', ph, 1), 'oscillate');
    const f = familyFor(7, 'pool:style:swiss', ph, 2);
    assert.equal(familyFor(7, 'pool:style:swiss', ph, 2), f, 'deterministic');
    fams.add(f);
  }
  assert.deepEqual([...fams].sort(), ['follow', 'oscillate']);
});

const markOpts = (style, extra = {}) => ({
  rec: recOf(style, 'oscillate'),
  followRec: recOf(style, 'follow'),
  poolId: `pool:style:${style}`,
  seed: 1234,
  amp: 1,
  spread01: 0.3,
  unitPx: 1000,
  secPerBeat: 0.5,
  law: LAW,
  gardenLaw: 2,
  ph: PH,
  lead: false,
  lead01: 0.4,
  ...extra,
});

ok('E pose: under law 2 no jump anywhere — family changes crossfade, the start fades in', () => {
  for (const style of CANON_STYLE_IDS) {
    const o = markOpts(style);
    const dt = 1 / 120;
    let prev = gardenMarkPose(dt, o);
    let worst = 0;
    let changes = 0;
    for (let ph = 1; ph < 8; ph++)
      if (familyFor(o.seed, o.poolId, ph, 2) !== familyFor(o.seed, o.poolId, ph - 1, 2)) changes++;
    for (let t = 2 * dt; t < PHRASE_BEATS * 8; t += dt) {
      const p = gardenMarkPose(t, o);
      worst = Math.max(worst, Math.abs(p.dx - prev.dx), Math.abs(p.dy - prev.dy), Math.abs(p.dRot - prev.dRot));
      prev = p;
    }
    assert.ok(worst < 6, `${style}: biggest step ${worst.toFixed(3)} (${changes} family changes)`);
  }
  assert.deepEqual(gardenMarkPose(9.1, { ...markOpts('op'), gardenLaw: 1 }), gardenOscillatePose(9.1, markOpts('op')));
});

const ITEMS = [
  { key: 'b', assetId: 'a', x: 600, y: 300 },
  { key: 'a', assetId: 'a', x: 300, y: 700 },
  { key: 'c', assetId: 'a', x: 800, y: 800, castLead: true },
];
const stageAt = (t, gardenLaw, items = ITEMS) =>
  applyGarden(items, { t, seed: 5, W: 1000, H: 1000, styleOf: () => 'organic', secPerBeat: 0.5, law: LAW, gardenLaw });
const followPhrase = (() => {
  for (let ph = 1; ph < 64; ph++) if (familyFor(5, 'pool:style:organic', ph, 2) === 'follow') return ph;
  return -1;
})();

ok('F stage: the leader is the cast lead (else the first key); law 1 is GD1; law 2 follows', () => {
  assert.ok(followPhrase > 0, 'a follow phrase is dealt');
  const t = followPhrase * PHRASE_BEATS + 6.5;
  assert.deepEqual(stageAt(t, 1), stageAt(t, undefined), 'no law = law 1');
  const two = stageAt(t, 2);
  assert.notDeepEqual(two, stageAt(t, 1), 'a follow phrase moves differently');
  // the cast lead leads: its move is the full path; without a cast lead, key "a" leads
  const d = (arr, i) => Math.hypot(arr[i].x - ITEMS[i].x, arr[i].y - ITEMS[i].y);
  assert.ok(d(two, 2) > 0);
  const noLead = ITEMS.map(({ castLead: _c, ...it }) => it);
  const nl = stageAt(t, 2, noLead);
  const ratio = (arr, i) => Math.hypot(arr[i].x - noLead[i].x, arr[i].y - noLead[i].y);
  assert.ok(ratio(nl, 1) > 0, 'key "a" leads when no cast lead stands');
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
  return (Array.isArray(out) ? out : out.layers)[0].items.map((it) => [it.x, it.y, it.rotation, it.scale]);
};

ok('G live: garden 2 follows in a follow phrase; garden 1 is GD1', () => {
  let differs = false;
  for (let ph = 1; ph < 12 && !differs; ph++) {
    const at = inputAt(ph * PHRASE_BEATS + 7.25);
    const one = itemsOf(createLiveResolver({ garden: 1 }), at);
    const two = itemsOf(createLiveResolver({ garden: 2 }), at);
    if (JSON.stringify(one) !== JSON.stringify(two)) differs = true;
  }
  assert.ok(differs, 'a follow phrase moves the stage differently under garden 2');
});

ok('H wiring: the resolver hands the frame\u2019s garden law to the stage', () => {
  const lr = readFileSync(new URL('../gl/liveResolve.mjs', import.meta.url), 'utf8');
  assert.ok(lr.includes('gardenLaw: frameGarden,'), 'applyGarden gets the frame\u2019s garden law');
});

console.log(`gardenFollow.selfcheck: ok (${n} checks)`);
