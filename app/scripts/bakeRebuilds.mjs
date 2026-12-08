// node scripts/bakeRebuilds.mjs [--check]
// #2632 (Rebuild B3, spec docs/design/rebuild-spec.md §3) — bake a kc-rebuild/1 record for every complex library mark
// (4+ drawn shapes) whose rebuild scores IoU >= REBUILD_GATE (0.90), into src/data/rebuilds/<asset id>.json, plus
// src/data/rebuilds/index.json (asset id -> { iou, pieces }). Marks under the gate get no record and stay drawings.
// The score is taken on the record that ships: the pieces after sanitizeRebuild, capped at REBUILD_MAX_PIECES (64).
// Deterministic: marks in id order, no clock, no randomness; a rerun writes the same bytes. Nothing on stage reads
// these files yet (B4 does).
// `--check` writes nothing and exits 1 if the committed data is not exactly what the bake gives.
// DEV-ONLY (rasteriser: @resvg/resvg-js, via ./rebuildScore.mjs). `npm run bake:rebuilds`.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { decomposeSvg } from '../src/engine/rebuildDecompose.js';
import { sanitizeRebuild, renderRebuild, REBUILD_KIND } from '../src/engine/rebuild.js';
import { ASSETS } from '../src/data/assets/index.js';
import { REBUILD_GATE, isComplex, isMark, mask, iou } from './rebuildScore.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const REBUILDS_DIR = path.join(root, 'src/data/rebuilds');
export const INDEX_FILE = 'index.json';

const libraryIds = new Set(ASSETS.map((a) => a.id));
const isLibraryId = (id) => libraryIds.has(id);

/** One record per file, one piece per line: readable in a diff, stable to the byte. */
export const recordText = (rec) =>
  `{"kind":${JSON.stringify(rec.kind)},"of":${JSON.stringify(rec.of)},"iou":${rec.iou},"pieces":[\n${rec.pieces
    .map((p) => JSON.stringify(p))
    .join(',\n')}\n]}\n`;

export const indexText = (index) =>
  `{"gate":${index.gate},"count":${index.count},"of":{\n${Object.entries(index.of)
    .map(([id, v]) => `${JSON.stringify(id)}:${JSON.stringify(v)}`)
    .join(',\n')}\n}}\n`;

/**
 * The whole bake, in memory: { files: Map(name → text), considered, baked, under: [{ id, iou, pieces }], capped }.
 * `only` limits it to some asset ids (the drift selfcheck's sample); the index is built from what was baked.
 */
export function bake(only = null) {
  const files = new Map();
  const of = {};
  const under = [];
  let considered = 0;
  let capped = 0;
  const marks = ASSETS.filter((a) => isMark(a) && isComplex(a.svg || '') && (!only || only.includes(a.id))).sort(
    (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  for (const a of marks) {
    considered++;
    const raw = decomposeSvg(a.svg);
    const clean = sanitizeRebuild({ kind: REBUILD_KIND, of: a.id, pieces: raw }, isLibraryId);
    if (raw.length > 64) capped++;
    if (!clean) {
      under.push({ id: a.id, iou: 0, pieces: 0 });
      continue;
    }
    const score = iou(mask(a.svg), mask(renderRebuild(clean.pieces)));
    if (!(score >= REBUILD_GATE)) {
      under.push({ id: a.id, iou: +score.toFixed(4), pieces: clean.pieces.length });
      continue;
    }
    // iou is rounded down to 4 places so the stored number can never claim more than the score earned
    const rec = { kind: REBUILD_KIND, of: a.id, iou: Math.floor(score * 1e4) / 1e4, pieces: clean.pieces };
    assert.deepEqual(sanitizeRebuild(rec, isLibraryId), rec, `${a.id}: the record passes its own door untouched`);
    files.set(`${a.id}.json`, recordText(rec));
    of[a.id] = { iou: rec.iou, pieces: rec.pieces.length };
  }
  files.set(INDEX_FILE, indexText({ gate: REBUILD_GATE, count: Object.keys(of).length, of }));
  return { files, considered, baked: Object.keys(of).length, under, capped };
}

const summary = (r) =>
  `rebuilds: ${r.baked} of ${r.considered} complex marks at IoU >= ${REBUILD_GATE} (${r.under.length} under the gate stay drawings; ` +
  `${r.capped} marks decompose past 64 pieces and ship capped)`;

function main() {
  const r = bake();
  const have = new Map();
  if (fs.existsSync(REBUILDS_DIR))
    for (const f of fs.readdirSync(REBUILDS_DIR).filter((n) => n.endsWith('.json')))
      have.set(f, fs.readFileSync(path.join(REBUILDS_DIR, f), 'utf8'));
  if (process.argv.includes('--check')) {
    const stale = [...r.files].filter(([n, t]) => have.get(n) !== t).map(([n]) => n);
    const extra = [...have.keys()].filter((n) => !r.files.has(n));
    if (stale.length || extra.length) {
      console.error(
        `src/data/rebuilds is out of date (${stale.length} differ, ${extra.length} stale): run \`npm run bake:rebuilds\``,
      );
      process.exit(1);
    }
    console.log(`${summary(r)}; committed data matches the bake`);
    return;
  }
  fs.mkdirSync(REBUILDS_DIR, { recursive: true });
  for (const n of have.keys()) if (!r.files.has(n)) fs.rmSync(path.join(REBUILDS_DIR, n)); // no stale records
  for (const [n, t] of r.files) fs.writeFileSync(path.join(REBUILDS_DIR, n), t);
  console.log(summary(r));
  for (const u of r.under) console.log(`  under the gate: ${u.id} ${u.iou} (${u.pieces} pieces)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
