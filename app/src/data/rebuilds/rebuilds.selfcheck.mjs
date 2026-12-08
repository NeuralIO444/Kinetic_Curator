// node src/data/rebuilds/rebuilds.selfcheck.mjs
// #2632 (Rebuild B3) — the committed kc-rebuild/1 records. Every record goes through sanitizeRebuild untouched, names a
// live library asset, sits at or above the 0.90 gate and under the 64-piece cap; the index matches the files; a fixed
// sample re-renders to the pinned hash (a drift in the kit renderer or in a record fails here); nothing on stage reads
// the records yet. The full re-bake (decompose + score) is scripts/bakeRebuilds.selfcheck.mjs, which needs the rasteriser.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ASSETS } from '../assets/index.js';
import { REBUILD_KIND, REBUILD_MAX_PIECES, renderRebuild, sanitizeRebuild } from '../../engine/rebuild.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const GATE = 0.9;
let checks = 0;
const ok = (fn) => {
  fn();
  checks++;
};

const assetById = new Map(ASSETS.map((a) => [a.id, a]));
const isAsset = (id) => assetById.has(id);
const files = fs.readdirSync(here).filter((f) => f.endsWith('.json') && f !== 'index.json');
const read = (f) => fs.readFileSync(path.join(here, f), 'utf8');
const index = JSON.parse(read('index.json'));
const records = new Map(files.map((f) => [f.slice(0, -5), JSON.parse(read(f))]));

// 1. the index and the files agree, in id order
ok(() => {
  assert.equal(index.gate, GATE, 'the index states the gate');
  assert.ok(records.size > 0, 'there are records');
  assert.equal(index.count, records.size, 'the index counts every file');
  const ids = Object.keys(index.of);
  assert.deepEqual(ids, [...ids].sort(), 'the index is in id order');
  assert.deepEqual(ids, [...records.keys()].sort(), 'the index names exactly the files that are there');
});

// 2. every record: the door takes it whole, it names a live mark, it is at the gate and under the cap
ok(() => {
  for (const [id, rec] of records) {
    assert.equal(rec.kind, REBUILD_KIND, `${id}: kind`);
    assert.equal(rec.of, id, `${id}: the file is named for the asset it rebuilds`);
    assert.ok(isAsset(rec.of), `${id}: of names a live library asset`);
    const a = assetById.get(id);
    assert.ok(!id.startsWith('typ') && a.category !== 'creature' && a.category !== 'construct', `${id}: a mark`);
    assert.deepEqual(sanitizeRebuild(rec, isAsset), rec, `${id}: sanitizeRebuild keeps the record untouched`);
    assert.ok(rec.pieces.length >= 1 && rec.pieces.length <= REBUILD_MAX_PIECES, `${id}: 1–64 pieces`);
    assert.ok(rec.iou >= GATE && rec.iou <= 1, `${id}: iou ${rec.iou} is at the gate`);
    assert.deepEqual(index.of[id], { iou: rec.iou, pieces: rec.pieces.length }, `${id}: index entry`);
    const svg = renderRebuild(rec.pieces);
    assert.ok(svg.length > 0 && !/NaN|Infinity/.test(svg), `${id}: renders`);
    assert.equal(renderRebuild(rec.pieces), svg, `${id}: renders the same twice`);
  }
});

// 3. the files are the canonical text the bake writes: one piece per line, nothing else (so a hand edit shows)
ok(() => {
  for (const f of files) {
    const rec = records.get(f.slice(0, -5));
    const want = `{"kind":${JSON.stringify(rec.kind)},"of":${JSON.stringify(rec.of)},"iou":${rec.iou},"pieces":[\n${rec.pieces
      .map((p) => JSON.stringify(p))
      .join(',\n')}\n]}\n`;
    assert.equal(read(f), want, `${f}: canonical text`);
  }
});

// 4. a fixed sample re-renders to the pinned hash
const SAMPLE = [
  'bio03',
  'dot_field_01',
  'flora_flower_04',
  'hae_ammonite_01',
  'hae_diatom_01',
  'hae_flagella_01',
  'hae_starfish_01',
  'line_target_01',
  'org_petal_01',
  'org_pod_02',
];
ok(() => {
  const h = crypto.createHash('sha256');
  for (const id of SAMPLE) {
    assert.ok(records.has(id), `${id} is in the sample and baked`);
    h.update(`${id}\n${renderRebuild(records.get(id).pieces)}\n`);
  }
  assert.equal(h.digest('hex'), '84019fd92b53ace5d8e261dd5321d447a7631ab9b9c96b80cfbdc17ce79f88ca');
});

// 5. exactly one module reads the committed records (B4, #2633: engine/rebuildSource.js); selfchecks aside, no other source names the data dir
ok(() => {
  const src = path.resolve(here, '../..');
  const hits = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (p !== here) walk(p);
      } else if (
        /\.(m?js|jsx)$/.test(e.name) &&
        !/\.selfcheck\./.test(e.name) &&
        fs.readFileSync(p, 'utf8').includes('data/rebuilds')
      )
        hits.push(path.relative(src, p));
    }
  };
  walk(src);
  assert.deepEqual(hits, ['engine/rebuildSource.js'], 'one reader of src/data/rebuilds');
});

console.log(`rebuilds.selfcheck: OK (${checks} checks, ${records.size} records)`);
