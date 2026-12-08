// node scripts/bakeRebuilds.selfcheck.mjs
// #2632 (Rebuild B3) — the bake is deterministic and the committed records are what it gives. Re-runs the whole bake
// (decompose + score every complex mark) and compares with src/data/rebuilds: same files, same pieces to the byte, iou
// within 0.002 (the rasteriser is the one moving part). Needs @resvg/resvg-js, so it lives in scripts/, not src/.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { bake, REBUILDS_DIR, INDEX_FILE, LOADER_FILE } from './bakeRebuilds.mjs';
import { REBUILD_GATE } from './rebuildScore.mjs';

let checks = 0;
const ok = (fn) => {
  fn();
  checks++;
};

const first = bake();
const committed = new Map(
  fs
    .readdirSync(REBUILDS_DIR)
    .filter((f) => f.endsWith('.json') || f === LOADER_FILE)
    .map((f) => [f, fs.readFileSync(path.join(REBUILDS_DIR, f), 'utf8')]),
);

// 1. a rerun is byte-identical
ok(() => {
  const second = bake();
  assert.deepEqual([...second.files], [...first.files], 'two bakes in one process write the same bytes');
  assert.equal(second.baked, first.baked);
});

// 2. the gate: everything baked is at it, everything left out is under it
ok(() => {
  assert.equal(REBUILD_GATE, 0.9);
  for (const [name, text] of first.files) {
    if (name === INDEX_FILE || name === LOADER_FILE) continue;
    assert.ok(JSON.parse(text).iou >= REBUILD_GATE, `${name} is at the gate`);
  }
  for (const u of first.under) assert.ok(u.iou < REBUILD_GATE, `${u.id} left out at ${u.iou}`);
  assert.equal(first.baked + first.under.length, first.considered, 'every complex mark is baked or accounted for');
});

// 3. the committed data is the bake: same file set, same pieces, iou within tolerance
ok(() => {
  assert.deepEqual(
    [...committed.keys()].sort(),
    [...first.files.keys()].sort(),
    'the same files: re-run `npm run bake:rebuilds`',
  );
  for (const [name, text] of first.files) {
    const have = committed.get(name);
    if (have === text) continue; // the usual case: byte-identical
    if (name === INDEX_FILE) {
      const a = JSON.parse(have);
      const b = JSON.parse(text);
      assert.deepEqual(Object.keys(a.of), Object.keys(b.of), 'the index names the same marks');
      for (const id of Object.keys(b.of)) {
        assert.equal(a.of[id].pieces, b.of[id].pieces, `${id}: piece count`);
        assert.ok(Math.abs(a.of[id].iou - b.of[id].iou) <= 0.002, `${id}: iou drifted`);
      }
      continue;
    }
    assert.notEqual(name, LOADER_FILE, 'the loader lists the records: re-run `npm run bake:rebuilds`'); // generated text, byte-exact
    const a = JSON.parse(have);
    const b = JSON.parse(text);
    assert.deepEqual(a.pieces, b.pieces, `${name}: pieces drifted: re-run \`npm run bake:rebuilds\``);
    assert.ok(Math.abs(a.iou - b.iou) <= 0.002, `${name}: iou ${a.iou} vs ${b.iou}`);
  }
});

console.log(`bakeRebuilds.selfcheck: OK (${checks} checks; ${first.baked} of ${first.considered} complex marks baked)`);
