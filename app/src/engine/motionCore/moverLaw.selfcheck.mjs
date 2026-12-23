// moverLaw.selfcheck.mjs — #2822 part 2 (Motion Core is law; Matt, 2026-12-20): every mover registers.
//
// "A mover" for this law (Matt's ruling): every kineme KIND (data/kinemes.js KINEME_KINDS) and every library kineme,
// stack and phrase (KINEMES, KINEME_STACKS, KINEME_PHRASES). Each must be a registered Motion Core source, and each
// kind must carry the whole chain: a CPU pose in engine/motionCore/kinemeSources.js, a branch in the shader
// (gl/shaders.mjs QUAD_VS `kind == N`), and a parity case on the real renderer (gl/kinemeParity.selfcheck.mjs). A new
// kind or a new library entry that skips any link fails here, by name. CPU drivers joined with #2823 and the
// transports with #2824, the Canon gaits with #2825; the contract fills its slots from
// the registered sources since #2826.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getAssetKineme, KINEMES, KINEME_STACKS, KINEME_PHRASES, KINEME_KINDS, kinemeForLaw, rotateSpinKineme } from '../../data/kinemes.js';
import { composeChannels, composeJoint, composePose, listMotionSources, POSE_IDENTITY } from './index.js';
import { KINEME_DRIVERS, applyKinemeDrivers, applyRhythm, evaluateKineme, evaluateRhythm } from '../kineme.js';
import { applyTransport, createTravelStore, pathAnchor, PATH_FAMILIES, TRANSPORT_MODES, TRAVEL_STEP_SEC } from '../kineme.js';
import { TRANSPORT_SOURCE_IDS } from './transportSources.js';
import { evaluateGait } from '../gait.js';
import { poseConstruct } from '../gaitStage.js';
import { CANON_GAITS, CANON_GAIT_KINDS } from '../../data/canon/gaits.js';
import { gaitStageSourceId } from './gaitSources.js';
import { LIVE_CLOCK_LAW } from '../clockLaw.mjs';
import { driverSourceId, POSE_DRIVERS } from './driverSources.js';
import { kinemePose, kinemeSlotEntry, kinemeSourceId, phraseSourceId, stackPose } from './kinemeSources.js';
import { QUAD_VS } from '../../gl/shaders.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const registered = new Map(listMotionSources().map((s) => [s.id, s]));

ok('kind codes are 1..N, one code per kind, so a new kind takes the next code', () => {
  const codes = Object.values(KINEME_KINDS).sort((a, b) => a - b);
  assert.deepEqual(
    codes,
    codes.map((_, i) => i + 1),
  );
});
ok('every kind has a CPU pose (kinemeSources) — an unknown kind would throw', () => {
  for (const name of Object.keys(KINEME_KINDS)) {
    const p = kinemePose({ kind: name, period: 2, amp: 0.5 }, 0.7, 0.1, [10, 0], [-1e30, 0]);
    for (const k of Object.keys(p)) assert.ok(Number.isFinite(p[k]), `${name}: ${k} is a number`);
  }
});
ok('every kind has a shader branch: QUAD_VS dispatches each code, for the single kineme', () => {
  const at = QUAD_VS.indexOf('int kind = int(km.x + 0.5);');
  assert.ok(at > 0, 'the dispatch');
  const body = QUAD_VS.slice(at, QUAD_VS.indexOf('float kfw = kt.w;', at));
  for (const [name, code] of Object.entries(KINEME_KINDS))
    assert.ok(new RegExp(`kind == ${code}\\)`).test(body), `${name} (${code}): no shader branch`);
});
ok('every kind has a real-renderer parity case (gl/kinemeParity.selfcheck.mjs)', () => {
  const parity = readFileSync(new URL('../../gl/kinemeParity.selfcheck.mjs', import.meta.url), 'utf8');
  assert.ok(
    parity.includes('assert.deepEqual([...new Set(CASES.map((c) => c[0]))].sort(), Object.keys(KINEME_KINDS).sort());'),
    'the parity suite pins its coverage to KINEME_KINDS',
  );
  for (const name of Object.keys(KINEME_KINDS)) assert.ok(parity.includes(`['${name}', {`), `${name}: no parity case`);
  const manifest = readFileSync(new URL('../../../selfcheck.manifest', import.meta.url), 'utf8');
  assert.ok(/^node src\/gl\/kinemeParity\.selfcheck\.mjs$/m.test(manifest), 'the parity suite runs in CI');
});
ok('every library kineme, stack and phrase is a registered Motion Core source', () => {
  const missing = [
    ...KINEMES.map((k) => kinemeSourceId(k.id)),
    ...KINEME_STACKS.map((s) => kinemeSourceId(s.id)),
    ...KINEME_PHRASES.map((p) => phraseSourceId(p.id)),
  ].filter((id) => !registered.has(id));
  assert.deepEqual(missing, []);
  assert.ok(KINEMES.length > 0 && KINEME_STACKS.length > 0 && KINEME_PHRASES.length > 0, 'the library is non-empty');
});
ok('the registered kineme sources are exactly the library — nothing registers under a name the library lacks', () => {
  const lib = new Set([
    ...KINEMES.map((k) => kinemeSourceId(k.id)),
    ...KINEME_STACKS.map((s) => kinemeSourceId(s.id)),
    ...KINEME_PHRASES.map((p) => phraseSourceId(p.id)),
  ]);
  const extra = [...registered.keys()].filter((id) => /^kineme(-phrase)?:/.test(id) && !lib.has(id));
  assert.deepEqual(extra, []);
});

// ── #2823: the CPU drivers and the rhythm patterns ──────────────────────────────────────────────────────────────────
const N = 40;
const mkSoa = () => {
  const f = (at) => Float64Array.from({ length: N }, (_, k) => at(k));
  return {
    n: N,
    index: Int32Array.from({ length: N }, (_, k) => k),
    x: f((k) => 37.1 + k * 23.7),
    y: f((k) => 911.3 - k * 19.9),
    scale: f((k) => 0.3 + (k % 7) * 0.21),
    scaleY: f((k) => 0.3 + (k % 5) * 0.17),
    rotation: f((k) => (k * 31) % 360),
    alpha: f(() => 1),
  };
};
const CH = ['x', 'y', 'scale', 'scaleY', 'rotation'];
const same = (a, b, what) => CH.forEach((c) => a[c].forEach((v, k) => assert.ok(Object.is(v, b[c][k]), `${what}: ${c}[${k}]`)));

ok('composeChannels is composePose, mark for mark, and a still mark keeps its placement', () => {
  const soa = mkSoa();
  const rest = mkSoa();
  const f = (a, b) => Float64Array.from({ length: N }, (_, k) => a * Math.sin(k * b + 1));
  const d = { dx: f(9, 0.7), dy: f(-4, 1.1), dRot: f(30, 0.3), dScaleX: f(0.4, 0.9), dScaleY: f(0.2, 1.7) };
  const still = Uint8Array.from({ length: N }, (_, k) => (k % 9 === 4 ? 1 : 0));
  composeChannels(soa, d, N, still);
  for (let k = 0; k < N; k++) {
    const placed = { dx: rest.x[k], dy: rest.y[k], dRot: rest.rotation[k], sx: rest.scale[k], sy: rest.scaleY[k] };
    const delta = { dx: d.dx[k], dy: d.dy[k], dRot: d.dRot[k], sx: 1 + d.dScaleX[k], sy: 1 + d.dScaleY[k] };
    const p = composePose(placed, still[k] ? POSE_IDENTITY : delta);
    for (const [c, f2] of [['x', 'dx'], ['y', 'dy'], ['rotation', 'dRot'], ['scale', 'sx'], ['scaleY', 'sy']])
      assert.ok(Object.is(soa[c][k], p[f2]), `${c}[${k}]`);
  }
  const untouched = mkSoa();
  composeChannels(untouched, {}, N);
  same(untouched, rest, 'an empty delta');
});
ok('drivers and rhythm fold exactly as they did before #2823 (the old loops, kept here as the reference)', () => {
  const still = Uint8Array.from({ length: N }, (_, k) => (k % 6 === 2 ? 1 : 0));
  for (const pinned of [null, still]) {
    for (const t of [0, 0.4, 7.31]) {
      const ctx = { seed: 9, driverSec: t, boilStep: 3, anchored: true, canvasW: 1600, canvasH: 900, amounts: { breath: 0.7, drift: 0.4, pulse: 0.9 } };
      const soa = mkSoa();
      const old = mkSoa();
      const d = evaluateKineme(old, ctx);
      for (let k = 0; k < N; k++) {
        if (pinned && pinned[k]) continue;
        old.scale[k] *= 1 + d.dScale[k];
        old.x[k] += d.dx[k];
        old.y[k] += d.dy[k];
      }
      const undo = applyKinemeDrivers(soa, ctx, pinned);
      same(soa, old, `drivers t=${t}`);
      undo();
      assert.deepEqual([...soa.x, ...soa.y], [...mkSoa().x, ...mkSoa().y], 'the undo restores the cached positions');
    }
    for (const type of ['perlin', 'sine']) {
      const ctx = { seed: 9, rhythm: { type }, canvasW: 1600, canvasH: 900 };
      const soa = mkSoa();
      const old = mkSoa();
      const r = evaluateRhythm(old, ctx);
      for (let k = 0; k < N; k++) {
        if (pinned && pinned[k]) continue;
        const sMul = 1 + r.dScale[k];
        old.scale[k] *= sMul;
        old.scaleY[k] *= sMul;
        old.rotation[k] += r.dRot[k];
        old.x[k] += r.dx[k];
        old.y[k] += r.dy[k];
      }
      applyRhythm(soa, ctx, pinned);
      same(soa, old, type);
    }
  }
});
ok('every driver that moves the pose is a registered source that answers as the stage evaluator does', () => {
  assert.deepEqual(POSE_DRIVERS.map((d) => d.id), ['breath', 'drift', 'pulse']);
  const notPose = KINEME_DRIVERS.filter((d) => !POSE_DRIVERS.includes(d)).map((d) => d.id);
  assert.deepEqual(notPose, ['brush-wobble', 'palette-breath'], 'a new driver is either a source or named here');
  const soa = mkSoa();
  const env = { seed: 9, canvasW: 1600, canvasH: 900 };
  for (const { id } of POSE_DRIVERS) {
    const src = registered.get(driverSourceId(id));
    assert.ok(src && src.family === 'driver' && src.timeBase === 'driver', id);
    const all = evaluateKineme(soa, { ...env, driverSec: 1.7, anchored: true, amounts: { [id]: 0.6 } });
    for (const k of [0, 3, 21]) {
      const p = src.evaluate({ key: 'k', seedOffset: k, phase01: 0 }, 1.7, { ...env, amount: 0.6 });
      assert.ok(Object.is(p.dx, all.dx[k]) && Object.is(p.dy, all.dy[k]) && Object.is(p.sx, 1 + all.dScale[k]), `${id} #${k}`);
    }
  }
});
ok('composeJoint carries a child on its parent: a swelling root moves its leaf, a joint at rest is the parent map', () => {
  const root = composeJoint(null, { cx: 100, cy: 50, s: 2, dx: 5, dy: 0 });
  assert.deepEqual([root.s * 100 + root.tx, root.s * 50 + root.ty], [105, 50]);
  const leaf = composeJoint(root, { cx: 110, cy: 50, s: 1, dx: 0, dy: 0 });
  assert.deepEqual([leaf.s * 110 + leaf.tx, leaf.s * 50 + leaf.ty, leaf.s], [125, 50, 2]);
});

// ── #2824: the transports ───────────────────────────────────────────────────────────────────────────────────────────
const TRAVEL = { leash: 60, flow: 0.8, speed: 1, radius: 90 };
const ride = (mode, path, frames, still = null) => {
  const store = createTravelStore();
  const soa = mkSoa();
  let shown = mkSoa();
  for (let i = 0; i < frames; i++) {
    const undo = applyTransport(soa, { seed: 9, canvasW: 1600, canvasH: 900, travel: { ...TRAVEL, mode, path, store, sceneId: 's', frameMs: 40 } }, still);
    shown = { x: soa.x.slice(), y: soa.y.slice() };
    if (undo) undo();
  }
  const sc = store.scenes.get('s');
  return { shown, steps: sc.steps, states: sc.states, soa };
};
ok('every transport the artist can pick is a registered source, at rest at step 0', () => {
  assert.deepEqual(TRANSPORT_MODES, ['still', 'flow', 'path'], 'a new mode needs a source here');
  assert.deepEqual([...TRANSPORT_SOURCE_IDS], ['transport:flow', ...PATH_FAMILIES.map((f) => `transport:path-${f}`)]);
  for (const id of TRANSPORT_SOURCE_IDS) assert.equal(registered.get(id)?.family, 'transport', id);
});
ok('a transport source answers with the offset the stage shows, bit for bit', () => {
  const rest = mkSoa();
  for (const id of TRANSPORT_SOURCE_IDS) {
    const path = id === 'transport:flow' ? undefined : id.slice('transport:path-'.length);
    const got = ride(path ? 'path' : 'flow', path, 30);
    assert.ok(got.steps > 60, `${id}: it ran (${got.steps} steps)`);
    let moved = 0;
    for (const k of [0, 7, 33]) {
      const node = { key: 'k', seedOffset: k, phase01: 0, x: rest.x[k], y: rest.y[k] };
      const p = registered.get(id).evaluate(node, got.steps * TRAVEL_STEP_SEC, { seed: 9, canvasW: 1600, canvasH: 900, ...TRAVEL });
      assert.ok(Object.is(rest.x[k] + p.dx, got.shown.x[k]) && Object.is(rest.y[k] + p.dy, got.shown.y[k]), `${id} #${k}`);
      if (p.dx !== 0 || p.dy !== 0) moved++;
    }
    assert.equal(moved, 3, `${id}: the marks moved`);
    assert.deepEqual([...got.soa.x], [...rest.x], `${id}: the undo restores the cached positions`);
  }
});
ok('a pinned mark stays home on a path, whatever another layer left in the scratch', () => {
  ride('path', 'orbit', 30); // another layer's offsets, every mark moving
  const still = Uint8Array.from({ length: N }, (_, k) => (k % 6 === 2 ? 1 : 0));
  const rest = mkSoa();
  for (const [mode, path] of [['path', 'orbit'], ['flow', undefined]]) {
    const { shown } = ride(mode, path, 30, still);
    still.forEach((s, k) => s && assert.ok(shown.x[k] === rest.x[k] && shown.y[k] === rest.y[k], `${mode} #${k}`));
  }
});
ok('the path source is the anchor under the leash the stage puts on it', () => {
  const home = { x: 300, y: 200 };
  const a = pathAnchor(home, 2, { family: 'lissajous', seed: 9, index: 0, canvasW: 1600, canvasH: 900, radius: 20, speed: 1 });
  const p = registered.get('transport:path-lissajous').evaluate({ key: 'k', seedOffset: 0, ...home }, 2, { seed: 9, canvasW: 1600, canvasH: 900, ...TRAVEL, radius: 20, leash: 1e6 });
  assert.ok(Object.is(p.dx, a.x - home.x) && Object.is(p.dy, a.y - home.y));
});

// ── #2825: the gaits on the live stage ──────────────────────────────────────────────────────────────────────────────
/** poseConstruct's body as it stood before #2825, kept as the reference. */
function oldPose(marks, nodes, maxDepth, gait, o) {
  const KEY = { breath: 'breath', drift: 'drift', pulse: 'pulse', 'brush-wobble': 'brushWobble', 'palette-breath': 'paletteBreath' };
  const n = marks.length;
  const ev = evaluateGait({ n }, gait, { nodes, maxDepth }, o.beatTime, o.wearerSeed >>> 0);
  if (!ev || !ev.active) return marks;
  const [S, TX, TY] = [new Float64Array(n), new Float64Array(n), new Float64Array(n)];
  return marks.map((m, k) => {
    const amounts = {};
    for (const [id, arr] of Object.entries(ev.amounts)) if (arr[k] > 0) amounts[KEY[id]] = arr[k];
    const d = evaluateKineme(
      { n: 1, index: Int32Array.of(((o.slot | 0) % 1024) * 64 + k), x: Float64Array.of(m.x), y: Float64Array.of(m.y) },
      { seed: o.seed | 0, driverSec: ev.beat[k] * (60 / o.bpm), boilStep: 0, amounts, canvasW: o.canvasW, canvasH: o.canvasH, anchored: true },
    );
    const ls = 1 + d.dScale[0];
    const ltx = m.x - ls * m.x + d.dx[0];
    const lty = m.y - ls * m.y + d.dy[0];
    const par = nodes[k].parent;
    if (par >= 0) {
      S[k] = S[par] * ls;
      TX[k] = S[par] * ltx + TX[par];
      TY[k] = S[par] * lty + TY[par];
    } else [S[k], TX[k], TY[k]] = [ls, ltx, lty];
    return { ...m, x: S[k] * m.x + TX[k], y: S[k] * m.y + TY[k], scale: m.scale * S[k] };
  });
}
const PARENTS = [-1, 0, 0, 1, 1, 3, 2];
const DEPTHS = [0, 1, 1, 2, 2, 3, 2];
ok('a construct wears its gait exactly as it did before #2825, for every Canon gait', () => {
  const pieces = PARENTS.map((p, k) => ({ id: `p${k}`, parent: p < 0 ? null : `p${p}`, depth: DEPTHS[k] }));
  const nodes = PARENTS.map((p, k) => ({ id: k, parent: p, depth: DEPTHS[k] }));
  const marks = PARENTS.map((_, k) => ({ assetId: `a${k}`, x: 400 + k * 31.7, y: 300 - k * 12.9, rotation: k * 11, scale: 0.4 + k * 0.13 }));
  let moved = 0;
  for (const [style, kinds] of Object.entries(CANON_GAITS)) {
    for (const kind of CANON_GAIT_KINDS) {
      for (const beatTime of [0, 1.3, 17.77]) {
        const o = { beatTime, bpm: 120, wearerSeed: 4242, seed: 9, slot: 5, canvasW: 1600, canvasH: 900 };
        const now = poseConstruct(marks, pieces, kinds[kind], o);
        assert.deepStrictEqual(now, oldPose(marks, nodes, 3, kinds[kind], o), `${style}-${kind} at ${beatTime}`);
        if (now !== marks) moved++;
      }
    }
  }
  assert.ok(moved > 50, `${moved} poses moved`);
});
ok('every Canon gait is a registered source, on the bar clock', () => {
  for (const style of Object.keys(CANON_GAITS))
    for (const kind of CANON_GAIT_KINDS) {
      const src = registered.get(gaitStageSourceId(style, kind));
      assert.ok(src && src.family === 'gait' && src.timeBase === 'bars', `${style}-${kind}`);
    }
  const p = registered.get(gaitStageSourceId('organic', 'performing')).evaluate({ key: 'k', seedOffset: 3, phase01: 0.2 }, 1.1, {});
  assert.ok(p.dx !== 0 || p.sx !== 1, 'it moves');
});

// ── #2826: the contract's slots ─────────────────────────────────────────────────────────────────────────────────────
ok('a slot holds exactly what the registered source plays, under both clock laws', () => {
  const name = Object.fromEntries(Object.entries(KINEME_KINDS).map(([k, code]) => [code, k]));
  const back = (e) => ({ kind: name[e.kind], period: e.period, amp: e.amp });
  for (const law of [undefined, LIVE_CLOCK_LAW]) {
    for (const { id } of [...KINEMES, ...KINEME_STACKS]) {
      const k = getAssetKineme(id);
      const e = kinemeSlotEntry(k, law);
      // the entry the contract built by hand before #2826, key order included
      const by = (m) => ({ kind: KINEME_KINDS[m.kind], period: m.period, amp: m.amp });
      const [a, b] = (k.kind === 'stack' ? k.stack : [k]).map((m) => by(kinemeForLaw(m, law)));
      assert.equal(JSON.stringify(e), JSON.stringify(b ? { ...a, b } : a), id);
      // and the pose the source answers with is the slot's own
      const node = { key: 'k', seedOffset: 1, phase01: 0.3, law, brk: [12, -7], trig: [-1e30, 0.2] };
      const p = registered.get(kinemeSourceId(id)).evaluate(node, 1.37);
      const q = e.b ? stackPose(back(e), back(e.b), 1.37, 0.3) : kinemePose(back(e), 1.37, 0.3, node.brk, node.trig);
      assert.deepStrictEqual({ ...POSE_IDENTITY, ...p }, { ...POSE_IDENTITY, ...q }, id);
    }
  }
  assert.deepEqual(kinemeSlotEntry(rotateSpinKineme(0.5)), { kind: KINEME_KINDS.rotateSpin, period: 2, amp: 0 });
});
ok('an unregistered mover cannot take a slot, and the contract writes no entry of its own', () => {
  assert.throws(() => kinemeSlotEntry({ id: 'nobody', kind: 'spin', period: 1, amp: 1 }), /no registered motion source/);
  const src = readFileSync(new URL('../../gl/sceneContract.js', import.meta.url), 'utf8');
  assert.ok(!/kind: KINEME_KINDS\[/.test(src), 'sceneContract builds a kineme entry by hand');
});

console.log(`moverLaw.selfcheck: ok (${n} checks)`);
