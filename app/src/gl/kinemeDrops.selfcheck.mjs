// kinemeDrops.selfcheck.mjs — #2820: over the 16-slot kineme table a mark used to go still SILENTLY. Each frame's drops
// are now counted and reported (patch diagnostics + the governor's console line, never silent — the #1069 rule), with
// no behaviour change: the contract is exactly what it was.
//
// Fixture: three ROTATE layers at three rates. Each rate deals up to 8 spin variants (data/kinemes.js SPIN_VARIANTS), so
// at a 16-slot cap the first two layers fill the table and the third layer's marks are refused. #2821: the real table is
// 256 slots (a texture); the overflow law is cap-agnostic, so it is pinned at the old 16 (buildSceneContract's
// kinemeCap), and the real cap is pinned to keep every one of the fixture's kinemes.
import assert from 'node:assert/strict';
import { buildSceneContract } from './sceneContract.js';
import { KINEME_TABLE_MAX } from '../data/kinemes.js';
import { getKinemeDrops, recordKinemeDrops, formatKinemeDrops } from '../engine/kernel/tracks/patchDiag.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const mark = (key, i) => ({
  assetId: 'geo_tri_01',
  x: 20 + (i % 10) * 90,
  y: 20 + Math.floor(i / 10) * 90,
  scale: 1,
  rotation: 0,
  key,
  color: '#1b1b1b',
  accent: '#e8553a',
  alpha: 100,
  seedOffset: i,
});
const layer = (id, rev) => ({
  id,
  isFx: false,
  items: Array.from({ length: 40 }, (_, i) => mark(`${id}${i}`, i)),
  layoutParams: { rotateSpin: rev },
});
const quiet = (fn) => {
  const was = console.info;
  const lines = [];
  console.info = (...a) => lines.push(a.join(' '));
  try {
    return { out: fn(), lines };
  } finally {
    console.info = was;
  }
};
const OLD_CAP = 16;
const contract = (layers, kinemeCap = OLD_CAP) =>
  buildSceneContract({ doc: { seed: 7, kinemeTime: 0.5 }, resolvedLayers: layers, kinemeCap });

ok('under the cap nothing drops, and nothing is logged', () => {
  const { lines } = quiet(() => contract([layer('A', 0.3)]));
  assert.deepEqual(getKinemeDrops(), { kinemes: 0, marks: 0, regions: 0, cap: OLD_CAP });
  assert.equal(lines.length, 0);
});

ok('over the cap: the refused kinemes and the marks left still are counted, and logged once', () => {
  const { out, lines } = quiet(() => contract([layer('A', 0.3), layer('B', 0.6), layer('C', 0.9)]));
  assert.equal(out.kinemes.length, OLD_CAP, 'the table is full');
  const still = out.instances.filter((i) => i.key.startsWith('C') && !i.kineme).length;
  const d = getKinemeDrops();
  assert.ok(d.kinemes > 0, 'some of layer C’s spin variants were refused');
  assert.equal(d.marks, still, 'every still mark is counted');
  assert.ok(still > 0);
  assert.equal(d.regions, 0);
  assert.equal(lines.length, 1, 'one line when the count changes');
  assert.match(lines[0], /^\[Kinetic\] kineme table full \(16 slots\): \d+ kinemes? dropped — \d+ marks? still$/);
  // the same frame again: no new line (a held scene never spams)
  const again = quiet(() => contract([layer('A', 0.3), layer('B', 0.6), layer('C', 0.9)]));
  assert.equal(again.lines.length, 0);
});

ok('back under the cap: one clearing line, then silence', () => {
  quiet(() => contract([layer('A', 0.3), layer('B', 0.6), layer('C', 0.9)]));
  const { lines } = quiet(() => contract([layer('A', 0.3)]));
  assert.deepEqual(lines, ['[Kinetic] kineme table back under its cap — no kineme dropped']);
  assert.equal(quiet(() => contract([layer('A', 0.3)])).lines.length, 0);
});

ok('no behaviour change: the contract carries no new key, and the refused marks stay still exactly as before', () => {
  const { out } = quiet(() => contract([layer('A', 0.3), layer('B', 0.6), layer('C', 0.9)]));
  assert.deepEqual(
    Object.keys(out).filter((k) => /drop/i.test(k)),
    [],
  );
  for (const i of out.instances) assert.ok(!('kinemeDrops' in i));
  // a refused mark has no kineme field at all (the pre-#2820 shape), not a 0
  const refused = out.instances.filter((i) => i.key.startsWith('C') && !i.kineme);
  assert.ok(refused.every((i) => i.kineme === undefined));
});

ok('#2821 at the real cap (256): the same three layers keep every kineme, and nothing drops or logs', () => {
  assert.equal(KINEME_TABLE_MAX, 256);
  const { out, lines } = quiet(() => contract([layer('A', 0.3), layer('B', 0.6), layer('C', 0.9)], KINEME_TABLE_MAX));
  assert.ok(out.kinemes.length > OLD_CAP, `more than the old 16 slots in use (${out.kinemes.length})`);
  assert.ok(
    out.instances.every((i) => i.kineme > 0),
    'every mark moves',
  );
  assert.deepEqual(getKinemeDrops(), { kinemes: 0, marks: 0, regions: 0, cap: KINEME_TABLE_MAX });
  assert.equal(lines.length, 1, 'one clearing line after the overflow above, then silence');
  assert.equal(
    quiet(() => contract([layer('A', 0.3), layer('B', 0.6), layer('C', 0.9)], KINEME_TABLE_MAX)).lines.length,
    0,
  );
  // the default cap is the real one
  assert.deepEqual(
    JSON.stringify(
      buildSceneContract({
        doc: { seed: 7, kinemeTime: 0.5 },
        resolvedLayers: [layer('A', 0.3), layer('B', 0.6), layer('C', 0.9)],
      }),
    ),
    JSON.stringify(out),
  );
  for (const bad of [0, 257, 1.5, '16'])
    assert.throws(() => contract([layer('A', 0.3)], bad), /kinemeCap must be an integer 1\.\.256/);
});

ok('a scene under 16 slots: the contract is the same at either cap (the table is the table)', () => {
  const one = [layer('A', 0.3)];
  assert.equal(
    JSON.stringify(quiet(() => contract(one, OLD_CAP)).out),
    JSON.stringify(quiet(() => contract(one, KINEME_TABLE_MAX)).out),
  );
});

ok('the report line', () => {
  assert.equal(formatKinemeDrops({ kinemes: 0, marks: 0, regions: 0, cap: 16 }), null);
  assert.equal(
    formatKinemeDrops({ kinemes: 1, marks: 1, regions: 0, cap: 16 }),
    'kineme table full (16 slots): 1 kineme dropped — 1 mark still',
  );
  assert.equal(
    formatKinemeDrops({ kinemes: 3, marks: 12, regions: 2, cap: 16 }),
    'kineme table full (16 slots): 3 kinemes dropped — 12 marks, 2 regions still',
  );
  const lines = [];
  recordKinemeDrops({ kinemes: 2, marks: 5, regions: 0, cap: 16 }, (l) => lines.push(l));
  recordKinemeDrops({ kinemes: 0, marks: 0, regions: 0, cap: 16 }, (l) => lines.push(l));
  assert.equal(lines.length, 2);
});

console.log(`kinemeDrops selfcheck: ${n} passed`);
