// markSeed.selfcheck.mjs — a mark keeps its hand-made look while it moves, and the bending dials travel with weight.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { markSeed, LIVE_MARK_LAW, LOOSE_STEPS } from './markSeed.mjs';
import { WEIGHTED_DIALS, WEIGHT_SPEED_BIG, createDialWeight } from './dialWeight.mjs';
import { INSTANCE_STRIDE, packInstanceData } from './renderer.mjs';
import { blendItems, planMorph } from '../engine/kernel/itemMorph.mjs';
import { overlayScene } from './playback.mjs';
import { DEFAULT_LAYOUT_PARAMS, PARAM_SPEC } from '../data/layout-modes.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const src = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const SEED_AT = 28;
const cells = { a: { u0: 0, v0: 0, u1: 1, v1: 1 } };
const mark = (o = {}) => ({
  key: '3-a',
  layer: 'L1',
  asset: 'a',
  x: 10,
  y: 20,
  scaleX: 1,
  scaleY: 1,
  rotation: 0,
  opacity: 1,
  tint: '#112233',
  accent: '#445566',
  ...o,
});
const seedOf = (it, frame) => packInstanceData([it], cells, 1, frame)[SEED_AT];

ok('A1 the number belongs to the mark: moving, turning or growing it changes nothing', () => {
  const s = seedOf(mark(), { ownSeeds: true });
  assert.ok(s > 0 && s < 1);
  assert.equal(seedOf(mark({ x: 400.5, y: 7, rotation: 90, scaleX: 3 }), { ownSeeds: true }), s);
  assert.equal(s, Math.fround(markSeed(mark())));
});
ok('A2 neighbours differ, layers differ, and the numbers spread evenly', () => {
  const all = Array.from({ length: 2000 }, (_, i) => markSeed(mark({ key: `${i}-a` })));
  assert.ok(new Set(all).size > 1400);
  const bins = Array(10).fill(0);
  for (const v of all) {
    assert.ok(v > 0 && v < 1);
    bins[Math.floor(v * 10)]++;
  }
  assert.ok(Math.min(...bins) > 140 && Math.max(...bins) < 260, bins.join(' '));
  assert.notEqual(markSeed(mark()), markSeed(mark({ layer: 'L2' })));
});
ok('A3 without the frame asking (mark law 0), or without a key, the bytes are the old ones', () => {
  assert.equal(seedOf(mark(), null), 0);
  assert.equal(seedOf(mark(), {}), 0);
  assert.equal(seedOf(mark({ key: undefined }), { ownSeeds: true }), 0);
  const old = packInstanceData([mark({ plate: true })], cells);
  const now = packInstanceData([mark({ plate: true })], cells, 1, { ownSeeds: true });
  assert.equal(old.length, INSTANCE_STRIDE);
  old.forEach((v, i) => i === SEED_AT || assert.equal(now[i], v));
});
ok('A4 the shaders read it, fall back to the position under law 0, and turn the mirrored half over', () => {
  const s = src('./shaders.mjs');
  assert.ok(s.includes('float seed = own ? fract(a_matP.w) : kc_hash12(a_inst0.xy);'));
  assert.ok(s.includes('float seed = own > 0.0 ? own : kc_hash12(a_item.xy);'));
  assert.ok(s.includes('smoothstep(from, from + 0.12, hand)) : -1.0;'));
  assert.ok(!/v_matP\.w|v_matP;[^\n]*\n[^\n]*\.w/.test(s.replace(/\/\/.*$/gm, '')), 'no body reads the fourth float');
});
ok('A5 live runs the newest law and records it; a take from before the law plays under law 0', () => {
  assert.ok(LIVE_MARK_LAW >= 1);
  const loop = src('./liveLoop.mjs');
  assert.ok(loop.includes('markLaw: s.markLaw ?? LIVE_MARK_LAW,'));
  assert.ok(loop.includes('contract.markLaw = s.markLaw ?? LIVE_MARK_LAW;'));
  assert.ok(src('./playback.mjs').includes('out.markLaw = rec.markLaw === undefined ? 0 : rec.markLaw;'));
  assert.equal(overlayScene({ seed: 1 }).markLaw, undefined, 'live: the live law');
  assert.ok(src('./renderer.mjs').includes('ownSeeds = (contract.markLaw ?? LIVE_MARK_LAW) !== 0;'));
});

const ride = (w, to, frames = 120, dt = 1 / 60) => Array.from({ length: frames }, () => w.step('crooked', to, dt));
ok('B1 a tapped dial starts at once, eases, goes past by about 9%, and settles on the value', () => {
  const w = createDialWeight();
  assert.equal(w.step('crooked', 0, 1 / 60), 0);
  const p = ride(w, 0.5);
  assert.ok(p[0] > 0, 'no wind-up on the artist’s own tap');
  assert.ok(p[1] - p[0] > p[0], 'slow out of the old value');
  const top = Math.max(...p);
  assert.ok(top > 0.53 && top < 0.56, String(top));
  assert.equal(p.at(-1), 0.5);
  for (let i = 1; i < p.length; i++) assert.ok(Math.abs(p[i] - p[i - 1]) < 0.05, 'nothing jumps');
});
ok('B2 the way down ends at nothing and never past it; the frame rate does not change the ride', () => {
  const w = createDialWeight();
  w.step('crooked', 1, 0);
  assert.ok(ride(w, 0).every((v) => v >= 0));
  const fast = createDialWeight();
  const slow = createDialWeight();
  for (const d of [fast, slow]) d.step('crooked', 0, 0);
  const a = ride(fast, 1, 60, 1 / 120).at(-1);
  const b = ride(slow, 1, 15, 1 / 30).at(-1);
  assert.ok(Math.abs(a - b) < 0.01, `${a} ${b}`);
});
ok('B3 a new layer, or a first frame, takes its values as they are', () => {
  const w = createDialWeight();
  assert.equal(w.step('squash', 0.7, 1 / 60), 0.7);
  w.clear();
  assert.equal(w.step('squash', 0.1, 1 / 60), 0.1);
});
ok('B4 the weighted dials are real BUILD dials, and a played take is drawn at its recorded value', () => {
  for (const k of WEIGHTED_DIALS) assert.ok(PARAM_SPEC[k] || k in DEFAULT_LAYOUT_PARAMS, k);
  assert.ok(src('./liveLoop.mjs').includes('dialWeight.step(k, val, dtSec * lambdaScale)'));
});
ok(
  'B5 size is weight: the big marks ride slower, settle later on the same value, and a take records their ride',
  () => {
    const w = createDialWeight();
    w.step('s', 0, 0);
    w.step('b', 0, 0);
    const small = Array.from({ length: 150 }, () => w.step('s', 0.5, 1 / 60));
    const big = Array.from({ length: 150 }, () => w.step('b', 0.5, 1 / 60, WEIGHT_SPEED_BIG));
    assert.ok(small[15] > big[15] * 1.5);
    assert.ok(small.indexOf(0.5) > 0 && small.indexOf(0.5) < big.indexOf(0.5));
    assert.equal(big.at(-1), 0.5);
    assert.ok(src('./shaders.mjs').includes('float hand = mix(u_hands.x, u_handsLate, smoothstep(0.3, 1.6,'));
    assert.ok(src('./liveLoop.mjs').includes('...(crookedLate !== undefined ? { crookedLate } : {}),'));
    assert.ok(src('./playback.mjs').includes('out.crookedLate = rec.crookedLate;'));
  },
);
ok('B6 a held frame takes its step back, and after a take or smoothing off the dial rides on from the picture', () => {
  const w = createDialWeight();
  w.step('crooked', 0, 0);
  const saved = w.save();
  ride(w, 1, 10);
  w.restore(saved);
  assert.equal(w.step('crooked', 1, 0), 0, 'the ride waits for the next frame that is shown');
  w.hold('crooked', 0.9);
  const next = w.step('crooked', 0.1, 1 / 60);
  assert.ok(next < 0.9 && next > 0.85, `${next}`);
  const loop = src('./liveLoop.mjs');
  assert.ok(loop.includes('dialWeight.restore(preWeight);'));
  assert.ok(
    loop.includes('const riding = s.markLaw === undefined && s.running !== false;'),
    'a paused still shows the choice',
  );
  assert.ok(loop.includes('for (const [k, v] of Object.entries(frame.weighted)) dialWeight.shown(k, v);'));
  const p = createDialWeight();
  p.step('crooked', 0, 0);
  const mid = ride(p, 1, 6).at(-1);
  assert.equal(p.still('crooked', 1), mid, 'paused mid-ride: the picture stays where it is');
  p.shown('crooked', mid);
  assert.ok(p.step('crooked', 1, 1 / 60) > mid, 'and play rides on');
  assert.equal(p.still('crooked', 0.3), 0.3, 'a tap while paused shows at once');
  p.shown('crooked', 0.3);
  assert.equal(p.step('crooked', 0.3, 1 / 60), 0.3, 'and play stays on it');
  assert.ok(loop.includes('for (const k of WEIGHTED_DIALS) dialWeight.hold(k,'));
});
ok('A6 in a morph the hand lets go before the mark becomes another one, and takes hold again after', () => {
  const items = (o) =>
    Array.from({ length: 8 }, (_, i) => ({
      key: `${o}${i}`,
      assetId: 'a',
      x: i * 40,
      y: o === 'p' ? 0 : 90,
      scale: 1,
    }));
  const from = items('p');
  const to = items('q');
  const plan = planMorph(from, to);
  let swaps = 0;
  let last = null;
  for (let t = 0.002; t < 1; t += 0.002) {
    const now = blendItems(from, to, t, plan, true);
    if (last)
      now.forEach((it, i) => {
        if (it.key === last[i].key) return;
        swaps++;
        assert.ok(it.loose > 0.95 && last[i].loose > 0.95, `${last[i].loose} ${it.loose}`);
      });
    last = now;
  }
  assert.equal(swaps, 8);
  const mid = blendItems(from, to, 0.45, plan, true);
  const back = planMorph(mid, from);
  let was = null;
  for (let t = 0.002; t < 1; t += 0.002) {
    const sum = blendItems(mid, from, t, back, true).reduce((a, it) => a + (it.loose || 0), 0);
    if (was !== null) assert.ok(Math.abs(sum - was) < 0.4, `a morph cut short by another: ${was} to ${sum}`);
    was = sum;
  }
  assert.ok(
    blendItems(from, to, 0.5, plan).every((it) => !('loose' in it)),
    'an old take resolves to the items it had',
  );
  const same = blendItems(
    from,
    from.map((f) => ({ ...f, x: f.x + 5 })),
    0.5,
    null,
    true,
  );
  assert.ok(
    same.every((it) => it.loose === undefined),
    'a mark that stays itself keeps its bend',
  );
  const w = seedOf(mark({ loose: 0.5 }), { ownSeeds: true });
  assert.equal(Math.floor(w), LOOSE_STEPS / 2);
  assert.equal(w % 1, Math.fround(markSeed(mark())), 'the number is untouched');
  assert.equal(seedOf(mark({ loose: 0.5 }), null), 0);
  assert.ok(src('./shaders.mjs').includes(`if (own) hand *= 1.0 - floor(a_matP.w) / ${LOOSE_STEPS}.0;`));
});
console.log(`markSeed.selfcheck: ${n} checks passed`);
