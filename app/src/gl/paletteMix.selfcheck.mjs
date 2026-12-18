// paletteMix.selfcheck.mjs — VJ MIX crossfade state machine (#278).
//
// Node-only: the machine is pure (no GL), so the whole lifecycle — cut,
// dissolve, arming, retarget, cancel — is unit-tested here.

import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import {
  MIX_MIN,
  MIX_MAX,
  MIX_DEFAULT,
  sanitizeMixSeconds,
  mixEase,
  morphEase,
  createPaletteMix,
} from './paletteMix.mjs';

function base(over = {}) {
  return {
    id: 'praystation',
    overrides: null,
    userPalettes: null,
    mixSeconds: 2,
    now: 1000,
    canDissolve: true,
    bakeReady: true,
    ...over,
  };
}

// sanitizeMixSeconds
assert.strictEqual(sanitizeMixSeconds(2), 2);
assert.strictEqual(sanitizeMixSeconds(0), 0);
assert.strictEqual(sanitizeMixSeconds(8), 8);
assert.strictEqual(sanitizeMixSeconds(-3), MIX_MIN);
assert.strictEqual(sanitizeMixSeconds(99), MIX_MAX);
assert.strictEqual(sanitizeMixSeconds(2.5), 2.5);
assert.strictEqual(sanitizeMixSeconds(NaN), MIX_DEFAULT);
assert.strictEqual(sanitizeMixSeconds('nope'), MIX_DEFAULT);
assert.strictEqual(sanitizeMixSeconds(undefined), MIX_DEFAULT);

// mixEase — smootherstep: 0→0, 1→1, monotonic, eased midpoint
assert.strictEqual(mixEase(0), 0);
assert.strictEqual(mixEase(1), 1);
assert.strictEqual(mixEase(-5), 0);
assert.strictEqual(mixEase(9), 1);
const mid = mixEase(0.5);
assert.ok(mid > 0 && mid < 1, 'midpoint inside (0,1)');
assert.ok(Math.abs(mid - 0.5) < 1e-9, 'smootherstep is symmetric at 0.5');
let prev = -1;
for (let i = 0; i <= 20; i++) {
  const v = mixEase(i / 20);
  assert.ok(v >= prev, 'monotonic');
  prev = v;
}

// First sighting with no previous frame → hard cut, never a dissolve.
{
  const m = createPaletteMix();
  const ev = m.update(base({ canDissolve: false }));
  assert.strictEqual(ev.kind, 'cut');
  assert.strictEqual(m.isDissolving(), false);
  assert.deepStrictEqual(m.update(base({ now: 2000 })), { kind: 'none' });
}

// MIX = 0 → hard cut even when a previous frame exists.
{
  const m = createPaletteMix();
  m.update(base({ canDissolve: false }));
  const ev = m.update(base({ id: 'v01d', mixSeconds: 0, now: 2000 }));
  assert.strictEqual(ev.kind, 'cut');
  assert.strictEqual(m.isDissolving(), false);
}

// Full dissolve lifecycle: start → mix progresses eased → done.
{
  const m = createPaletteMix();
  m.update(base({ canDissolve: false, now: 0 }));
  const start = m.update(base({ id: 'v01d', now: 1000 }));
  assert.strictEqual(start.kind, 'start');
  assert.strictEqual(start.dur, 2);
  assert.strictEqual(start.retarget, false);
  assert.strictEqual(m.isDissolving(), true);
  let ev = m.update(base({ id: 'v01d', now: 1500 }));
  assert.strictEqual(ev.kind, 'mix');
  assert.strictEqual(ev.t, 0, 'clock starts when the bake lands, not at switch time');
  ev = m.update(base({ id: 'v01d', now: 2000 }));
  assert.strictEqual(ev.kind, 'mix');
  assert.ok(Math.abs(ev.t - mixEase(0.25)) < 1e-9, 't eased from dissolve start');
  ev = m.update(base({ id: 'v01d', now: 3499 }));
  assert.strictEqual(ev.kind, 'mix');
  assert.ok(ev.t < 1 && ev.t > 0.999, 'nearly done but not done');
  ev = m.update(base({ id: 'v01d', now: 3500 }));
  assert.strictEqual(ev.kind, 'done');
  assert.strictEqual(m.isDissolving(), false);
  assert.deepStrictEqual(m.update(base({ id: 'v01d', now: 4000 })), { kind: 'none' });
}

// Arming: the dissolve waits for the incoming palette's atlas bake.
{
  const m = createPaletteMix();
  m.update(base({ canDissolve: false, now: 0 }));
  m.update(base({ id: 'v01d', now: 1000, bakeReady: false }));
  const ev = m.update(base({ id: 'v01d', now: 5000, bakeReady: false }));
  assert.strictEqual(ev.kind, 'arming');
  assert.strictEqual(m.isDissolving(), true);
  // The clock starts when the bake lands, not at switch time.
  const go = m.update(base({ id: 'v01d', now: 9000, bakeReady: true }));
  assert.strictEqual(go.kind, 'mix');
  assert.strictEqual(go.t, 0);
  const done = m.update(base({ id: 'v01d', now: 11000, bakeReady: true }));
  assert.strictEqual(done.kind, 'done');
}

// Rapid successive switch retargets: keeps the ORIGINAL held frame, just
// retargets the incoming palette — converges, never stacks.
{
  const m = createPaletteMix();
  m.update(base({ canDissolve: false, now: 0 }));
  m.update(base({ id: 'v01d', now: 1000 }));
  m.update(base({ id: 'v01d', now: 1500 }));
  const re = m.update(base({ id: 'hydra', now: 1600 }));
  assert.strictEqual(re.kind, 'start');
  assert.strictEqual(re.retarget, true);
  assert.strictEqual(m.isDissolving(), true);
  // Retarget re-arms: the new incoming palette's bake must land first.
  const rearm = m.update(base({ id: 'hydra', now: 3600 }));
  assert.strictEqual(rearm.kind, 'mix');
  assert.strictEqual(rearm.t, 0);
  const done = m.update(base({ id: 'hydra', now: 5600 }));
  assert.strictEqual(done.kind, 'done');
}

// Swatch edits (overrides identity change) trigger a dissolve too — the
// loop's canDissolve already encodes "a snapshottable frame exists".
{
  const m = createPaletteMix();
  const o1 = { swatches: ['#ff0000'] };
  m.update(base({ canDissolve: false, now: 0 }));
  m.update(base({ now: 1000 }));
  const ev = m.update(base({ overrides: o1, now: 2000 }));
  assert.strictEqual(ev.kind, 'start');
  assert.strictEqual(ev.retarget, false);
  assert.strictEqual(m.isDissolving(), true);
}

// cancel() abandons the dissolve: the next update hard-cuts, never
// compositing against a dead hold target (context loss path).
{
  const m = createPaletteMix();
  m.update(base({ canDissolve: false, now: 0 }));
  m.update(base({ id: 'v01d', now: 1000 }));
  m.cancel();
  assert.strictEqual(m.isDissolving(), false);
  const ev = m.update(base({ id: 'hydra', now: 2000 }));
  assert.strictEqual(ev.kind, 'start');
  assert.strictEqual(ev.retarget, false, 'cancel cleared the dissolve, so this is fresh');
}

// Identity compare: same references → no spurious dissolve.
{
  const m = createPaletteMix();
  const o = { swatches: ['#ff0000'] };
  m.update(base({ canDissolve: false, now: 0 }));
  m.update(base({ overrides: o, now: 1000, canDissolve: false }));
  assert.deepStrictEqual(m.update(base({ overrides: o, now: 2000 })), { kind: 'none' });
  assert.strictEqual(m.isDissolving(), false);
}

// Spine E: Mode chip change triggers dissolve wipe.
{
  const m = createPaletteMix();
  m.update(base({ canDissolve: false, now: 0, mode: 'grid' }));
  const ev = m.update(base({ now: 1000, mode: 'swarm' }));
  assert.strictEqual(ev.kind, 'start');
  assert.strictEqual(ev.retarget, false);
  assert.strictEqual(m.isDissolving(), true);
  const mix = m.update(base({ now: 2000, mode: 'swarm' }));
  assert.strictEqual(mix.kind, 'mix');
}

// #722: a behave change eases the verb. It does not dissolve the canvas.
{
  const m = createPaletteMix();
  m.update(base({ canDissolve: false, now: 0, mode: 'swarm', behave: 'cruise' }));
  const ev = m.update(base({ now: 1000, mode: 'swarm', behave: 'wander' }));
  assert.notStrictEqual(ev.kind, 'start');
  assert.strictEqual(m.isDissolving(), false);
}

// Spine E: Manual scrubT drives dissolve directly.
{
  const m = createPaletteMix();
  m.update(base({ canDissolve: false, now: 0, mode: 'grid' }));
  m.update(base({ now: 1000, mode: 'swarm', scrubT: 0 }));
  const ev = m.update(base({ now: 1500, mode: 'swarm', scrubT: 0.5 }));
  assert.strictEqual(ev.kind, 'mix');
  assert.ok(Math.abs(ev.t - mixEase(0.5)) < 1e-9);
  const done = m.update(base({ now: 2000, mode: 'swarm', scrubT: 1.0 }));
  assert.strictEqual(done.kind, 'done');
  assert.strictEqual(m.isDissolving(), false);
}

// #453 — one clock: the dissolve must tick on the SAME accumulator the
// item morph reads (input.loopTimeMs, spine-A master clock), not the wall
// clock. Two clocks make their tails land frames apart — the held
// old-frame ghost snaps off while items are still easing in: the
// end-of-morph stutter/pop found in #464's QA. Pins the wiring: red on
// `now: performance.now()`, green on `now: loopTimeMs`.
{
  const src = readFileSync(new URL('./liveLoop.mjs', import.meta.url), 'utf8');
  const at = src.indexOf('paletteMix.update(');
  assert.ok(at >= 0, 'paletteMix.update call found in liveLoop.mjs');
  const call = src.slice(at, src.indexOf('});', at));
  assert.ok(call.includes('now: loopTimeMs'), 'dissolve ticks on loopTimeMs — the same clock the item morph reads');
  assert.ok(!call.includes('performance.now()'), 'no wall clock in the dissolve tick (#453: two time domains)');
}

// Always Alive Protocol — morphEase: smooth ease-in / ease-out (smootherstep).
// Endpoints EXACT (f(1) === 1 matters: the landing frame IS the target, no residue),
// clamped input, monotone inside [0,1] (TRANSITIONS invariant I1), zero jerk at endpoints.
assert.strictEqual(typeof morphEase, 'function');
assert.strictEqual(morphEase(0), 0);
assert.strictEqual(morphEase(1), 1, 'exact landing — no 0.999 residue');
assert.strictEqual(morphEase(-5), 0);
assert.strictEqual(morphEase(9), 1);
{
  let prevE = -1;
  for (let i = 0; i <= 40; i++) {
    const v = morphEase(i / 40);
    assert.ok(v >= prevE, 'morphEase monotone');
    assert.ok(v >= 0 && v <= 1, 'morphEase stays in [0,1] (I1 — no overshoot)');
    prevE = v;
  }
}
assert.strictEqual(morphEase(0.5), 0.5, 'smooth symmetric ease at midpoint');
assert.ok(morphEase(0.1) < 0.1, 'eases in gently at the start');
assert.ok(morphEase(0.9) > 0.9, 'eases out softly into the landing');

// #2868 (grant 2) — the board key. Under motion law 2 the dissolve is the live stage's transition, so it must start on
// every board change the item morph's signature sees: seed, seed offsets, mirror, symmetry, asset weights — and on
// nothing else. liveLoop passes them in that order, a fresh array every frame (compared by element identity).
{
  const offsets = { a: 0 };
  const weights = {};
  const B = (over = {}) => {
    const v = { seed: 1234, offsets, mirror: 'off', symmetry: 'none', weights, ...over };
    return [v.seed, v.offsets, v.mirror, v.symmetry, v.weights];
  };
  const at = (board, over = {}) => base({ mode: 'grid', behave: 'drift', assetsKey: 'a,b', board, ...over });
  const settle = (m, board) => {
    m.update(at(board, { now: 2000 })); // armed -> mix (start stamped)
    assert.strictEqual(m.update(at(board, { now: 9000 })).kind, 'done');
  };
  const m = createPaletteMix();
  m.update(at(B(), { canDissolve: false })); // first frame: a cut, nothing held
  assert.strictEqual(m.update(at(B())).kind, 'none', 'a fresh array of the same values is no change (per-frame array)');
  const cases = [
    ['a seed-only roll (SHUFFLE / EVOLVE / a deal keeping mode, palette, assets)', { seed: 5678 }],
    ['a seed-offset re-roll', { offsets: { a: 3 } }],
    ['a mirror press', { mirror: 'x' }],
    ['a symmetry press', { symmetry: 'radial4' }],
    ['an asset-weight edit', { weights: { a: 0.5 } }],
  ];
  for (const [what, over] of cases) {
    const next = B(over);
    const ev = m.update(at(next));
    assert.strictEqual(ev.kind, 'start', `${what} dissolves live (was a hard cut under law 2)`);
    assert.strictEqual(ev.retarget, false);
    settle(m, next);
    // back to the baseline board for the next case
    assert.strictEqual(m.update(at(B())).kind, 'start');
    settle(m, B());
  }
  // NOT a board change: a slider/count edit (not in the key), alpha, MIX itself, a missing board — no dissolve
  assert.strictEqual(m.update(at(B(), { mixSeconds: 4 })).kind, 'none', 'a MIX move is no board change');
  assert.strictEqual(m.update(at(undefined)).kind, 'none', 'a caller passing no board never dissolves on it');
  assert.strictEqual(m.update(at(B())).kind, 'none', 'and the board it held still stands');
  // a layer focus swap (resync names no board) adopts the new layer's board silently — never a dissolve
  m.resync({ id: 'praystation', overrides: null, userPalettes: null, mode: 'grid', assetsKey: 'a,b' });
  assert.strictEqual(m.update(at(B({ seed: 42, mirror: 'y' }))).kind, 'none', 'a resync adopts the board');
  assert.strictEqual(m.update(at(B({ seed: 43, mirror: 'y' }))).kind, 'start', 'then the next roll dissolves');
  // MIX 0 is still a cut, board change or not
  const z = createPaletteMix();
  z.update(at(B(), { canDissolve: false }));
  assert.strictEqual(z.update(at(B({ seed: 9 }), { mixSeconds: 0 })).kind, 'cut');
  // the granted liveLoop line: exactly these five, in this order
  const loop = readFileSync(new URL('./liveLoop.mjs', import.meta.url), 'utf8');
  assert.ok(
    loop.includes(
      'board: [s.seed, s.seedOffsets, s.layoutParams?.mirror, s.layoutParams?.symmetry, s.assetWeightOverrides], // #2868 grant 2',
    ),
    'liveLoop feeds the board key into paletteMix.update (#2868 grant 2)',
  );
}

console.log('[selfcheck] paletteMix OK');
