// interlock.selfcheck.mjs — FIT (#3023): neighbours that were strangers find each other.
//   A meet     overlaps come apart and small gaps close, on SCATTER and GRID; nobody goes far, and of two the big one moves less
//   B dial     0 is the layout as it was; half is halfway; the cached places come back; a new deal is solved anew
//   C pinned   a mark the artist holds still does not move, turn or grow
//   D quiet    marks that have met sway less, on the drivers' channels and on finished items; at 0 nothing is held
//   E dial road BUILD, the registry and the resolver know it, and a document without it carries nothing
import assert from 'node:assert/strict';
import { ASSETS } from '../data/assets/index.js';
import { DEFAULT_LAYOUT_PARAMS, normalizeLayoutParams, PARAM_SPEC, POLES_KEYS } from '../data/layout-modes.js';
import { WEIGHTED_DIALS } from '../gl/dialWeight.mjs';
import { buildPlacements } from './buildPlacements.js';
import { applyFit, canFit, fitHome, fitScore, holdFit, holdFitItems, solveFit } from './interlock.mjs';

let n = 0;
const ok = (name) => {
  n++;
  console.log(`  [ok] ${name}`);
};
const [W, H] = [1000, 700];
const pool = ASSETS.filter((a) => ['geo_square_01', 'geo_circle_01', 'geo_hex_01'].includes(a.id));
const build = (mode, over = {}, args = {}) =>
  buildPlacements({
    layoutParams: {
      ...DEFAULT_LAYOUT_PARAMS,
      layoutLaw: 1,
      mode,
      count: 100,
      scale: [0.4, 1.3],
      rotate: [-180, 180],
      ...over,
    },
    seed: 5,
    activeAssets: pool,
    palette: { swatches: ['#112233', '#ff2d6f'] },
    canvasW: W,
    canvasH: H,
    ...args,
  }).items;
const radii = (items) => Float64Array.from(items, (i) => 45 * i.scale);
const asSoa = (items) => ({
  n: items.length,
  x: Float64Array.from(items, (i) => i.x),
  y: Float64Array.from(items, (i) => i.y),
  scale: Float64Array.from(items, (i) => i.scale),
  scaleY: Float64Array.from(items, (i) => i.scaleY),
  rotation: Float64Array.from(items, (i) => i.rotation),
});
const byKey = (items) => new Map(items.map((i) => [i.key, i]));
/** The share of marks that lie on a neighbour by more than an eighth of the smaller one. */
const onTop = (items) => {
  const r = radii(items);
  const deep = items.filter((a, i) =>
    items.some((b, j) => i !== j && r[i] + r[j] - Math.hypot(a.x - b.x, a.y - b.y) > 0.25 * Math.min(r[i], r[j])),
  );
  return deep.length / items.length;
};
const score = (items) => fitScore({ ...asSoa(items), r: radii(items) });

// ── A ──
for (const mode of ['random', 'grid']) {
  const [off, on] = [build(mode), build(mode, { interlock: 1 })];
  assert.ok(score(on) > 0.8 && score(on) > score(off) + 0.3, `${mode} meets: ${score(off)} -> ${score(on)}`);
  assert.ok(onTop(off) > 0.4 && onTop(on) < 0.15, `${mode} comes apart: ${onTop(off)} -> ${onTop(on)}`);
  const was = byKey(off);
  const went = on.map((i) => Math.hypot(i.x - was.get(i.key).x, i.y - was.get(i.key).y));
  assert.ok(Math.max(...went) <= 0.075 * H + 1e-3, `${mode} keeps its form`);
}
{
  const gap = solveFit({ x: [100, 200], y: [300, 300], scale: [1, 1], rotation: [0, 0], n: 2, h: H });
  assert.ok(gap.dx[0] > 0 && gap.dx[1] < 0, 'a small gap closes from both sides');
  const uneven = solveFit({ x: [100, 150], y: [300, 300], scale: [1.4, 0.6], rotation: [0, 0], n: 2, h: H });
  assert.ok(
    uneven.dx[0] < 0 && uneven.dx[1] > 3 * -uneven.dx[0],
    'of two that lie on each other the big one moves less',
  );
  const far = solveFit({ x: [100, 600], y: [300, 300], scale: [1, 1], rotation: [0, 0], n: 2, h: H });
  assert.ok(!far.dx.some(Boolean) && far.size.every((s) => s === 1), 'what is far away stays far away');
}
ok('A overlaps come apart, gaps close, and the layout keeps its form');

// ── B ──
{
  assert.deepEqual(build('grid', { interlock: 0 }), build('grid'));
  const [a, half, b] = [build('random'), build('random', { interlock: 0.5 }), build('random', { interlock: 1 })];
  const [p, q] = [byKey(a), byKey(b)];
  for (const i of half) assert.ok(Math.abs(i.x - (p.get(i.key).x + q.get(i.key).x) / 2) < 1e-2, 'half is halfway');
  const cache = {};
  const on = build('random', { interlock: 1 }, { cache }).map((i) => ({ ...i }));
  assert.deepEqual(
    build('random', { interlock: 1 }, { cache }).map((i) => i.x),
    on.map((i) => i.x),
    'the same frame twice',
  );
  assert.deepEqual(
    build('random', {}, { cache }).map((i) => i.x),
    a.map((i) => i.x),
    'and the cached places are whole',
  );
  assert.equal(cache.fitted, 0);
  build('random', {}, { cache, seed: 9 }); // dealt again while the dial is at 0
  assert.deepEqual(
    build('random', { interlock: 1 }, { cache, seed: 9 }).map((i) => i.x),
    build('random', { interlock: 1 }, { seed: 9 }).map((i) => i.x),
    'the fit of an older deal is never laid over a new one',
  );
  // only SCALE Y moves, on the road the stage takes (it always passes both ranges)
  const live = (y, c) =>
    build('random', { interlock: 1, scale: { x: [0.4, 0.8], y } }, { cache: c, scale: [0.4, 0.8], scaleY: y });
  const shared = {};
  live([0.4, 0.8], shared);
  assert.deepEqual(
    live([1.6, 2.4], shared).map((i) => i.x),
    live([1.6, 2.4], {}).map((i) => i.x),
    'SCALE Y alone is another fit',
  );
}
ok('B the dial goes from the layout as it was to the fit, and back');

// ── C ──
{
  const soa = asSoa(build('random'));
  const pinned = new Uint8Array(soa.n);
  pinned[3] = pinned[8] = 1;
  const fit = solveFit({ ...soa, h: H, pinned });
  for (const k of [3, 8]) assert.deepEqual([fit.dx[k], fit.dy[k], fit.size[k], fit.turn[k]], [0, 0, 1, 0]);
  // another pool binds the marks anew: the ones that are held now are the ones that stay
  const kineme = () => ({ stillAssets: new Set(['geo_hex_01']) });
  const cache = {};
  build('random', { interlock: 1 }, { cache, kineme: kineme() });
  const other = { activeAssets: [ASSETS.find((a) => a.id === 'geo_tri_01'), ...pool].reverse() };
  assert.deepEqual(
    build('random', { interlock: 1 }, { cache, kineme: kineme(), ...other }).map((i) => i.x),
    build('random', { interlock: 1 }, { cache: {}, kineme: kineme(), ...other }).map((i) => i.x),
  );
  // a crowded stage gets fewer rounds, and the same ones every time
  const crowd = asSoa(build('random', { count: 600, scale: [2, 3] }));
  const packed = solveFit({ ...crowd, h: H });
  assert.ok(packed.dx.every(Number.isFinite) && packed.size.every((v) => v >= 0.78 - 1e-6));
  assert.deepEqual(solveFit({ ...crowd, h: H }), packed);
}
ok('C a pinned mark stays as it is');

// ── D ──
{
  const soa = asSoa(build('grid'));
  const home = fitHome(soa);
  const sway = () => {
    for (let k = 0; k < soa.n; k++) soa.x[k] = home[0][k] + 20;
  };
  sway();
  holdFit(soa, home, 0);
  assert.equal(soa.x[4], home[0][4] + 20);
  holdFit(soa, home, 1);
  assert.ok(Math.abs(soa.x[4] - home[0][4] - 4) < 1e-6, 'a fifth of the sway is left');
  const placed = [
    { x: 10, y: 10, scale: 1 },
    { x: 50, y: 10, scale: 1 },
  ];
  const posed = [{ x: 30, y: 10, scale: 1.5, rotation: 7 }, placed[1]];
  const held = holdFitItems(placed, posed, 1);
  assert.ok(Math.abs(held[0].x - 14) < 1e-9 && Math.abs(held[0].scale - 1.1) < 1e-9 && held[0].rotation === 7);
  assert.equal(held[1], placed[1]);
  assert.equal(holdFitItems(placed, posed, 0), posed, 'at 0 the very same list');
  assert.equal(holdFitItems(placed, posed, undefined), posed);
  const fit = solveFit({ ...soa, h: H });
  const [x, scale] = [soa.x.slice(), soa.scale.slice()];
  applyFit(soa, fit, 1)();
  assert.deepEqual(soa.x, x);
  assert.notDeepEqual(soa.scale, scale); // sizes and angles are dealt again each frame, places are not
}
ok('D marks that have met sway less');

// ── E ──
assert.ok(WEIGHTED_DIALS.includes('interlock') && POLES_KEYS.includes('interlock') && PARAM_SPEC.interlock);
assert.ok(!('interlock' in DEFAULT_LAYOUT_PARAMS) && !('interlock' in normalizeLayoutParams({})));
assert.equal(normalizeLayoutParams({ interlock: 7 }).interlock, 1);
for (const mode of ['swarm', 'totem', 'fill']) assert.ok(!canFit(mode));
assert.deepEqual(build('fill', { interlock: 1 }), build('fill'));
ok('E the dial is known, and absent it is nothing');

console.log(`interlock selfcheck: ${n}/5 groups passed`);
