// node src/engine/rebuildPieces.selfcheck.mjs
// #2633 (Rebuild B4) — a rebuilt library mark as live pieces, driven through the real stage mapper (constructPieceItems)
// and break-up fold (gaitBreakup), the way gl/liveResolve.mjs wires them:
//   1. pivots: every kind; every committed record yields tiles and parts, centres on pivots, ids rb:<id>#<k>
//   2. rest: no signal → the very same items array; the tile draws untouched
//   3. a strong field releases N pieces (one mark per piece, ids named), and the pieces rejoin to the exact rest pose
//   4. the cap: whole marks only, against the shared budget; the pieces taken by others count
//   5. a mark with no record, a mirrored copy, a stretched tile all stay whole
//   6. replay: the fold snapshot mid-break restores to an identical continuation
//   7. the synthetic piece tiles are valid pool svg, and the committed records are read by exactly one module
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { REBUILD_RECORDS } from '../data/rebuilds/records.js';
import {
  piecePivot,
  rebuildPieceTiles,
  rebuildAsParts,
  createRebuildSource,
  rebuildSignalAt,
  rebuildGaitFor,
  REBUILD_BREAK_GAIT,
  isRbPieceId,
} from './rebuildPieces.js';
import { REBUILD_SOURCE } from './rebuildSource.js';
import { constructPieceItems } from './constructStage.js';
import { expandConstructPieces, pieceMark, constructJoinTree } from './constructPieces.js';
import { createGaitBreakup, checkBreakSnapshot } from './gaitBreakup.js';
import { FLUID_GRID_COLS, FLUID_GRID_ROWS } from './dishFluid.mjs';
import { REBUILD_MAX_PIECES } from './rebuild.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const here = path.dirname(fileURLToPath(import.meta.url));

const W = 1000;
const H = 700;
const field = (on = true) =>
  on
    ? {
        density: new Float32Array(FLUID_GRID_COLS * FLUID_GRID_ROWS).fill(0.9),
        magnets: [{ x: 0.9, y: 0.5 }],
        pull: 0.7,
        aspectHW: H / W,
        W,
        H,
      }
    : null;
const ID = 'bio03';
const REC = REBUILD_RECORDS.get(ID);
const N = REC.pieces.length;
const tile = (over = {}) => ({
  assetId: ID,
  key: 'p7-bio03',
  x: 300,
  y: 350,
  scale: 1.2,
  scaleY: 1.2,
  rotation: 20,
  alpha: 90,
  color: '#222222',
  accent: '#aa3300',
  ...over,
});
const BPM = 120;
const secOf = (beat) => (beat * 60) / BPM;

/** The stage hook exactly as liveResolve builds it, over one fold; returns (items, beat, fieldNow) → items. */
function stager(fold = createGaitBreakup(), source = REBUILD_SOURCE) {
  return (items, beat, fieldNow, extra = {}) => {
    const keyOf = (it) => (it && it.key != null ? `L|${it.key}` : null);
    const seen = new Set();
    const out = constructPieceItems(items, {
      enabled: true,
      recordOf: (id) => source.recordOf(id),
      moving: (it) => {
        const k = keyOf(it);
        if (k) seen.add(k);
        return (k !== null && fold.has(k)) || rebuildSignalAt(source, fieldNow, it);
      },
      pose: (marks, pieces, t) =>
        fold.pose(keyOf(t), {
          marks,
          rest: marks,
          depths: pieces.map((p) => p.depth | 0),
          tile: t,
          field: fieldNow,
          gait: rebuildGaitFor(source, t.assetId),
          bpm: BPM,
          driverSec: secOf(beat),
          seed: 11,
        }).marks,
      ...extra,
    });
    fold.sweep('L|', seen);
    return out;
  };
}

ok('pivots: every kind lands on its own centre; junk has none', () => {
  assert.deepEqual(piecePivot({ k: 'dot', x: 10, y: 20, r: 2 }), { x: 10, y: 20 });
  assert.deepEqual(piecePivot({ k: 'frame', x: 34, y: 30, w: 8, h: 8, rot: 0, sw: 1 }), { x: 34, y: 30 });
  assert.deepEqual(piecePivot({ k: 'bar', x1: 8, y1: 88, x2: 8, y2: 60, w: 2 }), { x: 8, y: 74 });
  assert.deepEqual(piecePivot({ k: 'petal', x1: 0, y1: 0, x2: 10, y2: 20, s1: 1, s2: 1 }), { x: 5, y: 10 });
  assert.deepEqual(piecePivot({ k: 'tri', p: [0, 0, 30, 0, 0, 30] }), { x: 10, y: 10 });
  assert.deepEqual(piecePivot({ k: 'arc', x: 50, y: 50, r: 10, a0: 0, a1: 180, w: 1 }), { x: 50, y: 60 });
  for (const bad of [null, 4, { k: 'tri', p: [1, 2] }, { k: 'dot', x: NaN, y: 1, r: 1 }, { k: 'bar' }])
    assert.equal(piecePivot(bad), null);
});

ok('every committed record yields piece tiles and parts; a part’s centre is its pivot', () => {
  assert.equal(REBUILD_SOURCE.size, REBUILD_RECORDS.size);
  let pieces = 0;
  for (const [id, rec] of REBUILD_RECORDS) {
    const tiles = rebuildPieceTiles(id, rec);
    assert.ok(tiles && tiles.length === rec.pieces.length, `${id} tiles`);
    const parts = rebuildAsParts(id, rec);
    assert.equal(parts.rebuild, true);
    assert.equal(parts.parts.length, rec.pieces.length);
    pieces += tiles.length;
    const { pieces: ex } = expandConstructPieces(parts, { centre: { x: 50, y: 50 }, rot: 0, unit: 1 });
    assert.equal(ex.length, tiles.length, `${id} expands whole`);
    ex.forEach((p, k) => {
      const m = pieceMark(p);
      assert.ok(Math.abs(m.x - tiles[k].pivot.x) < 1e-6 && Math.abs(m.y - tiles[k].pivot.y) < 1e-6, `${id}#${k}`);
      assert.equal(p.asset, `rb:${id}#${k}`);
      assert.ok(isRbPieceId(p.asset));
    });
  }
  assert.equal(REBUILD_SOURCE.svgEntries().length, pieces, 'the atlas baker gets every piece');
  assert.equal(REBUILD_SOURCE.recordOf('no-such-mark'), null);
  assert.equal(createRebuildSource(null).has(ID), false);
});

ok('rest: no signal → the very same array; the tile is untouched, byte for byte', () => {
  const items = [tile(), { assetId: 'other', key: 'p1-other', x: 10, y: 10, scale: 1, rotation: 0 }];
  const snap = JSON.stringify(items);
  const stage = stager();
  assert.equal(stage(items, 1, null), items, 'no field: the same array');
  assert.equal(stage(items, 1, field(false)), items, 'a null field is no signal');
  assert.equal(JSON.stringify(items), snap, 'inputs never written');
  const noPull = { ...field(), pull: 0 };
  assert.equal(stager()(items, 1, noPull), items, 'PULL 0: the same array');
  assert.equal(rebuildGaitFor(REBUILD_SOURCE, 'other'), null);
  assert.equal(rebuildGaitFor(REBUILD_SOURCE, ID), REBUILD_BREAK_GAIT);
});

ok('a strong field releases N pieces, each its own mark, and they rejoin to the exact rest pose', () => {
  const items = [tile(), { assetId: 'other', key: 'p1-other', x: 10, y: 10, scale: 1, rotation: 0 }];
  const stage = stager();
  const first = stage(items, 1, field());
  assert.equal(first.length, N + 1, `${N} pieces replace the one tile; the other mark stays`);
  const dealt = first.filter((it) => isRbPieceId(it.assetId));
  assert.equal(dealt.length, N);
  assert.equal(new Set(dealt.map((it) => it.key)).size, N, 'every piece has its own key');
  assert.ok(dealt.every((it) => it.key.startsWith('p7-bio03#p')));
  assert.ok(
    dealt.every((it) => it.color === '#222222' && it.accent === '#aa3300'),
    'inked as the mark',
  );
  // mid-break: some piece is away from its rest place
  const mid = stager();
  mid(items, 1, field());
  const out = mid(items, 2.5, field()).filter((it) => isRbPieceId(it.assetId));
  const homeRef = expandRest();
  const moved = out.filter((it, k) => Math.hypot(it.x - homeRef[k].x, it.y - homeRef[k].y) > 0.5);
  assert.ok(moved.length >= 1, `pieces leave their rest places under a strong field (${moved.length} of ${N} moved)`);
  // the field leaves → everything rejoins; after the rejoin the tile draws again, the very same array
  const fold = createGaitBreakup();
  const run = stager(fold);
  let items2 = run(items, 1, field());
  for (let b = 1; b <= 3; b += 1 / 8) items2 = run(items, b, field());
  assert.ok(fold.size === 1, 'the fold holds the wearer while out');
  let home = null;
  for (let b = 3; b <= 12; b += 1 / 8) {
    const r = run(items, b, null);
    if (r === items) {
      home = b;
      break;
    }
  }
  assert.ok(home !== null && home <= 3 + 1.5 + 1, `rejoined by beat ${home}`);
  assert.equal(fold.size, 0, 'the fold forgets a wearer that is home');
  assert.equal(JSON.stringify(run(items, 20, null)), JSON.stringify(items), 'rest frame byte-identical');

  function expandRest() {
    const t = items[0];
    const { pieces } = expandConstructPieces(REBUILD_SOURCE.recordOf(ID), {
      centre: { x: t.x, y: t.y },
      rot: t.rotation,
      unit: t.scale,
    });
    return pieces.map(pieceMark);
  }
});

ok('the cap: whole marks only, against the shared budget; pieces taken by others count', () => {
  const items = [tile(), tile({ key: 'p8-bio03', x: 500 })];
  const stage = (budget, taken = 0) =>
    constructPieceItems(items, {
      enabled: true,
      recordOf: (id) => REBUILD_SOURCE.recordOf(id),
      moving: () => true,
      budget,
      taken,
    });
  assert.equal(stage(2 * N).length, 2 * N, 'room for both: both deal');
  assert.equal(stage(2 * N - 1).length, N + 1, 'room for one: the second stays its tile');
  assert.equal(stage(N - 1), items, 'room for none: the same array');
  assert.equal(stage(2 * N, N).length, N + 1, 'pieces taken by creatures count against the one budget');
  assert.ok(N <= REBUILD_MAX_PIECES);
  const big = [...REBUILD_RECORDS].reduce((a, [, r]) => (r.pieces.length > a ? r.pieces.length : a), 0);
  assert.ok(big > 16, 'a record past the construct cap (16) still deals whole');
  const bigId = [...REBUILD_RECORDS].find(([, r]) => r.pieces.length === big)[0];
  const out = constructPieceItems([tile({ assetId: bigId })], {
    enabled: true,
    recordOf: (id) => REBUILD_SOURCE.recordOf(id),
    moving: () => true,
  });
  assert.equal(out.length, big);
  assert.ok(constructJoinTree(REBUILD_SOURCE.recordOf(bigId)).length === big, 'the join tree spans every piece');
});

ok('no record, a mirrored copy and a stretched tile all stay whole', () => {
  const mk = (over) => [tile(over)];
  const stage = (items) => stager()(items, 1, field());
  assert.equal(stage(mk({ assetId: 'no-record' })).length, 1);
  const mirrored = mk({ _mirrored: true });
  assert.equal(stage(mirrored), mirrored);
  const stretched = mk({ scaleY: 2 });
  assert.equal(stage(stretched), stretched);
  const blended = mk({ blend: 'screen' });
  assert.equal(stage(blended), blended);
});

ok('replay: a fold snapshotted mid-break restores to an identical continuation (nothing new in the take)', () => {
  const items = [tile()];
  const a = createGaitBreakup();
  const sa = stager(a);
  for (let b = 1; b <= 2.5; b += 1 / 8) sa(items, b, field());
  const snap = JSON.parse(JSON.stringify(a.snapshot()));
  assert.ok(checkBreakSnapshot(snap));
  const b2 = createGaitBreakup();
  b2.restore(snap);
  const sb = stager(b2);
  for (let b = 2.5 + 1 / 8; b <= 8; b += 1 / 8) {
    const on = b < 4 ? field() : null;
    assert.equal(JSON.stringify(sb(items, b, on)), JSON.stringify(sa(items, b, on)), `beat ${b}`);
  }
  // a cold resolver given the same frame lands the same (the signal and gait derive from the record + field alone)
  const c = stager(createGaitBreakup());
  const x = c(items, 5, field());
  const y = stager(createGaitBreakup())(items, 5, field());
  assert.equal(JSON.stringify(x), JSON.stringify(y));
});

ok('the piece tiles are drawable pool svg; the committed records have exactly one reader', () => {
  for (const [id, svg] of REBUILD_SOURCE.svgEntries()) {
    assert.ok(isRbPieceId(id));
    assert.ok(svg.startsWith('<g transform="translate(') && svg.endsWith('</g>'), id);
    assert.ok(!/<script|javascript:|on\w+=/i.test(svg), `${id} is clean`);
  }
  const src = path.resolve(here, '..');
  const dataDir = path.join(src, 'data/rebuilds');
  const hits = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (p !== dataDir) walk(p);
      } else if (
        /\.(m?js|jsx)$/.test(e.name) &&
        !/\.selfcheck\./.test(e.name) &&
        fs.readFileSync(p, 'utf8').includes('data/rebuilds')
      )
        hits.push(path.relative(src, p));
    }
  };
  walk(src);
  assert.deepEqual(hits, ['engine/rebuildSource.js'], 'one reader of the committed records');
});

console.log(`rebuildPieces.selfcheck: ${n} checks passed`);
