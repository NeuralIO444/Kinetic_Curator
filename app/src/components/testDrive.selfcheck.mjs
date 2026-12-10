// testDrive.selfcheck.mjs — TEST DRIVE T1 (issue 2342): the WetLab preview plays a creature through its style's Canon
// default gaits on the beat, before it reaches the stage.
//   node src/components/testDrive.selfcheck.mjs
//
// Pins: the three Canon kinds in order; the style is the stage's own read of the tile (creatureGaitStyle), the gait its
// Canon default of that kind; the gait is worn through the stage's adapter (gaitWorn → wearCreatureGait) on the gait
// clock — the room's BPM, the default with no audio; switching gaits changes the motion; still moves nothing over the
// creature's own play; reduced motion holds the gait at rest; no test drive = the sketch exactly as before; nothing is
// written (the store, the bank and the take are untouched).
import assert from 'node:assert/strict';
import { ASSETS } from '../data/assets/index.js';
import { assembleCreature, creatureTile } from '../engine/creatureAssembler.js';
import { sanitizeOverlay } from '../assets/overlay.js';
import { canonGaits } from '../data/canon/gaits.js';
import { assetStyle } from '../data/assetStyle.js';
import { GAIT_DEFAULT_BPM } from '../engine/gait.js';
import { useStore } from '../state/store.js';
import {
  sketchInstancesAt,
  testDriveOf,
  TEST_DRIVE_KINDS,
  TEST_DRIVE_DEFAULT_KIND,
  TEST_DRIVE_FRAME,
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
const record = assembleCreature({ assetId: blob.id, points, seed: 1872 });
const [tile] = sanitizeOverlay([creatureTile(record, blob)]);
const env = {
  record,
  bodyAsset: blob,
  stageIds: ['org_pod_02', 'org_leaf_02', 'geo_diamond_01'],
  overlay: [],
  seed: 1872,
};
const drive = (kind, driverSec, more = {}) => ({ ...env, testDrive: { kind, driverSec, ...more } });

ok('the three Canon kinds, in order; the drive starts on idle (ruled 2026-12-09)', () => {
  assert.deepEqual([...TEST_DRIVE_KINDS], ['still', 'idle', 'performing']);
  assert.equal(TEST_DRIVE_DEFAULT_KIND, 'idle');
});

ok("the style is the stage's own read of the tile; the gait is that style's Canon default of the kind", () => {
  const style = assetStyle(blob);
  assert.ok(canonGaits(style), `the blob's style ${style} has Canon gaits`);
  for (const kind of TEST_DRIVE_KINDS) {
    const d = testDriveOf(tile, blob, { kind, driverSec: 1 });
    assert.equal(d.style, style);
    assert.equal(d.gait, canonGaits(style)[kind], kind);
    assert.equal(d.wear.worn.get(tile.id).gait, d.gait, 'the tile wears it, keyed as the stage keys it');
    assert.deepEqual([d.wear.canvasW, d.wear.canvasH], [TEST_DRIVE_FRAME, TEST_DRIVE_FRAME]);
  }
  assert.equal(testDriveOf(tile, blob, { kind: 'dancing', driverSec: 1 }), null, 'an unknown kind drives nothing');
  assert.equal(testDriveOf(tile, blob, null), null);
});

ok('the gait clock: the room BPM when there is one, the default with no audio', () => {
  assert.equal(testDriveOf(tile, blob, { kind: 'idle', driverSec: 1 }).bpm, GAIT_DEFAULT_BPM);
  assert.equal(testDriveOf(tile, blob, { kind: 'idle', driverSec: 1, bpm: 96 }).bpm, 96);
  assert.equal(testDriveOf(tile, blob, { kind: 'idle', driverSec: 1, bpm: -3 }).bpm, GAIT_DEFAULT_BPM);
  // the beat drives the pose: the same second at another tempo is another beat
  const t = 0.9;
  assert.ok(
    !eq(sketchInstancesAt(drive('performing', t), t), sketchInstancesAt(drive('performing', t, { bpm: 60 }), t)),
  );
});

ok('switching gaits changes the motion; still adds nothing to the creature’s own play', () => {
  const t = 1.3;
  const plain = sketchInstancesAt(env, t);
  const still = sketchInstancesAt(drive('still', t), t);
  const idle = sketchInstancesAt(drive('idle', t), t);
  const performing = sketchInstancesAt(drive('performing', t), t);
  assert.ok(plain.length > 1, 'the creature sketches its parts');
  assert.ok(eq(still, plain), 'still: the gait moves nothing');
  assert.ok(!eq(idle, plain) && !eq(performing, plain), 'idle and performing move it');
  assert.ok(!eq(idle, performing), 'idle and performing move it differently');
  assert.ok(!eq(performing, sketchInstancesAt(drive('performing', t + 0.4), t)), 'and the gait moves on the beat');
});

ok('reduced motion: the gait at rest — the drive adds nothing at any second', () => {
  for (const kind of TEST_DRIVE_KINDS) {
    const d = testDriveOf(tile, blob, { kind, driverSec: 3.7, reducedMotion: true });
    assert.equal(d.kind, kind, 'the pick still reads');
    assert.equal(d.wear, null, 'the rest pose is the identity: nothing is worn');
    assert.ok(eq(sketchInstancesAt(drive(kind, 3.7, { reducedMotion: true }), 0), sketchInstancesAt(env, 0)), kind);
  }
});

ok('no test drive: the sketch exactly as before; deterministic with one', () => {
  assert.ok(eq(sketchInstancesAt({ ...env, testDrive: null }, 0.7), sketchInstancesAt(env, 0.7)));
  assert.ok(eq(sketchInstancesAt(drive('idle', 2), 0.7), sketchInstancesAt(drive('idle', 2), 0.7)));
});

ok('nothing is written: the store, the bank and the take are untouched', () => {
  const before = JSON.stringify(useStore.getState(), (k, v) => (typeof v === 'function' ? undefined : v));
  for (const kind of TEST_DRIVE_KINDS) sketchInstancesAt(drive(kind, 1.1), 1.1);
  const after = JSON.stringify(useStore.getState(), (k, v) => (typeof v === 'function' ? undefined : v));
  assert.equal(after, before);
});

console.log(`testDrive.selfcheck: ${n} checks ok`);
