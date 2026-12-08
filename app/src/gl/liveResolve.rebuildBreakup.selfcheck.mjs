// node src/gl/liveResolve.rebuildBreakup.selfcheck.mjs
// #2633 (Rebuild B4) — the resolver end: the recorded ferrofluid breaks a rebuilt LIBRARY mark up with the one fixed
// default gait, and nothing else changes.
//   1. hard gate: no CONSTRUCTS gate (input.constructPieces), no fluid, no marks marker, or PULL 0 → the frame is the
//      frame without any of it (no rb: item, no fold in the snapshot)
//   2. under the field every rebuilt mark deals its N pieces (`rb:<id>#<k>`, own keys, the mark's ink) and no mark is half
//      dealt; a mark with no rebuild stays whole
//   3. the field leaves → the pieces rejoin, and after that the frame is byte-identical to the rest frame (the tile)
//   4. the pool is untouched: the same input.customAssets, no new take field — a take replays to every checkpoint and a
//      take started mid-break (snapshot) continues identically
import assert from 'node:assert/strict';
import { createLiveResolver } from './liveResolve.mjs';
import { withResolveTap, setResolveTap, setResolveOutputTap } from './resolveTap.mjs';
import { createPerformanceRecorder, verifyPerformance, createHashChain } from './performanceFile.mjs';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';
import { fluidStamp, FLUID_GRID_COLS, FLUID_GRID_ROWS } from '../engine/dishFluid.mjs';
import { packFluidCells } from '../engine/dishFluidCells.mjs';
import { REBUILD_SOURCE } from '../engine/rebuildSource.js';
import { isRbPieceId } from '../engine/rebuildPieces.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

const MARK = 'bio03'; // a library mark with a committed rebuild
const PLAIN = 'geo_circle_01'; // simple: no rebuild
const N = REBUILD_SOURCE.recordOf(MARK).parts.length;
assert.ok(N > 1 && !REBUILD_SOURCE.has(PLAIN));
const L = { id: 'lyr-a', name: 'a', visible: true, layerBlendMode: 'normal', layerOpacity: 1 };
const STABLE = {
  canvasW: 1000,
  canvasH: 700,
  layers: [L],
  activeLayerId: 'lyr-a',
  layerSnapshots: {},
  seed: 7,
  paletteId: 'bone',
  userPalettes: [],
  enabledAssets: { [MARK]: true, [PLAIN]: true },
  assetWeightOverrides: {},
  customAssets: [],
  lockedParams: {},
  scaleMul: 1,
  alphaBoost: 0,
  assetAttach: {},
  layoutParams: {
    ...DEFAULT_LAYOUT_PARAMS,
    mode: 'grid',
    count: 8,
    scale: [0.9, 1.3],
    kinemeBreath: 0,
    kinemePulse: 0,
    kinemeDrift: 0,
  },
};
const CELLS = FLUID_GRID_COLS * FLUID_GRID_ROWS;
const DENSE = new Float32Array(CELLS).fill(0.9);
const EMPTY = new Float32Array(CELLS);
const FRAMES = 360;
const FIELD_ON = 40;
const FIELD_OFF = 160;

function session({
  fieldAt = () => null,
  marks = true,
  pieces = true,
  pull = 0.7,
  record = false,
  frames = FRAMES,
  resolver: given = null,
  from = 0,
  keepSnapAt = -1,
} = {}) {
  const recorder = record ? createPerformanceRecorder() : null;
  const resolver = given || (record ? withResolveTap(createLiveResolver) : createLiveResolver());
  if (recorder) {
    setResolveTap((i) => recorder.onInput(i));
    setResolveOutputTap((o) => recorder.onOutput(o));
  }
  const chain = createHashChain();
  const hashes = [];
  const frameItems = [];
  const folds = [];
  let kept = null;
  for (let f = from; f < frames; f++) {
    const t = (f + 1) * (1000 / 60);
    const fld = fieldAt(f);
    const input = {
      ...STABLE,
      loopTimeMs: t,
      dtSec: 1 / 60,
      ...(pieces ? { constructPieces: true } : {}),
      ...(fld
        ? {
            dishFluid: fluidStamp(t, { shed: 0 }),
            dishFluidMagnets: [{ x: 0.5, y: 0.5 }],
            dishFluidDial: { flow: 0.5, pull, couple: 0 },
            dishFluidCells: packFluidCells(fld, f),
            ...(marks ? { dishFluidMarks: 1 } : {}),
          }
        : {}),
    };
    const out = resolver.resolveLayers(input);
    chain.push(out);
    hashes.push(chain.value());
    frameItems.push(out.flatMap((e) => e.items || []));
    if (!record) {
      const snap = resolver.snapshotState();
      folds.push(snap.gaitBreak || null);
      if (f === keepSnapAt) kept = JSON.parse(JSON.stringify(snap));
    }
  }
  if (recorder) {
    setResolveTap(null);
    setResolveOutputTap(null);
  }
  return { hashes, frameItems, folds, kept, resolver, perf: recorder ? recorder.finish() : null };
}

const fieldWindow = (f) => (f >= FIELD_ON && f < FIELD_OFF ? DENSE : EMPTY);
const rb = (items) => items.filter((i) => isRbPieceId(i.assetId));
const MID = FIELD_ON + 50;
const rest = session();
const broken = session({ fieldAt: fieldWindow, keepSnapAt: MID });

ok('the rest frame deals no piece, and the marks that will break are on stage', () => {
  assert.ok(rest.frameItems.every((items) => rb(items).length === 0));
  assert.ok(
    rest.frameItems[10].some((i) => i.assetId === MARK),
    'the rebuilt mark is dealt as a tile',
  );
  assert.ok(rest.folds.every((x) => x === null));
});

ok('hard gate: no CONSTRUCTS gate, no marks marker, PULL 0 → the frame is the frame without the field', () => {
  for (const alt of [{ pieces: false }, { marks: false }, { pull: 0 }]) {
    const s = session({ fieldAt: fieldWindow, frames: FIELD_ON + 80, ...alt });
    assert.ok(
      s.frameItems.every((items) => rb(items).length === 0),
      JSON.stringify(alt),
    );
    assert.ok(s.folds.every((x) => x === null));
  }
  const noField = session({ fieldAt: () => EMPTY, frames: FIELD_ON + 80 });
  assert.ok(noField.frameItems.every((items) => rb(items).length === 0));
});

ok('under the field every rebuilt mark deals whole; a mark with no rebuild stays one piece', () => {
  const f = broken.frameItems[MID];
  const marks = rest.frameItems[MID].filter((i) => i.assetId === MARK).length;
  assert.ok(marks >= 1);
  // the ferrofluid's own duplicates (fluid-dup:…) ride the frame beside the marks; the marks' pieces are the p<n>- keys
  const pieces = rb(f).filter((i) => /^p\d+-/.test(i.key));
  assert.ok(pieces.length > 0 && pieces.length % N === 0, `whole marks only (${pieces.length} pieces, N=${N})`);
  assert.ok(pieces.length <= marks * N);
  assert.equal(new Set(pieces.map((i) => i.key)).size, pieces.length, 'unique keys');
  assert.ok(pieces.every((i) => /^rb:bio03#\d+$/.test(i.assetId)));
  assert.ok(
    f.some((i) => i.assetId === PLAIN),
    'a mark with no rebuild is untouched',
  );
  assert.equal(
    f.filter((i) => i.assetId === PLAIN).length,
    rest.frameItems[MID].filter((i) => i.assetId === PLAIN).length,
  );
  assert.ok(broken.folds[MID] && Object.keys(broken.folds[MID]).every((k) => k.startsWith('lyr-a|')));
});

ok('the field leaves → the pieces rejoin and the frame is the rest frame again, exactly', () => {
  const home = broken.folds.findIndex((x, f) => f > FIELD_OFF && x === null);
  assert.ok(home > FIELD_OFF, 'the rejoin finishes');
  assert.ok(broken.folds[FIELD_OFF + 5] !== null, 'it was rejoining');
  for (let f = home + 1; f < FRAMES; f++)
    assert.deepEqual(broken.frameItems[f], rest.frameItems[f], `frame ${f}: the exact tile, no pop`);
});

ok('replay: a take with a break-up replays to every checkpoint; a take started mid-break continues identically', () => {
  const a = session({ fieldAt: fieldWindow, record: true });
  assert.deepEqual(a.hashes, broken.hashes, 'a live run is a live run');
  for (const c of a.perf.checkpoints) assert.equal(c.hash, a.hashes[c.frame]);
  const v = verifyPerformance(a.perf);
  assert.equal(v.ok, true, JSON.stringify(v));
  assert.ok(broken.kept.gaitBreak, 'the fold rides the snapshot — no new take field');
  const fresh = createLiveResolver();
  assert.equal(fresh.restoreState(JSON.parse(JSON.stringify(broken.kept))), true);
  const cont = session({ fieldAt: fieldWindow, resolver: fresh, from: MID + 1 });
  assert.equal(cont.folds[0] !== null, true, 'still broken up on the restored frame');
  for (let f = MID + 2; f < FRAMES; f++)
    assert.deepEqual(cont.frameItems[f - MID - 1], broken.frameItems[f], `frame ${f}: the continuation`);
});

console.log(`liveResolve.rebuildBreakup.selfcheck: ${n} checks ok`);
