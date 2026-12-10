// testDriveMood.selfcheck.mjs — TEST DRIVE T2 (issue 2343): moods from DRIVE genes in the WetLab test drive.
//   node src/components/testDriveMood.selfcheck.mjs
//
// Pins the WetLab wiring of the engine's mood (engine/cultureTestDrive.mjs — its own suite pins the mapping: bounded,
// deterministic, neutral = the gait itself). Here: the mood row's order and default; "as bred" reads the record's
// own DRIVE genes; each drive button is the engine's preset through the engine's mapping (no new map); each mood
// changes the pose at the same moment; still stays still; reduced motion is the rest pose in every mood; an unknown
// mood reads as bred; nothing is written.
import assert from 'node:assert/strict';
import { ASSETS } from '../data/assets/index.js';
import { assembleCreature, creatureTile } from '../engine/creatureAssembler.js';
import { sanitizeOverlay } from '../assets/overlay.js';
import { canonGaits } from '../data/canon/gaits.js';
import { DRIVES } from '../engine/creatureGenome.js';
import { cultureMoodMultipliers, cultureMoodPresets, moodGait } from '../engine/cultureTestDrive.mjs';
import { useStore } from '../state/store.js';
import {
  sketchInstancesAt,
  testDriveOf,
  recordDrives,
  testDriveMoodDrives,
  TEST_DRIVE_MOODS,
  TEST_DRIVE_DEFAULT_MOOD,
} from './cultivate.model.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n += 1;
  console.log(`  ok ${n} — ${name}`);
};
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const blob = ASSETS.find((a) => a.id === 'org_blob_01');
const points = [
  { x: 50, y: 8, role: 'H' },
  { x: 10, y: 60, role: 'L' },
  { x: 90, y: 60, role: 'L' },
];
const record = assembleCreature({ assetId: blob.id, points, seed: 2343 });
const [tile] = sanitizeOverlay([creatureTile(record, blob)]);
// the same creature bred restless: its strain gene above the norm, its boredom below
const bredRestless = {
  ...record,
  genome: record.genome.map((g) =>
    g.family === 'DRIVE' && g.id === 'strain'
      ? { ...g, value: 1.8 }
      : g.family === 'DRIVE' && g.id === 'boredom'
        ? { ...g, value: 0.6 }
        : g,
  ),
};
const env = { record, bodyAsset: blob, stageIds: ['org_pod_02', 'org_leaf_02'], overlay: [], seed: 2343 };
const sketch = (kind, mood, t, rec = record, more = {}) =>
  sketchInstancesAt({ ...env, record: rec, testDrive: { kind, mood, driverSec: t, ...more } }, t);

ok('the mood row: as bred, then each DRIVE gene in the genome order; a drive starts as bred', () => {
  assert.deepEqual([...TEST_DRIVE_MOODS], ['bred', ...DRIVES]);
  assert.deepEqual([...DRIVES], ['approval', 'crowding', 'strain', 'boredom']);
  assert.equal(TEST_DRIVE_DEFAULT_MOOD, 'bred');
});

ok("as bred reads the record's own DRIVE genes; a creature born at the norm wears the Canon gait itself", () => {
  assert.deepEqual(recordDrives(record), { approval: 1, crowding: 1, strain: 1, boredom: 1 });
  assert.deepEqual(recordDrives(bredRestless), { approval: 1, crowding: 1, strain: 1.8, boredom: 0.6 });
  assert.deepEqual(recordDrives({}), {});
  for (const kind of ['still', 'idle', 'performing']) {
    const d = testDriveOf(tile, blob, { kind, mood: 'bred', driverSec: 1 }, record);
    assert.equal(d.gait, canonGaits(d.style)[kind], `${kind}: neutral drives return the Canon gait, bit for bit`);
    assert.equal(d.mood, 'bred');
  }
});

ok("each drive button is the engine's preset through the engine's mapping — no new map", () => {
  const presets = cultureMoodPresets();
  for (const mood of DRIVES) {
    assert.deepEqual(testDriveMoodDrives(record, mood), presets[mood]);
    const d = testDriveOf(tile, blob, { kind: 'performing', mood, driverSec: 1 }, record);
    const canon = canonGaits(d.style).performing;
    assert.deepEqual(d.mult, cultureMoodMultipliers(presets[mood]), mood);
    assert.deepEqual(d.gait, moodGait(canon, cultureMoodMultipliers(presets[mood])), mood);
    assert.notDeepEqual(d.gait, canon, `${mood} pushed high changes the gait`);
  }
  // as bred, a creature bred off the norm plays its own mood
  const bred = testDriveOf(tile, blob, { kind: 'performing', mood: 'bred', driverSec: 1 }, bredRestless);
  assert.deepEqual(bred.mult, cultureMoodMultipliers(recordDrives(bredRestless)));
  assert.notDeepEqual(bred.gait, canonGaits(bred.style).performing);
});

ok('each mood changes the pose at the same moment; still stays still in every mood', () => {
  const t = 1.7;
  for (const kind of ['idle', 'performing']) {
    const poses = TEST_DRIVE_MOODS.map((m) => JSON.stringify(sketch(kind, m, t)));
    assert.equal(new Set(poses).size, poses.length, `${kind}: every mood poses differently (as bred = the norm)`);
  }
  assert.ok(!eq(sketch('performing', 'bred', t, bredRestless), sketch('performing', 'bred', t)), 'bred drives show');
  const plain = sketchInstancesAt(env, t);
  for (const m of TEST_DRIVE_MOODS) assert.ok(eq(sketch('still', m, t), plain), `still × ${m}: nothing moves`);
});

ok('reduced motion: the rest pose wins, mood or not', () => {
  const rest = sketchInstancesAt(env, 0);
  for (const m of TEST_DRIVE_MOODS) {
    const d = testDriveOf(tile, blob, { kind: 'performing', mood: m, driverSec: 2.2, reducedMotion: true }, record);
    assert.equal(d.wear, null, m);
    assert.ok(eq(sketch('performing', m, 0, record, { reducedMotion: true }), rest), m);
  }
});

ok('an unknown or missing mood reads as bred; deterministic', () => {
  for (const m of [undefined, null, 'joy']) {
    const d = testDriveOf(tile, blob, { kind: 'idle', mood: m, driverSec: 1 }, bredRestless);
    assert.equal(d.mood, 'bred');
    assert.deepEqual(d.mult, cultureMoodMultipliers(recordDrives(bredRestless)));
  }
  assert.ok(eq(sketch('idle', 'strain', 0.9), sketch('idle', 'strain', 0.9)));
});

ok('nothing is written: the store, the bank and the take are untouched', () => {
  const snap = () => JSON.stringify(useStore.getState(), (k, v) => (typeof v === 'function' ? undefined : v));
  const before = snap();
  for (const m of TEST_DRIVE_MOODS) sketch('performing', m, 1.1, bredRestless);
  assert.equal(snap(), before);
});

console.log(`testDriveMood.selfcheck: ${n} checks ok`);
