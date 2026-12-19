// node src/gl/liveResolve.stillness.selfcheck.mjs
// teamLab TL8.2 (#2756, slice #2720): stillness grows, on the stage — the loop's input through the real resolver.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createLiveResolver } from './liveResolve.mjs';
import {
  createPerformanceRecorder,
  packPerformance,
  unpackPerformance,
  verifyPerformance,
} from './performanceFile.mjs';
import { createStillnessInput } from '../engine/stillnessInput.mjs';
import { createSeasonArc } from '../engine/seasonArc.mjs';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';

let passed = 0;
async function ok(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}
console.log('liveResolve.stillness.selfcheck');

const L = { id: 'a', name: 'a', visible: true, layerBlendMode: 'normal', layerOpacity: 1 };
const DT = 50; // ms a frame: the loop's own ceiling
const view = (lp = {}, over = {}) => ({
  layers: [L],
  activeLayerId: 'a',
  layerSnapshots: {},
  seed: 1234,
  seedOffsets: null,
  paletteId: 'praystation',
  userPalettes: [],
  caGrid: null,
  enabledAssets: null,
  assetWeightOverrides: {},
  customAssets: [],
  lockedParams: {},
  quality: 'high',
  running: true,
  lifecycle: true,
  seasonMinutes: 0,
  kineticChapterId: 'swiss',
  ...over,
  layoutParams: { ...DEFAULT_LAYOUT_PARAMS, mode: 'grid', count: 100, particleCount: 120, ...lp },
});
const frame = (s, t) => {
  const { running: _r, seasonMinutes: _m, lifecycle, ...rest } = s;
  return {
    ...rest,
    ...(lifecycle ? { lifecycle: true } : {}),
    loopTimeMs: t,
    dtSec: DT / 1000,
    beatMs: 500,
    scaleMul: 1,
    alphaBoost: 0,
    effectiveScale: [0.5, 1.5],
    effectiveAlpha: [20, 100],
    phraseWrapGen: 0,
    attractor: null,
  };
};
/**
 * The loop, from 0 to `sec`. at(t) → { s, hand, pressed }. Each frame also resolves the same view with LIFECYCLE off: the layout as dealt.
 * `setMs` squeezes a whole SET into the run (the season's own clock only).
 */
function run(sec, at, { twin = true, setMs = null, each = () => {} } = {}) {
  const on = createLiveResolver();
  const off = createLiveResolver();
  const arc = createSeasonArc();
  const still = createStillnessInput({ seasonNow: () => arc.standing(), touchesNow: () => 0 });
  for (let t = 0; t <= sec * 1000; t += DT) {
    const { s, hand = null, pressed = false } = at(t / 1000);
    const season = arc.input(s, setMs === null ? t : (t / (sec * 1000)) * setMs);
    const input = { ...frame(s, t), ...season, ...still(s, t, { hand, pressed }) };
    const out = on.resolveLayers(input);
    const dealt = twin ? off.resolveLayers({ ...frame({ ...s, lifecycle: false }, t), ...season })[0].items : null;
    each({ t: t / 1000, input, out, items: out[0].items, dealt });
  }
}
const ink = (items) => items.reduce((n, i) => n + i.alpha, 0);
const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

await ok('1 holding still grows a stage of marks, one slot at a time, and no standing mark ever moves', () => {
  for (const mode of ['grid', 'poisson', 'fibonacci', 'circlepack', 'flow']) {
    const s = view({ mode });
    const n = {};
    let before = null;
    let most = 0;
    run(40, () => ({ s }), {
      each: ({ t, items, dealt }) => {
        const home = new Map(dealt.map((i) => [i.key, i]));
        const now = new Map(items.map((i) => [i.key, i]));
        assert.equal(now.size, items.length, 'one body a slot');
        for (const i of items) {
          assert.ok(!('vacant' in i), 'the tag never leaves the stage');
          // a withering mark is held where it last stood; every other one is where the layout puts it
          if (t > 8) assert.ok(near(i, home.get(i.key)) < 1e-9, `${mode} ${t} ${i.key}`);
          const was = before?.get(i.key);
          if (was && was.j.alpha === home.get(i.key).alpha) most = Math.max(most, Math.abs(i.alpha - was.i.alpha));
        }
        if (Number.isInteger(t)) n[t] = items.length;
        before = new Map(items.map((i) => [i.key, { i, j: home.get(i.key) }]));
        assert.ok(items.length <= dealt.length, 'never past the layout');
      },
    });
    assert.ok(n[8] < n[0] * 0.85 && n[8] > n[0] * 0.72, `${mode}: about a fifth held empty, ${n[8]} of ${n[0]}`);
    assert.ok(n[20] > n[8] && n[30] > n[20] && n[40] >= n[30], `${mode}: ${JSON.stringify(n)}`);
    assert.ok(n[40] >= n[8] * 1.06 && n[40] <= n[8] * 1.18, `${mode}: ${n[8]} → ${n[40]}, about +12 %`);
    console.log(`      ${mode}: ${n[0]} dealt, ${n[8]} standing at 8 s, ${n[20]} at 20 s, ${n[40]} at 40 s`);
    assert.ok(most <= 12, `${mode}: ${most} of 100 in one frame`);
  }
});
await ok('2 the performer acts: the new marks fade where they stand, the standing ones stay', () => {
  for (const act of [{ pressed: true }, { hand: 'in' }]) {
    const s = view();
    let grown = null;
    let rest = 0;
    let resting = null;
    let stood = 0;
    let before = null;
    let after;
    run(54, (t) => ({ s, ...(t >= 40 ? (act.hand ? { hand: { x: -900 + t * 20, y: -900 } } : act) : {}) }), {
      each: ({ t, items, dealt }) => {
        if (t === 8) {
          rest = items.length;
          resting = new Set(items.map((i) => i.key));
        }
        if (t < 40) grown = new Set(items.map((i) => i.key));
        else {
          const ids = new Set(items.map((i) => i.key));
          assert.ok(
            [...ids].every((k) => grown.has(k)),
            'nothing new arrives',
          );
          for (const i of items) {
            const was = before?.get(i.key);
            if (was) assert.ok(i.alpha - was.alpha < 1 && was.alpha - i.alpha < 6 && near(i, was) < 2, `${t} ${i.key}`);
            // a withering mark is held where it stood (TL3.2); a standing one is exactly where the layout puts it
            const d = dealt.find((x) => x.key === i.key);
            if (resting.has(i.key)) {
              stood += 1;
              assert.ok(near(i, d) < 1e-9 && i.alpha === d.alpha, `${t} ${i.key}`);
            }
          }
        }
        before = new Map(items.map((i) => [i.key, i]));
        after = items.length;
      },
    });
    assert.ok(stood > rest * 250, String(stood));
    assert.ok(grown.size > rest * 1.06 && after === rest, `${rest} → ${grown.size} → ${after}`);
  }
});
await ok('3 a moving hand withers the marks near its path and no other; they come back', () => {
  const s = view();
  const hand = (t) => (t < 10 ? { x: 200, y: 350 } : { x: 600, y: 350 });
  const reach = (i) => i.x >= 80 && i.x <= 720 && Math.abs(i.y - 350) <= 120;
  let stood = null;
  const at = {};
  run(20, (t) => ({ s, hand: hand(t) }), {
    each: ({ t, items }) => {
      if (t < 10) stood = items;
      if ([13, 19.5].includes(t)) at[t] = new Map(items.map((i) => [i.key, i]));
    },
  });
  const hit = stood.filter((i) => at[13].get(i.key).alpha < i.alpha * 0.5);
  assert.ok(hit.length >= 5, String(hit.length));
  assert.ok(hit.every(reach));
  const far = stood.filter((i) => Math.abs(i.y - 350) > 130);
  assert.ok(far.length > 20 && far.every((i) => Math.abs(at[13].get(i.key).alpha - i.alpha) < 1));
  for (const i of hit) assert.ok(Math.abs(at[19.5].get(i.key).alpha - i.alpha) < 1, 'back by the second phrase');
});
await ok('4 the season’s warm half grows marks too, its cool half only fades them, and the two leans add', () => {
  const s = view({ count: 300 }, { seasonMinutes: 20 });
  const ends = {};
  // a hand that never rests: season alone
  const alone = { n: [], ink: [] };
  const both = { n: [], ink: [] };
  for (const [rows, at] of [
    [alone, (t) => ({ s, hand: { x: -3000 - (t % 2) * 100, y: -3000 } })],
    [both, () => ({ s })],
  ])
    run(160, at, {
      setMs: 20 * 60000,
      each: ({ t, items, dealt }) => {
        assert.ok(items.length <= dealt.length);
        if ([20, 40, 80, 120, 160].includes(t)) {
          rows.n.push(items.length);
          rows.ink.push(ink(items));
        }
      },
    });
  ends.alone = alone.n.join();
  ends.both = both.n.join();
  const [, warm, mid, cool, end] = alone.n;
  assert.ok(warm > mid * 1.08 && warm < mid * 1.16, ends.alone);
  assert.ok(cool === end && cool === mid, `${ends.alone}: no slot is open at rest or in the cool half`);
  assert.ok(alone.ink[3] < alone.ink[2] * 0.93, 'and the standing marks thin');
  assert.ok(both.n[1] > warm * 1.07, `${ends.both} over ${ends.alone}`);
  assert.equal(both.n[3], cool, 'at the cool peak full stillness adds exactly what the season takes');
});
await ok(
  '5 a locked COUNT holds no slot empty and never grows; a swarm has no slots, its count leans under the cap',
  () => {
    const locked = view({}, { lockedParams: { count: true } });
    run(40, () => ({ s: locked }), { each: ({ items, dealt }) => assert.equal(items.length, dealt.length) });
    const counts = {};
    for (const [name, lp, locks] of [
      ['free', { particleCount: 120 }, {}],
      ['locked', { particleCount: 120 }, { particleCount: true }],
      ['cap', { particleCount: 345 }, {}],
    ]) {
      const s = view({ mode: 'murmuration', ...lp }, { lockedParams: locks });
      const seen = [];
      run(40, () => ({ s }), { twin: false, each: ({ items }) => seen.push(items.length) });
      counts[name] = [seen[0], seen.at(-1), Math.max(...seen)];
    }
    assert.deepEqual(counts, { free: [120, 135, 135], locked: [120, 120, 120], cap: [345, 350, 350] });
  },
);
await ok('6 mirror images share a slot: a group grows and empties together', () => {
  const s = view({ mirror: 'x', count: 60 });
  run(40, () => ({ s }), {
    each: ({ t, items, dealt }) => {
      if (t < 8) return;
      const size = (list) => {
        const m = new Map();
        for (const i of list) m.set(/^p\d+/.exec(i.key)[0], (m.get(/^p\d+/.exec(i.key)[0]) ?? 0) + 1);
        return m;
      };
      const whole = size(dealt);
      for (const [id, n] of size(items)) assert.equal(n, whole.get(id), `${t} ${id}`);
    },
  });
});
await ok('7 a small layout keeps every mark', () => {
  for (const count of [1, 3, 5]) {
    const s = view({ count });
    run(12, () => ({ s }), { each: ({ items, dealt }) => assert.equal(items.length, dealt.length) });
  }
});
await ok('8 LIFECYCLE off: no key, no tag, and the same output with the loop’s call and without it', () => {
  for (const [mode, seasonMinutes] of [
    ['grid', 0],
    ['grid', 20],
    ['murmuration', 20],
  ]) {
    const s = view({ mode }, { lifecycle: false, seasonMinutes });
    run(12, (t) => ({ s, hand: { x: t * 60, y: 350 } }), {
      setMs: 400000,
      each: ({ input, items, dealt }) => {
        assert.ok(!('stillness' in input) && !('lifecycleSweep' in input) && !('vacancy' in (input.season ?? {})));
        assert.deepEqual(items, dealt);
      },
    });
  }
});
await ok('9 a take records the stillness it ran with and plays it back exactly', async () => {
  const s = view({ count: 60 });
  const rec = createPerformanceRecorder();
  run(44, (t) => ({ s, hand: { x: t > 41 ? 600 : 200, y: 350 } }), {
    twin: false,
    each: ({ input, out }) => {
      rec.onInput(input);
      rec.onOutput(out);
    },
  });
  const take = await unpackPerformance(await packPerformance(rec.finish()));
  assert.equal(take.version, 4);
  const log = JSON.stringify(take.inputs);
  for (const key of ['stillness', 'lifecycleSweep', 'vacancy']) assert.ok(log.includes(`"${key}"`), key);
  assert.equal(verifyPerformance(take).ok, true);
});
await ok('10 the fenced files hold the granted lines and nothing else of stillness; particles.js none', () => {
  const src = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
  const loop = src('./liveLoop.mjs');
  assert.equal((loop.match(/stillnessInput\(/g) || []).length, 1);
  assert.ok(
    loop.indexOf('...stillnessInput(') > loop.indexOf('...seasonInput('),
    'it repeats the season, so it comes after',
  );
  const resolve = src('./liveResolve.mjs');
  for (const [word, n] of [
    ['input.stillness', 3],
    ['input.lifecycleSweep', 1],
    ['composedParticles(', 1],
    ['composedSeason(', 1],
  ])
    assert.equal(resolve.split(word).length - 1, n, word);
  assert.ok(!/stillness\.mjs|vacan/i.test(src('../engine/particles.js')));
});
console.log(`liveResolve.stillness.selfcheck: ${passed} checks passed`);
