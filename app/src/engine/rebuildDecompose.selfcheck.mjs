// node src/engine/rebuildDecompose.selfcheck.mjs
// #2630 — B1 (re-pinned by #2631, B2): the pure decomposer (library SVG fragment → kc-rebuild/1 pieces). A fixed sample of 12 library marks with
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

// [id, piece count, kind histogram] — pinned from the prototype's output (audit 2026-11-30 §3), except the three marks
// B2 (#2631) deliberately changed: their curvy fills now fit petals and their curved strokes arcs, so they need fewer
// pieces than the prototype's triangles and bar chains. org_petal_01 was 37 (bar 19, tri 18), org_pod_02 was 39
// (bar 35, dot 3, oval 1), org_blob_dotted_01 was 43 (dot 5, tri 38). The other nine are unchanged from B1.
const SAMPLE = [
  ['org_petal_01', 12, { petal: 1, arc: 3, bar: 8 }],
  ['org_pod_02', 21, { oval: 1, bar: 3, arc: 14, dot: 3 }],
  ['org_blob_dotted_01', 11, { petal: 4, tri: 2, dot: 5 }],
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
  // #2647: a dashed circle is ONE ring piece carrying the pattern (it was one butt arc per dash)
  assert.deepEqual(p, [{ k: 'ring', x: 50, y: 50, r: 20, w: 2, dash: [10, 10], ink: 'ink' }]);
});
ok(() => {
  const p = decomposeSvg('<path d="M10 10L50 10L50 50L10 50Z" fill="var(--ink)"/>');
  assert.equal(p.length, 2, 'a square fill ear-clips to two triangles');
  assert.ok(p.every((q) => q.k === 'tri' && q.p.length === 6));
});
ok(() => assert.deepEqual(decomposeSvg(''), [], 'empty fragment → no pieces'));
ok(() => assert.deepEqual(decomposeSvg('<text x="1" y="2">A</text>'), [], '<text> is out of scope'));

// A mark with more than 64 pieces decomposes in full; the record door keeps the first 64. (B2 brought every library mark
// but two under the cap, so the fixture is a literal 70-dot fragment. #2647 brought rad_rings_02 (was 81) under it too;
// bio01 (73, authored polylines) is the one real mark left over the cap.)
ok(() => {
  const svg = Array.from({ length: 70 }, (_, i) => `<circle cx="${i + 1}" cy="5" r="0.4" fill="var(--ink)"/>`).join('');
  const pieces = decomposeSvg(svg);
  assert.equal(pieces.length, 70);
  const rec = sanitizeRebuild({ kind: REBUILD_KIND, of: 'org_blob_01', pieces }, isAsset);
  assert.equal(rec.pieces.length, REBUILD_MAX_PIECES);
  assert.deepEqual(rec.pieces, pieces.slice(0, REBUILD_MAX_PIECES));
  assert.ok(decomposeSvg(byId.get('bio01').svg).length > REBUILD_MAX_PIECES, 'bio01 is still over the cap');
});

// #2647: rad_rings_02 is three dashed rings and a dot, four pieces (was 80 arcs and a dot, 81). The capped IoU
// (0.627 -> 1.000) is asserted by `node scripts/scoreRebuilds.mjs complex`, which needs resvg; the PR pastes its report.
ok(() => {
  const p = decomposeSvg(byId.get('rad_rings_02').svg);
  assert.equal(p.length, 4, 'three dashed rings and the centre dot');
  assert.ok(p.length <= REBUILD_MAX_PIECES);
  assert.deepEqual(
    p.map((q) => [q.k, q.r, q.dash?.join(' ')]),
    [
      ['ring', 42, '4 3'],
      ['ring', 30, '6 4'],
      ['ring', 18, '3 2'],
      ['dot', 8, undefined],
    ],
  );
  assert.ok(sanitizeRebuild({ kind: REBUILD_KIND, of: 'rad_rings_02', pieces: p }, () => true).pieces.length === 4);
  // the dash survives the door and reaches the markup
  assert.ok(renderRebuild(p).includes('stroke-dasharray="4 3"'));
});

// The five marks Matt named as over the cap (#2631): three now fit, two cannot (dashed rings / authored polylines).
ok(() => {
  const n = (id) => decomposeSvg(byId.get(id).svg).length;
  assert.ok(n('org_blob_01') <= REBUILD_MAX_PIECES, `org_blob_01 ${n('org_blob_01')} (was 141)`);
  assert.ok(n('flora_clover_01') <= REBUILD_MAX_PIECES, `flora_clover_01 ${n('flora_clover_01')} (was 73)`);
  assert.ok(n('hae_flagella_01') <= REBUILD_MAX_PIECES, `hae_flagella_01 ${n('hae_flagella_01')} (was 72)`);
  assert.equal(n('flora_clover_01'), 4, 'three leaves are three ovals, plus the stem');
});

// B2: fits.
ok(() => {
  // a lens bounded by two circular arcs (tips (50,10) and (50,90), each leg 15 off the chord) is ONE petal
  const lens = '<path d="M50 10A60.83 60.83 0 0 0 50 90A60.83 60.83 0 0 0 50 10Z" fill="var(--ink)"/>';
  const p = decomposeSvg(lens);
  assert.equal(p.length, 1);
  assert.equal(p[0].k, 'petal');
  assert.ok(Math.abs(p[0].s1 - 15) < 0.2 && Math.abs(p[0].s2 - 15) < 0.2, 'the sagittas come back');
  // a circle outline is a dot, an ellipse outline an oval
  assert.deepEqual(
    decomposeSvg('<path d="M60 50A10 10 0 1 1 40 50A10 10 0 1 1 60 50Z" fill="var(--ink)"/>').map((q) => q.k),
    ['dot'],
  );
  assert.deepEqual(
    decomposeSvg('<path d="M70 50A20 8 0 1 1 30 50A20 8 0 1 1 70 50Z" fill="var(--ink)"/>').map((q) => q.k),
    ['oval'],
  );
  // a pie wedge is a triangle plus a circular cap, not a fan
  const wedge = decomposeSvg('<path d="M50 50 L50 10 A40 40 0 0 1 90 50 Z" fill="var(--ink)"/>');
  assert.deepEqual(wedge.map((q) => q.k).sort(), ['petal', 'tri']);
  // an authored polygon (a square) still ear-clips: nothing curvy to fit
  assert.deepEqual(
    decomposeSvg('<path d="M10 10L50 10L50 50L10 50Z" fill="var(--ink)"/>').map((q) => q.k),
    ['tri', 'tri'],
  );
});
ok(() => {
  // a stroked quarter circle (flattened by the path reader) is ONE arc, a straight stroke stays a bar
  const q = decomposeSvg('<path d="M80 50A30 30 0 0 1 50 80" fill="none" stroke="var(--ink)" stroke-width="4"/>');
  assert.equal(q.length, 1);
  assert.equal(q[0].k, 'arc');
  assert.ok(Math.abs(q[0].r - 30) < 0.5 && Math.abs(q[0].x - 50) < 0.5 && Math.abs(q[0].y - 50) < 0.5);
  assert.equal(q[0].cap, 'round', 'the cap rule is the bar chain it replaces');
  const c = decomposeSvg('<path d="M20 20 C 40 20 60 20 80 20" fill="none" stroke="var(--ink)" stroke-width="2"/>');
  assert.deepEqual(
    c.map((x) => x.k),
    ['bar'],
  );
  // a full circle outline is a ring
  assert.deepEqual(
    decomposeSvg(
      '<path d="M60 50A10 10 0 1 1 40 50A10 10 0 1 1 60 50" fill="none" stroke="var(--ink)" stroke-width="2"/>',
    ).map((x) => x.k),
    ['ring'],
  );
  // an exact authored polyline keeps its bars (an arc would be less faithful than the bars it replaces)
  const poly = decomposeSvg(
    '<path d="M10 10 L20 12 L30 10 L40 14 L50 10" fill="none" stroke="var(--ink)" stroke-width="2"/>',
  );
  assert.ok(poly.every((x) => x.k === 'bar') && poly.length >= 3);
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
