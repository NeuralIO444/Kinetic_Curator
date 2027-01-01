// garden.selfcheck.mjs — GARDEN GD0 (#2836): the behaviour record, pools, the seeded draw and the take stamp. Nothing on
// stage yet (law 0 = off), so every check here is pure data.
//
//   A door     kc-behave/1: a known family or null; forgiving inside (clamps, enum defaults); the id always recomputed,
//              content-addressed (same behaviour, same id; key order never matters); the morph trip fits the phrase.
//   B list     re-validated, de-duplicated by id, capped at MAX_BEHAVE_RECORDS (newest kept); banking is idempotent.
//   C Canon    every Canon style has three behaviours, one per family, each a fixed point of the door; wild in shape,
//              slow in time (period ≥ 1 beat, edges ≥ the floor, oscillator amplitudes under the modest caps).
//   D pools    every item joins its style's pool and its cast role's pool; members sorted; order-independent.
//   E draw     the `garden` channel is registered (noise group); a draw is deterministic, in [0, 1), and its own stream.
//   F stamps   absent = off; since GD1 the live law is 1, so a recorded take names garden 1; an off take carries no key;
//              a newer law is refused by name.
import assert from 'node:assert/strict';
import {
  BEHAVE_KIND,
  BEHAVE_FAMILY_IDS,
  MAX_BEHAVE_RECORDS,
  MIN_PERIOD_BEATS,
  MIN_EDGE_BEATS,
  PHRASE_BEATS,
  TARGET_RANGES,
  sanitizeBehave,
  sanitizeBehaveRecords,
  bankBehaveRecord,
  behaveIdFor,
  gardenPools,
  castRoleOf,
  stylePoolId,
  rolePoolId,
  gardenDraw,
  GARDEN_CHANNEL,
  GARDEN_LAW_VERSION,
  LIVE_GARDEN_LAW,
  gardenStamp,
  checkGardenStamp,
} from './garden.js';
import { CANON_BEHAVES, CANON_GARDEN_CAPS, canonBehavesFor } from '../data/canon/garden.js';
import { CANON_STYLE_IDS } from '../data/canon/styles.js';
import { STRING_CHANNEL_GROUPS, hashU01 } from './kernel/rng.js';
import { checkPerformance, createPerformanceRecorder } from '../gl/performanceFile.mjs';
import { parseProject, serializeProject } from '../state/projectDocument.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

const OSC = {
  kind: BEHAVE_KIND,
  name: 'bob',
  canon: 'swiss',
  family: 'oscillate',
  targets: { y: 0.2 },
  wave: 'sine',
  periodBeats: 4,
};

ok('A door: kind, name and a known family, or null', () => {
  assert.equal(sanitizeBehave(null), null);
  assert.equal(sanitizeBehave({ ...OSC, kind: 'kc-behave/2' }), null);
  assert.equal(sanitizeBehave({ ...OSC, name: '  ' }), null);
  assert.equal(sanitizeBehave({ ...OSC, family: 'teleport' }), null);
  assert.equal(sanitizeBehave({ ...OSC, family: 'toString' }), null, 'no prototype families');
  assert.equal(sanitizeBehave({ ...OSC, targets: {} }), null, 'an oscillator that moves nothing is not one');
  assert.equal(sanitizeBehave({ ...OSC, targets: { y: 0 } }), null);
  assert.deepEqual([...BEHAVE_FAMILY_IDS], ['oscillate', 'follow', 'morph', 'weave']);
});

ok('A door: forgiving inside — clamps, enum defaults, unknown fields dropped', () => {
  const b = sanitizeBehave({
    ...OSC,
    targets: { y: 99, z: 1, rot: -5 },
    wave: 'zigzag',
    periodBeats: 0.01,
    edgeBeats: 0,
    extra: 1,
  });
  assert.equal(b.targets.y, TARGET_RANGES.y);
  assert.ok(!('rot' in b.targets), 'a negative clamps to 0, and a zero target moves nothing');
  assert.ok(!('z' in b.targets) && !('extra' in b));
  assert.equal(b.wave, 'sine');
  assert.equal(b.periodBeats, MIN_PERIOD_BEATS, 'slow in time (G3): never under a beat');
  assert.equal(b.edgeBeats, MIN_EDGE_BEATS, 'rounded edges (G13)');
  assert.equal(sanitizeBehave({ ...OSC, canon: 'vaporwave' }).canon, null);
  assert.equal(sanitizeBehave({ ...OSC, parent: 'behave:nothex' }).parent, null);
});

ok('A door: the id is content-addressed and always recomputed', () => {
  const a = sanitizeBehave(OSC);
  assert.match(a.id, /^behave:[0-9a-f]{16}$/);
  const shuffled = Object.fromEntries(Object.entries(OSC).reverse());
  assert.equal(sanitizeBehave(shuffled).id, a.id, 'key order never matters');
  assert.equal(sanitizeBehave({ ...OSC, id: 'behave:0000000000000000' }).id, a.id, 'a claimed id is ignored');
  assert.notEqual(sanitizeBehave({ ...OSC, periodBeats: 8 }).id, a.id);
  assert.equal(behaveIdFor(a), a.id);
  assert.deepEqual(sanitizeBehave(a), a, 'the door is a fixed point');
});

ok('A door: the morph trip fits the phrase (G12)', () => {
  const m = (morph) => sanitizeBehave({ kind: BEHAVE_KIND, name: 'm', family: 'morph', morph }).morph;
  const a = m({ layout: 'spiral', outBeats: 6, holdBeats: 9, backBeats: 6 });
  assert.equal(a.outBeats + a.holdBeats + a.backBeats, PHRASE_BEATS, 'hold gives way first');
  assert.equal(a.holdBeats, 4);
  const b = m({ outBeats: 16, holdBeats: 4, backBeats: 16 });
  assert.deepEqual([b.outBeats, b.holdBeats, b.backBeats], [8, 0, 8]);
  assert.equal(m({ layout: 'hex' }).layout, 'grid');
});

ok('B list: re-validated, de-duplicated, capped; banking is idempotent', () => {
  const recs = sanitizeBehaveRecords([OSC, OSC, { nope: 1 }, { ...OSC, name: 'b' }]);
  assert.equal(recs.length, 2);
  const many = Array.from({ length: MAX_BEHAVE_RECORDS + 5 }, (_, i) => ({ ...OSC, name: `r${i}` }));
  const capped = sanitizeBehaveRecords(many);
  assert.equal(capped.length, MAX_BEHAVE_RECORDS);
  assert.equal(capped.at(-1).name, `r${MAX_BEHAVE_RECORDS + 4}`, 'newest kept');
  const bank = bankBehaveRecord([], OSC);
  assert.equal(bank.length, 1);
  assert.equal(bankBehaveRecord(bank, OSC), bank, 'already banked: the SAME list');
  assert.equal(bankBehaveRecord(bank, { nope: 1 }), bank);
});

ok('C Canon: four behaviours per style, one per family, each a door fixed point', () => {
  assert.deepEqual(Object.keys(CANON_BEHAVES), [...CANON_STYLE_IDS]);
  const ids = new Set();
  for (const style of CANON_STYLE_IDS) {
    const recs = canonBehavesFor(style);
    assert.deepEqual(
      recs.map((r) => r.family),
      ['oscillate', 'follow', 'morph', 'weave'],
      style,
    );
    for (const r of recs) {
      assert.equal(r.canon, style);
      assert.deepEqual(sanitizeBehave(r), { ...r }, `${style} ${r.family} is exactly what a project could store`);
      assert.ok(!ids.has(r.id), 'no two Canon behaviours collide');
      ids.add(r.id);
      if (r.periodBeats !== undefined) assert.ok(r.periodBeats >= MIN_PERIOD_BEATS && r.edgeBeats >= MIN_EDGE_BEATS);
      if (r.targets)
        for (const [ch, v] of Object.entries(r.targets))
          assert.ok(v > 0 && v <= CANON_GARDEN_CAPS[ch], `${style} ${ch}`);
      if (r.morph) assert.ok(r.morph.outBeats + r.morph.holdBeats + r.morph.backBeats <= PHRASE_BEATS);
    }
  }
  assert.deepEqual(canonBehavesFor('vaporwave'), []);
  assert.ok(Object.isFrozen(CANON_BEHAVES) && Object.isFrozen(CANON_BEHAVES.swiss[0]));
});

ok('D pools: style and cast-role pools, sorted and order-independent', () => {
  const items = [
    { key: 'b', style: 'swiss', castLead: true },
    { key: 'a', style: 'swiss', castSlot: 2 },
    { key: 'c', style: 'organic' },
    { key: 'd', style: 'vaporwave' },
    { key: 7 },
  ];
  const styleOf = (it) => it.style;
  const pools = gardenPools(items, styleOf);
  const byId = Object.fromEntries(pools.map((p) => [p.id, p.members]));
  assert.deepEqual(byId[stylePoolId('swiss')], ['a', 'b']);
  assert.deepEqual(byId[stylePoolId('organic')], ['c']);
  assert.ok(!(stylePoolId('vaporwave') in byId), 'an unknown style joins no style pool');
  assert.deepEqual(byId[rolePoolId('lead')], ['b']);
  assert.deepEqual(byId[rolePoolId('supporting')], ['a']);
  assert.deepEqual(byId[rolePoolId('ground')], ['c', 'd']);
  assert.deepEqual(gardenPools([...items].reverse(), styleOf), pools, 'the same pools however the stage was ordered');
  assert.deepEqual(
    pools.map((p) => p.id),
    pools.map((p) => p.id).sort(),
  );
  assert.equal(castRoleOf({ castSlot: 0 }), 'supporting');
  assert.equal(castRoleOf(null), 'ground');
  assert.deepEqual(gardenPools(null), []);
});

ok('E draw: the garden channel is registered, deterministic, its own stream', () => {
  assert.equal(GARDEN_CHANNEL, 'garden');
  assert.equal(STRING_CHANNEL_GROUPS.garden, 'noise');
  const xs = Array.from({ length: 256 }, (_, i) => gardenDraw(12345, i));
  for (const x of xs) assert.ok(x >= 0 && x < 1);
  assert.deepEqual(
    Array.from({ length: 256 }, (_, i) => gardenDraw(12345, i)),
    xs,
  );
  assert.ok(new Set(xs).size > 250, 'distinct draws');
  assert.notEqual(gardenDraw(12345, 0), hashU01(12345, 'gait', 0), 'not the gait stream');
  assert.notEqual(gardenDraw(12346, 0), xs[0]);
});

ok('F stamps: absent = off; the live law is 15 (multi-channel beat); laws 1–15 all replay; newer refused', () => {
  assert.equal(GARDEN_LAW_VERSION, 15);
  assert.equal(LIVE_GARDEN_LAW, 15, 'multi-channel per-mark beat mover');
  assert.deepEqual(gardenStamp(0), {});
  assert.deepEqual(gardenStamp(), { garden: 15 });
  assert.deepEqual(gardenStamp(1), { garden: 1 });
  assert.throws(() => gardenStamp(16), /not a known GARDEN law/);
  assert.equal(checkGardenStamp(undefined), 0);
  assert.equal(checkGardenStamp(1), 1, 'a GD1 take still replays');
  assert.equal(checkGardenStamp(2), 2);
  assert.equal(checkGardenStamp(3), 3);
  assert.equal(checkGardenStamp(4), 4);
  assert.equal(checkGardenStamp(5), 5);
  assert.equal(checkGardenStamp(6), 6);
  assert.equal(checkGardenStamp(7), 7);
  assert.equal(checkGardenStamp(8), 8);
  assert.equal(checkGardenStamp(9), 9);
  assert.equal(checkGardenStamp(10), 10);
  assert.equal(checkGardenStamp(11), 11);
  assert.equal(checkGardenStamp(12), 12);
  assert.equal(checkGardenStamp(13), 13);
  assert.equal(checkGardenStamp(14), 14);
  assert.equal(checkGardenStamp(15), 15);
  for (const bad of [0, 16, '1', null, true]) assert.throws(() => checkGardenStamp(bad), /not a stampable GARDEN law/);
  const rec = createPerformanceRecorder();
  rec.onInput({ seed: 1 });
  rec.onOutput({});
  const take = rec.finish();
  assert.equal(take.garden, 15, 'a take recorded now names its garden');
  checkPerformance(take);
  const off = createPerformanceRecorder({ garden: 0 });
  off.onInput({ seed: 1 });
  off.onOutput({});
  assert.ok(!('garden' in off.finish()), 'an off take carries no key');
  assert.throws(() => checkPerformance({ ...take, garden: 16 }), /GARDEN/);
  const proj = serializeProject({});
  assert.ok(!('garden' in proj), 'projects carry nothing: GARDEN is on for every project (G9, G27)');
  assert.equal(parseProject(proj).ok, true);
  const refused = parseProject({ ...proj, garden: 16 });
  assert.equal(refused.ok, false);
  assert.match(refused.error, /GARDEN/);
});

console.log(`garden.selfcheck: ok (${n} checks)`);
