// node src/engine/gardenStack.selfcheck.mjs
// GARDEN, stacked waves (#2980): a slow wave swells an oscillator, or its top is cut flat; older takes move as they did.
import assert from 'node:assert/strict';
import { stackDeal, stackFor, stackSlope, stackWave, STACK_SHARE } from './gardenStack.mjs';
import { applyGarden, gardenOscillatePose, stackShown, waveAt, waveSlope } from './gardenOscillate.mjs';
import { travelOf, TURN_WEIGHT } from './gardenJudge.mjs';
import { LIVE_GARDEN_LAW, PHRASE_BEATS, stylePoolId, STACK_GARDEN_LAW, WATER_GARDEN_LAW } from './garden.js';
import { CANON_STACKS, canonBehavesFor } from '../data/canon/garden.js';
import { CANON_STYLE_IDS } from '../data/canon/styles.js';
import { LIVE_MOTION_LAW, lawFor } from './motionLaw.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const styles = Object.keys(CANON_STACKS);
const waveOf = (style) => canonBehavesFor(style).find((r) => r.family === 'oscillate');
const LAW = lawFor(LIVE_MOTION_LAW);
const items = CANON_STYLE_IDS.flatMap((style, s) =>
  Array.from({ length: 6 }, (_, i) => ({
    key: `p${s}-${i}`,
    style,
    x: 200 + i * 220,
    y: 80 + s * 90,
    scale: 1,
    alpha: 100,
  })),
);
const at = (t, gardenLaw) =>
  applyGarden(items, { t, seed: 7, W: 1600, H: 1131, styleOf: (it) => it.style, secPerBeat: 0.5, law: LAW, gardenLaw });

ok('never past its own peak, still at its start, and the peak slope it reports is the one it has', () => {
  for (const style of styles) {
    const stack = CANON_STACKS[style];
    const rec = waveOf(style);
    for (const P of [1, rec.periodBeats, rec.periodBeats * 2]) {
      const edge = rec.edgeBeats / P;
      const f = (t) => stackWave(waveAt(rec.wave, t / P, edge), t, stack);
      let steep = 0;
      const h = P / 4000;
      for (let t = 0; t < PHRASE_BEATS; t += h) {
        assert.ok(Math.abs(f(t)) <= (stack.peak || 1) + 1e-12);
        steep = Math.max(steep, (Math.abs(f(t + h) - f(t)) / h) * P);
      }
      const says = stackSlope(waveSlope(rec.wave, edge), P, stack);
      assert.ok(steep <= says * 1.001, `${style} at ${P}: ${steep.toFixed(2)} ≤ ${says.toFixed(2)}`);
    }
    assert.equal(f0(style), 0);
  }
  function f0(style) {
    return Math.abs(stackWave(waveAt(waveOf(style).wave, 0), 0, CANON_STACKS[style]));
  }
});
ok('swell: quiet between phrases, full in the middle; flat: a rest at the top', () => {
  const peak = (from, to, stack) => {
    let m = 0;
    for (let t = from; t < to; t += 0.01) m = Math.max(m, Math.abs(stackWave(waveAt('sine', t / 2), t, stack)));
    return m;
  };
  assert.ok(peak(0, 1, { swell: 0.8 }) < 0.25);
  assert.ok(peak(7, 9, { swell: 0.8 }) > 0.98);
  let rest = 0;
  for (let i = 0; i < 1000; i++)
    if (Math.abs(stackWave(waveAt('triangle', i / 1000), 0, { flat: 0.5 })) > 0.999) rest++;
  assert.ok(rest > 450, `${rest} of 1000 at the top`);
});
ok('a cut wave runs slower instead of shrinking: it keeps most of its travel under the speed ceiling', () => {
  for (const style of styles.filter((s) => CANON_STACKS[s].flat)) {
    const rec = waveOf(style);
    const stack = CANON_STACKS[style];
    const deal = { periodBeats: rec.periodBeats, amp: 1 };
    const slow = stackDeal(deal, stack);
    assert.equal(slow.periodBeats, rec.periodBeats * stack.slow);
    assert.equal(stackDeal(deal, null), deal);
    const speed = (P, st) => stackSlope(waveSlope(rec.wave, rec.edgeBeats / P), P, st) / P;
    assert.ok(speed(slow.periodBeats, stack) < 1.25 * speed(deal.periodBeats, null), style);
  }
});
ok('the judge reads the wave the stage shows, and the plain one for an older take', () => {
  const seen = {};
  for (const law of [WATER_GARDEN_LAW, STACK_GARDEN_LAW]) {
    applyGarden(items, {
      t: 20,
      seed: 7,
      W: 1600,
      H: 1131,
      styleOf: (it) => it.style,
      secPerBeat: 0.5,
      law: LAW,
      gardenLaw: law,
      judge: (ctx) => {
        seen[law] = ctx;
        return () => ({ amp: 1, families: ['oscillate'] });
      },
    });
  }
  const shape = { amp: 1, families: ['oscillate'] };
  let worn = 0;
  for (const style of ['japanese', 'organic', 'op', 'memphis']) {
    const rec = waveOf(style);
    const poolId = stylePoolId(style);
    for (let ph = 1; ph < 8; ph++) {
      const read = (law) => travelOf({ style, rec, amp: 1 }, ph, shape, seen[law]);
      const stack = stackShown({ seed: 7, poolId, style, gardenLaw: STACK_GARDEN_LAW }, ph);
      if (!stack) assert.equal(read(STACK_GARDEN_LAW), read(WATER_GARDEN_LAW));
      else {
        worn++;
        let peak = 0;
        const o = { rec, poolId, seed: 7, amp: 1, spread01: 0, secPerBeat: 0.5, law: LAW, stack: CANON_STACKS[style] };
        const { unitPx } = seen[STACK_GARDEN_LAW];
        for (let t = ph * PHRASE_BEATS + 1; t < (ph + 1) * PHRASE_BEATS; t += 0.02) {
          const p = gardenOscillatePose(t, { ...o, unitPx });
          const turn = TURN_WEIGHT * (Math.abs(p.dRot) / 180 + Math.abs(p.sx - 1));
          peak = Math.max(peak, Math.hypot(p.dx, p.dy) / unitPx + turn);
        }
        const says = read(STACK_GARDEN_LAW);
        // never under the stage; a little over on a wave as long as the phrase, whose top misses the swell's
        assert.ok(peak <= says * 1.001 && peak > says * 0.65, `${style} ${ph}: stage ${peak}, judge ${says}`);
      }
    }
  }
  assert.ok(worn > 8);
});
ok('DAVIS deals it: seeded, about two phrases of three, the rest plain', () => {
  let worn = 0;
  for (let ph = 0; ph < 3000; ph++) {
    const s = stackFor(1234, ph, CANON_STACKS.op);
    assert.equal(stackFor(1234, ph, CANON_STACKS.op), s);
    if (s) worn++;
  }
  assert.ok(Math.abs(worn / 3000 - STACK_SHARE) < 0.04);
  assert.equal(stackFor(1, 0, undefined), null);
});
ok('on the stage: law 10 moves as it did, law 11 differs only for the styles that wear one, and nothing jumps', () => {
  assert.equal(LIVE_GARDEN_LAW, STACK_GARDEN_LAW);
  const differ = new Set();
  let before = at(0.02, STACK_GARDEN_LAW);
  for (let t = 0.02; t < 3 * PHRASE_BEATS; t += 1 / 30) {
    const now = at(t, STACK_GARDEN_LAW);
    now.forEach((it, i) => {
      assert.ok(Math.hypot(it.x - before[i].x, it.y - before[i].y) < 45, `${it.style} at ${t.toFixed(2)}`);
    });
    before = now;
  }
  // the morph carries every pool, so the styles are compared without it: at the oscillators' own laws
  for (let t = 1; t < 3 * PHRASE_BEATS; t += 0.7) {
    const old = at(t, WATER_GARDEN_LAW);
    at(t, STACK_GARDEN_LAW).forEach((it, i) => {
      if (
        Math.abs(it.x - old[i].x) + Math.abs(it.y - old[i].y) + Math.abs((it.scale ?? 1) - (old[i].scale ?? 1)) >
        1e-9
      )
        differ.add(it.style);
    });
  }
  for (const s of differ) assert.ok(CANON_STACKS[s], s);
  assert.ok(differ.size >= 6, [...differ].join());
});
console.log(`gardenStack.selfcheck: ${n} checks passed`);
