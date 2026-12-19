// node src/engine/stillness.selfcheck.mjs
// teamLab TL8.1 (#2755, epic #2717, slice #2720) — stillness grows: the pure lean. Wired by TL8.2 (#2756).
//
//   A  LIFECYCLE off is zero, exactly, and forgets
//   B  full stillness: every recorded action restarts the clock; the room's audio and a tremor do not
//   C  the ramps: density from 8 s over 30 s, regrow from 1 s full by 3 s; to the caps and no further, never a step, eased out
//   D  deterministic from recorded inputs, whatever the frame rate; the stamp is the whole record
//   E  the shared proof: season and stillness add, and the cast and governor caps are the one ceiling
//   F  the regrow lean on the lifecycle record: freed slots only, bounded, rate 1 bit for bit
//   G  movement: what a moving hand passes withers by TL3.1's record; a still hand withers nothing
//   H  the bus count, purity, who uses it
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import {
  HAND_STILL_PX,
  NO_STILLNESS,
  REGROW_IDLE_MS,
  REGROW_RAMP_MS,
  STILL_CAPS,
  STILL_RAMP_MS,
  STILL_RELEASE_MS,
  WITHER_RADIUS,
  composedCount,
  composedDensity,
  composedParticles,
  composedSeason,
  createStillness,
  regrowRate,
  stillRamp,
  stillnessAt,
  sweptBy,
} from './stillness.mjs';
import { IDLE_MS } from './dishLifePhase.mjs';
import { clearTouch, consumeTouch, noteTouch, touchCount } from './dishLifeTouch.mjs';
import { LIFECYCLE_BEATS, createLifecycle } from './lifecycle.mjs';
import { lawFor, LIVE_MOTION_LAW } from './motionLaw.mjs';
import { NO_SEASON, SEASON_CAPS, leanCount, seasonAt } from './seasons.mjs';
import { seasonItems, seasonParticles } from './seasonStage.mjs';
import { CHAPTERS } from '../data/chapters.js';
import { castForChapter } from '../data/castChapter.js';
import { PALETTES } from '../data/palettes.js';
import { QUALITY_PRESETS } from '../data/quality.js';
import { CAST_MAX } from './cast.js';

let passed = 0;
function ok(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}
console.log('stillness.selfcheck');

const FULL = IDLE_MS + STILL_RAMP_MS;
const STEP = 1000 / 60;
/** Play frames from `from` to `to`; `at(t)` gives that frame's inputs. Returns the last stamp. */
const play = (st, from, to, at = () => ({}), step = STEP, each = () => {}) => {
  let out;
  const n = Math.round((to - from) / step);
  for (let i = 0; i <= n; i++) {
    const t = from + i * step;
    out = st.input({ lifecycle: true, loopMs: t, ...at(t) });
    each(t, out);
  }
  return out;
};
const density = (out) => out.stillness?.density ?? 0;
const regrow = (out) => out.stillness?.regrow ?? 0;

// ── A ──
ok('A1 LIFECYCLE off: one frozen empty object, whatever else arrives, so the input gains no key', () => {
  const st = createStillness();
  const first = st.input({ lifecycle: false, loopMs: 0 });
  assert.deepEqual(Object.keys(first), []);
  assert.ok(Object.isFrozen(first));
  for (const lifecycle of [false, undefined, null, 0, 1, 'true'])
    for (let t = 0; t <= 5 * FULL; t += 5000)
      assert.equal(st.input({ lifecycle, loopMs: t, pressed: true, hand: { x: t, y: 0 }, touches: t }), first);
  assert.equal(st.input(), first);
  for (const k of ['regrow', 'density']) assert.ok(Object.is(NO_STILLNESS[k], 0), `${k} is +0`);
});
ok('A2 switching off at full lean is zero on that frame, and on again starts a new count', () => {
  const st = createStillness();
  assert.equal(density(play(st, 0, FULL)), STILL_CAPS.density);
  assert.deepEqual(st.input({ lifecycle: false, loopMs: FULL + 16 }), {});
  const on = FULL + 5 * IDLE_MS;
  play(st, on, on + IDLE_MS - STEP, undefined, STEP, (t, o) => {
    const why = `${t}: the time spent off is not stillness, and the old lean does not come back`;
    if (t < on + REGROW_IDLE_MS) assert.deepEqual(o, {}, why);
    assert.equal(density(o), 0, why);
  });
  assert.ok(density(play(st, on + IDLE_MS, on + FULL)) > 0);
});
ok('A3 no lean: every count, season and rate comes back as it went in', () => {
  for (const stillness of [null, undefined, NO_STILLNESS, {}, { density: NaN }, { density: -1 }]) {
    for (const n of [0, 1, 7, 150, 4.5, 9999, NaN, undefined]) {
      assert.ok(Object.is(composedCount(n, { stillness, min: 1, max: 200 }), n));
      assert.ok(Object.is(composedParticles(n, { stillness, max: 200 }), n));
    }
    const season = { density: 0.1 };
    assert.equal(composedSeason(season, stillness), season);
    assert.equal(composedSeason(null, stillness), null);
  }
  for (const r of [0, undefined, null, NaN, -3]) assert.equal(regrowRate(r), 1);
});

// ── B ──
const ACTIONS = {
  'a bus touch (pointer, key, MIDI)': (t, t0) => ({ touches: t >= t0 ? 1 : 0 }),
  'a held press': (t, t0) => ({ pressed: t >= t0 && t < t0 + STEP }),
  'a deal': (t, t0) => ({ deal: t >= t0 ? 'swiss|2' : 'swiss|1' }),
  'a roll': (t, t0) => ({ roll: t >= t0 ? '43' : '42' }),
  'a moving hand, pen up': (t, t0) => ({ hand: { x: t >= t0 ? 300 : 100, y: 100 } }),
  'a hand coming in': (t, t0) => ({ hand: t >= t0 ? { x: 100, y: 100 } : null }),
};
for (const [name, act] of Object.entries(ACTIONS))
  ok(`B1 ${name} restarts both counts, and alone ends a standing lean`, () => {
    for (const [lean, frames, window] of [
      [density, 420, IDLE_MS], // an action at 7 s, inside the 8 s window
      [regrow, 48, REGROW_IDLE_MS], // at 0.8 s, inside the 1 s window
    ]) {
      const t0 = frames * STEP;
      let first = null;
      play(
        createStillness(),
        0,
        t0 + window + 2000,
        (t) => act(t, t0),
        STEP,
        (t, o) => {
          if (first === null && lean(o) > 0) first = t;
        },
      );
      assert.ok(first > t0 + window, `${first}: a whole window after the action, not after the start`);
    }
    const grown = createStillness();
    const t1 = FULL + 60 * STEP;
    play(grown, 0, t1 - STEP, (t) => act(t, t1));
    const eased = play(grown, t1, t1 + REGROW_IDLE_MS, (t) => act(t, t1));
    assert.equal(regrow(eased), 0, 'regrow is at 0 before its window can open again');
    const after = play(grown, t1 + REGROW_IDLE_MS + STEP, t1 + STILL_RELEASE_MS + STEP, (t) => act(t, t1));
    assert.equal(density(after), 0, 'let go');
  });
ok('B2 a press held for a minute is not stillness, though nothing else moves', () => {
  play(
    createStillness(),
    0,
    60000,
    () => ({ pressed: true }),
    STEP,
    (_, o) => assert.equal(o.stillness, undefined),
  );
});
ok('B3 a trembling hand is still; a slow drift adds up to a movement', () => {
  const tremor = (t) => ({ hand: { x: 500 + 4 * Math.sin(t / 50), y: 350 + 4 * Math.cos(t / 37) } });
  assert.equal(density(play(createStillness(), 0, FULL, tremor)), STILL_CAPS.density);
  const drift = (t) => ({ hand: { x: t / 200, y: 0 } }); // 5 px a second
  play(createStillness(), 0, 60000, drift, STEP, (_, o) => assert.equal(density(o), 0));
  const slow = (t) => ({ hand: { x: t / 50, y: 0 } }); // 20 px a second: inside regrow's shorter window too
  play(createStillness(), 0, 60000, slow, STEP, (_, o) => assert.equal(o.stillness, undefined));
});
ok('B4 an empty stage never leans', () => {
  play(
    createStillness(),
    0,
    FULL,
    () => ({ hasMarks: false }),
    100,
    (_, o) => assert.deepEqual(o, {}),
  );
});

// ── C ──
ok('C1 density: nothing at 8 s, its cap 30 s later, and exactly the caps for ever after', () => {
  assert.deepEqual({ ...STILL_CAPS }, { regrow: 0.5, density: 0.12 });
  const st = createStillness();
  assert.equal(IDLE_MS, 8000);
  assert.equal(STILL_RAMP_MS, 30000);
  assert.equal(density(play(st, 0, IDLE_MS)), 0, 'no step at the window');
  assert.ok(density(play(st, IDLE_MS + STEP, FULL - 5000)) < STILL_CAPS.density, 'not before');
  assert.deepEqual(play(st, FULL - 5000 + STEP, FULL).stillness, { ...STILL_CAPS });
  const held = st.input({ lifecycle: true, loopMs: FULL + 1 });
  for (const t of [FULL + 2, 2 * FULL, 1e7, 1e9])
    assert.equal(st.input({ lifecycle: true, loopMs: t }), held, 'one resting stamp');
});
ok('C1b regrow has its own window: nothing at 1 s, full by 3 s, while density has not begun', () => {
  const st = createStillness();
  assert.equal(REGROW_IDLE_MS, 1000);
  assert.equal(REGROW_IDLE_MS + REGROW_RAMP_MS, 3000);
  assert.deepEqual(play(st, 0, 1000), {}, 'no step at its window');
  const mid = play(st, 1000 + STEP, 2000).stillness;
  assert.ok(mid.regrow > 0.2 && mid.regrow < 0.3 && mid.density === 0, JSON.stringify(mid));
  // one frame late at most: the clock wakes on a frame, not between two
  const full = play(st, 2000 + STEP, 3000 + STEP).stillness;
  assert.deepEqual(full, { regrow: STILL_CAPS.regrow, density: 0 });
  const held = st.input({ lifecycle: true, loopMs: 4000 });
  assert.equal(st.input({ lifecycle: true, loopMs: 7900 }), held, 'one resting stamp until density begins');
});
ok('C2 the longer the stillness the stronger both leans: they only rise, and no frame steps', () => {
  // the steepest a smootherstep gets is 1.875 of its mean: one frame's share of each ramp, with the rounding
  const most = { regrow: (2 * STEP) / REGROW_RAMP_MS, density: 0.005 };
  let before = NO_STILLNESS;
  let rises = 0;
  play(createStillness(), 0, FULL, undefined, STEP, (t, o) => {
    const now = o.stillness ?? NO_STILLNESS;
    for (const k of ['regrow', 'density']) {
      assert.ok(now[k] >= before[k] && now[k] <= STILL_CAPS[k], `${k} at ${t}`);
      assert.ok(now[k] - before[k] < STILL_CAPS[k] * most[k], `${k} steps at ${t}`);
    }
    if (now.density > before.density) rises += 1;
    before = now;
  });
  assert.ok(rises > 200, String(rises));
  const s = (sec) => stillRamp(sec * 1000);
  assert.ok(s(5) > 0 && s(10) > s(5) && s(20) > s(10) && s(30) === 1 && s(99) === 1);
});
ok('C3 an action eases the lean out: never a one-frame pop, only ever down, gone after the release', () => {
  const st = createStillness();
  let before = play(st, 0, FULL);
  const t0 = FULL + STEP;
  play(
    st,
    t0,
    t0 + STILL_RELEASE_MS + STEP,
    () => ({ pressed: true }), // held, so regrow's short window cannot open while density eases
    STEP,
    (_, o) => {
      for (const [k, lean] of Object.entries({ density, regrow }))
        assert.ok(
          lean(o) <= lean(before) && lean(before) - lean(o) < STILL_CAPS[k] * 0.02,
          `${k} ${lean(before)} → ${lean(o)}`,
        );
      before = o;
    },
  );
  assert.deepEqual(before, {}, 'both gone');
});
ok('C4 hostile levels, clocks and options never pass a cap', () => {
  for (const v of [9, Infinity, -1, NaN, undefined, '1'])
    for (const k of ['regrow', 'density']) {
      const got = stillnessAt(v)[k];
      assert.ok(got >= 0 && got <= STILL_CAPS[k], `${String(v)} ${k}`);
    }
  for (const rampMs of [0, -5, NaN, 1])
    for (const releaseMs of [0, -5, 1]) {
      const st = createStillness({
        idleMs: 0,
        rampMs,
        regrowIdleMs: 0,
        regrowRampMs: rampMs,
        releaseMs,
        regrowReleaseMs: releaseMs,
      });
      for (const t of [0, NaN, 5, 1e12, 3, -1e9, Infinity, 7, 1e5]) {
        const o = st.input({ lifecycle: true, loopMs: t, hand: { x: NaN, y: 0 } });
        assert.ok(density(o) >= 0 && density(o) <= STILL_CAPS.density);
        assert.ok(regrow(o) >= 0 && regrow(o) <= STILL_CAPS.regrow);
      }
    }
});
ok('C5 a loop clock that starts over starts a new count; one late frame does not', () => {
  const st = createStillness();
  play(st, 0, FULL);
  assert.equal(density(st.input({ lifecycle: true, loopMs: FULL - 500 })), STILL_CAPS.density);
  assert.deepEqual(play(st, 0, REGROW_IDLE_MS), {});
  assert.equal(density(play(st, REGROW_IDLE_MS + STEP, IDLE_MS)), 0);
});

// ── D ──
/** A recorded performance: touches, deals, a roll, a hand, with real pauses between. */
const recorded = (t) => ({
  touches: [2000, 3500, 61000, 61500].filter((x) => t >= x).length,
  deal: t >= 120000 ? 'b' : 'a',
  roll: t >= 121000 ? '2' : '1',
  hand: t > 180000 && t < 190000 ? { x: (t - 180000) / 20, y: 200 } : null,
});
const take = (step, inputs = recorded) => {
  const out = new Map();
  play(createStillness(), 0, 240000, inputs, step, (t, o) => out.set(Math.round(t * 1000), o));
  return out;
};
ok('D1 the same recorded inputs give the same leans, bit for bit', () => {
  const a = take(STEP);
  assert.deepEqual([...take(STEP)], [...a]);
  assert.ok([...a.values()].some((o) => density(o) === STILL_CAPS.density));
  assert.ok([...a.values()].some((o) => o.lifecycleSweep));
});
ok('D2 the leans belong to the recorded times, not the frame rate', () => {
  const [a, b] = [take(50), take(25)];
  let compared = 0;
  for (const [t, o] of a) {
    // the same moment, two rates: within one coarse frame of the steepest part of the release
    assert.ok(Math.abs(density(o) - density(b.get(t))) <= STILL_CAPS.density * (50 / STILL_RELEASE_MS) + 1e-4, `${t}`);
    assert.ok(Math.abs(regrow(o) - regrow(b.get(t))) <= STILL_CAPS.regrow * ((2 * 50) / REGROW_RAMP_MS) + 1e-4, `${t}`);
    compared += 1;
  }
  assert.ok(compared > 4000);
});
ok('D3 the stamp is plain numbers that survive a take’s JSON, and is absent on every frame that does not lean', () => {
  for (const o of take(STEP).values()) {
    assert.deepEqual(JSON.parse(JSON.stringify(o)), o);
    assert.ok(Object.keys(o).every((k) => k === 'stillness' || k === 'lifecycleSweep'));
    if (o.stillness) assert.ok(o.stillness.density > 0 || o.stillness.regrow > 0);
  }
});

// ── E ── the shared proof
const LEVELS = [0.01, 0.3, 0.5, 0.77, 1].map(stillnessAt);
const SEASONS = [0, 0.1, 0.25, 0.4, 0.5, 0.6, 0.75, 0.9, 1].map((p) =>
  seasonAt({ setMinutes: 20, loopMs: p * 20 * 60000 }),
);
ok('E1 the two density leans add, each at its own cap, the sum not held at either', () => {
  for (const season of SEASONS)
    for (const still of LEVELS) assert.equal(composedDensity(season, still), season.density + still.density);
  const [warm, cool] = [SEASONS[2], SEASONS[6]];
  assert.equal(composedDensity(warm, stillnessAt(1)), SEASON_CAPS.density + STILL_CAPS.density);
  assert.equal(composedDensity(cool, stillnessAt(1)), 0, 'at the cool trough full stillness gives back what it took');
  assert.equal(composedDensity({ density: 99 }, { density: 99 }), SEASON_CAPS.density + STILL_CAPS.density);
  assert.equal(composedDensity({ density: NaN }, { density: NaN }), 0);
  assert.equal(composedCount(100, { season: warm, stillness: stillnessAt(1), max: 1000 }), 124);
  assert.equal(composedParticles(100, { season: warm, stillness: stillnessAt(1), max: 1000 }), 124);
});
ok('E2 both leans on: every chapter’s cast stays in its range and under CAST_MAX', () => {
  for (const c of CHAPTERS) {
    const [min, max] = castForChapter(c.id).countRange;
    for (let n = min; n <= max; n++)
      for (const season of SEASONS)
        for (const stillness of LEVELS) {
          const got = composedCount(n, { season, stillness, min, max });
          assert.ok(Number.isInteger(got) && got >= min && got <= Math.min(max, CAST_MAX), `${c.id}: ${n} → ${got}`);
        }
  }
});
ok('E3 both leans on: every governor tier’s cap holds, and is reached, never passed', () => {
  let atCap = 0;
  for (const q of Object.values(QUALITY_PRESETS))
    for (const max of [q.maxCount, q.maxCountMirrored, q.maxParticles, q.maxParticlesGpu])
      for (const n of [0, 1, Math.floor(max / 2), Math.round(max * 0.9), max - 1, max])
        for (const season of [null, ...SEASONS])
          for (const stillness of LEVELS) {
            const whole = composedCount(n, { season, stillness, max });
            const swarm = composedParticles(n, { season, stillness, max });
            assert.ok(whole >= 0 && whole <= max && swarm >= 0 && swarm <= max, `${q.id}: ${n} of ${max}`);
            if (swarm === max && n < max) atCap += 1;
          }
  assert.ok(atCap > 0);
  const s = { season: SEASONS[2], stillness: stillnessAt(1) };
  assert.equal(composedCount(500, { ...s, max: 350 }), 500, 'past its cap already: the cap’s job, never added to');
  assert.equal(composedParticles(500, { ...s, max: 350 }), 500);
  assert.equal(composedCount(100, s), 100, 'no cap named, nothing to stay within');
  assert.equal(composedCount(100, { ...s, max: 100.5 }), 100);
});
ok('E4 no stillness: the season’s own functions answer, to the bit; a locked count holds both leans off', () => {
  for (const season of [NO_SEASON, ...SEASONS])
    for (const n of [0, 1, 99, 150, 348, 350, 400]) {
      const want = leanCount(n, season.density, { min: 0, max: 350 });
      assert.ok(Object.is(composedCount(n, { season, max: 350 }), want));
      assert.ok(Object.is(composedParticles(n, { season, max: 350 }), seasonParticles(n, season, 350)));
    }
  const locks = { particleCount: true };
  for (const stillness of [null, ...LEVELS])
    assert.equal(composedParticles(150, { season: SEASONS[2], stillness, max: 350, locks }), 150);
});
ok('E7 the swarm is never asked for a sliver of a body, which it would draw whole', () => {
  for (let n = 1; n <= 350; n++)
    for (const season of [null, ...SEASONS])
      for (const stillness of LEVELS) {
        const v = composedParticles(n, { season, stillness, max: 350 });
        const part = v - Math.floor(v);
        assert.ok(part === 0 || part > 0.009, `${n} → ${v}`);
      }
  assert.equal(composedParticles(200, { stillness: stillnessAt(1), max: 350 }), 224);
});
ok('E5 marks: stillness gives back what the cool season thinned, adds no mark and moves nothing else', () => {
  const palette = PALETTES[0];
  const items = Array.from({ length: 400 }, (_, i) => ({
    key: `p${i}`,
    x: i,
    y: 0,
    alpha: 100,
    color: palette.swatches[0],
    colorSlot: 0,
  }));
  const ink = (season) => {
    const out = seasonItems(items, { season, palette, seed: 7, bound: true });
    assert.equal(out.length, items.length);
    out.forEach((it, i) => assert.ok(it.x === i && it.alpha >= 0 && it.alpha <= 100));
    return out.reduce((t, it) => t + it.alpha, 0);
  };
  const cool = SEASONS[6];
  const inks = [null, ...LEVELS].map((still) => ink(composedSeason(cool, still)));
  for (let i = 1; i < inks.length; i++) assert.ok(inks[i] >= inks[i - 1], 'more stillness, never less ink');
  assert.ok(inks[0] < 40000 && inks.at(-1) === 40000);
  assert.equal(ink(composedSeason(SEASONS[2], stillnessAt(1))), 40000, 'warm and still: the count the artist set');
  const { density: _, ...rest } = composedSeason(cool, stillnessAt(1));
  const { density: __, ...was } = cool;
  assert.deepEqual(rest, was);
});
ok('E6 a whole SET with the performer still throughout: the sum never leaves its bounds or steps', () => {
  const st = createStillness();
  let before = null;
  for (let t = 0; t <= 20 * 60000; t += 100) {
    const o = st.input({ lifecycle: true, loopMs: t });
    const d = composedDensity(seasonAt({ setMinutes: 20, loopMs: t }), o.stillness);
    assert.ok(d >= -SEASON_CAPS.density && d <= SEASON_CAPS.density + STILL_CAPS.density);
    if (before !== null) assert.ok(Math.abs(d - before) < 0.002, `${t}`);
    before = d;
  }
});

// ── F ──
/** Beats a touched citizen takes to stand again, under a held lean. */
const backIn = (regrow, step = 1 / 64, event = 'touch') => {
  const lc = createLifecycle({ seed: 3 });
  lc.advance(0);
  lc.adopt('a');
  lc[event]('a');
  for (let i = 1; ; i++) {
    lc.advance(i * step, regrow);
    if (lc.get('a').phase === 'live') return i * step;
  }
};
ok('F1 only freed slots hurry: rest and regrow at up to 1.5 times, leaving and growing in at their own pace', () => {
  const freed = LIFECYCLE_BEATS.rest + LIFECYCLE_BEATS.regrow;
  assert.equal(backIn(0), LIFECYCLE_BEATS.scatter + freed);
  assert.ok(Math.abs(backIn(STILL_CAPS.regrow) - (LIFECYCLE_BEATS.scatter + freed / 1.5)) <= 1 / 64 + 1e-9);
  assert.ok(Math.abs(backIn(99) - backIn(STILL_CAPS.regrow)) < 1e-12, 'held at the cap');
  for (const [event, phase] of [
    ['deal', 'grow'],
    ['cut', 'wither'],
    ['touch', 'scatter'],
  ]) {
    const run = (r) => {
      const lc = createLifecycle();
      lc.advance(0);
      if (event !== 'deal') lc.adopt('a');
      lc[event]('a');
      lc.advance(1, r);
      return lc.get('a');
    };
    assert.equal(run(0.5).phase, phase);
    assert.deepEqual(run(0.5), run(0), phase);
  }
});
ok('F2 a regrow at the cap still takes at least the motion law’s floor', () => {
  const floor = lawFor(LIVE_MOTION_LAW).mixFloorBeats;
  assert.ok(Number.isFinite(floor) && LIFECYCLE_BEATS.regrow / regrowRate(99) >= floor, String(floor));
});
ok('F3 the carry stays exact under a lean: one long step lands where many short ones do', () => {
  const run = (step) => {
    const lc = createLifecycle({ seed: 3 });
    lc.advance(0);
    for (const id of ['a', 'b', 'c']) lc.adopt(id);
    lc.touch('a');
    lc.cut('b');
    for (let t = step; t <= 12; t += step) lc.advance(t, 0.5);
    return ['a', 'b', 'c'].map((id) => lc.get(id));
  };
  const [fine, coarse] = [run(1 / 16), run(12)];
  fine.forEach((g, i) => {
    assert.equal(g.phase, coarse[i].phase);
    assert.equal(g.generation, coarse[i].generation);
    assert.ok(Math.abs(g.beats - coarse[i].beats) < 1e-9);
  });
});
ok('F4 no lean is the record as it was: the same snapshot with the argument absent, 0 or junk', () => {
  const run = (...lean) => {
    const lc = createLifecycle({ seed: 9 });
    const log = [];
    for (let i = 0; i <= 600; i++) {
      lc.advance(i * 0.0371, ...lean);
      if (i % 40 === 0) lc.deal(`c${i}`);
      if (i % 70 === 0) lc.touch(`c${i - (i % 40)}`);
      if (i % 110 === 0) lc.cut('c0');
      log.push(lc.snapshotState());
    }
    return JSON.stringify(log);
  };
  const plain = run();
  for (const none of [0, undefined, null, NaN, -1]) assert.equal(run(none), plain);
  assert.notEqual(run(0.5), plain);
});
ok('F5 the window reaches a touched citizen: at 120 BPM it stands again sooner than its 4 s', () => {
  const back = (lean) => {
    const st = createStillness();
    const lc = createLifecycle({ seed: 3 });
    lc.advance(0);
    lc.adopt('a');
    lc.touch('a');
    for (let t = 0; ; t += 10) {
      const o = st.input({ lifecycle: true, loopMs: t });
      lc.advance(t / 500, lean ? regrow(o) : 0);
      if (lc.get('a').phase === 'live') return t;
    }
  };
  assert.equal(back(false), 4000);
  const t = back(true);
  assert.ok(t > 3000 && t < 3600, String(t));
});

// ── G ──
ok('G1 a moving hand names its line once; a hand at rest, trembling or gone names none', () => {
  const st = createStillness();
  const at = (loopMs, hand) => st.input({ lifecycle: true, loopMs, hand }).lifecycleSweep;
  assert.equal(at(0, { x: 100, y: 100 }), undefined, 'arriving is not a sweep');
  assert.equal(at(16, { x: 100 + HAND_STILL_PX, y: 100 }), undefined);
  assert.deepEqual(at(32, { x: 200, y: 100 }), { x0: 100, y0: 100, x1: 200, y1: 100 });
  assert.equal(at(48, { x: 200, y: 100 }), undefined);
  assert.equal(at(64, null), undefined);
  assert.equal(at(80, { x: 900, y: 100 }), undefined, 'back elsewhere: it did not cross the stage');
  assert.equal(
    createStillness().input({ lifecycle: false, loopMs: 0, hand: { x: 1, y: 1 } }).lifecycleSweep,
    undefined,
  );
});
ok('G2 near is within the radius of the line it moved along, ends included', () => {
  const sweep = { x0: 100, y0: 100, x1: 300, y1: 100 };
  assert.ok(sweptBy(sweep, 200, 100 + WITHER_RADIUS) && sweptBy(sweep, 300 + WITHER_RADIUS, 100));
  assert.ok(!sweptBy(sweep, 200, 101 + WITHER_RADIUS) && !sweptBy(sweep, 99 - WITHER_RADIUS, 100));
  for (const none of [null, undefined, { x0: 5, y0: 5, x1: 5, y1: 5 }, {}]) assert.equal(sweptBy(none, 5, 5), false);
  assert.equal(sweptBy(sweep, NaN, 100), false);
});
ok('G3 what it passed WITHERS by TL3.1’s record (the slow cut, not a scatter) and comes back', () => {
  const lc = createLifecycle({ seed: 1 });
  const at = { near: [200, 150], far: [200, 600] };
  lc.advance(0);
  for (const id of Object.keys(at)) lc.adopt(id);
  const sweep = { x0: 100, y0: 100, x1: 300, y1: 100 };
  for (const [id, [x, y]] of Object.entries(at)) if (sweptBy(sweep, x, y)) lc.cut(id);
  assert.equal(lc.get('near').phase, 'wither');
  assert.equal(lc.get('far').phase, 'live');
  lc.advance(LIFECYCLE_BEATS.wither - 0.01);
  assert.equal(lc.get('near').phase, 'wither', 'the whole slow decay');
  lc.advance(14);
  assert.equal(lc.get('near').phase, 'live');
});

// ── H ──
ok(
  'H1 the bus counts touches for a second reader: DISH LIFE taking or clearing the slot loses none; audio is not one',
  () => {
    clearTouch();
    const c0 = touchCount();
    noteTouch('pointer');
    noteTouch('key');
    assert.equal(consumeTouch().source, 'key', 'the slot works as before');
    noteTouch('midi');
    clearTouch();
    assert.equal(touchCount(), c0 + 3);
    noteTouch('audio', 1);
    noteTouch('wind');
    assert.equal(touchCount(), c0 + 3);
    clearTouch();
  },
);
ok('H2 pure: no clock, no dice, no store; the lifecycle, the loop’s call and the resolver use it', () => {
  const src = readFileSync(new URL('./stillness.mjs', import.meta.url), 'utf8').replace(
    /\/\*[\s\S]*?\*\/|\/\/.*$/gm,
    '',
  );
  assert.ok(!/Math\.random|Date\b|performance\.|setTimeout|requestAnimationFrame|window|document\.|useStore/.test(src));
  const root = new URL('../', import.meta.url);
  const users = readdirSync(root, { recursive: true })
    .map((f) => String(f).replaceAll('\\', '/'))
    .filter((f) => /\.(mjs|js|jsx)$/.test(f) && !f.endsWith('.selfcheck.mjs'))
    .filter((f) => /from '[^']*\/stillness\.mjs'/.test(readFileSync(new URL(f, root), 'utf8')));
  assert.deepEqual(users.sort(), [
    'engine/lifecycle.mjs', // TL8.1: the regrow rate
    'engine/lifecycleStage.mjs', // TL8.2 (#2756): the sweep
    'engine/stillnessInput.mjs', // TL8.2: the loop’s call
    'gl/liveResolve.mjs', // TL8.2: the composed density, at the granted sites
  ]);
});

console.log(`stillness.selfcheck: ${passed} checks passed`);
