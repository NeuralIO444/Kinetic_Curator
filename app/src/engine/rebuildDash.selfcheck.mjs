// node src/engine/rebuildDash.selfcheck.mjs
// #2631 — B2: dashes on <line> and <path> strokes become one piece per dash (rings already did), with the B1 bounded-loop
// guards: a non-finite, negative, zero or tiny dash, or more than 4096 dashes, draws the stroke solid and never hangs.
import assert from 'node:assert/strict';
import { ASSETS } from '../data/assets/index.js';
import { REBUILD_KIND, sanitizeRebuild, renderRebuild } from './rebuild.js';
import { decomposeSvg } from './rebuildDecompose.js';

let checks = 0;
const ok = (fn) => {
  fn();
  checks++;
};
const line = (extra, x2 = 100) =>
  `<line x1="0" y1="50" x2="${x2}" y2="50" stroke="var(--ink)" stroke-width="2" ${extra}/>`;
const len = (p) => (p.k === 'bar' ? Math.hypot(p.x2 - p.x1, p.y2 - p.y1) : 0);

// 1. a dashed line is a bar per dash, butt-capped, with the gaps left open
ok(() => {
  const p = decomposeSvg(line('stroke-dasharray="10 5"'));
  assert.equal(p.length, 7, '100 long at 10 on / 5 off is seven dashes: 0, 15, 30, 45, 60, 75, 90');
  assert.ok(p.every((q) => q.k === 'bar' && q.cap === 'butt' && q.w === 2 && q.ink === 'ink'));
  assert.deepEqual([p[0].x1, p[0].x2, p[1].x1, p[1].x2], [0, 10, 15, 25], 'dashes at 0–10, 15–25, ...');
  assert.equal(p.at(-1).x2, 100, 'the last dash is cut at the line end');
});
// 2. an undashed line is still one bar, exactly as before
ok(() => {
  assert.deepEqual(decomposeSvg(line('')), [
    { k: 'bar', x1: 0, y1: 50, x2: 100, y2: 50, w: 2, cap: 'butt', ink: 'ink' },
  ]);
  assert.deepEqual(decomposeSvg(line('stroke-dasharray="none"')).length, 1);
});
// 3. the line's own linecap applies to each dash; an odd pattern repeats as on/off/on...; a group's dasharray is inherited
ok(() => {
  const p = decomposeSvg(line('stroke-dasharray="20" stroke-linecap="round"'));
  assert.equal(p.length, 3, 'odd pattern "20": on 0–20, off 20–40, on 40–60, off, on 80–100');
  assert.ok(p.every((q) => q.cap === 'round'));
  const g = decomposeSvg(`<g stroke-dasharray="10 10">${line('')}</g>`);
  assert.equal(g.length, 5);
});
// 4. a dashed path (a curve) → dashes that follow it, each an arc or bar, gaps between
ok(() => {
  const d = 'M10 70 A40 40 0 0 1 90 70';
  const solid = decomposeSvg(`<path d="${d}" fill="none" stroke="var(--ink)" stroke-width="2"/>`);
  const dashed = decomposeSvg(
    `<path d="${d}" fill="none" stroke="var(--ink)" stroke-width="2" stroke-dasharray="6 4"/>`,
  );
  assert.ok(solid.length <= 2, 'the solid curve is one or two pieces');
  assert.ok(dashed.length >= 8 && dashed.length <= 16, `dashed curve → a piece or two per dash, got ${dashed.length}`);
  assert.ok(dashed.every((q) => (q.k === 'arc' || q.k === 'bar') && q.cap === 'butt'));
  // consecutive dashes do not touch: the start of each is well clear of the end of the one before
  const ends = (q) =>
    q.k === 'bar'
      ? [
          [q.x1, q.y1],
          [q.x2, q.y2],
        ]
      : [0, 1].map((e) => {
          const a = ((e ? q.a1 : q.a0) * Math.PI) / 180;
          return [q.x + q.r * Math.cos(a), q.y + q.r * Math.sin(a)];
        });
  const gaps = [];
  for (let i = 0; i + 1 < dashed.length; i++)
    gaps.push(Math.hypot(...[0, 1].map((k) => ends(dashed[i])[1][k] - ends(dashed[i + 1])[0][k])));
  assert.ok(gaps.filter((g) => g > 1).length >= 4, 'there are real gaps');
});
// 5. polygons and polylines dash too (the same path code), restarting the pattern per subpath
ok(() => {
  const p = decomposeSvg(
    '<polyline points="0,0 100,0" fill="none" stroke="var(--ink)" stroke-width="1" stroke-dasharray="25 25"/>',
  );
  assert.equal(p.length, 2);
  const two = decomposeSvg(
    '<path d="M0 0 L40 0 M0 10 L40 10" fill="none" stroke="var(--ink)" stroke-width="1" stroke-dasharray="30 30"/>',
  );
  assert.equal(two.length, 2, 'one 30-long dash per subpath (the other 10 is gap)');
  assert.deepEqual(
    [two[0].x1, two[0].y1, two[1].x1, two[1].y1],
    [0, 0, 0, 10],
    'the second subpath starts a fresh dash',
  );
});
// 6. a fill is still drawn once and the dash only touches the stroke
ok(() => {
  const p = decomposeSvg(
    '<path d="M10 10L90 10L90 90L10 90Z" fill="var(--accent)" stroke="var(--ink)" stroke-width="2" stroke-dasharray="20 20"/>',
  );
  assert.equal(p.filter((q) => q.k === 'tri').length, 2);
  assert.ok(p.filter((q) => q.ink === 'ink').length >= 4);
});

// 7. the guards: none of these hangs, throws, or leaves non-finite numbers; all draw the stroke solid
const solid = (svg) => {
  const p = decomposeSvg(svg);
  assert.ok(p.length >= 1 && p.length <= 8, `draws solid, got ${p.length} pieces`);
  assert.equal(JSON.stringify(p).includes('null'), false);
  assert.equal(JSON.stringify(p).includes('NaN'), false);
};
for (const bad of ['-5 5', '5 -5', 'NaN 3', 'abc', '0', '0 0', '1e-7', '0.0001 0.0001', 'Infinity 1', '1e400 1']) {
  ok(() => {
    const t0 = Date.now();
    solid(line(`stroke-dasharray="${bad}"`));
    solid(`<path d="M0 50 L100 50" fill="none" stroke="#000" stroke-dasharray="${bad}"/>`);
    assert.ok(Date.now() - t0 < 1000, `dasharray "${bad}" returns at once`);
  });
}
ok(() => {
  // more than 4096 dashes → solid
  solid(line('stroke-dasharray="0.01 0.01"', 100));
  solid(`<line x1="0" y1="0" x2="1e12" y2="0" stroke="#000" stroke-dasharray="3 3"/>`);
  solid(`<path d="M0 0 L1e12 0" fill="none" stroke="#000" stroke-dasharray="3 3"/>`);
  // exactly at the edge still dashes and stays bounded
  const edge = decomposeSvg(line('stroke-dasharray="0.0125 0.0125"', 100));
  assert.ok(edge.length <= 4096, `an at-the-limit stroke is bounded (${edge.length})`);
});
ok(() => {
  // many subpaths cannot sneak past the per-element cap: 5000 dashed subpaths of 100 dashes each stay bounded in time
  const d = Array.from({ length: 5000 }, (_, i) => `M0 ${i} L100 ${i}`).join(' ');
  const t0 = Date.now();
  const p = decomposeSvg(`<path d="${d}" fill="none" stroke="#000" stroke-dasharray="1 1"/>`);
  assert.ok(Date.now() - t0 < 5000, 'returns in time');
  assert.ok(p.length < 5000 * 60 + 5000, 'bounded');
});
ok(() => {
  // a dash that is zero-length (a round-capped dot) is allowed when its partner is not
  const p = decomposeSvg(line('stroke-dasharray="0 10" stroke-linecap="round"'));
  assert.ok(p.length >= 9 && p.length <= 12, `dots, got ${p.length}`);
});

// 8. bio07: its four dashed curves rebuild dashed, so the mark is no longer four solid bars
ok(() => {
  const svg = ASSETS.find((a) => a.id === 'bio07').svg;
  const p = decomposeSvg(svg);
  const accent = p.filter((q) => q.ink === 'accent' && (q.k === 'bar' || q.k === 'arc'));
  assert.ok(accent.length >= 16, `each of the four dashed curves is several dashes, got ${accent.length}`);
  assert.ok(accent.every((q) => q.cap === 'butt'));
  const rec = sanitizeRebuild({ kind: REBUILD_KIND, of: 'bio07', pieces: p }, (id) => id === 'bio07');
  assert.equal(rec.pieces.length, p.length, 'the record door keeps every piece');
  assert.ok(renderRebuild(rec.pieces).length > 0);
});
// 9. #2647: a dashed ring is one ring piece with a dash field (it was ~13 arcs); a pattern the field cannot hold
// (more than 8 entries, or an entry over 100) still falls back to bounded per-dash arcs, never to a wrong ring
ok(() => {
  const c = (d) =>
    decomposeSvg(
      `<circle cx="50" cy="50" r="40" fill="none" stroke="var(--ink)" stroke-width="2" stroke-dasharray="${d}"/>`,
    );
  assert.deepEqual(c('10 10'), [{ k: 'ring', x: 50, y: 50, r: 40, w: 2, dash: [10, 10], ink: 'ink' }]);
  assert.deepEqual(c('8')[0].dash, [8], 'an odd pattern is passed through; SVG and the renderer both repeat it');
  const nine = c('3 1 3 1 3 1 3 1 3 1');
  assert.ok(nine.length > 1 && nine.every((q) => q.k === 'arc'), 'ten entries do not fit the field');
  const huge = c('120 40');
  assert.ok(huge.length >= 1 && huge.every((q) => q.k === 'arc'), 'an entry over 100 does not fit the field');
});

console.log(`rebuildDash.selfcheck: OK (${checks} checks)`);
