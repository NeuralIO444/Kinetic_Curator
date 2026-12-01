// node src/engine/rebuildDecompose.selfcheck.mjs
// #2630 — B1: the pure decomposer (library SVG fragment → kc-rebuild/1 pieces). A fixed sample of 12 library marks with
// their piece counts and kind histograms pinned; every record must come out of sanitizeRebuild whole and render through
// renderRebuild. The IoU score needs resvg and lives in the dev-only scripts/scoreRebuilds.mjs, not here.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ASSETS } from '../data/assets/index.js';
import { REBUILD_KIND, REBUILD_MAX_PIECES, sanitizeRebuild, renderRebuild } from './rebuild.js';
import { decomposeSvg } from './rebuildDecompose.js';

let checks = 0;
const ok = (fn) => {
  fn();
  checks++;
};

const byId = new Map(ASSETS.map((a) => [a.id, a]));
const isAsset = (id) => byId.has(id);
const kindsOf = (pieces) => {
  const h = {};
  for (const p of pieces) h[p.k] = (h[p.k] || 0) + 1;
  return h;
};

// [id, piece count, kind histogram] — pinned from the prototype's output (audit 2026-11-30 §3).
const SAMPLE = [
  ['org_petal_01', 37, { bar: 19, tri: 18 }],
  ['org_pod_02', 39, { bar: 35, dot: 3, oval: 1 }],
  ['org_blob_dotted_01', 43, { dot: 5, tri: 38 }],
  ['dot_field_01', 16, { dot: 16 }],
  ['dot_confetti_01', 10, { block: 10 }],
  ['dot_confetti_02', 12, { block: 3, dot: 6, tri: 3 }],
  ['line_target_01', 7, { bar: 4, dot: 1, ring: 2 }],
  ['flora_flower_01', 5, { dot: 1, oval: 4 }],
  ['bio03', 15, { bar: 9, dot: 3, frame: 3 }],
  ['hae_diatom_01', 13, { bar: 11, dot: 1, ovalRing: 1 }],
  ['hae_starfish_01', 16, { dot: 10, ovalRing: 5, ring: 1 }],
  ['mic_label', 4, { block: 3, frame: 1 }],
];

ok(() => assert.equal(SAMPLE.length, 12, 'the sample is 12 marks'));

for (const [id, n, kinds] of SAMPLE) {
  const svg = byId.get(id)?.svg;
  ok(() => assert.equal(typeof svg, 'string', `${id} is a library mark`));
  const pieces = decomposeSvg(svg);
  ok(() => assert.equal(pieces.length, n, `${id}: ${n} pieces`));
  ok(() => assert.deepEqual(kindsOf(pieces), kinds, `${id}: kinds pinned`));
  ok(() => assert.deepEqual(decomposeSvg(svg), pieces, `${id}: deterministic`));
  // Output passes B0's door whole: same pieces, same order, nothing dropped or rewritten.
  const rec = sanitizeRebuild({ kind: REBUILD_KIND, of: id, pieces }, isAsset);
  ok(() => assert.ok(rec, `${id}: sanitizeRebuild accepts the record`));
  ok(() => assert.deepEqual(rec.pieces, pieces, `${id}: sanitizeRebuild keeps every piece untouched`));
  ok(() => assert.ok(renderRebuild(pieces).length > 0, `${id}: renders`));
  ok(() => assert.equal(JSON.stringify(pieces).includes('null'), false, `${id}: no null or NaN leaked`));
}

// Group transforms, dashed rings and path fills on tiny literal fragments.
ok(() => {
  const p = decomposeSvg('<g transform="translate(10 20)"><circle cx="5" cy="5" r="4" fill="var(--ink)"/></g>');
  assert.deepEqual(p, [{ k: 'dot', x: 15, y: 25, r: 4, ink: 'ink' }]);
});
ok(() => {
  const p = decomposeSvg('<circle cx="50" cy="50" r="20" fill="none" stroke="var(--accent)" stroke-width="2"/>');
  assert.deepEqual(p, [{ k: 'ring', x: 50, y: 50, r: 20, w: 2, ink: 'accent' }]);
});
ok(() => {
  const p = decomposeSvg(
    '<circle cx="50" cy="50" r="20" fill="none" stroke="var(--ink)" stroke-width="2" stroke-dasharray="10 10"/>',
  );
  assert.ok(p.length > 1 && p.every((q) => q.k === 'bar' && q.cap === 'butt'), 'a dashed ring becomes butt bars');
});
ok(() => {
  const p = decomposeSvg('<path d="M10 10L50 10L50 50L10 50Z" fill="var(--ink)"/>');
  assert.equal(p.length, 2, 'a square fill ear-clips to two triangles');
  assert.ok(p.every((q) => q.k === 'tri' && q.p.length === 6));
});
ok(() => assert.deepEqual(decomposeSvg(''), [], 'empty fragment → no pieces'));
ok(() => assert.deepEqual(decomposeSvg('<text x="1" y="2">A</text>'), [], '<text> is out of scope'));

// A mark with more than 64 pieces decomposes in full; the record door keeps the first 64.
ok(() => {
  const svg = byId.get('org_blob_01').svg;
  const pieces = decomposeSvg(svg);
  assert.ok(pieces.length > REBUILD_MAX_PIECES, 'org_blob_01 exceeds the cap');
  const rec = sanitizeRebuild({ kind: REBUILD_KIND, of: 'org_blob_01', pieces }, isAsset);
  assert.equal(rec.pieces.length, REBUILD_MAX_PIECES);
  assert.deepEqual(rec.pieces, pieces.slice(0, REBUILD_MAX_PIECES));
});

// Hostile input never throws or hangs (QA hardening): a stray </g>, numbers before a path's first command,
// non-string input, and dash patterns that would never finish walking the ring.
ok(() => {
  assert.deepEqual(decomposeSvg(null), []);
  assert.deepEqual(decomposeSvg(42), []);
  assert.ok(Array.isArray(decomposeSvg('</g><circle cx="5" cy="5" r="2"/>')));
  assert.ok(Array.isArray(decomposeSvg('<path d="10 10 L 20 20" stroke="#000"/>')));
  for (const [r, dash] of [
    ['10', '-2 1'],
    ['10', '1e-7'],
    ['10', 'NaN 2'],
    ['1e12', '2 1'],
  ]) {
    const out = decomposeSvg(`<circle cx="50" cy="50" r="${r}" stroke="#000" fill="none" stroke-dasharray="${dash}"/>`);
    assert.ok(out.length <= 4096, `dash ${dash} at r ${r} stays bounded`);
  }
});

// Purity: no node: imports, no DOM, no clock, no randomness in the module source.
ok(() => {
  const src = fs.readFileSync(new URL('./rebuildDecompose.js', import.meta.url), 'utf8');
  assert.equal(/^\s*import\b|\brequire\(|node:/m.test(src.replace(/^\/\/.*$/gm, '')), false, 'no imports');
  assert.equal(
    /\b(document|window|Math\.random|Date\.now|performance\.now)\b/.test(src.replace(/^\/\/.*$/gm, '')),
    false,
  );
});

console.log(`rebuildDecompose.selfcheck: ${checks} checks passed`);
