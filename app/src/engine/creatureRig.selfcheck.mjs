// creatureRig.selfcheck.mjs — #1851 (slice 3 of #1848): the creature rig. Matt's ruling (2026-11-02): the head and
// limbs are invisible bones; their parts are dealt from the stage (Davis); rigid cut-out, child bones follow parents;
// limbs are chains (a plain point becomes a knee); Lois's gait sets the motion.
//
//   bones      the record's points become bones — a head bone, a 2-bone chain per limb, 3 with a plain point as the
//              knee; the tile draws the body alone and carries the bones as data through the overlay door
//   door       a hostile rig is cleaned or refused; only a wet-lab creature tile keeps one
//   fk         rigid forward kinematics: a child hangs from its parent's tip and turns with it; bones keep their length
//   gait       Lois's table: each mood moves differently; an unknown mood walks the default; time 0 is the rest pose
//   deal       Davis deals each bone a shape the stage is already placing — never a creature, never one the stage lacks;
//              same seed + stage → same parts on every copy; a new stage or seed redresses it
//   process    the real scene contract expands a placed creature into body + parts in the stage's colours and layer,
//              limbs behind and the head in front, along its bones through the mark's own transform — and the parts
//              move over time; copies stride out of step
//   shed       the freeze holds the rest pose (still over time); the collapse is the body alone; reduced motion rests
//   untouched  a stage with no creature tile builds the identical contract; a soloed creature wears its own body shape
//   store      re-assembling an old tile (limbs painted on, no bones) redraws it, keeping its pool switch
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  buildRig,
  sanitizeRig,
  poseRig,
  gaitFor,
  LOIS_GAITS,
  dealPart,
  creatureTileSvg,
  expandCreatureInstances,
  davisFitOf,
  sanitizeFigureLook,
  sanitizeFigurePalette,
  figureInkFamily,
  partFillFor,
  BEAST_TRACE_MARK,
  GROUND_HALO,
  figureFootprintRadius,
  sanitizeFigureOrnament,
  HERO_CREATURE_SCALE,
  BEAT_SECONDS,
  BEAT_REACH,
  beatEnvelope,
  sanitizeFigureBirths,
  ornamentCountForGenome,
  figureOrnamentCount,
  ORNAMENT_FILL,
  ORNAMENT_COUNT_MIN,
  ORNAMENT_COUNT_MAX,
  ORNAMENT_PER_FIGURE_MAX,
  ORNAMENT_STAGE_MAX,
  PART_FILL_HEAD,
  PART_FILL_ROOT,
  PART_FILL_TAPER,
  PART_FILL_TIP_MIN,
  TILE_BODY_SCALE,
  LIMB_REACH,
  HEAD_LEN,
} from './creatureRig.js';
import './motionCore/kinemeSources.js'; // the kineme sources register on import (poseFigure resolves through the registry)
import { poseFigure } from './motionCore/rigSources.js';
import { FLUID_GRID_COLS, FLUID_GRID_ROWS } from './dishFluid.mjs';
import { assembleCreature, creatureTile, creatureTileId } from './creatureAssembler.js';
import { breedCreature } from './creatureBreed.js';
import { beastTile, dealBeastMeasures } from './beastTile.js';
import { resolvePalette } from '../data/palettes.js';
import { sketchInstancesAt } from '../components/cultivate.model.mjs';
import { ASSETS } from '../data/assets/index.js';
import { sanitizeOverlay } from '../assets/overlay.js';
import { buildSceneContract, assertSceneContract } from '../gl/sceneContract.js';
import { useStore } from '../state/store.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const S = () => useStore.getState();
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;
const body = ASSETS.find((a) => a.id === 'org_blob_01');
const points = [
  { x: 50, y: 6, role: 'H' },
  { x: 12, y: 70, role: 'L' },
  { x: 88, y: 70, role: 'L' },
  { x: 80, y: 85 }, // a plain point, nearest the right limb: its knee
];
const record = assembleCreature({ assetId: body.id, points, seed: 1851 });
const [tile] = sanitizeOverlay([creatureTile(record, body)]);
const rig = tile.rig;

ok('bones: a head, a 2-bone chain per limb, a third where a plain point is its knee; the body alone is drawn', () => {
  assert.deepEqual(
    rig.bones.map((b) => `${b.id}<${b.parent ?? '-'}`),
    ['h<-', 'l0.0<-', 'l0.1<l0.0', 'l1.0<-', 'l1.1<l1.0', 'l1.2<l1.1'],
  );
  assert.equal(rig.bones[0].len, HEAD_LEN);
  for (const c of [0, 1]) {
    const chain = rig.bones.filter((b) => b.chain === c);
    assert.ok(
      near(
        chain.reduce((s, b) => s + b.len, 0),
        LIMB_REACH,
        0.01,
      ),
      `limb ${c} reaches LIMB_REACH`,
    );
  }
  assert.ok(rig.bones.find((b) => b.id === 'l1.0').x > 50, 'the right limb roots on the right of the body');
  assert.equal(tile.svg, creatureTileSvg(record, body.svg), 'the tile draws the body alone');
  assert.ok(!/cr-limb|cr-head|<path class/.test(tile.svg) && tile.svg.includes(`scale(${TILE_BODY_SCALE})`));
  assert.deepEqual(buildRig(record), rig, 'deterministic, and the overlay door keeps it whole');
  const bare = assembleCreature({ assetId: body.id, points: [], seed: 1 });
  assert.equal(buildRig(bare), null, 'no points, no bones');
});

ok('door: a hostile rig is cleaned or refused; only a wet-lab creature tile keeps one', () => {
  assert.equal(sanitizeRig(null), null);
  assert.equal(sanitizeRig({ bones: 'x' }), null);
  const bad = {
    body: rig.body,
    bones: [
      ...rig.bones,
      { ...rig.bones[1], id: 'l9.0', x: 1e9 }, // out of the box
      { ...rig.bones[2], id: 'l8.1', parent: 'l8.0' }, // an orphan (parent never listed)
      { ...rig.bones[1], id: '<script>' },
      { ...rig.bones[1], id: 'h' }, // a duplicate
      { ...rig.bones[1], id: 'l7.0', len: -3 },
    ],
  };
  assert.deepEqual(sanitizeRig(bad), rig);
  assert.equal(sanitizeRig({ ...rig, body: '<svg onload=x>' }).body, '', 'a hostile body id is dropped');
  const imp = { id: 'user:a', category: 'organic', source: 'overlay', svg: body.svg, rig };
  assert.ok(!('rig' in sanitizeOverlay([imp])[0]), 'an ordinary import never carries bones');
});

ok('fk: a child hangs from its parent’s tip and turns with it; bones keep their length', () => {
  for (const t of [0, 0.3, 1.7]) {
    const pose = poseRig(rig, t, gaitFor('BURN'), 0.2);
    const by = new Map(pose.map((p) => [p.id, p]));
    for (const b of rig.bones) {
      const p = by.get(b.id);
      assert.ok(near(Math.hypot(p.tx - p.x, p.ty - p.y), b.len, 1e-9), `${b.id} keeps its length`);
      if (b.parent) {
        const q = by.get(b.parent);
        assert.ok(near(p.x, q.tx) && near(p.y, q.ty), `${b.id} hangs from ${b.parent}'s tip`);
      }
    }
  }
  // turn the hip alone (a rig whose thigh has a different rest angle): the whole chain below it swings with it
  const turned = { bones: rig.bones.map((b) => (b.id === 'l1.0' ? { ...b, angle: b.angle + 30 } : b)) };
  const a = new Map(poseRig(rig, 0).map((p) => [p.id, p]));
  const b = new Map(poseRig(turned, 0).map((p) => [p.id, p]));
  for (const id of ['l1.1', 'l1.2']) assert.ok(near(b.get(id).angle - a.get(id).angle, 30, 1e-9), `${id} follows`);
  assert.ok(near(b.get('l0.1').angle, a.get('l0.1').angle), 'the other limb does not');
});

ok('gait: each of Lois’s moods moves differently; unknown walks the default; t = 0 is rest', () => {
  assert.deepEqual(Object.keys(LOIS_GAITS).sort(), ['AWAY', 'BURN', 'CUT', 'NOD', 'VIBE']);
  assert.equal(gaitFor('nonsense'), LOIS_GAITS.NOD);
  assert.equal(gaitFor(null), LOIS_GAITS.NOD);
  const sig = (face) =>
    JSON.stringify([0.2, 0.5, 0.9].map((t) => poseRig(rig, t, gaitFor(face), 0).map((p) => Math.round(p.angle * 100))));
  const sigs = Object.keys(LOIS_GAITS).map(sig);
  assert.equal(new Set(sigs).size, sigs.length, 'no two moods move alike');
  // the rest pose: thighs on their rest angle, the head on its own (crouch bends only the lower bones)
  const rest = new Map(poseRig(rig, 0, gaitFor('NOD'), 0).map((p) => [p.id, p]));
  assert.ok(Math.abs(rest.get('l0.0').angle - rig.bones[1].angle) < LOIS_GAITS.NOD.swing, 'near rest at t = 0');
  assert.notEqual(sig('NOD'), JSON.stringify([0, 0, 0].map(() => [])), 'it moves');
});

ok('deal: Davis deals each bone a shape the stage places — same seed + stage, same parts; new stage, new parts', () => {
  const stage = ['geo_hex_01', 'org_petal_01', 'flora_flower_01', 'line_squiggle_03'];
  const deal = (st, seed) => rig.bones.map((b) => dealPart(st, seed, tile.id, b));
  const d = deal(stage, 7);
  assert.ok(
    d.every((id) => stage.includes(id)),
    'only shapes the stage has',
  );
  assert.deepEqual(deal(stage, 7), d, 'deterministic');
  assert.notDeepEqual(deal(stage, 8), d, 'a new seed redresses');
  assert.notDeepEqual(deal(['geo_tri_02', 'dot_field_01', 'mrk_sun_01'], 7), d, 'a new stage redresses');
  assert.equal(dealPart([], 7, tile.id, rig.bones[0]), null, 'nothing to deal from');
  // a chain's bones step through the pile together: related, not one shape repeated (with more than one to pick)
  assert.notEqual(d[1], d[2], 'thigh and shin differ');
});

// ── the real scene contract, the seam every render path shares ──
const STAGE = ['geo_tri_02', 'org_petal_01', 'flora_flower_01', 'line_squiggle_03', 'geo_hex_01'];
const items = (creatures = [['a', 220, 0]]) =>
  [
    ...creatures.map(([key, x, rotation]) => ({ assetId: tile.id, x, y: 270, scale: 3, rotation, key })),
    ...STAGE.map((id, i) => ({ assetId: id, x: 60 + i * 150, y: 470, scale: 0.6, rotation: 0, key: `s${i}` })),
  ].map((it) => ({ color: '#1b1b1b', accent: '#e8553a', alpha: 100, seedOffset: 0, ...it }));
const contract = (doc = {}, its = items()) =>
  buildSceneContract({
    doc: { seed: 7, customAssets: [tile], ...doc },
    resolvedLayers: [{ id: 'L', isFx: false, items: its }],
  });
// #2568 slices 3–4 — a PART's key is exactly `<tile>#<boneId>`; the ground (`#ground`) and the ornament
// satellites (`#<boneId>s<i>`) ride the same prefix but are not parts, and the part checks below pin parts
const partsOf = (c, key = 'a') => c.instances.filter((i) => new RegExp(`^${key}#(?:h|l\\d\\.\\d)$`).test(i.key));
const ornsOf = (out, key = 'a') => out.filter((i) => new RegExp(`^${key}#(?:h|l\\d\\.\\d)s\\d+$`).test(i.key));

ok('process: the contract expands a placed creature into body + parts along its bones, and they move', () => {
  const c = contract({ kinemeTime: 0.4 });
  assert.equal(assertSceneContract(c), true);
  const parts = partsOf(c);
  assert.equal(parts.length, rig.bones.length, 'one part per bone');
  const bodyAt = c.instances.findIndex((i) => i.key === 'a');
  const order = c.instances.map((i) => i.key);
  for (const p of parts) {
    assert.ok(STAGE.includes(p.asset), 'dealt from the stage');
    assert.equal(p.tint, '#1b1b1b');
    assert.equal(p.accent, '#e8553a');
    assert.equal(p.layer, 'L');
    const at = order.indexOf(p.key);
    assert.ok(p.key.endsWith('#h') ? at > bodyAt : at < bodyAt, 'limbs behind the body, the head in front');
  }
  assert.ok(
    c.atlas.assets.some((a) => a.id === tile.id),
    'the body still bakes',
  );
  // the part's centre is its bone's midpoint through the mark's transform (no rotation, at 220, 270).
  // #2568 slice 6 re-pin (cause: hero scale — at the seam a gated tile now places at HERO_CREATURE_SCALE
  // × its mark scale, so the transform this geometry reads through is 3 × 1.6, not 3; the slice-6 checks
  // below pin the factor itself, this check keeps pinning the placement through whatever it is)
  const seamScale = 3 * HERO_CREATURE_SCALE;
  const pose = new Map(poseRig(rig, 0.4, gaitFor(null), 0).map((p) => [p.id, p]));
  const phaseFree = contract({ kinemeTime: 0.4 }, items([['a', 220, 0]]));
  const head = partsOf(phaseFree).find((p) => p.key === 'a#h');
  const hp = pose.get('h');
  // the head's own phase comes from the copy's identity, so check the geometry against its posed angle
  const midY = 270 + ((hp.y + hp.ty) / 2 - 50) * seamScale;
  assert.ok(Math.abs(head.y - midY) < seamScale * HEAD_LEN, 'the head sits up on its bone');
  assert.ok(head.y < 270, 'above the body');
  // time moves the parts; the body and the stage stay where the stage put them
  const later = contract({ kinemeTime: 1.1 });
  const moved = partsOf(later).filter(
    (p, i) => p.x !== parts[i].x || p.y !== parts[i].y || p.rotation !== parts[i].rotation,
  );
  assert.ok(moved.length >= rig.bones.length - 1, 'the parts move');
  const still = (cc) =>
    cc.instances.filter((i) => !i.key.includes('#')).map(({ key, x, y, rotation }) => ({ key, x, y, rotation }));
  assert.deepEqual(still(later), still(c), 'placements never move');
});

ok('process: copies stride out of step; a creature rotated on stage carries its bones with it', () => {
  const c = contract(
    { kinemeTime: 0.5 },
    items([
      ['a', 220, 0],
      ['b', 560, 0],
    ]),
  );
  const rel = (key, x0) => partsOf(c, key).map((p) => [Math.round(p.x - x0), Math.round(p.y), Math.round(p.rotation)]);
  assert.notDeepEqual(rel('a', 220), rel('b', 560), 'two copies are not in lockstep');
  assert.deepEqual(
    partsOf(c, 'a').map((p) => p.asset),
    partsOf(c, 'b').map((p) => p.asset),
    'both copies wear the same parts (one creature, one look)',
  );
  const turned = contract({ kinemeTime: 0 }, items([['a', 220, 90]]));
  const head = partsOf(turned).find((p) => p.key === 'a#h');
  assert.ok(head.x > 220 && Math.abs(head.y - 270) < 15, 'turned 90° clockwise, the head points right');
});

ok('shed: the freeze holds the rest pose; the collapse is the body alone; reduced motion rests', () => {
  const frozen = (t) => partsOf(contract({ kinemeTime: t, perfTier1: true, quality: 'performance' }));
  assert.deepEqual(frozen(0.3), frozen(1.2), 'frozen: still over time');
  // #1947 re-pin (cause: the family shimmer — parts' opacity breathes with time; frozen, it rests at full): the pose
  // is compared without opacity, and a frozen part keeps its body's opacity
  const pose = (parts) => parts.map(({ opacity, ...rest }) => rest);
  // #2119 step 3.3 re-pin (cause: the Davis source deal, §11 ruling 1 — Davis deals the kinemes the stage
  // is already running to a figure's bare bones. This stage runs kinemes in its regions — the squiggle's
  // bend, the flora's rock and pulse — so a live t = 0 contract now poses the creature's bare bones on
  // dealt sources, at their phases — not the rest pose. Frozen still poses the rest, so the comparison
  // runs against a live t = 0 contract whose stage runs nothing: every region default on the stage
  // tombstoned off, leaving the stage, the pile and the part deal exactly as they are.)
  const restContract = contract({
    kinemeTime: 0,
    regionKinemes: {
      line_squiggle_03: { 'rm-000000-4-4': null },
      flora_flower_01: {
        'rm-000000-4-2': null,
        'rm-000000-2-4': null,
        'rm-ff2d95-4-4': null,
        'rm-000000-6-4': null,
        'rm-000000-4-6': null,
      },
    },
  });
  assert.deepEqual(pose(frozen(0.9)), pose(partsOf(restContract)), 'frozen = the rest pose');
  assert.ok(
    frozen(0.9).every((p) => p.opacity === 1),
    'frozen: no shimmer',
  );
  const reduced = (t) => partsOf(contract({ kinemeTime: t, reducedMotion: true }));
  assert.deepEqual(reduced(0.3), reduced(1.2), 'reduced motion: still');
  const collapsed = contract({ kinemeTime: 0.3, perfTier1: true, quality: 'performance', assetThin: true });
  assert.equal(partsOf(collapsed).length, 0, 'collapse: no parts');
  assert.ok(
    collapsed.instances.some((i) => i.key === 'a'),
    'the body stays',
  );
});

ok('untouched: no creature tile → the identical contract; soloed → parts of its own body shape', () => {
  const plain = items([]);
  const withTileInPool = buildSceneContract({
    doc: { seed: 7, customAssets: [tile], kinemeTime: 0.4 },
    resolvedLayers: [{ id: 'L', isFx: false, items: plain }],
  });
  const without = buildSceneContract({
    doc: { seed: 7, customAssets: [], kinemeTime: 0.4 },
    resolvedLayers: [{ id: 'L', isFx: false, items: plain }],
  });
  assert.deepEqual(
    withTileInPool.instances,
    without.instances,
    'a creature in the pool but not on stage changes nothing',
  );
  // the creature soloed — nothing else on stage: Davis deals from the shape the creature is made of
  const solo = items([['a', 220, 0]]).filter((i) => i.key === 'a');
  const alone = contract({ kinemeTime: 0.4 }, solo);
  // #2568 slice 4 re-pin (cause: the seam's figure-stage opt is on and the fixture tile carries its
  // ornament channel, so the soloed figure also deals its satellites — from its own body shape, like its parts)
  assert.equal(alone.instances.length, 1 + rig.bones.length + tile.ornament, 'soloed: body + parts + ornament');
  assert.ok(
    partsOf(alone).every((p) => p.asset === body.id),
    'parts of its own body shape',
  );
  assert.ok(
    ornsOf(alone.instances).every((p) => p.asset === body.id),
    'ornament of its own body shape',
  );
  // a rig with no body to fall back on (a hand-built doc) is the body alone
  const orphan = { ...tile, rig: { ...tile.rig, body: '' } };
  const bare = buildSceneContract({
    doc: { seed: 7, customAssets: [orphan], kinemeTime: 0.4 },
    resolvedLayers: [{ id: 'L', isFx: false, items: solo }],
  });
  assert.deepEqual(
    bare.instances.map((i) => i.key),
    ['a'],
    'nothing to deal from: the body alone',
  );
});

ok('store: re-assembling a tile drawn before the rig redraws it with bones, keeping its pool switch', () => {
  useStore.setState({ seed: 0x1851, creatureRecords: [], customAssets: [], creatureAssembleNote: null });
  S().assembleCreature(body.id, points);
  const id = creatureTileId(S().creatureRecords[0].id);
  const now = () => S().customAssets.find((a) => a.id === id);
  assert.equal(S().creatureAssembleNote.status, 'banked');
  assert.ok(now().rig && now().rig.bones.length === 6, 'a new tile has its bones');
  const current = now();
  const old = { ...current, svg: `<g transform="translate(15 15) scale(0.7)">${body.svg}<path d="M1 1L2 2Z"/></g>` };
  delete old.rig;
  useStore.setState({ customAssets: [old], enabledAssets: { ...S().enabledAssets, [id]: true } });
  S().assembleCreature(body.id, points);
  assert.equal(S().creatureAssembleNote.status, 'redrawn');
  assert.deepEqual(now(), current, 'redrawn: the body alone, with bones');
  assert.equal(S().enabledAssets[id], true, 'the pool switch stays');
  S().assembleCreature(body.id, points);
  assert.equal(S().creatureAssembleNote.status, 'already', 'a current tile is left alone');
});

// ── #2568 slice 1 — figure ink ──────────────────────────────────────────────────────────────────────────────
// The goldens below were captured from the pre-#2568 expansion (main 577bdb36) over these exact scenarios:
// a gate-off tile must reproduce them byte for byte, and the beast / mobile paths must never move at all.
const sha = (o) => createHash('sha256').update(JSON.stringify(o)).digest('hex');
const TREE_GOLDEN = '98ba79837a977009016badbdd4fb07c6fad91a678bcb1d06397a4910e491402f';
const BEAST_GOLDEN = 'b6bbde31c401f50fe9ed1a6e053ceb30935355fa2421e23e889411eee80be3d2';
const MOBILE_GOLDEN = 'bde78f78650f3cd83c15e9308b176625dbbf6a2039184e6253d43b1bdf40e446';
const gInst = (asset, key, x, y, s = 1) => ({
  asset,
  key,
  layer: 'L',
  x,
  y,
  scaleX: s,
  scaleY: s,
  rotation: 0,
  opacity: 1,
  tint: '#1b1b1b',
  accent: '#e8553a',
  seedOffset: 0,
});
const gStage = () => STAGE.map((id, i) => gInst(id, `s${i}`, 60 + i * 150, 470, 0.6));
const tileNoLook = { ...tile };
delete tileNoLook.look;
const expandDirect = (entry, opts = {}) => {
  const map = new Map([[entry.id, entry]]);
  return expandCreatureInstances([gInst(entry.id, 'a', 220, 270, 3), ...gStage()], map, {
    seed: 7,
    t: 0.4,
    fitOf: davisFitOf(map),
    motionLaw: 0, // teamLab TL1.3 (#2734): these goldens pin the expansion under law v0 (the beast's v0 roam)
    ...opts,
  });
};
const hueOf = (hex) => {
  const v = parseInt(hex.slice(1), 16);
  const r = ((v >> 16) & 255) / 255;
  const g = ((v >> 8) & 255) / 255;
  const b = (v & 255) / 255;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  if (mx === mn) return null;
  const d = mx - mn;
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return h * 60;
};
const lumOf = (hex) => {
  const v = parseInt(hex.slice(1), 16);
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(((v >> 16) & 255) / 255) + 0.7152 * lin(((v >> 8) & 255) / 255) + 0.0722 * lin((v & 255) / 255);
};

ok('figure gate: the tile stamps its LOOK gene; the overlay door validates it; no stamp, no gate', () => {
  assert.equal(tile.look, record.look, 'creatureTile stamps the record’s LOOK gene');
  assert.equal(sanitizeFigureLook(record.look), record.look);
  assert.equal(sanitizeFigureLook('not-a-look'), null);
  assert.equal(sanitizeFigureLook('<script>'), null);
  const [clean] = sanitizeOverlay([{ ...tile, look: 'bogus-look' }]);
  assert.ok(!('look' in clean), 'a dishonest look is dropped at the door, never passed through');
  const [plain] = sanitizeOverlay([tileNoLook]);
  assert.ok(!('look' in plain), 'a pre-#2568 tile stays field-less through the door');
  const imp = { id: 'user:a', category: 'organic', source: 'overlay', svg: body.svg, look: record.look };
  assert.ok(!('look' in sanitizeOverlay([imp])[0]), 'an ordinary import never carries the gate');
});

ok('figure ink: gate-off and palette-less expansions are byte-identical to the pre-#2568 golden', () => {
  assert.equal(sha(expandDirect(tileNoLook)), TREE_GOLDEN, 'no gate field → the golden, byte for byte');
  assert.equal(
    sha(expandDirect(tileNoLook, { figurePalette: resolvePalette('praystation') })),
    TREE_GOLDEN,
    'a palette without the gate changes nothing',
  );
  // (slice 2 note: the gate alone, with no palette, DOES now grade part sizes — that is slice 2's
  // whole job — but it must not touch the ink: every tint/accent stays the golden's inheritance.)
  const gatedNoPalette = expandDirect(tile);
  assert.deepEqual(
    gatedNoPalette.map((i) => [i.key, i.tint, i.accent]),
    expandDirect(tileNoLook).map((i) => [i.key, i.tint, i.accent]),
    'the gate alone changes no ink',
  );
});

ok('figure ink: the outfit is one hue family from the stage palette, worn by role', () => {
  const pal = resolvePalette('praystation');
  const outfit = figureInkFamily(record.look, record.id, pal);
  assert.deepEqual(figureInkFamily(record.look, record.id, pal), outfit, 'deterministic');
  const worn = [outfit.body, outfit.head, outfit.limb];
  assert.ok(
    worn.every((c) => pal.swatches.includes(c)),
    'only colours the palette has — none invented',
  );
  const hues = worn.map(hueOf).filter((h) => h !== null);
  if (hues.length > 1) {
    const spread = Math.max(...hues) - Math.min(...hues);
    assert.ok(Math.min(spread, 360 - spread) <= 90, `one hue family (spread ${Math.round(spread)}°)`);
  }
  assert.ok(
    lumOf(outfit.body) <= lumOf(outfit.head) && lumOf(outfit.body) <= lumOf(outfit.limb),
    'the body is darkest',
  );
  // small palettes wear what is there
  assert.deepEqual(figureInkFamily('x', 'f', { swatches: ['#336699'] }), {
    body: '#336699',
    head: '#336699',
    limb: '#336699',
  });
  const two = figureInkFamily('x', 'f', { swatches: ['#eeeeee', '#222222'] });
  assert.equal(two.body, '#222222', 'two swatches: the body takes the dark one');
  assert.equal(two.head, '#eeeeee');
  const bgOnly = figureInkFamily('x', 'f', { bg: '#111111', swatches: ['#111111', '#eeeeee'] });
  assert.deepEqual(bgOnly, { body: '#eeeeee', head: '#eeeeee', limb: '#eeeeee' }, 'the bg swatch is never worn');
  assert.equal(figureInkFamily('x', 'f', { swatches: [] }), null);
  assert.equal(sanitizeFigurePalette({ swatches: ['red', '#12'] }), null, 'a dishonest palette offers nothing');
});

ok('figure ink: on the contract, the creature wears the outfit and the room keeps its own colours', () => {
  const pal = resolvePalette('praystation');
  const outfit = figureInkFamily(record.look, record.id, pal);
  const c = buildSceneContract({
    doc: { seed: 7, customAssets: [tile] },
    resolvedLayers: [{ id: 'L', isFx: false, items: items(), palette: pal }],
  });
  const bodyInst = c.instances.find((i) => i.key === 'a');
  assert.equal(bodyInst.tint, outfit.body, 'the body wears the family’s darkest');
  assert.equal(bodyInst.accent, outfit.head, 'the body’s accent is the head’s swatch');
  for (const p of partsOf(c)) {
    // #2568 slice 3 — the ground rides the same key prefix but is not a part: it wears the palette bg
    // (pinned in the ground checks below), never a role swatch
    if (p.key === 'a#ground') continue;
    assert.equal(p.tint, p.key.endsWith('#h') ? outfit.head : outfit.limb, `${p.key} wears its role’s swatch`);
    assert.equal(p.accent, outfit.body, 'every part’s accent is the body’s swatch');
  }
  assert.ok(
    c.instances.filter((i) => !i.key.startsWith('a')).every((i) => i.tint === '#1b1b1b' && i.accent === '#e8553a'),
    'the surrounding marks keep the stage’s assignment',
  );
  // the same stage through a layer with a different palette wears that layer’s palette
  const other = figureInkFamily(record.look, record.id, resolvePalette('hydra'));
  const c2 = buildSceneContract({
    doc: { seed: 7, customAssets: [tile] },
    resolvedLayers: [{ id: 'L', isFx: false, items: items(), palette: resolvePalette('hydra') }],
  });
  assert.equal(c2.instances.find((i) => i.key === 'a').tint, other.body, 'per-layer: the tile’s own layer’s palette');
});

ok('figure ink: the beast and mobile expansions are byte-identical to their goldens', () => {
  const [btile] = sanitizeOverlay([beastTile(dealBeastMeasures(7, 0))]);
  assert.equal(sha(expandDirect(btile, { figurePalette: resolvePalette('praystation') })), BEAST_GOLDEN);
  const mobile = {
    id: 'user:mobile-deadbeef',
    category: 'creature',
    source: 'wetlab',
    rig: {
      figure: 'mobile',
      body: 'geo_circle_01',
      bones: [
        {
          id: 'l0.0',
          role: 'limb',
          chain: 0,
          parent: null,
          x: 34,
          y: 58,
          angle: 96,
          len: 18,
          motion: { source: 'kineme:rock' },
        },
        {
          id: 'l0.1',
          role: 'limb',
          chain: 0,
          parent: 'l0.0',
          x: 0,
          y: 0,
          angle: -14,
          len: 13,
          motion: { source: 'kineme:bob' },
        },
      ],
    },
  };
  const mInst = (asset, key, x, y, s = 1) => ({ ...gInst(asset, key, x, y, s) });
  const map = new Map([[mobile.id, mobile]]);
  const out = expandCreatureInstances(
    [mInst(mobile.id, 'm', 220, 270, 3), ...STAGE.map((id, i) => mInst(id, `s${i}`, 60 + i * 150, 470, 0.6))],
    map,
    { seed: 7, t: 0.4, fitOf: davisFitOf(map), figurePalette: resolvePalette('praystation') },
  );
  assert.equal(sha(out), MOBILE_GOLDEN);
  // #2568 QA fix — stray gate fields on a non-tree rig open NOTHING: a mobile or beast entry carrying a
  // valid look + ornament (both survive the overlay door on any wet-lab creature record) still expands
  // byte-identically under a figure stage — no ground, no satellites, no figure ink, no hero scale.
  const strayMobile = { ...mobile, look: 'praystation', ornament: 5 };
  const strayMap = new Map([[strayMobile.id, strayMobile]]);
  const strayOut = expandCreatureInstances(
    [mInst(strayMobile.id, 'm', 220, 270, 3), ...STAGE.map((id, i) => mInst(id, `s${i}`, 60 + i * 150, 470, 0.6))],
    strayMap,
    {
      seed: 7,
      t: 0.4,
      fitOf: davisFitOf(strayMap),
      figurePalette: resolvePalette('praystation'),
      figureStage: true,
    },
  );
  assert.equal(sha(strayOut), MOBILE_GOLDEN, 'a stray look + ornament on a mobile → the mobile golden, byte for byte');
  const strayBeast = { ...btile, look: 'praystation', ornament: 5 };
  assert.equal(
    sha(expandDirect(strayBeast, { figurePalette: resolvePalette('praystation'), figureStage: true })),
    BEAST_GOLDEN,
    'a stray look + ornament on a beast → the beast golden, byte for byte',
  );
  // the beast's pull sampler is built from the (unscaled) tile too: under a live ferro field through the
  // real poseFigure seam, a stray look must not move the pulled pose at all — and the field must bite
  // here (pulled ≠ unpulled), or the equality would prove nothing.
  const pullField = {
    density: new Float32Array(FLUID_GRID_COLS * FLUID_GRID_ROWS).fill(1),
    magnets: [{ x: 0.22, y: 0.05 }],
    pull: 1,
    aspectHW: 1,
    W: 1000,
    H: 1000,
  };
  const pulledOpts = { figurePalette: resolvePalette('praystation'), figureStage: true, poseFigure, pullField };
  const pulledPlain = expandDirect(btile, pulledOpts);
  assert.notDeepEqual(
    pulledPlain,
    expandDirect(btile, { figurePalette: resolvePalette('praystation'), figureStage: true, poseFigure }),
    'the ferro field bites on this beast fixture',
  );
  assert.deepEqual(
    expandDirect(strayBeast, pulledOpts),
    pulledPlain,
    'a stray look on a beast leaves the pulled pose byte-identical (the sampler is never hero-scaled)',
  );
});

ok('figure ink: the WetLab miniature carries the same outfit when its stage palette is handed in', () => {
  const pal = resolvePalette('praystation');
  const outfit = figureInkFamily(record.look, record.id, pal);
  const sketch = sketchInstancesAt(
    { record, bodyAsset: body, stageIds: STAGE, overlay: [], seed: 7, palette: pal },
    0.4,
  );
  assert.ok(sketch.length > 1, 'the sketch expands');
  assert.equal(sketch.find((i) => i.key === 'cultivate').tint, outfit.body, 'the miniature’s body wears the outfit');
  assert.ok(
    sketch.filter((i) => i.key.includes('#')).every((i) => [outfit.head, outfit.limb].includes(i.tint)),
    'the miniature’s parts wear their roles',
  );
  const bare = sketchInstancesAt({ record, bodyAsset: body, stageIds: STAGE, overlay: [], seed: 7 }, 0.4);
  assert.ok(
    bare.every((i) => !('tint' in i)),
    'no palette handed in → the sketch is exactly what it was',
  );
});

// ── #2568 slice 2 — hierarchy grading ───────────────────────────────────────────────────────────────
ok('grading: a gated tile’s parts taper head > root > tip along every chain; ungated parts stay flat', () => {
  // the graded factors themselves, as named constants
  assert.equal(partFillFor('head', 0), PART_FILL_HEAD);
  assert.equal(partFillFor('limb', 0), PART_FILL_ROOT);
  assert.equal(partFillFor('limb', 1), PART_FILL_ROOT - PART_FILL_TAPER);
  assert.equal(partFillFor('limb', 9), PART_FILL_TIP_MIN, 'the taper floors at the tip minimum');
  assert.ok(PART_FILL_HEAD > PART_FILL_ROOT && PART_FILL_ROOT > PART_FILL_TIP_MIN);
  // read the fill back off a direct expansion: |scaleX| = |tile scaleX| · len · fill / 100
  const fillOf = (out, key) => {
    const inst = out.find((i) => i.key === key);
    const bone = rig.bones.find((b) => key === `a#${b.id}`);
    return (Math.abs(inst.scaleX) * 100) / (3 * bone.len);
  };
  const graded = expandDirect(tile); // gated, no palette — grading needs no ink
  const fills = Object.fromEntries(rig.bones.map((b) => [b.id, fillOf(graded, `a#${b.id}`)]));
  for (const b of rig.bones) {
    const depth = b.role === 'head' ? 0 : Number(b.id.split('.')[1]) || 0;
    assert.ok(near(fills[b.id], partFillFor(b.role, depth), 0.01), `${b.id} fill ${fills[b.id]} ≈ graded`);
  }
  assert.ok(fills.h > fills['l0.0'] && fills.h > fills['l1.0'], 'the head part is the largest');
  assert.ok(fills['l0.0'] > fills['l0.1'], 'chain 0 tapers');
  assert.ok(fills['l1.0'] > fills['l1.1'] && fills['l1.1'] > fills['l1.2'], 'chain 1 tapers steadily');
  // positions and rotations are the golden's — grading resizes parts on their bones, it never moves them
  const flat = expandDirect(tileNoLook);
  assert.deepEqual(
    graded.map((i) => [i.key, i.x, i.y, i.rotation, i.asset]),
    flat.map((i) => [i.key, i.x, i.y, i.rotation, i.asset]),
    'only sizes change',
  );
  for (const b of rig.bones)
    assert.ok(near(fillOf(flat, `a#${b.id}`), 1.7, 0.01), `ungated ${b.id} keeps the flat PART_FILL`);
  // grading composes with ink: a gated tile with a palette is graded AND dressed
  const dressed = expandDirect(tile, { figurePalette: resolvePalette('praystation') });
  assert.ok(near(fillOf(dressed, 'a#h'), PART_FILL_HEAD, 0.01), 'ink and grading ride the same gate');
});

ok('grading: frozen still poses the exact rest pose, and collapsed still drops the parts', () => {
  const frozen = expandDirect(tile, { frozen: true });
  const frozenLater = (() => {
    const map = new Map([[tile.id, tile]]);
    return expandCreatureInstances([gInst(tile.id, 'a', 220, 270, 3), ...gStage()], map, {
      seed: 7,
      t: 1.9,
      frozen: true,
      fitOf: davisFitOf(map),
    });
  })();
  assert.deepEqual(frozen, frozenLater, 'frozen: still over time, graded sizes and all');
  // a live t = 0 expansion poses the same rest pose at the same phase — the frozen frame must match it
  // part for part (the existing 'shed' check proves the same against the contract; here it is direct)
  const restLive = expandDirect(tile, { t: 0 });
  assert.deepEqual(
    frozen.map(({ opacity, ...rest }) => rest),
    restLive.map(({ opacity, ...rest }) => rest),
    'frozen = the exact rest pose (graded sizes included)',
  );
  const collapsedOut = (() => {
    const map = new Map([[tile.id, tile]]);
    return expandCreatureInstances([gInst(tile.id, 'a', 220, 270, 3), ...gStage()], map, {
      seed: 7,
      t: 0.4,
      collapsed: true,
      fitOf: davisFitOf(map),
    });
  })();
  assert.ok(!collapsedOut.some((i) => i.key.includes('#')), 'collapsed: no parts, the body alone');
});

// ── #2568 slice 3 — figure ground ────────────────────────────────────────────────────────────────
ok('ground: one bg disc beneath the whole figure at the halo footprint, figure-stage only', () => {
  const pal = resolvePalette('praystation');
  const staged = expandDirect(tile, { figureStage: true, figurePalette: pal });
  const grounds = staged.filter((i) => i.key === 'a#ground');
  assert.equal(grounds.length, 1, 'exactly one ground per figure');
  const g = grounds[0];
  assert.equal(g.asset, BEAST_TRACE_MARK, 'the plain ellipse (the trace-mark precedent)');
  assert.equal(g.tint, pal.bg, 'tinted the palette’s background colour');
  assert.equal(g.accent, pal.bg);
  assert.equal(g.opacity, 1, 'solid at the tile’s opacity — negative space only works opaque');
  assert.equal(g.x, 220);
  assert.equal(g.y, 270, 'centred on the figure');
  const R = figureFootprintRadius(rig);
  // #2568 slice 6 re-pin (cause: hero scale — a figure-stage expansion now builds the figure on the
  // heroed tile transform, so the ground's span reads off the figure's own body scale, not the raw 3;
  // the halo proportion to the footprint is what this pins, at full strength)
  const bodyScale = staged.find((i) => i.key === 'a').scaleX;
  assert.ok(
    near(g.scaleX, bodyScale * ((2 * R * GROUND_HALO) / 100), 0.01),
    'spans the footprint at the halo proportion',
  );
  assert.ok(near(g.scaleY, g.scaleX, 0.001), 'a disc, not an ellipse');
  const order = staged.map((i) => i.key);
  assert.ok(
    order.indexOf('a#ground') < order.indexOf('a') &&
      staged.every(
        (i) => !i.key.includes('#') || i.key === 'a#ground' || order.indexOf('a#ground') < order.indexOf(i.key),
      ),
    'drawn before the body and every part — beneath the whole figure',
  );
  // without the figure-stage opt (every direct caller, the WetLab miniature) there is no ground at all
  assert.ok(!expandDirect(tile, { figurePalette: pal }).some((i) => i.key.includes('#ground')), 'no opt, no ground');
  // an ungated tile on a figure stage is the golden, ground and all other devices absent
  const ungated = expandDirect(tileNoLook, { figureStage: true, figurePalette: pal });
  assert.equal(sha(ungated), TREE_GOLDEN, 'ungated + figure-stage → the pre-#2568 golden, byte for byte');
  // a palette with no bg offers nothing to paint the field with
  assert.ok(
    !expandDirect(tile, { figureStage: true, figurePalette: { swatches: ['#336699', '#eeeeee'] } }).some((i) =>
      i.key.includes('#ground'),
    ),
    'no palette bg → no ground',
  );
});

ok('ground: the deeper shed rung removes it and the figure stands; frozen keeps it; the seam wires it', () => {
  const pal = resolvePalette('praystation');
  const shed = expandDirect(tile, { figureStage: true, figurePalette: pal, figureGroundShed: true });
  assert.ok(!shed.some((i) => i.key.includes('#ground')), 'shed: the ground is gone');
  assert.equal(
    shed.filter((i) => /#(?:h|l\d\.\d)$/.test(i.key)).length,
    rig.bones.length,
    'shed: every part still stands (ink + grading carry it)',
  );
  const outfit = figureInkFamily(record.look, record.id, pal);
  assert.equal(shed.find((i) => i.key === 'a').tint, outfit.body, 'shed: the figure still wears its ink');
  const frozen = expandDirect(tile, { figureStage: true, figurePalette: pal, frozen: true });
  assert.ok(
    frozen.some((i) => i.key === 'a#ground'),
    'frozen: the ground stands (it is not motion)',
  );
  // the contract seam sets the figure-stage opt: a dealt creature on a LOOK stage carries its field
  const c = buildSceneContract({
    doc: { seed: 7, customAssets: [tile] },
    resolvedLayers: [{ id: 'L', isFx: false, items: items(), palette: pal }],
  });
  assert.ok(
    c.instances.some((i) => i.key === 'a#ground'),
    'the seam lays the ground',
  );
  // Stage C step 0 re-ladder — the seam wiring under the corrected ladder (this block pinned Stage B's
  // ladder for these same on-branch predicates; corrected in the same breath, at full strength):
  // rung 1 (perfTier1 alone) sheds the ornament only — the ground stands and every part stands…
  const rung1 = buildSceneContract({
    doc: { seed: 7, customAssets: [tile], perfTier1: true },
    resolvedLayers: [{ id: 'L', isFx: false, items: items(), palette: pal }],
  });
  assert.ok(
    rung1.instances.some((i) => i.key === 'a#ground'),
    'rung 1: the ground stands',
  );
  assert.ok(!rung1.instances.some((i) => /#\w+s\d+$/.test(i.key)), 'rung 1: the ornament is gone');
  assert.equal(
    rung1.instances.filter((i) => /#(?:h|l\d\.\d)$/.test(i.key)).length,
    rig.bones.length,
    'rung 1: every part stands',
  );
  // …rung 2 (perfTier1 + performance) sheds the ground too — slice 3's acceptance, now reachable live:
  // the ground is gone and the dressed figure still stands (frozen at rest on this rung, parts emitted)
  const rung2 = buildSceneContract({
    doc: { seed: 7, customAssets: [tile], perfTier1: true, quality: 'performance' },
    resolvedLayers: [{ id: 'L', isFx: false, items: items(), palette: pal }],
  });
  assert.ok(!rung2.instances.some((i) => i.key === 'a#ground'), 'rung 2: the ground is gone');
  assert.equal(
    rung2.instances.filter((i) => /#(?:h|l\d\.\d)$/.test(i.key)).length,
    rig.bones.length,
    'rung 2: every part still stands — ink + grading carry it',
  );
  // …the deepest rung is the collapse rung itself: the body alone, no ground, no parts
  const deep = buildSceneContract({
    doc: { seed: 7, customAssets: [tile], perfTier1: true, quality: 'performance', assetThin: true },
    resolvedLayers: [{ id: 'L', isFx: false, items: items(), palette: pal }],
  });
  assert.ok(!deep.instances.some((i) => i.key.includes('#')), 'deep rung: body alone — no ground, no parts');
});

// ── #2568 slice 4 — ornament density ──────────────────────────────────────────────────────────────
const tileNoOrn = { ...tile };
delete tileNoOrn.ornament;

ok('ornament channel: the tile stamps its genome count; the overlay door validates it like the gate', () => {
  assert.equal(tile.ornament, figureOrnamentCount(record), 'creatureTile stamps the genome-derived count');
  assert.ok(tile.ornament >= ORNAMENT_COUNT_MIN && tile.ornament <= ORNAMENT_COUNT_MAX, 'in the ruled band');
  assert.equal(ornamentCountForGenome(record.genome), tile.ornament, 'a pure function of the genome');
  assert.equal(sanitizeFigureOrnament(0), 0);
  assert.equal(sanitizeFigureOrnament(ORNAMENT_PER_FIGURE_MAX), ORNAMENT_PER_FIGURE_MAX);
  assert.equal(sanitizeFigureOrnament(ORNAMENT_PER_FIGURE_MAX + 1), null, 'over the per-figure cap: refused');
  assert.equal(sanitizeFigureOrnament(-1), null);
  assert.equal(sanitizeFigureOrnament(2.5), null, 'an integer or nothing');
  assert.equal(sanitizeFigureOrnament('3'), null);
  const [dropped] = sanitizeOverlay([{ ...tile, ornament: 99 }]);
  assert.ok(!('ornament' in dropped), 'a dishonest count is dropped at the door, never passed through');
  const [zero] = sanitizeOverlay([{ ...tile, ornament: 0 }]);
  assert.equal(zero.ornament, 0, 'a lawful zero survives the door');
  const imp = { id: 'user:a', category: 'organic', source: 'overlay', svg: body.svg, ornament: 5 };
  assert.ok(!('ornament' in sanitizeOverlay([imp])[0]), 'an ordinary import never carries the channel');
});

ok('ornament census: deterministic per genome, varies across genomes, bred records carry their own', () => {
  const counts = [];
  for (let s = 1; s <= 30; s++) {
    const rec = assembleCreature({ assetId: body.id, points, seed: s });
    const c = figureOrnamentCount(rec);
    assert.ok(c >= ORNAMENT_COUNT_MIN && c <= ORNAMENT_COUNT_MAX, `seed ${s}: in band`);
    assert.equal(figureOrnamentCount(assembleCreature({ assetId: body.id, points, seed: s })), c, 'deterministic');
    counts.push(c);
  }
  assert.ok(new Set(counts).size >= 5, `the count varies across genomes (saw ${new Set(counts).size} distinct)`);
  const parents = [101, 102, 103].map((s, i) =>
    assembleCreature({ assetId: ['org_blob_01', 'geo_hex_01', 'flora_flower_01'][i], points, seed: s }),
  );
  const child = breedCreature(parents, 7);
  assert.ok(child, 'a bred child assembles');
  const cc = figureOrnamentCount(child);
  assert.ok(cc >= ORNAMENT_COUNT_MIN && cc <= ORNAMENT_COUNT_MAX, 'the child’s count is in band');
  assert.equal(figureOrnamentCount(breedCreature(parents, 7)), cc, 'the child’s count is deterministic per genome');
  assert.equal(ornamentCountForGenome(null), null);
  assert.equal(figureOrnamentCount({}), null, 'no genome, no count');
});

ok('ornament: satellites ride the bones in the ruled count, dealt from the pile, wearing limb ink', () => {
  const pal = resolvePalette('praystation');
  const outfit = figureInkFamily(record.look, record.id, pal);
  const staged = expandDirect(tile, { figureStage: true, figurePalette: pal });
  const orns = ornsOf(staged);
  assert.equal(orns.length, tile.ornament, 'marks per dealt creature land on the stamped count (the ruled band)');
  assert.deepEqual(expandDirect(tile, { figureStage: true, figurePalette: pal }), staged, 'deterministic');
  assert.equal(new Set(staged.map((i) => i.key)).size, staged.length, 'every key unique');
  for (const o of orns) {
    assert.ok(STAGE.includes(o.asset), 'dealt from the same stage pile');
    assert.equal(o.tint, outfit.limb, 'wears the limb role’s ink');
    assert.equal(o.accent, outfit.body);
    const bone = rig.bones.find((b) => o.key.startsWith(`a#${b.id}s`));
    // #2568 slice 6 re-pin (cause: hero scale — the satellite's size reads back against the figure's
    // own tile scale, body scale ÷ the mark's 3, not the raw 3; the graded fill is what this pins)
    const figScale = staged.find((i) => i.key === 'a').scaleX;
    const fill = (Math.abs(o.scaleX) * 100) / (figScale * bone.len);
    assert.ok(near(fill, ORNAMENT_FILL, 0.01), `${o.key} graded small (${fill} ≈ ORNAMENT_FILL)`);
    assert.ok(ORNAMENT_FILL < PART_FILL_TIP_MIN, 'below the tip fill');
  }
  const order = staged.map((i) => i.key);
  const bodyAt = order.indexOf('a');
  for (const o of orns) {
    const at = order.indexOf(o.key);
    assert.ok(order.indexOf('a#ground') < at, 'ornament rides above the ground');
    assert.ok(
      o.key.includes('#hs') ? at > bodyAt : at < bodyAt,
      'limb satellites with the limb parts, head satellites with the head',
    );
  }
  // the miniature path sets no figure-stage opt: its sketch gains neither ground nor ornament
  const sketch = sketchInstancesAt(
    { record, bodyAsset: body, stageIds: STAGE, overlay: [], seed: 7, palette: pal },
    0.4,
  );
  assert.ok(
    !sketch.some((i) => i.key.includes('#ground') || /s\d+$/.test(i.key)),
    'the miniature keeps exactly its Stage A behaviour',
  );
});

ok('ornament: shed removes ornament before ground; gate-off and channel-off expansions stay byte-identical', () => {
  const pal = resolvePalette('praystation');
  const ornShed = expandDirect(tile, { figureStage: true, figurePalette: pal, figureOrnamentShed: true });
  assert.equal(ornsOf(ornShed).length, 0, 'the shallow rung: no ornament');
  assert.ok(
    ornShed.some((i) => i.key === 'a#ground'),
    'the shallow rung: the ground still stands',
  );
  const groundShed = expandDirect(tile, { figureStage: true, figurePalette: pal, figureGroundShed: true });
  assert.equal(ornsOf(groundShed).length, tile.ornament, 'the deeper rung alone: ornament still stands');
  assert.ok(!groundShed.some((i) => i.key === 'a#ground'), 'the deeper rung: the ground is gone');
  const both = expandDirect(tile, {
    figureStage: true,
    figurePalette: pal,
    figureOrnamentShed: true,
    figureGroundShed: true,
  });
  assert.ok(!both.some((i) => i.key.includes('#ground')) && ornsOf(both).length === 0, 'both rungs: neither device');
  const frozen = expandDirect(tile, { figureStage: true, figurePalette: pal, frozen: true });
  assert.equal(ornsOf(frozen).length, tile.ornament, 'frozen: ornament stands (it is not motion)');
  // no figure-stage opt → nothing; channel absent → ground but no ornament; gate absent → the golden
  assert.equal(ornsOf(expandDirect(tile, { figurePalette: pal })).length, 0, 'no opt, no ornament');
  const noChannel = expandDirect(tileNoOrn, { figureStage: true, figurePalette: pal });
  assert.equal(ornsOf(noChannel).length, 0, 'no channel, no ornament');
  assert.ok(
    noChannel.some((i) => i.key === 'a#ground'),
    'no channel: the ground still lays',
  );
  assert.equal(
    sha(expandDirect(tileNoLook, { figureStage: true, figurePalette: pal })),
    TREE_GOLDEN,
    'gate off (look stripped, channel still stamped) → the pre-#2568 golden, byte for byte',
  );
});

ok('ornament: the per-stage cap holds at a full hand — later figures get fewer, then none', () => {
  const pal = resolvePalette('praystation');
  const copies = Array.from({ length: 60 }, (_, i) => gInst(tile.id, `c${i}`, 100 + i, 100, 1));
  const map = new Map([[tile.id, tile]]);
  const out = expandCreatureInstances([...copies, ...gStage()], map, {
    seed: 7,
    t: 0.4,
    fitOf: davisFitOf(map),
    figureStage: true,
    figurePalette: pal,
  });
  const total = out.filter((i) => /(?:h|l\d\.\d)s\d+$/.test(i.key)).length;
  assert.equal(total, ORNAMENT_STAGE_MAX, 'the stage cap is reached exactly and never passed');
  assert.equal(ornsOf(out, 'c0').length, tile.ornament, 'the first figure deals its full count');
  assert.equal(ornsOf(out, 'c59').length, 0, 'once the cap is spent, later figures get none');
  // contract level, a full hand of twelve: the budget is respected and every figure still reads
  const dozen = Array.from({ length: 12 }, (_, i) => [`k${i}`, 60 + i * 70, 0]);
  const c = buildSceneContract({
    doc: { seed: 7, customAssets: [tile] },
    resolvedLayers: [{ id: 'L', isFx: false, items: items(dozen), palette: pal }],
  });
  const cOrns = c.instances.filter((i) => /(?:h|l\d\.\d)s\d+$/.test(i.key)).length;
  assert.ok(cOrns <= ORNAMENT_STAGE_MAX, `contract: ${cOrns} ornaments within the stage cap`);
  assert.ok(cOrns >= 12 * ORNAMENT_COUNT_MIN, 'contract: every figure carries at least the band’s floor');
  assert.equal(
    c.instances.filter((i) => i.key.endsWith('#ground')).length,
    12,
    'contract: one ground per figure at a full hand',
  );
});

// ── #2568 slice 5 — birth beat ─────────────────────────────────────────────────────────────────────────
// The channel (engine/figureBirths.mjs's fold, via the resolver) hands { births, driverSec } in; here
// the gather itself is pinned: convergence, the anchor law, and byte-identity outside the window.
const beatAt = (tNow, opts = {}) =>
  expandDirect(tile, {
    figureStage: true,
    figurePalette: resolvePalette('praystation'),
    figureBirths: { births: { a: 1 }, driverSec: tNow },
    ...opts,
  });
const distTo = (xs, ys) => {
  const byKey = new Map(ys.map((i) => [i.key, i]));
  return xs.reduce((s, i) => {
    const o = byKey.get(i.key);
    return o ? s + Math.hypot(i.x - o.x, i.y - o.y) : s;
  }, 0);
};

ok('birth beat: the channel door validates; the envelope is 1 at birth and exactly 0 at BEAT_SECONDS', () => {
  assert.equal(beatEnvelope(0), 1);
  assert.equal(beatEnvelope(BEAT_SECONDS), 0);
  assert.equal(beatEnvelope(BEAT_SECONDS + 1), 0, 'past the window: exactly 0');
  assert.ok(beatEnvelope(BEAT_SECONDS / 2) > 0 && beatEnvelope(BEAT_SECONDS / 2) < 1);
  assert.deepEqual(sanitizeFigureBirths({ births: { a: 1 }, driverSec: 2 }), {
    births: new Map([['a', 1]]),
    t: 2,
  });
  assert.equal(sanitizeFigureBirths(null), null);
  assert.equal(sanitizeFigureBirths({ births: {}, driverSec: 2 }), null, 'no births, no channel');
  assert.equal(sanitizeFigureBirths({ births: { a: 1 } }), null, 'no frame time, no channel');
  assert.equal(sanitizeFigureBirths({ births: { a: 'x' }, driverSec: 2 }), null, 'a dishonest time is dropped');
  assert.ok(BEAT_REACH > 0 && BEAT_SECONDS > 0);
});

ok('birth beat: parts converge onto the exact pose; body and ground never move; e = 0 is byte-identical', () => {
  const pal = resolvePalette('praystation');
  const rest = expandDirect(tile, { figureStage: true, figurePalette: pal });
  const partsAt = (tNow) => beatAt(tNow).filter((i) => /#(?:h|l\d\.\d)$/.test(i.key));
  const restParts = rest.filter((i) => /#(?:h|l\d\.\d)$/.test(i.key));
  const ds = [1, 1.15, 1.3, 1.44].map((tNow) => distTo(partsAt(tNow), restParts));
  assert.ok(ds[0] > 0, 'at the birth frame the parts start displaced');
  assert.ok(
    ds.every((d, i) => i === 0 || d < ds[i - 1]),
    `offsets shrink monotonically to 0 (${ds.map((d) => d.toFixed(1)).join(' → ')})`,
  );
  // bounded: no part starts farther than BEAT_REACH tile units (× the figure's own tile scale) away
  const figScale = rest.find((i) => i.key === 'a').scaleX;
  const byKey = new Map(restParts.map((i) => [i.key, i]));
  for (const p of partsAt(1)) {
    const o = byKey.get(p.key);
    assert.ok(Math.hypot(p.x - o.x, p.y - o.y) <= BEAT_REACH * figScale + 0.01, `${p.key}: within the bounded reach`);
  }
  // the satellites ride their bone's offset: displaced at birth, home at the window's end
  const restOrns = ornsOf(rest);
  assert.ok(distTo(ornsOf(beatAt(1)), restOrns) > 0, 'satellites gather with their bones');
  // the body is the anchor and the ground is its field: neither ever offsets
  for (const tNow of [1, 1.2, 1.44]) {
    assert.deepEqual(
      beatAt(tNow).find((i) => i.key === 'a'),
      rest.find((i) => i.key === 'a'),
      'the body never offsets',
    );
    assert.deepEqual(
      beatAt(tNow).find((i) => i.key === 'a#ground'),
      rest.find((i) => i.key === 'a#ground'),
      'the ground never offsets',
    );
  }
  // at the window's end the expansion is byte-identical to the same frame without the beat
  assert.equal(sha(beatAt(1 + BEAT_SECONDS)), sha(rest), 'age ≥ BEAT_SECONDS: byte-identical');
  assert.equal(sha(beatAt(3)), sha(rest), 'long past: byte-identical');
  // a birth entry for another tile, and no channel at all, change nothing
  assert.equal(
    sha(
      expandDirect(tile, { figureStage: true, figurePalette: pal, figureBirths: { births: { zzz: 1 }, driverSec: 1 } }),
    ),
    sha(rest),
    'another tile’s birth is not this tile’s beat',
  );
  // frozen at a birth frame = the exact rest pose (the frozen expansion, beat or none)
  assert.deepEqual(
    beatAt(1, { frozen: true }),
    expandDirect(tile, { figureStage: true, figurePalette: pal, frozen: true }),
    'frozen: no offsets',
  );
  // the miniature path (no figure-stage opt) cannot beat, even if a channel were handed in
  assert.equal(
    sha(expandDirect(tile, { figureBirths: { births: { a: 0.4 }, driverSec: 0.4 } })),
    sha(expandDirect(tile)),
    'no figure-stage opt → no beat (the miniature keeps its Stage A behaviour)',
  );
});

// ── #2568 slice 6 — hero scale ─────────────────────────────────────────────────────────────────────────
ok('hero scale: a gated creature grows ≈1.6× about its tile centre; the A/B switch and the gate hold', () => {
  const pal = resolvePalette('praystation');
  const hero = expandDirect(tile, { figureStage: true, figurePalette: pal });
  const plain = expandDirect(tile, { figureStage: true, figurePalette: pal, figureHeroScale: 0 });
  const bodyHero = hero.find((i) => i.key === 'a');
  const bodyPlain = plain.find((i) => i.key === 'a');
  assert.ok(
    near(bodyHero.scaleX / bodyPlain.scaleX, HERO_CREATURE_SCALE, 0.01),
    'the body instance carries the factor',
  );
  assert.equal(bodyHero.x, bodyPlain.x, 'growth is about the tile centre (x holds)');
  assert.equal(bodyHero.y, bodyPlain.y, 'growth is about the tile centre (y holds)');
  // the whole figure derives from the scaled transform: parts' spread from the centre scales with it
  const spread = (out) => {
    const ps = out.filter((i) => /#(?:h|l\d\.\d)$/.test(i.key));
    return Math.max(...ps.map((p) => Math.hypot(p.x - 220, p.y - 270)));
  };
  assert.ok(
    near(spread(hero) / spread(plain), HERO_CREATURE_SCALE, 0.02),
    `parts spread ×${(spread(hero) / spread(plain)).toFixed(3)}`,
  );
  const gHero = hero.find((i) => i.key === 'a#ground');
  const gPlain = plain.find((i) => i.key === 'a#ground');
  assert.ok(near(gHero.scaleX / gPlain.scaleX, HERO_CREATURE_SCALE, 0.01), 'the ground grows with the figure');
  // an explicit factor overrides; false reads as off; a junk factor reads as off
  const two = expandDirect(tile, { figureStage: true, figurePalette: pal, figureHeroScale: 2 });
  assert.ok(near(two.find((i) => i.key === 'a').scaleX / bodyPlain.scaleX, 2, 0.01), 'a stamped factor wins');
  assert.equal(
    sha(expandDirect(tile, { figureStage: true, figurePalette: pal, figureHeroScale: false })),
    sha(plain),
    'false ⇒ off',
  );
  assert.equal(
    sha(expandDirect(tile, { figureStage: true, figurePalette: pal, figureHeroScale: 'wide' })),
    sha(plain),
    'a junk factor ⇒ off, never a crash',
  );
  // gate-off stays the golden even with the factor live; figure-stage-off (the miniature) never grows
  assert.equal(
    sha(expandDirect(tileNoLook, { figureStage: true, figurePalette: pal })),
    TREE_GOLDEN,
    'ungated + figure-stage → the pre-#2568 golden, byte for byte',
  );
  assert.equal(
    sha(expandDirect(tile, { figurePalette: pal, figureHeroScale: 2 })),
    sha(expandDirect(tile, { figurePalette: pal })),
    'no figure-stage opt → the factor is inert (the miniature keeps its frame)',
  );
  // the seam: unstamped doc = hero on; creatureHeroScale 0 = off; the window override = off
  const cOn = contract({ kinemeTime: 0.4 });
  const cOff = contract({ kinemeTime: 0.4, creatureHeroScale: 0 });
  assert.ok(
    near(
      cOn.instances.find((i) => i.key === 'a').scaleX / cOff.instances.find((i) => i.key === 'a').scaleX,
      HERO_CREATURE_SCALE,
      0.01,
    ),
    'the seam defaults the factor on and the doc switch turns it off',
  );
  globalThis.__KC_CREATURE_HERO_OFF = true;
  try {
    assert.deepEqual(contract({ kinemeTime: 0.4 }).instances, cOff.instances, 'the window override turns it off');
  } finally {
    delete globalThis.__KC_CREATURE_HERO_OFF;
  }
});

// ── Casting C4 (#2599) — a cast hero is not scaled twice ─────────────────────────────────────────────────
ok('cast hero: a creature keyed h<slot>-… is not grown by HERO_CREATURE_SCALE; an ordinary p… key still is', () => {
  const pal = resolvePalette('praystation');
  const map = new Map([[tile.id, tile]]);
  const run = (key, opts = {}) =>
    expandCreatureInstances([gInst(tile.id, key, 220, 270, 3), ...gStage()], map, {
      seed: 7,
      t: 0.4,
      fitOf: davisFitOf(map),
      figureStage: true,
      figurePalette: pal,
      ...opts,
    });
  const castKey = `h0-${tile.id}`;
  const cast = run(castKey);
  const castOff = run(castKey, { figureHeroScale: 0 });
  const bodyOf = (out, k) => out.find((i) => i.key === k);
  assert.equal(
    bodyOf(cast, castKey).scaleX,
    bodyOf(castOff, castKey).scaleX,
    'the cast hero body keeps the size the cast gave it',
  );
  assert.equal(
    bodyOf(cast, `${castKey}#ground`).scaleX,
    bodyOf(castOff, `${castKey}#ground`).scaleX,
    'its ground is not grown either',
  );
  assert.equal(sha(cast), sha(castOff), 'the whole figure is exactly the unscaled figure');
  const marked = run(`p4-${tile.id}`);
  const markOff = run(`p4-${tile.id}`, { figureHeroScale: 0 });
  assert.ok(
    near(bodyOf(marked, `p4-${tile.id}`).scaleX / bodyOf(markOff, `p4-${tile.id}`).scaleX, HERO_CREATURE_SCALE, 0.01),
    'an ordinary creature mark still grows by the hero factor',
  );
});

console.log(`creatureRig.selfcheck: ${n} checks passed`);
