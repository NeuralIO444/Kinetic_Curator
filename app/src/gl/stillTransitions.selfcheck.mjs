// stillTransitions.selfcheck.mjs — a transition under way survives the test still's clock rewind (#2950, #2957).
//
// __kcStill starts the loop clock at 0 again. A palette dissolve, a WASH or INJECT tint and an item morph are stamped on
// that clock; one that began at 4 s then read as four seconds before its own start, showed the outgoing picture, and never
// finished however many stills ran. Which is why stillBakeWait failed only on slow runners: there the paused present saw
// the new palette first, on the old clock, and the field stayed on the boot palette's black for all four rounds.
//
//   A tints     WASH and INJECT begin again at the rewound clock's 0, and finish.
//   B morph     the item morph and a cast's ease do too, on the real code.
//   C repeat    a transition that began at 0 is not moved: the same still twice is the same picture (castRestartStability).
//   D settle    a start far in the past lands a transition on the next frame, and a rewind leaves it there.
//   E wiring    the still stamps all four again before it rewinds; the settle hook uses the same road.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createLiveResolver } from './liveResolve.mjs';
import { createTintInject } from './tintInject.mjs';
import { createTintWash, paletteIdentity } from './tintWash.mjs';
import { castEaseRestamp, castEaseStep } from '../engine/castLive.js';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const CLOCK = 4000; // where the session's clock stands when the transition begins
const rewind = (startMs) => Math.min(startMs, 0); // what __kcStill does to every start (E)
const settle = () => -3600000; // what __kcSettle does

const tints = [
  ['WASH', createTintWash, (e) => e.washing],
  ['INJECT', createTintInject, (e) => e.injecting],
];
const lastResolved = [{ id: 'A', isFx: false, items: [{ x: 500, y: 350, color: '#111111', accent: '#222222' }] }];
const tint = (mode, id, now) => ({
  identity: paletteIdentity(id, null, null),
  mode,
  mixSeconds: 2,
  now,
  seed: 7,
  bg: '#333333',
  lastResolved,
});

ok('A a tint begins again at 0 and finishes', () => {
  for (const [mode, create, running] of tints) {
    const m = create();
    m.restamp(rewind); // nothing under way: nothing to stamp
    m.update(tint(mode, 'p1', 0));
    m.update(tint(mode, 'p2', CLOCK));
    const before = m.update(tint(mode, 'p2', CLOCK + 600));
    assert.ok(running(before) && before.t > 0, `${mode} is under way`);
    m.restamp(rewind);
    assert.equal(m.update(tint(mode, 'p2', 600)).t, before.t, `${mode} runs as it did, from 0`);
    assert.ok(!running(m.update(tint(mode, 'p2', 60000))), `${mode} finishes`);
  }
});

const POOLS = [{ geo_circle_01: true }, { geo_square_01: true }];
const input = (pool, loopTimeMs) => ({
  layers: [{ id: 'a', name: 'A', visible: true, layerBlendMode: 'normal', layerOpacity: 1 }],
  activeLayerId: 'a',
  layerSnapshots: {},
  seed: 2957,
  paletteId: 'neon-brood',
  paletteOverrides: null,
  userPalettes: [],
  layoutParams: { ...DEFAULT_LAYOUT_PARAMS, mode: 'grid', count: 24 },
  caGrid: null,
  enabledAssets: POOLS[pool],
  assetWeightOverrides: {},
  customAssets: [],
  quality: 'balanced',
  lockedParams: {},
  loopTimeMs,
  dtSec: 1 / 60,
  scaleMul: 1,
  alphaBoost: 0,
  effectiveScale: [0.5, 1],
  effectiveAlpha: [50, 100],
  phraseWrapGen: 0,
  attractor: null,
  mixSeconds: 2,
  beatMs: 500,
});
/** A resolver halfway through the morph from circles to squares, begun at CLOCK. */
const midMorph = () => {
  const r = createLiveResolver({ garden: 0 });
  r.resolveLayers(input(0, CLOCK - 16));
  r.resolveLayers(input(1, CLOCK));
  return r;
};
const moving = (r) => Object.keys(r.snapshotState().morphState).length;

const startOf = (r) => r.snapshotState().morphState.a.startMs;

ok('B the item morph begins again at 0 and finishes', () => {
  const r = midMorph();
  r.resolveLayers(input(1, CLOCK + 1000));
  assert.equal(moving(r), 1, 'a morph is under way');
  r.restamp(rewind);
  assert.equal(startOf(r), 0);
  r.resolveLayers(input(1, 1900));
  assert.equal(moving(r), 1, 'not cut short');
  r.resolveLayers(input(1, 2100));
  assert.equal(moving(r), 0, 'two seconds in all');
  // the defect: rewound with the old start, the same frames leave it standing
  const stuck = midMorph();
  stuck.resolveLayers(input(1, CLOCK + 1000));
  stuck.resolveLayers(input(1, 2100));
  assert.equal(moving(stuck), 1);
});

ok('B2 so does a cast the QUEEN is re-dealing', () => {
  const cast = (x) => ({ heroes: [], zones: [{ x, y: 0, r: 1 }] });
  const ez = {};
  const step = (x, sig, epoch, nowMs) =>
    castEaseStep(ez, cast(x), { sig, recast: { epoch, beatMs: 500 }, nowMs }).zones[0].x;
  castEaseRestamp(undefined, rewind); // a layer with no ease yet
  step(0, 'one', 0, 0);
  step(100, 'two', 1, CLOCK);
  const before = step(100, 'two', 1, CLOCK + 250);
  assert.ok(before > 0 && before < 100, `easing (${before})`);
  castEaseRestamp(ez, rewind);
  assert.equal(step(100, 'two', 1, 250), before);
  assert.equal(step(100, 'two', 1, 500), 100, 'one beat in all');
  const src = readFileSync(new URL('./liveResolve.mjs', import.meta.url), 'utf8');
  assert.ok(src.includes('castEaseRestamp(cache.castEase, at);'), 'the resolver stamps every layer\u2019s');
});

ok('C a morph that began at 0 is left alone: the same still again is the same picture', () => {
  const r = createLiveResolver({ garden: 0 });
  r.resolveLayers(input(0, 3000));
  const still = () => {
    r.restamp(rewind);
    let last = null;
    for (const t of [0, 200, 400]) last = r.resolveLayers(input(1, t));
    return last[0].items.map((it) => [it.x, it.y, it.scale, it.alpha]);
  };
  const first = still();
  assert.equal(startOf(r), 0);
  assert.deepEqual(still(), first);
});

ok('D a settled morph lands on the next frame, across a rewind too', () => {
  const r = midMorph();
  r.restamp(settle);
  r.restamp(rewind);
  r.resolveLayers(input(1, 0));
  assert.equal(moving(r), 0);
});

ok('E the still stamps every transition again before it rewinds, and the settle hook shares the road', () => {
  const src = readFileSync(new URL('./liveLoop.mjs', import.meta.url), 'utf8');
  assert.ok(src.includes('for (const moving of [paletteMix, tintWash, tintInject, resolver]) moving.restamp(at);'));
  assert.match(src, /restampTransitions\(\(startMs\) => Math\.min\(startMs, 0\)\);\s+loopTimeMs = 0;/);
  assert.ok(src.includes('window.__kcSettle = () => restampTransitions(() => -3600000);'));
});

ok('F the still drops the slit-scan ring as it drops the ACCUM trails, and the loop lets go of it', () => {
  const src = readFileSync(new URL('./liveLoop.mjs', import.meta.url), 'utf8');
  const hook = src.slice(src.indexOf('window.__kcStill = '), src.indexOf('stillRun = { left: frames'));
  assert.match(hook, /live\.dropAccum\(\)/);
  assert.match(hook, /live\.dropScanography\(\);\s+scanoObj = null;\s+scanoActive = false;/);
});

console.log(`stillTransitions.selfcheck: ${n} checks passed`);
