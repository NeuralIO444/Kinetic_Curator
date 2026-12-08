// node src/curator/castTaste.selfcheck.mjs
// #2605 (Casting C10) — TASTE judges the hierarchy; a failing frame earns exactly one step per phrase, to its owner;
// chapter ranges and locks are respected; CAST off hands nothing.
import assert from 'node:assert/strict';
import { scoreHierarchy, tasteStep, createCastTaste, TASTE_ROOM_STEP } from './castTaste.mjs';
import { startCastTaste, getCastSteps } from './castTasteLive.js';
import { emit, Events } from '../composition/eventBus.js';
import { CAST_CONTRAST_MAX, CAST_SUPPORT_STEP, supportStepFor } from '../engine/cast.js';

let n = 0;
const ok = (m) => console.log(`  ok ${++n} — ${m}`);

const hero = (slot, kind, x, y) => ({ slot, kind, assetId: `a-${slot}`, x, y, scale: 1, room: 0.3 });
const mk = (specs) => ({
  v: 1,
  lead: 'h0',
  heroes: specs.map((s) => hero(s.slot, s.kind || 'construct', s.x, s.y)),
  zones: specs.map((s) => ({ x: s.x, y: s.y, r: s.r })),
});
const GOOD = mk([
  { slot: 'h0', x: 200, y: 200, r: 100 },
  { slot: 'h1', x: 600, y: 200, r: 60 },
  { slot: 'h2', x: 400, y: 500, r: 60 },
]);
const CROWDED = mk([
  { slot: 'h0', x: 200, y: 200, r: 100 },
  { slot: 'h1', x: 330, y: 200, r: 60 }, // gap 330-200-100-60 = -30: overlaps the lead
]);
const FLAT = mk([
  { slot: 'h0', x: 200, y: 200, r: 70 },
  { slot: 'h1', x: 600, y: 200, r: 64 }, // lead 70/64 = 1.09 < 1.25: no hierarchy
]);
const TYPE_CROWDED = {
  ...mk([
    { slot: 'h0', kind: 'type', x: 200, y: 200, r: 100 },
    { slot: 'h1', x: 330, y: 200, r: 60 },
  ]),
};
const RANGE = { countRange: [1, 5], roomRange: [0.2, 0.6] };

{
  assert.equal(scoreHierarchy(GOOD).pass, true);
  assert.equal(scoreHierarchy(null).pass, true, 'no cast (CAST off) has nothing to judge');
  assert.deepEqual(scoreHierarchy(CROWDED).fails, ['clearance']);
  assert.deepEqual(scoreHierarchy(FLAT).fails, ['dominance']);
  assert.deepEqual(scoreHierarchy(TYPE_CROWDED).fails, ['typeRoom']);
  ok('the judge scores dominance, clearance and type room; a clean frame passes');
}
{
  const s1 = tasteStep({ cast: CROWDED, count: 3, room: 0.35, range: RANGE });
  assert.deepEqual(
    [s1.owner, s1.key, s1.delta],
    ['lois', 'room', TASTE_ROOM_STEP],
    'LOIS: a crowded frame gets room first',
  );
  const atCap = tasteStep({ cast: CROWDED, count: 3, room: 0.6, range: RANGE });
  assert.deepEqual(
    [atCap.owner, atCap.key, atCap.delta],
    ['lois', 'count', -1],
    'room at the chapter ceiling → one fewer hero',
  );
  assert.equal(
    tasteStep({ cast: CROWDED, count: 1, room: 0.6, range: RANGE }),
    null,
    'both at the chapter range: no step past it',
  );
  const d = tasteStep({ cast: FLAT, count: 3, room: 0.35, range: RANGE });
  assert.deepEqual([d.owner, d.key, d.delta], ['davis', 'contrast', 1], 'DAVIS: a flat hierarchy gets a contrast step');
  assert.equal(
    tasteStep({ cast: FLAT, count: 3, room: 0.35, steps: { contrast: CAST_CONTRAST_MAX }, range: RANGE }),
    null,
    'contrast is capped',
  );
  assert.equal(tasteStep({ cast: GOOD, count: 3, room: 0.35, range: RANGE }), null, 'a passing frame gets no step');
  ok('LOIS steps room then count, DAVIS steps contrast; never past the chapter range or the cap');
}
{
  const lockedRoom = tasteStep({ cast: CROWDED, count: 3, room: 0.35, range: RANGE, locked: { castRoom: true } });
  assert.deepEqual(
    [lockedRoom.key, lockedRoom.delta],
    ['count', -1],
    'a locked room dial is not stepped (the count is)',
  );
  assert.equal(
    tasteStep({ cast: CROWDED, count: 3, room: 0.35, range: RANGE, locked: { castRoom: true, castCount: true } }),
    null,
    'locks win',
  );
  ok('a locked dial is never stepped');
}
{
  const t = createCastTaste();
  assert.equal(t.onBar(1, { cast: CROWDED, count: 3, room: 0.35, range: RANGE }), null, 'no verdict mid-phrase');
  assert.equal(t.onBar(3, { cast: CROWDED, count: 3, room: 0.35, range: RANGE }), null);
  const a = t.onBar(4, { cast: CROWDED, count: 3, room: 0.35, range: RANGE });
  assert.ok(a, 'a failing frame earns a step on the phrase boundary');
  assert.equal(t.onBar(4, { cast: CROWDED, count: 3, room: 0.4, range: RANGE }), null, 'one step per phrase');
  assert.deepEqual(t.steps(), { count: 0, room: TASTE_ROOM_STEP, contrast: 0 });
  const b = t.onBar(8, { cast: CROWDED, count: 3, room: 0.4, range: RANGE });
  assert.ok(b && t.steps().room === TASTE_ROOM_STEP * 2, 'the next phrase, the next step');
  t.press();
  assert.equal(t.stamp(), null, 'a press is a new deal: the steps clear');
  assert.equal(createCastTaste().stamp(), null, 'no step → no stamp (the older input shape)');
  ok('exactly one step per failing phrase, none mid-phrase; a press clears; no step → no stamp');
}
{
  // the live driver: CAST off → no steps, however the frame fails
  let on = false;
  const stop = startCastTaste({
    isOn: () => on,
    getCtx: () => ({ cast: CROWDED, count: 3, room: 0.35, range: RANGE }),
  });
  emit(Events.CLOCK_BAR, { bar: 4, bpm: 120 });
  assert.equal(getCastSteps(), null, 'CAST off → no steps');
  on = true;
  emit(Events.CLOCK_BAR, { bar: 5, bpm: 120 });
  assert.equal(getCastSteps(), null, 'off the boundary → none');
  emit(Events.CLOCK_BAR, { bar: 8, bpm: 120 });
  assert.deepEqual(
    getCastSteps(),
    { count: 0, room: TASTE_ROOM_STEP, contrast: 0 },
    'CAST on, on the boundary: one step',
  );
  stop();
  assert.equal(getCastSteps(), null, 'stopping clears');
  ok('the live driver: CAST off → no steps; on → one step on the phrase boundary');
}
{
  assert.equal(supportStepFor(0), CAST_SUPPORT_STEP);
  assert.ok(supportStepFor(2) < CAST_SUPPORT_STEP && supportStepFor(99) === supportStepFor(CAST_CONTRAST_MAX));
  ok('contrast steps lower the supporting scale, capped; 0 is today');
}
console.log(`castTaste.selfcheck: ${n} checks ok`);
