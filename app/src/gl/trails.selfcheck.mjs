// node src/gl/trails.selfcheck.mjs
// teamLab TL4.2 (#2743) — TRAILS end to end: the resolver publishes lines, trailLines packs them, the GL pass draws them.
//   A  OFF: TRAILS 0 / absent is the legacy path — same frames, no `trails` key, no snapshot key
//   B  ON: moving citizens carry lines (head = the citizen), deterministic, a mid-take snapshot continues identically
//   C  the governor rung (trailsShed) holds nothing and releases
//   D  trailInstances: ink is the mark's CURRENT (post-wash) colour; a stroke break is not joined; layout; empty → null
//   E  GL: the lines draw BEHIND the marks, in ink, deterministic; absent payload = byte-identical to none (browser section)
import assert from 'node:assert';
import { createLiveResolver } from './liveResolve.mjs';
import { DEFAULT_LAYOUT_PARAMS, normalizeLayoutParams } from '../data/layout-modes.js';
import { trailInstances, TRAIL_FLOATS } from './trailLines.mjs';
import { trailsShed, buildSceneContract } from './sceneContract.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n += 1;
  console.log(`  ✓ ${name}`);
};
const okAsync = async (name, fn) => {
  await fn();
  n += 1;
  console.log(`  ✓ ${name}`);
};
const L = { id: 'lyr-a', name: 'a', visible: true, layerBlendMode: 'normal', layerOpacity: 1 };
const BEAT = 500;
const base = (beats, over = {}) => ({
  canvasW: 1000,
  canvasH: 700,
  layers: [L],
  activeLayerId: 'lyr-a',
  layerSnapshots: {},
  seed: 7,
  paletteId: 'bone',
  userPalettes: [],
  enabledAssets: { geo_circle_01: true, geo_square_01: true, org_blob_01: true },
  assetWeightOverrides: {},
  customAssets: [],
  lockedParams: {},
  scaleMul: 1,
  alphaBoost: 0,
  assetAttach: {},
  loopTimeMs: beats * BEAT,
  dtSec: 1 / 60,
  beatMs: BEAT,
  layoutParams: { ...DEFAULT_LAYOUT_PARAMS, mode: 'grid', count: 30, scale: [0.4, 0.8] },
  ...over,
});
const run = (r, from, to, over) => {
  let last;
  for (let b = from; b <= to; b += 0.25) last = r.resolveLayers(base(b, over))[0];
  return last;
};

ok('A: TRAILS off (0 or absent) is the legacy path — same frames, no `trails` key, no snapshot key', () => {
  const frames = (over) => {
    const r = createLiveResolver();
    const out = [];
    for (let b = 0; b <= 6; b += 0.5) out.push(JSON.stringify(r.resolveLayers(base(b, over))));
    return { out, snap: r.snapshotState() };
  };
  const none = frames({});
  const zero = frames({ trails: 0 });
  assert.deepEqual(zero.out, none.out, 'trails: 0 draws the same frames as no input');
  assert.ok(
    none.out.every((f) => JSON.parse(f).every((e) => !('trails' in e))),
    'no `trails` key on any layer entry',
  );
  assert.ok(!('trails' in none.snap) && !('trails' in zero.snap), 'no snapshot key');
  assert.equal(trailInstances(JSON.parse(none.out[3])), null, 'nothing to draw → null (no payload key)');
});

ok('B: moving citizens carry lines whose head is the citizen; deterministic; snapshot continues identically', () => {
  const on = { trails: 1 };
  const a = createLiveResolver();
  const last = run(a, 0, 6, on);
  assert.ok(Array.isArray(last.trails) && last.trails.length > 0, 'lines published');
  for (const line of last.trails.slice(0, 5)) {
    const it = last.items.find((i) => i.key === line.key);
    assert.ok(it, 'a line belongs to a shown citizen');
    assert.equal(line.pts[0].x, it.x);
    assert.equal(line.pts[0].y, it.y);
    assert.ok(line.pts.length >= 2);
  }
  assert.ok(last.trails.length <= 64, 'the citizen cap holds');
  const b = createLiveResolver();
  assert.equal(JSON.stringify(run(b, 0, 6, on).trails), JSON.stringify(last.trails), 'same inputs → same lines');
  // snapshot mid-take, restore into a fresh resolver, continue: identical lines
  const c = createLiveResolver();
  run(c, 0, 3, on);
  const snap = JSON.parse(JSON.stringify(c.snapshotState()));
  assert.ok(snap.trails, 'the optional key is present while lines stand');
  const d = createLiveResolver();
  d.restoreState(snap);
  assert.equal(JSON.stringify(run(d, 3.25, 6, on).trails), JSON.stringify(last.trails), 'restored → same continuation');
  // a snapshot with no trails key (every pre-TL4.2 take) restores empty
  const e = createLiveResolver();
  const s2 = { ...snap };
  delete s2.trails;
  e.restoreState(s2);
  assert.ok(!e.snapshotState().trails, 'absent key = nothing held');
});

ok(
  'B: a lower dial never leaves a longer line (the strict linger law is pinned in engine/trailStage.selfcheck)',
  () => {
    const len = (d) => {
      const r = createLiveResolver();
      const last = run(r, 0, 6, { trails: d, layoutParams: { ...base(0).layoutParams, kinemeDrift: 1 } });
      return Math.max(0, ...(last.trails || []).map((l) => l.pts.length));
    };
    assert.ok(len(1) >= 2, 'a drifting mark leaves a line at full dial');
    assert.ok(len(0.25) <= len(1), `${len(0.25)} <= ${len(1)}`);
  },
);

ok('C: the governor rung holds nothing, and releases', () => {
  assert.equal(trailsShed({ perfTier1: true, quality: 'performance' }), true);
  assert.equal(trailsShed({ perfTier1: false, quality: 'performance' }), false);
  assert.equal(trailsShed({ perfTier1: true, quality: 'balanced' }), false);
  const r = createLiveResolver();
  const shed = run(r, 0, 4, { trails: 1, trailsShed: true });
  assert.ok(!shed.trails, 'shed: no lines');
  const back = run(r, 4.25, 8, { trails: 1 });
  assert.ok(back.trails && back.trails.length > 0, 'released: lines return');
});

ok("D: trailInstances — ink is the mark's CURRENT colour; a stroke break is not joined; 11 floats a segment", () => {
  const pts = (brk2) => [
    { x: 100, y: 10, alpha: 0.6, width: 4, brk: false },
    { x: 90, y: 10, alpha: 0.4, width: 3, brk: false },
    { x: 80, y: 10, alpha: 0.2, width: 2, brk: brk2 },
    { x: 5, y: 5, alpha: 0.1, width: 1, brk: false },
  ];
  const mk = (color, brk2) => [
    { id: 'A', items: [{ key: 'k', color }], trails: [{ key: 'k', color: '#ff0000', pts: pts(brk2) }] },
  ];
  const joined = trailInstances(mk('#00ff00', false)).A;
  assert.equal(joined.count, 3);
  assert.equal(joined.data.length, 3 * TRAIL_FLOATS);
  assert.deepEqual(
    [...joined.data.slice(8, 11)],
    [0, 1, 0],
    "the washed (current) colour, not the stage's remembered one",
  );
  const brk = trailInstances(mk('#00ff00', true)).A;
  assert.equal(brk.count, 2, 'a sample that starts a stroke is not joined to the older one');
  const gone = trailInstances([{ id: 'A', items: [], trails: [{ key: 'k', color: '#ff0000', pts: pts(false) }] }]).A;
  assert.deepEqual([...gone.data.slice(8, 11)], [1, 0, 0], 'a citizen that left falls back to its last ink');
  assert.equal(trailInstances([{ id: 'A', items: [] }]), null);
  assert.equal(trailInstances(null), null);
});

ok('the dial: no default (absence = off, the scanography precedent); a set value is kept and clamped to 0..1', () => {
  assert.ok(
    !('trails' in DEFAULT_LAYOUT_PARAMS),
    'no DEFAULT_LAYOUT_PARAMS entry, so old links and epoch 1 decode as they did',
  );
  assert.ok(!('trails' in normalizeLayoutParams({ ...DEFAULT_LAYOUT_PARAMS })), 'absent stays absent');
  assert.equal(normalizeLayoutParams({ trails: 0.5 }).trails, 0.5);
  assert.equal(normalizeLayoutParams({ trails: 9 }).trails, 1);
  assert.equal(normalizeLayoutParams({ trails: -3 }).trails, 0);
});

// ─── E: GL (browser section) ───
let skipped = false;
try {
  const { renderViaGL, closeGlDriver } = await import('./parity/glDriver.mjs');
  const W = 400;
  const H = 280;
  const doc = { seed: 7, layers: [{ id: 'A', type: 'content' }] };
  const mark = {
    assetId: 'geo_square_01',
    x: 300,
    y: 140,
    scale: 1.2,
    rotation: 0,
    color: '#8a8f98',
    accent: '#8a8f98',
    alpha: 100,
    key: 'k',
    seedOffset: 0,
  };
  const resolved = [{ id: 'A', type: 'content', items: [mark] }];
  const contract = buildSceneContract({ doc, resolvedLayers: resolved, caps: null, accum: null });
  const line = (color) => ({
    key: 'k',
    color,
    pts: [
      { x: 300, y: 140, alpha: 0.9, width: 14, brk: false },
      { x: 220, y: 140, alpha: 0.6, width: 10, brk: false },
      { x: 140, y: 140, alpha: 0.3, width: 6, brk: false },
      { x: 60, y: 140, alpha: 0.1, width: 2, brk: false },
    ],
  });
  const withTrail = (color, items = [{ ...mark, color }]) =>
    trailInstances([{ id: 'A', items, trails: [line(color)] }]);
  // the harness canvas is 400x280 over the default 1000x700 scene: a scene point (sx, sy) lands at (0.4 sx, 0.4 sy)
  const px = (img, sx, sy) => pxAt(img, Math.round(sx * 0.4), Math.round(sy * 0.4));
  const pxAt = (img, x, y) => [...img.pixels.slice((y * W + x) * 4, (y * W + x) * 4 + 4)];
  const opts = { width: W, height: H, bg: '#101010' };
  const bare = await renderViaGL(contract, opts);
  const red = await renderViaGL(contract, { ...opts, trails: withTrail('#ff2020') });
  const blue = await renderViaGL(contract, { ...opts, trails: withTrail('#2040ff') });

  await okAsync("E: GL: the line draws, in the mark's ink, away from the mark", async () => {
    const a = px(bare, 180, 140);
    const r = px(red, 180, 140);
    const b = px(blue, 180, 140);
    assert.ok(r[0] > a[0] + 20, `red line lifts R (${a} → ${r})`);
    assert.ok(b[2] > a[2] + 20, `blue line lifts B (${a} → ${b})`);
    assert.ok(b[0] < r[0], 'the two inks differ');
    const off = px(red, 180, 40);
    assert.deepEqual(off, px(bare, 180, 40), 'far from the line nothing changes');
  });

  await okAsync(
    "E: GL: the line sits BEHIND the marks — the mark's centre is the same with or without it",
    async () => {
      assert.deepEqual(px(red, 300, 140), px(bare, 300, 140));
    },
  );

  await okAsync('E: GL: deterministic, and an absent payload is the frame without the pass', async () => {
    const again = await renderViaGL(contract, { ...opts, trails: withTrail('#ff2020') });
    assert.ok(Buffer.compare(again.pixels, red.pixels) === 0, 'same lines → same frame');
    const empty = await renderViaGL(contract, { ...opts, trails: null });
    assert.ok(Buffer.compare(empty.pixels, bare.pixels) === 0, 'no payload → byte-identical');
  });

  await closeGlDriver();
} catch (e) {
  if (/Executable doesn't exist/.test(String(e?.message || e))) {
    skipped = true;
    console.log('  [skip] browser section — no Playwright browser in this environment');
  } else throw e;
}

console.log(`trails.selfcheck: ok (${n} groups${skipped ? ', browser skipped' : ''})`);
