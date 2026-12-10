// node src/engine/riftShear.selfcheck.mjs
// #1183 rift slice 1 — the TEAR above a layer shears the marks below it. Off at 0 / no tear / key absent
// (byte-identical, the frame hash unchanged), the shear equals what the tear shader does to the picture,
// per frame and never accumulating, still marks stay put, and the nearest visible tear above is the one.
// #2474 rift slice 2 — the SPLIT (Matt's ruling 2 of 3, 2026-12-09): a mark crossing a band boundary
// divides at the band. The live-frame section below was re-pinned for the new law when the split
// landed: an on-frame now has MORE items than the off frame, and a split mark's pieces — not its
// centre shear — carry the tear.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  riftShearAt,
  applyRiftShear,
  tearBandBoundaries,
  riftSplitPieces,
  riftSplitMap,
  expandRiftSplits,
} from './riftShear.mjs';
import { nearestRiftAbove, riftArgs, RIFT_KEY } from '../gl/dishRift.mjs';
import { refVnoise } from '../gl/effects/chunkReference.mjs';
import { createLiveResolver } from '../gl/liveResolve.mjs';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';

const W = 1000;
const H = 700;
const TEAR = { bands: 18, amount: 12 };

// 1. the shear mirrors FX_TEAR_FS: dx_uv = (vnoise(u*8+95.9, v*bands+49.7) - 0.5) * amount * 4 / 1000, the picture
//    is sampled at uv + dx (content moves by -dx), v is y-up. Recomputed here independently of the module.
{
  for (let i = 0; i < 300; i++) {
    const x = (i * 37.3) % W;
    const y = (i * 53.1) % H;
    const n = refVnoise((x / W) * 8 + 95.9, (1 - y / H) * TEAR.bands + 49.7);
    const want = -(((n - 0.5) * TEAR.amount * 4) / 1000) * W;
    assert.ok(Math.abs(riftShearAt(x, y, TEAR, W, H) - want) < 1e-9, `shear at ${x},${y} is the shader's`);
  }
  assert.equal(riftShearAt(10, 10, null, W, H), 0);
  assert.equal(riftShearAt(10, 10, { bands: 18, amount: 0 }, W, H), 0, 'amount 0: no shear');
  assert.equal(riftShearAt(NaN, 10, TEAR, W, H), 0);
  // bounded by amount*4/1000*W/2 (noise is 0..1, centred on 0.5)
  const cap = ((TEAR.amount * 4) / 1000) * W * 0.5 + 1e-9;
  let max = 0;
  for (let i = 0; i < 2000; i++) max = Math.max(max, Math.abs(riftShearAt((i * 7.1) % W, (i * 3.7) % H, TEAR, W, H)));
  assert.ok(max <= cap && max > cap * 0.2, `bounded by ${cap.toFixed(2)} and really moves (${max.toFixed(2)})`);
  // rows share a shear (band noise varies slowly in X): neighbouring marks on one row move about alike
  const a = riftShearAt(500, 300, TEAR, W, H);
  const b = riftShearAt(501, 300, TEAR, W, H);
  assert.ok(Math.abs(a - b) < 0.2, 'neighbours on a row tear together');
}

// 2. the applier: in place, strength scales, still marks untouched, undo restores exactly, 0 never runs
{
  const mk = () => ({ n: 4, x: new Float32Array([100, 400, 700, 900]), y: new Float32Array([50, 200, 350, 600]) });
  const soa = mk();
  const before = Array.from(soa.x);
  const yBefore = Array.from(soa.y);
  const still = new Uint8Array([0, 0, 0, 1]);
  const undo = applyRiftShear(soa, TEAR, W, H, 1, still);
  assert.equal(soa.x[3], 900, 'a mark pinned still is left where it is');
  assert.deepEqual(Array.from(soa.y), yBefore, 'the shear is X-only');
  for (let k = 0; k < 3; k++)
    assert.ok(Math.abs(soa.x[k] - (before[k] + riftShearAt(before[k], yBefore[k], TEAR, W, H))) < 1e-3);
  undo();
  assert.deepEqual(Array.from(soa.x), before, 'undo restores the placed positions exactly');
  const half = mk();
  applyRiftShear(half, TEAR, W, H, 0.5);
  const full = mk();
  applyRiftShear(full, TEAR, W, H, 1);
  for (let k = 0; k < 4; k++)
    assert.ok(Math.abs((half.x[k] - before[k]) * 2 - (full.x[k] - before[k])) < 1e-2, 'strength is linear');
  assert.equal(applyRiftShear(mk(), TEAR, W, H, 0), null, 'strength 0 does not run');
  assert.equal(applyRiftShear(mk(), null, W, H, 1), null, 'no tear does not run');
}

// 3. the connection: nearest visible tear ABOVE, never below; frozen empty object when off
const L = (id, extra = {}) => ({ id, name: id, visible: true, layerBlendMode: 'normal', layerOpacity: 1, ...extra });
const FX = (id, effects, extra = {}) => L(id, { type: 'fx', effects, ...extra });
const TR = (amount = 12, bands = 18) => ({ kind: 'tear', params: { amount, bands } });
{
  const stack = [L('a'), FX('fx-low', [TR(5)]), L('b'), FX('fx-high', [TR(30)]), L('c')];
  assert.equal(nearestRiftAbove(stack, 'a').layer.id, 'fx-low');
  assert.equal(nearestRiftAbove(stack, 'b').layer.id, 'fx-high', 'the nearest above, not the topmost');
  assert.equal(nearestRiftAbove(stack, 'c'), null);
  assert.equal(nearestRiftAbove([FX('below', [TR()]), L('a')], 'a'), null, 'a tear below is not a rift');
  assert.equal(nearestRiftAbove([L('a'), FX('fx', [{ kind: 'grain', params: { amount: 0.4 } }])], 'a'), null);
  assert.equal(nearestRiftAbove([L('a'), FX('fx', [TR(0)])], 'a'), null, 'amount 0 is not a tear');
  assert.equal(nearestRiftAbove([L('a'), FX('fx', [TR()], { visible: false })], 'a'), null, 'hidden FX is not a rift');
  const layers = [L('a'), FX('fx', [TR(20, 10)])];
  const on = riftArgs({ layers, layerId: 'a', rift: 0.5, W, H });
  assert.deepEqual(on.rift, { bands: 10, amount: 20, strength: 0.5, W, H });
  const none = riftArgs({ layers, layerId: 'a', rift: 0, W, H });
  assert.equal(
    none,
    riftArgs({ layers: [L('a')], layerId: 'a', rift: 1, W, H }),
    'every off path is the same frozen object',
  );
  assert.ok(Object.isFrozen(none) && Object.keys(none).length === 0);
  assert.equal(RIFT_KEY, 'riftShear');
  assert.equal(RIFT_KEY in DEFAULT_LAYOUT_PARAMS, false, 'the dial adds no default key: no existing hash can move');
}

// 4. the live frame
const lp = (over = {}) => ({
  ...DEFAULT_LAYOUT_PARAMS,
  mode: 'random',
  count: 300,
  kinemeBreath: 0,
  kinemeDrift: 0,
  kinemePaletteBreath: 0,
  lifeDrift: 0,
  ...over,
});
const input = (over = {}) => ({
  canvasW: W,
  canvasH: H,
  layers: [L('lyr-a'), FX('fx', [TR()])],
  activeLayerId: 'lyr-a',
  layerSnapshots: {},
  seed: 1234,
  seedOffsets: null,
  paletteId: 'bone',
  paletteOverrides: null,
  userPalettes: [],
  layoutParams: lp(),
  caGrid: null,
  enabledAssets: null,
  assetWeightOverrides: {},
  customAssets: [],
  quality: 'balanced',
  lockedParams: {},
  batchPaused: false,
  focusSwap: false,
  loopTimeMs: 16,
  dtSec: 0.016,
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
  ...over,
});
const itemsOf = (out, id = 'lyr-a') => out.find((l) => l.id === id).items;
const hash = (items) =>
  createHash('sha256')
    .update(JSON.stringify(items.map((i) => [i.x, i.y, i.scale, i.rotation, i.alpha, i.assetId, i.tint, i.color])))
    .digest('hex');
const frame = (over) => itemsOf(createLiveResolver().resolveLayers(input(over)));

// off is byte-identical: key absent, 0, no tear above, tear below
{
  const off = hash(frame());
  assert.equal(hash(frame({ layoutParams: lp({ [RIFT_KEY]: 0 }) })), off, 'dial 0');
  assert.equal(
    hash(frame({ layers: [L('lyr-a')], layoutParams: lp({ [RIFT_KEY]: 1 }) })),
    hash(frame({ layers: [L('lyr-a')] })),
    'no tear above',
  );
  assert.equal(
    hash(frame({ layers: [FX('fx', [TR()]), L('lyr-a')], layoutParams: lp({ [RIFT_KEY]: 1 }) })),
    hash(frame({ layers: [FX('fx', [TR()]), L('lyr-a')] })),
    'tear below',
  );
}

// on: unsplit marks shear as slice 1 left them; a mark crossing a band boundary DIVIDES at the
// band (slice 2) — its pieces tile its extent, each sheared by its own band. Per frame, never
// accumulating. (Re-pinned for the split, 2026-12-09: the pre-split law asserted one item per
// mark; the ruling changed the law, not the shear.)
{
  const off = frame();
  const on = frame({ layoutParams: lp({ [RIFT_KEY]: 1 }) });
  assert.ok(on.length > off.length, `the split adds items (${off.length} -> ${on.length})`);
  // group the on items by the mark they came from: piece 0 keeps the mark's key, the rest are rift-<key>-<j>
  const byOrigin = new Map();
  for (const it of on) {
    const m = /^rift-(.+)-\d+$/.exec(it.key);
    const origin = m ? m[1] : it.key;
    if (!byOrigin.has(origin)) byOrigin.set(origin, []);
    byOrigin.get(origin).push(it);
  }
  assert.equal(byOrigin.size, off.length, 'every placed mark is accounted for exactly once');
  let splitMarks = 0;
  let moved = 0;
  for (const o of off) {
    const pieces = byOrigin.get(o.key);
    assert.ok(pieces && pieces.length >= 1, `${o.key} survives`);
    assert.equal(pieces[0].key, o.key, 'piece 0 keeps the mark\u2019s key');
    assert.equal(String(pieces[0].tint ?? pieces[0].color), String(o.tint ?? o.color), 'colour untouched');
    if (pieces.length === 1) {
      const p = pieces[0];
      assert.equal(p.y, o.y, 'X-only');
      assert.equal(p.scaleY, o.scaleY);
      assert.equal(p.alpha, o.alpha);
      assert.ok(Math.abs(p.x - (o.x + riftShearAt(o.x, o.y, TEAR, W, H))) < 0.05, 'the centre shear, as slice 1');
      if (Math.abs(p.x - o.x) > 1e-6) moved += 1;
    } else {
      splitMarks += 1;
      const h = 100 * o.scaleY;
      const shareSum = pieces.reduce((sum, p) => sum + p.scaleY, 0);
      assert.ok(Math.abs(shareSum - o.scaleY) < 1e-3, `pieces tile the mark's height (${shareSum} vs ${o.scaleY})`);
      for (const p of pieces) {
        assert.ok(p.y > o.y - h / 2 && p.y < o.y + h / 2, 'each piece centres inside the mark\u2019s extent');
        assert.equal(p.alpha, o.alpha, 'pieces keep the mark\u2019s alpha');
        assert.equal(p.assetId, o.assetId);
        assert.ok(
          Math.abs(p.x - (o.x + riftShearAt(o.x, p.y, TEAR, W, H))) < 0.05,
          'each piece is sheared by its own band',
        );
      }
      moved += 1;
    }
  }
  assert.ok(splitMarks > off.length * 0.5, `most marks cross a band at 18 bands (${splitMarks}/${off.length})`);
  assert.ok(moved > off.length * 0.8, `the rift really moves the marks (${moved}/${off.length})`);
  const r = createLiveResolver();
  const args = { layoutParams: lp({ [RIFT_KEY]: 1 }) };
  const first = hash(itemsOf(r.resolveLayers(input(args))));
  for (let i = 0; i < 5; i++) r.resolveLayers(input(args));
  assert.equal(hash(itemsOf(r.resolveLayers(input(args)))), first, 'repeated frames do not compound');
  const back = hash(itemsOf(r.resolveLayers(input())));
  assert.equal(back, hash(off), "turning the dial back to off restores today's frame exactly");
  // the nearest tear is the one: a second, stronger tear higher up does not take over
  const two = frame({
    layers: [L('lyr-a'), FX('near', [TR(12)]), FX('far', [TR(40)])],
    layoutParams: lp({ [RIFT_KEY]: 1 }),
  });
  assert.equal(hash(two), hash(on), "the nearest tear above is the layer's rift");
}

// 5. the split's geometry (slice 2): boundaries are the band rows; a crossing divides, an
//    edge-touch does not; pieces are fold-invariant fractions of the mark's height.
{
  assert.deepEqual(tearBandBoundaries({ bands: 4 }, 700), [175, 350, 525]);
  assert.deepEqual(tearBandBoundaries({ bands: 2 }, 700), [350]);
  assert.deepEqual(tearBandBoundaries({ bands: 1 }, 700), [], 'one band has no boundary');
  assert.deepEqual(tearBandBoundaries(null, 700), []);
  const two = riftSplitPieces(350, 100, { bands: 4 }, 700);
  assert.equal(two.length, 2, 'a mark centred on a boundary divides in two');
  assert.ok(Math.abs(two[0].share - 0.5) < 1e-12 && Math.abs(two[1].share - 0.5) < 1e-12);
  assert.ok(Math.abs(two[0].offFrac + 0.25) < 1e-12 && Math.abs(two[1].offFrac - 0.25) < 1e-12);
  assert.equal(riftSplitPieces(100, 40, { bands: 4 }, 700), null, 'fully inside one band: no split');
  assert.equal(
    riftSplitPieces(300, 100, { bands: 4 }, 700),
    null,
    'a boundary at the extent\u2019s edge is not a crossing',
  );
  const four = riftSplitPieces(350, 400, { bands: 4 }, 700);
  assert.equal(four.length, 4, 'three crossings divide in four — the same law once per crossing');
  assert.ok(Math.abs(four.reduce((s, p) => s + p.share, 0) - 1) < 1e-12, 'shares sum to the whole mark');
  for (let j = 1; j < four.length; j++) assert.ok(four[j].offFrac > four[j - 1].offFrac, 'pieces run top to bottom');
  assert.equal(riftSplitPieces(350, 0, { bands: 4 }, 700), null, 'no height, no split');
  assert.equal(riftSplitPieces(350, 100, null, 700), null);
}

// 6. the split map + item expansion (slice 2): still marks never split; piece 0 keeps the key;
//    each piece takes its own band's shear; inputs are never mutated.
{
  const soa = {
    n: 3,
    x: new Float32Array([100, 400, 700]),
    y: new Float32Array([350, 100, 350]),
    scale: new Float32Array([1, 1, 1]),
    scaleY: new Float32Array([1, 0.4, 1]),
  };
  const TEAR4 = { bands: 4, amount: 12 }; // boundaries at 175 / 350 / 525 on H = 700
  const still = new Uint8Array([0, 0, 1]);
  const map = riftSplitMap(soa, TEAR4, H, still);
  assert.ok(map && map[0] && map[0].length === 2, 'the crossing mark splits');
  assert.equal(map[1], null, 'the mark inside one band does not');
  assert.equal(map[2], null, 'the pinned mark does not split');
  assert.equal(riftSplitMap(soa, TEAR4, H, new Uint8Array([1, 1, 1])), null, 'all pinned: no map at all');
  const item = { x: 100, y: 350, scale: 1, scaleY: 1, rotation: 0, alpha: 80, key: 'p0-asset', color: '#112233' };
  const byItem = new Map([[item, map[0]]]);
  const out = expandRiftSplits([item], byItem, TEAR4, W, H, 1);
  assert.equal(out.length, 2, 'two marks live on');
  assert.equal(out[0].key, 'p0-asset', 'piece 0 keeps the key');
  assert.equal(out[1].key, 'rift-p0-asset-1');
  assert.ok(Math.abs(out[0].scaleY + out[1].scaleY - 1) < 1e-12, 'the pieces tile the height');
  assert.ok(Math.abs(out[0].y - 325) < 1e-9 && Math.abs(out[1].y - 375) < 1e-9, 'piece centres on their parts');
  for (const p of out)
    assert.ok(Math.abs(p.x - (100 + riftShearAt(100, p.y, TEAR4, W, H))) < 1e-9, 'each piece sheared by its band');
  assert.equal(item.x, 100, 'the input item is never mutated');
  assert.equal(item.scaleY, 1);
  const plain = [{ ...item, key: 'p9-x' }];
  assert.equal(expandRiftSplits(plain, byItem, TEAR4, W, H, 1), plain, 'nothing claimed: the same array back');
  assert.equal(expandRiftSplits(plain, null, TEAR4, W, H, 1), plain);
}

console.log('riftShear selfcheck: ok');
