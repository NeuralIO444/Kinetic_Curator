// tileRoll.selfcheck.mjs — #2927: a double-click on a layout tile re-rolls the seed and that mode's dials, glides, and sticks.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { useStore } from './store.js';
import {
  LAYOUT_MODES,
  PARAM_SPEC,
  DEFAULT_LAYOUT_PARAMS,
  withLayoutLaw,
  isLiveSwarmMode,
} from '../data/layout-modes.js';
import { TILE_ROLL, rollTile } from './tileRoll.mjs';
import { isDoublePress, DOUBLE_PRESS_MS } from '../panels/build/te/doublePress.mjs';
import { computeGeometrySoA } from '../engine/placement.js';
import { createLiveResolver } from '../gl/liveResolve.mjs';
import { mkRng } from '../engine/prng.js';

const S = () => useStore.getState();
let checks = 0;
const ok = (m) => {
  checks++;
  console.log(`  ok ${m}`);
};
const plain = (v) => JSON.parse(JSON.stringify(v));

for (const { id } of LAYOUT_MODES) {
  const set = TILE_ROLL[id];
  assert.ok(set && Object.keys(set).length >= 2, `${id} rolls more than its count`);
  for (const [key, r] of Object.entries(set)) {
    const spec = PARAM_SPEC[key];
    assert.ok(spec && r.lo < r.hi && r.lo >= spec.min && r.hi <= spec.max, `${id}.${key} stays inside its dial`);
  }
}
ok('every layout mode has a roll set, inside the range of each dial');

for (const { id } of LAYOUT_MODES) {
  if (isLiveSwarmMode(id)) continue; // a flock is simulated, not sampled
  for (const end of [() => 0, () => 0.999999, mkRng(1), mkRng(2), mkRng(3)]) {
    const p = withLayoutLaw(rollTile(id, DEFAULT_LAYOUT_PARAMS, {}, end));
    const s = computeGeometrySoA({ ...p, seed: 2927, canvasW: 1000, canvasH: 700 });
    let on = 0;
    for (let k = 0; k < s.n; k++) {
      assert.ok(Number.isFinite(s.x[k] + s.y[k]), `${id}: a place is not a number`);
      if (s.x[k] >= 0 && s.x[k] <= 1000 && s.y[k] >= 0 && s.y[k] <= 700) on++;
    }
    assert.ok(on >= 40, `${id}: only ${on} marks on the stage at ${JSON.stringify(p)}`);
  }
}
ok('no roll lands somewhere empty or broken, at the ends of the ranges and between them');

const before = {
  seed: S().seed,
  params: plain(S().layoutParams),
  pal: S().paletteId,
  undo: S().historyUndoStack.length,
};
S().rerollStubMode('phyllotaxis');
assert.notEqual(S().seed, before.seed);
assert.equal(S().layoutParams.mode, 'phyllotaxis');
const changed = Object.keys(S().layoutParams).filter(
  (k) => JSON.stringify(S().layoutParams[k]) !== JSON.stringify(before.params[k]),
);
const mayChange = new Set([...Object.keys(TILE_ROLL.phyllotaxis), 'mode', 'layoutLaw', 'phylloDrift']); // #2931: a press sets PHYLLO drifting
assert.ok(changed.includes('phylloDivergence') && changed.every((k) => mayChange.has(k)), `changed: ${changed}`);
assert.equal(S().paletteId, before.pal);
assert.equal(S().voiceMix, null);
assert.equal(S().historyUndoStack.length, before.undo + 1);
const rolled = plain(S().layoutParams);
S().rerollStubMode('phyllotaxis');
assert.notDeepEqual(plain(S().layoutParams), rolled, 'each double-click is another variation');
S().undo();
S().undo();
assert.equal(S().seed, before.seed);
assert.deepEqual(plain(S().layoutParams), before.params);
ok('the roll sticks in the scene, touches only that mode, and undoes in one step');

S().loadStubMode('gaussian'); // the first click of the pair opens a MIX toward the mode
assert.ok(S().voiceMix);
S().rerollStubMode('gaussian');
assert.equal(S().voiceMix, null, 'the roll takes the place of the MIX');
assert.equal(S().layoutParams.mode, 'gaussian');
S().undo();
useStore.setState({ lockedParams: { count: true } });
for (let k = 0; k < 6; k++) S().rerollStubMode('grid');
assert.equal(S().layoutParams.count, before.params.count, 'a locked dial never moves');
useStore.setState({ lockedParams: { mode: true } });
const held = plain(S().layoutParams);
S().rerollStubMode('brush');
S().rerollStubMode('no-such-mode');
assert.deepEqual(plain(S().layoutParams), held, 'a locked mode refuses another tile');
useStore.setState({ lockedParams: {} });
ok('a double-click on another tile lands on it, and locks hold');

{
  const was = plain({ seed: S().seed, p: S().layoutParams, pal: S().paletteId, off: S().seedOffsets });
  const depth = S().historyUndoStack.length;
  S().varyLayout();
  const now = plain({ seed: S().seed, p: S().layoutParams, pal: S().paletteId, off: S().seedOffsets });
  assert.deepEqual(
    { ...now, off: was.off, p: { ...now.p, layoutLaw: was.p.layoutLaw } },
    was,
    'only the arrangement moves',
  );
  assert.notEqual(now.off.spatial, was.off.spatial);
  assert.equal(now.off.color, was.off.color);
  assert.equal(now.off.asset, was.off.asset);
  assert.equal(S().historyUndoStack.length, depth + 1);
  S().undo();
  assert.deepEqual(plain(S().seedOffsets), was.off);
}
for (const { id } of LAYOUT_MODES) {
  if (isLiveSwarmMode(id) || id === 'ca') continue; // a flock starts over from the new seed, and CA gets a new board
  const at = (n) =>
    computeGeometrySoA({
      ...withLayoutLaw({ ...DEFAULT_LAYOUT_PARAMS, mode: id, density: 100, jitter: 0 }),
      ...{ seed: 2927, canvasW: 1000, canvasH: 700 },
      seedOffsets: { spatial: n, color: 0, asset: 0, noise: n },
    });
  const deals = [0, 11, 22, 33, 44].map(at);
  const moved = deals.slice(1).map((d, k) => {
    let far = 0;
    for (let i = 0; i < d.n; i++) if (Math.hypot(d.x[i] - deals[k].x[i], d.y[i] - deals[k].y[i]) > 12) far++;
    return far / d.n;
  });
  assert.ok(moved.filter((m) => m > 0.25).length >= 3, `${id}: a press hardly moves it (${moved})`);
}
ok('a press on the lit tile gives every layout another arrangement and leaves the dials, colours and seed alone');

assert.ok(isDoublePress({ id: 'grid', at: 1000 }, { id: 'grid', at: 1000 + DOUBLE_PRESS_MS }));
assert.ok(!isDoublePress({ id: 'grid', at: 1000 }, { id: 'grid', at: 1001 + DOUBLE_PRESS_MS }));
assert.ok(
  !isDoublePress({ id: 'grid', at: 1000 }, { id: 'ca', at: 1010 }) && !isDoublePress(null, { id: 'grid', at: 5 }),
);
const tiles = readFileSync(new URL('../panels/layout/CompositionTiles.jsx', import.meta.url), 'utf8');
assert.match(tiles, /id === mode && !pendingId \? emit\(Events\.LAYOUT_VARY\)/, 'a press on the lit tile varies it');
assert.match(tiles, /onDouble=\{\(id\) => \(id === MORE_ID \? setMoreOpen/, 'MORE opens and closes on every press');
const matrix = readFileSync(new URL('../panels/build/te/TeaMatrix.jsx', import.meta.url), 'utf8');
assert.match(
  matrix,
  /onKeyDown=\{onDouble \? \(e\) => e\.repeat && e\.key === 'Enter' && e\.preventDefault\(\)/,
  'a held Enter deals once',
);
ok('two quick presses on one tile are a double, and MORE is exempt');

// The glide, through the real resolver: no mark jumps on the frame of the roll, and it eases in and out over the MIX time.
{
  const r = createLiveResolver({ motionLaw: 1 });
  const layer = { id: 'a', name: 'A', visible: true, layerBlendMode: 'normal', layerOpacity: 1 };
  const frame = (f, seed, layoutParams) => {
    const [e] = r.resolveLayers({
      ...{ layers: [layer], activeLayerId: 'a', layerSnapshots: {}, seed, layoutParams, caGrid: null },
      ...{ paletteId: 'hydra', paletteOverrides: null, userPalettes: [], customAssets: [], assetWeightOverrides: {} },
      ...{ enabledAssets: { geo_circle_01: true }, quality: 'balanced', lockedParams: {}, scaleMul: 1, alphaBoost: 0 },
      ...{ effectiveScale: [0.2, 0.3], effectiveAlpha: [80, 100], phraseWrapGen: 0, attractor: null },
      ...{ loopTimeMs: f * (1000 / 60), dtSec: 1 / 60, mixSeconds: 2, beatMs: 500 },
    });
    return new Map(e.items.map((it, i) => [it.key ?? i, { x: it.x, y: it.y }]));
  };
  const from = {
    ...plain(DEFAULT_LAYOUT_PARAMS),
    mode: 'fibonacci',
    count: 200,
    density: 100,
    lifeDrift: 0,
    layoutLaw: 1,
  };
  const to = { ...from, ...rollTile('phyllotaxis', from, { count: true }, mkRng(9)) };
  let was;
  for (let f = 0; f < 10; f++) was = frame(f, 5, from);
  const steps = [];
  for (let f = 10; f < 140; f++) {
    const now = frame(f, 6, to);
    const moves = [...now]
      .filter(([k]) => was.has(k))
      .map(([k, p]) => Math.hypot(p.x - was.get(k).x, p.y - was.get(k).y));
    steps.push(moves.reduce((a, b) => a + b, 0) / Math.max(1, moves.length));
    was = now;
  }
  r.dispose();
  const peak = Math.max(...steps);
  assert.ok(peak > 0.5, 'the marks travel');
  assert.ok(steps[0] < peak * 0.25 && steps[125] < peak * 0.25, `ease in and out: ${steps[0]}, ${peak}, ${steps[125]}`);
}
ok('the marks glide to the new picture, easing in and out');

// The same for a tap on the lit tile, in every layout, and an old scene whose single stream is re-rolled still snaps.
{
  const layer = { id: 'a', name: 'A', visible: true, layerBlendMode: 'normal', layerOpacity: 1 };
  const firstStep = (id, off, stamped = true) => {
    const r = createLiveResolver({ motionLaw: 1 });
    const plainParams = { ...DEFAULT_LAYOUT_PARAMS, mode: id, count: 120, density: 100, lifeDrift: 0 };
    const layoutParams = stamped ? withLayoutLaw(plainParams) : plainParams;
    const frame = (f, seedOffsets) => {
      const [e] = r.resolveLayers({
        ...{
          layers: [layer],
          activeLayerId: 'a',
          layerSnapshots: {},
          seed: 5,
          seedOffsets,
          layoutParams,
          caGrid: null,
        },
        ...{ paletteId: 'hydra', paletteOverrides: null, userPalettes: [], customAssets: [], assetWeightOverrides: {} },
        ...{
          enabledAssets: { geo_circle_01: true },
          quality: 'balanced',
          lockedParams: {},
          scaleMul: 1,
          alphaBoost: 0,
        },
        ...{ effectiveScale: [0.2, 0.3], effectiveAlpha: [80, 100], phraseWrapGen: 0, attractor: null },
        ...{ loopTimeMs: (f * 1000) / 60, dtSec: 1 / 60, mixSeconds: 2, beatMs: 500 },
      });
      return new Map(e.items.map((it, i) => [it.key ?? i, { x: it.x, y: it.y }]));
    };
    const zero = { spatial: 0, color: 0, asset: 0, noise: 0 };
    let was;
    for (let f = 0; f < 6; f++) was = frame(f, zero);
    const now = frame(6, { ...zero, ...off });
    r.dispose();
    const moves = [...now]
      .filter(([k]) => was.has(k))
      .map(([k, p]) => Math.hypot(p.x - was.get(k).x, p.y - was.get(k).y));
    return moves.reduce((a, b) => a + b, 0) / moves.length;
  };
  for (const { id } of LAYOUT_MODES) {
    const step = firstStep(id, { spatial: 777, noise: 777 });
    assert.ok(step < 20, `${id}: a tap moves the marks ${step.toFixed(0)} px in its first frame`);
  }
  assert.ok(firstStep('random', { spatial: 777 }, false) > 100, 'an old take replays its snap');
}
ok('a tap on the lit tile glides in every layout; an old single-stream re-roll still snaps');
console.log(`tileRoll.selfcheck: ${checks} checks passed`);
