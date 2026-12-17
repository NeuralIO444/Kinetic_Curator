// node src/engine/stillnessInput.selfcheck.mjs
// teamLab TL8.2 (#2756): the live loop's one call — what the store and the loop's frame become on the recorded input.
import assert from 'node:assert/strict';
import { createStillnessInput } from './stillnessInput.mjs';
import { createSeasonArc } from './seasonArc.mjs';
import { NO_SEASON } from './seasons.mjs';
import { STILL_CAPS } from './stillness.mjs';
import { VACANCY_SHARE } from './vacancies.mjs';
import { noteTouch, touchCount } from './dishLifeTouch.mjs';

let passed = 0;
function ok(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}
console.log('stillnessInput.selfcheck');

const view = (over = {}) => ({
  lifecycle: true,
  running: true,
  seed: 7,
  kineticChapterId: 'swiss',
  kineticLanding: { seq: 1 },
  kineticVoiceId: 'v',
  ...over,
});
const quiet = () => ({ hand: null, pressed: false });
/** Hold still from 0 to `ms`, at 50 ms frames. */
const hold = (call, ms, s = view(), from = 0) => {
  let out;
  for (let t = from; t <= ms; t += 50) out = call(s, t, quiet());
  return out;
};
const make = (over = {}) => createStillnessInput({ seasonNow: () => NO_SEASON, touchesNow: () => 0, ...over });

ok('1 LIFECYCLE off adds no key, with a set running or not; one frozen object every frame', () => {
  const call = make({ seasonNow: () => ({ on: true, phase: 0.2, density: 0.1 }) });
  const first = call(view({ lifecycle: false }), 0, quiet());
  assert.deepEqual(Object.keys(first), []);
  assert.ok(Object.isFrozen(first));
  for (const lifecycle of [false, undefined, null, 1, 'true'])
    assert.equal(call(view({ lifecycle }), 60000, { hand: { x: 1, y: 1 }, pressed: true }), first);
  assert.equal(call(undefined, 0), first);
});
ok(
  '2 LIFECYCLE on, SET off: a season at rest that carries the vacancy share, the same object while nothing changes',
  () => {
    const call = make();
    const a = call(view(), 0, quiet());
    assert.deepEqual(Object.keys(a), ['season']);
    const { vacancy, phase, ...leans } = a.season;
    assert.equal(vacancy, VACANCY_SHARE);
    assert.equal(phase, 0);
    assert.ok(Object.values(leans).every((v) => v === 0));
    assert.ok(Object.isFrozen(a.season) && !('on' in a.season));
    assert.equal(call(view(), 50, quiet()).season, a.season);
  },
);
ok(
  '3 SET on: the season is the arc’s own, frame for frame, plus the share; every lean reaches the marks unchanged',
  () => {
    const arc = createSeasonArc();
    const call = make({ seasonNow: () => arc.standing() });
    const s = view({ seasonMinutes: 20, layoutParams: { count: 100 }, layers: [], paletteId: 'p' });
    let leaned = 0;
    for (let t = 0; t <= 20 * 60000; t += 1000) {
      const { season } = arc.input(s, t);
      assert.deepEqual(call(s, t, quiet()).season, { ...season, vacancy: VACANCY_SHARE });
      if (season.density > 0) leaned += 1;
    }
    assert.ok(leaned > 300);
  },
);
ok('4 holding still brings the leans; each thing the performer does in the store ends them', () => {
  for (const act of [
    { seed: 8 },
    { kineticChapterId: 'now' },
    { kineticLanding: { seq: 2 } },
    { kineticVoiceId: 'w' },
  ]) {
    const call = make();
    assert.deepEqual(hold(call, 39000).stillness, { ...STILL_CAPS });
    let out;
    for (let t = 39050; t <= 41200; t += 50) out = call(view(act), t, quiet());
    assert.equal(out.stillness?.density ?? 0, 0, JSON.stringify(act));
  }
});
ok('5 a touch on the bus, a held press and a moving hand end them; the hand’s line is named', () => {
  const bus = createStillnessInput({ seasonNow: () => NO_SEASON, touchesNow: touchCount });
  hold(bus, 39000);
  noteTouch('key');
  assert.equal(hold(bus, 41200, view(), 39050).stillness?.density ?? 0, 0);
  const press = make();
  hold(press, 39000);
  let out;
  for (let t = 39050; t <= 41200; t += 50) out = press(view(), t, { hand: null, pressed: true });
  assert.equal(out.stillness, undefined);
  const hand = make();
  hand(view(), 0, { hand: { x: 100, y: 50 }, pressed: false });
  assert.deepEqual(hand(view(), 50, { hand: { x: 300, y: 50 }, pressed: false }).lifecycleSweep, {
    x0: 100,
    y0: 50,
    x1: 300,
    y1: 50,
  });
});
ok('6 a stopped loop never begins to lean; the store is only read', () => {
  const s = Object.freeze(view({ running: false }));
  assert.equal(hold(make(), 60000, s).stillness, undefined);
});
console.log(`stillnessInput.selfcheck: ${passed} checks passed`);
