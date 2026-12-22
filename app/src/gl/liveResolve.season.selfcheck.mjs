// node src/gl/liveResolve.season.selfcheck.mjs
// teamLab TL7.2 (#2750) — the season on the resolved stage, end to end: the arc's input through the real resolver.
//
//   1..2  off: no key, and the stage is the stage without any of this; a season at rest changes nothing either
//   3     a whole 20-minute set inside one chapter, on a compressed clock: warm and full, then cool and sparse, then home, no step
//   4     a 20-minute set in which the performer lands chapters by hand (the real KINETIC press): no step once each landing has settled
//   5..6  a lock wins layer by layer; the governor's cap holds; bloom leans in the FX entry
//   7     a take: the season is an optional key of the recorded input, PERFORMANCE_VERSION stands, and it plays back exactly
//   8     the fenced files hold exactly the granted lines
//   9..10 TL8.2 (#2756): checks 3 and 5 again under FULL stillness. The two density leans add (Matt's ruling 3 on #2755), so stillness
//         gives the cool half back exactly what it thins, and the caps stay the one ceiling
//
// "No step" is measured against the same stage with no season, frame by frame: what the base picture does on its own (a glide, a
// respawn) is not the season's. One test frame is one second of the set, sixty times coarser than the instrument runs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createLiveResolver } from './liveResolve.mjs';
import {
  PERFORMANCE_VERSION,
  createPerformanceRecorder,
  packPerformance,
  unpackPerformance,
  verifyPerformance,
} from './performanceFile.mjs';
import { withResolveTap } from './resolveTap.mjs';
import { startPlayback, stopPlayback } from './playback.mjs';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';
import { createSeasonArc, seasonInput, standingSeason } from '../engine/seasonArc.mjs';
import { hexToRgb255Strict } from '../engine/colorHex.mjs';
import { STILL_CAPS } from '../engine/stillness.mjs';
import { swatchWarmth } from '../data/swatchWeights.js';
import { useStore } from '../state/store.js';

let passed = 0;
async function ok(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}
console.log('liveResolve.season.selfcheck');

const SET_MS = 20 * 60000;
const L = (id, extra = {}) => ({ id, name: id, visible: true, layerBlendMode: 'normal', layerOpacity: 1, ...extra });
const FX = L('fx', {
  type: 'fx',
  effects: [{ kind: 'bloom', params: { gate: 0.08, intensity: 1, radius: 24, soften: 0.35 } }],
});
const view = (over = {}) => ({
  layers: [L('a'), FX],
  activeLayerId: 'a',
  layerSnapshots: {},
  seed: 1234,
  seedOffsets: null,
  paletteId: 'praystation',
  paletteOverrides: null,
  userPalettes: [],
  layoutParams: { ...DEFAULT_LAYOUT_PARAMS, mode: 'grid', count: 160, particleCount: 120 },
  caGrid: null,
  enabledAssets: null,
  assetWeightOverrides: {},
  customAssets: [],
  lockedParams: {},
  kineticChapterId: 'swiss',
  seasonMinutes: 20,
  ...over,
});
/**
 * Frames left out after a landing. The landing's own glide hands marks from the old picture to the new; it does so with or without a
 * season, but on slightly different frames, so a frame-by-frame difference there is the landing's and not the season's.
 */
const LANDING_GLIDE = 60;
/** The loop's part of an input, at test frame f (a real frame's dt, so the living motion is the instrument's). */
const frame = (s, f) => ({
  ...s,
  quality: 'high',
  batchPaused: false,
  focusSwap: false,
  loopTimeMs: f * 16.7,
  dtSec: 1 / 60,
  perfClampOverride: null,
  perfTier1: false,
  assetThin: false,
  slowRender: false,
  scaleMul: 1,
  alphaBoost: 0,
  effectiveScale: [0.5, 1.5],
  effectiveAlpha: [20, 100],
  phraseWrapGen: 0,
  attractor: null,
});
const contentOf = (out) => out.find((e) => !e.isFx).items;
const idOf = (i) => i.key ?? `b${i.seedOffset}`;
const gap = (a, b) => {
  const p = hexToRgb255Strict(a);
  const q = hexToRgb255Strict(b);
  return p && q ? Math.max(...p.map((v, k) => Math.abs(v - q[k]))) : 0;
};
const heat = (items) => items.reduce((s, i) => s + (swatchWarmth(i.color) ?? 0.5), 0) / items.length;
const ink = (items) => items.reduce((s, i) => s + i.alpha, 0);

/** Run views (a function of the frame) with and without the season; what the season did, and its largest single step. */
function compare(viewAt, frames, input) {
  const on = createLiveResolver();
  const off = createLiveResolver();
  const rows = [];
  let prev = null;
  const most = { color: 0, alpha: 0, place: 0 };
  for (let f = 0; f <= frames; f++) {
    const { s, gliding = false } = viewAt(f);
    const base = frame(s, f);
    const stamp = input(s, (f / frames) * SET_MS);
    const a = contentOf(on.resolveLayers({ ...base, ...stamp }));
    const b = new Map(contentOf(off.resolveLayers(base)).map((i) => [idOf(i), i]));
    const now = new Map();
    for (const i of a) {
      const id = idOf(i);
      const j = b.get(id);
      const was = prev?.get(id);
      now.set(id, { i, j });
      if (!j) continue;
      if (i.key) most.place = Math.max(most.place, Math.hypot(i.x - j.x, i.y - j.y));
      if (!was?.j || gliding) continue;
      if (was.j.color === j.color) most.color = Math.max(most.color, gap(i.color, was.i.color));
      if (was.j.alpha === j.alpha) most.alpha = Math.max(most.alpha, Math.abs(i.alpha - was.i.alpha));
    }
    prev = now;
    rows.push({
      season: stamp.season,
      n: a.length,
      warm: heat(a) - heat([...b.values()]),
      ink: ink(a) / ink([...b.values()]),
    });
  }
  return { rows, most };
}

await ok('1 SET off: the input gains nothing, so the stage is the stage it was', () => {
  const arc = createSeasonArc();
  const s = view({ seasonMinutes: 0 });
  assert.deepEqual({ ...frame(s, 1), ...arc.input(s, 999) }, frame(s, 1));
});
await ok('2 a season at rest is no season: frame for frame the same output', () => {
  const rest = { season: { phase: 1, temperature: 0, density: 0, bloom: 0, content: 0 } };
  for (const mode of ['grid', 'poisson', 'murmuration', 'swarm', 'hype']) {
    const a = createLiveResolver();
    const b = createLiveResolver();
    const s = view({ layoutParams: { ...DEFAULT_LAYOUT_PARAMS, mode, count: 60, particleCount: 60 } });
    for (let f = 0; f < 40; f++)
      assert.deepEqual(a.resolveLayers({ ...frame(s, f), ...rest }), b.resolveLayers(frame(s, f)), `${mode} ${f}`);
  }
});
await ok('3 a whole set inside one chapter: it warms, cools, thins and comes home, and nothing steps', () => {
  for (const mode of ['grid', 'poisson', 'fibonacci', 'murmuration', 'hype']) {
    const s = view({ layoutParams: { ...DEFAULT_LAYOUT_PARAMS, mode, count: 160, particleCount: 120 } });
    const arc = createSeasonArc();
    const { rows, most } = compare(
      () => ({ s }),
      1200,
      (v, t) => arc.input(v, t),
    );
    const [start, warm, , cool, end] = [0, 300, 600, 900, 1200].map((f) => rows[f]);
    assert.ok(warm.warm > 0.005 && cool.warm < -0.005, `${mode}: warm ${warm.warm}, cool ${cool.warm}`);
    assert.ok(Math.abs(start.warm) < 1e-9 && Math.abs(end.season.temperature) === 0, mode);
    const swarm = mode === 'murmuration' || mode === 'hype';
    if (swarm) assert.ok(warm.n > start.n && cool.n < start.n, `${mode}: ${start.n} → ${warm.n} → ${cool.n}`);
    else {
      assert.ok(
        rows.every((r) => r.n === start.n),
        `${mode}: no mark is ever added or removed`,
      );
      assert.ok(
        Math.abs(warm.ink - 1) < 1e-9 && cool.ink < 0.97 && Math.abs(end.ink - 1) < 1e-9,
        `${mode}: ${cool.ink}`,
      );
      assert.equal(most.place, 0, `${mode}: no mark moves`);
    }
    assert.ok(most.color <= 24, `${mode}: a channel moved ${most.color} of 255 in a second`);
    assert.ok(most.alpha <= 12, `${mode}: opacity moved ${most.alpha} of 100 in a second`);
    console.log(
      `      ${mode}: colour ${most.color}/255, opacity ${most.alpha.toFixed(1)}/100 at most in one second of the set`,
    );
  }
});
await ok(
  '4 a set whose chapters the performer lands by hand: no step once a landing has settled, and only the presses land',
  () => {
    const S = () => useStore.getState();
    useStore.setState(useStore.getInitialState(), true);
    S().setSeasonMinutes(20);
    S().kineticLookPass();
    const chapters = [S().kineticChapterId];
    let standing = S();
    const viewAt = (f) => {
      const landed = f > 0 && f % 150 === 0 && f < 1200;
      assert.equal(S(), standing, 'between presses nothing writes the store');
      if (landed) {
        S().kineticLookPass();
        standing = S();
        chapters.push(S().kineticChapterId);
      }
      const {
        seed,
        seedOffsets,
        paletteId,
        paletteOverrides,
        userPalettes,
        layoutParams,
        enabledAssets,
        customAssets,
        caGrid,
      } = S();
      const { layers, layerSnapshots, activeLayerId, lockedParams, kineticChapterId, kineticLanding, kineticVoiceId } =
        S();
      return {
        gliding: f >= 150 && f % 150 < LANDING_GLIDE,
        s: view({
          ...{
            seed,
            seedOffsets,
            paletteId,
            paletteOverrides,
            userPalettes,
            layoutParams,
            enabledAssets,
            customAssets,
            caGrid,
          },
          ...{ layers, layerSnapshots, activeLayerId, lockedParams, kineticChapterId, kineticLanding, kineticVoiceId },
        }),
      };
    };
    const { rows, most } = compare(viewAt, 1200, seasonInput);
    assert.equal(chapters.length, 8);
    assert.ok(new Set(chapters).size > 1, chapters.join());
    // one body of a full swarm (350) fades in or out over about four seconds at the year's steepest: 26 of 100 a second
    assert.ok(most.color <= 24 && most.alpha <= 30, JSON.stringify(most));
    assert.equal(rows.at(-1).season.phase, 1);
    assert.equal(standingSeason().density, 0);
    assert.ok(
      rows.some((r) => r.season.temperature > 0.19) && rows.some((r) => r.season.temperature < -0.19),
      'landings release nothing',
    );
    console.log(`      ${chapters.join(' → ')}: colour ${most.color}/255, opacity ${most.alpha.toFixed(1)}/100`);
  },
);
await ok('5 a lock wins on its own layer, and the governor’s cap holds', () => {
  const season = { phase: 0.75, temperature: 0, density: -0.12, bloom: 0, content: 0 };
  const run = (over, lean = season) => {
    const r = createLiveResolver();
    return contentOf(r.resolveLayers({ ...frame(view(over), 0), season: lean }));
  };
  const plain = contentOf(createLiveResolver().resolveLayers(frame(view(), 0)));
  assert.ok(ink(run({})) < ink(plain) * 0.97);
  assert.deepEqual(run({ lockedParams: { count: true } }), plain);
  const swarm = (over, lean) =>
    run(
      { layoutParams: { ...DEFAULT_LAYOUT_PARAMS, mode: 'murmuration', particleCount: 345, ...over.lp }, ...over },
      lean,
    ).length;
  assert.ok(swarm({}) < 345);
  assert.equal(swarm({ lockedParams: { particleCount: true } }), 345);
  assert.equal(swarm({}, { ...season, density: 0.12 }), 350, 'the high tier’s cap');
});
await ok('6 a standing bloom leans in its FX entry; the layer record is untouched', () => {
  const r = createLiveResolver();
  const bloom = (b) =>
    r.resolveLayers({ ...frame(view(), 0), season: { phase: 0.25, bloom: b } }).find((e) => e.isFx).layer;
  assert.equal(bloom(0.2).effects[0].params.intensity, 1.2);
  assert.equal(bloom(-0.2).effects[0].params.intensity, 0.8);
  assert.equal(bloom(0), FX);
  assert.equal(FX.effects[0].params.intensity, 1);
});
await ok('7 a take records its season and plays it back exactly, whatever the dial says now', async () => {
  const arc = createSeasonArc();
  const s = view({ layoutParams: { ...DEFAULT_LAYOUT_PARAMS, mode: 'murmuration', count: 60, particleCount: 60 } });
  const record = (inputOf) => {
    const rec = createPerformanceRecorder();
    const r = createLiveResolver();
    const shown = [];
    for (let f = 0; f < 180; f++) {
      const input = { ...frame(s, f), ...inputOf(f) };
      rec.onInput(input);
      const out = r.resolveLayers(input);
      rec.onOutput(out);
      shown.push(
        contentOf(out)
          .map((i) => i.color)
          .join(),
      );
    }
    return { take: rec.finish(), shown };
  };
  for (let t = 0; t <= 200000; t += 100) arc.input(s, t);
  const { take, shown } = record((f) => arc.input(s, 200000 + f * 500));
  assert.equal(take.version, PERFORMANCE_VERSION);
  assert.equal(PERFORMANCE_VERSION, 4, 'the season is an optional key, never a new format');
  const back = await unpackPerformance(await packPerformance(take));
  assert.ok(verifyPerformance(back).ok, 'every checkpoint');
  assert.ok(JSON.stringify(back.inputs).includes('"season"'));
  // through the live seam, with the dial off
  const tapped = withResolveTap(createLiveResolver);
  assert.ok(startPlayback(back));
  try {
    for (let f = 0; f < 180; f++)
      assert.equal(
        contentOf(tapped.resolveLayers(frame(s, f)))
          .map((i) => i.color)
          .join(),
        shown[f],
        `frame ${f}`,
      );
  } finally {
    stopPlayback();
    tapped.dispose();
  }
  const old = record(() => ({})).take;
  assert.ok(!JSON.stringify(old).includes('season"'), 'an off take carries no season key');
});
await ok('8 the fenced files read the season at the granted sites and nowhere else', () => {
  const lines = (f) =>
    readFileSync(new URL(f, import.meta.url), 'utf8')
      .split('\n')
      .filter((l) => /season/i.test(l)).length;
  assert.equal(lines('./liveLoop.mjs'), 2);
  // TL8.2 (#2756): the swarm's count and the marks read the composed leans; GARDEN GD7 (#2843): the judge reads the
  // season's phase (its import comment and its frame call, two lines); Beat clock BC5 (#2817): a layer's basis hands its locks
  // from the function that makes it to the loop (two lines)
  assert.equal(lines('./liveResolve.mjs'), 14);
  assert.equal(lines('../engine/particles.js'), 0);
});
await ok('9 check 3 under full stillness: the leans add, the cool half thins nothing, and still nothing steps', () => {
  const stillness = { ...STILL_CAPS };
  for (const mode of ['grid', 'poisson', 'fibonacci', 'murmuration', 'hype']) {
    const s = view({ layoutParams: { ...DEFAULT_LAYOUT_PARAMS, mode, count: 160, particleCount: 120 } });
    const arc = createSeasonArc();
    const { rows, most } = compare(
      () => ({ s }),
      1200,
      (v, t) => ({ ...arc.input(v, t), stillness }),
    );
    const [start, warm, , cool, end] = [0, 300, 600, 900, 1200].map((f) => rows[f]);
    assert.ok(warm.warm > 0.005 && cool.warm < -0.005, `${mode}: stillness leaves the colour lean alone`);
    if (mode === 'murmuration')
      assert.deepEqual(
        [start.n, warm.n, cool.n, end.n],
        [135, 149, 120, 135],
        'the count each half asks for, plus 12 %',
      );
    else if (mode === 'hype') assert.ok(warm.n > start.n && cool.n < start.n && end.n === start.n, mode);
    else {
      assert.ok(
        rows.every((r) => r.n === start.n && Math.abs(r.ink - 1) < 1e-9),
        `${mode}: full stillness cancels the whole of the cool half’s thinning`,
      );
      assert.equal(most.place, 0, `${mode}: no mark moves`);
    }
    assert.ok(most.color <= 24 && most.alpha <= 12, `${mode}: ${JSON.stringify(most)}`);
  }
  // half the stillness, half the thinning: they add, neither stands down
  const inkAt = (density) => {
    const season = { phase: 0.75, temperature: 0, density: -0.12, bloom: 0, content: 0 };
    const s = view();
    const r = createLiveResolver();
    return ink(contentOf(r.resolveLayers({ ...frame(s, 0), season, stillness: { regrow: 0, density } })));
  };
  const [none, half, full] = [0, 0.06, 0.12].map(inkAt);
  assert.ok(none < half && half < full, `${none} ${half} ${full}`);
});
await ok(
  '10 check 5 under full stillness: a lock still wins on its own layer, and the governor’s cap still holds',
  () => {
    const season = { phase: 0.75, temperature: 0, density: -0.12, bloom: 0, content: 0 };
    const run = (over, lean = season) =>
      contentOf(
        createLiveResolver().resolveLayers({ ...frame(view(over), 0), season: lean, stillness: { ...STILL_CAPS } }),
      );
    const plain = contentOf(createLiveResolver().resolveLayers(frame(view(), 0)));
    assert.deepEqual(run({}), plain, 'the cool peak and full stillness: the picture as dealt');
    assert.deepEqual(run({ lockedParams: { count: true } }), plain);
    const swarm = (over, lean) =>
      run({ layoutParams: { ...DEFAULT_LAYOUT_PARAMS, mode: 'murmuration', particleCount: 345 }, ...over }, lean)
        .length;
    assert.equal(swarm({}), 345);
    for (const density of [0, 0.06, 0.12]) assert.equal(swarm({}, { ...season, density }), 350, 'the one ceiling');
    assert.equal(swarm({ lockedParams: { particleCount: true } }, { ...season, density: 0.12 }), 345);
  },
);

console.log(`liveResolve.season.selfcheck: ${passed} checks passed`);
