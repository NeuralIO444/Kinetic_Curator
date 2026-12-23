// livingGround.selfcheck.mjs — the LIVING pattern: a tissue that grows across the whole stage (Matt, 2026-12-23).
//   A plan     two short lives at most at any time, each life grows without a jump, the front runs 0..1
//   B block    LIVING is on the list and hand-only, opens moving, TASTE's features do not change
//   C beat     the cords swell with a beat and settle; the stored track is untouched
//   D browser  (skipped with no Playwright browser) a still is the same picture whoever asks and however they got there;
//              one taken beside a running stage is grown in full, and is the stage's picture; it wears the palette; DRIFT 0 holds still; the light follows the sun; RELIEF and MIX show
import assert from 'node:assert/strict';
import {
  LIVING_COVER,
  LIVING_EVERY,
  LIVING_LEAD,
  LIVING_PACE,
  LIVING_RATE,
  livingAt,
  livingColors,
  livingRegion,
  livingTime,
} from '../pattern/living.mjs';
import { livingLight } from './livingGround.mjs';
import { LIVING_BEAT_LIFT, applyPatternAudio, createLivingBeat } from './patternAudio.mjs';
import {
  PATTERN_HAND_ONLY_MODES,
  PATTERN_KIND_VOCAB,
  PATTERN_TASTE_KINDS,
  defaultPattern,
  sanitizePattern,
} from '../state/patternTrack.js';
import { patternGround } from '../pattern/ground.js';
import { patternPixels } from '../pattern/patternSource.js';
import { buildSceneContract } from './sceneContract.js';

let n = 0;
const ok = (name) => {
  n++;
  console.log(`  [ok] ${name}`);
};
const PALETTE = { swatches: ['#14213d', '#e63946', '#f1a208', '#f1faee'], bg: '#0b132b' };

// ---- A
{
  const steps = new Map(); // tissue -> its steps a frame ago
  let was = { cover: 0, on: 0 };
  for (let f = 0; f < 60 * 60; f++) {
    const at = livingAt(7, f / 60);
    for (const run of [at.under, at.over]) {
      if (!run) continue;
      const before = steps.get(run.n);
      if (before === undefined) assert.ok(run.steps <= (run.n === 0 ? LIVING_LEAD * LIVING_RATE : 6), 'born young');
      else assert.ok(run.steps - before >= 4 && run.steps - before <= 6, `grows evenly (${run.steps - before})`);
      steps.set(run.n, run.steps);
    }
    if (at.over && at.cover > 0) assert.equal(at.over.n, at.under.n + 1);
    const on = at.under.n + (at.cover || 0);
    assert.ok(on - was.on >= -1e-9 && on - was.on < 0.01, 'the front never jumps');
    was = { cover: at.cover, on };
    assert.ok(at.under.steps < (LIVING_LEAD + LIVING_EVERY + LIVING_COVER + 0.1) * LIVING_RATE, 'no long lives');
  }
  assert.deepEqual(livingAt(7, 100.5), livingAt(7, 100.5));
  assert.ok(
    livingTime(0.5, 10) === 10 * LIVING_PACE && livingTime(0, 10) === 0,
    'its own slower clock; drift 0 holds it',
  );
  assert.notEqual(livingAt(7, 0).under.seed, livingAt(8, 0).under.seed);
  ok('at most two tissues at a time, each growing evenly behind a front that never jumps');
}

// ---- B
{
  assert.ok(PATTERN_KIND_VOCAB.includes('LIVING') && PATTERN_HAND_ONLY_MODES.includes('LIVING'));
  assert.equal(PATTERN_TASTE_KINDS.length, 7, "TASTE's features name the seven kinds they always did");
  const p = defaultPattern('LIVING', 5);
  assert.ok(p.drift > 0, 'it is moving when it arrives');
  assert.deepEqual(sanitizePattern(p), p);
  const c = livingColors(PALETTE);
  assert.ok(c.low.reduce((a, b) => a + b) < c.high.reduce((a, b) => a + b), 'dark valleys, light crests');
  assert.ok(livingColors({ swatches: [] }).high.length === 3, 'an empty palette still draws');
  const g = patternGround(p, PALETTE, 1000, 700);
  const seen = new Set();
  for (let x = 20; x < 1000; x += 40) for (let y = 20; y < 700; y += 40) seen.add(g.at(x, y, 6));
  assert.ok(
    [...seen].every((h) => ['#e63946', '#f1a208'].includes(h)) && seen.size === 2,
    `cord colours (${[...seen]})`,
  );
  assert.equal(patternPixels(p, PALETTE, 64, 40, 1).length, 64 * 40, 'and there is a plain drawing with no GPU');
  for (let i = 0; i < 50; i++) assert.ok(livingRegion(3, i * 0.1, i * 0.07, i) >= 0);
  ok('a hand-picked kind that opens moving, reads the palette, and leaves TASTE alone');
}

// ---- C
{
  const beat = createLivingBeat();
  const stored = defaultPattern('LIVING', 5);
  const frame = (pulse) => {
    const rl = { isPattern: true, pattern: stored };
    beat.update([rl, { isPattern: true, pattern: defaultPattern('QUILT', 1) }, { items: [] }], pulse, 1 / 60);
    return rl.pattern.hero - stored.hero;
  };
  const lifts = [];
  for (let i = 0; i < 120; i++) lifts.push(frame(i < 6 ? 1 : 0));
  const top = Math.max(...lifts);
  assert.ok(top > LIVING_BEAT_LIFT * 0.5, `up with the beat (${top})`);
  assert.ok(lifts.indexOf(top) < 8 && lifts[30] > 0.02 && lifts[119] < 0.01, 'quick in, slow settle');
  assert.ok(
    lifts.every((v, i) => i === 0 || v - lifts[i - 1] < LIVING_BEAT_LIFT * 0.35),
    'no frame snaps',
  );
  assert.equal(stored.hero, defaultPattern('LIVING', 5).hero);
  const routed = applyPatternAudio([{ isPattern: true, pattern: stored }], { drift: -1, mix: 0.2 })[0].pattern;
  assert.ok(
    routed.drift === stored.drift && routed.mix > stored.mix,
    'a route moves how it looks, not how it has grown',
  );
  ok('the cords swell with a beat and settle, and the stored track is untouched');

  const at = (x, y) => livingLight({ x, y, height: 200 }, 1000, 700);
  assert.ok(at(0, 350)[0] < -0.5 && at(1000, 350)[0] > 0.5 && at(500, 0)[1] > 0.5, 'from the side the sun is on');
  assert.ok(Math.abs(Math.hypot(...at(200, 100)) - 1) < 1e-9);
  assert.ok(livingLight(null, 1000, 700)[0] < 0, 'with no sun, over the left shoulder');
}

// ---- D
let skipped = false;
try {
  const { chromium } = await import('playwright');
  await (await chromium.launch({ args: ['--no-sandbox'] })).close();
} catch (e) {
  if (!/Executable doesn't exist|Cannot find (package|module) 'playwright'/.test(String(e?.message || e))) throw e;
  skipped = true;
}
if (!skipped) {
  const { renderViaGL, openHarnessPage, closeGlDriver } = await import('./parity/glDriver.mjs');
  const scene = (over = {}, t = 0.4, light = undefined, palette = PALETTE) => {
    const pattern = { ...defaultPattern('LIVING', 5), ...over };
    const layer = { id: 'P', type: 'pattern', visible: true, layerBlendMode: 'normal', layerOpacity: 1, pattern };
    return buildSceneContract({
      doc: { seed: 1, palette, light, layers: [layer] },
      resolvedLayers: [{ id: 'P', layer, isPattern: true, pattern, palette, t, items: [], layerOpacity: 1 }],
    });
  };
  const shot = async (...args) => {
    const { pixels } = await renderViaGL(scene(...args), { width: 200, height: 140, bg: PALETTE.bg, rawResolve: true });
    return Buffer.from(pixels);
  };
  const apart = (a, b) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;
  try {
    const first = await shot();
    const values = first.filter((_, i) => i % 4 === 1);
    assert.ok(Math.max(...values) - Math.min(...values) > 100, 'there are cords and valleys');
    const later = await shot({}, 1.2);
    assert.ok(apart(first, later) > 1, `it moves (${apart(first, later)})`);
    assert.ok(first.equals(await shot()), 'back again after another time: the same picture to the byte');
    ok('a still is the same picture however the renderer got there, and time moves it');

    assert.ok((await shot({ drift: 0 }, 1)).equals(await shot({ drift: 0 }, 9)), 'DRIFT 0 holds still');
    for (const [what, other] of [
      ['another seed', await shot({ seed: 6 })],
      ['RELIEF', await shot({ hero: 1 })],
      ['MIX', await shot({ mix: 0 })],
      ['density', await shot({ density: 5 })],
      ['the palette', await shot({}, 0.4, undefined, { ...PALETTE, swatches: ['#003300', '#00aa44', '#aaffcc'] })],
      ['the sun', await shot({}, 0.4, { x: 1100, y: 600, height: 200 })],
    ])
      assert.ok(apart(first, other) > 2, `${what} shows (${apart(first, other)})`);
    ok('DRIFT 0 holds still; seed, RELIEF, MIX, density, palette and the sun all show');

    const { page } = await openHarnessPage('/parity/glHarness.html');
    const beside = await page.evaluate(
      async ({ a, b, slow, fast, bg }) => {
        const { createLiveRenderer } = await import('../renderer.mjs');
        const live = createLiveRenderer(document.body.appendChild(document.createElement('canvas')));
        live.setAtlas(new Uint8Array(4), 1, 1, []);
        const pay = (contract) => ({ width: 200, height: 140, bg, contract, cells: {} });
        const stage = (c, n) => {
          for (let i = 0; i < n; i++) live.renderFrame(pay(c), { dprScale: 1 });
        };
        const still = (c) => live.renderFrameOffscreen(pay(c));
        const far = (x, y) => x.reduce((s, v, i) => s + Math.abs(v - y[i]), 0) / x.length;
        stage(a, 1); // one frame in, the stage has hardly begun to grow
        const early = still(a);
        stage(a, 14);
        const settled = still(a);
        const shuffled = still(b); // a seed the stage has not seen
        const stageKept = far(still(a), settled);
        stage(b, 15);
        const grown = still(b);
        stage(slow, 15);
        const turned = still(fast); // DRIFT moved just now: the still shows the stage, not a tissue that always had it
        const stageThen = still(slow);
        stage(fast, 5);
        stage(slow, 5); // DRIFT out and back: the stage has its own history now, and the still before knew nothing of it
        const back = still(slow);
        const none = createLiveRenderer(document.body.appendChild(document.createElement('canvas')));
        none.setAtlas(new Uint8Array(4), 1, 1, []);
        for (const [c, n] of [
          [slow, 15],
          [fast, 5],
          [slow, 5],
        ])
          for (let i = 0; i < n; i++) none.renderFrame(pay(c), { dprScale: 1 });
        const backAlone = none.renderFrameOffscreen(pay(slow));
        return {
          early: far(early, settled),
          shuffled: far(shuffled, grown),
          stageKept,
          other: far(settled, grown),
          turned: far(turned, stageThen),
          back: far(back, backAlone),
        };
      },
      {
        a: scene({}, 1.2),
        b: scene({ seed: 9 }, 1.2),
        slow: scene({ seed: 11, drift: 0.2 }, 1.2),
        fast: scene({ seed: 11, drift: 1 }, 1.2),
        bg: PALETTE.bg,
      },
    );
    assert.ok(beside.other > 5, `two seeds are two pictures (${beside.other})`);
    assert.deepEqual([beside.early, beside.shuffled, beside.stageKept, beside.turned, beside.back], [0, 0, 0, 0, 0]);
    ok('a still taken beside the running stage is grown in full, is what the stage shows, and leaves the stage alone');
  } finally {
    await closeGlDriver();
  }
}
console.log(`livingGround.selfcheck: ${n} checks passed${skipped ? ' (browser section skipped)' : ''}`);
