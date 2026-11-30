// node src/engine/mothRig.selfcheck.mjs
// #2168 (the moth slice) — the moth as a pure rig: the skeleton converts to a mobile figure, poseFigure
// poses it rigidly, and the Governor's shed ladder reads the resolver input's governor fields.
import assert from 'node:assert/strict';
import { buildSkeleton, MOTH_SKELETON_PLAN } from './skeleton.js';
import { mothRigFromSkeleton, poseMothRig, mothRigShed, MOTH_RIG_BONES_MAX } from './mothRig.mjs';
import { createCreatureBuilder, MOTH } from './creature.js';
import { ASSETS } from '../data/assets/index.js';

const skel = (pose = {}) =>
  buildSkeleton({ seed: 77, creatureId: 'm0', plan: MOTH_SKELETON_PLAN, attach: null, pose, seedOffsets: null });

// 1. conversion: one head bone + fore chains; hind chains only while the second pair has size
{
  const rig = mothRigFromSkeleton(skel({ hindAmount: 0 }));
  assert.equal(rig.figure, 'mobile');
  assert.deepEqual(
    rig.bones.map((b) => b.id),
    ['h', 'l0.0', 'l0.1', 'l0.2', 'l1.0', 'l1.1', 'l1.2'],
    'head + two fore chains of three bones',
  );
  assert.equal(rig.bones[0].role, 'head');
  assert.ok(rig.bones.slice(1).every((b) => b.role === 'limb'));
  assert.equal(rig.bones[1].parent, null, 'a chain root is a root');
  assert.equal(rig.bones[2].parent, 'l0.0', 'children hang from their parent bone');
  const full = mothRigFromSkeleton(skel({ hindAmount: 1 }));
  assert.equal(full.bones.length, 1 + MOTH_RIG_BONES_MAX - 1, 'with hind chains: head + 12 limb bones');
  assert.equal(full.bones.length, MOTH_RIG_BONES_MAX);
  assert.equal(mothRigFromSkeleton(null), null);
  assert.equal(mothRigFromSkeleton({ bones: [] }), null);
}

// 2. poseFigure poses the rig rigidly: every posed bone keeps its authored length, children hang
//    exactly on their parent's tip, and the pose reproduces the skeleton's own bone geometry.
{
  const s = skel({ hindAmount: 1 });
  const posed = poseMothRig(mothRigFromSkeleton(s));
  const byId = new Map(posed.map((p) => [p.id, p]));
  for (const p of posed) assert.ok(Math.abs(Math.hypot(p.tx - p.x, p.ty - p.y) - p.len) < 1e-9, 'rigid: length kept');
  for (const p of posed) {
    const parentId =
      p.id.includes('.') && !p.id.endsWith('.0') ? p.id.replace(/\.\d$/, (m) => `.${Number(m.slice(1)) - 1}`) : null;
    if (parentId) {
      const par = byId.get(parentId);
      assert.ok(Math.abs(p.x - par.tx) < 1e-9 && Math.abs(p.y - par.ty) < 1e-9, 'child joint = parent tip');
    }
  }
  // the fore chains' posed tips land on the skeleton's own chain tips (the rig IS the skeleton's shape)
  const skelTips = new Map(
    s.bones.filter((b) => b.chain).map((b) => [`${b.chain}/${b.side}/${b.id.split('/')[2]}`, b.tip]),
  );
  for (const p of posed) {
    if (p.role !== 'limb') continue;
    const chainName = ['fore', 'fore', 'hind', 'hind'][Number(p.id.slice(1).split('.')[0])];
    const side = [0, 1].includes(Number(p.id.slice(1).split('.')[0]) % 2)
      ? Number(p.id.slice(1).split('.')[0]) % 2
        ? 'R'
        : 'L'
      : null;
    const depth = p.id.split('.')[1];
    const tip = skelTips.get(`${chainName}/${side}/${depth}`);
    assert.ok(tip && Math.abs(p.tx - tip.x) < 1e-6 && Math.abs(p.ty - tip.y) < 1e-6, `${p.id} tip = skeleton tip`);
  }
  // symmetry: the right chains are the left chains mirrored (x negated), exactly
  const L = posed.filter((p) => p.id.startsWith('l0.') || p.id.startsWith('l2.'));
  const R = posed.filter((p) => p.id.startsWith('l1.') || p.id.startsWith('l3.'));
  assert.equal(L.length, R.length);
  L.forEach((p, k) => {
    assert.ok(Math.abs(p.x + R[k].x) < 1e-9 && Math.abs(p.y - R[k].y) < 1e-9, 'mirrored joints');
    assert.ok(Math.abs(p.tx + R[k].tx) < 1e-9 && Math.abs(p.ty - R[k].ty) < 1e-9, 'mirrored tips');
  });
  // deterministic, and a frozen t does not matter to a mobile's authored rest (the flap is authored)
  assert.deepEqual(poseMothRig(mothRigFromSkeleton(s)), posed);
  assert.deepEqual(poseMothRig(mothRigFromSkeleton(s), 5), posed);
}

// 3. the shed ladder (the other families' rungs, on the resolver input's governor fields)
{
  assert.equal(mothRigShed(null), 'full');
  assert.equal(mothRigShed({}), 'full', 'no governor state (exports, stills): never sheds');
  assert.equal(mothRigShed({ perfTier1: true }), 'trimmed');
  assert.equal(mothRigShed({ perfTier1: true, quality: 'balanced' }), 'trimmed');
  assert.equal(mothRigShed({ perfTier1: true, quality: 'performance' }), 'frozen');
  assert.equal(mothRigShed({ perfTier1: true, quality: 'performance', assetThin: true }), 'collapsed');
  assert.equal(mothRigShed({ perfTier1: true, quality: 'performance', slowRender: true }), 'collapsed');
  assert.equal(mothRigShed({ quality: 'performance', assetThin: true }), 'full', 'tier 1 is the ladder\u2019s foot');
}

// 4. through the builder: shed rungs change the rig's standing, nothing else about the moth
{
  const entry = () => [
    {
      id: 'a',
      items: [{ x: 1, y: 1, assetId: 'org_pod_01' }],
      palette: { bg: '#111111', ink: '#eeeeee', swatches: ['#aa0000', '#2266cc'] },
    },
  ];
  const input = (over = {}) => ({
    dishPins: [{ x: 500, y: 350 }],
    dishFormed: [true],
    dishLimbs: [2],
    seed: 77,
    seedOffsets: null,
    loopTimeMs: 425, // a quarter beat: the wings are open, so a frozen frame visibly differs
    assetAttach: {},
    ...over,
  });
  const run = (over) => {
    const b = createCreatureBuilder();
    let e;
    for (let n = 0; n < MOTH.growFrames + MOTH.pairFrames + 2; n++) {
      e = entry();
      b.append(input(over), e, ASSETS);
    }
    return e[0].items.filter((i) => i._creature);
  };
  const fullItems = run({});
  const trimmed = run({ perfTier1: true });
  const frozen = run({ perfTier1: true, quality: 'performance' });
  const collapsed = run({ perfTier1: true, quality: 'performance', assetThin: true });
  assert.ok(trimmed.length < fullItems.length, 'trimmed sheds the tip parts');
  assert.ok(!trimmed.some((i) => /rig:l\d\.2$/.test(i.key)), 'no tip bone parts under trimmed');
  assert.ok(
    trimmed.some((i) => i.key.endsWith(':body')),
    'the body stands under trimmed',
  );
  assert.deepEqual(
    frozen.filter((i) => i.key.endsWith(':body')),
    fullItems.filter((i) => i.key.endsWith(':body')),
    'frozen keeps the body exactly',
  );
  assert.notDeepEqual(
    frozen.filter((i) => /rig:l0\.0$/.test(i.key)).map((i) => i.rotation),
    fullItems.filter((i) => /rig:l0\.0$/.test(i.key)).map((i) => i.rotation),
    'frozen holds the rest pose: the quarter-beat opening is gone',
  );
  assert.deepEqual(
    collapsed.map((i) => i.key),
    ['creature:0:body'],
    'collapsed: the dealt body part alone — no ground, no bone parts',
  );
}

console.log('mothRig.selfcheck: ok (#2168, the moth rig)');
