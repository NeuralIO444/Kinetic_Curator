#!/usr/bin/env node
// studio/pool_recipes.mjs — #762: a VARIED pool of project recipes for the taste model.
//
//   node studio/pool_recipes.mjs export.json --count 200 --seed 1 --out pool-recipes/   (the app's ↓ EXPORT, or a project)
//
// A pool rendered from one project varies only the seed, so every render shares
// its features and the model can learn nothing from them (#759 caveat). This
// writes N variants of the base project whose layouts are rolled with the SAME
// dice the live CURATE button uses (randomizeKey / markovPick off the seeded
// curate stream), so the pool matches the distribution the head will score live.
// #2707: each variant also deals what the scene CARRIES, the way a chaos roll does (fx/rollSafety.js: never INVERT, a gentle
// HAZE): 0-3 effects, the pattern tracks and the math tracks. Without them every pool image carried the base project's own
// effects, and a retrain learned nothing about them. They come from streams of their own, so the layouts of a given --seed
// are the ones it always gave. `--layout-only` writes the old pool.
// Deterministic: same base + --seed + --count → byte-identical recipes.
// Render them with: python3 studio/hits_bridge.py pool --recipes pool-recipes/ --pool pool/
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { RANDOMIZABLE_KEYS, randomizeKey } from '../app/src/state/paramUtils.js';
import { hasChain, markovPick } from '../app/src/curator/transitions.js';
import { rngForIndex, CH } from '../app/src/engine/kernel/rng.js';
import { mkRng } from '../app/src/engine/prng.js';
import { FX_MENU_KINDS, bloomBeforeHalo, isFxLayer } from '../app/src/fx/fxFilters.js';
import { rollFxKinds, rollFxParams } from '../app/src/fx/rollSafety.js';
import { rollMathLayers } from '../app/src/fx/mathRoll.mjs';
import { rollPatternLayers } from '../app/src/pattern/patternRoll.js';
import { BUNDLE_KIND } from '../app/src/state/bundle.js';
import { MAX_LAYERS } from '../app/src/state/projectNormalize.js';
import { fxBeforeMath } from '../app/src/state/layerOrder.js';

/** The most effects one variant carries (the chaos roll's own number). */
export const MAX_POOL_FX = 3;
/** The slicer cuts on the beat, so a still never shows it: a row that names it would teach the head from a picture without it. */
const UNSEEN_IN_A_STILL = new Set(['slice']);
/** KINETIC never adds a pattern track by itself, but the pool must show the head some: this share gets one. */
export const POOL_PATTERN_CHANCE = 0.25;

/** Neighbouring numbers in, unrelated numbers out: the seeds of a pool run 1, 2, 3 and xorshift's first draws follow its seed. */
function scatter(n) {
  let h = n >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** 0-3 effects on the project's effect track (a new one when it has none), then the pattern and math tracks. */
function dealContent(layers, id) {
  const fxRng = mkRng((id ^ 0x2f6b3a91) >>> 0 || 1);
  const bag = rollFxKinds(FX_MENU_KINDS).filter((k) => !UNSEEN_IN_A_STILL.has(k));
  const effects = [];
  for (let n = Math.floor(fxRng() * (MAX_POOL_FX + 1)); n > 0; n--) {
    const kind = bag.splice(Math.floor(fxRng() * bag.length), 1)[0];
    effects.push({ kind, params: rollFxParams(kind) });
  }
  const track = layers.find(isFxLayer);
  let out = track ? layers.map((l) => (l === track ? { ...l, effects: bloomBeforeHalo(effects) } : l)) : layers;
  if (!track && effects.length && layers.length < MAX_LAYERS)
    out = fxBeforeMath([
      ...layers,
      {
        id: `fx-pool-${id.toString(36)}`,
        name: 'FX 1',
        type: 'fx',
        visible: true,
        effects: bloomBeforeHalo(effects),
        layerBlendMode: 'normal',
        layerOpacity: 1,
      },
    ]).layers;
  // the roll's own helpers, on the streams the roll gives them
  out = rollPatternLayers(out, 'chaos', mkRng((id ^ 0x51ed270b) >>> 0 || 1), {
    canAdd: out.length < MAX_LAYERS,
    makeId: () => `pt-pool-${id.toString(36)}`,
    addChance: POOL_PATTERN_CHANCE,
  }).layers;
  return rollMathLayers(out, 'chaos', mkRng((id ^ 0x27d4eb2f) >>> 0 || 1), {
    canAdd: out.length < MAX_LAYERS,
    makeId: () => `mt-pool-${id.toString(36)}`,
  }).layers;
}

export function poolRecipes(base, { count = 50, seed = 1, lock = [], layoutOnly = false } = {}) {
  const locked = new Set(lock);
  const keys = RANDOMIZABLE_KEYS.filter((k) => !locked.has(k));
  const from = base.layoutParams || {};
  const out = [];
  for (let i = 0; i < count; i++) {
    const rng = rngForIndex(seed >>> 0, CH.curate, i, base.seedOffsets || null);
    const lp = { ...from };
    for (const k of keys) lp[k] = hasChain(k) ? markovPick(k, from[k], rng).value : randomizeKey(k, rng);
    const own = ((base.seed >>> 0) + i + 1) >>> 0;
    // --seed counts too: two pools from one base differ in what they carry, not only in their layouts
    const id = scatter(own ^ Math.imul(seed >>> 0, 0x9e3779b1));
    const layers = layoutOnly || !Array.isArray(base.layers) ? null : dealContent(base.layers, id);
    out.push({
      ...base,
      seed: own,
      layoutParams: lp,
      ...(layers ? { layers } : {}),
    });
  }
  return out;
}

/** The project inside whatever the app saved: ↓ EXPORT writes a kc-bundle (#1216); a bare project is itself. */
export function baseProject(doc) {
  const project = doc?.kind === BUNDLE_KIND ? doc.parts?.project : doc;
  if (!project?.layoutParams) throw new Error('no project in this file: save one in the app with PIPELINE → ↓ EXPORT');
  return project;
}

function main(argv) {
  const args = { count: 50, seed: 1, out: 'pool-recipes', lock: [] };
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--count') args.count = parseInt(argv[++i], 10);
    else if (a === '--seed') args.seed = parseInt(argv[++i], 10);
    else if (a === '--out') args.out = argv[++i];
    else if (a === '--lock') args.lock = String(argv[++i]).split(',').filter(Boolean);
    else if (a === '--layout-only') args.layoutOnly = true;
    else pos.push(a);
  }
  if (pos.length !== 1 || !(args.count > 0)) {
    console.error(
      'usage: node studio/pool_recipes.mjs export.json|base.project.json [--count N] [--seed S] [--out dir] [--lock k1,k2] [--layout-only]',
    );
    process.exit(2);
  }
  const base = baseProject(JSON.parse(readFileSync(pos[0], 'utf8')));
  mkdirSync(args.out, { recursive: true });
  const recipes = poolRecipes(base, args);
  recipes.forEach((r, i) =>
    writeFileSync(join(args.out, `recipe-${String(i).padStart(4, '0')}.project.json`), JSON.stringify(r, null, 2)),
  );
  console.log(
    `${args.out}: ${recipes.length} recipes (seed ${args.seed}; varied: ${RANDOMIZABLE_KEYS.filter((k) => !args.lock.includes(k)).length} CURATE keys${args.layoutOnly ? '' : ', effects, patterns, math'})`,
  );
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2));
