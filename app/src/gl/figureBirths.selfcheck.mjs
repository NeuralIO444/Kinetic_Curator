// node src/gl/figureBirths.selfcheck.mjs
// #2568 slice 5 — the BIRTH BEAT's channel, end to end: a births fold in the resolver derives, from
// the input sequence itself, the first frame each figure-gated creature tile stands (stamped in the
// resolver's driver time), publishes it per frame (getLastFigureBirths), and the contract built from
// that publication gathers the figure's parts. The pins:
//   fold     first standing stamps; continuous standing never moves the stamp; leaving drops the
//            entry and returning re-stamps; snapshot/restore round-trips; junk snapshots fail closed
//   resolver no gated tile standing → the publication is null, every frame; the tile enters the pool
//            mid-sequence → its birth is the first standing frame's driver time, stable while it stands
//   replay   the same input sequence resolved twice (and replayed from a recorded take) yields
//            identical publications and identical contracts, frame for frame; a snapshot/restore
//            mid-beat continues identically; frozen at a birth frame is the exact rest pose
//   outputs  the fold only reads the finished frame: resolver outputs are a pure function of the
//            inputs, gated tiles or none (the pre-change take fixture replay is creatureGate's pin)
import assert from 'node:assert/strict';
import { createLiveResolver, getLastFigureBirths } from './liveResolve.mjs';
import { withResolveTap, setResolveTap, setResolveOutputTap } from './resolveTap.mjs';
import { createPerformanceRecorder } from './performanceFile.mjs';
import { replayInputs } from '../engine/kernel/replay/inputLog.js';
import { createFigureBirths, checkFigureBirthsSnapshot, FIGURE_BIRTHS_MAX } from '../engine/figureBirths.mjs';
import { buildSceneContract } from './sceneContract.js';
import { BEAT_SECONDS, sanitizeRig } from '../engine/creatureRig.js';
import { beastTile, dealBeastMeasures } from '../engine/beastTile.js';
import { assembleCreature, creatureTile } from '../engine/creatureAssembler.js';
import { sanitizeOverlay } from '../assets/overlay.js';
import { ASSETS } from '../data/assets/index.js';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';
// teamLab TL1.2 (#2733): this suite's timings and stage reads are law-v0 goldens (old goldens run at law v0, spec §11):
// every resolver here is built under v0. The v1 transition floors have their own suite (motionTransitions.selfcheck.mjs).
const LAW_V0 = Object.freeze({ motionLaw: 0 });

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const bytes = (o) => JSON.stringify(o);

const body = ASSETS.find((a) => a.id === 'org_blob_01');
const points = [
  { x: 50, y: 6, role: 'H' },
  { x: 12, y: 70, role: 'L' },
  { x: 88, y: 70, role: 'L' },
  { x: 80, y: 85 },
];
const record = assembleCreature({ assetId: body.id, points, seed: 1851 });
const [tile] = sanitizeOverlay([creatureTile(record, body)]);
assert.ok(tile.look, 'the fixture tile carries the figure gate');
const tileNoLook = { ...tile };
delete tileNoLook.look;

// ── the fold itself ─────────────────────────────────────────────────────────────────────────────
ok('fold: first standing stamps, continuous standing holds, leaving drops, returning re-stamps', () => {
  const f = createFigureBirths();
  assert.equal(f.step(new Set(), 0), null, 'nothing standing → no publication');
  assert.deepEqual(f.step(new Set(['k1']), 1.5), { births: { k1: 1.5 }, driverSec: 1.5 }, 'the birth frame stamps');
  assert.deepEqual(f.step(new Set(['k1']), 1.7).births, { k1: 1.5 }, 'the stamp never moves while it stands');
  assert.deepEqual(
    f.step(new Set(['k1', 'k2']), 2).births,
    { k1: 1.5, k2: 2 },
    'a second tile births at its own frame',
  );
  assert.deepEqual(f.step(new Set(['k2']), 2.2).births, { k2: 2 }, 'leaving drops the entry');
  assert.deepEqual(f.step(new Set(['k1', 'k2']), 3).births, { k1: 3, k2: 2 }, 'returning is a new birth (a re-deal)');
  f.reset();
  assert.equal(f.step(new Set(), 4), null, 'reset empties the fold');
});

ok('fold: snapshot/restore round-trips; junk fails closed; the cap holds', () => {
  const f = createFigureBirths();
  f.step(new Set(['a', 'b']), 2.5);
  const snap = f.snapshot();
  assert.ok(checkFigureBirthsSnapshot(snap));
  const g = createFigureBirths();
  g.restore(snap);
  assert.deepEqual(g.step(new Set(['a', 'b']), 2.6).births, { a: 2.5, b: 2.5 }, 'restored stamps survive');
  assert.equal(checkFigureBirthsSnapshot(null), false);
  assert.equal(checkFigureBirthsSnapshot({ b: [['x', 'nope']] }), false);
  assert.equal(checkFigureBirthsSnapshot({ b: 'x' }), false);
  g.restore({ b: [['x', 'nope']] });
  assert.equal(g.snapshot(), null, 'a junk snapshot restores empty, never throws');
  g.restore(undefined);
  assert.equal(g.snapshot(), null, 'an absent snapshot restores empty (a pre-slice take)');
  const big = createFigureBirths();
  big.step(new Set(Array.from({ length: FIGURE_BIRTHS_MAX + 40 }, (_, i) => `k${i}`)), 1);
  assert.equal(big.size, FIGURE_BIRTHS_MAX, 'the fold is bounded');
});

// ── the resolver session ────────────────────────────────────────────────────────────────────────
const L = { id: 'lyr-a', name: 'a', visible: true, layerBlendMode: 'normal', layerOpacity: 1 };
const input = (f, pool) => ({
  canvasW: 1000,
  canvasH: 700,
  layers: [L],
  activeLayerId: 'lyr-a',
  layerSnapshots: {},
  seed: 4242,
  seedOffsets: null,
  paletteId: 'bone',
  paletteOverrides: null,
  userPalettes: [],
  caGrid: null,
  enabledAssets: pool.length ? { [pool[0].id]: true, org_blob_01: true, geo_tri_02: true } : null,
  assetWeightOverrides: {},
  customAssets: pool,
  lockedParams: {},
  batchPaused: false,
  focusSwap: false,
  perfClampOverride: null,
  scaleMul: 1,
  alphaBoost: 0,
  phraseWrapGen: 0,
  reducedMotion: false,
  quality: 'balanced',
  perfTier1: false,
  assetThin: false,
  slowRender: false,
  effectiveScale: [0.5, 1.5],
  effectiveAlpha: [20, 100],
  assetAttach: {},
  attractor: null,
  layoutParams: {
    ...DEFAULT_LAYOUT_PARAMS,
    mode: 'grid',
    count: 8,
    scale: [0.9, 1.3],
    kinemeBreath: 0,
    kinemePulse: 0,
    kinemeDrift: 0,
  },
  loopTimeMs: f * (1000 / 60),
  dtSec: 1 / 60,
  creatureCount: 0,
});
const ENTER = 30; // the tile joins the pool at this frame — the deal frame
const FRAMES = 100;
/** One session: frames [0, ENTER) without the tile, then with it. Returns per-frame facts. */
function session({ recordTake = false, pool = [tile] } = {}) {
  const recorder = recordTake ? createPerformanceRecorder(LAW_V0) : null;
  const resolver = recordTake ? withResolveTap(() => createLiveResolver(LAW_V0)) : createLiveResolver(LAW_V0);
  if (recorder) {
    setResolveTap((i) => recorder.onInput(i));
    setResolveOutputTap((o) => recorder.onOutput(o));
  }
  const pubs = [];
  const outs = [];
  const contracts = [];
  const fullContracts = [];
  for (let f = 0; f < FRAMES; f++) {
    const p = f < ENTER ? [] : pool;
    const out = resolver.resolveLayers(input(f, p));
    const pub = getLastFigureBirths();
    pubs.push(pub ? bytes(pub) : null);
    outs.push(bytes(out));
    const contract = buildSceneContract({
      doc: {
        seed: 4242,
        customAssets: p,
        kinemeTime: f / 60,
        ...(pub ? { figureBirths: pub } : {}),
      },
      resolvedLayers: out,
    });
    contracts.push(bytes(contract.instances));
    // the full contract, minus its echoed kinemeTime stamp (see the replay test for why that
    // one field is stripped — and why stripping it concedes nothing about the beat)
    const { kinemeTime: _stripped, ...rest } = contract;
    fullContracts.push(bytes(rest));
  }
  if (recorder) {
    setResolveTap(null);
    setResolveOutputTap(null);
  }
  const done = { pubs, outs, contracts, fullContracts, perf: recorder ? recorder.finish() : null };
  resolver.dispose();
  return done;
}

const live = session();
const firstStanding = live.pubs.findIndex((p) => p !== null);

ok('resolver: no gated tile standing → no publication; the birth is the first standing frame', () => {
  assert.ok(
    live.pubs.slice(0, ENTER).every((p) => p === null),
    'before the deal: null, every frame',
  );
  assert.ok(firstStanding >= ENTER, `the tile stands after it joins (frame ${firstStanding})`);
  const pub = JSON.parse(live.pubs[firstStanding]);
  const keys = Object.keys(pub.births);
  assert.ok(keys.length >= 1, 'at least one placed copy births');
  for (const k of keys) assert.equal(pub.births[k], pub.driverSec, `${k}: stamped in its frame's driver time`);
  // while the tile stands continuously, its stamps never move
  const stamps = new Map();
  for (let f = firstStanding; f < FRAMES; f++) {
    const p = JSON.parse(live.pubs[f]);
    assert.ok(p, `frame ${f}: still standing, still published`);
    for (const [k, v] of Object.entries(p.births)) {
      if (stamps.has(k)) assert.equal(v, stamps.get(k), `${k}: the stamp holds`);
      else stamps.set(k, v);
    }
  }
});

ok('replay: the same input sequence resolved twice yields identical publications and contracts', () => {
  const again = session();
  assert.deepEqual(again.pubs, live.pubs, 'publications identical, frame for frame');
  assert.deepEqual(again.outs, live.outs, 'resolver outputs identical');
  assert.deepEqual(again.contracts, live.contracts, 'contracts identical — the beat replays');
});

ok('replay: a recorded take replays the identical contract sequence', () => {
  const rec = session({ recordTake: true });
  assert.deepEqual(rec.contracts, live.contracts, 'the recorded run matches the plain run');
  const resolver = createLiveResolver(LAW_V0);
  const frames = [...replayInputs(rec.perf.inputs)];
  // the performance format ends a take on its last checkpoint (performanceFile.mjs), so the take
  // carries a prefix of the session — long enough to cover the deal and the whole beat window
  assert.ok(
    frames.length > firstStanding + Math.ceil(BEAT_SECONDS * 60) + 2,
    `the take carries the beat window (${frames.length} frames)`,
  );
  const replayed = [];
  const replayedFull = [];
  for (const inp of frames) {
    const out = resolver.resolveLayers(inp);
    const pub = getLastFigureBirths();
    const contract = buildSceneContract({
      doc: {
        seed: 4242,
        customAssets: inp.customAssets || [],
        kinemeTime: (inp.loopTimeMs || 0) / 1000,
        ...(pub ? { figureBirths: pub } : {}),
      },
      resolvedLayers: out,
    });
    replayed.push(bytes(contract.instances));
    const { kinemeTime: _stripped, ...rest } = contract;
    replayedFull.push(bytes(rest));
  }
  resolver.dispose();
  // Byte-level replay, with exactly ONE field stripped: the contract's echoed kinemeTime stamp.
  // It is run-varying by construction — the live run stamps it f/60, the replay stamps it from the
  // recorded loopTimeMs/1000 (the same 1/60 cadence, a different binary rounding of it) — and it is
  // not beat-bearing: it is the doc clock's echo on the contract, while the beat itself is driven by
  // the figureBirths publication (driverSec stamps), which is compared unstripped inside the
  // instances and every other contract field below. No other field is stripped.
  assert.deepEqual(
    replayed,
    live.contracts.slice(0, replayed.length),
    'the replayed instances are byte-identical to the live run, frame for frame',
  );
  assert.deepEqual(
    replayedFull,
    live.fullContracts.slice(0, replayedFull.length),
    'the replayed contracts are byte-identical with only the echoed kinemeTime stripped',
  );
  // the beat's own signature, kept as a semantic pin on top of the bytes: which instances the beat displaced
  const displaced = (contracts) =>
    contracts.map((c, f) => {
      const plain = bytes(
        buildSceneContract({
          doc: { seed: 4242, customAssets: f < ENTER ? [] : [tile], kinemeTime: f / 60 },
          resolvedLayers: JSON.parse(live.outs[f]),
        }).instances,
      );
      return c !== plain;
    });
  assert.deepEqual(
    displaced(replayed),
    displaced(live.contracts).slice(0, replayed.length),
    'the beat lands on the same frames in replay',
  );
  assert.ok(
    displaced(live.contracts)
      .slice(firstStanding, firstStanding + 3)
      .every(Boolean),
    'the deal frames beat',
  );
  assert.ok(
    !displaced(live.contracts)[firstStanding + Math.ceil(BEAT_SECONDS * 60) + 2],
    'past the window the contract is the unbeaten one',
  );
});

ok('replay: a snapshot/restore mid-beat continues identically', () => {
  const r1 = createLiveResolver(LAW_V0);
  const pubsA = [];
  let snap = null;
  for (let f = 0; f < FRAMES; f++) {
    r1.resolveLayers(input(f, f < ENTER ? [] : [tile]));
    pubsA.push(getLastFigureBirths() ? bytes(getLastFigureBirths()) : null);
    if (f === firstStanding + 3) snap = r1.snapshotState();
  }
  assert.ok(snap && snap.figureBirths, 'the snapshot carries the births in flight');
  const r2 = createLiveResolver(LAW_V0);
  assert.ok(r2.restoreState(snap), 'the snapshot restores');
  const pubsB = [];
  for (let f = firstStanding + 4; f < FRAMES; f++) {
    r2.resolveLayers(input(f, [tile]));
    pubsB.push(getLastFigureBirths() ? bytes(getLastFigureBirths()) : null);
  }
  assert.deepEqual(pubsB, pubsA.slice(firstStanding + 4), 'the restored resolver publishes identically');
  r1.dispose();
  r2.dispose();
});

ok('frozen at a birth frame = the exact rest pose; an ungated tile never births', () => {
  const resolver = createLiveResolver(LAW_V0);
  let pub = null;
  let out = null;
  for (let f = 0; f <= firstStanding; f++) {
    out = resolver.resolveLayers(input(f, f < ENTER ? [] : [tile]));
    pub = getLastFigureBirths();
  }
  resolver.dispose();
  assert.ok(pub, 'a birth is in flight at the sampled frame');
  const frozenDoc = {
    seed: 4242,
    customAssets: [tile],
    kinemeTime: firstStanding / 60,
    perfTier1: true,
    quality: 'performance',
  };
  const withBeat = buildSceneContract({ doc: { ...frozenDoc, figureBirths: pub }, resolvedLayers: out });
  const without = buildSceneContract({ doc: frozenDoc, resolvedLayers: out });
  assert.deepEqual(withBeat.instances, without.instances, 'frozen: the beat offsets nothing — the rest pose stands');
  // the ungated twin (a pre-#2568 tile: rig, no look) stands but never births
  const r2 = createLiveResolver(LAW_V0);
  for (let f = 0; f < 40; f++) {
    r2.resolveLayers(input(f, [tileNoLook]));
    assert.equal(getLastFigureBirths(), null, `frame ${f}: no gate, no publication`);
  }
  r2.dispose();
});

ok('resolver: a stray look on a beast or a mobile never births — the fold gate is the tree-rig gate', () => {
  // the overlay door keeps a valid look on ANY wet-lab creature record, beasts and mobiles included —
  // the fold's standing gate must refuse them itself (the expansion's gate already does), or a stray
  // look alone would publish births for a tile the figure devices will never dress.
  const [strayBeast] = sanitizeOverlay([{ ...beastTile(dealBeastMeasures(7, 0)), look: tile.look }]);
  assert.ok(
    strayBeast && strayBeast.look && sanitizeRig(strayBeast.rig)?.linkage,
    'fixture: a beast tile carrying a stray valid look',
  );
  const strayMobile = {
    ...tile,
    rig: {
      figure: 'mobile',
      body: 'geo_circle_01',
      bones: [
        {
          id: 'l0.0',
          role: 'limb',
          chain: 0,
          parent: null,
          x: 34,
          y: 58,
          angle: 96,
          len: 18,
          motion: { source: 'kineme:rock' },
        },
        {
          id: 'l0.1',
          role: 'limb',
          chain: 0,
          parent: 'l0.0',
          x: 0,
          y: 0,
          angle: -14,
          len: 13,
          motion: { source: 'kineme:bob' },
        },
      ],
    },
  };
  assert.equal(sanitizeRig(strayMobile.rig)?.figure, 'mobile', 'fixture: a mobile tile carrying the valid look');
  for (const [name, stray] of [
    ['beast', strayBeast],
    ['mobile', strayMobile],
  ]) {
    const r = createLiveResolver(LAW_V0);
    for (let f = 0; f < 40; f++) {
      r.resolveLayers(input(f, [stray]));
      assert.equal(getLastFigureBirths(), null, `${name} frame ${f}: no tree rig, no publication`);
    }
    r.dispose();
  }
});

console.log(`figureBirths.selfcheck: ${n} checks passed`);
