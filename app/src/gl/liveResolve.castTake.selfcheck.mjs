// node src/gl/liveResolve.castTake.selfcheck.mjs
// #2601 (Casting C6) — the cast rides the take. The loop stamps the casts the last resolve stood on onto the next input
// ({ sig, cast } by layer, the birth-log pattern); a replay reads the stamp and never re-derives it.
//   1. record → replay is frame-identical, with a recast (a reseed) mid-take
//   2. the stamp is what replay reads: a doctored stamp changes the frames it covers; a stamp for other inputs is ignored
//   3. an older take (no stamp) replays as today, frame-identical
//   4. CAST off: no stamp, no published cast, the frames are the frames without the gate
//   5. the stamp is take-only: nothing about it enters a scene document
import assert from 'node:assert/strict';
import { createLiveResolver, getLastCasts } from './liveResolve.mjs';
import { createHashChain } from './performanceFile.mjs';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';
import { sanitizeCast } from '../engine/cast.js';

let n = 0;
const ok = (name) => console.log(`  ok ${++n} — ${name}`);
const W = 1000;
const H = 700;
const HEROES = [
  { id: 'user:cn-00000001', category: 'construct', weight: 'medium', svg: '<g><circle cx="50" cy="50" r="30"/></g>' },
  {
    id: 'user:cn-00000003',
    category: 'construct',
    weight: 'medium',
    svg: '<g><rect x="20" y="20" width="60" height="60"/></g>',
  },
];
const L = { id: 'lyr-a', name: 'a', visible: true, layerBlendMode: 'normal', layerOpacity: 1 };
const FRAMES = 60;
const RECAST = 30; // the reseed lands here: a recast mid-take
const base = (f, over = {}) => ({
  canvasW: W,
  canvasH: H,
  layers: [L],
  activeLayerId: 'lyr-a',
  layerSnapshots: {},
  seed: f >= RECAST ? 99 : 7,
  paletteId: 'bone',
  userPalettes: [],
  enabledAssets: {
    geo_circle_01: true,
    geo_square_01: true,
    org_blob_01: true,
    [HEROES[0].id]: true,
    [HEROES[1].id]: true,
  },
  assetWeightOverrides: {},
  customAssets: HEROES,
  lockedParams: {},
  scaleMul: 1,
  alphaBoost: 0,
  assetAttach: {},
  loopTimeMs: (f + 1) * (1000 / 60),
  dtSec: 1 / 60,
  layoutParams: {
    ...DEFAULT_LAYOUT_PARAMS,
    mode: 'grid',
    count: 60,
    scale: [0.4, 0.8],
    kinemeBreath: 0,
    kinemePulse: 0,
    kinemeDrift: 0,
  },
  ...over,
});

/** Record: the loop's discipline — stamp the casts the last resolve stood on onto the next input. */
function record({ castOn = true } = {}) {
  const resolver = createLiveResolver();
  const chain = createHashChain();
  const inputs = [];
  const hashes = [];
  let stamp = null;
  for (let f = 0; f < FRAMES; f++) {
    const input = base(f, { ...(castOn ? { castOn: true } : {}), ...(castOn && stamp ? { casts: stamp } : {}) });
    inputs.push(JSON.parse(JSON.stringify(input))); // what the take stores
    chain.push(resolver.resolveLayers(input));
    hashes.push(chain.value());
    stamp = castOn ? getLastCasts() : null;
  }
  resolver.dispose();
  return { inputs, hashes };
}
/** Replay: a fresh resolver over recorded inputs. */
function replay(inputs) {
  const resolver = createLiveResolver();
  const chain = createHashChain();
  const hashes = [];
  for (const input of inputs) {
    chain.push(resolver.resolveLayers(JSON.parse(JSON.stringify(input))));
    hashes.push(chain.value());
  }
  resolver.dispose();
  return hashes;
}

const take = record();
const stampOf = (input) => input.casts && input.casts['lyr-a'];

{
  assert.equal(stampOf(take.inputs[0]), undefined, 'the first frame has nothing to stamp yet');
  assert.ok(stampOf(take.inputs[1]), 'the next frame carries the cast');
  const s = stampOf(take.inputs[1]);
  assert.ok(
    typeof s.sig === 'string' && sanitizeCast(s.cast) && s.cast.heroes.length > 0,
    'a sanitized cast with heroes',
  );
  assert.ok(
    take.inputs.slice(1, RECAST).every((i) => JSON.stringify(stampOf(i)) === JSON.stringify(s)),
    'steady frames carry one stamp',
  );
  const after = stampOf(take.inputs[RECAST + 1]);
  assert.notEqual(after.sig, s.sig, 'the recast restamps the frame after');
  assert.notEqual(JSON.stringify(after.cast), JSON.stringify(s.cast), 'and it is a different cast');
  assert.deepEqual(replay(take.inputs), take.hashes, 'record → replay is frame-identical across the recast');
  ok('record → replay is frame-identical with a recast mid-take; the stamp follows the recast');
}

{
  // doctor the stamp on the steady frames before the recast: the replay must follow the stamp (so the frames move)
  const doctored = take.inputs.map((i, f) => {
    const c = JSON.parse(JSON.stringify(i));
    if (f > 5 && f < RECAST && c.casts) c.casts['lyr-a'].cast.heroes[0].x += 40;
    return c;
  });
  const h = replay(doctored);
  assert.deepEqual(h.slice(0, 6), take.hashes.slice(0, 6), 'frames before the doctored stamp are untouched');
  assert.notEqual(h[10], take.hashes[10], 'a doctored stamp moves the frame: replay reads the stamp');
  // a stamp for other inputs is ignored: the stale stamp the loop carries across the reseed frame must not win
  const stale = take.inputs.map((i, f) => {
    const c = JSON.parse(JSON.stringify(i));
    if (f >= RECAST && f < FRAMES && c.casts) c.casts['lyr-a'] = stampOf(take.inputs[1]); // the pre-recast stamp, held too long
    return c;
  });
  assert.deepEqual(
    replay(stale),
    take.hashes,
    'a stamp whose signature is not the inputs’ is ignored and the cast is derived',
  );
  ok('replay follows a valid stamp (a doctored one moves the frame) and ignores a stale one');
}

{
  const old = take.inputs.map((i) => {
    const c = JSON.parse(JSON.stringify(i));
    delete c.casts;
    return c;
  });
  assert.deepEqual(replay(old), take.hashes, 'an older take (no stamp) replays as today: derived, frame-identical');
  ok('an older take with no stamp replays frame-identical');
}

{
  const off = record({ castOn: false });
  assert.ok(
    off.inputs.every((i) => i.casts === undefined && i.castOn === undefined),
    'no gate, no stamp',
  );
  assert.equal(getLastCasts(), null, 'nothing published with CAST off');
  const resolver = createLiveResolver();
  const chain = createHashChain();
  const hashes = [];
  for (let f = 0; f < FRAMES; f++) {
    chain.push(resolver.resolveLayers(base(f, { castOn: false })));
    hashes.push(chain.value());
  }
  assert.deepEqual(hashes, off.hashes, 'castOn false is the frame without the gate');
  assert.notDeepEqual(off.hashes, take.hashes, 'and CAST on is a different picture (the cast stands)');
  ok('CAST off: no stamp, nothing published, the frames are the frames without the gate');
}

{
  const doc = JSON.stringify(take.inputs[1].layoutParams);
  assert.ok(
    !doc.includes('"casts"') && !doc.includes('heroes'),
    'the cast is not in the layout params (so never in a recipe)',
  );
  ok('the stamp lives on the input only — never in the scene layout params');
}

console.log(`liveResolve.castTake.selfcheck: ${n} checks ok`);
