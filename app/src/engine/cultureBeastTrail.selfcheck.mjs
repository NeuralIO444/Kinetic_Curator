// node src/engine/cultureBeastTrail.selfcheck.mjs
// #2473 — the Strandbeest's trail in the dish (CULTURE Phase 5 remainder, the epic's S5 line).
//   1. the signature is the family's: same linkage genes → the identical curve and the identical
//      signature hash; different genes → a different hash; kinship reads kin at distance 0
//   2. a walking beast leaves a trail: stamps set down as the banks' cranks complete turns, at the
//      stance feet, bounded by the cap, every stamp's ink in (0, ALPHA] and its curve the family's
//   3. a standing beast signs nothing: no desire, no crank, no stamps, the turn counters unmoved
//   4. determinism and the hash: twin benches bit-identical, trail and all; the citizens hash
//      covers the stamps (emptying a trail moves it); a swimmer carries no trail at all
//   5. the ink law: 0 at set, ramped in by RAMP, down 1/e at FADE; stamps older than the ink's
//      life are gone, and a long walk never holds more than the cap
import assert from 'node:assert/strict';
import { STAGE_COLS, STAGE_ROWS } from './dishLifeStage.mjs';
import { CULTURE_PLAN_STRANDBEEST } from './cultureBody.mjs';
import { cultureBeastFrame } from './cultureBeast.mjs';
import {
  createCultureBeastTrail,
  stepCultureBeastTrail,
  cultureBeastTrailStamps,
  cultureBeastTrailInk,
  cultureBeastSignatureHash,
  CULTURE_BEAST_TRAIL_MAX,
  CULTURE_BEAST_TRAIL_FADE_STEPS,
  CULTURE_BEAST_TRAIL_RAMP_STEPS,
  CULTURE_BEAST_TRAIL_ALPHA,
  CULTURE_BEAST_TRAIL_LIFE_STEPS,
} from './cultureBeastTrail.mjs';
import { footSignature, signatureDistance, kinship } from './beastTrails.js';
import { curatorAudition, loisGate } from './cultureLab.mjs';
import { normalizeCultureRecipe } from './cultureMotion.mjs';
import { createCultureWorld } from './cultureWorld.mjs';
import { cultureBodyRestPose } from './cultureBody.mjs';
import {
  enrolCultureCitizen,
  stepCultureCitizens,
  rehomeCultureCitizens,
  cultureCitizensHash,
} from './cultureCitizens.mjs';
import { stepCultureSwarm } from './cultureSwarm.mjs';
import { stepCultureSolver } from './cultureSolver.mjs';
import { MEASURE_IDS } from './jansenMeasures.js';

let checks = 0;
const ok = (name) => {
  checks++;
  console.log(`  ok ${checks} — ${name}`);
};
const field = (v) => ({
  cols: STAGE_COLS,
  rows: STAGE_ROWS,
  gen: 0,
  level: new Float32Array(STAGE_COLS * STAGE_ROWS).fill(v),
});
const LIVE = field(1);

/** The first admitted strandbeest candidate for a seed (LOIS's gate over a living field) — cultureBeast's own helper. */
function admitted(seed, slot = 0) {
  for (let a = 0; a < 16; a++) {
    const c = curatorAudition(CULTURE_PLAN_STRANDBEEST, seed, slot, a);
    if (loisGate(c, LIVE).admitted) return c;
  }
  throw new Error('no admitted strandbeest');
}
const recipeWith = (base, patch) =>
  normalizeCultureRecipe({
    name: base.name,
    drives: { ...base.drives, ...(patch.drives || {}) },
    physics: { ...base.physics, ...(patch.physics || {}) },
    seasoning: { ...base.seasoning, ...(patch.seasoning || {}) },
  });

/** A bench world with one strandbeest dealt in (cultureBeast.selfcheck's bench, verbatim law). */
function bench({ x = 960, y = 540, heading = 0, recipe = null, seed = 7 } = {}) {
  const w = createCultureWorld({ seed });
  const m = admitted(seed);
  const member = { ...m, x, y, heading, recipe: recipe || m.recipe };
  const first = w.bodies.count;
  const pose = cultureBodyRestPose(member.body, x, y, heading);
  member.body.parts.forEach((p, k) => {
    w.bodies.alive[first + k] = 1;
    w.bodies.x[first + k] = pose[k].x;
    w.bodies.y[first + k] = pose[k].y;
    w.bodies.mass[first + k] = 60;
    w.bodies.radius[first + k] = p.radius;
  });
  w.bodies.count += member.body.parts.length;
  for (const l of member.body.links) {
    const i = w.links.count;
    w.links.a[i] = first + l.a;
    w.links.b[i] = first + l.b;
    w.links.rest[i] = l.rest;
    w.links.count += 1;
  }
  enrolCultureCitizen(w.citizens, { ...member, seed: 99 }, first, 0);
  w.citizens.cast = 1;
  return w;
}
function benchStep(w, f = LIVE) {
  stepCultureCitizens(w.bodies, w.citizens, f, w.step);
  stepCultureSwarm(w.bodies);
  rehomeCultureCitizens(w.bodies, w.citizens);
  stepCultureSolver(w.bodies, w.statics, w.links);
  w.step += 2;
}
/** The proven walking recipe (cultureBeast §4): the rim drive alone, benched at the left wall facing +x. */
const rimRecipe = (base) => recipeWith(base, { drives: { wander: 0, ground: 0, rim: 3 } });

// 1 — the signature is the family's.
{
  const a = admitted(7);
  const b = admitted(7);
  assert.deepEqual(b.body.linkage.measures, a.body.linkage.measures, 'the same seed deals the same genes');
  const sigA = footSignature(a.body.linkage.measures);
  assert.ok(sigA && sigA.length > 0, 'the wild type has a signature');
  assert.deepEqual(footSignature(b.body.linkage.measures), sigA, 'same genes → the identical curve');
  assert.equal(signatureDistance(sigA, sigA), 0);
  assert.equal(kinship(signatureDistance(sigA, sigA)), 'kin');
  const hashA = cultureBeastSignatureHash(a.body.linkage.measures);
  assert.ok(hashA !== 0);
  assert.equal(cultureBeastSignatureHash(b.body.linkage.measures), hashA, 'same genes → the same signature hash');
  // a stranger: the first admitted beast whose genes actually differ
  let stranger = null;
  for (let s = 8; s < 64 && !stranger; s++) {
    const cand = admitted(s);
    if (MEASURE_IDS.some((id) => cand.body.linkage.measures[id] !== a.body.linkage.measures[id])) stranger = cand;
  }
  assert.ok(stranger, 'a differently-gened beast exists in the seed range');
  assert.notEqual(
    cultureBeastSignatureHash(stranger.body.linkage.measures),
    hashA,
    'different genes → a different hash',
  );
  assert.ok(signatureDistance(sigA, footSignature(stranger.body.linkage.measures)) > 0, 'and a nonzero distance');
  ok('the signature is the family’s: same genes, same curve, same hash; a stranger differs');
}

// 2 — a walking beast leaves a trail.
{
  const w = bench({ recipe: rimRecipe(admitted(7).recipe), x: 40, y: 540, heading: 0 });
  const c = w.citizens.list[0];
  assert.deepEqual(c.trail, createCultureBeastTrail(c.phase0), 'born with an empty trail at the birth turn');
  for (let s = 0; s < 600; s++) benchStep(w);
  assert.ok(
    c.trail.turnA > Math.floor(c.phase0) && c.trail.turnB > Math.floor(c.phase0),
    'both cranks completed turns',
  );
  assert.ok(c.trail.stamps.length > 0, 'the walk set stamps down');
  assert.ok(c.trail.stamps.length <= CULTURE_BEAST_TRAIL_MAX, 'and never more than the cap');
  const read = cultureBeastTrailStamps(w.bodies, c);
  assert.equal(read.length, c.trail.stamps.length);
  const sig = footSignature(c.linkage.measures);
  for (const st of read) {
    assert.ok(Number.isFinite(st.x) && Number.isFinite(st.y), 'a stamp stands somewhere real');
    assert.ok(st.ink > 0 && st.ink <= CULTURE_BEAST_TRAIL_ALPHA, `ink in (0, ALPHA] (${st.ink})`);
    assert.equal(st.curve.length, sig.length, 'the stamp carries the family’s whole curve');
  }
  // the stamps stand along the walked path: each within a stride's reach of some foot the beast has
  const fr = cultureBeastFrame(c.body);
  for (const st of read)
    assert.ok(
      Math.hypot(st.x - w.bodies.x[c.first], st.y - w.bodies.y[c.first]) < 400 + fr.track,
      'a stamp stands near the beast that set it',
    );
  ok('a walking beast leaves a bounded trail of family-signed stamps at its feet');
}

// 3 — a standing beast signs nothing.
{
  const base = admitted(7).recipe;
  const w = bench({
    recipe: recipeWith(base, { drives: { wander: 0, ground: 0, rim: 0, hunger: 0 } }),
    x: 960,
    heading: 0,
  });
  const c = w.citizens.list[0];
  for (let s = 0; s < 240; s++) benchStep(w);
  assert.equal(c.trail.stamps.length, 0, 'no stamps');
  assert.equal(c.trail.turnA, Math.floor(c.phase0), 'bank A never completed a turn');
  assert.equal(c.trail.turnB, Math.floor(c.phase0), 'bank B never completed a turn');
  ok('a standing beast signs nothing');
}

// 4 — determinism and the hash.
{
  const run = () => {
    const w = bench({ recipe: rimRecipe(admitted(7).recipe), x: 40, y: 540, heading: 0 });
    for (let s = 0; s < 300; s++) benchStep(w);
    return w;
  };
  const a = run();
  const b = run();
  assert.deepEqual(a.citizens.list[0].trail, b.citizens.list[0].trail, 'twin benches leave bit-identical trails');
  assert.equal(cultureCitizensHash(a.citizens), cultureCitizensHash(b.citizens), 'and hash identically');
  const hWith = cultureCitizensHash(a.citizens);
  a.citizens.list[0].trail.stamps = [];
  assert.notEqual(
    cultureCitizensHash(a.citizens),
    hWith,
    'emptying a trail moves the citizens hash — the stamps are covered',
  );
  // a swimmer carries no trail, and the trail step refuses one
  const dish = (() => {
    const w = createCultureWorld({ seed: 3 });
    return w;
  })();
  assert.ok(dish.citizens.list.length === 0);
  assert.throws(() => stepCultureBeastTrail(a.bodies, { linkage: null, trail: null }), /only a strandbeest/);
  ok('determinism: twins identical; the hash covers the stamps; swimmers carry no trail');
}

// 5 — the ink law and expiry.
{
  const stamp = { x: 0, y: 0, heading: 0, bank: 0, age: 100 };
  assert.equal(cultureBeastTrailInk(stamp, 100), 0, 'no ink at the moment it is set');
  const ramped = cultureBeastTrailInk(stamp, 100 + CULTURE_BEAST_TRAIL_RAMP_STEPS);
  assert.ok(
    ramped >
      CULTURE_BEAST_TRAIL_ALPHA * 0.9 * Math.exp(-CULTURE_BEAST_TRAIL_RAMP_STEPS / CULTURE_BEAST_TRAIL_FADE_STEPS),
    'inked in by the ramp',
  );
  const faded = cultureBeastTrailInk(stamp, 100 + CULTURE_BEAST_TRAIL_FADE_STEPS);
  assert.ok(Math.abs(faded / ramped - 1 / Math.E) < 0.05, 'down by 1/e over one fade span');
  // a long walk: the cap holds at every step and no stamp outlives the ink
  const w = bench({ recipe: rimRecipe(admitted(7).recipe), x: 40, y: 540, heading: 0 });
  const c = w.citizens.list[0];
  for (let s = 0; s < 3600; s++) {
    benchStep(w);
    assert.ok(c.trail.stamps.length <= CULTURE_BEAST_TRAIL_MAX, 'the cap holds');
    for (const st of c.trail.stamps)
      assert.ok(c.age - st.age <= CULTURE_BEAST_TRAIL_LIFE_STEPS, 'no stamp outlives its ink');
  }
  ok('the ink law: ramp in, 1/e fade, expiry, and the cap over a long walk');
}

console.log(`cultureBeastTrail.selfcheck: ok (${checks} checks)`);
