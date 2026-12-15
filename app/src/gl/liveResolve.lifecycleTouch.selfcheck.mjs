// node src/gl/liveResolve.lifecycleTouch.selfcheck.mjs
// teamLab TL3.3 (#2741) — a touch transforms a citizen THROUGH the resolver (no edit to the resolver: the stage does it).
//   A  a pen-down hand over a mark → it scatters, rests, regrows as ANOTHER kind (visible in the shown items)
//   B  replay: the same recorded hand reproduces the same frames; a mid-flight snapshot restores to the same frames
//   C  LIFECYCLE off is unaffected by a stray hand; the snapshot has no lifecycle key
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { createLiveResolver } from './liveResolve.mjs';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';

let n = 0;
const ok = (name, fn) => {
  fn();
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
  layoutParams: {
    ...DEFAULT_LAYOUT_PARAMS,
    mode: 'grid',
    count: 30,
    scale: [0.4, 0.8],
    kinemeBreath: 0,
    kinemePulse: 0,
    kinemeDrift: 0,
  },
  ...over,
});
const items = (r, b, over) => r.resolveLayers(base(b, over))[0].items;

/** the mark the hand lands on: found from the first frame, then touched on beat 1 */
const script = (resolver, on, handFor) => {
  const frames = [];
  const first = items(resolver, 0, on ? { lifecycle: true } : {});
  const target = first[3];
  for (let b = 0; b <= 14; b += 0.5) {
    const over = on ? { lifecycle: true } : {};
    if (handFor(b)) over.lifecycleHand = { x: target.x, y: target.y };
    frames.push(JSON.stringify(items(resolver, b, over)));
  }
  return { frames, target };
};
const touchOnBeat1 = (b) => b === 1;

ok('A: a touched mark regrows as another kind, and stays that kind', () => {
  const r = createLiveResolver();
  const { target } = script(r, true, touchOnBeat1);
  const after = items(r, 14.5, { lifecycle: true }).find((i) => i.key === target.key);
  assert.ok(after, 'the mark stands again');
  assert.notEqual(after.assetId, target.assetId, 'it became another kind');
  assert.equal(after.x, target.x);
  const calm = createLiveResolver();
  script(calm, true, () => false);
  assert.equal(
    items(calm, 14.5, { lifecycle: true }).find((i) => i.key === target.key).assetId,
    target.assetId,
    'no touch, no change',
  );
});

ok('B: replay is identical, and a mid-regrow snapshot restores to the same frames', () => {
  const a = script(createLiveResolver(), true, touchOnBeat1).frames;
  assert.deepEqual(a, script(createLiveResolver(), true, touchOnBeat1).frames);
  const r1 = createLiveResolver();
  const target = items(r1, 0, { lifecycle: true })[3];
  let snap = null;
  const tail = [];
  for (let b = 0.5; b <= 14; b += 0.5) {
    const over = { lifecycle: true, ...(b === 1 ? { lifecycleHand: { x: target.x, y: target.y } } : {}) };
    const out = JSON.stringify(items(r1, b, over));
    if (b > 8) tail.push(out);
    if (b === 8) snap = JSON.parse(JSON.stringify(r1.snapshotState()));
  }
  const r2 = createLiveResolver();
  r2.restoreState(snap);
  const again = [];
  for (let b = 8.5; b <= 14; b += 0.5) again.push(JSON.stringify(items(r2, b, { lifecycle: true })));
  assert.deepEqual(again, tail);
});

ok('C: off is unaffected by a stray hand and carries no lifecycle snapshot key', () => {
  const off = script(createLiveResolver(), false, () => false).frames;
  const r = createLiveResolver();
  const withHand = script(r, false, touchOnBeat1).frames;
  assert.deepEqual(off, withHand);
  assert.equal('lifecycle' in r.snapshotState(), false);
});

ok(
  'D: only HOLD (lockedParams.fieldForm over a standing poem) exempts; any other lock exempts nobody (no invented locks)',
  () => {
    const kindAfter = (over) => {
      const r = createLiveResolver();
      const target = items(r, 0, { lifecycle: true, ...over })[3];
      for (let b = 0.5; b <= 14; b += 0.5)
        items(r, b, { lifecycle: true, ...over, ...(b === 1 ? { lifecycleHand: { x: target.x, y: target.y } } : {}) });
      return [target.assetId, items(r, 14.5, { lifecycle: true, ...over }).find((i) => i.key === target.key).assetId];
    };
    for (const over of [
      { lockedParams: { count: true, scale: true, jitter: true } },
      { lockedParams: { fieldForm: true } },
    ]) {
      const [was, now] = kindAfter(over);
      assert.notEqual(
        now,
        was,
        `not exempt: ${JSON.stringify(over)} (HOLD without a standing poem form is not a hold)`,
      );
    }
    const src = readFileSync(new URL('./liveResolve.mjs', import.meta.url), 'utf8');
    assert.ok(
      /lockedLayers:[\s\S]{0,700}locks\?\.fieldForm && !!lp\?\.fieldForm/.test(src),
      'the resolver feeds lockedLayers from fieldForm AND a standing poem form',
    );
  },
);

ok('E: the pointer press is stamped as the same lifecycleHand (the hand wins when both are down)', () => {
  const loop = readFileSync(new URL('./liveLoop.mjs', import.meta.url), 'utf8');
  assert.ok(/s\.lifecycle === true && handPen \? \{ lifecycleHand: \{ x: handX, y: handY \} \}/.test(loop));
  assert.ok(
    /s\.lifecycle === true && !handPen && pressPoint\s*\? \{ lifecycleHand: \{ x: pressPoint\.x, y: pressPoint\.y \} \}/.test(
      loop,
    ),
  );
  assert.ok(/viewRef\.current\?\.press\?\.current/.test(loop));
  const hook = readFileSync(new URL('../hooks/useCanvasViewport.js', import.meta.url), 'utf8');
  assert.ok(
    /pressRef\.current = attractorPoint\(/.test(hook) && /pressRef\.current = null/.test(hook),
    'set on press, cleared on lift',
  );
  const panel = readFileSync(new URL('../panels/CanvasPanel.jsx', import.meta.url), 'utf8');
  assert.ok(panel.includes('viewRef.current.press = viewport.pressRef'));
});

console.log(`liveResolve.lifecycleTouch selfcheck: ${n} passed`);
