// node src/curator/castRecast.selfcheck.mjs
// #2604 (Casting C9) — the QUEEN recasts on a phrase boundary, never mid-phrase; presses restart her count.
import assert from 'node:assert/strict';
import { createCastRecaster, PHRASE_BARS, CAST_RECAST_EVERY } from './castRecast.mjs';
import { easeCast, castEaseStep, castSeedFor } from '../engine/castLive.js';

let n = 0;
const ok = (m) => console.log(`  ok ${++n} — ${m}`);

{
  const r = createCastRecaster({ every: 1 });
  const hits = [];
  for (let bar = 1; bar <= PHRASE_BARS * 3; bar++) if (r.onBar(bar).recast) hits.push(bar);
  assert.deepEqual(hits, [4, 8, 12], 'only on phrase boundaries');
  assert.equal(r.epoch(), 3);
  assert.ok(!r.onBar(12).recast, 'a phrase already played is never played twice');
  ok('no recast mid-phrase; one per boundary');
}
{
  const r = createCastRecaster({});
  const hits = [];
  for (let bar = 1; bar <= PHRASE_BARS * 4; bar++) if (r.onBar(bar).recast) hits.push(bar);
  assert.equal(CAST_RECAST_EVERY, 2);
  assert.deepEqual(hits, [8, 16], 'the house default: every second phrase');
  const c = createCastRecaster({ every: 1, call: ({ phrase }) => phrase === 2 });
  const h2 = [];
  for (let bar = 1; bar <= 16; bar++) if (c.onBar(bar).recast) h2.push(bar);
  assert.deepEqual(h2, [8], 'her call decides which phrase recasts');
  ok('her call: every-N by default, or the call she is given');
}
{
  const r = createCastRecaster({ every: 2 });
  r.onBar(4);
  r.press();
  assert.ok(!r.onBar(8).recast, 'a press restarts the count');
  assert.ok(r.onBar(12).recast);
  ok('a press restarts her count');
}
{
  assert.equal(castSeedFor(7, 0), 7, 'epoch 0 is the seed (byte-identical)');
  assert.notEqual(castSeedFor(7, 1), 7);
  assert.notEqual(castSeedFor(7, 1), castSeedFor(7, 2));
  assert.equal(castSeedFor(7, 2), castSeedFor(7, 2));
  ok('the epoch folds into the cast seed; 0 changes nothing');
}
{
  const H = (assetId, x, scale = 1) => ({ slot: 'h0', kind: 'construct', assetId, x, y: 100, scale, room: 0.3 });
  const a = { v: 1, lead: 'h0', heroes: [H('a', 100)], zones: [{ x: 100, y: 100, r: 40 }] };
  const b = { v: 1, lead: 'h0', heroes: [H('a', 300)], zones: [{ x: 300, y: 100, r: 40 }] };
  assert.equal(easeCast(a, b, 1), b);
  assert.equal(easeCast(a, b, 0).heroes[0].x, 100);
  assert.equal(easeCast(a, b, 0.5).heroes[0].x, 200);
  const swap = { ...b, heroes: [H('z', 300)] };
  assert.equal(easeCast(a, swap, 0.5).heroes[0].scale, 0.5, 'a new asset grows in, never pops');
  // the stepper: a QUEEN recast eases over one beat with no one-frame snap; a press snaps
  const ez = {};
  const beat = 500;
  const frame = (base, sig, epoch, t) =>
    castEaseStep(ez, base, { sig, recast: epoch ? { epoch, beatMs: beat } : null, nowMs: t });
  frame(a, 's0', 0, 0);
  const xs = [];
  for (let t = 16; t <= 640; t += 16) xs.push(frame(b, 's1', 1, t).heroes[0].x);
  assert.ok(xs[0] < 110, 'the first frame after the recast has barely moved (no snap)');
  assert.ok(
    xs.every((x, i) => i === 0 || x >= xs[i - 1]),
    'monotone glide',
  );
  assert.ok(Math.max(...xs.map((x, i) => (i ? x - xs[i - 1] : x - 100))) < 40, 'no frame jumps');
  assert.equal(xs.at(-1), 300, 'lands on the cast after one beat');
  const ez2 = {};
  castEaseStep(ez2, a, { sig: 's0', nowMs: 0 });
  assert.equal(
    castEaseStep(ez2, b, { sig: 's1', nowMs: 16 }).heroes[0].x,
    300,
    'a press (no new epoch) snaps — immediately',
  );
  ok('swaps ease over one beat with no one-frame snap; a press recasts immediately');
}
console.log(`castRecast.selfcheck: ${n} checks ok`);
