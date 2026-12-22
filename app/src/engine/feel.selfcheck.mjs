// node src/engine/feel.selfcheck.mjs
// #2827 — the shared feel layer: the accent's shape, the styles, the dial and LOIS's cut, and a construct that wears it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  FEEL_BAR_BEATS,
  FEEL_MAX,
  FEEL_STYLES,
  FEEL_UNDER_CUT,
  OVERSHOOT,
  PUSH_BEATS,
  WIND_UP,
  accentAt,
  feelNow,
  gaitFeel,
  strokeEnvelope,
} from './feel.mjs';
import { gaitStageOptionsFor } from './gaitStage.js';
import { createGaitBlend } from './gaitBlend.js';
import { CANON_GAITS } from '../data/canon/gaits.js';
import { CANON_STYLE_IDS } from '../data/canon/styles.js';
import { cultureStrokeEnvelope, CULTURE_ANTICIPATION_WINDOW } from './cultureMotion.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const FRAME = 1 / 30; // beats per 60 fps frame at 120 BPM

ok(
  'A the accent: rest at 0, a wind-up before the bar, quick in, a slow settle past home and back, no step anywhere',
  () => {
    assert.equal(accentAt(0), 0);
    assert.equal(accentAt(-3), 0);
    const bar = FEEL_BAR_BEATS * 5;
    assert.equal(accentAt(bar + PUSH_BEATS), 1);
    assert.equal(accentAt(bar + 3.2), 0, 'home well before the next wind-up');
    assert.ok(accentAt(bar - 0.2) < 0 && accentAt(bar - 1e-6) > -WIND_UP - 1e-9);
    let low = 0;
    for (let b = PUSH_BEATS; b < 3.2; b += 0.01) low = Math.min(low, accentAt(bar + b));
    assert.ok(Math.abs(low + OVERSHOOT) < 1e-3, `it swings ${OVERSHOOT} past home (${low})`);
    const at = (v, from, dir) => {
      let b = from;
      while (dir * (accentAt(bar + b) - v) < 0) b += 0.005;
      return b;
    };
    const rise = at(0.5, 0, 1);
    const fall = at(0.5, PUSH_BEATS, -1) - PUSH_BEATS;
    assert.ok(fall > 3 * rise, `quick in (${rise.toFixed(2)}), slow settle (${fall.toFixed(2)})`);
    for (let b = 0; b < 40; b += 0.001)
      assert.ok(Math.abs(accentAt(b + 0.001) - accentAt(b)) < 0.012, `a step at ${b}`);
  },
);

ok("B the stroke is CULTURE's own, bit for bit", () => {
  const s = { anticipation: 0.37, exaggeration: 1.4, slowInOut: 2.3 };
  const w = CULTURE_ANTICIPATION_WINDOW;
  for (let p = 0; p < 1; p += 0.013) {
    const was =
      p < w
        ? -s.anticipation * s.exaggeration * Math.sin((Math.PI * p) / w)
        : Math.pow(Math.sin((Math.PI * (p - w)) / (1 - w)), s.slowInOut);
    assert.equal(cultureStrokeEnvelope(p, s), was);
  }
  assert.equal(strokeEnvelope(0, { anticipation: 1, slowInOut: 1, window: 0.2 }), -0);
});

ok('C every Canon style has a feel of its own, and a subtle one', () => {
  assert.deepEqual(Object.keys(FEEL_STYLES).sort(), [...CANON_STYLE_IDS].sort());
  for (const [id, f] of Object.entries(FEEL_STYLES)) assert.ok(f.stretch > 0 && f.stretch <= 0.1 && f.swing <= 1, id);
  const f = gaitFeel(4 + PUSH_BEATS, { style: 'memphis', feel: 1, depth01: 1 });
  assert.ok(Math.abs(f.sx * f.sy - 1) < 1e-12 && f.sy > 1, 'a stretch holds the area');
  assert.equal(gaitFeel(4.25, { style: 'nope', feel: 1 }), null);
});

ok("D the dial: absent = the style, 0 = none, capped; LOIS's cut halves it", () => {
  assert.equal(feelNow(undefined), 1);
  assert.equal(feelNow(0), 0);
  assert.equal(feelNow(9), FEEL_MAX);
  assert.equal(feelNow(undefined, 1), FEEL_UNDER_CUT);
  assert.equal(feelNow(0, 1), 0);
});

const pieces = [
  { id: 'a', parent: null, depth: 0 },
  { id: 'b', parent: 'a', depth: 1 },
  { id: 'c', parent: 'b', depth: 2 },
];
const marks = pieces.map((p, k) => ({ assetId: p.id, x: 200 + 60 * k, y: 200, rotation: 10 * k, scale: 1 }));
const tile = { assetId: 'T', key: 't' };
const pose = (beatPos, feel, style = 'memphis', gait = CANON_GAITS[style].performing) =>
  gaitStageOptionsFor(new Map([['T', { gait, bpm: 120 }]]), {
    beatPos,
    seed: 5,
    canvasW: 1000,
    canvasH: 700,
    feel,
  }).pose(marks, pieces, tile, 0);

ok('E at 0, or absent (every older take), a construct moves exactly as it did', () => {
  const opts = (feel) => ({
    beatPos: 9.1,
    seed: 5,
    canvasW: 1000,
    canvasH: 700,
    ...(feel === undefined ? {} : { feel }),
  });
  const worn = new Map([['T', { gait: CANON_GAITS.memphis.performing, bpm: 120 }]]);
  const bare = gaitStageOptionsFor(worn, opts()).pose(marks, pieces, tile, 0);
  assert.deepEqual(gaitStageOptionsFor(worn, opts(0)).pose(marks, pieces, tile, 0), bare);
  assert.ok(bare.every((m) => !('scaleY' in m) && m.rotation === marks[bare.indexOf(m)].rotation));
  assert.notDeepEqual(gaitStageOptionsFor(worn, opts(1)).pose(marks, pieces, tile, 0), bare);
});

ok('F the joints hold, the tips answer later than the trunk, and nothing jumps', () => {
  let hop = 0;
  let turn = 0;
  let was = null;
  const peak = [0, 0, 0];
  const peakAt = [0, 0, 0];
  for (let b = 16; b < 32; b += FRAME) {
    const bare = pose(b, 0);
    const felt = pose(b, FEEL_MAX);
    for (const k of [1, 2]) {
      const d = (m) => Math.hypot(m[k].x - m[k - 1].x, m[k].y - m[k - 1].y);
      assert.ok(Math.abs(d(felt) - d(bare)) < 1e-9, 'a piece keeps its distance to its parent');
    }
    const add = felt.map((m, k) => [m.x - bare[k].x, m.y - bare[k].y, m.rotation - bare[k].rotation]);
    if (was)
      add.forEach((a, k) => {
        hop = Math.max(hop, Math.hypot(a[0] - was[k][0], a[1] - was[k][1]));
        turn = Math.max(turn, Math.abs(a[2] - was[k][2]));
      });
    was = add;
    if (b < 19)
      felt.forEach((m, k) => {
        if (m.scaleY / m.scale > peak[k]) {
          peak[k] = m.scaleY / m.scale;
          peakAt[k] = b;
        }
      });
  }
  assert.ok(
    peakAt[0] < peakAt[1] && peakAt[1] < peakAt[2],
    `trunk first, tips last: ${peakAt.map((v) => v.toFixed(2))}`,
  );
  assert.ok(hop < 6 && turn < 6, `at the dial's top: ${hop.toFixed(2)} px and ${turn.toFixed(2)} degrees a frame`);
  console.log(`   feel 200%: at most ${hop.toFixed(2)} px and ${turn.toFixed(2)} degrees added in a frame`);
});

ok('G a quiet gait wears less of it, and a still one none', () => {
  const off = (kind) => {
    const g = CANON_GAITS.memphis[kind];
    const a = pose(16 + PUSH_BEATS, 1, 'memphis', g);
    return Math.abs((a[0].rotation || 0) - marks[0].rotation);
  };
  assert.ok(off('idle') > 0 && off('idle') < 0.5 * off('performing'));
  assert.equal(off('still'), 0);
});

ok('G2 a gait that eases into another takes its feel along, with no step at either end', () => {
  const pack = new Map();
  const at = (mix, feel) => {
    const gait = CANON_GAITS.memphis.performing;
    pack.set('T', {
      gait,
      bpm: 120,
      style: [
        ['techno', 1 - mix],
        ['memphis', mix],
      ],
    });
    const o = { beatPos: 16 + 2 * PUSH_BEATS, seed: 5, canvasW: 1000, canvasH: 700, feel };
    return gaitStageOptionsFor(pack, o).pose(marks, pieces, tile, 0)[2].rotation;
  };
  let was = at(0, 1);
  const whole = Math.abs(at(1, 1) - was);
  for (let m = 0.02; m <= 1.0001; m += 0.02) {
    const now = at(Math.min(1, m), 1);
    assert.ok(Math.abs(now - was) < 0.05 * whole, `a step of ${Math.abs(now - was)} at ${m}`);
    was = now;
  }
  assert.ok(whole > 0.5, 'the two styles do differ');
});

ok('G3 swapped again, or sent to still, half way through an ease: the feel never jumps', () => {
  const T0 = 32 / 2; // seconds at 120 BPM: a downbeat, so the ease runs through the accent
  for (const [second, at] of [
    [CANON_GAITS.organic.performing.id, 0.2],
    [null, 0.2],
    [CANON_GAITS.techno.performing.id, 0.3],
  ]) {
    const blend = createGaitBlend();
    const wear = (id) => (id ? { bpm: 120, a: [['T', id]] } : undefined);
    const turns = [];
    let made = 0;
    for (let s = T0 - 1; s < T0 + 1.5; s += 1 / 120) {
      const id = s < T0 ? CANON_GAITS.techno.performing.id : s < T0 + at ? CANON_GAITS.memphis.performing.id : second;
      const worn = blend.step(wear(id), s);
      if (Array.isArray(worn?.get('T')?.style)) made = Math.max(made, worn.get('T').style.length);
      const o = { driverSec: s, beatPos: s * 2, seed: 5, canvasW: 1000, canvasH: 700, feel: 1 };
      turns.push(worn ? gaitStageOptionsFor(worn, o).pose(marks, pieces, tile, 0)[2].rotation : marks[2].rotation);
    }
    let step = 0;
    for (let i = 1; i < turns.length; i++) step = Math.max(step, Math.abs(turns[i] - turns[i - 1]));
    assert.ok(step < 1.6, `${second}: ${step.toFixed(2)} degrees in a 120th of a second`);
    assert.ok(made >= 2);
  }
});

ok('H wired: the loop stamps the frame, the resolver reads only the stamp', () => {
  const loop = readFileSync(new URL('../gl/liveLoop.mjs', import.meta.url), 'utf8');
  assert.ok(
    loop.includes('gaitFeel: feelNow(feelDial, s.lockedParams?.feel ? 0 : stageClear)'),
    'a lock wins over the cut',
  );
  const resolve = readFileSync(new URL('../gl/liveResolve.mjs', import.meta.url), 'utf8');
  assert.ok(resolve.includes('feel: input.gaitFeel ?? 0,'));
});

console.log(`feel.selfcheck: ${n} checks passed`);
