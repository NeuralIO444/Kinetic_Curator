// disturbanceStage.selfcheck.mjs — PATTERN × dish slice 2a (#1796): the ledger on the stage.
//
// Checks: each track's ledger grid matches its mode's real tile geometry; the stage lifecycle (born clean, dented by
// the density field, reset at wrap, rebuilt on a grid change, dropped when the track leaves); the snapshot is absent
// on clean ground and round-trips otherwise; and, through the live resolver, a dish under a PATTERN track dents its
// ground, a take restored mid-session carries the same ledger as the uninterrupted run, and a stack with no PATTERN
// track keeps nothing.
import assert from 'node:assert/strict';
import {
  patternTileGrid,
  tileLayout,
  groundAt,
  createPatternDisturbanceStage,
  checkPatternDisturbanceSnapshot,
  getPatternDisturbance,
  LEDGER_MAX_TILES,
  HAND_PRESS_WEIGHT,
  handPoints,
} from './disturbanceStage.mjs';
import { buildDishDensity, EMPTY_DISH_DENSITY, DISH_DENSITY_SATURATE, getDishDensity } from '../engine/dishDensity.mjs';
import { glyphGrid, glyphLayout } from './engine.js';
import { tidesCols } from './tides.js';
import { blocksCols } from './blocks.js';
import { defaultPattern, PATTERN_MODES } from '../state/patternTrack.js';
import { createLiveResolver } from '../gl/liveResolve.mjs';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const DT = 1 / 60;
const W = 1000;
const H = 700;
const saturatedAt = (x, y, cellSize = 40) =>
  buildDishDensity({
    cellStart: new Int32Array([0, DISH_DENSITY_SATURATE]),
    cols: 1,
    rows: 1,
    cellSize,
    minCx: Math.floor(x / cellSize),
    minCy: Math.floor(y / cellSize),
  });

console.log('pattern disturbance stage (#1796 slice 2a)');

ok(
  'tile grid: every mode gets a grid; columns follow the raster (FIELD/QUILT density, TIDES/BLOCKS cols, GLYPH poster)',
  () => {
    for (const m of PATTERN_MODES) {
      const g = patternTileGrid(defaultPattern(m, 3), W, H);
      assert.ok(g && g.cols >= 1 && g.rows >= 1 && g.cols <= LEDGER_MAX_TILES && g.rows <= LEDGER_MAX_TILES, m);
    }
    assert.equal(patternTileGrid({ mode: 'FIELD', density: 6 }, W, H).cols, 6);
    assert.equal(patternTileGrid({ mode: 'FIELD', density: 6 }, W, H).rows, Math.ceil(H / (W / 6)));
    assert.equal(patternTileGrid({ mode: 'TIDES', density: 10 }, W, H).cols, tidesCols(10));
    assert.equal(patternTileGrid({ mode: 'BLOCKS', density: 5 }, W, H).cols, blocksCols(5));
    const gg = patternTileGrid({ mode: 'GLYPH', density: 4 }, W, H);
    assert.deepEqual({ cols: gg.cols, rows: gg.rows }, glyphGrid(4));
    assert.equal(patternTileGrid(null, W, H), null);
    assert.equal(patternTileGrid({ mode: 'QUILT', density: 8 }, 0, H), null);
  },
);

ok(
  'geometry: the ledger presses through the raster’s own layout — GLYPH’s centred board, square rows elsewhere',
  () => {
    const SW = 1920;
    const SH = 1080;
    const g = glyphGrid(4);
    const lay = glyphLayout(g, SW, SH);
    assert.deepEqual(tileLayout('GLYPH', g.cols, g.rows, SW, SH), {
      x0: lay.x0,
      y0: lay.y0,
      tw: lay.tile,
      th: lay.tile,
    });
    const st = createPatternDisturbanceStage();
    const mx = lay.x0 + lay.tile / 2;
    const my = lay.y0 + lay.tile / 2;
    for (let f = 0; f < 10; f++)
      st.step([{ id: 'g', pattern: { mode: 'GLYPH', density: 4 } }], saturatedAt(mx, my, 20), SW, SH, DT, 0);
    assert.ok(st.ledgerFor('g').level[0] > 0, 'the mark under the bodies is the one dented');
    assert.equal(st.ledgerFor('g').level.filter((v) => v > 0).length, 1);
    const m = createPatternDisturbanceStage();
    for (let f = 0; f < 10; f++)
      m.step([{ id: 'g', pattern: { mode: 'GLYPH', density: 4 } }], saturatedAt(lay.x0 / 2, SH / 2, 20), SW, SH, DT, 0);
    assert.ok(
      m.ledgerFor('g').level.every((v) => v === 0),
      'the letterbox margin is not the board',
    );
    const q = createPatternDisturbanceStage();
    for (let f = 0; f < 10; f++)
      q.step([{ id: 'q', pattern: { mode: 'QUILT', density: 8 } }], saturatedAt(100, 880, 20), SW, SH, DT, 0);
    const lq = q.ledgerFor('q');
    assert.ok(
      lq.level[3 * lq.cols + 0] > 0 && lq.level[4 * lq.cols + 0] === 0,
      'square rows, as drawn: y=880 is row 3',
    );
    assert.equal(groundAt(lq, 100, 880, SW, SH), lq.level[3 * lq.cols]);
  },
);

ok(
  'rotation: a rotated track is pressed in its own frame — the dent lands under the body once the texture turns',
  () => {
    const body = { x: 800, y: 200 };
    const st = createPatternDisturbanceStage();
    for (let f = 0; f < 10; f++)
      st.step(
        [{ id: 'r', pattern: { mode: 'FIELD', density: 6 }, rotation: 90 }],
        saturatedAt(body.x, body.y, 20),
        W,
        H,
        DT,
        0,
      );
    const l = st.ledgerFor('r');
    assert.equal(l.rotation, 90);
    assert.ok(groundAt(l, body.x, body.y, W, H) > 0, 'the ground under the body, through the turn, is dented');
    const flat = createPatternDisturbanceStage();
    for (let f = 0; f < 10; f++)
      flat.step([{ id: 'r', pattern: { mode: 'FIELD', density: 6 } }], saturatedAt(body.x, body.y, 20), W, H, DT, 0);
    assert.notDeepEqual(Array.from(l.level), Array.from(flat.ledgerFor('r').level), 'unturned, a different tile');
  },
);

ok(
  'lifecycle: born clean, dented under the field, healed, reset at wrap, rebuilt on a grid change, dropped on leave',
  () => {
    const st = createPatternDisturbanceStage();
    const tracks = [{ id: 'p', pattern: { mode: 'QUILT', density: 8 } }];
    st.step(tracks, EMPTY_DISH_DENSITY, W, H, DT, 0);
    assert.equal(st.size, 1);
    assert.ok(st.ledgerFor('p').level.every((v) => v === 0));
    const field = saturatedAt(100, 100);
    for (let f = 0; f < 30; f++) st.step(tracks, field, W, H, DT, 0);
    const ledger = st.ledgerFor('p');
    assert.equal(ledger.level.filter((v) => v > 0).length, 1, 'only the tile under the bodies');
    assert.equal(st.readout()[0].max, 1);
    const before = st.readout()[0].max;
    st.step(tracks, EMPTY_DISH_DENSITY, W, H, DT, 0);
    assert.ok(st.readout()[0].max < before, 'heals once the press leaves');
    st.step(tracks, field, W, H, DT, 1);
    assert.ok(st.readout()[0].max < 0.05, 'a wrap resets the ground before this frame dents it');
    st.step([{ id: 'p', pattern: { mode: 'QUILT', density: 4 } }], field, W, H, DT, 1);
    assert.equal(st.ledgerFor('p').cols, 4, 'a new density = a new, clean grid');
    st.step([], field, W, H, DT, 1);
    assert.equal(st.size, 0);
    assert.equal(st.ledgerFor('p'), null);
  },
);

ok('two tracks read the same ground; each heals at its own mode rate', () => {
  const st = createPatternDisturbanceStage();
  const tracks = [
    { id: 'g', pattern: { mode: 'FIELD', density: 6 } },
    { id: 'b', pattern: { mode: 'FIELD', density: 6 } },
  ];
  for (let f = 0; f < 60; f++) st.step(tracks, saturatedAt(500, 300), W, H, DT, 0);
  assert.deepEqual(Array.from(st.ledgerFor('g').level), Array.from(st.ledgerFor('b').level));
  const healed = [
    { id: 'g', pattern: { mode: 'GLYPH', density: 4 } },
    { id: 'b', pattern: { mode: 'BLOCKS', density: 2 } },
  ];
  const a = createPatternDisturbanceStage();
  for (let f = 0; f < 60; f++) a.step(healed, saturatedAt(500, 300), W, H, DT, 0);
  for (let f = 0; f < 60; f++) a.step(healed, EMPTY_DISH_DENSITY, W, H, DT, 0);
  const [g, b] = a.readout();
  assert.ok(g.max < b.max, 'GLYPH heals faster than BLOCKS');
});

ok('snapshot: null on clean ground; a dented ledger round-trips through JSON; malformed snapshots are refused', () => {
  const st = createPatternDisturbanceStage();
  const tracks = [{ id: 'p', pattern: { mode: 'TIDES', density: 10 } }];
  st.step(tracks, EMPTY_DISH_DENSITY, W, H, DT, 3);
  assert.equal(st.snapshot(), null);
  for (let f = 0; f < 10; f++) st.step(tracks, saturatedAt(200, 200), W, H, DT, 3);
  const snap = JSON.parse(JSON.stringify(st.snapshot()));
  assert.ok(checkPatternDisturbanceSnapshot(snap));
  const back = createPatternDisturbanceStage();
  back.restore(snap);
  assert.deepEqual(Array.from(back.ledgerFor('p').level), Array.from(st.ledgerFor('p').level));
  assert.equal(back.ledgerFor('p').wrapGen, 3);
  st.step(tracks, saturatedAt(200, 200), W, H, DT, 3);
  back.step(tracks, saturatedAt(200, 200), W, H, DT, 3);
  assert.deepEqual(Array.from(back.ledgerFor('p').level), Array.from(st.ledgerFor('p').level));
  assert.ok(checkPatternDisturbanceSnapshot(undefined));
  for (const bad of [
    { v: 2, tracks: [] },
    { v: 1 },
    { v: 1, tracks: [{ ...snap.tracks[0], level: [2] }] },
    { v: 1, tracks: [{ ...snap.tracks[0], gridKey: '1x1' }] },
    { v: 1, tracks: [{ ...snap.tracks[0], level: snap.tracks[0].level.map(() => NaN) }] },
    { v: 1, tracks: [{ ...snap.tracks[0], wrapGen: 'x' }] },
  ])
    assert.equal(checkPatternDisturbanceSnapshot(bad), false);
});

// ── through the live resolver ──────────────────────────────────────────────────────────────────────────────────
const L = (id, extra = {}) => ({ id, name: id, visible: true, layerBlendMode: 'normal', layerOpacity: 1, ...extra });
const dishLp = (over = {}) => ({
  ...DEFAULT_LAYOUT_PARAMS,
  mode: 'swarm',
  behave: 'flock',
  count: 60,
  particleCount: 60,
  dish: true,
  contactRadius: 42,
  contactMode: 'friction',
  ...over,
});
const input = (f, { pattern = true, wrap = 0 } = {}) => ({
  layers: [
    L('lyr-a'),
    L('lyr-b'),
    ...(pattern ? [L('pat', { type: 'pattern', pattern: defaultPattern('QUILT', 7) })] : []),
  ],
  activeLayerId: 'lyr-a',
  layerSnapshots: {
    'lyr-b': {
      seed: 999,
      paletteId: 'bone',
      paletteOverrides: null,
      layoutParams: dishLp({ count: 40, particleCount: 40 }),
      caGrid: null,
      enabledAssets: null,
    },
  },
  seed: 1234,
  seedOffsets: null,
  paletteId: 'bone',
  paletteOverrides: null,
  userPalettes: [],
  layoutParams: dishLp(),
  caGrid: null,
  enabledAssets: null,
  assetWeightOverrides: {},
  customAssets: [],
  quality: 'balanced',
  lockedParams: {},
  batchPaused: false,
  focusSwap: false,
  loopTimeMs: f * 16.7,
  dtSec: DT,
  perfClampOverride: null,
  perfTier1: false,
  assetThin: false,
  slowRender: false,
  scaleMul: 1,
  alphaBoost: 0,
  effectiveScale: [0.5, 1.5],
  effectiveAlpha: [20, 100],
  phraseWrapGen: wrap,
  attractor: null,
  mixSeconds: 0,
  canvasW: W,
  canvasH: H,
  patternGround: true,
});
const drive = (r, from, to, opts) => {
  for (let f = from; f < to; f++) r.resolveLayers(input(f, opts));
};

ok('resolver: a dish under a PATTERN track dents its ground; published readout matches', () => {
  const r = createLiveResolver();
  drive(r, 0, 60);
  const ro = getPatternDisturbance();
  assert.ok(ro && ro.length === 1 && ro[0].id === 'pat' && ro[0].mode === 'QUILT', JSON.stringify(ro));
  assert.ok(ro[0].max > 0, 'the swarm on the shared grid pressed the ground');
  const snap = r.snapshotState();
  assert.ok(snap.patternDisturbance && snap.patternDisturbance.tracks[0].id === 'pat');
  r.dispose();
});

ok('resolver: a take restored mid-session carries the very same ledger as the uninterrupted run', () => {
  const control = createLiveResolver();
  drive(control, 0, 80);
  const want = control.snapshotState().patternDisturbance;
  control.dispose();
  const b = createLiveResolver();
  drive(b, 0, 40);
  const mid = JSON.parse(JSON.stringify(b.snapshotState()));
  b.dispose();
  const c = createLiveResolver();
  assert.equal(c.restoreState(mid), true);
  c.resolveLayers(input(40));
  assert.ok(getDishDensity().total > 0, 'the first restored frame publishes the pass it ran (not the empty field)');
  drive(c, 41, 80);
  assert.deepEqual(c.snapshotState().patternDisturbance, want);
  c.dispose();
});

ok('resolver: a phrase wrap resets the ground; no PATTERN track = nothing kept, nothing published', () => {
  const r = createLiveResolver();
  drive(r, 0, 60, { wrap: 0 });
  assert.ok(getPatternDisturbance()[0].max > 0);
  r.resolveLayers({ ...input(60, { wrap: 1 }), layers: input(60).layers });
  const after = getPatternDisturbance()[0];
  assert.ok(after.max <= 2 * DT + 1e-6, `reset at wrap (max ${after.max})`);
  drive(r, 61, 70, { pattern: false, wrap: 1 });
  assert.equal(getPatternDisturbance(), null);
  assert.equal(r.snapshotState().patternDisturbance, undefined);
  r.dispose();
  const bare = createLiveResolver();
  drive(bare, 0, 30, { pattern: false });
  assert.equal(getPatternDisturbance(), null);
  assert.equal(bare.snapshotState().patternDisturbance, undefined);
  bare.dispose();
});

ok('stage: a restored session snapshots tracks in frame order, identical to the uninterrupted run', () => {
  const tracks = [
    { id: 'a', pattern: { mode: 'QUILT', density: 8 } },
    { id: 'b', pattern: { mode: 'FIELD', density: 6 } },
  ];
  const control = createPatternDisturbanceStage();
  const pressB = (st, gen) => st.step([tracks[0], { ...tracks[1] }], saturatedAt(500, 300), W, H, DT, gen);
  // B dented alone, then A joins after the restore: the snapshot carried only B
  const snapB = createPatternDisturbanceStage();
  snapB.step([{ id: 'b', pattern: tracks[1].pattern }], saturatedAt(500, 300), W, H, DT, 0);
  const restored = createPatternDisturbanceStage();
  restored.restore(JSON.parse(JSON.stringify(snapB.snapshot())));
  control.step([{ id: 'b', pattern: tracks[1].pattern }], saturatedAt(500, 300), W, H, DT, 0);
  for (const st of [control, restored]) for (let f = 0; f < 5; f++) pressB(st, 0);
  assert.deepEqual(
    restored.snapshot().tracks.map((r) => r.id),
    ['a', 'b'],
  );
  assert.deepEqual(restored.snapshot(), control.snapshot());
  assert.deepEqual(
    restored.readout().map((r) => r.id),
    ['a', 'b'],
  );
});

ok('resolver: a held frame (slowRender) neither dents nor heals the ground', () => {
  const r = createLiveResolver();
  drive(r, 0, 60);
  const before = r.snapshotState().patternDisturbance;
  for (let f = 60; f < 70; f++) r.resolveLayers({ ...input(f), slowRender: true });
  assert.deepEqual(r.snapshotState().patternDisturbance, before);
  r.dispose();
});

ok('hand: the attractor becomes one press point at HAND_PRESS_WEIGHT; no hand = no point', () => {
  assert.deepEqual(handPoints({ x: 250, y: 175 }), [{ x: 250, y: 175, w: HAND_PRESS_WEIGHT }]);
  for (const bad of [null, undefined, { x: NaN, y: 1 }, { x: 1 }]) assert.equal(handPoints(bad), null);
});

ok('resolver: a MOVING hand dents the ground with no dish at all; a parked one does not; the dent heals', () => {
  const r = createLiveResolver();
  const noDish = (f, attractor) => ({
    ...input(f, { pattern: true }),
    layers: [L('lyr-a'), L('pat', { type: 'pattern', pattern: { ...defaultPattern('QUILT', 7), density: 8 } })],
    layerSnapshots: {},
    layoutParams: { ...DEFAULT_LAYOUT_PARAMS, mode: 'grid', count: 20 },
    attractor,
  });
  // parked: a pointer resting over the stage presses nothing
  for (let f = 0; f < 30; f++) r.resolveLayers(noDish(f, { x: 60, y: 60 }));
  assert.equal(getPatternDisturbance()[0].max, 0, 'a parked hand rests above the ground');
  // moving inside one tile: one second of a moving hand = 2 × HAND_PRESS_WEIGHT on that tile only
  for (let f = 30; f < 90; f++) r.resolveLayers(noDish(f, { x: 60 + (f % 2) * 3, y: 60 }));
  const dented = getPatternDisturbance()[0];
  // frame 30 sits where the parked hand was (no move), so 59 of the 60 frames press
  const want = Math.min(1, 2 * HAND_PRESS_WEIGHT * (59 / 60));
  assert.ok(Math.abs(dented.max - want) < 1e-3, `a second of moving hand (max ${dented.max})`);
  assert.equal(r.snapshotState().patternDisturbance.tracks[0].level.filter((v) => v > 0).length, 1);
  for (let f = 90; f < 120; f++) r.resolveLayers(noDish(f, null));
  assert.ok(getPatternDisturbance()[0].max < dented.max, 'heals once the hand leaves');
  r.dispose();
});

ok(
  'replay with dents: dish + moving hand + pins — a session restored mid-dent continues bit-identically (ledger, hand, spawn)',
  () => {
    const frame = (f) => ({
      ...input(f),
      attractor: { x: 300 + 200 * Math.sin(f / 9), y: 250 + 120 * Math.cos(f / 13) },
      dishPins: [
        { x: 560, y: 60 },
        { x: 300, y: 250 },
      ],
      creatureCount: 2,
    });
    const control = createLiveResolver();
    for (let f = 0; f < 80; f++) control.resolveLayers(frame(f));
    const want = control.snapshotState();
    control.dispose();
    const b = createLiveResolver();
    for (let f = 0; f < 40; f++) b.resolveLayers(frame(f));
    const mid = JSON.parse(JSON.stringify(b.snapshotState()));
    b.dispose();
    assert.ok(mid.patternDisturbance && mid.patternDisturbance.hand, 'the snapshot lands mid-dent with a hand');
    const c = createLiveResolver();
    assert.equal(c.restoreState(mid), true);
    for (let f = 40; f < 80; f++) c.resolveLayers(frame(f));
    const got = c.snapshotState();
    assert.deepEqual(got.patternDisturbance, want.patternDisturbance);
    assert.deepEqual(got.spawn, want.spawn);
    c.dispose();
  },
);

console.log(`pattern disturbance stage: ${n} checks passed`);
