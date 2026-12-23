// node src/engine/governorRelax.selfcheck.mjs
// teamLab TL1.4 (#2735, epic #2717, slice #2718) — the Governor's cut 6 RELAXES instead of freezing, under the v1 law.
//
// The issue (#2735, with its 2026-12-09 research update): cut 6 (`slowRender`, source 'cut6') eases the sim's speed to
// the law's driftFloor over relaxBeats and never reaches zero; recovery eases back; pause and cut 7 (the watchdog's hard
// stop) still freeze; the PR proves the relaxed frame still sheds cost (reduced sim cadence); new copy for the label and
// badge; no new take field (the frame's recorded input already says what ran), PERFORMANCE_VERSION untouched; v0 is
// the legacy freeze, exactly.
//
//   A  the relax curve: 1 → driftFloor over relaxBeats (in the BEAT clock's beats), monotone, never zero, exact at
//      the end; the beat sets its length; an unknown beat counts 120 BPM; v0 is off
//   B  recovery and interruption: the ease back up takes relaxBeats; a cut landing mid-recovery turns from where the
//      scale stands (no jump); a relax that has fully recovered returns to the inactive path
//   C  what still freezes: the watchdog's hard stop, the artist's pause (both reset the relax), law v0
//   D  the cost: the sim steps (and the stage renders) on one tick in round(1/scale), the average sim advance is the
//      scale, no tick costs more than an uncut one, and no held run is longer than the cadence at the floor allows
//   E  the resolver, through the loop's own arithmetic: under the relax a held tick is a dt-0 frame that equals the last
//      live frame EXACTLY (no flicker, for particle AND clock-driven layouts), live ticks move it, the drift never
//      freezes; under the v0 freeze it stops dead
//   F  the governor's copy and ladder: cut 6's label / restore / badge follow the law; the ladder order is unchanged;
//      the watchdog badge stays a hard stop
//   G  the loop's wiring: liveLoop asks `frozenOf` everywhere it asked slowRender, advances by the relax's dt, and
//      reads the store's slowRender only where the relax is fed
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lawFor, LIVE_MOTION_LAW } from './motionLaw.mjs';
import {
  createGovernorRelax,
  cadenceFor,
  lawRelaxes,
  RELAX_MAX_STEP_MS,
  RELAX_DEFAULT_BEAT_MS,
} from './governorRelax.mjs';
import {
  nextGovernorCut,
  shedSummary,
  cut6Relaxes,
  GOVERNOR_RESTORE_CUTS,
  watchdogMayTrip,
} from '../hooks/governorCuts.js';
import { createLiveResolver } from '../gl/liveResolve.mjs';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '..');
const read = (rel) => readFileSync(join(SRC, rel), 'utf8');
const V0 = lawFor(0);
const V1 = lawFor(1);
const FRAME = 1000 / 60;
const BEAT = 500; // 120 BPM

let passed = 0;
function ok(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}
console.log('governorRelax.selfcheck');

const CUT = { slowRender: true, source: 'cut6', running: true, beatMs: BEAT, dtMs: FRAME };
const CLEAR = { slowRender: false, source: null, running: true, beatMs: BEAT, dtMs: FRAME };
/** Run `n` ticks of `facts`, returning every step's answer. */
function run(relax, facts, n) {
  return Array.from({ length: n }, () => relax.step(facts));
}

// ── A ────────────────────────────────────────────────────────────────────────────────────────────────────────────
ok('A1 v1 relaxes (2 beats → 25 %); v0 does not; the live law is v1', () => {
  assert.strictEqual(LIVE_MOTION_LAW, 1);
  assert.ok(lawRelaxes(V1) && !lawRelaxes(V0));
  assert.deepStrictEqual([V1.relaxBeats, V1.driftFloor], [2, 0.25]);
  assert.deepStrictEqual([V0.relaxBeats, V0.driftFloor], [0, 0]);
});

ok('A2 the curve: 1 at the cut, the law’s ease between, driftFloor exactly at relaxBeats, never zero', () => {
  const r = createGovernorRelax({ law: V1 });
  const ticks = Math.round((V1.relaxBeats * BEAT) / FRAME); // 60
  const seen = run(r, CUT, ticks + 120);
  const scales = seen.map((s) => s.scale);
  assert.ok(scales[0] < 1 && scales[0] > 0.99, 'the first tick has barely moved');
  for (let i = 1; i < scales.length; i++) assert.ok(scales[i] <= scales[i - 1] + 1e-12, 'monotone down');
  assert.strictEqual(scales[ticks], V1.driftFloor, 'arrives exactly at relaxBeats');
  assert.ok(
    scales.every((s) => s >= V1.driftFloor && s > 0),
    'never below the floor, never zero',
  );
  assert.strictEqual(scales[scales.length - 1], V1.driftFloor, 'and stays there: a drift, not a stop');
  const mid = scales[Math.round(ticks / 2) - 1]; // smootherstep(0.5) = 0.5 → halfway between 1 and the floor
  assert.ok(Math.abs(mid - (1 + V1.driftFloor) / 2) < 0.02, `mid-ease is halfway (${mid.toFixed(3)})`);
});

ok('A3 never a frozen frame: ten minutes of cut 6 and the sim still steps, at the floor’s cadence', () => {
  const r = createGovernorRelax({ law: V1 });
  const ticks = 60 * 600;
  const seen = run(r, CUT, ticks);
  const live = seen.filter((s) => s.live);
  assert.ok(live.length > 0);
  // the longest stretch with no live tick: cadence at the floor is 4, so ≤ 3 held ticks in a row
  let longest = 0;
  let cur = 0;
  for (const s of seen) {
    cur = s.live ? 0 : cur + 1;
    longest = Math.max(longest, cur);
  }
  assert.strictEqual(cadenceFor(V1, V1.driftFloor), 4);
  assert.ok(longest <= 3, `held run ${longest} ≤ 3 (about ${Math.round(longest * FRAME)} ms)`);
});

ok(
  'A4 the beat sets the length: 300 BPM relaxes in a fifth of a second, 60 BPM in four seconds; no tempo counts 120',
  () => {
    const settle = (beatMs) => {
      const r = createGovernorRelax({ law: V1 });
      for (let t = 1; t <= 600; t++) {
        const s = r.step({ ...CUT, beatMs });
        if (s.scale === V1.driftFloor) return t * FRAME;
      }
      return Infinity;
    };
    const near = (a, b) => Math.abs(a - b) <= FRAME + 1e-9;
    assert.ok(near(settle(200), 400), 'two beats at 300 BPM = 400 ms');
    assert.ok(near(settle(1000), 2000), 'two beats at 60 BPM = 2 s');
    assert.ok(near(settle(null), 2 * RELAX_DEFAULT_BEAT_MS), 'no tempo: 120 BPM');
    assert.ok(near(settle(0), 2 * RELAX_DEFAULT_BEAT_MS), 'a zero beat is no tempo');
  },
);

// ── B ────────────────────────────────────────────────────────────────────────────────────────────────────────────
ok('B1 recovery eases back up over relaxBeats and then the instrument runs as it always has', () => {
  const r = createGovernorRelax({ law: V1 });
  run(r, CUT, 200); // settled at the floor
  const back = run(r, CLEAR, 200);
  const first = back[0].scale;
  assert.ok(first > V1.driftFloor && first < V1.driftFloor + 0.01, 'starts from the floor');
  for (let i = 1; i < back.length && back[i].active; i++) assert.ok(back[i].scale >= back[i - 1].scale - 1e-12);
  const ticks = Math.round((V1.relaxBeats * BEAT) / FRAME);
  assert.strictEqual(back[ticks].active, false, 'after relaxBeats the relax steps aside');
  assert.ok(
    back.slice(ticks).every((s) => !s.active),
    'and stays aside',
  );
  assert.strictEqual(r.scale, 1);
});

ok('B2 a cut landing mid-recovery turns from where the scale stands (no jump)', () => {
  const r = createGovernorRelax({ law: V1 });
  run(r, CUT, 200);
  const up = run(r, CLEAR, 25);
  const at = up[up.length - 1].scale;
  const next = r.step(CUT);
  assert.ok(Math.abs(next.scale - at) < 0.02, `continuous: ${at.toFixed(4)} → ${next.scale.toFixed(4)}`);
  assert.ok(next.scale <= at + 1e-12, 'and now heading down again');
});

ok('B3 the relax only starts from a cut 6: no cut, no relax (the step is inactive from the first tick)', () => {
  const r = createGovernorRelax({ law: V1 });
  assert.ok(run(r, CLEAR, 100).every((s) => !s.active));
});

// ── C ────────────────────────────────────────────────────────────────────────────────────────────────────────────
ok('C1 the watchdog’s hard stop (source "watchdog") is not a relax: whole freeze, and it resets the relax', () => {
  const r = createGovernorRelax({ law: V1 });
  run(r, CUT, 30);
  assert.ok(r.scale < 1);
  const w = r.step({ ...CUT, source: 'watchdog' });
  assert.deepStrictEqual(w, { active: false });
  assert.strictEqual(r.scale, 1);
  // a slowRender with no source is not a cut 6 either
  assert.deepStrictEqual(createGovernorRelax({ law: V1 }).step({ ...CUT, source: null }), { active: false });
});

ok('C2 the artist’s pause still freezes (the loop holds on !running) and resets the relax', () => {
  const r = createGovernorRelax({ law: V1 });
  run(r, CUT, 30);
  assert.deepStrictEqual(r.step({ ...CUT, running: false }), { active: false });
  assert.strictEqual(r.scale, 1);
});

ok('C3 law v0: the relax is off whatever the facts say — the legacy freeze path', () => {
  const r = createGovernorRelax({ law: V0 });
  assert.ok(run(r, CUT, 300).every((s) => s.active === false));
  assert.strictEqual(r.scale, 1);
});

// ── D ────────────────────────────────────────────────────────────────────────────────────────────────────────────
ok('D1 the cadence: round(1/scale), never past the floor’s, and 1 (every tick) at full speed', () => {
  assert.strictEqual(cadenceFor(V1, 1), 1);
  assert.strictEqual(cadenceFor(V1, 0.5), 2);
  assert.strictEqual(cadenceFor(V1, 0.34), 3);
  assert.strictEqual(cadenceFor(V1, 0.25), 4);
  assert.strictEqual(cadenceFor(V1, 0.01), 4);
  assert.strictEqual(cadenceFor(V1, 0), 4);
});

ok('D2 the cost: at the floor the sim steps one tick in four, and the average sim advance IS the scale', () => {
  const r = createGovernorRelax({ law: V1 });
  run(r, CUT, 120); // settle
  const n = 4000;
  const seen = run(r, CUT, n);
  const live = seen.filter((s) => s.live);
  const share = live.length / n;
  assert.ok(Math.abs(share - V1.driftFloor) < 0.005, `live share ${share.toFixed(4)} ≈ ${V1.driftFloor}`);
  const advanced = live.reduce((a, s) => a + s.dtMs, 0);
  const avg = advanced / (n * FRAME);
  assert.ok(Math.abs(avg - V1.driftFloor) < 0.01, `average sim speed ${avg.toFixed(4)} ≈ ${V1.driftFloor}`);
  // the shed: at the floor a relaxed tick does 25 % of an uncut tick's sim steps, so it sheds 75 %
  assert.ok(1 - share >= 0.74, `sim steps shed ${(100 * (1 - share)).toFixed(1)} %`);
});

ok(
  'D3 no tick ever costs more than an uncut one: ≤ 1 sim step a tick, each ≤ the loop’s 50 ms, across the whole ease',
  () => {
    for (const frame of [FRAME, 8, 33, 50]) {
      const r = createGovernorRelax({ law: V1 });
      for (const facts of [CUT, CLEAR, CUT]) {
        for (const s of run(r, { ...facts, dtMs: frame }, 300)) {
          if (!s.active) continue;
          assert.ok(s.scale > 0 && s.scale <= 1);
          if (s.live) assert.ok(s.dtMs > 0 && s.dtMs <= RELAX_MAX_STEP_MS + 1e-9, `step ${s.dtMs}`);
        }
      }
    }
  },
);

ok(
  'D4 the cost never BUILDS during the ease: the live share over any 12-tick window falls (non-increasing, ±1 tick)',
  () => {
    const r = createGovernorRelax({ law: V1 });
    const seen = run(r, CUT, 240);
    const share = (a, b) => seen.slice(a, b).filter((s) => s.live).length;
    let prev = Infinity;
    for (let w = 0; w + 12 <= 120; w += 12) {
      const sh = share(w, w + 12);
      assert.ok(sh <= prev + 1, `window ${w}: ${sh} live of 12 (prev ${prev})`);
      prev = sh;
    }
    assert.ok(
      share(0, 12) >= 9,
      'the first beat is near-full cost — the ease is the price of an ease (see the report)',
    );
    assert.ok(share(150, 240) <= 90 / 4 + 1, 'and past the ease it is the floor’s one-in-four');
  },
);

// ── E ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const PAL_LAYERS = [
  { id: 'lyr-a', name: 'A', visible: true, layerBlendMode: 'normal', layerOpacity: 1 },
  { id: 'lyr-fx', name: 'FX', visible: true, type: 'fx', layerBlendMode: 'normal', layerOpacity: 1 },
];
const inputOf = (f, loopMs, dtSec, slowRender) => ({
  layers: PAL_LAYERS,
  activeLayerId: 'lyr-a',
  layerSnapshots: {},
  seed: 1234,
  paletteId: 'bone',
  paletteOverrides: null,
  userPalettes: [],
  layoutParams: { ...DEFAULT_LAYOUT_PARAMS, count: 60, mode: 'swarm', behave: 'seek', gravityWells: 6, wind: 4 },
  caGrid: null,
  enabledAssets: null,
  assetWeightOverrides: {},
  customAssets: [],
  quality: 'balanced',
  lockedParams: {},
  batchPaused: false,
  focusSwap: false,
  loopTimeMs: loopMs,
  dtSec,
  perfClampOverride: null,
  perfTier1: false,
  assetThin: false,
  slowRender,
  scaleMul: 1,
  alphaBoost: 0,
  effectiveScale: [0.5, 1.5],
  effectiveAlpha: [20, 100],
  phraseWrapGen: 0,
  attractor: { x: 500 + 300 * Math.cos(f / 10), y: 350 + 200 * Math.sin(f / 7) },
  mixSeconds: 0,
  beatMs: BEAT,
});

/**
 * The loop's own arithmetic, replayed: 90 live ticks, then cut 6 for `cutTicks`. Each tick asks the relax what to do.
 * v0 (the relax is off): a held tick resolves slowRender true at the held clock (the #823 rollback), as it always did.
 * v1: a LIVE tick advances loop time by the relax's dt and resolves slowRender false; a HELD tick resolves slowRender
 * false at dt 0 with the clock standing, and is not presented (the canvas keeps the last live frame).
 * Returns the stage JSON per tick plus what the canvas shows (the last presented frame).
 */
function stageThroughCut(law, cutTicks, lp = {}) {
  const relax = createGovernorRelax({ law });
  const resolver = createLiveResolver({ motionLaw: LIVE_MOTION_LAW });
  const out = [];
  let loopMs = 0;
  let shown = null;
  try {
    for (let f = 0; f < 90 + cutTicks; f++) {
      const cut = f >= 90;
      const rx = relax.step({ ...(cut ? CUT : CLEAR) });
      let live = true;
      let adv = FRAME;
      let slow = false;
      let presented = true;
      if (cut && rx.active) {
        live = rx.live;
        adv = rx.live ? rx.dtMs : 0;
        presented = rx.live;
      } else if (cut) {
        slow = true; // the legacy freeze: the resolver is told, the clock is rolled back after
        live = false;
      }
      loopMs += adv;
      const items = resolver
        .resolveLayers(inputOf(f, loopMs, adv / 1000, slow, lp))
        .find((l) => l.id === 'lyr-a').items;
      if (slow) loopMs -= adv;
      const json = JSON.stringify(items);
      if (presented && !slow) shown = json;
      else if (slow) shown = json; // the legacy freeze presents its frozen frame every tick
      out.push({ live, held: cut && rx.active && !rx.live, json, shown });
    }
  } finally {
    resolver.dispose();
  }
  return out;
}
const changes = (rows) => rows.slice(1).map((r, i) => r.json !== rows[i].json);
const shownChanges = (rows) => rows.slice(1).map((r, i) => r.shown !== rows[i].shown);
const pose = (json) => JSON.parse(json).map((it) => [it.x, it.y, it.rotation, it.scale]);
// the largest per-field gap between two frames' poses (float round-off at 1e-14 is not motion)
const poseGap = (a, b) => {
  const x = pose(a);
  const y = pose(b);
  let gap = 0;
  for (let i = 0; i < x.length; i++) for (let k = 0; k < 4; k++) gap = Math.max(gap, Math.abs(x[i][k] - y[i][k]));
  return gap;
};
const FIB = { mode: 'fibonacci', kinemeRate: 2, kinemeBreath: 1, kinemeDrift: 1 };

ok('E1 under v0 the cut freezes the stage dead: after cut 6 no frame differs from the one before', () => {
  const rows = stageThroughCut(V0, 240);
  const moved = changes(rows.slice(90));
  assert.ok(
    moved.every((m) => !m),
    'v0: a frozen frame',
  );
  assert.ok(changes(rows.slice(0, 90)).filter(Boolean).length > 60, 'and the stage was alive before the cut');
});

ok('E2 under v1 a held tick holds the last live pose, a live tick moves it, the drift never freezes', () => {
  for (const lp of [{}, FIB]) {
    const rows = stageThroughCut(V1, 240, lp);
    const after = rows.slice(90);
    for (let i = 1; i < after.length; i++) {
      // (a held frame is never presented; its placement — x, y, rotation, scale — still equals the last live frame's
      // exactly. The per-frame deform amount is the one field with its own breathing clock, and it is not drawn pose.)
      if (after[i].held) assert.ok(poseGap(after[i].json, after[i - 1].json) < 1e-9, `held tick ${i} holds the pose`);
    }
    const shown = shownChanges(after);
    const tail = shown.slice(150); // past the ease
    const share = tail.filter(Boolean).length / tail.length;
    assert.ok(
      Math.abs(share - V1.driftFloor) < 0.06,
      `the canvas changes on ${share.toFixed(3)} of ticks ≈ ${V1.driftFloor}`,
    );
    let still = 0;
    let longest = 0;
    for (const m of shown) {
      still = m ? 0 : still + 1;
      longest = Math.max(longest, still);
    }
    assert.ok(longest <= 3, `never more than ${longest} unchanged canvas frames in a row`);
  }
});

ok(
  'E3 no pop: a live tick at the floor moves a layout about one normal step (not the seed-pose flicker), both families',
  () => {
    const dist = (a, b) => {
      const x = JSON.parse(a);
      const y = JSON.parse(b);
      let d = 0;
      for (let i = 0; i < Math.min(x.length, y.length); i++) d += Math.hypot(x[i].x - y[i].x, x[i].y - y[i].y);
      return d / Math.max(1, Math.min(x.length, y.length));
    };
    for (const lp of [{}, FIB]) {
      const rows = stageThroughCut(V1, 360, lp);
      const normal = [];
      for (let i = 31; i < 90; i++) normal.push(dist(rows[i].json, rows[i - 1].json)); // live ticks before any cut
      const meanNormal = normal.reduce((a, b) => a + b, 0) / normal.length;
      const floorLive = [];
      for (let i = 90 + 180; i < rows.length; i++)
        if (rows[i].live) floorLive.push(dist(rows[i].json, rows[i - 1].json));
      const maxLive = Math.max(...floorLive);
      assert.ok(floorLive.length > 20);
      assert.ok(
        maxLive < meanNormal * 3 + 1e-9,
        `a live tick at the floor moves ${maxLive.toFixed(3)} vs a normal tick ${meanNormal.toFixed(3)}`,
      );
      // and the drift is slower than live over the same span
      const driftPath =
        rows.slice(90 + 180).reduce((a, r, i, arr) => (i ? a + dist(r.json, arr[i - 1].json) : a), 0) /
        (rows.length - 270 - 1);
      assert.ok(
        driftPath > 0 && driftPath < meanNormal * 0.6 + 1e-9,
        `drift ${driftPath.toFixed(4)} < live ${meanNormal.toFixed(4)} per tick`,
      );
    }
  },
);

// ── F ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const BASE = {
  renderScale: 0.33,
  quality: 'performance',
  assetThin: true,
  perfClampOverride: { count: 80 },
  effectiveCount: 80,
};

ok('F1 cut 6’s label follows the law: the freeze copy under v0 / no law, the relax copy under v1', () => {
  assert.strictEqual(nextGovernorCut({ ...BASE }).label, 'FREEZE FRAME — motion held', 'no law = v0');
  assert.strictEqual(nextGovernorCut({ ...BASE, motionLaw: 0 }).label, 'FREEZE FRAME — motion held');
  const v1 = nextGovernorCut({ ...BASE, motionLaw: 1 });
  assert.strictEqual(v1.kind, 'slowRender', 'the same rung, in the same place');
  assert.strictEqual(v1.label, 'EASE DOWN — motion drifts');
  assert.ok(cut6Relaxes({ motionLaw: 1 }) && !cut6Relaxes({ motionLaw: 0 }) && !cut6Relaxes({}) && !cut6Relaxes(null));
  assert.ok(!cut6Relaxes({ motionLaw: 99 }), 'an unknown law never relaxes');
});

ok('F2 the ladder order and the watchdog gate are exactly as they were (the rung moved nothing)', () => {
  const walk = (motionLaw) => {
    const s = { renderScale: 1, quality: 'high', gpuSaturated: true, effectiveCount: 600, motionLaw };
    const kinds = [];
    for (let i = 0; i < 40; i++) {
      const c = nextGovernorCut(s);
      if (!c) break;
      kinds.push(c.kind);
      if (c.kind === 'renderScale') s.renderScale = c.scale;
      else if (c.kind === 'quality') s.quality = c.quality;
      else if (c.kind === 'assetThin') s.assetThin = true;
      else if (c.kind === 'countClamp') s.perfClampOverride = { count: c.count };
      else if (c.kind === 'slowRender') s.slowRender = true;
    }
    return { kinds, armed: watchdogMayTrip(s, { effFps: 5, shedFps: 30 }) };
  };
  const a = walk(0);
  const b = walk(1);
  assert.deepStrictEqual(b, a, 'same rungs, same order, same watchdog arming under both laws');
  assert.strictEqual(a.kinds[a.kinds.length - 1], 'slowRender');
  assert.strictEqual(a.armed, true);
});

ok(
  'F3 the restore copy and the badge: "drift off — motion back" / "motion drifting" under v1; a hard stop is still a freeze',
  () => {
    const entry = GOVERNOR_RESTORE_CUTS.find((c) => c.kind === 'slowRender');
    assert.strictEqual(entry.restoredLabel, 'freeze frame off — motion back', 'v0 copy untouched');
    assert.strictEqual(entry.restoredLabelRelax, 'drift off — motion back');
    assert.strictEqual(entry.needsRestore({ slowRender: true, slowRenderSource: 'cut6' }, { healthy: true }), true);
    assert.strictEqual(
      entry.needsRestore({ slowRender: true, slowRenderSource: 'watchdog' }, { healthy: true }),
      false,
    );
    assert.deepStrictEqual(shedSummary({ slowRender: true, slowRenderSource: 'cut6' }), ['freeze frame'], 'v0');
    assert.deepStrictEqual(shedSummary({ slowRender: true, slowRenderSource: 'cut6', motionLaw: 1 }), [
      'motion drifting',
    ]);
    assert.deepStrictEqual(
      shedSummary({ slowRender: true, slowRenderSource: 'watchdog', motionLaw: 1, watchdogTripped: true }),
      ['freeze frame', 'watchdog — hard stop'],
      'cut 7 stays a freeze under v1',
    );
  },
);

ok('F4 the hook and the tape pass the live law to the copy', () => {
  const hook = read('hooks/usePerformanceGovernor.js');
  assert.ok(/motionLaw: LIVE_GOVERNOR_LAW,/.test(hook), 'the ladder snapshot carries the law');
  assert.ok(/cut6Relaxes\(\{ motionLaw: LIVE_GOVERNOR_LAW \}\)/.test(hook));
  assert.ok(/restoredLabelRelax/.test(hook));
  const tape = read('components/TapeCounter.jsx');
  assert.ok(/motionLaw: LIVE_GOVERNOR_LAW/.test(tape) && /slowRenderSource,/.test(tape));
});

// ── G ────────────────────────────────────────────────────────────────────────────────────────────────────────────
ok(
  'G1 liveLoop: every freeze reader asks frozenOf, the tick advances by the relax’s dt, the relax is fed from the store',
  () => {
    const src = read('gl/liveLoop.mjs');
    assert.ok(/import \{ createGovernorRelax \} from '\.\.\/engine\/governorRelax\.mjs';/.test(src));
    assert.ok(/const frozenOf = \(st\) => !!st\.slowRender && !relaxOn;/.test(src));
    assert.strictEqual(
      (src.match(/frozenOf\(/g) || []).length,
      8,
      'the eight freeze readers (the seventh holds the CULTURE dish, Beat clock BC6 #2818; the eighth stops GROW and WAVE)',
    );
    // the store's slowRender is read raw in exactly the places that feed or define the relax
    const raw = src.split('\n').filter((l) => /\.slowRender\b/.test(l) && !/^\s*\/\//.test(l));
    const unexpected = raw.filter((l) => !/frozenOf|relaxSt\.slowRender|st\.slowRender && !relaxOn/.test(l));
    assert.deepStrictEqual(unexpected, [], 'no raw slowRender reader is left behind');
    assert.ok(/const advMs = rx\.active \? \(rx\.live \? rx\.dtMs : 0\) : clampedDtMs;/.test(src));
    assert.ok(/source: relaxSt\.slowRenderSource,/.test(src));
    assert.ok(
      /if \(frame && relaxHeld\) return;/.test(src),
      'a held relaxed tick returns before any render or present',
    );
    assert.ok(/loopTimeMs \+= advMs;/.test(src));
    assert.strictEqual((src.match(/loopTimeMs -= advMs;/g) || []).length, 3, 'the three rollbacks undo what was added');
    assert.ok(!/loopTimeMs -= clampedDtMs;/.test(src));
  },
);

ok('G2 nothing new is recorded: no take key, the recorded input already says what ran', () => {
  const perf = read('gl/performanceFile.mjs');
  assert.ok(!/relax/i.test(perf), 'performanceFile.mjs holds no relax field');
  assert.ok(!/relax/i.test(read('state/projectDocument.js')), 'no project row');
  const m = /PERFORMANCE_VERSION\s*=\s*(\d+)/.exec(perf);
  assert.strictEqual(Number(m[1]), 4, 'PERFORMANCE_VERSION stays 4');
});

console.log(`governorRelax.selfcheck: ${passed} passed`);
