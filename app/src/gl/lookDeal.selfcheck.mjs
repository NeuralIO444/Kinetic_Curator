// node src/gl/lookDeal.selfcheck.mjs
// A Look is dealt once and its marks glide there: the dials that place the marks do not travel through a MIX.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createLookDeal, dealtLook, DEAL_DIALS } from './lookDeal.mjs';
import { mixVoiceState } from '../data/voices.js';
import { COMPOSITION_PRESETS } from '../data/presets.js';
import { DEFAULT_LAYOUT_PARAMS, LAYOUT_MODES, isLiveSwarmMode } from '../data/layout-modes.js';
import { createLiveResolver } from './liveResolve.mjs';
import { LIVE_MARK_LAW } from './markSeed.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const params = (id) => ({ ...DEFAULT_LAYOUT_PARAMS, ...COMPOSITION_PRESETS.find((p) => p.id === id).params });
const A = params('praystation');
const B = params('dessau');
const mix = (from, to, auto = true) => ({ auto, t: 0, from: { params: from }, to: { params: to } });

ok('the new Look is dealt whole from the first frame, and landing deals nothing more', () => {
  const d = createLookDeal();
  assert.equal(d.step(null, A, 'L'), null);
  assert.equal(d.ids(), null);
  const m = mix({ ...A, layoutLaw: 3 }, B);
  for (const t of [0, 0.3, 0.9]) {
    const deal = d.step({ ...m, t }, mixVoiceState(m.from, m.to, t).params, 'L');
    assert.deepEqual(d.ids(), { L: 1 });
    assert.equal(deal.count, B.count);
    assert.equal(deal.layoutLaw, undefined, 'a dial the new Look lacks is absent');
    assert.ok(!('hueRotate' in deal) && !('accumulationOptics' in deal), 'the rest still blends');
  }
  d.step(null, B, 'L');
  assert.equal(d.step(null, B, 'L'), null);
  assert.deepEqual(d.ids(), { L: 1 });
});
ok('a Look taken back half way glides once to where the stage stands now', () => {
  const d = createLookDeal();
  d.step(mix(A, B), A, 'L');
  assert.equal(d.step(null, A, 'L').count, A.count);
  assert.deepEqual(d.ids(), { L: 2 });
  d.step(null, A, 'L');
  assert.deepEqual(d.ids(), { L: 2 });
});
ok('the hand moves to another layer during a MIX: both glide once, and a later step gives no more', () => {
  const d = createLookDeal();
  const m = mix(A, B);
  d.step(m, A, 'L');
  d.step(m, A, 'M');
  d.step(m, A, 'M');
  assert.deepEqual(d.ids(), { L: 2, M: 1 });
  d.step(null, B, 'M');
  assert.deepEqual(d.ids(), { L: 2, M: 1 });
});
ok('a hand on the MIX slider, a swarm, and a change that shuffles nothing blend as before', () => {
  const swarm = LAYOUT_MODES.find((m) => isLiveSwarmMode(m.id)).id;
  assert.equal(dealtLook(mix(A, B, false)), null);
  assert.equal(dealtLook(mix(A, { ...B, mode: swarm })), null);
  assert.equal(dealtLook(mix(A, { ...A, jitter: 40, rotate: [0, 9] })), null);
  assert.equal(dealtLook(null), null);
  assert.ok(DEAL_DIALS.includes('count'));
});
ok('on the stage: no mark is anywhere it did not travel to, from one Look to the next', () => {
  const W = 1600;
  const H = 1131;
  const assets = { geo_circle_01: true };
  const worst = (dealing) => {
    const resolver = createLiveResolver();
    const d = createLookDeal();
    const m = mix(A, B);
    let prev = null;
    let far = 0;
    for (let i = -20; i <= 130; i++) {
      const t = Math.min(1, Math.max(0, i / 120));
      const raw = i < 0 ? A : mixVoiceState(m.from, m.to, t).params;
      const deal = dealing ? d.step(i < 0 || i >= 120 ? null : m, raw, 'L') : null;
      const out = resolver.resolveLayers({
        layers: [{ id: 'L', name: 'a', visible: true, layerOpacity: 1, layerBlendMode: 'normal' }],
        activeLayerId: 'L',
        layerSnapshots: {},
        paletteId: 'bone',
        userPalettes: [],
        assetWeightOverrides: {},
        customAssets: [],
        lockedParams: {},
        scaleMul: 1,
        alphaBoost: 0,
        assetAttach: {},
        layoutParams: { ...raw, ...deal, lifeDrift: 0, kinemeDrift: 0, wind: 0 },
        seed: 77,
        enabledAssets: assets,
        canvasW: W,
        canvasH: H,
        mixSeconds: 2,
        dtSec: 1 / 60,
        loopTimeMs: 1000 + (i * 1000) / 60,
        kinemeTime: 0,
        running: true,
        markLaw: LIVE_MARK_LAW,
        ...(d.ids() ? { lookDeal: d.ids() } : {}),
      });
      const items = (Array.isArray(out) ? out : out.layers).flatMap((l) => l.items || []);
      const xy = items.filter((it) => it.scale > 0.05 && it.alpha > 5);
      assert.ok(xy.length > 5, `marks on stage at ${i}: ${items.length}`);
      if (prev)
        for (const it of xy) far = Math.max(far, Math.min(...prev.map((p) => Math.hypot(p.x - it.x, p.y - it.y))));
      prev = items;
    }
    return far;
  };
  const before = worst(false);
  const after = worst(true);
  console.log(`       biggest hop in one frame: ${before.toFixed(0)} px before, ${after.toFixed(0)} px now`);
  assert.ok(after < before / 2 && after < 60);
});
ok('a layer the Look does not touch stays as it is', () => {
  const resolver = createLiveResolver();
  const layer = (id) => ({ id, name: id, visible: true, layerOpacity: 1, layerBlendMode: 'normal' });
  const still = { ...B, lifeDrift: 0, kinemeDrift: 0, kinemeBreath: 0, kinemePulse: 0, wind: 0 };
  const frame = (i, lookDeal) => {
    const out = resolver.resolveLayers({
      layers: [layer('L'), layer('M')],
      activeLayerId: 'L',
      layerSnapshots: { M: { layoutParams: still, seed: 5, enabledAssets: { geo_circle_01: true } } },
      paletteId: 'bone',
      userPalettes: [],
      assetWeightOverrides: {},
      customAssets: [],
      lockedParams: {},
      scaleMul: 1,
      alphaBoost: 0,
      assetAttach: {},
      layoutParams: still,
      seed: 77,
      enabledAssets: { geo_circle_01: true },
      canvasW: 1600,
      canvasH: 1131,
      mixSeconds: 2,
      dtSec: 1 / 60,
      loopTimeMs: 1000 + i * 100,
      kinemeTime: 0,
      running: true,
      markLaw: LIVE_MARK_LAW,
      lookDeal,
    });
    const l = (Array.isArray(out) ? out : out.layers).find((x) => x.id === 'M');
    assert.ok(l && l.items.length > 5);
    return JSON.stringify(l.items.map((it) => [it.x, it.y, it.scale, it.alpha]));
  };
  frame(0, { L: 1 });
  const rest = frame(1, { L: 1 });
  for (let i = 2; i < 12; i++) assert.equal(frame(i, { L: 2 }), rest);
});
ok('it is wired in the loop and the resolver, and recorded', () => {
  const src = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
  assert.ok(src('./liveLoop.mjs').includes('lookDeal.step(s.voiceMix, rawParams, s.activeLayerId)'));
  assert.ok(src('./liveLoop.mjs').includes('{ lookDeal: lookDeal.ids() }'));
  assert.ok(src('./liveResolve.mjs').includes('input.lookDeal?.[layer.id]'));
});
console.log(`lookDeal.selfcheck: ${n} checks passed`);
