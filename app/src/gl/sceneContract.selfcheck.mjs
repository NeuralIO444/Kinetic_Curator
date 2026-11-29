// sceneContract.selfcheck.mjs — GL scene contract (Phase 0, #186):
// builder output shape, #185 top-down FX order, fxWraps fold,
// determinism, validation, and no-schema-change guarantee.
import assert from 'node:assert';
import {
  GL_CONTRACT_VERSION,
  CONTRACT_CANVAS,
  buildSceneContract,
  assertSceneContract,
  serializeSceneContract,
  figureGroundShed,
  figureOrnamentShed,
} from './sceneContract.js';
import { resolveLayers } from '../../../studio/render.mjs';
import { getRenderCaps } from '../data/quality.js';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';
import { ASSETS } from '../data/assets/index.js';
import { packInstanceData, INSTANCE_STRIDE, comboKey } from './renderer.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

const enabledAssets = Object.fromEntries(ASSETS.map((a) => [a.id, true]));
const caps = getRenderCaps('balanced', false);

function fixtureDoc() {
  const lp = (over) => ({ ...DEFAULT_LAYOUT_PARAMS, lifeDrift: 0, ...over });
  return {
    version: 1,
    seed: 1234,
    paletteId: 'praystation',
    paletteOverrides: null,
    layoutParams: lp({ count: 24 }),
    enabledAssets,
    quality: 'balanced',
    layers: [
      { id: 'bg', name: 'BG', type: 'content', visible: true, layerBlendMode: 'normal', layerOpacity: 1 },
      {
        id: 'fx1',
        name: 'FX 1',
        type: 'fx',
        visible: true,
        layerBlendMode: 'normal',
        layerOpacity: 0.9,
        effects: [
          { kind: 'rgbSplit', params: { dx: 3 } },
          { kind: 'grain', params: { amount: 0.4 } },
        ],
      },
      { id: 'top', name: 'Top', type: 'content', visible: true, layerBlendMode: 'screen', layerOpacity: 0.5 },
    ],
    activeLayerId: 'bg',
    layerSnapshots: {
      top: {
        seed: 99,
        paletteId: 'praystation',
        paletteOverrides: null,
        layoutParams: lp({ count: 10 }),
        caGrid: null,
        enabledAssets,
      },
    },
  };
}

function build(fixture = fixtureDoc()) {
  const resolvedLayers = resolveLayers(fixture, { caps });
  return buildSceneContract({ doc: fixture, resolvedLayers, caps });
}

ok('contract version and canvas', () => {
  assert.equal(GL_CONTRACT_VERSION, 1);
  assert.deepEqual({ ...CONTRACT_CANVAS }, { w: 1000, h: 700 });
  const s = build();
  assert.equal(s.version, 1);
  assert.deepEqual(s.canvas, { w: 1000, h: 700 });
  assert.equal(s.seed, 1234);
  assert.equal(s.quality, 'balanced');
});

ok('layers keep store order, types, opacity, blend', () => {
  const s = build();
  assert.deepEqual(
    s.layers.map((l) => l.id),
    ['bg', 'fx1', 'top'],
  );
  assert.deepEqual(
    s.layers.map((l) => l.type),
    ['content', 'fx', 'content'],
  );
  assert.deepEqual(s.compositeOrder, ['bg', 'fx1', 'top']);
  assert.equal(s.layers[2].blend, 'screen');
  assert.equal(s.layers[2].opacity, 0.5);
  assert.equal(s.layers[1].opacity, 0.9);
});

ok('fx stack recorded top-down, sanitized (#185 semantics frozen)', () => {
  const s = build();
  const fx = s.layers[1];
  assert.deepEqual(
    fx.fx.map((e) => e.kind),
    ['rgbSplit', 'grain'],
  );
  assert.equal(fx.fx[0].params.dx, 3);
  assert.equal(fx.fx[1].params.amount, 0.4);
  // unknown kinds are dropped by the builder, never crash the contract
  const dirty = fixtureDoc();
  dirty.layers[1].effects.push({ kind: 'vaporwave', params: {} });
  // #310: blur is cut from the roster — an old chain carrying it fails closed
  dirty.layers[1].effects.push({ kind: 'blur', params: { radius: 999 } });
  const s2 = build(dirty);
  assert.deepEqual(
    s2.layers[1].fx.map((e) => e.kind),
    ['rgbSplit', 'grain'],
  );
});

ok('fxWraps captures the buildLayerStack fold', () => {
  const s = build();
  assert.equal(s.fxWraps.length, 1);
  const w = s.fxWraps[0];
  assert.equal(w.fxLayerId, 'fx1');
  assert.equal(w.filterId, 'fx-fx1');
  assert.equal(w.opacity, 0.9);
  assert.deepEqual(w.contentLayerIds, ['bg']); // 'top' sits above the FX layer: not wrapped
});

ok('fxWraps: stacked FX layers each get a wrap (#227)', () => {
  const d = fixtureDoc();
  // Adjacent FX layers: the upper one wraps the lower one's output — the
  // old fold shed it because its direct segment was empty.
  d.layers = [
    { id: 'bg', name: 'BG', type: 'content', visible: true, layerBlendMode: 'normal', layerOpacity: 1 },
    {
      id: 'fx1',
      name: 'FX 1',
      type: 'fx',
      visible: true,
      layerBlendMode: 'normal',
      layerOpacity: 1,
      effects: [{ kind: 'invert', params: {} }],
    },
    {
      id: 'fx2',
      name: 'FX 2',
      type: 'fx',
      visible: true,
      layerBlendMode: 'normal',
      layerOpacity: 1,
      effects: [{ kind: 'posterize', params: { levels: 4 } }],
    },
    { id: 'top', name: 'Top', type: 'content', visible: true, layerBlendMode: 'normal', layerOpacity: 1 },
  ];
  const s = build(d);
  assert.equal(s.fxWraps.length, 2);
  assert.deepEqual(
    s.fxWraps.map((w) => w.fxLayerId),
    ['fx1', 'fx2'],
  );
  assert.deepEqual(s.fxWraps[0].contentLayerIds, ['bg']);
  assert.deepEqual(s.fxWraps[1].contentLayerIds, ['bg']);
  assert.deepEqual(s.shed.fxLayerIds, [], 'nothing shed: every FX layer has the canvas below it');
});

ok('fxWraps: bottom FX layer wraps the canvas background (#227)', () => {
  const d = fixtureDoc();
  d.layers = [
    {
      id: 'fx1',
      name: 'FX 1',
      type: 'fx',
      visible: true,
      layerBlendMode: 'normal',
      layerOpacity: 1,
      effects: [{ kind: 'invert', params: {} }],
    },
    { id: 'top', name: 'Top', type: 'content', visible: true, layerBlendMode: 'normal', layerOpacity: 1 },
  ];
  const s = build(d);
  assert.equal(s.fxWraps.length, 1);
  assert.deepEqual(s.fxWraps[0].contentLayerIds, []);
  assert.deepEqual(s.shed.fxLayerIds, []);
});

ok('instances are finite, layer-bound, draw-ordered', () => {
  const s = build();
  assert.ok(s.instances.length > 0);
  for (const it of s.instances) {
    for (const k of ['x', 'y', 'scaleX', 'scaleY', 'rotation', 'opacity']) {
      assert.ok(Number.isFinite(it[k]), `${k} finite`);
    }
    assert.ok(it.opacity >= 0 && it.opacity <= 1);
    assert.ok(/^#[0-9a-fA-F]{3,8}$/.test(it.tint));
  }
  const byLayer = {};
  for (const it of s.instances) (byLayer[it.layer] ??= []).push(it);
  assert.deepEqual(Object.keys(byLayer).sort(), ['bg', 'top']);
  assert.ok(byLayer.bg.length > byLayer.top.length); // 24 vs 10
});

ok('mirrored items negate scaleX', () => {
  const doc = fixtureDoc();
  doc.layoutParams = { ...doc.layoutParams, mirror: true, count: 20 };
  const s = build(doc);
  const mirrored = s.instances.filter((it) => it.scaleX < 0);
  assert.ok(mirrored.length > 0, 'mirror layout produces negative scaleX');
  for (const it of mirrored) assert.ok(it.scaleY > 0);
});

ok('atlas lists referenced assets, uv reserved for Phase 1', () => {
  const s = build();
  assert.ok(s.atlas.assets.length > 0);
  const ids = s.atlas.assets.map((a) => a.id);
  assert.deepEqual(ids, [...ids].sort()); // deterministic order
  for (const a of s.atlas.assets) {
    assert.equal(a.w, 100);
    assert.equal(a.h, 100);
    assert.equal(a.uv, null);
  }
  assert.deepEqual(s.textRuns, []);
});

ok('#550: textRuns is producerless — the contract pins it to [] whatever the doc carries', () => {
  // A doc (or a future producer) that smuggles text runs in must not reach the
  // renderer as anything but []: the renderer no longer throws on them, so THIS
  // is the boundary. Wiring live text has to change this test on purpose.
  const s = build({ ...fixtureDoc(), textRuns: [{ text: 'x' }] });
  assert.deepEqual(s.textRuns, []);
  assert.doesNotThrow(() => serializeSceneContract(s));
});

ok('builder is deterministic', () => {
  const a = serializeSceneContract(build());
  const b = serializeSceneContract(build());
  assert.equal(a, b);
});

ok('accum defaults null; enabled accum recorded and clamped', () => {
  assert.equal(build().accum, null);
  const doc = fixtureDoc();
  const s = buildSceneContract({
    doc,
    resolvedLayers: resolveLayers(doc, { caps }),
    accum: { enabled: true, fade: 5, background: '#101010' },
  });
  assert.deepEqual(s.accum, {
    enabled: true,
    fade: 0.99,
    optics: 0,
    tunnel: 0,
    prism: 0,
    flow: 0,
    echoes: 0,
    background: '#101010',
  });
});

ok('assertSceneContract rejects malformed scenes', () => {
  const s = build();
  assert.throws(() => assertSceneContract({ ...s, version: 999 }), /unsupported version/);
  const badLayer = build();
  badLayer.instances[0] = { ...badLayer.instances[0], layer: 'nope' };
  assert.throws(() => assertSceneContract(badLayer), /unknown layer/);
  const badFx = build();
  badFx.layers[1].fx = [{ kind: 'vaporwave', params: {} }];
  assert.throws(() => assertSceneContract(badFx), /unknown effect kind/);
  const badNum = build();
  badNum.instances[0] = { ...badNum.instances[0], x: NaN };
  assert.throws(() => assertSceneContract(badNum), /must be finite/);
  assert.throws(() => buildSceneContract({ doc: null, resolvedLayers: [] }), /doc required/);
});

ok('no store/schema changes: builder consumes existing shapes only', () => {
  // The fixture uses exactly the layer fields the store already persists
  // (id/name/type/visible/layerBlendMode/layerOpacity/effects). If a future
  // change adds a required builder input, this contract — not the store —
  // is where it lands (additive fields only, per #186).
  const doc = fixtureDoc();
  for (const l of doc.layers) {
    assert.ok(
      ['id', 'name', 'type', 'visible', 'layerBlendMode', 'layerOpacity'].every((k) => k in l),
      `layer ${l.id} carries only known fields`,
    );
  }
  assert.ok(build());
});

ok('Spine B (#388): packInstanceData skips missing atlas cells without throwing', () => {
  const instances = [
    {
      asset: 'ast-a',
      tint: '#ff0000',
      accent: '#00ff00',
      x: 10,
      y: 20,
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
      opacity: 1,
      vx: 0,
      vy: 0,
    },
    {
      asset: 'ast-b',
      tint: '#ff0000',
      accent: '#00ff00',
      x: 30,
      y: 40,
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
      opacity: 1,
      vx: 0,
      vy: 0,
    },
    {
      asset: 'ast-c',
      tint: '#ff0000',
      accent: '#00ff00',
      x: 50,
      y: 60,
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
      opacity: 1,
      vx: 0,
      vy: 0,
    },
  ];
  // Cells only has ast-a and ast-c; ast-b is missing (in flight bake)
  const cells = {
    [comboKey('ast-a', '#ff0000', '#00ff00')]: { u0: 0, v0: 0, u1: 0.5, v1: 0.5 },
    [comboKey('ast-c', '#ff0000', '#00ff00')]: { u0: 0.5, v0: 0.5, u1: 1, v1: 1 },
  };
  const packed = packInstanceData(instances, cells);
  // 2 valid instances * INSTANCE_STRIDE floats (stride grew 20→21 in #1129 PR2: glass flag; 21→24 in #1410: deform vec3; 24→25 in #1548: plate flag at the tail; 25→29 in #1585: matP vec4; 29→45 in S4: engraving block at the tail)
  // #2010 P3: 45→49, the distortion channel's four floats at the tail
  assert.equal(packed.length, 2 * INSTANCE_STRIDE);
  assert.equal(packed[0], 10); // instance 0 x
  assert.equal(packed[1], 20); // instance 0 y
  assert.equal(packed[INSTANCE_STRIDE], 50); // instance 2 x (instance 1 was skipped)
  assert.equal(packed[INSTANCE_STRIDE + 1], 60); // instance 2 y

  // Completely missing cells returns empty Float32Array, does not throw
  const empty = packInstanceData(instances, {});
  assert.equal(empty.length, 0);

  // Null instances/cells returns empty Float32Array, does not throw
  assert.equal(packInstanceData([], cells).length, 0);
  assert.equal(packInstanceData(instances, null).length, 0);
});

ok('#2568: the figure presentation shed predicates — ornament on the first rung, ground on the second', () => {
  // Stage C step 0 re-ladder (these predicates were introduced on this branch in Stage B; their pins are
  // corrected in the same breath): ornament mirrors dishCoalesceShed's shape — the tier-1 cut alone, at
  // any quality. It is pure decoration and sheds first.
  assert.equal(figureOrnamentShed(null), false);
  assert.equal(figureOrnamentShed({}), false, 'an exports/stills doc carries no governor state → never sheds');
  assert.equal(figureOrnamentShed({ perfTier1: true }), true, 'tier 1 alone sheds ornament');
  assert.equal(figureOrnamentShed({ perfTier1: true, quality: 'balanced' }), true, 'at any quality');
  assert.equal(figureOrnamentShed({ quality: 'performance' }), false, 'PERF alone keeps ornament');
  assert.equal(figureOrnamentShed({ perfTier1: true, quality: 'performance' }), true, 'both: ornament sheds');
  // ground mirrors contactShadowShed's shape: tier-1 extras gone AND quality at performance — one rung
  // below ornament, one above the region-collapse rung (body alone). Under it the dressed figure stands.
  assert.equal(figureGroundShed(null), false);
  assert.equal(figureGroundShed({}), false);
  assert.equal(figureGroundShed({ perfTier1: true }), false, 'the first rung keeps the ground');
  assert.equal(figureGroundShed({ perfTier1: true, quality: 'balanced' }), false);
  assert.equal(figureGroundShed({ quality: 'performance' }), false, 'PERF alone keeps the ground');
  assert.equal(figureGroundShed({ assetThin: true }), false, 'a deeper cut alone sheds nothing');
  assert.equal(
    figureGroundShed({ perfTier1: true, quality: 'performance' }),
    true,
    'tier 2 sheds the ground — the figure still stands on ink + grading',
  );
  assert.equal(
    figureGroundShed({ perfTier1: true, quality: 'performance', assetThin: true }),
    true,
    'still shed with thinning on top',
  );
});

console.log(`sceneContract.selfcheck: OK (${n} cases)`);
