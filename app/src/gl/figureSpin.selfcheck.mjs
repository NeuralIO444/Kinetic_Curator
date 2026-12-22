// figureSpin.selfcheck.mjs — #2831: ROTATE spin carries a rig's parts with its body.
//
// Matt's ruling (2026-12-11): the whole figure spins as one about the body's centre; parts keep their own kinemes on
// top. Before this, `spinning` was keyed by instance object (gl/sceneContract.js) and rig parts are spread copies, so the
// body spun and its parts stood still. Nothing pinned it.
//
// Pinned here, on buildSceneContract output (reducedMotion holds the rig at its rest pose, so only the spin moves):
//   · every member (body, parts, ornaments) turns rigidly about the tile's centre by the tile's own spin angle;
//   · members take no shader spin slot (no double turn); a part with its own asset kineme keeps it;
//   · a plain mark on the same layer still spins in the shader, exactly as before;
//   · a beast turns the same way; no spin, or an asset with its own kineme on the tile, changes nothing.
import assert from 'node:assert/strict';
import { buildSceneContract, serializeSceneContract, REDUCED_MOTION_SPIN } from './sceneContract.js';
import { sourceRecord } from '../engine/creatureBreed.js';
import { creatureTile } from '../engine/creatureAssembler.js';
import { dealBeastMeasures, beastTile } from '../engine/beastTile.js';
import { sanitizeOverlay } from '../assets/overlay.js';
import { ASSETS } from '../data/assets/index.js';
import { COMPOSITION_PRESETS } from '../data/presets.js';
import { VOICE_DECK } from '../data/voiceDeck.js';
import { KINEME_KINDS, getKineme, spinKineme, spinVariant, kinemeForLaw } from '../data/kinemes.js';
import { spinPose } from '../engine/motionCore/kinemeSources.js';
import { isFigureSpinMember, figureSpinDeg, spinFigures } from '../engine/figureSpin.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

const POINTS = [
  { x: 50, y: 5, role: 'H' },
  { x: 10, y: 60, role: 'L' },
  { x: 90, y: 60, role: 'L' },
];
const founderTile = (bodyId) => {
  const rec = sourceRecord(
    { kind: 'assembly', assetId: bodyId, points: POINTS, lookId: COMPOSITION_PRESETS[0].id, voiceId: VOICE_DECK[0].id },
    11,
  );
  assert.ok(rec, `fixture: a founder on ${bodyId}`);
  return sanitizeOverlay([
    creatureTile(
      rec,
      ASSETS.find((a) => a.id === rec.body),
    ),
  ])[0];
};
const TILE_AT = { x: 300, y: 300 };
const mark = (assetId, key, x, y, seedOffset = 3) => ({
  assetId,
  x,
  y,
  scale: 2,
  rotation: 0,
  key,
  color: '#1b1b1b',
  accent: '#e8553a',
  alpha: 100,
  seedOffset,
});
const stage = (tile, { spin = 0.5, t = 0, extra = [], doc = {} } = {}) =>
  buildSceneContract({
    doc: { seed: 7, customAssets: [tile], kinemeTime: t, reducedMotion: true, ...doc },
    resolvedLayers: [
      {
        id: 'L',
        isFx: false,
        items: [mark(tile.id, 'C', TILE_AT.x, TILE_AT.y), ...extra],
        layoutParams: { rotateSpin: spin },
      },
    ],
  });
const figureOf = (c) => c.instances.filter((i) => isFigureSpinMember(i.key, 'C'));
const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg}: ${a} vs ${b}`);
const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180;
const T = 1.3;
const TILE_ID = { seedOffset: 3, key: 'C' };
// The stage fixture runs under reducedMotion (it holds the rig at rest, so only the spin moves), and reduced motion
// quarters ROTATE spin (#2905): the stage's effective rev/s is the layer's 0.5 × REDUCED_MOTION_SPIN.
const STAGE_REV = 0.5 * REDUCED_MOTION_SPIN;

ok(
  'membership: the body and its # children turn; the ground and the foot trace are the floor, never the figure',
  () => {
    assert.ok(isFigureSpinMember('C', 'C'));
    assert.ok(isFigureSpinMember('C#h', 'C'));
    assert.ok(isFigureSpinMember('C#l0.1', 'C'));
    assert.ok(isFigureSpinMember('C#l0.1s2', 'C'), 'an ornament satellite turns with its bone');
    assert.ok(!isFigureSpinMember('C#ground', 'C'));
    assert.ok(!isFigureSpinMember('C#trace3', 'C'));
    assert.ok(!isFigureSpinMember('CX#h', 'C'), 'a different tile');
    assert.ok(!isFigureSpinMember(undefined, 'C'));
  },
);

ok('the angle is the shader spin the tile itself would take (variant from the tile, phase 0)', () => {
  assert.ok(figureSpinDeg(TILE_ID, 0.5, 0) === 0, 'motion time 0 = the static angle (a reversed variant reads -0)');
  const d = figureSpinDeg(TILE_ID, 0.5, T);
  assert.ok(Number.isFinite(d) && d !== 0);
  assert.equal(figureSpinDeg(TILE_ID, 0.5, T), d, 'deterministic');
  // parity with the CPU reference of the shader's spin, across variants, rates and times
  for (const key of ['C', 'a', 'b7', 'p12-geo']) {
    for (const rev of [0.05, 0.3, 1]) {
      for (const t of [0, 0.37, T, 9.9, 3600.5]) {
        const ref = spinPose(spinKineme(rev, spinVariant(3, key)), t, 0).dRot;
        assert.ok(Math.abs(figureSpinDeg({ seedOffset: 3, key }, rev, t) - ref) < 1e-9, `${key} ${rev} ${t}`);
      }
    }
  }
});

ok('spinFigures is pure and returns the very array when nothing on stage is a spinning figure', () => {
  const list = [{ key: 'a', x: 1, y: 2, rotation: 0 }];
  assert.equal(spinFigures(list, new Map(), T).instances, list);
  assert.equal(
    spinFigures(list, new Map([['a', { x: 0, y: 0, seedOffset: 0, key: 'a', rev: 0.5 }]]), T).instances,
    list,
    'a plain mark is left to the shader',
  );
  const fig = [
    { key: 'F', x: 10, y: 10, rotation: 5 },
    { key: 'F#h', x: 20, y: 10, rotation: 5 },
  ];
  const before = JSON.stringify(fig);
  spinFigures(fig, new Map([['F', { x: 10, y: 10, seedOffset: 0, key: 'F', rev: 0.5 }]]), T);
  assert.equal(JSON.stringify(fig), before, 'inputs never mutated');
});

const tile = founderTile('org_blob_01');

ok('creature: the whole figure turns as one about the body centre by the tile angle', () => {
  const rest = figureOf(stage(tile, { t: 0 }));
  const live = figureOf(stage(tile, { t: T }));
  assert.ok(rest.length > 1, 'fixture: body + parts');
  assert.deepEqual(
    live.map((i) => i.key),
    rest.map((i) => i.key),
    'same members, same order',
  );
  const deg = figureSpinDeg(TILE_ID, STAGE_REV, T);
  const th = (deg * Math.PI) / 180;
  let moved = 0;
  for (let k = 0; k < rest.length; k++) {
    const a = rest[k];
    const b = live[k];
    const dx = a.x - TILE_AT.x;
    const dy = a.y - TILE_AT.y;
    near(b.x, TILE_AT.x + dx * Math.cos(th) - dy * Math.sin(th), 0.002, `${a.key} x`);
    near(b.y, TILE_AT.y + dx * Math.sin(th) + dy * Math.cos(th), 0.002, `${a.key} y`);
    near(wrap(b.rotation - a.rotation - deg), 0, 0.002, `${a.key} turns by the tile angle`);
    if (Math.hypot(dx, dy) > 1) moved++;
  }
  assert.ok(moved > 0, 'parts away from the centre actually orbit (the bug: they stood still)');
});

ok('no double turn: members carry no shader spin; a plain mark on the same layer still does', () => {
  const c = stage(tile, { t: T, extra: [mark('geo_tri_01', 'plain', 700, 300, 1)] });
  for (const m of figureOf(c)) assert.equal(m.kineme, undefined, `${m.key}: no spin slot`);
  const plain = c.instances.find((i) => i.key === 'plain');
  assert.ok(Number.isInteger(plain.kineme) && plain.kineme >= 1, 'the plain mark spins in the shader');
  assert.equal(c.kinemes[plain.kineme - 1].kind, KINEME_KINDS.rotateSpin); // #2821: the layer's one spin slot
});

ok('parts keep their own kinemes on top', () => {
  const squiggle = founderTile('line_squiggle_03');
  const c = stage(squiggle, { t: T, doc: { assetKineme: { line_squiggle_03: 'pulse' } } });
  const parts = c.instances.filter((i) => /^C#(?:h|l\d\.\d)$/.test(i.key));
  assert.ok(parts.length > 0);
  const k = kinemeForLaw(getKineme('pulse')); // BC3 (#2815): the live period
  for (const p of parts) {
    assert.ok(p.kineme >= 1, `${p.key} keeps a slot`);
    assert.deepEqual(c.kinemes[p.kineme - 1], { kind: KINEME_KINDS[k.kind], period: k.period, amp: k.amp });
  }
  const rest = stage(squiggle, { t: 0, doc: { assetKineme: { line_squiggle_03: 'pulse' } } });
  const p0 = rest.instances.find((i) => i.key === parts[0].key);
  near(
    wrap(parts[0].rotation - p0.rotation - figureSpinDeg(TILE_ID, STAGE_REV, T)),
    0,
    0.002,
    'and still turn with the body',
  );
});

ok('beast: the linkage turns as one too; its foot trace stays on the floor', () => {
  const beast = sanitizeOverlay([beastTile(dealBeastMeasures(7, 0))])[0];
  const rest = figureOf(stage(beast, { t: 0 }));
  const live = figureOf(stage(beast, { t: T }));
  assert.ok(rest.length > 1, 'fixture: legs + beam');
  const deg = figureSpinDeg(TILE_ID, STAGE_REV, T);
  for (let k = 0; k < rest.length; k++)
    near(wrap(live[k].rotation - rest[k].rotation - deg), 0, 0.002, `${rest[k].key}`);
});

ok('no spin, or a tile with its own kineme: the figure is exactly what it was', () => {
  const a = serializeSceneContract(stage(tile, { spin: 0, t: T }));
  const b = serializeSceneContract(stage(tile, { spin: 0, t: T }));
  assert.equal(a, b);
  const still = figureOf(stage(tile, { spin: 0, t: T }));
  const rest = figureOf(stage(tile, { spin: 0, t: 0 }));
  assert.deepEqual(
    still.map((i) => [i.x, i.y, i.rotation]),
    rest.map((i) => [i.x, i.y, i.rotation]),
    'spin 0 never turns a figure',
  );
  const own = figureOf(stage(tile, { t: T, doc: { assetKineme: { [tile.id]: 'rock' } } }));
  const ownRest = figureOf(stage(tile, { t: 0, doc: { assetKineme: { [tile.id]: 'rock' } } }));
  assert.deepEqual(
    own.filter((i) => i.key !== 'C').map((i) => [i.x, i.y]),
    ownRest.filter((i) => i.key !== 'C').map((i) => [i.x, i.y]),
    'an asset with its own kineme keeps it instead of the layer spin (the kineme pass rule)',
  );
});

console.log(`figureSpin selfcheck: ${n} passed`);
