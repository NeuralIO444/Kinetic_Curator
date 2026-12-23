// effectSwap.selfcheck.mjs — #2707: a KINETIC tap may swap one effect for another this taste scores clearly higher.
//   node src/state/effectSwap.selfcheck.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { useStore } from './store.js';
import {
  SWAP_EVERY_BARS,
  SWAP_HANDS_OFF_BARS,
  SWAP_MARGIN,
  createSwapLedger,
  crossSeconds,
  swapLedger,
  swapPass,
  swapWords,
  withSwap,
} from './effectSwap.mjs';
import { FX_MENU_KINDS, defaultFxParams } from '../fx/fxFilters.js';
import { rollFxParams } from '../fx/rollSafety.js';
import { makeMlxCurator, treeFeatureNames, XGB_HEAD_KIND, scoreLayout } from '../curator/tasteHead.js';
import { importTaste } from '../curator/tasteStore.js';
import { loisActivity } from '../curator/loisActivity.js';
import { observeClock, resetClock } from '../composition/clockLive.js';
import { createLayerEase, EASE_SEC } from '../gl/layerEase.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n += 1;
  console.log(`  [ok] ${name}`);
};
const S = () => useStore.getState();
const src = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');

const head = (num) => ({ terms: {}, num, bias: 0, fidelity: 1 });
const taste = (num) => ({ kind: 'kc-taste', version: 1, name: 'swap test', featuresVersion: 5, head: head(num) });
const curatorOf = (num) => makeMlxCurator({ head: head(num) });
const marks = {
  id: 'kc0',
  name: 'KC-1',
  type: 'content',
  visible: true,
  layerBlendMode: 'normal',
  layerOpacity: 1,
  patch: { mode: 'off', to: null, strength: 0.16 },
};
const track = (kinds, over) => ({
  id: 'fx1',
  name: 'FX 1',
  type: 'fx',
  visible: true,
  layerBlendMode: 'normal',
  layerOpacity: 0.6,
  effects: kinds.map((kind) => ({ kind, params: defaultFxParams(kind) })),
  ...over,
});
const kindsOf = (layers) => layers.find((l) => l.id === 'fx1').effects.map((e) => e.kind);
const pass = (num, layers, isTheirs) =>
  swapPass({ layers, layoutParams: {}, scene: {}, curator: curatorOf(num), isTheirs });

// ── the pass ───────────────────────────────────────────────────────────────────────────────────────────────────────
ok('a taste that likes bloom over tear swaps tear for bloom, and the track keeps its opacity', () => {
  const layers = [marks, track(['tear', 'grain'])];
  const r = pass({ fx_bloom: 2, fx_tear: -1 }, layers);
  assert.deepEqual(r.swap, { layerId: 'fx1', from: 'tear', to: 'bloom' });
  assert.deepEqual(kindsOf(r.layers).sort(), ['bloom', 'grain']);
  const after = r.layers[1];
  assert.equal(after.layerOpacity, 0.6);
  assert.deepEqual(after.effects.find((e) => e.kind === 'bloom').params, rollFxParams('bloom'));
  assert.deepEqual(kindsOf(layers), ['tear', 'grain'], 'the stage it read is not touched');
  assert.equal(r.layers[0], marks);
});

ok('it never brings INVERT, and never takes one away', () => {
  assert.equal(pass({ fx_invert: 9 }, [marks, track(['tear'])]), null);
  assert.equal(pass({ fx_invert: -9, fx_bloom: 9 }, [marks, track(['invert'])]), null);
});

ok('only when it is clearly better', () => {
  const stage = [marks, track(['tear'])];
  assert.equal(pass({ fx_bloom: 1, fx_tear: 1 }, stage), null, 'a tie');
  assert.equal(pass({ fx_bloom: SWAP_MARGIN * 0.9 }, stage), null, 'a near tie');
  assert.ok(pass({ fx_bloom: SWAP_MARGIN * 1.1 }, stage));
});

ok('nothing is added: no effects, a hidden track, or one already standing on another track', () => {
  const liked = { fx_bloom: 3 };
  assert.equal(pass(liked, [marks]), null);
  assert.equal(pass(liked, [marks, track([])]), null);
  assert.equal(pass(liked, [marks, track(['tear'], { visible: false })]), null);
  assert.equal(pass(liked, [marks, track(['tear']), track(['bloom'], { id: 'fx2' })]), null);
});

ok('asleep with no taste, or a taste that never learned effects; a tree head counts by what it reads', () => {
  const stage = [marks, track(['tear'])];
  const at = (curator) => swapPass({ layers: stage, layoutParams: {}, scene: {}, curator });
  assert.equal(at(null), null);
  assert.equal(at({ name: 'persona', pick: () => 0 }), null);
  assert.equal(pass({ count: 3 }, stage), null);
  const features = treeFeatureNames();
  const tree = (f) => ({
    kind: XGB_HEAD_KIND,
    features,
    baseScore: 0,
    fidelity: 1,
    trees: [{ f: features.indexOf(f), op: '<', v: 0.5, y: { leaf: -1 }, n: { leaf: 1 } }],
  });
  assert.equal(at(makeMlxCurator({ head: tree('num.count') })), null);
  assert.equal(at(makeMlxCurator({ head: tree('num.fx_bloom') })).swap.to, 'bloom');
  // both heads answer in the same measure, the odds of a keep
  const t = tree('num.fx_bloom');
  const s = scoreLayout(t, {}, stage);
  assert.ok(Math.abs(makeMlxCurator({ head: t }).score({}, stage) - Math.log(s / (1 - s))) < 1e-9);
});

ok('bloom stands before halo, wherever the swap put it', () => {
  const next = withSwap([track(['halo', 'tear'])], { layerId: 'fx1', from: 'tear', to: 'bloom' });
  const k = kindsOf(next);
  assert.ok(k.indexOf('bloom') < k.indexOf('halo'), k.join(' '));
});

ok("the artist's effect is off limits", () => {
  const liked = { fx_bloom: 3 };
  const stage = [marks, track(['tear', 'grain'])];
  assert.equal(
    pass(liked, stage, () => true),
    null,
  );
  assert.equal(pass({ ...liked, fx_tear: -5 }, stage, (_id, k) => k === 'tear').swap.from, 'grain');
});

// ── the two clocks ─────────────────────────────────────────────────────────────────────────────────────────────────
ok('one swap in 4 bars, 32 bars after a hand, and a clock that starts over counts from there', () => {
  const l = createSwapLedger();
  assert.equal(l.read(10).open, true);
  l.swapped({ layerId: 'fx1', from: 'tear', to: 'bloom' }, 10);
  assert.equal(l.read(10 + SWAP_EVERY_BARS - 1).open, false);
  assert.equal(l.read(10 + SWAP_EVERY_BARS).open, true);
  l.hand('fx1', 'bloom', 20);
  assert.equal(l.read(20 + SWAP_HANDS_OFF_BARS - 1).isTheirs('fx1', 'bloom'), true);
  assert.equal(l.read(20 + SWAP_HANDS_OFF_BARS).isTheirs('fx1', 'bloom'), false);
  const m = createSwapLedger();
  m.hand('fx1', 'tear', 500);
  m.swapped({ layerId: 'fx1', from: 'grain', to: 'bloom' }, 500);
  assert.equal(m.read(0).open, false);
  assert.equal(m.read(SWAP_EVERY_BARS).open, true);
  assert.equal(m.read(SWAP_HANDS_OFF_BARS).isTheirs('fx1', 'tear'), false);
});

// ── the tap ────────────────────────────────────────────────────────────────────────────────────────────────────────
const bar = (b) => observeClock(b * 2000, 120); // 120 BPM: a bar is 2 s
const stage = (kinds) => {
  swapLedger.reset();
  resetClock();
  bar(0);
  useStore.setState({
    layers: [structuredClone(marks), track(kinds)],
    activeLayerId: 'kc0',
    layerSnapshots: {},
    lockedParams: {},
    historyUndoStack: [],
    historyRedoStack: [],
    kineticNudge: null,
  });
};
const seeded = (a) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const realRandom = Math.random;
const LIKES = { fx_bloom: 3, fx_tear: -2 };

ok('a tap lands the swap with its nudge as one undo step, and says so', () => {
  assert.ok(importTaste(taste(LIKES)).ok);
  stage(['tear', 'grain']);
  const was = { layout: structuredClone(S().layoutParams), fx: structuredClone(S().layers[1].effects) };
  S().kineticCuratorPass();
  assert.deepEqual(kindsOf(S().layers).sort(), ['bloom', 'grain']);
  assert.equal(S().historyUndoStack.length, 1);
  assert.match(swapWords(S().kineticNudge, S().layers), /^swapped tear for bloom$/);
  S().undo();
  assert.deepEqual(S().layers[1].effects, was.fx);
  assert.deepEqual(S().layoutParams, was.layout);
  assert.equal(swapWords(S().kineticNudge, S().layers), '', 'an undone swap is no longer news');
});

ok('undoing it is the last word for 32 bars', () => {
  bar(SWAP_EVERY_BARS + 1);
  S().kineticCuratorPass();
  assert.ok(kindsOf(S().layers).includes('tear'));
});

ok('the dead-frame guard undoing a swap is not the artist: the pass it deals again leaves the effects alone', () => {
  importTaste(taste(LIKES));
  stage(['tear', 'grain']);
  S().kineticCuratorPass();
  loisActivity.machine(() => {
    S().undo();
    S().kineticCuratorPass();
  });
  assert.deepEqual(kindsOf(S().layers), ['tear', 'grain']);
  bar(SWAP_EVERY_BARS);
  S().kineticCuratorPass();
  assert.deepEqual(S().kineticNudge.swap, { layerId: 'fx1', from: 'tear', to: 'bloom' });
  // nor is a roll or a loaded project that happens to bring the old one back
  useStore.setState({ layers: [structuredClone(marks), track(['tear', 'grain'])] });
  bar(SWAP_EVERY_BARS * 2);
  S().kineticCuratorPass();
  assert.equal(S().kineticNudge.swap?.from, 'tear');
});

ok('two swaps undone one after the other are both taken back, and a redo then an undo says it again', () => {
  importTaste(taste({ fx_bloom: 3, fx_halo: 2 }));
  stage(['tear', 'grain']);
  S().kineticCuratorPass();
  bar(5);
  S().kineticCuratorPass();
  assert.deepEqual(kindsOf(S().layers).sort(), ['bloom', 'halo']);
  S().undo();
  S().redo();
  S().undo();
  S().undo();
  assert.deepEqual(kindsOf(S().layers), ['tear', 'grain']);
  bar(15);
  S().kineticCuratorPass();
  assert.deepEqual(kindsOf(S().layers), ['tear', 'grain']);
});

ok('an effect the artist takes off does not come straight back', () => {
  importTaste(taste({ fx_bloom: 3 }));
  stage(['bloom', 'tear']);
  S().fxEffectRemove('fx1', kindsOf(S().layers).indexOf('bloom'));
  S().kineticCuratorPass();
  assert.deepEqual(kindsOf(S().layers), ['tear']);
  bar(SWAP_HANDS_OFF_BARS);
  S().kineticCuratorPass();
  assert.deepEqual(kindsOf(S().layers), ['bloom']);
  importTaste(taste(LIKES));
  stage(['tear']);
  S().fxEffectRemove('fx1', 0);
  S().undo();
  S().kineticCuratorPass();
  assert.deepEqual(kindsOf(S().layers), ['tear'], 'brought back by hand, it is theirs');
});

ok('fast taps swap once; the next may come 4 bars on', () => {
  importTaste(taste({ fx_bloom: 3, fx_halo: 2 }));
  stage(['tear', 'grain']);
  const swaps = [];
  for (let i = 0; i < 6; i++) {
    S().kineticCuratorPass();
    if (S().kineticNudge.swap) swaps.push(S().kineticNudge.swap.to);
  }
  assert.deepEqual(swaps, ['bloom']);
  bar(SWAP_EVERY_BARS);
  S().kineticCuratorPass();
  assert.equal(S().kineticNudge.swap?.to, 'halo');
});

ok("placing an effect or turning its dial makes it the artist's; the other one may still go", () => {
  importTaste(taste(LIKES));
  stage(['tear']);
  S().fxEffectSetParam('fx1', 0, Object.keys(defaultFxParams('tear'))[0], 0.4);
  S().kineticCuratorPass();
  assert.deepEqual(kindsOf(S().layers), ['tear']);
  importTaste(taste({ fx_bloom: 3, fx_grain: -2 }));
  stage(['tear']);
  S().fxEffectAdd('fx1', 'grain');
  S().kineticCuratorPass();
  assert.deepEqual(S().kineticNudge.swap, { layerId: 'fx1', from: 'tear', to: 'bloom' });
  bar(SWAP_HANDS_OFF_BARS - 1);
  S().kineticCuratorPass();
  assert.ok(kindsOf(S().layers).includes('grain'));
});

ok('asleep, a tap draws the same dice and lands the same layout as before', () => {
  const taps = (num, kinds) => {
    importTaste(taste(num));
    stage(kinds);
    const start = structuredClone(START);
    useStore.setState({ layoutParams: start });
    Math.random = seeded(77);
    const out = [];
    for (let i = 0; i < 4; i++) {
      S().kineticCuratorPass();
      out.push(JSON.stringify(S().layoutParams));
    }
    out.push(Math.random());
    Math.random = realRandom;
    return { out, fx: kindsOf(S().layers) };
  };
  const START = S().layoutParams;
  const asleep = taps({ count: 1 }, ['tear']);
  assert.deepEqual(asleep.fx, ['tear']);
  // awake, the effect may move; the layout it lands is the same one, from the same dice
  const awake = taps({ count: 1, ...LIKES }, ['tear']);
  assert.deepEqual(awake.fx, ['bloom']);
  assert.deepEqual(awake.out, asleep.out);
});

// ── the way it comes on ────────────────────────────────────────────────────────────────────────────────────────────
ok('the two effects cross in one beat; an effect added by hand takes its usual time', () => {
  importTaste(taste(LIKES));
  stage(['tear']);
  const old = S().layers;
  S().kineticCuratorPass();
  const now = S().layers;
  assert.equal(crossSeconds(now), 0.5, 'a beat at 120');
  assert.equal(crossSeconds(old), undefined);
  const lasts = (sec) => {
    const e = createLayerEase();
    e.view(old);
    let t = 0;
    let most = 0;
    let last = 0;
    for (; t < 10; t += 1 / 60) {
      const v = e.view(now, false, null, sec);
      if (v === now) break;
      const b = v.find((l) => l.id === 'fx1').effects.find((x) => x.kind === 'bloom');
      const u = b.wet ?? b.params.intensity;
      most = Math.max(most, u - last);
      last = u;
      e.advance(1 / 60);
    }
    return { t, most };
  };
  const beat = lasts(crossSeconds(now));
  assert.ok(Math.abs(beat.t - 0.5) < 0.05, `${beat.t} s`);
  assert.ok(beat.most < 0.1, 'and it never jumps');
  assert.ok(Math.abs(lasts(undefined).t - EASE_SEC) < 0.05);
  assert.match(src('../gl/liveLoop.mjs'), /crossSeconds\(s\.layers\)/, 'the live stage asks');
});

ok('every effect in the menu has a slot to land in', () => {
  for (const to of FX_MENU_KINDS.filter((k) => k !== 'tear'))
    assert.ok(kindsOf(withSwap([track(['tear'])], { layerId: 'fx1', from: 'tear', to })).includes(to), to);
});

console.log(`effectSwap.selfcheck: ${n} checks passed`);
