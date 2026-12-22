// gardenTap.selfcheck.mjs — GARDEN GD4 (#2840): the QUEEN auto-taps pools (G19, G20).
//
//   A accent   the shared accent clock (what WEAVE WV3 reads): bar downbeats plus audio hits (a rise in the pulse), one
//              accent where the two meet, hits at most every HIT_MIN_BEATS, a missed bar line is not replayed, a
//              restart starts over, a repeated frame adds nothing.
//   B envelope 0 → 1 → 0, flat at both ends, settled after a few beats.
//   C rotation one pool at a time, the next pool on each accent; no tap between accents.
//   D ripple   the leader (cast lead) swells first; farther marks later; only the tapped pool moves differently.
//   E parity   no taps (absent, null, or no accent ringing) is byte-identical to GD1.
//   F smooth   no jump across many taps, and the swell never takes a mark over the motion law's speed ceilings.
//   G replay   deterministic from the recorded inputs; a tapper restored mid-ring carries on exactly; a pool set that
//              changes mid-ring does not move the tap; a layer that appears late is not popped into one.
import assert from 'node:assert/strict';
import { createAccentClock, ACCENT_KEEP_BEATS, HIT_MIN_BEATS, SAME_ACCENT_BEATS, HIT_RISE } from './accentClock.mjs';
import {
  createGardenTapper,
  tapEnvelope,
  swellGain,
  SWELL,
  TAP_ATTACK_BEATS,
  TAP_SETTLE_BEATS,
  TAP_LIFE_BEATS,
  TAP_GARDEN_LAW,
  ENV_SLOPE,
} from './gardenTap.mjs';
import { applyGarden, gardenOscillatePose, speedHeadroom, DEAL_NOTES } from './gardenOscillate.mjs';
import { MIN_PERIOD_BEATS } from './garden.js';
import { CANON_BEHAVES } from '../data/canon/garden.js';
import { CANON_STYLE_IDS } from '../data/canon/styles.js';
import { lawFor, LIVE_MOTION_LAW } from './motionLaw.mjs';
import { readFileSync } from 'node:fs';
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
const rec = (beatPos) => ({ law: 1, beatPos, motionBeats: beatPos, bpm: 120, rateStep: 1 });
const DT = 1 / 30; // a 60 fps frame at 120 BPM
/** Step a clock from `from` to `to`; `driveAt(beat)` is the audio pulse. */
const run = (clock, from, to, driveAt = () => null) => {
  let r;
  for (let i = 0; from + i * DT <= to + 1e-9; i++)
    r = clock.tick({ beats: from + i * DT, drive: driveAt(from + i * DT) });
  return r;
};
const pulseAt =
  (...beats) =>
  (b) =>
    Math.max(0, ...beats.map((h) => (b >= h - 1e-9 && b < h + 0.3 ? 0.09 * (1 - (b - h) / 0.3) : 0)));

ok('A accent: downbeats plus hits, merged, spaced, fresh, restartable (the WV3 API)', () => {
  const c = createAccentClock();
  const r = run(c, 0, 12.5);
  assert.deepEqual(
    r.accents.map((a) => [a.n, a.beat, a.kind]),
    [
      [2, 8, 'downbeat'],
      [3, 12, 'downbeat'],
    ],
    'older than ACCENT_KEEP_BEATS dropped, the numbering kept',
  );
  assert.ok(12.5 - 4 > ACCENT_KEEP_BEATS);
  assert.equal(r.count, 4, 'bars 0..3');
  assert.equal(r.last.beat, 12);
  assert.equal(c.tick({ beats: 4.2, drive: null }).count, 1, 'time going back starts over');

  const h = createAccentClock();
  const hr = run(h, 0, 7.9, pulseAt(1, 2.1, 6));
  assert.deepEqual(
    hr.accents.map((a) => a.kind),
    ['downbeat', 'hit', 'downbeat', 'hit'],
    'the hit at 1 is too close to the downbeat; 2.1 and 6 tap',
  );
  assert.ok(Math.abs(hr.accents[1].beat - 2.1) < DT && hr.accents[1].beat >= HIT_MIN_BEATS);

  const m = createAccentClock();
  run(m, 0, 3.6);
  const mr = run(m, 3.6 + DT, 5, pulseAt(3.8));
  assert.deepEqual(
    mr.accents.map((a) => a.kind),
    ['downbeat', 'hit'],
    'a kick just ahead of the bar line is that one accent',
  );

  const quiet = createAccentClock();
  assert.equal(run(quiet, 0, 3, () => HIT_RISE / 2).count, 1, 'under the rise: downbeats only');
  assert.equal(quiet.tick({ beats: 4 + SAME_ACCENT_BEATS + 0.2, drive: 0 }).count, 1, 'a bar line seen late is missed');
  const same = createAccentClock();
  same.tick({ beats: 0, drive: 0 });
  assert.equal(same.tick({ beats: 0, drive: 0 }).count, 1, 'a repeated frame adds nothing');
  assert.equal(createAccentClock().tick({ beats: NaN }).count, 0);
});

ok('B envelope: 0 → 1 → 0, flat at both ends, settled within a bar', () => {
  assert.equal(tapEnvelope(0), 0);
  assert.equal(tapEnvelope(-1), 0);
  assert.equal(tapEnvelope(TAP_ATTACK_BEATS), 1);
  assert.equal(tapEnvelope(TAP_ATTACK_BEATS + TAP_SETTLE_BEATS), 0);
  assert.equal(tapEnvelope(99), 0);
  let prev = 0;
  for (let a = 0.001; a < 5; a += 0.001) {
    const e = tapEnvelope(a);
    assert.ok(Math.abs(e - prev) <= ENV_SLOPE * 0.001 + 1e-9, 'slope bounded');
    prev = e;
  }
  assert.equal(TAP_GARDEN_LAW, 4);
  assert.equal(swellGain(Infinity, 1, 1), SWELL);
  assert.equal(swellGain(0.4, 0.4, 1), 0, 'no headroom: no swell');
});

// a stage: a swiss lead at the left, two swiss ground marks, an organic pool of two
const W = 1000;
const H = 1000;
const ITEMS = [
  { key: 'o1', assetId: 'organic', x: 500, y: 150 },
  { key: 's-far', assetId: 'swiss', x: 900, y: 800 },
  { key: 's-near', assetId: 'swiss', x: 250, y: 500 },
  { key: 's-lead', assetId: 'swiss', x: 100, y: 500, castLead: true },
  { key: 'o2', assetId: 'organic', x: 600, y: 850 },
];
const opts = (t, taps, extra = {}) => ({
  t,
  seed: 7,
  W,
  H,
  styleOf: (it) => it.assetId,
  secPerBeat: 0.5,
  law: LAW,
  layerKey: 'lyr-a',
  ...(taps === undefined ? {} : { taps }),
  ...extra,
});
/** A spy on where the tapper lands: applyGarden's own call, recorded. */
const spy = (taps, log) =>
  taps && {
    ...taps,
    land: (layer, a, pools) => {
      const at = taps.land(layer, a, pools);
      if (at) log.set(a.n, { ...at, beat: a.beat });
      return at;
    },
  };
/** Frames 0 → `to`: each with the stage tapped and untapped. */
const play = (to, { tapper = createGardenTapper(), drive = () => null, from = 0, items = () => ITEMS } = {}) => {
  const frames = [];
  const landed = new Map();
  for (let i = 0; from + i * DT <= to + 1e-9; i++) {
    const t = from + i * DT;
    const taps = spy(tapper.frame(rec(t), drive(t)), landed);
    const list = items(t);
    frames.push({ t, items: list, on: applyGarden(list, opts(t, taps)), off: applyGarden(list, opts(t)) });
  }
  return { frames, landed, tapper };
};
const differs = (f) => f.items.map((it, i) => JSON.stringify(f.on[i]) !== JSON.stringify(f.off[i]));

ok('C rotation: one pool at a time, the next pool on each accent', () => {
  const { landed } = play(19);
  const pools = CANON_STYLE_IDS.filter((id) => id === 'swiss' || id === 'organic');
  assert.deepEqual(
    [...landed.keys()].sort((a, b) => a - b),
    [0, 1, 2, 3, 4],
  );
  for (const [k, at] of landed) {
    assert.equal(at.pool, pools[k % 2], `accent ${k} → ${pools[k % 2]}`);
    assert.equal(at.beat, k * 4, 'on the downbeat only');
  }
  const swiss = [...landed.values()].find((a) => a.pool === 'swiss');
  assert.deepEqual([swiss.x, swiss.y], [100, 500], 'on the leader: the cast lead, not the first item');
  const organic = [...landed.values()].find((a) => a.pool === 'organic');
  assert.deepEqual([organic.x, organic.y], [500, 150], 'no hero: the first mark');
});

ok('D ripple: out from the leader, only the tapped pool, settled within a bar', () => {
  const { frames, landed } = play(16);
  for (const [k, at] of landed) {
    if (at.beat < 4 || at.beat > 8) continue; // past the fade-in, one tap ringing
    const first = ITEMS.map(() => null);
    for (const f of frames.filter((f) => f.t >= at.beat && f.t < at.beat + 3.9))
      differs(f).forEach((d, i) => {
        if (d && first[i] === null) first[i] = f.t;
      });
    ITEMS.forEach((it, i) => {
      if (it.assetId !== at.pool) assert.equal(first[i], null, `tap ${k}: ${it.key} is not in the pool`);
    });
    if (at.pool === 'organic') assert.ok(first[0] !== null && first[4] > first[0], 'the leader first');
    else assert.ok(first[3] !== null && first[2] >= first[3] && first[1] > first[2], 'leader, near, far');
  }
  assert.ok(TAP_LIFE_BEATS <= 4, 'a downbeat tap is spent before the next bar line: one pool at a time');
  const late = createGardenTapper();
  late.frame(rec(0), null);
  assert.equal(late.frame(rec(3.9), null).accents.length, TAP_LIFE_BEATS > 3.9 ? 1 : 0);
  assert.equal(late.frame(rec(TAP_LIFE_BEATS), null).accents.filter((a) => a.n === 0).length, 0, 'spent: off the list');
});

ok('E parity: no taps is byte-identical to GD1', () => {
  for (const t of [0.5, 3.1, 9.9, 16.2, 33]) {
    const base = JSON.stringify(applyGarden(ITEMS, opts(t)));
    assert.equal(JSON.stringify(applyGarden(ITEMS, opts(t, null))), base);
    assert.equal(JSON.stringify(applyGarden(ITEMS, opts(t, { now: t, secPerBeat: 0.5, accents: [] }))), base);
    const o = {
      rec: oscOf('swiss'),
      poolId: 'pool:style:swiss',
      seed: 1,
      amp: 1,
      unitPx: 1000,
      secPerBeat: 0.5,
      law: LAW,
    };
    assert.deepEqual(gardenOscillatePose(t, { ...o, swell: 0 }), gardenOscillatePose(t, o));
  }
  assert.equal(createGardenTapper().frame(null, 1), null, 'no clock record: no taps');
  assert.equal(createGardenTapper().snapshotState(), null);
});

ok('F smooth: no jump, and the swell stays under the speed ceilings', () => {
  const drive = pulseAt(2.3, 6.5, 10.2, 14.7, 22.1);
  const { frames } = play(40, { drive });
  for (let k = 1; k < frames.length; k++) {
    ITEMS.forEach((_, i) => {
      const step = Math.hypot(frames[k].on[i].x - frames[k - 1].on[i].x, frames[k].on[i].y - frames[k - 1].on[i].y);
      assert.ok(step <= LAW.speed.garden * 1.6, `${ITEMS[i].key} at ${frames[k].t.toFixed(2)}: ${step.toFixed(2)} px`);
    });
  }
  // the ceiling, style by style, at every note value: the fastest the swollen oscillator moves, with the envelope's own
  // speed, against the ceiling GD1 caps to (deal crossfades left out: phrase 2 from its second beat)
  const capPx = LAW.speed.garden * 60;
  const seen = [];
  for (const style of CANON_STYLE_IDS) {
    const r = oscOf(style);
    for (const secPerBeat of [0.25, 0.5, 1]) {
      const o = { rec: r, poolId: `pool:style:${style}`, seed: 99, amp: 1, unitPx: 1000, secPerBeat, law: LAW };
      const dt = 1 / 960;
      for (let phase = 0; phase < 8; phase++) {
        const tap = 18 + phase * 1.37;
        const at = (t) => gardenOscillatePose(t, { ...o, swell: tapEnvelope(t - tap), swellSecPerBeat: secPerBeat });
        let prev = at(tap);
        for (let t = tap + dt; t < tap + TAP_LIFE_BEATS && t < 31.9; t += dt) {
          const p = at(t);
          const pxPerSec = Math.max(Math.abs(p.dx - prev.dx), Math.abs(p.dy - prev.dy)) / (dt * secPerBeat);
          const degPerSec = Math.abs(p.dRot - prev.dRot) / (dt * secPerBeat);
          assert.ok(pxPerSec <= capPx * 1.001, `${style}: ${pxPerSec.toFixed(1)} px/s`);
          assert.ok(degPerSec <= LAW.turn.gardenDegPerSec * 1.001, `${style}: ${degPerSec.toFixed(1)} °/s`);
          prev = p;
        }
      }
      for (const note of DEAL_NOTES)
        seen.push(speedHeadroom(r, Math.max(MIN_PERIOD_BEATS, r.periodBeats * note), 1000, secPerBeat, LAW));
    }
  }
  assert.ok(seen.some((h) => h < 1) && seen.some((h) => h > 1 + SWELL), 'both capped and free oscillators covered');
  // and it does swell: a ground mark, untouched by the cap or not, moves farther under a tap
  const o = {
    rec: oscOf('organic'),
    poolId: 'pool:style:organic',
    seed: 99,
    amp: 0.5,
    unitPx: 1000,
    secPerBeat: 0.5,
    law: LAW,
  };
  const big = gardenOscillatePose(20.3, { ...o, swell: 1 });
  const base = gardenOscillatePose(20.3, o);
  const mag = (p) => Math.abs(p.dx) + Math.abs(p.dy) + Math.abs(p.dRot) + Math.abs(p.sx - 1) + Math.abs(p.dAlpha);
  assert.ok(Math.abs(mag(big) / mag(base) - (1 + SWELL)) < 1e-9, 'free oscillator: the full swell');
});

ok('G replay: deterministic, restorable mid-ring, sticky against stage changes', () => {
  const drive = pulseAt(2.3, 6.5, 10.2);
  const a = play(14, { drive });
  const b = play(14, { drive });
  assert.equal(JSON.stringify(a.frames), JSON.stringify(b.frames), 'the same inputs, the same frames');
  const head = play(8.5 - DT, { drive });
  const resumed = createGardenTapper();
  resumed.restoreState(JSON.parse(JSON.stringify(head.tapper.snapshotState())));
  const tail = play(14, { tapper: resumed, drive, from: head.frames.at(-1).t + DT });
  const want = a.frames.slice(head.frames.length);
  assert.equal(tail.frames.length, want.length);
  tail.frames.forEach((f, i) =>
    f.on.forEach((it, k) => assert.ok(Math.abs(it.x - want[i].on[k].x) < 1e-9, `resume at ${f.t.toFixed(2)}`)),
  );
  // the other pool leaves mid-ring: the tap already ringing neither moves to another pool nor changes
  const full = play(7.9);
  const rung = full.landed.get(1).pool;
  const gone = play(7.9, { items: (t) => (t > 4.6 ? ITEMS.filter((i) => i.assetId === rung) : ITEMS) });
  assert.equal(gone.landed.get(1).pool, rung);
  for (const [k, f] of gone.frames.entries())
    f.on.forEach((it) => {
      if (it.assetId === rung)
        assert.deepEqual(
          it,
          full.frames[k].on.find((q) => q.key === it.key),
          'no re-aim',
        );
    });
  // a layer first seen late in a ring is left alone
  const t2 = createGardenTapper();
  for (let t = 0; t < 5.5; t += DT) t2.frame(rec(t), null);
  const lateTaps = t2.frame(rec(5.5), null);
  assert.deepEqual(applyGarden(ITEMS, opts(5.5, lateTaps, { layerKey: 'lyr-new' })), applyGarden(ITEMS, opts(5.5)));
});

// Wired (2026-12-21): the resolver ticks the taps under garden law 4 (TAP_GARDEN_LAW), and only then.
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
  frameClock: { law: 1, beatPos: mb, motionBeats: mb, bpm: 120, rateStep: 1 },
});
ok('wired: garden 4 taps through the resolver, garden 3 never does; the hook rides the snapshot', () => {
  const run = (garden) => {
    const r = createLiveResolver({ garden });
    const out = [];
    for (let f = 0; f < 240; f++) {
      const res = r.resolveLayers(liveInput(8 + f / 30));
      out.push(JSON.stringify((Array.isArray(res) ? res : res.layers)[0].items.map((it) => [it.x, it.y, it.scale])));
    }
    return out;
  };
  const three = run(3);
  const four = run(4);
  assert.ok(
    four.some((f, i) => f !== three[i]),
    'a downbeat tap swells a pool under garden 4',
  );
  const lr = readFileSync(new URL('../gl/liveResolve.mjs', import.meta.url), 'utf8');
  assert.ok(/frameGarden >= TAP_GARDEN_LAW\s*\?\s*gardenTapper\.frame\(input\.frameClock, input\.beatDrive\)/.test(lr));
  assert.ok(lr.includes('taps: gardenTaps,') && lr.includes('gardenTapper.restoreState(snap.gardenTaps);'));
});

console.log(`gardenTap.selfcheck: ok (${n} checks)`);
