// pool_recipes.selfcheck.mjs — #2707: the training pool varies what a scene carries, not only its layout.
import assert from 'node:assert/strict';
import { MAX_POOL_FX, baseProject, poolRecipes } from './pool_recipes.mjs';
import { DEFAULT_LAYOUT_PARAMS } from '../app/src/data/layout-modes.js';
import { FX_MENU_KINDS } from '../app/src/fx/fxFilters.js';
import { rollFxKinds } from '../app/src/fx/rollSafety.js';
import { MATH_KIND_VOCAB } from '../app/src/fx/mathKinds.mjs';
import { recipeFeatures } from '../app/src/curator/recipeFeatures.js';
import { fxBeforeMath } from '../app/src/state/layerOrder.js';
import { resolveLayers } from './render.mjs';
import { getRenderCaps } from '../app/src/data/quality.js';
import { MAX_LAYERS } from '../app/src/state/projectNormalize.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const content = {
  id: 'a',
  name: 'A',
  type: 'content',
  visible: true,
  layerBlendMode: 'normal',
  layerOpacity: 1,
};
const fx = {
  id: 'f',
  name: 'FX 1',
  type: 'fx',
  visible: true,
  effects: [{ kind: 'invert', params: {} }],
  layerOpacity: 1,
};
const base = {
  seed: 7,
  paletteId: 'bauhaus',
  layoutParams: { ...DEFAULT_LAYOUT_PARAMS },
  layers: [content, fx],
};
const pool = poolRecipes(base, { count: 200, seed: 1 });
const effectsOf = (r) => r.layers.filter((l) => l.type === 'fx').flatMap((l) => l.effects.map((e) => e.kind));

ok('the same base, seed and count give the same recipes; another seed deals another pool', () => {
  assert.equal(JSON.stringify(poolRecipes(base, { count: 200, seed: 1 })), JSON.stringify(pool));
  const other = poolRecipes(base, { count: 200, seed: 2 });
  assert.notDeepEqual(other.map(effectsOf), pool.map(effectsOf));
});
ok('the layouts and seeds are the ones this seed always gave', () => {
  const old = poolRecipes(base, { count: 200, seed: 1, layoutOnly: true });
  assert.deepEqual(
    old.map((r) => [r.seed, r.layoutParams]),
    pool.map((r) => [r.seed, r.layoutParams]),
  );
  assert.ok(old.every((r) => r.layers === base.layers));
});
ok('every variant carries 0 to 3 effects, never INVERT, and every effect the roll deals turns up often', () => {
  const count = {};
  const sizes = new Set();
  for (const r of pool) {
    const kinds = effectsOf(r);
    sizes.add(kinds.length);
    assert.ok(kinds.length <= MAX_POOL_FX && new Set(kinds).size === kinds.length);
    assert.ok(!kinds.includes('invert'), "not even the base project's own");
    for (const k of kinds) count[k] = (count[k] || 0) + 1;
    if (kinds.includes('haze')) {
      const haze = r.layers.find((l) => l.type === 'fx').effects.find((e) => e.kind === 'haze');
      assert.equal(haze.params.amount, 0.15, 'the gentle one');
    }
  }
  assert.deepEqual([...sizes].sort(), [0, 1, 2, 3]);
  const dealt = Object.keys(count);
  assert.deepEqual(
    dealt.sort(),
    rollFxKinds(FX_MENU_KINDS)
      .filter((k) => k !== 'slice')
      .sort(),
  );
  assert.ok(
    Object.values(count).every((c) => c >= 15),
    JSON.stringify(count),
  );
});
ok('some carry a pattern and some a math track, and the head can read all of it', () => {
  const has = (type) => pool.filter((r) => r.layers.some((l) => l.type === type)).length;
  for (const type of ['pattern', 'math']) assert.ok(has(type) > 25 && has(type) < 100, `${type}: ${has(type)}`);
  const seen = new Set();
  for (const r of pool) {
    const f = recipeFeatures({
      layoutParams: r.layoutParams,
      paletteId: r.paletteId,
      layers: r.layers,
    });
    for (const [k, v] of Object.entries(f.num)) if (/^(fx|pt|math)_/.test(k) && v > 0) seen.add(k);
  }
  const of = (p) => [...seen].filter((k) => k.startsWith(p)).length;
  assert.ok(of('fx_') >= 8 && of('pt_') >= 3 && of('math_') >= MATH_KIND_VOCAB.length / 2, [...seen].join(' '));
});
ok('the still draws what the recipe says: one layer of marks, the effects below the math, the math as a grade', () => {
  const math = { id: 'm', type: 'math', visible: true, effects: [], layerOpacity: 1 };
  for (const r of poolRecipes({ ...base, layers: [content, math] }, { count: 60 })) {
    assert.equal(fxBeforeMath(r.layers).moved, false);
    const drawn = resolveLayers(
      { ...r, activeLayerId: 'a' },
      { caps: { ...getRenderCaps('balanced', false), maxInstances: 40 } },
    );
    const kindOf = (l) => (l.isMath ? 'math' : l.isFx ? 'fx' : l.isPattern ? 'pattern' : 'content');
    assert.deepEqual(
      drawn.map(kindOf),
      r.layers.map((l) => l.type),
    );
  }
});
ok('a base with no effect track gets one; a full project keeps its tracks; nothing in the base is written to', () => {
  const bare = poolRecipes({ ...base, layers: [content] }, { count: 40 });
  assert.ok(bare.some((r) => r.layers.some((l) => l.type === 'fx')));
  const full = Array.from({ length: MAX_LAYERS }, (_, i) => ({
    ...content,
    id: `c${i}`,
  }));
  for (const r of poolRecipes({ ...base, layers: full }, { count: 40 })) assert.equal(r.layers.length, MAX_LAYERS);
  assert.equal(base.layers[1].effects[0].kind, 'invert');
  assert.equal(poolRecipes({ seed: 1, layoutParams: {} }, { count: 2 })[0].layers, undefined);
});
ok('the app writes one file (EXPORT, #1216): its project is the base; a bare project still is; a file without one says so', () => {
  const bundle = { kind: 'kc-bundle', version: 2, parts: { project: base }, hits: { project: base, hits: [] } };
  assert.equal(baseProject(bundle), base);
  assert.equal(baseProject(base), base);
  assert.throws(() => baseProject({ kind: 'kc-bundle', version: 2, parts: {} }), /EXPORT/);
  assert.throws(() => baseProject({ hits: [] }), /EXPORT/);
});
console.log(`pool_recipes.selfcheck: ${n} checks passed`);
