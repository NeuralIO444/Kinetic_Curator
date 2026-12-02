// node src/engine/rebuildKit.selfcheck.mjs
// #2631 — B2: the two kit additions, petal (a filled lens between two circular arcs) and arc (a stroked circular arc),
// in the kc-rebuild/1 record and the renderer — and the proof that the original eight kinds render byte-for-byte as before.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { REBUILD_KIND, REBUILD_PIECE_KINDS, REBUILD_MAX_PIECES, sanitizeRebuild, renderRebuild } from './rebuild.js';

let checks = 0;
const ok = (fn) => {
  fn();
  checks++;
};
const isAsset = (id) => id === 'hae_radiolarian_01';
const rec = (pieces) => ({ kind: REBUILD_KIND, of: 'hae_radiolarian_01', pieces });
const clean = (piece) => sanitizeRebuild(rec([piece]), isAsset)?.pieces[0] ?? null;
const petal = (over = {}) => ({ k: 'petal', x1: 50, y1: 10, x2: 50, y2: 90, s1: 15, s2: 15, ink: 'ink', ...over });
const arc = (over = {}) => ({ k: 'arc', x: 50, y: 50, r: 30, a0: 0, a1: 90, w: 4, cap: 'butt', ink: 'ink', ...over });

// 1. the kit: the original eight in their original order, then the two new kinds
ok(() =>
  assert.deepEqual(
    [...REBUILD_PIECE_KINDS],
    ['dot', 'ring', 'oval', 'ovalRing', 'block', 'frame', 'bar', 'tri', 'petal', 'arc'],
  ),
);
ok(() => assert.equal(REBUILD_MAX_PIECES, 64, 'the cap stays at 64'));

// 2. petal: six finite numbers, kept as given; anything missing or non-finite drops the piece
ok(() => assert.deepEqual(clean(petal()), petal()));
ok(() => assert.deepEqual(clean(petal({ s2: -4 })), petal({ s2: -4 }), 'a negative sagitta (crescent) is legal'));
for (const bad of [{ x1: NaN }, { s1: Infinity }, { s2: '3' }, { y2: undefined }]) {
  ok(() => assert.equal(clean(petal(bad)), null, `petal ${JSON.stringify(bad)} is dropped`));
}
ok(() => assert.equal(clean(petal({ ink: '"/><script>' })).ink, 'ink', 'petal ink is sanitised'));
ok(() => assert.equal(clean(petal({ o: 3 })).o, 1, 'petal opacity is clamped'));

// 3. petal renders two arcs: tips (50,10) and (50,90), each leg 15 off the chord
ok(() =>
  assert.equal(
    renderRebuild([petal()]),
    '<path d="M50 10A60.83 60.83 0 0 0 50 90A60.83 60.83 0 0 0 50 10Z" fill="var(--ink)"/>',
  ),
);
ok(() =>
  assert.equal(
    renderRebuild([petal({ s1: 0, s2: 0.0004 })]),
    '<path d="M50 10L50 90L50 10Z" fill="var(--ink)"/>',
    'a leg under 0.001 off the chord is straight',
  ),
);
ok(() =>
  assert.equal(
    renderRebuild([petal({ s1: 15, s2: -5, o: 0.5, ink: 'accent' })]),
    '<path d="M50 10A60.83 60.83 0 0 0 50 90A162.5 162.5 0 0 1 50 10Z" fill="var(--accent)" opacity="0.5"/>',
    'a crescent: the second leg bulges the same way, so its sweep flips',
  ),
);
ok(() => assert.equal(renderRebuild([petal({ x2: 50, y2: 10 })]), '', 'coincident tips draw nothing'));
ok(() =>
  assert.match(
    renderRebuild([petal({ x1: 10, y1: 50, x2: 90, y2: 50, s1: 50, s2: 50 })]),
    / 1 [01] 90 50A\S+ \S+ 0 1 /,
    'a leg more than a semicircle sets the large-arc flag',
  ),
);

// 4. arc: centre, radius > 0, two angles in degrees, width, cap
ok(() => assert.deepEqual(clean(arc()), arc()));
ok(() => assert.equal(clean(arc({ r: 0 })), null, 'zero radius is no arc'));
ok(() => assert.equal(clean(arc({ r: -3 })), null, 'negative radius is no arc'));
for (const bad of [{ a0: NaN }, { a1: Infinity }, { w: undefined }, { x: '1' }]) {
  ok(() => assert.equal(clean(arc(bad)), null, `arc ${JSON.stringify(bad)} is dropped`));
}
ok(() => assert.equal(clean(arc({ cap: 'round' })).cap, 'round'));
ok(() => assert.equal(clean(arc({ cap: 'bevel' })).cap, 'butt', 'an unknown cap falls back to butt'));
ok(() => assert.equal(clean(arc({ cap: undefined })).cap, 'butt'));
ok(() => assert.equal(clean(arc({ a0: 0, a1: 900 })).a1, 360, 'a sweep past a full turn is clamped to 360'));
ok(() => assert.equal(clean(arc({ a0: 10, a1: -900 })).a1, -350, 'and clamped the other way'));

// 5. arc renders an SVG arc segment (or a circle for a full turn)
ok(() =>
  assert.equal(
    renderRebuild([arc()]),
    '<path d="M80 50A30 30 0 0 1 50 80" fill="none" stroke="var(--ink)" stroke-width="4" stroke-linecap="butt"/>',
  ),
);
ok(() =>
  assert.equal(
    renderRebuild([arc({ a0: 0, a1: -90, cap: 'round', ink: 'accent', o: 0.25 })]),
    '<path d="M80 50A30 30 0 0 0 50 20" fill="none" stroke="var(--accent)" stroke-width="4" stroke-linecap="round" opacity="0.25"/>',
  ),
);
ok(() => assert.match(renderRebuild([arc({ a0: 0, a1: 270 })]), /A30 30 0 1 1 /, 'over 180 degrees sets large-arc'));
ok(() =>
  assert.equal(
    renderRebuild([arc({ a0: 0, a1: 360 })]),
    '<circle cx="50" cy="50" r="30" fill="none" stroke="var(--ink)" stroke-width="4" stroke-linecap="butt"/>',
  ),
);
ok(() => assert.equal(renderRebuild([arc({ a0: 5, a1: 5 })]), '', 'a zero sweep draws nothing'));

// 6. the original eight kinds render exactly as they did before B2 (hash pinned from origin/main's rebuild.js)
ok(() => {
  const out = [];
  for (const ink of ['ink', 'accent', '#abc'])
    for (const o of [undefined, 0.4]) {
      const t = { ink, ...(o !== undefined ? { o } : {}) };
      out.push({ k: 'dot', x: 50, y: 50, r: 12.345, ...t });
      out.push({ k: 'ring', x: 20.5, y: 30, r: 8, w: 2.25, ...t });
      out.push({ k: 'oval', x: 70, y: 40.123, rx: 9, ry: 4.5, rot: 30, ...t });
      out.push({ k: 'ovalRing', x: 33.333, y: 66.666, rx: 10, ry: 5, rot: -15, w: 1.5, ...t });
      out.push({ k: 'block', x: 40, y: 40, w: 20, h: 10, rot: 45, rr: 2, ...t });
      out.push({ k: 'block', x: 41, y: 40, w: 20, h: 10, rot: 0, ...t });
      out.push({ k: 'frame', x: 60, y: 60, w: 16, h: 8, rot: 0, sw: 1, ...t });
      out.push({ k: 'frame', x: 61, y: 60, w: 16, h: 8, rot: 10, sw: 1, rr: 1.5, ...t });
      for (const cap of ['butt', 'round', 'square'])
        out.push({ k: 'bar', x1: 5, y1: 5, x2: 95, y2: 95.5, w: 3, cap, ...t });
      out.push({ k: 'tri', p: [10, 90, 30, 70.25, 20, 95], ...t });
    }
  // 72 pieces, and renderRebuild draws at most 64 a call: render in chunks of REBUILD_MAX_PIECES so every piece is in the hash
  assert.equal(out.length, 72);
  let svg = '';
  for (let i = 0; i < out.length; i += REBUILD_MAX_PIECES) svg += renderRebuild(out.slice(i, i + REBUILD_MAX_PIECES));
  assert.equal(svg.split('<').length - 1, 72, 'all 72 pieces render');
  assert.equal(svg.length, 7776);
  assert.equal(
    crypto.createHash('sha256').update(svg).digest('hex'),
    '2465d472d351f4dfcb23db5f3423435f0643c8149153109b0852a1877d583d30',
    'the eight original kinds are byte-identical to origin/main (all 72 pieces, #2646)',
  );
});

// 7. a record mixing old and new kinds passes the door whole and the cap still applies
ok(() => {
  const r = sanitizeRebuild(rec([petal(), arc(), { k: 'dot', x: 1, y: 2, r: 3, ink: 'ink' }]), isAsset);
  assert.deepEqual(
    r.pieces.map((p) => p.k),
    ['petal', 'arc', 'dot'],
  );
  const many = Array.from({ length: 70 }, (_, i) => arc({ a0: i }));
  assert.equal(sanitizeRebuild(rec(many), isAsset).pieces.length, 64);
  assert.equal(renderRebuild(many).split('<path').length - 1, 64, 'renderRebuild caps at 64 too');
});

// 8. #2647: the optional `dash` field on ring and arc. Pieces without it are byte-identical (the sha256 pin in 6 is
// unchanged); with it the renderer emits stroke-dasharray.
const ring = (over = {}) => ({ k: 'ring', x: 50, y: 50, r: 30, w: 2, ink: 'ink', ...over });
ok(() => {
  assert.equal(
    renderRebuild([ring()]),
    '<circle cx="50" cy="50" r="30" fill="none" stroke="var(--ink)" stroke-width="2"/>',
    'no dash, no attribute',
  );
  assert.equal(
    renderRebuild([ring({ dash: [4, 3], o: 0.5 })]),
    '<circle cx="50" cy="50" r="30" fill="none" stroke="var(--ink)" stroke-width="2" stroke-dasharray="4 3" opacity="0.5"/>',
  );
  assert.equal(
    renderRebuild([arc({ dash: [2.5, 1] })]),
    '<path d="M80 50A30 30 0 0 1 50 80" fill="none" stroke="var(--ink)" stroke-width="4" stroke-linecap="butt" stroke-dasharray="2.5 1"/>',
  );
  assert.equal(
    renderRebuild([arc({ a0: 0, a1: 360, dash: [5] })]),
    '<path d="M80 50A30 30 0 0 1 20 50" fill="none" stroke="var(--ink)" stroke-width="4" stroke-linecap="butt" stroke-dasharray="5"/>' +
      '<path d="M20 50A30 30 0 0 1 80 50" fill="none" stroke="var(--ink)" stroke-width="4" stroke-linecap="butt" stroke-dasharray="5" stroke-dashoffset="4.248"/>',
    'a dashed full-turn arc is two half-arcs from a0 (#2646)',
  );
  assert.deepEqual(clean(ring({ dash: [4, 3] })), ring({ dash: [4, 3] }));
  assert.deepEqual(clean(arc({ dash: [0, 5] })), arc({ dash: [0, 5] }), 'a zero entry is fine beside a real one');
});
ok(() => {
  // the sanitiser bounds: 1-8 finite entries, each 0-100, at least one above 0.01, else the field is dropped (the
  // piece itself stays, drawn solid)
  const bad = [
    [NaN, 3],
    [4, Infinity],
    [4, -1],
    [4, '3'],
    [4, null],
    [101, 3],
    [],
    [0, 0],
    [0.01, 0.005],
    [1, 1, 1, 1, 1, 1, 1, 1, 1],
    'dash',
    4,
    { 0: 4 },
  ];
  for (const dash of bad)
    for (const mk of [ring, arc]) {
      const c = clean(mk({ dash }));
      assert.ok(c && !('dash' in c), `dash ${JSON.stringify(dash)} dropped on ${mk().k}`);
      assert.deepEqual(c, mk(), 'the rest of the piece is untouched');
    }
  assert.deepEqual(clean(ring({ dash: [100, 100] })).dash, [100, 100], '100 is allowed');
  assert.deepEqual(clean(ring({ dash: [1, 1, 1, 1, 1, 1, 1, 1] })).dash.length, 8, 'eight entries are allowed');
  assert.deepEqual(clean(ring({ dash: [0.02, 0] })).dash, [0.02, 0], 'just above 0.01 passes');
  // the dash is copied, not aliased
  const src = [4, 3];
  clean(ring({ dash: src })).dash.push(9);
  assert.deepEqual(src, [4, 3]);
  // other kinds ignore a dash field
  assert.equal('dash' in clean({ k: 'dot', x: 1, y: 2, r: 3, ink: 'ink', dash: [4, 3] }), false);
  // renderRebuild sanitises too: a bad dash never reaches the markup
  assert.equal(renderRebuild([ring({ dash: [NaN, 3] })]).includes('dasharray'), false);
});

console.log(`rebuildKit.selfcheck: OK (${checks} checks)`);
