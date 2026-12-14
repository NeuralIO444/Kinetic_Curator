// fxFilters.selfcheck.mjs — FX layer system (#180): compiler recipes,
// fail-closed behavior, Showrunner shed wiring, layer model, and
// project round-trip.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import {
  FX_EFFECT_DEFS,
  FX_EFFECT_KINDS,
  FX_MENU_KINDS,
  FX_RACK,
  GRAIN_FAMILY_KINDS,
  sanitizeFxEffects,
  availableFxKinds,
  fxEffectInsertIndex,
  defaultFxEffects,
  defaultFxParams,
  compileFxPrimitives,
  renderFxFilterString,
  fxFilterId,
  fxFilterStringForLayer,
  isFxLayer,
} from './fxFilters.js';
import { BUILTIN_EFFECT_DEFS } from '../gl/bridge/builtinEffects.mjs';
import { EFFECT_IDS } from '../gl/shaders.mjs';
import { createLayersSlice } from '../state/slices/layersSlice.js';
import { normalizeLayers, serializeProject, parseProject } from '../state/projectDocument.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

// --- sanitize ---------------------------------------------------------------
ok('sanitize drops unknown kinds, clamps params, fills defaults', () => {
  const out = sanitizeFxEffects([
    { kind: 'rgbSplit', params: { dx: 999 } },
    { kind: 'explode', params: {} },
    null,
    { kind: 'grain' },
  ]);
  assert.equal(out.length, 2);
  assert.equal(out[0].kind, 'rgbSplit');
  assert.equal(out[0].params.dx, 24); // clamped to max
  assert.equal(out[1].params.amount, 0.4); // defaulted
});
ok('sanitize on non-array returns []', () => {
  assert.deepEqual(sanitizeFxEffects(null), []);
  assert.deepEqual(sanitizeFxEffects('nope'), []);
});

// #520 Phase 1 — grain-family-last enforcement
ok('#520: GRAIN_FAMILY_KINDS is exported and includes grain', () => {
  assert.ok(Array.isArray(GRAIN_FAMILY_KINDS));
  assert.ok(GRAIN_FAMILY_KINDS.includes('grain'));
});
ok('#520: defaultFxEffects is empty — empty rack is trivially valid', () => {
  const defs = defaultFxEffects();
  assert.deepEqual(defs, [], 'default rack starts empty');
  let moved = false;
  sanitizeFxEffects(defs, {
    onMove: () => {
      moved = true;
    },
  });
  assert.ok(!moved, 'empty stack must not trigger onMove');
});
ok('#520: grain mid-chain is moved to last, onMove fires with kind', () => {
  const moved = [];
  const out = sanitizeFxEffects(
    [
      { kind: 'grain', params: { amount: 0.4 } },
      { kind: 'rgbSplit', params: { dx: 3 } },
    ],
    { onMove: ({ kinds }) => moved.push(...kinds) },
  );
  assert.deepEqual(
    out.map((e) => e.kind),
    ['rgbSplit', 'grain'],
  );
  assert.deepEqual(moved, ['grain']);
});
ok('#520: grain at last position with non-grain before it — no move, onMove silent', () => {
  let moved = false;
  const out = sanitizeFxEffects(
    [
      { kind: 'rgbSplit', params: { dx: 3 } },
      { kind: 'grain', params: { amount: 0.4 } },
    ],
    {
      onMove: () => {
        moved = true;
      },
    },
  );
  assert.deepEqual(
    out.map((e) => e.kind),
    ['rgbSplit', 'grain'],
  );
  assert.ok(!moved);
});
ok('#520: multiple grain-family mid-chain all move to end, order preserved within group', () => {
  const moved = [];
  const out = sanitizeFxEffects(
    [
      { kind: 'grain', params: { amount: 0.2 } },
      { kind: 'grain', params: { amount: 0.6 } },
      { kind: 'displace', params: { scale: 24, seed: 7 } },
    ],
    { onMove: ({ kinds }) => moved.push(...kinds) },
  );
  assert.deepEqual(
    out.map((e) => e.kind),
    ['displace', 'grain', 'grain'],
  );
  assert.equal(out[1].params.amount, 0.2); // relative order within group preserved
  assert.equal(out[2].params.amount, 0.6);
  assert.deepEqual(moved, ['grain', 'grain']);
});
ok('#520: all-grain-family stack is valid (nothing non-grain follows any grain)', () => {
  let moved = false;
  const out = sanitizeFxEffects(
    [
      { kind: 'grain', params: { amount: 0.3 } },
      { kind: 'grain', params: { amount: 0.7 } },
    ],
    {
      onMove: () => {
        moved = true;
      },
    },
  );
  assert.equal(out.length, 2);
  assert.ok(!moved);
});
ok('#520: onMove absent — mid-chain grain still moves silently on non-load paths', () => {
  const out = sanitizeFxEffects([
    { kind: 'grain', params: { amount: 0.4 } },
    { kind: 'posterize', params: { levels: 4 } },
  ]);
  assert.deepEqual(
    out.map((e) => e.kind),
    ['posterize', 'grain'],
  );
});

// #520 Phase 1b — availableFxKinds offer-list
// #520 Phase 2 — post-accum grain split
ok('#520 Phase 2: grain-family split partitions effects correctly', () => {
  const effects = [
    { kind: 'rgbSplit', params: {} },
    { kind: 'posterize', params: {} },
    { kind: 'grain', params: {} },
  ];
  const pre = effects.filter((f) => !GRAIN_FAMILY_KINDS.includes(f.kind));
  const fin = effects.filter((f) => GRAIN_FAMILY_KINDS.includes(f.kind));
  assert.deepEqual(
    pre.map((f) => f.kind),
    ['rgbSplit', 'posterize'],
  );
  assert.deepEqual(
    fin.map((f) => f.kind),
    ['grain'],
  );
});
ok('#520 Phase 2: grain-free stack has empty finEffects', () => {
  const effects = [
    { kind: 'rgbSplit', params: {} },
    { kind: 'invert', params: {} },
  ];
  const fin = effects.filter((f) => GRAIN_FAMILY_KINDS.includes(f.kind));
  assert.deepEqual(fin, []);
});
ok('#520 Phase 2: renderer.mjs local GRAIN_FAMILY_KINDS matches fxFilters.js', () => {
  // renderer.mjs must stay in sync with GRAIN_FAMILY_KINDS — it can't import
  // from src/fx/ because the parity harness only serves src/gl/.
  const src = readFileSync(new URL('../gl/renderer.mjs', import.meta.url).pathname, 'utf8');
  const m = src.match(/const GRAIN_FAMILY_KINDS\s*=\s*(\[[^\]]*\])/);
  assert.ok(m, 'renderer.mjs must define local GRAIN_FAMILY_KINDS');
  const local = JSON.parse(m[1].replace(/'/g, '"'));
  assert.deepEqual(local, GRAIN_FAMILY_KINDS, 'renderer.mjs local constant must match fxFilters.js');
});

// #520 Phase 1b — availableFxKinds offer-list
ok('#520 Phase 1b: availableFxKinds — empty stack offers all live kinds in slot order', () => {
  const kinds = availableFxKinds([]);
  // #1022 — EF-1 holds sharpen and haze now; every slot has live kinds
  const ef1 = FX_RACK.find((s) => s.slot === 'EF-1').kinds;
  const ef2 = FX_RACK.find((s) => s.slot === 'EF-2').kinds;
  const ef3 = FX_RACK.find((s) => s.slot === 'EF-3').kinds;
  const ef4 = FX_RACK.find((s) => s.slot === 'EF-4').kinds;
  assert.deepEqual(kinds, [...ef1, ...ef2, ...ef3, ...ef4]);
  assert.ok(!kinds.some((k) => FX_RACK.find((s) => s.slot === 'EF-1').stubs.includes(k)), 'no stubs in offer-list');
});
ok('#1609 (D6): availableFxKinds — a present kind leaves the offer-list, its slot-mates stay', () => {
  // Re-pinned from #520 Phase 1b's filled-slot law: D6 killed the per-slot
  // ration, so only the kind itself is un-offered — free picks mean the
  // rest of EF-2 (and every other family) stays reachable in one layer.
  const kinds = availableFxKinds([{ kind: 'rgbSplit', params: {} }]);
  assert.ok(!kinds.includes('rgbSplit'), 'rgbSplit already in the layer');
  assert.ok(kinds.includes('displace'), 'same EF-2 slot: displace still offered (free picks)');
  assert.ok(kinds.includes('tear'), 'same EF-2 slot: tear still offered');
  assert.ok(kinds.includes('posterize'), 'EF-3 still available');
  assert.ok(kinds.includes('grain'), 'EF-4 still available');
});
ok('#1609 (D6): availableFxKinds — the CRT recipe is buildable in one layer', () => {
  // The acceptance case: Scanlines + Halo + Grain (all EF-4) + RGB Split
  // (EF-2) must each stay on offer until all four are in the layer.
  let effects = [];
  for (const kind of ['scanlines', 'halo', 'grain', 'rgbSplit']) {
    assert.ok(availableFxKinds(effects).includes(kind), `${kind} on offer at ${effects.length} effects`);
    effects = [...effects, { kind, params: {} }];
  }
  assert.equal(effects.length, 4);
});
ok('#1609 (D6): availableFxKinds — a full layer (MAX_FX_EFFECTS) returns empty', () => {
  const effects = [
    { kind: 'sharpen', params: {} },
    { kind: 'rgbSplit', params: {} },
    { kind: 'posterize', params: {} },
    { kind: 'grain', params: {} },
  ];
  assert.deepEqual(availableFxKinds(effects), []);
});

// #520 Phase 1b — fxEffectInsertIndex ordered insertion
ok('#520 Phase 1b: fxEffectInsertIndex — EF-3 inserts before EF-4', () => {
  const effects = [
    { kind: 'rgbSplit', params: {} },
    { kind: 'grain', params: {} },
  ];
  assert.equal(fxEffectInsertIndex('posterize', effects), 1); // before grain (EF-4)
});
ok('#520 Phase 1b: fxEffectInsertIndex — EF-2 appends before any higher slot', () => {
  assert.equal(fxEffectInsertIndex('rgbSplit', []), 0);
  assert.equal(fxEffectInsertIndex('grain', [{ kind: 'rgbSplit', params: {} }]), 1);
});
ok('#520 Phase 1b: fxEffectInsertIndex — unknown kind appends', () => {
  assert.equal(fxEffectInsertIndex('vaporwave', [{ kind: 'grain', params: {} }]), 1);
});

ok('#310/#704: add-menu stays curated, roster stays renderable', () => {
  // #704 — halo joins the menu: the chiaroscuro mode needs it reachable, and
  // it is the only effect in the set tuned for a dark ground. The list is an
  // explicit gate (a curated subset of the roster), so additions are a
  // deliberate edit here rather than something a data change does quietly.
  // #1022 — sharpen and haze join: the Blur / Focus slot must offer something.
  // #1490 — feedbackWarp joins: the spectral feedback warp's amount must be
  // reachable from the add surfaces or the warp could never be turned on.
  assert.deepEqual(FX_MENU_KINDS, [
    'rgbSplit',
    'displace',
    'tear',
    'slice',
    'invert',
    'halo',
    'sharpen',
    'haze',
    'feedbackWarp',
    'bloom', // #2737 (TL2.2): bloom joins — KINETIC can deal it
  ]);
  assert.ok(!FX_EFFECT_KINDS.includes('blur'), 'blur is cut from the roster');
  for (const k of FX_MENU_KINDS) assert.ok(FX_EFFECT_KINDS.includes(k), `${k} stays in the roster`);
  // The five demoted effects stay renderable: they compile, they just leave the menu.
  for (const k of ['grain', 'scanlines', 'posterize', 'solarize', 'edge']) {
    assert.ok(FX_EFFECT_KINDS.includes(k), `${k} stays renderable`);
    assert.ok(!FX_MENU_KINDS.includes(k), `${k} leaves the add-menu`);
  }
});
// --- compiler recipes -------------------------------------------------------
ok('rgbSplit compiles to 7 prims in recipe order', () => {
  const prims = compileFxPrimitives([{ kind: 'rgbSplit', params: { dx: 3 } }]);
  assert.deepEqual(
    prims.map((p) => p.prim),
    ['feColorMatrix', 'feColorMatrix', 'feColorMatrix', 'feOffset', 'feOffset', 'feBlend', 'feBlend'],
  );
  assert.equal(prims[3].attrs.dx, 3);
  assert.equal(prims[4].attrs.dx, -3);
  assert.equal(prims[6].attrs.mode, 'screen');
});
ok('rgbSplit dx accepts live modulation', () => {
  const prims = compileFxPrimitives([{ kind: 'rgbSplit', params: { dx: 3 } }], { dxMod: 2 });
  assert.equal(prims[3].attrs.dx, 5);
  assert.equal(prims[4].attrs.dx, -5);
});
ok('displace: turbulence + displacement map, octaves clamped', () => {
  const prims = compileFxPrimitives([{ kind: 'displace', params: { scale: 24, seed: 7 } }], { octaves: 2 });
  assert.deepEqual(
    prims.map((p) => p.prim),
    ['feTurbulence', 'feDisplacementMap'],
  );
  assert.equal(prims[0].attrs.numOctaves, 2);
  assert.equal(prims[0].attrs.seed, 7);
  assert.equal(prims[1].attrs.scale, 24);
});
ok('tear: x-only displacement via flattened Y channel', () => {
  const prims = compileFxPrimitives([{ kind: 'tear', params: { bands: 18, amount: 12 } }]);
  assert.deepEqual(
    prims.map((p) => p.prim),
    ['feTurbulence', 'feComponentTransfer', 'feDisplacementMap'],
  );
  const flat = prims[1].children[0];
  assert.equal(flat.prim, 'feFuncG');
  assert.equal(flat.attrs.intercept, 0.5); // Y displacement exactly 0
  assert.equal(prims[2].attrs.scale, 48); // amount * 4
});
ok('grain: noise alpha composited over source', () => {
  const prims = compileFxPrimitives([{ kind: 'grain', params: { amount: 0.4 } }]);
  assert.deepEqual(
    prims.map((p) => p.prim),
    ['feTurbulence', 'feColorMatrix', 'feComposite', 'feComposite'],
  );
  assert.equal(prims[2].attrs.operator, 'in'); // alpha-aware: grain masked by source alpha
  assert.equal(prims[2].attrs.in2, 'SourceAlpha');
  assert.equal(prims[3].attrs.operator, 'over');
  assert.equal(prims[3].attrs.in2, 'SourceGraphic');
});
ok('#192: no FX culling — grain compiles, octaves come from the tier budget', () => {
  // The old shedLevel mechanism is retired: every sanitized effect compiles
  // at full fidelity, and the governor sheds resolution instead.
  const withGrain = compileFxPrimitives([{ kind: 'grain', params: { amount: 0.4 } }], {});
  assert.equal(withGrain.length, 4);
  const disp = compileFxPrimitives([{ kind: 'displace', params: { scale: 24, seed: 7 } }], { octaves: 3 });
  assert.equal(disp[0].attrs.numOctaves, 3);
  const disp1 = compileFxPrimitives([{ kind: 'displace', params: { scale: 24, seed: 7 } }], { octaves: 1 });
  assert.equal(disp1[0].attrs.numOctaves, 1); // tier budget still clamps noise detail
  const rgb = compileFxPrimitives([{ kind: 'rgbSplit', params: { dx: 3 } }], {});
  assert.equal(rgb.length, 7);
});
ok('unknown kinds fail closed mid-stack', () => {
  const prims = compileFxPrimitives([
    { kind: 'rgbSplit', params: { dx: 3 } },
    { kind: 'vaporwave' },
    { kind: 'grain', params: { amount: 0.4 } },
  ]);
  assert.equal(prims.length, 11); // 7 + 4, the unknown one skipped
});
ok('stack chains top-down: later effects read earlier output', () => {
  const prims = compileFxPrimitives([
    { kind: 'rgbSplit', params: { dx: 3 } },
    { kind: 'grain', params: { amount: 0.4 } },
  ]);
  assert.equal(prims.length, 11);
  // First effect still reads the raw source...
  assert.equal(prims[0].attrs.in, 'SourceGraphic');
  assert.equal(prims[1].attrs.in, 'SourceGraphic');
  assert.equal(prims[2].attrs.in, 'SourceGraphic');
  // ...but its output is named and consumed by grain — not orphaned
  const splitOut = prims[6].attrs.result;
  assert.ok(splitOut, 'non-final effect gets a named output');
  assert.equal(prims[9].attrs.in2, splitOut); // grain alpha-masked by split output
  assert.equal(prims[10].attrs.in2, splitOut); // grain composited over split output
  assert.ok(!('result' in prims[10].attrs), 'final effect output stays implicit (filter output)');
});
ok('three-deep chain threads every stage', () => {
  const prims = compileFxPrimitives([
    { kind: 'posterize', params: { levels: 4 } },
    { kind: 'rgbSplit', params: { dx: 3 } },
    { kind: 'grain', params: { amount: 0.4 } },
  ]);
  assert.equal(prims.length, 12); // 1 + 7 + 4
  const postOut = prims[0].attrs.result;
  assert.ok(postOut);
  assert.equal(prims[1].attrs.in, postOut); // rgbSplit reads posterized source
  const splitOut = prims[7].attrs.result;
  assert.ok(splitOut);
  assert.equal(prims[11].attrs.in2, splitOut); // grain over split-of-posterize
});
ok('primBudget warns but never drops (binding degradation is the shed ladder)', () => {
  const prims = compileFxPrimitives([{ kind: 'rgbSplit', params: { dx: 3 } }], { primBudget: 4 });
  assert.equal(prims.length, 7);
});

// --- string renderer ----------------------------------------------------------
ok('renderFxFilterString: region clamped, ids unique and sanitized', () => {
  const prims = compileFxPrimitives([{ kind: 'rgbSplit', params: { dx: 3 } }]);
  const s = renderFxFilterString(fxFilterId('layer-abc 123'), prims);
  assert.ok(s.includes('id="fx-layer-abc_123"'));
  assert.ok(s.includes('x="0%" y="0%" width="100%" height="100%"'));
  const ids = [...s.matchAll(/result="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length); // unique
  for (const id of ids) assert.ok(s.includes(`in="${id}"`) || s.includes(`in2="${id}"`)); // all wired
});
ok('fxFilterStringForLayer returns null for empty stacks', () => {
  assert.equal(fxFilterStringForLayer({ id: 'x', effects: [] }), null);
  assert.equal(fxFilterStringForLayer({ id: 'x', effects: [{ kind: 'nope' }] }), null);
});

// --- layer model --------------------------------------------------------------
function driveSlice() {
  let state = {
    layers: [
      { id: 'layer-1', name: 'Layer 1', type: 'content', visible: true, layerBlendMode: 'normal', layerOpacity: 1 },
    ],
    activeLayerId: 'layer-1',
    layerSnapshots: {},
    selectedFxLayerId: null,
    seed: 42,
    paletteId: 'praystation',
    paletteOverrides: null,
    layoutParams: { count: 100 },
    lockedParams: {},
    caGrid: null,
    enabledAssets: {},
  };
  const set = (fn) => {
    state = { ...state, ...fn(state) };
  };
  return { api: createLayersSlice(set), get: () => state };
}

ok('addFxLayer: fx layer on top, content state untouched', () => {
  const { api, get } = driveSlice();
  api.addFxLayer();
  const s = get();
  assert.equal(s.layers.length, 2);
  const fx = s.layers[1];
  assert.equal(fx.type, 'fx');
  assert.equal(fx.name, 'FX 1');
  assert.deepEqual(fx.effects, defaultFxEffects());
  assert.equal(s.activeLayerId, 'layer-1'); // not stolen
  assert.deepEqual(s.layerSnapshots, {}); // no snapshot created
  assert.equal(s.selectedFxLayerId, fx.id);
  assert.ok(isFxLayer(fx) && !isFxLayer(s.layers[0]));
});
ok('setActiveLayer ignores FX targets', () => {
  const { api, get } = driveSlice();
  api.addFxLayer();
  const fxId = get().layers[1].id;
  api.setActiveLayer(fxId);
  assert.equal(get().activeLayerId, 'layer-1');
});
ok('#1609 (D6): duplicateLayer refuses a second FX layer at the skeleton cap', () => {
  // Re-pinned from the deep-clone test: with one FX layer by law, its DUP
  // can never produce a copy — the cap refuses first, so the effect-stack
  // clone branch is unreachable for FX (it still serves content layers).
  const { api, get } = driveSlice();
  api.addFxLayer();
  const fxId = get().layers[1].id;
  api.fxEffectAdd(fxId, 'rgbSplit');
  api.fxEffectSetParam(fxId, 0, 'dx', 10);
  api.duplicateLayer(fxId);
  const s = get();
  assert.equal(s.layers.length, 2); // refused — still one FX layer
  assert.equal(s.layers[1].effects[0].params.dx, 10); // original untouched
});
ok('effect CRUD is fail-closed', () => {
  const { api, get } = driveSlice();
  api.addFxLayer();
  const fxId = get().layers[1].id;
  // default stack: empty
  api.fxEffectAdd('nope', 'tear'); // bad layerId — rejected
  api.fxEffectAdd(fxId, 'vaporwave'); // unknown kind — rejected
  assert.equal(get().layers[1].effects.length, 0); // unchanged
  // add rgbSplit (EF-2)
  api.fxEffectAdd(fxId, 'rgbSplit');
  assert.equal(get().layers[1].effects.length, 1);
  // #1609 (D6) — free picks: tear is EF-2, same family as rgbSplit, and is
  // ACCEPTED now (the #520 Phase 1b slot rejection died with the binding).
  // Re-pinned: the fail-closed property that survives is the duplicate —
  // a kind already in the layer is not offered again, so it refuses.
  api.fxEffectAdd(fxId, 'rgbSplit');
  assert.equal(get().layers[1].effects.length, 1); // still 1 — duplicate refused
  api.fxEffectAdd(fxId, 'tear');
  assert.equal(get().layers[1].effects.length, 2);
  // posterize is EF-3 — accepted, inserted after the EF-2 pair (slot order)
  api.fxEffectAdd(fxId, 'posterize');
  assert.equal(get().layers[1].effects.length, 3);
  assert.deepEqual(
    get().layers[1].effects.map((e) => e.kind),
    ['rgbSplit', 'tear', 'posterize'],
  );
  assert.deepEqual(get().layers[1].effects[2].params, defaultFxParams('posterize'));
  api.fxEffectRemove(fxId, 99);
  api.fxEffectReorder(fxId, 0, 99);
  api.fxEffectSetParam(fxId, 0, 'dx', 'not-a-number');
  api.fxEffectSetParam(fxId, 0, 'bogus', 5);
  assert.equal(get().layers[1].effects.length, 3);
  assert.equal(get().layers[1].effects[0].params.dx, 3); // NaN -> default
  api.fxEffectSetParam(fxId, 0, 'dx', 1000);
  assert.equal(get().layers[1].effects[0].params.dx, 24); // clamped
  // #554: the editor emits raw Number(e.target.value) per tick — the store is
  // the sanitize point, so hostile ticks never sit in live state between frames.
  api.fxEffectSetParam(fxId, 0, 'dx', -1000);
  assert.equal(get().layers[1].effects[0].params.dx, 0); // clamped to min
  api.fxEffectSetParam(fxId, 0, 'dx', Infinity);
  assert.equal(get().layers[1].effects[0].params.dx, 3); // non-finite -> default
  api.fxEffectSetParam(fxId, 0, 'dx', 24);
  api.fxEffectReorder(fxId, 0, 1); // swap rgbSplit ↔ tear
  assert.equal(get().layers[1].effects[0].kind, 'tear');
  api.fxEffectRemove(fxId, 0);
  assert.equal(get().layers[1].effects.length, 2);
});
// #554 — the builtin u_p packers clamp for themselves (the GL harness serves
// only src/gl, so they cannot import the catalog). This is the drift gate:
// for every builtin knob, the packer's clamp must equal sanitizeFxEffects'.
ok('#554: builtin u_p packers agree with the catalog sanitize — hostile values never reach the shader', () => {
  const HOSTILE = [NaN, Infinity, -Infinity, -1e9, 1e9, 0, 1, -1, 'x', null, undefined];
  const packFor = (kind, params) => {
    const def = BUILTIN_EFFECT_DEFS.find((d) => d.kind === kind);
    return def.make(EFFECT_IDS).passes[0].params(params);
  };
  // packed slot per knob (invert has none). grain amount lives on u_p.y (#821).
  const KNOBS = { rgbSplit: ['dx', 1000, 0], grain: ['amount', 1, 1], posterize: ['levels', 1, 0] };
  for (const [kind, [key, scale, slot]] of Object.entries(KNOBS)) {
    for (const v of HOSTILE) {
      const want = sanitizeFxEffects([{ kind, params: { [key]: v } }])[0].params[key];
      const packed = packFor(kind, { [key]: v });
      const got = packed[slot] * scale;
      assert.ok(Number.isFinite(got), `${kind}.${key}=${String(v)} packs finite`);
      assert.ok(Math.abs(got - want) < 1e-9, `${kind}.${key}=${String(v)}: packer ${got} !== catalog ${want}`);
      if (kind === 'grain') assert.equal(packed[0], 0, 'grain must not write u_p.x');
    }
    assert.ok(
      Math.abs(packFor(kind, {})[slot] * scale - FX_EFFECT_DEFS[kind].params[key].def) < 1e-9,
      `${kind} default`,
    );
  }
  assert.deepEqual(packFor('invert', {}), [0, 0, 0, 0]);
});
ok('#704: the SVG halo is identity at defaults and approximates the bloom otherwise', () => {
  const idle = compileFxPrimitives(
    [{ kind: 'halo', params: { amount: 0, radius: 18, threshold: 0.45, vignette: 0 } }],
    {},
  );
  assert.deepStrictEqual(
    idle.map((p) => p.prim),
    ['feOffset'],
    'defaults must pass the layer through',
  );
  const bloom = compileFxPrimitives(
    [{ kind: 'halo', params: { amount: 0.8, radius: 24, threshold: 0.4, vignette: 0 } }],
    {},
  );
  const prims = bloom.map((p) => p.prim);
  assert.ok(prims.includes('feComponentTransfer'), 'the bright-pass keeps a dark ground dark');
  assert.ok(
    prims.includes('feGaussianBlur'),
    'the SVG half spreads with a gaussian — the GL half deliberately does not',
  );
  assert.ok(prims.includes('feComposite'), 'the bloom is composited back over the source');
  const vig = compileFxPrimitives(
    [{ kind: 'halo', params: { amount: 0, radius: 18, threshold: 0.45, vignette: 0.7 } }],
    {},
  );
  assert.ok(
    vig.some((p) => p.prim === 'feFlood'),
    'the vignette darkens with a flood',
  );
  assert.ok(
    vig.some((p) => p.prim === 'feBlend' && p.attrs.mode === 'multiply'),
    'and multiplies it in',
  );
  // Hostile values must not emit junk primitives.
  for (const bad of [NaN, -5, null, 'x']) {
    const out = compileFxPrimitives(
      [{ kind: 'halo', params: { amount: bad, radius: bad, threshold: bad, vignette: bad } }],
      {},
    );
    assert.ok(out.length >= 1 && out.every((p) => typeof p.prim === 'string'), `halo ${bad} must still compile`);
  }
});
ok('#1022: no rack slot presents as available while unable to hold an effect', () => {
  for (const slot of FX_RACK) {
    assert.ok(slot.kinds.length > 0, `${slot.slot} (${slot.label}) has no live kind`);
    for (const k of slot.kinds) assert.ok(FX_EFFECT_KINDS.includes(k), `${slot.slot} kind ${k} is not in the roster`);
  }
  assert.deepEqual(FX_RACK.find((s) => s.slot === 'EF-1').kinds, ['sharpen', 'haze']);
  // A slot may keep honest "planned" stubs next to live kinds (EF-4 does); what it must not do
  // is show ONLY stubs. EF-1's two stubs are built, so it shows none.
  assert.deepEqual(FX_RACK.find((s) => s.slot === 'EF-1').stubs, []);
  assert.ok(!FX_EFFECT_KINDS.includes('blur'), 'no gaussian blur came back (#308/#310)');
});
ok('#1022: the SVG sharpen is identity at 0, a brightness-preserving cross kernel otherwise', () => {
  const idle = compileFxPrimitives([{ kind: 'sharpen', params: { amount: 0, radius: 1 } }], {});
  assert.deepStrictEqual(
    idle.map((p) => p.prim),
    ['feOffset'],
    'amount 0 passes the layer through',
  );
  for (const a of [0.3, 0.6, 1, 2]) {
    const out = compileFxPrimitives([{ kind: 'sharpen', params: { amount: a, radius: 1 } }], {});
    assert.deepStrictEqual(
      out.map((p) => p.prim),
      ['feConvolveMatrix'],
    );
    assert.equal(out[0].attrs.preserveAlpha, 'true', 'a silhouette never grows');
    const k = out[0].attrs.kernelMatrix.split(' ').map(Number);
    assert.equal(k.length, 9);
    assert.ok(
      Math.abs(k.reduce((s, v) => s + v, 0) - 1) < 1e-2,
      `kernel sums to 1 at amount ${a}: flat areas keep their brightness`,
    );
    assert.ok(k[4] > 1 && k[1] < 0 && k[3] < 0 && k[5] < 0 && k[7] < 0, 'positive centre, negative arms');
    assert.equal(k[0] + k[2] + k[6] + k[8], 0, 'cross, not box: corners untouched');
  }
  for (const bad of [NaN, -5, null, 'x', 99]) {
    const out = compileFxPrimitives([{ kind: 'sharpen', params: { amount: bad, radius: bad } }], {});
    assert.ok(out.length >= 1 && out.every((p) => typeof p.prim === 'string'), `sharpen ${bad} must still compile`);
  }
});
ok('#1022: the SVG haze is identity at 0 and pulls every channel toward the veil', () => {
  const idle = compileFxPrimitives([{ kind: 'haze', params: { amount: 0, lift: 0.5 } }], {});
  assert.deepStrictEqual(
    idle.map((p) => p.prim),
    ['feOffset'],
    'amount 0 passes the layer through',
  );
  const out = compileFxPrimitives([{ kind: 'haze', params: { amount: 0.8, lift: 1 } }], {});
  assert.deepStrictEqual(
    out.map((p) => p.prim),
    ['feComponentTransfer'],
  );
  assert.equal(out[0].children.length, 3);
  for (const f of out[0].children) {
    assert.ok(f.attrs.slope < 1 && f.attrs.slope > 0, 'contrast is reduced, never inverted');
    assert.ok(f.attrs.intercept > 0, 'shadows lift');
    assert.ok(f.attrs.slope + f.attrs.intercept <= 1.0001, 'white never exceeds white');
  }
  const smoke = compileFxPrimitives([{ kind: 'haze', params: { amount: 0.8, lift: 0 } }], {});
  assert.ok(smoke[0].children[0].attrs.intercept < out[0].children[0].attrs.intercept, 'low lift is darker mist');
  for (const bad of [NaN, -5, null, 'x', 99]) {
    const o = compileFxPrimitives([{ kind: 'haze', params: { amount: bad, lift: bad } }], {});
    assert.ok(o.length >= 1 && o.every((p) => typeof p.prim === 'string'), `haze ${bad} must still compile`);
  }
});
ok('#590: the SVG displace emits the identical legacy primitives at warp 0', () => {
  const legacy = compileFxPrimitives([{ kind: 'displace', params: { scale: 24, seed: 7 } }], {});
  const zero = compileFxPrimitives([{ kind: 'displace', params: { scale: 24, seed: 7, warp: 0 } }], {});
  assert.deepStrictEqual(zero, legacy, 'warp 0 must be the legacy filter, primitive for primitive');
  // …and warp > 0 domain-warps the NOISE: a second turbulence displaces the
  // first, and only then does the result displace the source.
  const warped = compileFxPrimitives([{ kind: 'displace', params: { scale: 24, seed: 7, warp: 30 } }], {});
  const prims = warped.map((p) => p.prim);
  assert.deepStrictEqual(
    prims,
    ['feTurbulence', 'feTurbulence', 'feDisplacementMap', 'feDisplacementMap'],
    'warp adds a turbulence and a displacement of the noise itself',
  );
  assert.notStrictEqual(
    warped[0].attrs.seed,
    warped[1].attrs.seed,
    'the warp field must not be the same noise it is warping',
  );
  assert.ok(
    warped[0].attrs.baseFrequency < warped[1].attrs.baseFrequency,
    'the warp field must be the slower of the two, or it is just more noise',
  );
  // Hostile values fall back to the legacy shape rather than emitting junk.
  for (const bad of [NaN, -5, null, undefined, 'x']) {
    assert.deepStrictEqual(
      compileFxPrimitives([{ kind: 'displace', params: { scale: 24, seed: 7, warp: bad } }], {}),
      legacy,
      `warp ${bad} must fall back to the legacy filter`,
    );
  }
});

ok('setSelectedFxLayer only accepts fx ids', () => {
  const { api, get } = driveSlice();
  api.addFxLayer();
  const fxId = get().layers[1].id;
  api.setSelectedFxLayer('layer-1');
  assert.equal(get().selectedFxLayerId, null);
  api.setSelectedFxLayer(fxId);
  assert.equal(get().selectedFxLayerId, fxId);
  api.setSelectedFxLayer(null);
  assert.equal(get().selectedFxLayerId, null);
});

// --- round-trip -----------------------------------------------------------------
ok('normalizeLayers sanitizes fx and repairs fx-pointing activeLayerId', () => {
  const { layers, activeLayerId } = normalizeLayers(
    [
      { id: 'a', name: 'A', type: 'content', visible: true },
      {
        id: 'b',
        name: 'B',
        type: 'fx',
        visible: true,
        effects: [{ kind: 'rgbSplit', params: { dx: 500 } }, { kind: 'nope' }],
      },
    ],
    'b',
  );
  assert.equal(layers[1].effects.length, 1);
  assert.equal(layers[1].effects[0].params.dx, 24);
  assert.equal(activeLayerId, 'a'); // repaired: fx can't be content-active
});
ok('project JSON round-trips fx layers exactly', () => {
  const { api, get } = driveSlice();
  api.addFxLayer();
  const fxId = get().layers[1].id;
  // Build a non-trivial stack explicitly: rgbSplit (EF-2) + grain (EF-4).
  api.fxEffectAdd(fxId, 'rgbSplit');
  api.fxEffectSetParam(fxId, 0, 'dx', 7);
  api.fxEffectAdd(fxId, 'grain'); // inserted after rgbSplit (EF-4 > EF-2)
  const doc = serializeProject({
    ...get(),
    quality: 'high',
    assetWeightOverrides: null,
    paletteOverrides: null,
    customAssets: [],
  });
  const json = JSON.parse(JSON.stringify(doc)); // through the wire
  const parsed = parseProject(json);
  assert.ok(parsed.ok);
  const fx = parsed.doc.layers.find((l) => l.id === fxId);
  assert.equal(fx.type, 'fx');
  assert.deepEqual(fx.effects, get().layers.find((l) => l.id === fxId).effects);
  // same filter chain after the round-trip
  const before = fxFilterStringForLayer(
    get().layers.find((l) => l.id === fxId),
    {},
  );
  const after = fxFilterStringForLayer(fx, {});
  assert.equal(before, after);
});

ok('#310: blur fails closed — the roster entry is gone', () => {
  // #308 retired gaussian blur on the GPU path; #310 cut the roster entry.
  // A chain carrying kind 'blur' (e.g. an old project doc) compiles to
  // nothing: unknown kinds are skipped, never crash the render.
  const prims = compileFxPrimitives([{ kind: 'blur', params: { radius: 6 } }]);
  assert.deepEqual(prims, []);
  assert.deepEqual(sanitizeFxEffects([{ kind: 'blur', params: { radius: 6 } }]), []);
});
ok('scanlines: anisotropic noise, alpha-masked, octaves shed like other turbulence', () => {
  const prims = compileFxPrimitives([{ kind: 'scanlines', params: { density: 0.35, amount: 0.5 } }]);
  assert.deepEqual(
    prims.map((p) => p.prim),
    ['feTurbulence', 'feColorMatrix', 'feComposite', 'feComposite'],
  );
  assert.equal(prims[2].attrs.operator, 'in'); // alpha-aware: no filter-region box
  assert.equal(prims[2].attrs.in2, 'SourceAlpha');
  assert.equal(prims[3].attrs.operator, 'over');
  const tier1 = compileFxPrimitives([{ kind: 'scanlines', params: { density: 0.35, amount: 0.5 } }], { octaves: 3 });
  assert.equal(tier1[0].attrs.numOctaves, 3); // #192: no shed simplification
  assert.ok(tier1.length > 0);
});
ok('posterize: discrete component transfer, alpha untouched', () => {
  const prims = compileFxPrimitives([{ kind: 'posterize', params: { levels: 4 } }]);
  assert.deepEqual(
    prims.map((p) => p.prim),
    ['feComponentTransfer'],
  );
  assert.deepEqual(
    prims[0].children.map((c) => c.prim),
    ['feFuncR', 'feFuncG', 'feFuncB'],
  );
  for (const c of prims[0].children) {
    assert.equal(c.attrs.type, 'discrete');
    assert.equal(c.attrs.tableValues, '0 0.333 0.667 1');
  }
});
ok('invert: linear channel flip, no params needed', () => {
  const prims = compileFxPrimitives([{ kind: 'invert', params: {} }]);
  assert.deepEqual(
    prims.map((p) => p.prim),
    ['feComponentTransfer'],
  );
  assert.deepEqual(
    prims[0].children.map((c) => c.prim),
    ['feFuncR', 'feFuncG', 'feFuncB'],
  );
  for (const c of prims[0].children) {
    assert.equal(c.attrs.type, 'linear');
    assert.equal(c.attrs.slope, -1);
    assert.equal(c.attrs.intercept, 1);
  }
});
ok('solarize: folded table curve per channel', () => {
  const prims = compileFxPrimitives([{ kind: 'solarize' }]);
  assert.deepEqual(
    prims.map((p) => p.prim),
    ['feComponentTransfer'],
  );
  for (const c of prims[0].children) {
    assert.equal(c.attrs.type, 'table');
    assert.equal(c.attrs.tableValues, '0 0.5 1 0.5 0');
  }
});
ok('edge: 3x3 convolve, alpha preserved', () => {
  const prims = compileFxPrimitives([{ kind: 'edge' }]);
  assert.deepEqual(
    prims.map((p) => p.prim),
    ['feConvolveMatrix'],
  );
  assert.equal(prims[0].attrs.order, 3);
  assert.equal(prims[0].attrs.preserveAlpha, 'true');
  assert.equal(prims[0].attrs.in, 'SourceGraphic');
});

console.log(`fxFilters.selfcheck: OK (${n} cases)`);
