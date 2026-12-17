// node src/engine/seasonArc.selfcheck.mjs
// teamLab TL7.2 (#2750) — the performed arc: the set's clock, the override law (a user change or lock wins), what the take records,
// and the deal lean. Driven with plain store views; the store, the project and the resolver have their own suites.
import assert from 'node:assert/strict';
import {
  SEASON_GLIDE_MS,
  createSeasonArc,
  seasonDealLean,
  seasonInput,
  restartSeason,
  standingSeason,
} from './seasonArc.mjs';
import { NO_SEASON, SEASON_CAPS, SET_MINUTES } from './seasons.mjs';

let passed = 0;
function ok(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}
console.log('seasonArc.selfcheck');

const MIN = 60000;
const bloom = (intensity) => [{ id: 'fx', effects: [{ kind: 'bloom', params: { intensity } }] }];
const view = (o = {}) => ({
  seasonMinutes: 20,
  seed: 1,
  activeLayerId: 'a',
  paletteId: 'bone',
  paletteOverrides: null,
  paletteLocks: {},
  layoutParams: { count: 120, particleCount: 100 },
  layers: bloom(1),
  kineticChapterId: 'swiss',
  kineticLanding: { seq: 1 },
  kineticVoiceId: null,
  ...o,
});
/** Run an arc from t0 to t1 (ms) on one view, 100 ms a frame; the last input. */
function play(arc, s, t0, t1) {
  let got = null;
  for (let t = t0; t <= t1; t += 100) got = arc.input(s, t);
  return got;
}
const warm = () => {
  const arc = createSeasonArc();
  play(arc, view(), 0, 5 * MIN);
  return arc;
};

ok('1 SET off adds no key at all and reads as NO_SEASON; one frozen object every frame', () => {
  const arc = createSeasonArc();
  const first = arc.input(view({ seasonMinutes: 0 }), 0);
  for (const seasonMinutes of [0, undefined, null, 33, '20', NaN]) {
    const got = arc.input(view({ seasonMinutes }), 5 * MIN);
    assert.equal(got, first);
    assert.deepEqual(Object.keys({ ...got }), []);
    assert.equal(arc.standing(), NO_SEASON);
  }
});
ok('2 the dial runs the arc: capped leans at the warm peak, the same at any set length', () => {
  for (const m of SET_MINUTES.filter(Boolean)) {
    const arc = createSeasonArc();
    const { season } = play(arc, view({ seasonMinutes: m }), 0, (m * MIN) / 4);
    assert.equal(season.phase, 0.25);
    for (const k of ['temperature', 'density', 'bloom']) assert.equal(season[k], SEASON_CAPS[k], `${k}, ${m} min`);
    assert.deepEqual(Object.keys(season), ['phase', 'temperature', 'density', 'bloom', 'content']);
  }
});
ok('3 the end of a set holds: phase 1, every lean home at 0, for as long as it stands', () => {
  const arc = createSeasonArc();
  const end = play(arc, view(), 0, 21 * MIN);
  assert.deepEqual(end.season, { phase: 1, temperature: 0, density: 0, bloom: 0, content: 0 });
  assert.equal(
    play(arc, view(), 21 * MIN, 30 * MIN),
    end,
    'one object while nothing changes: the take’s log stays quiet',
  );
});
ok('4 a whole set, frame by frame, has no step', () => {
  const arc = createSeasonArc();
  let before = arc.input(view(), 0).season;
  const most = {};
  for (let t = 16; t <= 20 * MIN; t += 16) {
    const now = arc.input(view(), t).season;
    for (const k of Object.keys(now))
      most[k] = Math.max(most[k] ?? 0, Math.abs(now[k] - before[k]) / (SEASON_CAPS[k] ?? 1));
    before = now;
  }
  for (const [k, v] of Object.entries(most)) assert.ok(v > 0 && v < 0.002, `${k} moved ${v} of its cap in a frame`);
});
ok('5 a user change releases that lean and only that one, gliding, and it stays released', () => {
  for (const [k, change] of [
    ['density', { layoutParams: { count: 140, particleCount: 100 } }],
    ['density', { layoutParams: { count: 120, particleCount: 60 } }],
    ['temperature', { paletteId: 'ink' }],
    ['temperature', { paletteOverrides: { swatches: ['#ff0000'] } }],
    ['bloom', { layers: bloom(0.4) }],
  ]) {
    const arc = warm();
    const s = view(change);
    const t0 = 5 * MIN + 100;
    const first = arc.input(s, t0).season;
    assert.ok(first[k] < SEASON_CAPS[k] && first[k] > SEASON_CAPS[k] * 0.9, `${k} lets go gently`);
    const after = play(arc, s, t0 + 100, t0 + SEASON_GLIDE_MS + 100).season;
    assert.equal(after[k], 0, `${k} is the performer’s`);
    for (const other of ['temperature', 'density', 'bloom'])
      if (other !== k) assert.ok(after[other] > SEASON_CAPS[other] * 0.95, `${other} goes on`);
    assert.equal(play(arc, s, t0 + 5000, 9 * MIN).season[k], 0, 'minutes later, still');
  }
});
ok('6 a deal takes the released lean up again: a new seed, a landing, a new Voice', () => {
  for (const deal of [
    { seed: 2 },
    { kineticLanding: { seq: 2 } },
    { kineticChapterId: 'bauhaus' },
    { kineticVoiceId: 'v' },
  ]) {
    const arc = warm();
    const mine = { layoutParams: { count: 140, particleCount: 100 } };
    play(arc, view(mine), 5 * MIN + 100, 5 * MIN + 10000);
    assert.equal(arc.standing().density, 0);
    const back = arc.input(view({ ...mine, ...deal }), 5 * MIN + 10100).season.density;
    assert.ok(back > 0 && back < 0.01, 'gliding back, not snapping');
    play(arc, view({ ...mine, ...deal }), 5 * MIN + 10200, 5 * MIN + 16000);
    assert.ok(arc.standing().density > 0.1, JSON.stringify(deal));
  }
});
ok('7 values that arrive with a deal are the deal’s, not an override', () => {
  const arc = warm();
  const dealt = view({ seed: 9, paletteId: 'ink', layoutParams: { count: 60, particleCount: 40 }, layers: bloom(0.5) });
  const after = play(arc, dealt, 5 * MIN + 100, 5 * MIN + 10000).season;
  for (const k of ['temperature', 'density', 'bloom']) assert.ok(after[k] > SEASON_CAPS[k] * 0.9, k);
});
ok('8 focusing another layer is not a change, and does not undo one', () => {
  const arc = warm();
  const b = { activeLayerId: 'b', paletteId: 'ink', layoutParams: { count: 30, particleCount: 10 } };
  const after = play(arc, view(b), 5 * MIN + 100, 5 * MIN + 10000).season;
  assert.ok(after.density > 0.11 && after.temperature > 0.19);
  const touched = { ...b, layoutParams: { count: 31, particleCount: 10 } };
  play(arc, view(touched), 5 * MIN + 10100, 5 * MIN + 15000);
  assert.equal(play(arc, view(), 5 * MIN + 15100, 5 * MIN + 20000).season.density, 0);
});
ok('9 a locked swatch holds the temperature lean off while it is locked', () => {
  const arc = warm();
  const t = play(arc, view({ paletteLocks: { 2: true } }), 5 * MIN + 100, 5 * MIN + 5000).season;
  assert.ok(t.temperature === 0 && t.density > 0.11);
  assert.ok(play(arc, view({ paletteLocks: { 2: false } }), 5 * MIN + 5100, 5 * MIN + 10000).season.temperature > 0.19);
});
ok('10 no bloom in the stack, no bloom lean; no chapter, no content lean', () => {
  const arc = createSeasonArc();
  const s = play(arc, view({ layers: [{ id: 'a' }], kineticChapterId: null }), 0, 8 * MIN).season;
  assert.ok(s.bloom === 0 && s.content === 0 && s.temperature > 0);
});
ok(
  '11 the loop clock: pausing holds the set, a dropped frame costs nothing, a clock that starts over does not restart it',
  () => {
    const arc = warm();
    const here = arc.standing().phase;
    for (let i = 0; i < 100; i++) arc.input(view(), 5 * MIN);
    assert.equal(arc.standing().phase, here);
    arc.input(view(), 5 * MIN - 16);
    arc.input(view(), 5 * MIN);
    assert.equal(arc.standing().phase, here);
    arc.input(view(), 0);
    assert.equal(arc.standing().phase, here);
    assert.equal(play(arc, view(), 0, 5 * MIN).season.phase, 0.5);
  },
);
ok(
  '12 a new length begins a new set without a step; SET off mid-set is zero at once; a loaded project begins at the beginning',
  () => {
    const arc = warm();
    const s = arc.input(view({ seasonMinutes: 40 }), 5 * MIN + 100).season;
    assert.ok(s.phase === 0 && s.temperature > 0.19, 'the phase starts over, the lean glides');
    assert.equal(
      play(arc, view({ seasonMinutes: 40 }), 5 * MIN + 200, 5 * MIN + 5000).season.temperature < 0.001,
      true,
    );
    const b = warm();
    assert.deepEqual(Object.keys(b.input(view({ seasonMinutes: 0 }), 5 * MIN + 100)), []);
    const c = warm();
    c.restart();
    assert.equal(c.standing(), NO_SEASON);
    assert.deepEqual(c.input(view(), 9 * MIN).season, { phase: 0, temperature: 0, density: 0, bloom: 0, content: 0 });
  },
);
ok('13 the arc only reads: a frozen view runs a whole set', () => {
  const s = view();
  const freeze = (o) => (o && typeof o === 'object' ? (Object.values(o).forEach(freeze), Object.freeze(o)) : o);
  play(createSeasonArc(), freeze(s), 0, 21 * MIN);
});
ok(
  '14 the deal lean: only with a season running and a chapter with a style; it favours that chapter’s own, bans nothing',
  () => {
    const mid = { on: true, phase: 0.5 };
    assert.equal(seasonDealLean('swiss', NO_SEASON), null);
    for (const none of [null, undefined, 'now', 'nope']) assert.equal(seasonDealLean(none, mid), null);
    for (const phase of [0, 1])
      assert.equal(seasonDealLean('swiss', { on: true, phase }), null, 'a season at rest deals as before');
    const lean = seasonDealLean('swiss', mid);
    assert.equal(lean({ style: 'swiss' }), 1.5);
    assert.equal(lean({ style: 'grunge', family: 'nope' }), 1);
    assert.ok(seasonDealLean('swiss', { on: true, phase: 0.2 })({ style: 'swiss' }) < 1.5);
  },
);
ok('15 the instrument’s own arc: the loop writes it, the readout reads it, a load restarts it', () => {
  assert.equal(standingSeason(), NO_SEASON);
  for (let t = 0; t <= 3 * MIN; t += 100) seasonInput(view(), t);
  assert.equal(standingSeason().phase, 0.15);
  assert.ok(Object.isFrozen(standingSeason()));
  restartSeason();
  assert.equal(standingSeason(), NO_SEASON);
});

console.log(`seasonArc.selfcheck: ${passed} checks passed`);
