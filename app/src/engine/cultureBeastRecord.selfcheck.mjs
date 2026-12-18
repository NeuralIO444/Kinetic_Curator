// node src/engine/cultureBeastRecord.selfcheck.mjs
// teamLab TL4.3 (#2744, folds #2473) — the dish's Strandbeest writes the ONE shared kc-trail/1 record, signed with the solver's curve.
//   1. the ring is signed with footSignature's hash — the solver's own curve, never re-derived; writeTrail is gone
//   2. a family shares one signature: same genes -> same hash, same ring family; a stranger differs
//   3. a walking beast leaves a line (head = the beast); a standing beast leaves nothing and takes no slot
//   4. deterministic and hashed: twin worlds agree bit for bit, the world hash covers the record
//   5. OFF is the legacy path: no `trails` key, same object keys, same hash; on-then-off leaves the world exactly as never-on
//   6. the dial scales the linger only; the world's snapshot-able record round-trips its signatures
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STAGE_COLS, STAGE_ROWS } from './dishLifeStage.mjs';
import { CULTURE_PLAN_STRANDBEEST, cultureBodyRestPose } from './cultureBody.mjs';
import { curatorAudition, loisGate } from './cultureLab.mjs';
import { normalizeCultureRecipe } from './cultureMotion.mjs';
import {
  createCultureWorld,
  stepCultureWorld,
  cultureWorldHash,
  setCultureTrails,
  castCultureTake,
} from './cultureWorld.mjs';
import { CULTURE_TAKE_SHEET } from './cultureLab.mjs';
import {
  enrolCultureCitizen,
  stepCultureCitizens,
  rehomeCultureCitizens,
  cultureCitizenLayout,
} from './cultureCitizens.mjs';
import { stepCultureSwarm } from './cultureSwarm.mjs';
import { stepCultureSolver } from './cultureSolver.mjs';
import { footSignature } from './beastTrails.js';
import * as beastTrails from './beastTrails.js';
import { MEASURE_IDS } from './jansenMeasures.js';
import {
  stepCultureBeastRecord,
  cultureBeastRecordLines,
  cultureBeastRecordFamilies,
  cultureBeastRecordHash,
  cultureBeastRecordKey,
  CULTURE_BEAST_RECORD_LAYER,
} from './cultureBeastRecord.mjs';

let checks = 0;
const ok = (name) => {
  checks++;
  console.log(`  ok ${checks} — ${name}`);
};
const LIVE = { cols: STAGE_COLS, rows: STAGE_ROWS, gen: 0, level: new Float32Array(STAGE_COLS * STAGE_ROWS).fill(1) };

function admitted(seed, slot = 0) {
  for (let a = 0; a < 16; a++) {
    const c = curatorAudition(CULTURE_PLAN_STRANDBEEST, seed, slot, a);
    if (loisGate(c, LIVE).admitted) return c;
  }
  throw new Error('no admitted strandbeest');
}
const recipeWith = (base, drives) =>
  normalizeCultureRecipe({
    name: base.name,
    drives: { ...base.drives, ...drives },
    physics: { ...base.physics },
    seasoning: { ...base.seasoning },
  });
const WALK = { wander: 0, ground: 0, rim: 3 }; // the proven walking recipe (cultureBeast §4)
const STAND = { wander: 0, ground: 0, rim: 0 };

/** Deal one strandbeest into a world (the bench law the retired #2473 stamp-trail suite used). */
function addBeast(w, { seed = 7, x = 40, y = 540, heading = 0, drives = WALK } = {}) {
  const m = admitted(seed);
  const member = { ...m, x, y, heading, recipe: recipeWith(m.recipe, drives) };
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
  const idx = enrolCultureCitizen(w.citizens, { ...member, seed: 99 }, first, 0);
  w.citizens.cast = 1;
  return idx;
}
function benchStep(w) {
  stepCultureCitizens(w.bodies, w.citizens, LIVE, w.step);
  stepCultureSwarm(w.bodies);
  rehomeCultureCitizens(w.bodies, w.citizens);
  stepCultureSolver(w.bodies, w.statics, w.links);
  w.step += 2;
  if (w.trails) stepCultureBeastRecord(w.trails, w);
}
const walk = (w, n) => {
  for (let s = 0; s < n; s++) benchStep(w);
};

// 1 — the ring is signed with the solver's own curve's hash; the placeholder is gone.
{
  const a = admitted(7);
  const w = createCultureWorld({ seed: 7, trails: 1 });
  const i = addBeast(w, { seed: 7 });
  walk(w, 400);
  const key = `${CULTURE_BEAST_RECORD_LAYER}|${cultureBeastRecordKey(i)}`;
  const rec = w.trails.stage.record;
  assert.ok(rec.has(key), 'the walking beast has a ring in the shared record');
  const hash = beastTrails.signatureHash(footSignature(a.body.linkage.measures)); // the solver's own curve, hashed
  assert.ok(hash !== 0);
  assert.equal(rec.signatureOf(key), hash, 'the ring carries the hash of footSignature(measures)');
  const sig = beastTrails.beastSignature(a.body.linkage.measures);
  assert.deepEqual(
    sig.curve,
    footSignature(a.body.linkage.measures),
    'the signature IS the solver curve (never approximated)',
  );
  assert.equal(sig.hash, hash);
  assert.equal(typeof beastTrails.writeTrail, 'undefined', 'the writeTrail placeholder is replaced');
  const src = readFileSync(new URL('./cultureBeastRecord.mjs', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
  assert.ok(
    !/Math\.(sin|cos|atan2|hypot)\s*\(/.test(src) && !/solvePose|sampleFootCurve/.test(src),
    'the record module derives no curve of its own',
  );
  assert.ok(/footSignature|beastSignature/.test(src), 'and reaches the curve only through beastTrails');
  ok('the ring is signed with the solver curve’s hash; writeTrail is gone; no second curve is derived');
}

// 2 — a family shares one signature.
{
  const w = createCultureWorld({ seed: 7, trails: 1 });
  const i0 = addBeast(w, { seed: 7, y: 300 });
  const i1 = addBeast(w, { seed: 7, y: 800 });
  let strangerSeed = null;
  const a = admitted(7);
  for (let s = 8; s < 64 && strangerSeed === null; s++) {
    const cand = admitted(s);
    if (MEASURE_IDS.some((id) => cand.body.linkage.measures[id] !== a.body.linkage.measures[id])) strangerSeed = s;
  }
  assert.ok(strangerSeed !== null, 'a stranger exists in the seed range');
  const i2 = addBeast(w, { seed: strangerSeed, y: 540 });
  walk(w, 400);
  const fam = cultureBeastRecordFamilies(w);
  const keys = Object.values(fam);
  assert.equal(Object.keys(fam).length, 2, 'two signatures stand: the family and the stranger');
  const kin = keys.find((k) => k.length === 2);
  assert.deepEqual(
    kin,
    [cultureBeastRecordKey(i0), cultureBeastRecordKey(i1)].sort(),
    'the same genes share one family',
  );
  assert.ok(
    keys.some((k) => k.length === 1 && k[0] === cultureBeastRecordKey(i2)),
    'the stranger signs differently',
  );
  ok('same genes -> one signature family; a stranger signs differently');
}

// 3 — a walking beast leaves a line; a standing one leaves nothing.
{
  const w = createCultureWorld({ seed: 7, trails: 1 });
  const iw = addBeast(w, { seed: 7, y: 300, drives: WALK });
  const is = addBeast(w, { seed: 7, y: 800, drives: STAND });
  walk(w, 500);
  const lines = cultureBeastRecordLines(w);
  const mine = lines.find((l) => l.key === cultureBeastRecordKey(iw));
  assert.ok(mine && mine.pts.length >= 2, 'the walker leaves a line');
  assert.equal(typeof mine.sig, 'number', 'the line carries its signature');
  assert.ok(!lines.some((l) => l.key === cultureBeastRecordKey(is)), 'the standing beast leaves no line');
  assert.ok(
    !w.trails.stage.record.has(`${CULTURE_BEAST_RECORD_LAYER}|${cultureBeastRecordKey(is)}`),
    'and takes no slot',
  );
  const c = w.citizens.list[iw];
  let p = c.first;
  while (!w.bodies.alive[p]) p++;
  assert.equal(mine.pts[0].x, w.bodies.x[p], 'the head is the beast (its anchor)');
  ok('a walker leaves a signed line whose head is the beast; a standing beast leaves nothing');
}

// 4 — deterministic, and the world hash covers the record.
{
  const mk = () => {
    const w = createCultureWorld({ seed: 7, trails: 1 });
    addBeast(w, { seed: 7 });
    walk(w, 500);
    return w;
  };
  const a = mk();
  const b = mk();
  assert.equal(cultureBeastRecordHash(a.trails), cultureBeastRecordHash(b.trails), 'twin worlds: the same record');
  assert.equal(cultureWorldHash(a), cultureWorldHash(b));
  assert.deepEqual(cultureBeastRecordLines(a), cultureBeastRecordLines(b));
  const before = cultureWorldHash(a);
  a.trails.stage.record.forget(`${CULTURE_BEAST_RECORD_LAYER}|${cultureBeastRecordKey(0)}`);
  assert.notEqual(cultureWorldHash(a), before, 'the world hash covers the trail record');
  ok('twin worlds agree bit for bit; the world hash covers the record');
}

// 5 — OFF is the legacy path.
{
  const base = createCultureWorld({ seed: 7 });
  const zero = createCultureWorld({ seed: 7, trails: 0 });
  assert.ok(!('trails' in base) && !('trails' in zero), 'an off world carries no record');
  assert.deepEqual(Object.keys(zero), Object.keys(base), 'the very same object keys');
  assert.equal(cultureWorldHash(zero), cultureWorldHash(base));
  const run = (toggle) => {
    const w = createCultureWorld({ seed: 7 });
    castCultureTake(w, CULTURE_TAKE_SHEET);
    for (let s = 0; s < 240; s++) {
      if (toggle && s === 60) setCultureTrails(w, 0.7);
      if (toggle && s === 180) setCultureTrails(w, 0);
      stepCultureWorld(w);
    }
    return w;
  };
  const never = run(false);
  const toggled = run(true);
  assert.ok(!('trails' in toggled), 'turned off again: the record is gone');
  assert.equal(
    cultureWorldHash(toggled),
    cultureWorldHash(never),
    'on-then-off reads only: the world is exactly as if never on',
  );
  const live = createCultureWorld({ seed: 7 });
  setCultureTrails(live, 9);
  assert.equal(live.trails.amount, 1, 'the amount clamps to 0..1');
  setCultureTrails(live, NaN);
  assert.ok(!('trails' in live), 'junk is off');
  ok('off is byte-identical: no key, same keys, same hash; on-then-off leaves the world untouched');
}

// 6 — the dial scales the linger only; the signature survives a snapshot.
{
  const lingerAt = (amount) => {
    const w = createCultureWorld({ seed: 7, trails: amount });
    addBeast(w, { seed: 7 });
    walk(w, 200);
    return w.trails.stage.record.lingerBeats;
  };
  assert.equal(lingerAt(1), 4);
  assert.equal(lingerAt(0.5), 2);
  const w = createCultureWorld({ seed: 7, trails: 1 });
  const i = addBeast(w, { seed: 7 });
  walk(w, 400);
  const key = `${CULTURE_BEAST_RECORD_LAYER}|${cultureBeastRecordKey(i)}`;
  const snap = JSON.parse(JSON.stringify(w.trails.stage.snapshotState()));
  assert.equal(snap.rec.rings[key].sig, w.trails.stage.record.signatureOf(key), 'the snapshot carries the signature');
  const w2 = createCultureWorld({ seed: 7, trails: 1 });
  w2.trails.stage.restoreState(snap);
  assert.equal(w2.trails.stage.record.signatureOf(key), w.trails.stage.record.signatureOf(key), 'and restores it');
  ok('the dial scales linger only; a snapshot round-trips the signature');
}

// 7 — Matt's ruling 2026-12-17 (#2744): the #2473 stamp trail is RETIRED; the shared record is the one trail a dish beast writes.
{
  for (const trails of [0, 1]) {
    const w = createCultureWorld({ seed: 7, trails });
    const i = addBeast(w, { seed: 7, y: 300, drives: WALK });
    walk(w, 500);
    const c = w.citizens.list[i];
    assert.ok(c.linkage, 'a strandbeest citizen');
    assert.ok(!('trail' in c), `TRAILS ${trails}: the citizen carries no stamp trail`);
    assert.ok(!('trail' in cultureCitizenLayout(w.bodies, c)), `TRAILS ${trails}: its layout draws no stamps`);
    assert.equal(!!w.trails, trails > 0, `TRAILS ${trails}: the shared record exists exactly while TRAILS is above 0`);
  }
  const src = readFileSync(new URL('./cultureCitizens.mjs', import.meta.url), 'utf8');
  assert.ok(!/cultureBeastTrail\.mjs'/.test(src), 'nothing imports the retired module');
  assert.throws(
    () => readFileSync(new URL('./cultureBeastTrail.mjs', import.meta.url)),
    /ENOENT/,
    'the module is gone',
  );
  ok(
    'the #2473 stamp trail is retired: no stamps on the citizen or its layout, on or off; the record is the one trail',
  );
}

console.log(`cultureBeastRecord selfcheck: ${checks} passed`);
