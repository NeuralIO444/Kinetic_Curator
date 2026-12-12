// node src/engine/dishRig.selfcheck.mjs
// #2168 — the dish creature becomes PURE RIG (Matt, 2026-11-13 rulings 2, 3, 5, 6; the conversion ordered 2026-12-11).
// Pins: (1) the physics is the rig and is UNTOUCHED — the disc bodies hash exactly as they did before the conversion;
// (2) the slime skin is gone — no rim/body/core trio, no eye, one dealt part per live disc; (3) Davis deals the parts
// from the stage's own placed shapes (creatures excluded), head by head fit, the spine as one body-fit chain, each
// limb a chain; an empty stage deals the pilot disc; (4) the parts ride their discs rigidly, "up" along the carrying
// link; (5) the stage-colour law (figureInkFamily); (6) the outfit is dealt once per standing stage and re-dealt
// when the pile changes; (7) the Governor's rungs; (8) the piece-cap bound holds; (9) replay + snapshot exactness;
// (10) ruling 6 — no gate: any input that hosts a dish creature draws the rig.
import assert from 'node:assert/strict';
import { ASSETS } from '../data/assets/index.js';
import {
  createDishCreatureBuilder,
  dealDishOutfit,
  dishCreatureItemBound,
  dishRigShed,
  DISH_RIG,
  DISH_RADII,
  DISH_LIMB_RADII,
} from './dishCreature.js';
import { figureInkFamily } from './creatureRig.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n += 1;
  console.log(`  ok ${n} — ${name}`);
};
const fnv = (s) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
};

const PAL = { bg: '#0b0e12', ink: '#e8e4da', swatches: ['#7fe07a', '#2ec4b6', '#e0a458', '#b678e0'] };
const PINS = [
  { x: 500, y: 350 },
  { x: 220, y: 180 },
];
const L1 = { org_blob_01: [{ x: 85, y: 50, role: 'L' }] };
// a real stage: the layer's own placed shapes (plus a moth part, which must never join the pile)
const STAGE_IDS = ['org_leaf_02', 'org_pod_02', 'geo_tri_01', 'org_blob_01', 'geo_hex_01', 'org_petal_01'].filter(
  (id) => ASSETS.some((a) => a.id === id),
);
assert.ok(STAGE_IDS.length >= 5, `the stage fixture has enough library shapes (${STAGE_IDS.join(', ')})`);
const stageItems = () => [
  ...STAGE_IDS.map((id, k) => ({ key: `m${k}`, assetId: id, x: 100 + k * 40, y: 600 })),
  { key: 'creature:9:body', assetId: 'org_pod_02', _creature: true },
];
const entry = (stage) => [{ id: 'a', items: stage ? stageItems() : [], palette: PAL }];
const motionFor = (f) => () => ({ driverSec: f / 60, amounts: { breath: 0.5, drift: 1 }, canvasW: 1000, canvasH: 700 });
const input = (f, over = {}) => ({
  dishPins: PINS,
  dishFormed: [true, true],
  dishHosted: [true, false],
  seed: 4242,
  seedOffsets: null,
  loopTimeMs: f * 16.666,
  reducedMotion: false,
  assetAttach: {},
  ...over,
});
const dishOf = (e) => e[0].items.filter((i) => i.key && i.key.startsWith('dish:'));
function run(frames, over = {}, stage = false, b = createDishCreatureBuilder(), from = 0) {
  let e = entry(stage);
  for (let f = from; f < from + frames; f++) {
    e = entry(stage);
    b.append(input(f, typeof over === 'function' ? over(f) : over), e, ASSETS, motionFor(f));
  }
  return { b, e };
}

ok('the rig is untouched: the disc bodies hash exactly as before the conversion (300 frames, three scenes)', () => {
  // pins measured on main 4a28fd3 BEFORE the conversion (the same harness, the slime builder) — physics only
  const PRE = { plain: '97f7c383', limb: '14219d5c', band: '14219d5c' };
  const scenes = {
    plain: {},
    limb: { assetAttach: L1, dishPressure: [1, 0] },
    band: { assetAttach: L1, dishPressure: [1, 0], band: 'tighten', smoothed: 0.9 },
  };
  for (const [name, over] of Object.entries(scenes)) {
    const b = createDishCreatureBuilder();
    let acc = '';
    for (let f = 0; f < 300; f++) {
      b.append(input(f, over), entry(false), ASSETS, motionFor(f));
      acc += JSON.stringify(b.lastBodies());
    }
    assert.equal(fnv(acc), PRE[name], `${name}: the physics replays the pre-conversion animal`);
  }
  // and the stage under it does not steer it: the same scene on a dressed stage moves identically
  const b = createDishCreatureBuilder();
  let acc = '';
  for (let f = 0; f < 300; f++) {
    b.append(input(f), entry(true), ASSETS, motionFor(f));
    acc += JSON.stringify(b.lastBodies());
  }
  assert.equal(fnv(acc), PRE.plain, 'a dressed stage changes the clothes, never the motion');
});

ok('the slime skin is gone: one dealt part per live disc, no trio, no eye, every item a creature mark', () => {
  const { e } = run(200, { assetAttach: L1, dishPressure: [1, 0] }, true);
  const items = dishOf(e);
  assert.equal(items.length, DISH_RADII.length + DISH_LIMB_RADII.length, 'five body discs + five limb discs');
  assert.ok(!items.some((i) => /:(rim|body|core|eye)$/.test(i.key)), 'no slime trio, no eye');
  assert.equal(new Set(items.map((i) => i.key)).size, items.length, 'one part per disc');
  assert.ok(
    items.every((i) => i._creature === true),
    'never feeds the crowd',
  );
  assert.ok(
    items.every((i) => i.alpha === 100),
    'parts are opaque marks, not a wet skin',
  );
});

ok("Davis deals from the stage's own placed shapes — creatures excluded; head, body chain, limb chains", () => {
  const { e } = run(200, { assetAttach: L1, dishPressure: [1, 0] }, true);
  const pile = [...STAGE_IDS].sort();
  const want = dealDishOutfit(pile, 4242, 0, 1);
  const at = (k) => dishOf(e).find((i) => i.key === k).assetId;
  assert.ok(
    dishOf(e).every((i) => pile.includes(i.assetId)),
    'every part is a stage shape',
  );
  assert.equal(at('dish:0:0'), want.head, 'the head wears the head deal');
  for (let k = 1; k < DISH_RADII.length; k++)
    assert.equal(at(`dish:0:${k}`), want.body[k - 1], `spine ${k}: the body chain`);
  for (let k = 0; k < DISH_LIMB_RADII.length; k++)
    assert.equal(at(`dish:0:limb0:${k}`), want.limbs[0][k], `limb disc ${k}`);
  assert.equal(new Set(want.body).size, want.body.length, 'the trunk never repeats a part while the pile allows');
  assert.equal(new Set(want.limbs[0]).size, Math.min(pile.length, DISH_LIMB_RADII.length), 'nor does a limb');
  // the moth-part sentinel is _creature: it never joined the pile (the pile is exactly the placed shapes)
  const onlyMoth = [
    { id: 'a', items: [{ key: 'creature:0:body', assetId: 'geo_tri_01', _creature: true }], palette: PAL },
  ];
  const b = createDishCreatureBuilder();
  b.append(input(0), onlyMoth, ASSETS, motionFor(0));
  assert.equal(
    onlyMoth[0].items.find((i) => i.key === 'dish:0:0').assetId,
    DISH_RIG.pilot,
    'a layer holding only creatures deals from the pilot',
  );
});

ok('an empty stage deals the pilot disc, so a dish creature alone still appears', () => {
  const { e } = run(40, {}, false);
  assert.equal(dishOf(e).length, DISH_RADII.length);
  assert.ok(dishOf(e).every((i) => i.assetId === DISH_RIG.pilot));
});

ok('the parts ride their discs rigidly, "up" along the carrying link (the head along its heading)', () => {
  const { b, e } = run(240, {}, true);
  const bodies = b.lastBodies()[0];
  for (let k = 0; k < DISH_RADII.length; k++) {
    const it = dishOf(e).find((i) => i.key === `dish:0:${k}`);
    assert.equal(it.x, bodies[k].x, `disc ${k}: on its disc (x)`);
    assert.equal(it.y, bodies[k].y, `disc ${k}: on its disc (y)`);
    if (k > 0) {
      const link = (Math.atan2(bodies[k].y - bodies[k - 1].y, bodies[k].x - bodies[k - 1].x) * 180) / Math.PI;
      assert.ok(Math.abs(it.rotation - (link + 90)) < 1e-9, `disc ${k}: up along its link`);
    }
  }
  const head = dishOf(e).find((i) => i.key === 'dish:0:0');
  const tail = dishOf(e).find((i) => i.key === `dish:0:${DISH_RADII.length - 1}`);
  assert.ok(head.scale > tail.scale, 'the parts taper with the discs: the head is the largest');
  assert.ok(
    Math.abs(head.scale - (2 * DISH_RADII[0] * DISH_RIG.partFill) / 100) < 0.2,
    'a part spans its disc diameter × the fill (within the hover breath)',
  );
});

ok('the stage-colour law: the outfit is a palette family — body darkest, head the accent, limbs the mid tone', () => {
  const { e } = run(200, { assetAttach: L1, dishPressure: [1, 0] }, true);
  const fam = figureInkFamily('dish', 'd0:0', PAL);
  const at = (k) => dishOf(e).find((i) => i.key === k);
  assert.equal(at('dish:0:0').color, fam.head);
  assert.equal(at('dish:0:0').accent, fam.body);
  for (let k = 1; k < DISH_RADII.length; k++) {
    assert.equal(at(`dish:0:${k}`).color, fam.body);
    assert.equal(at(`dish:0:${k}`).accent, fam.head);
  }
  assert.equal(at('dish:0:limb0:2').color, fam.limb);
  assert.equal(at('dish:0:limb0:2').accent, fam.body);
  assert.ok(
    dishOf(e).every((i) => PAL.swatches.includes(i.color)),
    'no band: every colour is a palette swatch',
  );
  // a paletteless layer: every role wears the ink
  const bare = [{ id: 'a', items: [], palette: { ink: '#e8e4da' } }];
  const b = createDishCreatureBuilder();
  b.append(input(0), bare, ASSETS, motionFor(0));
  assert.equal(bare[0].items.find((i) => i.key === 'dish:0:0').color, '#e8e4da');
});

ok('the outfit is dealt once per standing stage, and re-dealt when the stage changes', () => {
  const b = createDishCreatureBuilder();
  const seen = [];
  for (let f = 0; f < 120; f++) {
    const e = entry(true);
    b.append(input(f), e, ASSETS, motionFor(f));
    if (f >= 60)
      seen.push(
        dishOf(e)
          .map((i) => `${i.key}=${i.assetId}`)
          .join('|'),
      );
  }
  assert.equal(new Set(seen).size, 1, 'a standing stage: the same clothes every frame');
  const other = [
    {
      id: 'a',
      items: [
        { key: 'x', assetId: 'geo_diamond_01' },
        { key: 'y', assetId: 'org_leaf_02' },
      ],
      palette: PAL,
    },
  ];
  b.append(input(120), other, ASSETS, motionFor(120));
  assert.ok(
    dishOf(other).every((i) => ['geo_diamond_01', 'org_leaf_02'].includes(i.assetId)),
    'a new stage redresses the creature from its own shapes',
  );
});

ok("the Governor's rungs: trimmed sheds limb tips, frozen sheds the limbs, collapsed is the head alone", () => {
  const rung = (over) => run(200, { assetAttach: L1, dishPressure: [1, 0], ...over }, true);
  const full = dishOf(rung({}).e);
  const trimmed = dishOf(rung({ perfTier1: true, quality: 'balanced' }).e);
  const frozen = dishOf(rung({ perfTier1: true, quality: 'performance' }).e);
  const collapsed = dishOf(rung({ perfTier1: true, quality: 'performance', assetThin: true }).e);
  assert.equal(dishRigShed({}), 'full');
  assert.equal(dishRigShed({ perfTier1: true, quality: 'balanced' }), 'trimmed');
  assert.equal(full.length, 10);
  assert.equal(trimmed.length, 5 + DISH_RIG.trimDepth, 'trimmed: the limb keeps root and mid');
  assert.ok(!trimmed.some((i) => i.key === `dish:0:limb0:${DISH_RIG.trimDepth}`));
  assert.equal(frozen.length, 5, 'frozen: head + body');
  assert.ok(!frozen.some((i) => i.key.includes(':limb')));
  assert.deepEqual(
    collapsed.map((i) => i.key),
    ['dish:0:0'],
    'collapsed: the head alone',
  );
});

ok('the piece-cap bound is never below what the rig appends', () => {
  for (const over of [
    {},
    { assetAttach: L1, dishPressure: [1, 0] },
    { assetAttach: L1, dishPressure: [1, 1], dishHosted: [true, true] },
  ]) {
    const inp = input(199, over);
    const { e } = run(200, over, true);
    const bound = dishCreatureItemBound(inp, ASSETS);
    assert.ok(dishOf(e).length <= bound, `${dishOf(e).length} ≤ ${bound}`);
  }
  assert.equal(dishCreatureItemBound(input(0), ASSETS), DISH_RADII.length, 'no L: one part per body disc');
});

ok('replay: the same frames give the same creature; a snapshot restored mid-take continues exactly', () => {
  const a = run(300, { assetAttach: L1, dishPressure: [1, 0] }, true);
  const b2 = run(300, { assetAttach: L1, dishPressure: [1, 0] }, true);
  assert.equal(JSON.stringify(a.e[0].items), JSON.stringify(b2.e[0].items));
  // snapshot at 150, restore into a FRESH builder (an empty outfit cache), run on: identical to the straight run
  const half = run(150, { assetAttach: L1, dishPressure: [1, 0] }, true);
  const fresh = createDishCreatureBuilder();
  assert.ok(fresh.restoreState(JSON.parse(JSON.stringify(half.b.snapshotState()))));
  const resumed = run(150, { assetAttach: L1, dishPressure: [1, 0] }, true, fresh, 150);
  assert.equal(
    JSON.stringify(resumed.e[0].items),
    JSON.stringify(a.e[0].items),
    'the restored take draws the same rig',
  );
});

ok('ruling 6: no gate — a take that hosts a dish creature with none of the newer fields draws the rig', () => {
  // the oldest dish input shape (#1634 slice 2: pins, formed, hosted, seed) — no loot, band, or perf fields
  const old = { dishPins: [{ x: 300, y: 300 }], dishFormed: [true], dishHosted: [true], seed: 9 };
  const b = createDishCreatureBuilder();
  let e;
  for (let f = 0; f < 40; f++) {
    e = entry(true);
    b.append(old, e, ASSETS);
  }
  const items = dishOf(e);
  assert.equal(items.length, DISH_RADII.length);
  assert.ok(
    items.every((i) => STAGE_IDS.includes(i.assetId)),
    'dealt from the stage, not the slime',
  );
});

console.log(`dishRig.selfcheck: ${n} checks ok`);
