// switchEase.selfcheck.mjs — the light and FILM come on and leave smoothly.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FILM_SEC, createSwitchEase } from './switchEase.mjs';
import { EASE_SEC } from './layerEase.mjs';
import { LIGHT_DEFAULT, contractLight } from '../data/light.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const DT = 1 / 60;
const FRAMES = Math.ceil(EASE_SEC / DT) + 2;
const sun = { ...LIGHT_DEFAULT, pool: 0.4 };
const run = (e, raw, frames = FRAMES) =>
  Array.from({ length: frames }, () => {
    const l = e.light(raw);
    e.advance(DT);
    return l;
  });
const calm = (xs, most, what) => {
  for (let i = 1; i < xs.length; i++)
    assert.ok(Math.abs(xs[i] - xs[i - 1]) <= most, `${what}: ${xs[i - 1]} to ${xs[i]}`);
};

ok('S1 at rest the store light itself comes back; the first look eases nothing', () => {
  const e = createSwitchEase();
  assert.equal(e.light(sun), sun);
  const off = createSwitchEase();
  assert.equal(off.light(null), null);
  off.advance(DT);
  assert.equal(off.light(null), null);
});
ok('S2 a light that is switched on rises from the unlit picture, and one that is switched off goes back to it', () => {
  const e = createSwitchEase();
  e.light(null);
  const up = run(e, sun);
  assert.ok(up[0].intensity === 0 && up[0].ambient === 1 && up[0].pool === 0, 'plain white from all sides = unlit');
  for (const k of ['intensity', 'ambient', 'pool'])
    calm(
      up.map((l) => l[k]),
      0.04,
      k,
    );
  assert.equal(e.light(sun), sun);
  const down = run(e, null);
  assert.equal(down[0].intensity, sun.intensity);
  assert.ok(down.at(-3).ambient > 0.99);
  assert.equal(e.light(null), null);
});
ok('S3 tapped back half way it turns round where it stands', () => {
  const e = createSwitchEase();
  e.light(null);
  run(e, sun, 20);
  const here = e.light(sun).ambient;
  assert.ok(here < 0.95 && Math.abs(e.light(null).ambient - here) < 1e-9);
});
ok('S4 its place and its dials glide without overshoot; its colour runs through the colours between', () => {
  const e = createSwitchEase();
  e.light(sun);
  const next = { ...sun, x: 720, spec: 1, slot: 'swatch1' };
  const seen = run(e, next, 90);
  const xs = seen.map((l) => l.x);
  assert.equal(xs[0], sun.x);
  assert.ok(Math.max(...xs) <= 720 && seen.at(-1) === next);
  const pal = { swatches: ['#000000', '#ff0000'] };
  const g = seen.map((l) => contractLight(l, pal).color[1]);
  assert.ok(g[0] === 1 && g.at(-1) === 0);
  calm(g, 0.04, 'colour');
});
ok('S4b a colour changed again on its way, and tapped back, never jumps', () => {
  const e = createSwitchEase();
  const pal = { swatches: ['#00ff00', '#ff0000', '#0000ff'] };
  const as = (slot) => ({ ...sun, slot });
  e.light(as('swatch0'));
  const lights = [...run(e, as('swatch1'), 18), ...run(e, as('swatch2'), 12), ...run(e, as('swatch1'), 60)];
  for (const i of [0, 1, 2])
    calm(
      lights.map((l) => contractLight(l, pal).color[i]),
      0.05,
      `colour ${i}`,
    );
});
ok('S4c the shadow is thrown out from under the mark as the light comes on', () => {
  const e = createSwitchEase();
  e.light(null);
  const rise = run(e, sun).map((l) => contractLight(l, null).rise ?? 1);
  assert.equal(rise[0], 0);
  calm(rise, 0.04, 'rise');
  assert.ok(!('rise' in contractLight(sun, null)), 'a light at rest carries no such key');
});
ok('S4d a run of quick colour taps never jumps, however long it is', () => {
  const palette = { ink: '#101418', swatches: ['#e04020', '#2050e0', '#f0c020', '#20a060', '#c030a0', '#80d0f0'] };
  const e = createSwitchEase();
  e.light(sun, true);
  const seen = [];
  for (let tap = 0; tap < 14; tap++) {
    const slot = tap % 7 === 0 ? 'ink' : `swatch${(tap % 7) - 1}`;
    const raw = { ...sun, slot };
    for (let i = 0; i < 12; i++) {
      seen.push(contractLight(e.light(raw), palette).color);
      e.advance(DT);
    }
  }
  for (const c of [0, 1, 2])
    calm(
      seen.map((x) => x[c]),
      0.06,
      `channel ${c}`,
    );
});
ok('S5 a take, a still or a paused change shows the light as it is', () => {
  const e = createSwitchEase();
  e.light(null);
  assert.equal(e.knows(sun), false);
  assert.equal(e.light(sun, true), sun);
  assert.equal(e.light(sun), sun);
  run(e, null, 10);
  assert.equal(e.light(null, true), null);
});
ok('S6 FILM: one turn, and the old picture is gone when its time is up', () => {
  const e = createSwitchEase();
  assert.equal(e.filmTurned(true), false, 'the first look turns nothing');
  assert.equal(e.held(), 0);
  assert.equal(e.filmTurned(false), true);
  assert.equal(e.held(), 1);
  assert.equal(e.filmTurned(false), false);
  const seen = [];
  for (let t = 0; t < FILM_SEC + 2 * DT; t += DT) {
    seen.push(e.held());
    e.advance(DT);
  }
  calm(seen, 0.06, 'melt');
  assert.equal(e.held(), 0);
  assert.equal(e.filmTurned(true, true), false, 'a take, a still, a paused stage: at once');
  assert.equal(e.held(), 0);
});
ok('S7 wired: held before the frame is drawn, time moves only for a frame that was shown', () => {
  const loop = readFileSync(new URL('./liveLoop.mjs', import.meta.url), 'utf8');
  assert.ok(loop.includes('live.holdPresented();') && loop.includes('live.setHeld(switchEase.held());'));
  assert.ok(loop.includes('light: drawnLight,'));
  assert.ok(
    loop.includes('buildFrame(0, loopTimeMs, { chosen: true, round: opts.loop ?? null })'),
    'an export is what was chosen',
  );
  assert.ok(loop.includes('if (!paused) switchEase.advance(dtSec);'));
});
console.log(`switchEase.selfcheck: ${n} checks passed`);
