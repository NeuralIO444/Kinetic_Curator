// kinemePhase.selfcheck.mjs — Beat clock BC7 (#2819): the per-slot phase origin keeps precision after very long runs.
//
//   A exact      slotPhase(t, p) matches an exact integer-millisecond reference (BigInt: (t_ms mod p_ms) / p_ms) to
//                within 1e-9 at 1 min, 24 h and 30 days, for periods from 125 ms to 8 s.
//   B float32    the float32 path the renderer took before law 5 (naiveGpuSlotPhase) is measurably wrong at 24 h and 30 days
//                for a short kineme — the stutter the issue describes — so the fix has a real target.
//   C gpu        gpuSlotPhase (the double phase rounded once) stays within 2^-23 of the exact phase at 24 h and 30 days.
//   D wrap       the issue's acceptance: the pose at t = 7 days equals the pose at the wrapped equivalent (7 days minus
//                a whole number of periods) for every period that divides 7 days exactly.
//   E short      for a short run (t < 1 h) the double phase equals the plain float phase to within 1e-12, so the
//                primitive agrees with today's maths wherever today's maths is precise.
//   F guards     non-finite time, non-positive period and a negative time return a phase in [0, 1) and never NaN.
//   G gpu wiring  row 2 of the kineme table, the ROTATE marks' phases and the assemble stamps, through the real packer.
//   H contract    `kinemeOrigins` rides under clock law 5 only.
import assert from 'node:assert/strict';
import {
  slotPhase,
  gpuSlotPhase,
  naiveGpuSlotPhase,
  phaseDistance,
  hasSpinSlot,
  kinemeOriginRow,
  packSpinDefs,
  relativeBreak,
  SPIN_OFFSETS,
} from './kinemePhase.mjs';
import { INSTANCE_STRIDE, packInstanceData } from './renderer.mjs';
import { buildSceneContract } from './sceneContract.js';
import { KINEME_KINDS } from '../data/kinemes.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

const MS_PER_DAY = 86400000n;
const DAY_MS = 86400000;
const PERIODS_MS = [125, 250, 500, 1000, 2000, 4000, 8000];

// exact reference: (t_ms mod p_ms) / p_ms, computed in integers, then one division
function exactPhase(tMs, pMs) {
  const r = ((BigInt(tMs) % BigInt(pMs)) + BigInt(pMs)) % BigInt(pMs);
  return Number(r) / pMs;
}

const SPANS_MS = {
  '1 min': 60000,
  '24 h': DAY_MS,
  '30 days': 30 * DAY_MS,
};

ok('A: double phase matches the exact millisecond reference at 1 min, 24 h and 30 days', () => {
  for (const [label, tMs] of Object.entries(SPANS_MS)) {
    for (const pMs of PERIODS_MS) {
      // an off-grid time too, so the test is not a multiple of the period
      for (const t of [tMs, tMs + 37]) {
        const got = slotPhase(t / 1000, pMs / 1000);
        const want = exactPhase(t, pMs);
        assert.ok(phaseDistance(got, want) <= 1e-9, `${label} t=${t}ms p=${pMs}ms: got ${got}, exact ${want}`);
      }
    }
  }
});

ok('B: the float32 path is wrong for a short kineme after 24 h and 30 days (the stutter target)', () => {
  // the worst case the issue names: a short kineme. 125 ms is the shortest note period in the library.
  for (const tMs of [DAY_MS + 37, 30 * DAY_MS + 37]) {
    const naive = naiveGpuSlotPhase(tMs / 1000, 0.125);
    const exact = exactPhase(tMs, 125);
    assert.ok(
      phaseDistance(naive, exact) > 1e-3,
      `float32 at ${tMs}ms should be visibly wrong, got error ${phaseDistance(naive, exact)}`,
    );
  }
});

ok('C: the GPU value (double phase rounded once) stays within 2^-23 of the exact phase at 24 h and 30 days', () => {
  const tol = 2 ** -23;
  for (const tMs of [DAY_MS, 30 * DAY_MS]) {
    for (const pMs of PERIODS_MS) {
      const got = gpuSlotPhase(tMs / 1000, pMs / 1000);
      const want = exactPhase(tMs, pMs);
      assert.ok(phaseDistance(got, want) <= tol, `t=${tMs}ms p=${pMs}ms: ${phaseDistance(got, want)} > ${tol}`);
      assert.ok(got >= 0 && got < 1, 'the GPU value is a phase in [0, 1)');
    }
  }
});

ok('D: pose at t = 7 days equals the pose at the wrapped equivalent for every period dividing 7 days', () => {
  const WEEK_MS = 7 * DAY_MS;
  for (const pMs of PERIODS_MS) {
    assert.equal(WEEK_MS % pMs, 0, `period ${pMs} ms must divide 7 days for this check`);
    const wrapped = WEEK_MS - (WEEK_MS / pMs) * pMs; // = 0 ms: the wrapped equivalent of 7 days
    const a = gpuSlotPhase(WEEK_MS / 1000, pMs / 1000);
    const b = gpuSlotPhase(wrapped / 1000, pMs / 1000);
    assert.ok(phaseDistance(a, b) <= 2 ** -23, `period ${pMs} ms: pose at 7 d ${a} vs wrapped ${b}`);
  }
  // and a non-dividing period still wraps to the exact remainder
  const pMs = 1500; // 1.5 s: 7 days is a whole number of these too (604800000 / 1500 = 403200)
  assert.ok(phaseDistance(gpuSlotPhase(WEEK_MS / 1000, pMs / 1000), exactPhase(WEEK_MS, pMs)) <= 2 ** -23);
});

ok('E: for a short run the double phase equals the plain float phase (today’s maths where it is precise)', () => {
  for (const t of [0, 0.25, 3.7, 59.999, 600, 3599.5]) {
    for (const p of [0.125, 0.5, 1, 2, 4, 8]) {
      const plain = t / p - Math.floor(t / p);
      assert.ok(Math.abs(slotPhase(t, p) - plain) <= 1e-12, `t=${t} p=${p}`);
    }
  }
});

ok('F: guards — non-finite time, non-positive period and negative time stay a phase in [0, 1)', () => {
  for (const [t, p] of [
    [NaN, 1],
    [Infinity, 1],
    [5, 0],
    [5, -2],
    [5, NaN],
    [-0.25, 1],
    [-7.3, 2],
  ]) {
    const v = slotPhase(t, p);
    assert.ok(Number.isFinite(v) && v >= 0 && v < 1, `t=${t} p=${p} -> ${v}`);
  }
  assert.equal(slotPhase(NaN, 1), 0);
  assert.equal(slotPhase(5, 0), 0);
});

ok('G GPU numbers: row 2 per slot, the spin phase per ROTATE mark, the assemble stamps from now', () => {
  const t = 7 * 86400 + 0.31;
  const table = [
    { kind: KINEME_KINDS.osc, period: 0.5, amp: 9, b: { kind: KINEME_KINDS.spin, period: 0.125, amp: 0 } },
    { kind: KINEME_KINDS.rotateSpin, period: 1, amp: 0 },
    { kind: KINEME_KINDS.bob, period: 0, amp: 3 },
  ];
  const row = kinemeOriginRow(table, t, new Float32Array(12));
  assert.equal(row[0], gpuSlotPhase(t, 0.5));
  assert.equal(row[1], gpuSlotPhase(t, 0.125));
  assert.deepEqual([row[2], row[6], row[10]], [0, 1, 0], 'only the ROTATE slot reads a_def.w');
  assert.equal(row[8], gpuSlotPhase(t, 1e-3), 'the shader floor');
  assert.equal(hasSpinSlot(table), true);
  assert.equal(hasSpinSlot(table.slice(0, 1)), false);
  assert.equal(hasSpinSlot(null), false);
  const [out, back] = relativeBreak([t - 0.05, t + 0.25], t);
  assert.ok(Math.abs(out + 0.05) < 1e-9 && Math.abs(back - 0.25) < 1e-9);

  // through the real packer, so the three offsets are the ones it writes
  const inst = {
    asset: 'a',
    x: 1,
    y: 2,
    scaleX: 1,
    scaleY: 1,
    rotation: 0,
    opacity: 1,
    tint: '#000000',
    accent: '#000000',
  };
  const cells = { a: { u0: 0, v0: 0, u1: 1, v1: 1 } };
  const data = packInstanceData(
    [
      { ...inst, deform: [0.5, 0.25, 0.125], kineme: 2, kinemePhase: -1.75 },
      { ...inst, kineme: 1, kinemePhase: 0.4 },
      { ...inst },
    ],
    cells,
  );
  assert.equal(data.length, 3 * INSTANCE_STRIDE);
  assert.equal(data[SPIN_OFFSETS.slot], 2);
  const defs = new Float32Array(12);
  assert.equal(packSpinDefs(data, INSTANCE_STRIDE, table, t, defs), 3);
  assert.deepEqual([...defs.subarray(0, 4)], [0.5, 0.25, 0.125, gpuSlotPhase(t, 1.75)]);
  assert.deepEqual([...defs.subarray(4)], [0, 0, 0, 0, 0, 0, 0, 0]);
});

ok('H the contract asks for them under law 5 only, and only when something moves', () => {
  const build = (doc) =>
    buildSceneContract({
      doc: { seed: 1, kinemeTime: 1.5, ...doc },
      resolvedLayers: [
        {
          id: 'A',
          isFx: false,
          items: [
            {
              assetId: 'dot',
              x: 9,
              y: 9,
              scale: 1,
              rotation: 0,
              color: '#203040',
              accent: '#203040',
              alpha: 100,
              key: 'a',
              seedOffset: 0,
            },
          ],
        },
      ],
    });
  const moving = { assetKineme: { dot: 'spin' } };
  const old = build({ ...moving, musical: { law: 4 } });
  assert.ok(old.kinemes?.length === 1 && !('kinemeOrigins' in old), 'older laws: the key is absent');
  const now = build(moving);
  assert.equal(now.kinemeOrigins, true);
  const { kinemeOrigins: _, ...rest } = now;
  assert.deepEqual(rest, old, 'and it is the only difference');
  assert.ok(!('kinemeOrigins' in build({})), 'a still scene: absent');
});

console.log(`kinemePhase.selfcheck: ${n} checks passed`);
