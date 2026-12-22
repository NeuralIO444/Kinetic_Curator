// calmFlight.selfcheck.mjs — #2925: HYPE and DEEP at half speed, easing in and out, no jitter.
//
//   A law      a press on either tile, or their voice, stamps the calm flight; an unstamped scene flies as it was made.
//   B speed    half of today's, on the real resolver, for both.
//   C smooth   pushes ease: a frame's hardest change of speed falls far below today's, and no turn snaps.
//   D edges    a moth rolls away from the wall; the push is a curve with no step in it.
//   E state    same in, same out; a snapshot taken mid-flight carries the eased pushes; a bad one is refused.
import assert from 'node:assert/strict';
import { CALM_EDGE_PX, CALM_EDGE_PUSH, calmPushes, calmShare, edgeRoll, fliesCalm } from './calmFlight.mjs';
import { DEFAULT_LAYOUT_PARAMS, withLayoutLaw } from '../data/layout-modes.js';
import { FLAGSHIP_VOICES, mixVoiceState } from '../data/voices.js';
import { useStore } from '../state/store.js';
import { createLiveResolver } from '../gl/liveResolve.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const MODES = ['hype', 'murmuration'];
const input = (mode, calm, f) => {
  const { params } = FLAGSHIP_VOICES.find((v) => v.params.mode === mode);
  const { layoutLaw, ...lp } = { ...DEFAULT_LAYOUT_PARAMS, ...params, particleCount: 40 };
  return {
    layers: [{ id: 'a', name: 'A', visible: true, layerBlendMode: 'normal', layerOpacity: 1 }],
    activeLayerId: 'a',
    layerSnapshots: {},
    seed: 2925,
    paletteId: 'neon-brood',
    paletteOverrides: null,
    userPalettes: [],
    layoutParams: calm ? { ...lp, layoutLaw: 1 } : lp,
    caGrid: null,
    enabledAssets: { geo_tri_01: true },
    assetWeightOverrides: {},
    customAssets: [],
    quality: 'balanced',
    lockedParams: {},
    loopTimeMs: (f * 1000) / 60,
    dtSec: 1 / 60,
    scaleMul: 1,
    alphaBoost: 0,
    effectiveScale: params.scale,
    effectiveAlpha: params.alpha,
    phraseWrapGen: 0,
    attractor: null,
    mixSeconds: 0,
    beatMs: 500,
    frameClock: { law: 6, beatPos: f / 30, motionBeats: f / 30, bpm: 120, rateStep: 1 },
  };
};
const pose = (r, mode, calm, f) =>
  r.resolveLayers(input(mode, calm, f))[0].items.map((it) => [it.x, it.y, it.rotation]);
const quantile = (a, p) => a.sort((x, y) => x - y)[Math.floor((a.length - 1) * p)];
/** Twelve seconds of flight: median speed (px/s), the hardest 1% of changes of speed (px/s²), the fastest turn (deg/s). */
function flown(mode, calm) {
  const r = createLiveResolver({ garden: 0 });
  const speed = [];
  const change = [];
  const turn = [];
  let a = null;
  let b = null;
  for (let f = 0; f < 720; f++) {
    const c = pose(r, mode, calm, f);
    if (f > 240 && a.length === c.length)
      c.forEach((q, i) => {
        const u = [b[i][0] - a[i][0], b[i][1] - a[i][1]];
        const v = [q[0] - b[i][0], q[1] - b[i][1]];
        if (Math.hypot(...u) > 100 || Math.hypot(...v) > 100) return; // DEEP wraps round the stage
        speed.push(Math.hypot(...v) * 60);
        change.push(Math.hypot(v[0] - u[0], v[1] - u[1]) * 3600);
        turn.push(Math.abs(((((q[2] - b[i][2]) % 360) + 540) % 360) - 180) * 60);
      });
    [a, b] = [b, c];
  }
  r.dispose();
  return { speed: quantile(speed, 0.5), change: quantile(change, 0.99), turn: quantile(turn, 1) };
}
const seen = Object.fromEntries(MODES.map((m) => [m, { before: flown(m, false), after: flown(m, true) }]));

ok('A a press on HYPE or DEEP stamps the calm flight; unstamped scenes and other modes fly as they did', () => {
  for (const mode of MODES) {
    assert.ok(fliesCalm(withLayoutLaw({ mode })), mode);
    assert.ok(!fliesCalm({ mode }), `${mode}, made before`);
  }
  assert.ok(!fliesCalm({ mode: 'swarm', layoutLaw: 1 }) && !fliesCalm(null));
});

ok(
  'A loading either voice lands it, from the first mixed frame to the commit; a voice kept before lands as kept',
  () => {
    const st = () => useStore.getState();
    for (const mode of MODES) {
      const def = FLAGSHIP_VOICES.find((v) => v.params.mode === mode);
      st().loadVoice('dark-glass');
      st().commitVoiceMix();
      assert.ok(!('layoutLaw' in st().layoutParams), 'a voice that is neither carries no stamp');
      st().loadVoice(def.id);
      assert.ok(fliesCalm(mixVoiceState(st().voiceMix.from, st().voiceMix.to, 0.01).params), `${mode}, mixing in`);
      st().commitVoiceMix();
      assert.ok(st().layoutParams.mode === mode && fliesCalm(st().layoutParams), `${mode}, landed`);
      const { id, name, params, palette, fx, assets } = def;
      const kept = { id: `kept-${id}`, name, state: { params, palette, fx, assets } };
      useStore.setState({ userVoices: [kept] });
      st().loadVoice(kept.id);
      st().commitVoiceMix();
      assert.ok(st().layoutParams.mode === mode && !fliesCalm(st().layoutParams), `${mode}, kept before`);
    }
  },
);

ok('B half the speed', () => {
  for (const mode of MODES) {
    const share = seen[mode].after.speed / seen[mode].before.speed;
    assert.ok(share > 0.4 && share < 0.62, `${mode}: ${share.toFixed(2)} of today`);
  }
});

ok('C no jitter: the hardest changes of speed fall at least sixfold, and a turn takes its time', () => {
  for (const mode of MODES) {
    const { before, after } = seen[mode];
    assert.ok(after.change < before.change / 6, `${mode}: ${after.change.toFixed(0)} from ${before.change.toFixed(0)}`);
    assert.ok(after.turn < 200, `${mode}: ${after.turn.toFixed(0)} deg/s at most`);
  }
});

ok('D the roll from the edge is a curve: nothing inside, all of it at the wall, no step on the way', () => {
  assert.equal(edgeRoll(500, 1000), 0);
  assert.equal(edgeRoll(CALM_EDGE_PX, 1000), 0);
  assert.equal(edgeRoll(0, 1000), CALM_EDGE_PUSH);
  assert.equal(edgeRoll(1000, 1000), -CALM_EDGE_PUSH);
  for (let p = 0; p < 1000; p++)
    assert.ok(Math.abs(edgeRoll(p + 1, 1000) - edgeRoll(p, 1000)) < CALM_EDGE_PUSH / 50, `at ${p}`);
  assert.ok(calmShare(1 / 120) > 0 && calmShare(1 / 120) < 0.05);
  const one = calmPushes(null, 4);
  one.x[3] = 7;
  assert.equal(calmPushes(one, 4), one);
  assert.equal(calmPushes(one, 9).x[3], 7, 'a grown flock keeps its pushes');
});

ok('E same in, same out; a snapshot mid-flight goes on exactly, and one with a broken push is refused', () => {
  for (const mode of MODES) {
    const live = createLiveResolver({ garden: 0 });
    for (let f = 0; f < 90; f++) pose(live, mode, true, f);
    const snap = JSON.parse(JSON.stringify(live.snapshotState()));
    const back = createLiveResolver({ garden: 0 });
    assert.notEqual(back.restoreState(JSON.parse(JSON.stringify(snap))), false);
    for (let f = 90; f < 130; f++)
      assert.deepEqual(pose(back, mode, true, f), pose(live, mode, true, f), `${mode} at ${f}`);
    const text = JSON.stringify(snap);
    assert.ok(text.includes('"push":'), 'the snapshot carries the pushes');
    const broken = JSON.parse(text.replace(/"push":\{"x":\{/, '"push":{"x":null,"was":{'));
    assert.throws(() => {
      if (createLiveResolver({ garden: 0 }).restoreState(broken) === false) throw new Error('refused');
    });
    const old = createLiveResolver({ garden: 0 });
    pose(old, mode, false, 0);
    assert.ok(!JSON.stringify(old.snapshotState()).includes('"push":'), 'a scene from before carries none');
  }
});

console.log(`calmFlight.selfcheck: ${n} checks passed`);
