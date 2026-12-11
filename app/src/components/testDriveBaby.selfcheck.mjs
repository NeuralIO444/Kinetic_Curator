// testDriveBaby.selfcheck.mjs — TEST DRIVE T3 (issue 2344): the baby preview in the WetLab test drive.
//   node src/components/testDriveBaby.selfcheck.mjs
//
// Ruling §1.2 as amended (Matt, 2026-12-11, option A): the performer picks TWO bank creatures to make a trio with the
// creature on the card; the child is bred through breedCreature and never banked. Pins: the picks and the choices; a
// trio short of two distinct bank creatures previews nothing; the preview is breedCreature's child of the trio under
// the project seed — the very baby the BREED button would bank — whatever order the picks come in; the child wears its
// parent's gait (the same object), moves on the beat, and holds the rest pose under reduced motion; nothing is written.
import assert from 'node:assert/strict';
import { ASSETS } from '../data/assets/index.js';
import { assembleCreature, creatureTile } from '../engine/creatureAssembler.js';
import { breedCreature, sourceRecord, BREED_PARENTS } from '../engine/creatureBreed.js';
import { sanitizeOverlay } from '../assets/overlay.js';
import { useStore } from '../state/store.js';
import {
  sketchInstancesAt,
  testDriveOf,
  testDriveBaby,
  testDriveBabyChoices,
  testDriveGaitFor,
  TEST_DRIVE_BABY_PICKS,
  TEST_DRIVE_BABY_SCALE,
  TEST_DRIVE_KINDS,
  TEST_DRIVE_MOODS,
} from './cultivate.model.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n += 1;
  console.log(`  ok ${n} — ${name}`);
};
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const points = [
  { x: 50, y: 8, role: 'H' },
  { x: 10, y: 60, role: 'L' },
  { x: 90, y: 60, role: 'L' },
];
const SEED = 2344;
const bodies = ['org_blob_01', 'org_pod_02', 'org_leaf_02'].map((id) => ASSETS.find((a) => a.id === id));
assert.ok(bodies.every(Boolean), 'the fixture bodies are in the pool');
const bank = bodies.map((a, i) => assembleCreature({ assetId: a.id, points, seed: SEED + i }));
assert.equal(new Set(bank.map((r) => r.id)).size, 3, 'three distinct banked creatures');
const [self, a, b] = bank;
const assetOf = (id) => ASSETS.find((x) => x.id === id) || null;

ok('the performer picks two bank creatures (the trio less the card); the baby is half the parent', () => {
  assert.equal(BREED_PARENTS, 3);
  assert.equal(TEST_DRIVE_BABY_PICKS, 2);
  assert.equal(TEST_DRIVE_BABY_SCALE, 0.5);
  assert.deepEqual(
    testDriveBabyChoices(bank, self.id).map((r) => r.id),
    [a.id, b.id],
    'every bank creature but the card, in bank order',
  );
  assert.deepEqual(testDriveBabyChoices(null, self.id), []);
});

ok('short of two distinct bank creatures, nothing is previewed', () => {
  for (const picks of [[], [a.id], [a.id, ''], [a.id, a.id], [self.id, a.id], ['nobody', a.id], null]) {
    const r = testDriveBaby(self, picks, bank, SEED);
    assert.equal(r.status, 'pick', JSON.stringify(picks));
    assert.equal(r.child, null);
  }
  assert.equal(testDriveBaby(null, [a.id, b.id], bank, SEED).status, 'pick');
});

ok("the preview is breedCreature's child of the trio under the project seed, in any pick order", () => {
  const r = testDriveBaby(self, [a.id, b.id], bank, SEED);
  assert.equal(r.status, 'ok');
  const trio = [self, a, b].map((x) => sourceRecord({ kind: 'creature', record: x }, SEED));
  assert.ok(eq(r.child, breedCreature(trio, SEED)), 'the same child the engine breeds');
  assert.deepEqual([...r.child.lineage.parents].sort(), [self.id, a.id, b.id].sort(), 'its lineage is the trio');
  assert.ok(![self.id, a.id, b.id].includes(r.child.id), 'a new creature, not a parent');
  assert.ok(eq(testDriveBaby(self, [b.id, a.id], bank, SEED).child, r.child), 'pick order does not matter');
  assert.ok(eq(testDriveBaby(self, [a.id, b.id], bank, SEED).child, r.child), 'deterministic');
  assert.ok(!eq(testDriveBaby(self, [a.id, b.id], bank, SEED + 1).child, r.child), 'the seed is the project’s');
  assert.ok(creatureTile(r.child, assetOf(r.child.body)), 'the baby can be drawn');
});

ok('a trio breedCreature declines is refused, and shows no baby', () => {
  const broken = { id: 'cr-broken', kind: 'nope' };
  const r = testDriveBaby(self, [a.id, broken.id], [...bank, broken], SEED);
  assert.equal(r.status, 'refused');
  assert.equal(r.child, null);
});

ok("the baby wears its parent's gait — the same gait object, in every kind and mood", () => {
  const { child } = testDriveBaby(self, [a.id, b.id], bank, SEED);
  const [ctile] = sanitizeOverlay([creatureTile(child, assetOf(child.body))]);
  const selfBody = assetOf(self.body);
  for (const kind of TEST_DRIVE_KINDS)
    for (const mood of TEST_DRIVE_MOODS) {
      const wearing = testDriveGaitFor(self, selfBody, { kind, mood });
      const [ptile] = sanitizeOverlay([creatureTile(self, selfBody)]);
      const parent = testDriveOf(ptile, selfBody, { kind, mood, driverSec: 1 }, self);
      const d = testDriveOf(ctile, assetOf(child.body), { kind, mood, wearing, driverSec: 1 }, child);
      assert.equal(d.gait, wearing.gait, `${kind} × ${mood}: the baby wears the handed gait`);
      assert.deepEqual(d.gait, parent.gait, `${kind} × ${mood}: which is the parent's`);
      assert.equal(d.style, parent.style);
      assert.deepEqual(d.mult, parent.mult);
    }
});

const babyEnv = () => {
  const { child } = testDriveBaby(self, [a.id, b.id], bank, SEED);
  return {
    child,
    env: { record: child, bodyAsset: assetOf(child.body), stageIds: ['org_pod_02', 'org_leaf_02'], seed: SEED },
  };
};

ok('the baby moves with the gait on the beat; still adds nothing', () => {
  const { child, env } = babyEnv();
  const wearing = testDriveGaitFor(self, assetOf(self.body), { kind: 'performing', mood: 'bred' });
  const at = (kind, t, w = wearing) =>
    JSON.stringify(sketchInstancesAt({ ...env, testDrive: { kind, mood: 'bred', wearing: w, driverSec: t } }, t));
  const frames = [0.3, 0.9, 1.6, 2.4].map((t) => at('performing', t));
  assert.ok(frames.length > 0 && JSON.parse(frames[0]).length > 0, 'the baby sketches');
  assert.ok(new Set(frames).size > 1, 'the baby moves over the beats');
  const still = testDriveGaitFor(self, assetOf(self.body), { kind: 'still', mood: 'bred' });
  assert.equal(at('still', 1.3, still), JSON.stringify(sketchInstancesAt(env, 1.3)), 'still: nothing over its play');
  assert.ok(child);
});

ok('reduced motion: the baby holds the rest pose', () => {
  const { env } = babyEnv();
  const wearing = testDriveGaitFor(self, assetOf(self.body), { kind: 'performing', mood: 'bred' });
  const rest = JSON.stringify(sketchInstancesAt(env, 0));
  for (const t of [0, 0.7, 2.2]) {
    const held = { kind: 'performing', mood: 'bred', wearing, driverSec: t, reducedMotion: true };
    const [ctile] = sanitizeOverlay([creatureTile(env.record, env.bodyAsset)]);
    assert.equal(testDriveOf(ctile, env.bodyAsset, held, env.record).wear, null);
    // the miniature holds its clock at 0 under reduced motion (CreatureMiniature: shownT)
    assert.equal(JSON.stringify(sketchInstancesAt({ ...env, testDrive: held }, 0)), rest);
  }
});

ok('never banked: the preview writes nothing — the store and the bank count are untouched', () => {
  const st = useStore.getState();
  useStore.setState({ creatureRecords: bank, seed: SEED });
  const snap = () => JSON.stringify(useStore.getState(), (k, v) => (typeof v === 'function' ? undefined : v));
  const before = snap();
  const count = useStore.getState().creatureRecords.length;
  const { creatureRecords, seed } = useStore.getState();
  testDriveBaby(creatureRecords[0], [creatureRecords[1].id, creatureRecords[2].id], creatureRecords, seed);
  testDriveGaitFor(self, assetOf(self.body), { kind: 'performing', mood: 'bred' });
  babyEnv();
  assert.equal(snap(), before, 'the store is untouched');
  assert.equal(useStore.getState().creatureRecords.length, count, 'the bank count holds');
  useStore.setState({ creatureRecords: st.creatureRecords, seed: st.seed });
});

ok('the preview is the baby the BREED button would bank for the same trio', () => {
  const st = useStore.getState();
  useStore.setState({ creatureRecords: bank, seed: SEED, creatureBreedNote: null });
  const preview = testDriveBaby(self, [a.id, b.id], bank, SEED).child;
  useStore.getState().breedCreature([self, a, b].map((r) => ({ kind: 'creature', id: r.id })));
  const note = useStore.getState().creatureBreedNote;
  if (note && note.status === 'banked') assert.equal(note.id, preview.id, 'BREED banks the previewed child');
  else assert.fail(`BREED did not bank (${JSON.stringify(note)}) — the comparison needs a banked child`);
  useStore.setState({ creatureRecords: st.creatureRecords, seed: st.seed, creatureBreedNote: st.creatureBreedNote });
});

console.log(`testDriveBaby.selfcheck: ${n} checks ok`);
