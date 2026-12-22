// layerEase.selfcheck.mjs — layers and effects come on and leave smoothly, and the hand is never kept waiting.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DIAL_SPEED, EASE_SEC, GROWS, createLayerEase } from './layerEase.mjs';
import { FX_EFFECT_DEFS, sanitizeFxEffects } from '../fx/fxFilters.js';
import { mathToneChain } from '../engine/dishMath.mjs';
import { nearestWeatherAbove } from './dishWeather.mjs';
import { mathTrackWetCeiling, sanitizeMathEffects } from '../fx/mathFilters.js';
import { compileFxShaders } from './effects/fxShaders.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const src = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const marks = (id = 'a', o = {}) => ({ id, name: id, visible: true, layerOpacity: 1, ...o });
const fx = (effects, o = {}) => ({ id: 'f', type: 'fx', visible: true, layerOpacity: 1, effects, ...o });
const haze = (amount = 0.5) => ({ kind: 'haze', params: { amount, lift: 0.5 } });
const split = (dx = 10) => ({ kind: 'rgbSplit', params: { dx } });
const DT = 1 / 60;
const FRAMES = Math.ceil(EASE_SEC / DT) + 1;
/** Every drawn view from now until it rests. */
const run = (e, layers, frames = FRAMES) =>
  Array.from({ length: frames }, () => {
    const v = e.view(layers);
    e.advance(DT);
    return v;
  });
const calm = (xs, most, what) => {
  for (let i = 1; i < xs.length; i++)
    assert.ok(Math.abs(xs[i] - xs[i - 1]) <= most, `${what}: ${xs[i - 1]} to ${xs[i]}`);
};

ok('L1 at rest the store list itself comes back, and the first look fades nothing', () => {
  const layers = [marks(), fx([haze()])];
  const e = createLayerEase();
  assert.equal(e.view(layers), layers);
  e.advance(DT);
  assert.equal(e.view(layers), layers);
});
ok('L2 an effect that is added fades in from nothing with no jump, and rests on the store list', () => {
  const e = createLayerEase();
  e.view([marks(), fx([])]);
  const to = [marks(), fx([haze()])];
  const wet = run(e, to).map((v) => (v === to ? 1 : (v[1].effects[0].wet ?? 1)));
  assert.equal(wet[0], 0);
  assert.equal(e.view(to), to);
  calm(wet, 0.04, 'wet');
  assert.ok(wet[2] < 0.01 && wet[10] > 0.05, 'slow out, but under way at once');
});
ok('L3 an effect that is dropped leaves the same way, in its old place in the chain', () => {
  const e = createLayerEase();
  e.view([fx([split(), haze(), { kind: 'sharpen', params: {} }])]);
  const to = [fx([split(), { kind: 'sharpen', params: {} }])];
  const seen = run(e, to);
  assert.deepEqual(
    seen[5][0].effects.map((x) => x.kind),
    ['rgbSplit', 'haze', 'sharpen'],
  );
  calm(
    seen.map((v) => (v === to ? 0 : (v[0].effects.find((x) => x.kind === 'haze')?.wet ?? 0))).slice(1),
    0.04,
    'leaving',
  );
  assert.equal(e.view(to), to);
});
ok('L4 an effect that moves the picture grows from no movement, with nothing shown twice', () => {
  const e = createLayerEase();
  e.view([fx([])]);
  const to = [fx([split(10)])];
  const seen = run(e, to).filter((v) => v !== to);
  assert.equal(seen[0][0].effects[0].params.dx, 0);
  assert.ok(seen.every((v) => v[0].effects[0].wet === undefined));
  calm(
    seen.map((v) => v[0].effects[0].params.dx),
    0.4,
    'dx',
  );
  for (const [kind, keys] of Object.entries(GROWS))
    for (const k of keys) assert.equal(FX_EFFECT_DEFS[kind].params[k].min, 0, `${kind}.${k} has a zero`);
});
ok('L5 a tap back turns the fade around where it stands', () => {
  const e = createLayerEase();
  const off = [fx([])];
  const on = [fx([haze()])];
  e.view(off);
  const up = run(e, on, 20).at(-1)[0].effects[0].wet;
  const down = run(e, off, 3).map((v) => v[0].effects[0]?.wet ?? 0);
  assert.ok(Math.abs(down[0] - up) < 0.05 && down[2] < down[0]);
});
ok('L6 a dial that jumps travels, does not overshoot, and is there in half a second; steps do not travel', () => {
  const e = createLayerEase();
  e.view([fx([haze(0), { kind: 'posterize', params: { levels: 8 } }])]);
  const to = [fx([haze(1), { kind: 'posterize', params: { levels: 3 } }])];
  const seen = run(e, to, 60);
  const amount = seen.map((v) => v[0].effects[0].params.amount);
  assert.equal(amount[0], 0);
  assert.ok(Math.max(...amount) <= 1 && amount[30] > 0.97);
  calm(amount, DIAL_SPEED * DT * 0.5, 'amount');
  assert.equal(seen[0][0].effects[1].params.levels, 3);
});
ok('L7 a layer hidden, shown or added fades; a deleted track fades; a new cast of marks arrives its own way', () => {
  const e = createLayerEase();
  const both = [marks('a'), marks('b')];
  e.view(both);
  const hid = [both[0], marks('b', { visible: false })];
  const seen = run(e, hid);
  assert.equal(seen[1][1].visible, true);
  calm(seen.map((v) => (v === hid ? 0 : v[1].layerOpacity)).slice(1), 0.04, 'hiding');
  const more = [...both, marks('c')];
  assert.equal(e.view(more)[2].layerOpacity, 0);
  run(e, more);
  assert.equal(e.view(more), more);
  const cast = [marks('x'), marks('y')];
  assert.equal(e.view(cast), cast, 'nothing to fade against');
  const withGround = [...cast, { id: 'p', type: 'pattern', visible: true, layerOpacity: 0.8 }];
  run(e, withGround);
  const gone = run(e, cast);
  assert.equal(gone[1][2].id, 'p', 'a deleted ground fades');
  assert.equal(e.view(cast), cast);
});
ok('L8 a new Look: its effect track takes over from the old one, so what they share travels', () => {
  const e = createLayerEase();
  e.view([marks(), fx([haze(0.2), split(10)])]);
  const to = [marks('n'), { ...fx([haze(0.8)]), id: 'g' }];
  const v = run(e, to, 12).at(-1);
  assert.equal(v.length, 2, 'no second track');
  assert.equal(v[1].id, 'g');
  const h = v[1].effects.find((x) => x.kind === 'haze');
  assert.ok(h.wet === undefined && h.params.amount > 0.2 && h.params.amount < 0.8);
  assert.ok(v[1].effects.find((x) => x.kind === 'rgbSplit').params.dx < 10);
});
ok('L9 a take, a still or a paused change is drawn as it is, and play goes on from there', () => {
  const e = createLayerEase();
  e.view([fx([])]);
  const to = [fx([haze()])];
  assert.equal(e.knows(to), false);
  assert.equal(e.view(to, true), to);
  assert.equal(e.view(to), to);
  assert.equal(e.knows(to), true);
});
ok('L10 the fade reaches the renderer: only a fading effect carries `wet`', () => {
  assert.deepEqual(Object.keys(sanitizeFxEffects([haze()])[0]), ['kind', 'params']);
  assert.equal(sanitizeFxEffects([{ ...haze(), wet: 0.3 }])[0].wet, 0.3);
  assert.equal(sanitizeMathEffects([{ kind: 'gain', params: { exposure: 1 }, wet: 0.3 }])[0].wet, 0.3);
  assert.equal(sanitizeMathEffects([{ kind: 'gain', params: { exposure: 1 } }])[0].wet, undefined);
  assert.equal(compileFxShaders([{ ...split(), wet: 0.3 }])[0].wet, 0.3);
  assert.deepEqual(Object.keys(compileFxShaders([split()])[0]), ['kind', 'params']);
});
ok('L11 the loop draws and records the eased view, and time moves only for a frame that was shown', () => {
  const loop = src('./liveLoop.mjs');
  assert.equal(loop.match(/ layers: drawnLayers,\n/g).length, 2);
  assert.ok(!loop.includes(' layers: s.layers,'));
  assert.ok(loop.includes('if (!paused) layerEase.advance(dtSec);'));
  assert.ok(loop.includes('s.markLaw !== undefined ||'));
});
ok(
  'L12 what else reads a fading effect fades with it: the air, the settle, the force and tone, the wet ceiling',
  () => {
    const air = (wet) => nearestWeatherAbove([marks(), fx([{ ...haze(0.8), ...wet }])], 'a').haze.amount;
    assert.ok(Math.abs(air({ wet: 0.25 }) - 0.2) < 1e-9 && air({}) === 0.8);
    const op = { kind: 'gain', params: { exposure: 1 } };
    const full = mathToneChain([op], 0.2, 0.2, 0.2)[0];
    const half = mathToneChain([{ ...op, wet: 0.5 }], 0.2, 0.2, 0.2)[0];
    assert.ok(Math.abs(half - (0.2 + full) / 2) < 1e-9);
    const cap = (wet) => mathTrackWetCeiling({ type: 'math', effects: [{ kind: 'hueRotate', params: {}, ...wet }] });
    assert.ok(cap({}) === 0.5 && cap({ wet: 0 }) === 1 && cap({ wet: 0.5 }) === 0.75);
  },
);
ok('L13 hue takes the short way round, and junk neither throws nor keeps the loop busy', () => {
  const e = createLayerEase();
  const hue = (h) => [fx([{ kind: 'grade', params: { hue: h, chroma: 1, lift: 1 } }])];
  e.view(hue(170));
  const to = hue(-170);
  for (const v of run(e, to, 120)) assert.ok(Math.abs(v[0].effects[0].params.hue) >= 169.9);
  assert.equal(e.view(to), to);
  const junk = [marks('a', { layerOpacity: NaN }), marks('b')];
  run(e, junk);
  assert.equal(e.view(junk), junk);
  const holes = [null, marks()];
  assert.equal(e.view(holes), holes);
});
ok('L14 a blend mode melts into the next, turns round when it is tapped back, and rests on the store list', () => {
  const e = createLayerEase();
  const to = [marks('a', { layerBlendMode: 'multiply' })];
  const home = [marks('a', { layerBlendMode: 'normal' })];
  e.view(home);
  const seen = run(e, to, 20).map((v) => v[0]);
  assert.deepEqual(seen[0].blendFrom, { mode: 'normal', mix: 0 });
  assert.ok(seen.every((l) => l.layerBlendMode === 'multiply' && l.layerOpacity === 1));
  calm(
    seen.map((l) => l.blendFrom.mix),
    0.04,
    'melt',
  );
  const half = e.view(to)[0].blendFrom.mix;
  const back = run(e, home).map((v) => v[0]);
  assert.equal(back[0].blendFrom.mode, 'multiply');
  assert.ok(Math.abs(1 - back[0].blendFrom.mix - half) < 1e-9, 'the picture does not jump when it turns');
  assert.equal(e.view(home), home);
  e.view([marks('b')]);
  assert.equal(
    e.view([marks('b', { layerBlendMode: 'screen' })], true)[0].blendFrom,
    undefined,
    'a take, a still: whole',
  );
});
ok('L14b a third blend mode waits for the melt under way: the picture never jumps', () => {
  const e = createLayerEase();
  const as = (m) => [marks('a', { layerBlendMode: m })];
  // how much of each mode a frame shows
  const parts = (l) => {
    const m = l.blendFrom?.mix ?? 1;
    return { [l.blendFrom?.mode ?? '-']: 1 - m, [l.layerBlendMode]: m };
  };
  e.view(as('normal'));
  const seen = [...run(e, as('multiply'), 18), ...run(e, as('screen'), 90)].map((v) => parts(v[0]));
  for (const k of ['normal', 'multiply', 'screen'])
    calm(
      seen.map((p) => p[k] ?? 0),
      0.08,
      k,
    );
  assert.equal(seen.at(-1).screen, 1);
});
ok('L15 a MATH solo: its grey comes up and goes', () => {
  const e = createLayerEase();
  const math = { id: 'm', type: 'math', visible: true, layerOpacity: 1, effects: [] };
  const list = [marks(), math];
  e.view(list);
  const ride = (id) =>
    Array.from({ length: FRAMES }, () => {
      const v = e.view(list, false, id);
      e.advance(DT);
      return v === list ? undefined : v[1].soloMix;
    });
  const up = ride('m');
  assert.equal(up[0], 0);
  assert.equal(up.at(-1), undefined, 'at rest the solo itself says it');
  calm(up.slice(0, -2), 0.04, 'grey');
  const down = ride(null);
  assert.equal(down[0], 1);
  assert.equal(e.view(list, false, null), list);
});
ok('L16 the renderer lays the old mode over the new one, and the grey over the picture, only while they move', () => {
  const r = src('./renderer.mjs');
  assert.ok(r.includes('mixInto(scratchT.tex, dWrite, 1 - layer.blendFrom.mix);'));
  assert.ok(r.includes('mixInto(wWrite.tex, wRead, solo);'));
  const c = src('./sceneContract.js');
  assert.equal(c.match(/\.\.\.blendFromOf\(rl\.layer\),/g).length, 2);
  assert.ok(src('./liveLoop.mjs').includes('s.soloStash?.id ?? null'));
});
console.log(`layerEase.selfcheck: ${n} checks passed`);
