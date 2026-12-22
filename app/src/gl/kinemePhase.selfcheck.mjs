// kinemePhase.selfcheck.mjs — Beat clock BC7 (#2819): the per-slot phase origin keeps precision after very long runs.
//
//   A exact      slotPhase(t, p) matches an exact integer-millisecond reference (BigInt: (t_ms mod p_ms) / p_ms) to
//                within 1e-9 at 1 min, 24 h and 30 days, for periods from 125 ms to 8 s.
//   B float32    the float32 path the renderer takes today (naiveGpuSlotPhase) is measurably wrong at 24 h and 30 days
//                for a short kineme — the stutter the issue describes — so the fix has a real target.
//   C gpu        gpuSlotPhase (the double phase rounded once) stays within 2^-23 of the exact phase at 24 h and 30 days.
//   D wrap       the issue's acceptance: the pose at t = 7 days equals the pose at the wrapped equivalent (7 days minus
//                a whole number of periods) for every period that divides 7 days exactly.
//   E short      for a short run (t < 1 h) the double phase equals the plain float phase to within 1e-12, so the
//                primitive agrees with today's maths wherever today's maths is precise.
//   F guards     non-finite time, non-positive period and a negative time return a phase in [0, 1) and never NaN.
import assert from 'node:assert/strict';
import { slotPhase, gpuSlotPhase, naiveGpuSlotPhase, phaseDistance } from './kinemePhase.mjs';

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

console.log(`kinemePhase.selfcheck: ${n} checks passed`);
