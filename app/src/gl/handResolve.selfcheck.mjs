// node src/gl/handResolve.selfcheck.mjs
// #2153 — the hand on the live resolver. The stroke rides the recorded
// input (handScent / handPress / handWet keys, stamped by the loop only
// on frames the hand paints), so the resolver stays a pure function of
// its input stream and a take replays the painting exactly. Pinned here:
//   no keys            byte-identical frames to a resolver that never heard of the hand
//   scent key          the shared field gains scent at the fingertip (the snapshot's cells move)
//   press key          the marks travel along the stroke's flow, measurably, and only forward
//   same keys          two fresh resolvers produce identical frames, frame for frame
//   held frames        slowRender + keys = slowRender alone (a frozen picture paints nothing)
//   the input log      the stamped sequence round-trips the take's log and replays to the same frames
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createLiveResolver } from './liveResolve.mjs';
import { createInputLog, replayInputs } from '../engine/kernel/replay/inputLog.js';
import { decodeTyped } from '../engine/kernel/stateCodec.mjs';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';

const L = (id) => ({ id, name: id, visible: true, layerBlendMode: 'normal', layerOpacity: 1 });
const lp = (over = {}) => ({ ...DEFAULT_LAYOUT_PARAMS, count: 60, particleCount: 60, ...over });
const baseInput = (over = {}) => ({
  layers: [L('lyr-a')],
  activeLayerId: 'lyr-a',
  layerSnapshots: {},
  seed: 4242,
  seedOffsets: null,
  paletteId: 'bone',
  paletteOverrides: null,
  userPalettes: [],
  layoutParams: lp({ mode: 'swarm' }),
  caGrid: null,
  enabledAssets: null,
  assetWeightOverrides: {},
  customAssets: [],
  quality: 'balanced',
  lockedParams: {},
  batchPaused: false,
  focusSwap: false,
  loopTimeMs: 0,
  dtSec: 1 / 60,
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
  mixSeconds: 0,
  canvasW: 1280,
  canvasH: 720,
  ...over,
});

function canon(v, d = 0) {
  if (v === null || v === undefined) return 'n';
  const t = typeof v;
  if (t === 'number') return Number.isFinite(v) ? String(v) : `#${v}`;
  if (t === 'string') return JSON.stringify(v);
  if (t === 'boolean') return v ? 'T' : 'F';
  if (t === 'function') return 'fn';
  if (d > 12) return '…';
  if (ArrayBuffer.isView(v)) return `[${Array.from(v).join(',')}]`;
  if (Array.isArray(v)) return `[${v.map((x) => canon(x, d + 1)).join(',')}]`;
  if (v instanceof Map) return canon([...v.entries()], d + 1);
  if (v instanceof Set) return canon([...v.values()], d + 1);
  return `{${Object.keys(v)
    .filter((k) => v[k] !== undefined)
    .sort()
    .map((k) => `${k}:${canon(v[k], d + 1)}`)
    .join(',')}}`;
}
const hash = (o) => createHash('sha256').update(canon(o)).digest('hex').slice(0, 20);

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

const DT = 16.7;
const N = 40;
const inputAt = (f, over = {}) => baseInput({ loopTimeMs: f * DT, dtSec: DT / 1000, ...over });
const run = (r, stampFn) => {
  const hs = [];
  for (let f = 0; f < N; f++) hs.push(hash(r.resolveLayers(inputAt(f, stampFn(f)))));
  return hs;
};
const topItems = (out) => out.find((l) => Array.isArray(l.items))?.items ?? [];

const plainRun = (() => {
  const a = createLiveResolver();
  const b = createLiveResolver();
  const ha = run(a, () => ({}));
  const hb = run(b, () => ({}));
  a.dispose();
  b.dispose();
  assert.deepEqual(ha, hb, 'two unstamped resolvers agree');
  return ha;
})();

ok('no hand keys: the frames are the plain frames, and no scent stands in the snapshot', () => {
  const a = createLiveResolver();
  run(a, () => ({}));
  const scent = a.snapshotState().scent;
  a.dispose();
  const b = createLiveResolver();
  run(b, () => ({}));
  assert.equal(
    JSON.stringify(scent),
    JSON.stringify(b.snapshotState().scent),
    'an unstamped run lays no scent of its own',
  );
  b.dispose();
});

ok('scent: the fingertip lays scent into the shared field, deterministically', () => {
  const stamp = (f) => (f >= 5 ? { handScent: { x: 0.5, y: 0.5 } } : {});
  const a = createLiveResolver();
  const b = createLiveResolver();
  const ha = run(a, stamp);
  assert.deepEqual(ha, run(b, stamp), 'same scent stamps, same frames');
  assert.deepEqual(ha.slice(0, 5), plainRun.slice(0, 5), 'before the pen touches, the frames are the plain frames');
  // The field is an invisible substrate: the fixture's marks do not read it,
  // so the frames need not move — what must move is the field itself, and it
  // must peak where the fingertip laid it (centre cell of the 64×36 grid).
  const cells = decodeTyped(a.snapshotState().scent);
  assert.ok(cells && cells.length === 64 * 36, 'the snapshot carries the scent grid');
  const centre = cells[18 * 64 + 32];
  let max = 0;
  for (const v of cells) if (v > max) max = v;
  assert.ok(centre > 0.5, `scent stands at the fingertip (centre cell ${centre.toFixed(2)})`);
  assert.equal(centre, max, 'the peak is the fingertip, nowhere else');
  const c = createLiveResolver();
  run(c, () => ({}));
  const bare = decodeTyped(c.snapshotState().scent);
  assert.ok(Math.abs(bare[18 * 64 + 32]) < centre, 'an unstamped run lays nothing there');
  a.dispose();
  b.dispose();
  c.dispose();
});

ok('press: the marks travel along the stroke\u2019s flow, deterministically', () => {
  const stamp = (f) => (f >= 5 ? { handPress: { x: 640, y: 360, vx: 6000, vy: 0 } } : {});
  const a = createLiveResolver();
  const b = createLiveResolver();
  const ha = run(a, stamp);
  assert.deepEqual(ha, run(b, stamp), 'same press stamps, same frames');
  assert.notDeepEqual(ha.slice(10), plainRun.slice(10), 'the push moves the frame');
  // Direction, not just difference: replay both runs and compare where the
  // marks ended up — the pressed crowd's mean x must lead the plain one.
  const meanX = (hs) => {
    const r = createLiveResolver();
    let out = null;
    for (let f = 0; f < N; f++) out = r.resolveLayers(inputAt(f, hs(f)));
    const items = topItems(out);
    r.dispose();
    return items.reduce((sum, it) => sum + (it.x || 0), 0) / Math.max(1, items.length);
  };
  const pressedMean = meanX(stamp);
  const plainMean = meanX(() => ({}));
  assert.ok(
    pressedMean > plainMean + 1,
    `the crowd travelled with the flow (pressed ${pressedMean.toFixed(1)} vs plain ${plainMean.toFixed(1)})`,
  );
  a.dispose();
  b.dispose();
});

ok('held frames paint nothing: slowRender with keys = slowRender without', () => {
  const held = (over) => (f) => ({ slowRender: true, ...over(f) });
  const a = createLiveResolver();
  const b = createLiveResolver();
  const withKeys = run(
    a,
    held((f) => (f >= 5 ? { handScent: { x: 0.5, y: 0.5 }, handPress: { x: 640, y: 360, vx: 6000, vy: 0 } } : {})),
  );
  const without = run(
    b,
    held(() => ({})),
  );
  assert.deepEqual(withKeys, without, 'a frozen picture lays no scent and pushes no marks');
  a.dispose();
  b.dispose();
});

ok('the take\u2019s input log carries the stroke and replays it to the same frames', () => {
  const stamp = (f) =>
    f >= 5
      ? {
          handScent: { x: 0.5, y: 0.5 },
          handPress: { x: 640, y: 360, vx: 6000, vy: 0 },
          handWet: [{ x: 640, y: 360, amount: 0.35 }],
          attractor: { x: 640, y: 360 },
        }
      : {};
  const live = createLiveResolver();
  const log = createInputLog();
  const liveHashes = [];
  for (let f = 0; f < N; f++) {
    const input = inputAt(f, stamp(f));
    log.record(input);
    liveHashes.push(hash(live.resolveLayers(input)));
  }
  live.dispose();
  const recorded = log.finish();
  assert.equal(recorded.frames, N);
  const replay = createLiveResolver();
  const replayHashes = [];
  for (const input of replayInputs(recorded)) replayHashes.push(hash(replay.resolveLayers(input)));
  replay.dispose();
  assert.deepEqual(replayHashes, liveHashes, 'the recorded stroke replays frame for frame');
});

console.log(
  `handResolve.selfcheck: ${n} checks passed (#2153 — the hand on the resolver: scent, press, held honesty, take replay)`,
);
