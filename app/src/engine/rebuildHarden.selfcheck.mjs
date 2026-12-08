// node src/engine/rebuildHarden.selfcheck.mjs
// #2646 — hardening of the rebuild modules (follow-ups from the B2 and #2647 QA). One block per item, numbered as in the
// issue and its comment. Item 3 (the kit pin covers all 72 pieces) lives in rebuildKit.selfcheck.mjs, section 6.
import assert from 'node:assert/strict';
import { ASSETS } from '../data/assets/index.js';
import {
  REBUILD_KIND,
  REBUILD_MAX_MAG,
  REBUILD_PIECE_KINDS,
  REBUILD_MAX_PIECES,
  REBUILD_MAX_SCAN,
  sanitizeRebuild,
  renderRebuild,
} from './rebuild.js';
import { decomposeSvg } from './rebuildDecompose.js';

let checks = 0;
const ok = (fn) => {
  fn();
  checks++;
};
const isAsset = (id) => id === 'hae_radiolarian_01';
const rec = (pieces) => ({ kind: REBUILD_KIND, of: 'hae_radiolarian_01', pieces });
const clean = (piece) => sanitizeRebuild(rec([piece]), isAsset)?.pieces[0] ?? null;
const arc = (over = {}) => ({ k: 'arc', x: 50, y: 50, r: 30, a0: 0, a1: 90, w: 4, cap: 'butt', ink: 'ink', ...over });
const ring = (over = {}) => ({ k: 'ring', x: 50, y: 50, r: 30, w: 2, ink: 'ink', ...over });
const numbers = (svg) => svg.match(/-?[\d.]+(?:e[-+]?\d+)?/gi) || [];
const finiteMarkup = (svg) => !/Infinity|NaN|e\+/.test(svg);

// 1. every piece kind: no number reaches the markup as Infinity; values are clamped to ±1e4, values inside are untouched
const SAMPLE = {
  dot: { k: 'dot', x: 50, y: 50, r: 5, ink: 'ink' },
  ring: ring(),
  oval: { k: 'oval', x: 50, y: 50, rx: 9, ry: 4, rot: 30, ink: 'ink' },
  ovalRing: { k: 'ovalRing', x: 50, y: 50, rx: 9, ry: 4, rot: 30, w: 2, ink: 'ink' },
  block: { k: 'block', x: 50, y: 50, w: 20, h: 10, rot: 0, rr: 2, ink: 'ink' },
  frame: { k: 'frame', x: 50, y: 50, w: 20, h: 10, rot: 0, sw: 2, rr: 2, ink: 'ink' },
  bar: { k: 'bar', x1: 0, y1: 0, x2: 90, y2: 90, w: 3, cap: 'butt', ink: 'ink' },
  tri: { k: 'tri', p: [10, 90, 30, 70, 20, 95], ink: 'ink' },
  petal: { k: 'petal', x1: 50, y1: 10, x2: 50, y2: 90, s1: 15, s2: 15, ink: 'ink' },
  arc: arc(),
};
ok(() => {
  assert.equal(REBUILD_MAX_MAG, 1e4);
  assert.deepEqual(Object.keys(SAMPLE), [...REBUILD_PIECE_KINDS], 'the sample covers every kind');
  for (const [k, base] of Object.entries(SAMPLE)) {
    const fields = k === 'tri' ? [0, 1, 2, 3, 4, 5] : Object.keys(base).filter((f) => typeof base[f] === 'number');
    for (const f of fields.concat(k === 'block' || k === 'frame' ? ['rr'] : []))
      for (const big of [1e308, -1e308, 1e160, 1e5]) {
        const piece = k === 'tri' ? { ...base, p: base.p.map((v, i) => (i === f ? big : v)) } : { ...base, [f]: big };
        const c = clean(piece);
        if (!c) {
          assert.ok(k === 'arc' && f === 'r' && big < 0, `${k}.${f}=${big} may only drop for a negative radius`);
          continue;
        }
        const vals = k === 'tri' ? c.p : Object.values(c).filter((v) => typeof v === 'number');
        assert.ok(
          vals.every((v) => Math.abs(v) <= REBUILD_MAX_MAG),
          `${k}.${f}=${big} is clamped`,
        );
        const svg = renderRebuild([piece]);
        assert.ok(finiteMarkup(svg), `${k}.${f}=${big} renders finite: ${svg}`);
      }
    assert.deepEqual(clean(base), base, `${k}: values inside the clamp are untouched`);
  }
  assert.equal(clean({ ...SAMPLE.dot, x: 1e4 }).x, 1e4, 'exactly 1e4 passes');
  assert.equal(clean({ ...SAMPLE.dot, x: -1e4 }).x, -1e4);
  assert.equal(clean({ ...SAMPLE.dot, x: 10001 }).x, 1e4);
  // the three cases named in the issue
  assert.ok(finiteMarkup(renderRebuild([{ k: 'petal', x1: 0, y1: 0, x2: 1e160, y2: 0, s1: 5, s2: 5, ink: 'ink' }])));
  assert.ok(finiteMarkup(renderRebuild([arc({ r: 1e308 })])));
  assert.ok(finiteMarkup(renderRebuild([{ k: 'block', x: 1e308, y: 0, w: 4, h: 4, rot: 0, ink: 'ink' }])));
  assert.equal(clean(arc({ r: 1e308 })).r, 1e4, 'a huge radius is still an arc');
});

// 2. a near-full arc whose rounded endpoints coincide is not lost: r = 1, a1 = 359.9 used to draw nothing
ok(() => {
  const svg = renderRebuild([arc({ r: 1, a0: 0, a1: 359.9, w: 1 })]);
  assert.equal(svg.split('<path').length - 1, 1, 'one path, with endpoints that do not coincide');
  const g = arcGeometry(svg);
  assert.ok(Math.hypot(g.ex - g.sx, g.ey - g.sy) > 1e-4, 'the endpoints are told apart');
  // an ordinary arc, even a big one, is still a single path with the large-arc flag, byte for byte
  assert.equal(
    renderRebuild([arc({ a0: 0, a1: 270 })]),
    '<path d="M80 50A30 30 0 1 1 50 20" fill="none" stroke="var(--ink)" stroke-width="4" stroke-linecap="butt"/>',
  );
  assert.equal(renderRebuild([arc({ r: 30, a0: 0, a1: 350 })]).split('<path').length - 1, 1, '350 on r 30 is fine');
  // a tiny arc (not near-full) is left alone: nothing for the split to do
  assert.equal(renderRebuild([arc({ r: 0.001, a0: 0, a1: 20 })]).split('<path').length - 1, 1);
  // a solid full turn is still one circle
  assert.match(renderRebuild([arc({ a0: 0, a1: 360 })]), /^<circle /);
});

// 3. (rebuildKit.selfcheck.mjs) — here, only the arithmetic: the cap is 64 and the pin has more than 64 pieces to cover
ok(() => assert.equal(REBUILD_MAX_PIECES, 64));

// 4. zero-length dash entries count toward the dash cap; a per-call piece cap bounds everything else
const circ = (d, r = 40) =>
  `<circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--ink)" stroke-width="2" stroke-dasharray="${d}"/>`;
const hline = (d, x2 = 100) =>
  `<line x1="0" y1="50" x2="${x2}" y2="50" stroke="var(--ink)" stroke-width="2" stroke-dasharray="${d}"/>`;
const hpath = (d) =>
  `<path d="M0 50L100 50" fill="none" stroke="var(--ink)" stroke-width="2" stroke-dasharray="${d}"/>`;
ok(() => {
  const zeros = (n) => '0 '.repeat(n) + '1'; // n zero entries, then a 1: every period is n + 1 steps
  // a long zero run costs one step per entry, so a 200-entry pattern on a 251-long ring is 25k steps: solid, not 12k arcs
  assert.deepEqual(decomposeSvg(circ(zeros(199))), [{ k: 'ring', x: 50, y: 50, r: 40, w: 2, ink: 'ink' }]);
  assert.deepEqual(decomposeSvg(hline(zeros(199))), [
    { k: 'bar', x1: 0, y1: 50, x2: 100, y2: 50, w: 2, cap: 'butt', ink: 'ink' },
  ]);
  assert.equal(decomposeSvg(hpath(zeros(199))).length, 1, 'a dashed path with the same pattern draws solid');
  // a huge canvas of it: a long line and a huge ring stay solid and instant
  assert.equal(decomposeSvg(hline(zeros(60), 1e6)).length, 1);
  assert.equal(decomposeSvg(circ(zeros(60), 1e6)).length, 1);
  // a pattern with zeros that fits the cap still draws (round dots, "0 5")
  assert.ok(decomposeSvg(hline('0 5', 100)).length > 10, 'a dotted line is kept');
  assert.equal(decomposeSvg(circ('4 2')).length, 1, 'an ordinary dashed ring is still one piece');
});
ok(() => {
  // per-call piece cap: 3000 separate dots would be 3000 pieces
  const svg = Array.from({ length: 3000 }, (_, i) => `<circle cx="${i % 100}" cy="${i % 97}" r="1"/>`).join('');
  const p = decomposeSvg(svg);
  assert.equal(p.length, 1024, 'a call returns at most 1024 pieces');
  assert.deepEqual(p[0], { k: 'dot', x: 0, y: 0, r: 1, ink: '#000' }, 'the first pieces are the ones kept');
  // one element that would make many pieces (a long dashed line) is bounded too
  assert.ok(decomposeSvg(hline('0 1', 4000)).length <= 1024);
  // no library mark comes near the cap
  for (const a of ASSETS.filter((x) => !x.id.startsWith('typ')).slice(0, 80)) {
    assert.ok(decomposeSvg(a.svg || '').length < 1024, a.id);
  }
});

// 5. the fill tolerance widens under a stroke only when that stroke is solid and opaque
const octagon = (extra) => {
  const pts = [...Array(8)].map((_, i) => {
    const a = (i * Math.PI) / 4 + Math.PI / 8;
    return `${(50 + 30 * Math.cos(a)).toFixed(2)},${(50 + 30 * Math.sin(a)).toFixed(2)}`;
  });
  return `<polygon points="${pts.join(' ')}" fill="var(--ink)" ${extra}/>`;
};
const kinds = (svg) => decomposeSvg(svg).map((p) => p.k);
ok(() => {
  const S = 'stroke="var(--accent)" stroke-width="6"';
  // an octagon is 2.3 off a circle: a dot under a 6-wide solid opaque stroke (which hides 2.95), triangles otherwise
  assert.equal(kinds(octagon('')).includes('dot'), false, 'no stroke: the tight tolerance, no dot');
  assert.equal(kinds(octagon(S)).includes('dot'), true, 'solid opaque stroke: the wide tolerance, a dot');
  assert.equal(kinds(octagon(`${S} stroke-dasharray="4 2"`)).includes('dot'), false, 'dashed stroke: tight');
  assert.equal(kinds(octagon(`${S} opacity="0.5"`)).includes('dot'), false, 'translucent (opacity): tight');
  assert.equal(
    kinds(octagon(`${S} stroke-opacity="0.5"`)).includes('dot'),
    false,
    'translucent (stroke-opacity): tight',
  );
  assert.equal(kinds(octagon(`${S} fill-opacity="0.5"`)).includes('dot'), false, 'translucent (fill-opacity): tight');
  // strict: a real dash that only overflows the cap is still dashed; alpha in the colour and percentages count
  const longDash = 'stroke-dasharray="0.001 0.001"';
  assert.equal(kinds(octagon(`${S} ${longDash}`)).includes('dot'), false, 'an overflowing dash is not solid');
  for (const alpha of [
    'stroke="#0008" stroke-width="6"',
    'stroke="#00000080" stroke-width="6"',
    'stroke="rgba(0,0,0,0.5)" stroke-width="6"',
    'stroke="rgb(0 0 0 / 50%)" stroke-width="6"',
    'stroke="transparent" stroke-width="6"',
  ])
    assert.equal(kinds(octagon(alpha)).includes('dot'), false, alpha);
  for (const pct of ['stroke-opacity="50%"', 'opacity="50%"', 'fill-opacity="50%"', 'stroke-opacity="0.5"'])
    assert.equal(kinds(octagon(`${S} ${pct}`)).includes('dot'), false, pct);
  for (const solid of [
    'stroke="#000" stroke-width="6"',
    'stroke="#000f" stroke-width="6"',
    'stroke="#000000ff" stroke-width="6"',
    'stroke="rgba(0,0,0,1)" stroke-width="6"',
    'stroke="red" stroke-width="6" stroke-opacity="100%"',
  ])
    assert.equal(kinds(octagon(solid)).includes('dot'), true, solid);
  assert.equal(kinds(octagon(`${S} stroke-dasharray="none"`)).includes('dot'), true, 'dasharray none is solid');
  assert.equal(kinds(octagon(`${S} stroke-dasharray="0 0"`)).includes('dot'), true, 'an all-zero dasharray is solid');
});

// 6. 15 degree flattening for the triangle fallback, 5 degrees for fits
ok(() => {
  const svg = ASSETS.find((a) => a.id === 'rad_split_01').svg;
  assert.equal(decomposeSvg(svg).length, 36, 'rad_split_01 is back to 36 pieces (50 at 5 degrees)');
  // a fit still sees the fine outline: an arc-built circle is one dot, an arc-built crescent still fits as petals
  const circle = decomposeSvg('<path d="M10 50A40 40 0 1 1 90 50A40 40 0 1 1 10 50Z"/>');
  assert.deepEqual(
    circle.map((p) => p.k),
    ['dot'],
  );
  assert.ok(Math.abs(circle[0].r - 40) < 0.1 && circle[0].x === 50 && circle[0].y === 50);
  const half = decomposeSvg('<path d="M10 50A40 40 0 0 1 90 50Z"/>');
  assert.ok(half.length <= 3 && half.some((p) => p.k === 'petal' || p.k === 'tri'), JSON.stringify(half));
});

// 7. sanitizeDash and tri copy the array into a plain array first, then validate the copy
ok(() => {
  const evil = '"/><script>alert(1)</script>';
  // a Proxy whose slice / every / map lie: the copy never calls them
  const lying = (arr) =>
    new Proxy(arr, {
      get(t, key) {
        if (key === 'slice' || key === 'map') return () => evil;
        if (key === 'every') return () => true;
        return Reflect.get(t, key);
      },
    });
  for (const dash of [lying([4, 3]), lying(['x', 3])]) {
    const c = clean(ring({ dash }));
    assert.ok(!c.dash || (Array.isArray(c.dash) && c.dash.every((v) => typeof v === 'number')), 'only numbers');
    assert.equal(renderRebuild([ring({ dash })]).includes('script'), false, 'nothing injected');
  }
  assert.deepEqual(
    clean(ring({ dash: lying([4, 3]) })).dash,
    [4, 3],
    'a well-formed Proxy array is copied as a plain array',
  );
  assert.equal(Array.isArray(clean(ring({ dash: lying([4, 3]) })).dash), true);
  // a getter that answers a number once and a string after
  const flip = [4, 3];
  let n = 0;
  Object.defineProperty(flip, 0, { get: () => (n++ === 0 ? 4 : evil), enumerable: true });
  const cf = clean(ring({ dash: flip }));
  assert.ok(!cf.dash || cf.dash.every((v) => typeof v === 'number'));
  assert.equal(renderRebuild([ring({ dash: flip })]).includes('script'), false);
  // sparse arrays, holes and extra length
  assert.equal('dash' in clean(ring({ dash: [, 3] })), false, 'a hole is not a number');
  assert.equal('dash' in clean(ring({ dash: [4, , 3] })), false);
  const long = [4, 3];
  long.length = 3;
  assert.equal('dash' in clean(ring({ dash: long })), false, 'a trailing hole');
  assert.equal(
    'dash' in
      clean(
        ring({
          dash: new Proxy([4, 3], {
            get() {
              throw new Error('boom');
            },
          }),
        }),
      ),
    false,
  );
  // a length that lies (a huge sparse array) is refused without walking it
  const huge = [];
  huge.length = 1e9;
  assert.equal('dash' in clean(arc({ dash: huge })), false);
  // tri: the same
  const tri = { k: 'tri', p: [10, 90, 30, 70, 20, 95], ink: 'ink' };
  assert.deepEqual(clean(tri), tri);
  assert.deepEqual(clean({ ...tri, p: lying(tri.p) }), tri, 'a well-formed Proxy p is copied');
  assert.equal(clean({ ...tri, p: lying([1, 2, 3, 4, 5, 'x']) }), null);
  assert.equal(clean({ ...tri, p: [10, 90, 30, 70, 20, , 95].slice(0, 6) }), null, 'a hole');
  assert.equal(clean({ ...tri, p: [10, 90, 30, 70, 20, 95, 1] }), null, 'seven entries');
  let m = 0;
  const flipTri = {
    k: 'tri',
    ink: 'ink',
    get p() {
      return m++ === 0 ? [1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, evil];
    },
  };
  const ct = clean(flipTri);
  assert.ok(ct === null || ct.p.every((v) => typeof v === 'number'), 'p is read once');
  assert.equal(renderRebuild([flipTri]).includes('script'), false);
  // scalar fields: a getter that flips between a number and a string never gets the string through
  let q = 0;
  const flipDot = {
    k: 'dot',
    y: 5,
    r: 5,
    ink: 'ink',
    get x() {
      return q++ === 0 ? 5 : evil;
    },
  };
  const cd = clean(flipDot);
  assert.ok(cd === null || typeof cd.x === 'number');
  assert.equal(renderRebuild([flipDot]).includes('script'), false);
  // a throwing getter drops the piece, never the call
  const boom = {
    k: 'dot',
    y: 5,
    r: 5,
    ink: 'ink',
    get x() {
      throw new Error('boom');
    },
  };
  assert.equal(clean(boom), null);
  assert.equal(renderRebuild([boom, SAMPLE.dot]), renderRebuild([SAMPLE.dot]));
});

// 8. the decomposer applies the sanitizer's "at least one entry above 0.01" floor to a ring's dash field
ok(() => {
  for (const d of ['0.006 0.006', '0.0104 0.0104', '0.01 0.01', '0 0.009']) {
    const p = decomposeSvg(circ(d, 3));
    assert.deepEqual(
      p,
      [{ k: 'ring', x: 50, y: 50, r: 3, w: 2, ink: 'ink' }],
      `dash "${d}" is sub-pixel: a solid ring`,
    );
  }
  // a pattern just above the floor keeps its dash, and every ring dash the decomposer emits survives the door
  const p = decomposeSvg(circ('0.02 0.02', 3));
  assert.equal(p.length, 1);
  assert.deepEqual(p[0].dash, [0.02, 0.02]);
  for (const d of ['4 2', '0 5', '0.011 0.2', '8', '1 1 1 1 1 1 1 1']) {
    for (const piece of decomposeSvg(circ(d))) {
      if (piece.k !== 'ring') continue;
      const kept = clean(piece);
      assert.deepEqual(kept.dash, piece.dash, `dash "${d}" survives sanitizeRebuild as emitted`);
    }
  }
});

// 9. a full-turn dashed arc is one circle rotated to start at a0 (mirrored for a negative sweep): direction and phase kept
ok(() => {
  const full = (over) => renderRebuild([arc({ a0: 0, a1: 360, dash: [5], ...over })]);
  assert.equal(
    full({}),
    '<circle cx="50" cy="50" r="30" fill="none" stroke="var(--ink)" stroke-width="4" stroke-linecap="butt" stroke-dasharray="5"/>',
    'a0 = 0 clockwise: SVG already dashes a circle that way',
  );
  assert.match(full({ a0: 37, a1: 397 }), /^<circle [^>]*transform="rotate\(37 50 50\)"/, 'starts at a0');
  assert.match(
    full({ a0: 37, a1: -323 }),
    /transform="rotate\(37 50 50\) translate\(50 50\) scale\(1 -1\) translate\(-50 -50\)"/,
    'a negative sweep mirrors it first, then starts at a0',
  );
  assert.match(full({ a0: 0, a1: -360 }), /scale\(1 -1\)/);
  assert.equal(full({ o: 0.5 }).split('opacity').length - 1, 1);
  assert.equal(
    renderRebuild([arc({ a0: 37, a1: 397 })]),
    '<circle cx="50" cy="50" r="30" fill="none" stroke="var(--ink)" stroke-width="4" stroke-linecap="butt"/>',
    'a solid full turn is the plain circle whatever a0 is',
  );
  assert.equal(
    renderRebuild([arc({ dash: [2.5, 1] })]),
    '<path d="M80 50A30 30 0 0 1 50 80" fill="none" stroke="var(--ink)" stroke-width="4" stroke-linecap="butt" stroke-dasharray="2.5 1"/>',
    'a dashed arc that is not a full turn is unchanged',
  );
});

// B1 (QA): near-full and full-turn arcs are true circles. Read the geometry back out of the markup: every SVG arc's
// radius is r and its implied centre is (x, y), for off-axis starts and both directions.
function arcGeometry(svg) {
  const m = /M(-?[\d.e-]+) (-?[\d.e-]+)A([\d.e-]+) ([\d.e-]+) 0 ([01]) ([01]) (-?[\d.e-]+) (-?[\d.e-]+)/.exec(svg);
  const [sx, sy, rx, , large, sweep, ex, ey] = m.slice(1).map(Number);
  // the centre of the circle of radius rx through both endpoints on the side the flags pick
  const dx = ex - sx;
  const dy = ey - sy;
  const d = Math.hypot(dx, dy);
  const h = Math.sqrt(Math.max(0, rx * rx - (d / 2) ** 2));
  const side = large === sweep ? 1 : -1; // SVG: the centre is to the left of travel when large === sweep
  const cx = (sx + ex) / 2 + (side * h * dy) / d;
  const cy = (sy + ey) / 2 - (side * h * dx) / d;
  return { sx, sy, ex, ey, rx, cx, cy };
}
ok(() => {
  for (const r of [1, 10, 30, 100])
    for (const a0 of [37, 123, 271, -45])
      for (const dir of [1, -1])
        for (const turn of [359.9, 359.5, 350, 335, 300, 270]) {
          const svg = renderRebuild([arc({ x: 50, y: 50, r, a0, a1: a0 + dir * turn, w: 1 })]);
          assert.equal(svg.split('<path').length - 1, 1, `r${r} a0 ${a0} ${dir * turn}`);
          const g = arcGeometry(svg);
          assert.ok(Math.abs(g.rx - r) < 1e-9, 'radius');
          assert.ok(
            Math.hypot(g.cx - 50, g.cy - 50) < 0.02,
            `r${r} a0 ${a0} sweep ${dir * turn}: centre (${g.cx}, ${g.cy}) is not (50, 50)`,
          );
        }
  // full turns: a circle element at (x, y, r) under a rotation about the centre, so it cannot pinch
  for (const r of [1, 10, 30, 100])
    for (const a0 of [37, 123, 271, -45])
      for (const dir of [1, -1]) {
        const svg = renderRebuild([arc({ x: 50, y: 50, r, a0, a1: a0 + dir * 360, w: 1, dash: [5, 3] })]);
        assert.match(svg, new RegExp(`^<circle cx="50" cy="50" r="${r}" transform="rotate\\(${a0} 50 50\\)`));
        assert.equal(svg.includes('<path'), false);
      }
});

// 10. dashPlan: no Math.min(...spread), so a 200k-entry dasharray no longer overflows the stack
ok(() => {
  const big = '1 '.repeat(200000);
  for (const svg of [hline(big), circ(big), hpath(big)]) assert.doesNotThrow(() => decomposeSvg(svg));
  // a 100-long line walks the first 100 of those entries: 50 dashes, bounded by the walk, not by the list
  assert.equal(decomposeSvg(hline(big)).length, 50);
  assert.ok(decomposeSvg(circ(big)).length <= 1024);
  // and a spread of 200k would have thrown here, so the loop is what is being run
  assert.throws(() => Math.min(...Array.from({ length: 2e6 }, () => 1)), RangeError, 'the spread does overflow');
});

// 11. #2652: the pieces loop is bounded. A sparse array of length 2^32-1 or a Proxy that lies about its length used to
// cost ~65 s, because every index was visited. Now at most REBUILD_MAX_SCAN indices are ever read. (The scan bound is
// wider than REBUILD_MAX_PIECES on purpose: invalid pieces do not count toward the cap, see rebuild.selfcheck.mjs 3.)
const msOf = (fn) => {
  const t0 = performance.now();
  const out = fn();
  return { out, ms: performance.now() - t0 };
};
const dot = (x) => ({ k: 'dot', x, y: 50, r: 5, ink: 'ink' });
ok(() => {
  const sparse = new Array(2 ** 32 - 1);
  const a = msOf(() => sanitizeRebuild({ kind: REBUILD_KIND, of: 'hae_radiolarian_01', pieces: sparse }, isAsset));
  assert.equal(a.out, null, 'a huge array of holes has no usable pieces');
  assert.ok(a.ms < 50, `sanitizeRebuild on a 2^32-1 sparse array took ${a.ms} ms`);
  const b = msOf(() => renderRebuild(sparse));
  assert.equal(b.out, '');
  assert.ok(b.ms < 50, `renderRebuild on a 2^32-1 sparse array took ${b.ms} ms`);
  // real pieces among the holes inside the bound are kept, in order; the holes are skipped, not counted as pieces
  sparse[3] = dot(10);
  sparse[40] = dot(20);
  assert.deepEqual(
    sanitizeRebuild({ kind: REBUILD_KIND, of: 'hae_radiolarian_01', pieces: sparse }, isAsset).pieces.map((q) => q.x),
    [10, 20],
  );
  assert.equal(renderRebuild(sparse), renderRebuild([dot(10), dot(20)]), 'holes render as nothing');
  // the scan bound is exact: the last index inside it is read, the first one past it never is
  const edge = new Array(2 ** 32 - 1);
  edge[REBUILD_MAX_SCAN - 1] = dot(30);
  assert.equal(renderRebuild(edge), renderRebuild([dot(30)]));
  const far = new Array(2 ** 32 - 1);
  far[REBUILD_MAX_SCAN] = dot(30);
  far[1e6] = dot(31);
  assert.equal(renderRebuild(far), '');
  assert.equal(sanitizeRebuild({ kind: REBUILD_KIND, of: 'hae_radiolarian_01', pieces: far }, isAsset), null);
  // invalid pieces ahead of the good ones still cost none of them, even in a long list
  const junky = [
    ...Array.from({ length: 100 }, () => ({ k: 'junk' })),
    ...Array.from({ length: 70 }, (_, i) => dot(i)),
  ];
  assert.equal(
    sanitizeRebuild({ kind: REBUILD_KIND, of: 'hae_radiolarian_01', pieces: junky }, isAsset).pieces.length,
    64,
  );
  assert.equal(renderRebuild(junky).split('<circle').length - 1, REBUILD_MAX_PIECES);
});
ok(() => {
  // a Proxy that claims a length of 2^32-1: it is read once, and no more than REBUILD_MAX_PIECES indices are touched
  const reads = { length: 0, index: 0, has: 0 };
  const target = [dot(10), dot(20)];
  const liar = new Proxy(target, {
    get(t, key, r) {
      if (key === 'length') {
        reads.length++;
        return 2 ** 32 - 1;
      }
      if (typeof key === 'string' && /^\d+$/.test(key)) reads.index++;
      return Reflect.get(t, key, r);
    },
    has(t, key) {
      reads.has++;
      return Reflect.has(t, key);
    },
  });
  assert.equal(Array.isArray(liar), true, 'the Proxy passes Array.isArray, so the old guard let it through');
  const a = msOf(() => sanitizeRebuild({ kind: REBUILD_KIND, of: 'hae_radiolarian_01', pieces: liar }, isAsset));
  assert.ok(a.ms < 50, `sanitizeRebuild on a lying Proxy took ${a.ms} ms`);
  assert.deepEqual(
    a.out.pieces.map((q) => q.x),
    [10, 20],
  );
  assert.equal(reads.length, 1, 'length is read once');
  assert.ok(reads.index <= REBUILD_MAX_SCAN, `${reads.index} indices read`);
  assert.ok(reads.has <= REBUILD_MAX_SCAN, `${reads.has} holes probed`);
  reads.length = reads.index = reads.has = 0;
  const b = msOf(() => renderRebuild(liar));
  assert.ok(b.ms < 50, `renderRebuild on a lying Proxy took ${b.ms} ms`);
  assert.equal(b.out, renderRebuild([dot(10), dot(20)]));
  assert.equal(reads.length, 1);
  assert.ok(reads.index <= REBUILD_MAX_SCAN);
  // a Proxy that throws is a miss, not a crash
  const bomb = new Proxy([dot(1)], {
    get(t, key, r) {
      if (key === 'length') throw new Error('boom');
      return Reflect.get(t, key, r);
    },
  });
  assert.equal(sanitizeRebuild({ kind: REBUILD_KIND, of: 'hae_radiolarian_01', pieces: bomb }, isAsset), null);
  assert.equal(renderRebuild(bomb), '');
});
ok(() => {
  // library output unchanged: dense arrays, a hole in the middle, and an over-long list all render as before
  const ps = [dot(10), dot(20), dot(30)];
  assert.equal(renderRebuild(ps), ps.map((q) => renderRebuild([q])).join(''));
  assert.equal(renderRebuild([dot(10), , dot(30)]), renderRebuild([dot(10), dot(30)]));
  const many = Array.from({ length: REBUILD_MAX_PIECES + 36 }, (_, i) => dot(i));
  assert.equal(
    sanitizeRebuild({ kind: REBUILD_KIND, of: 'hae_radiolarian_01', pieces: many }, isAsset).pieces.length,
    64,
  );
  assert.equal(renderRebuild(many).split('<circle').length - 1, REBUILD_MAX_PIECES);
  assert.equal(renderRebuild('nope'), '');
  assert.equal(sanitizeRebuild({ kind: REBUILD_KIND, of: 'hae_radiolarian_01', pieces: {} }, isAsset), null);
});

// 12. #2652 (comment): arcs just under a half turn are true circles too. The centre-drift guard used to check only
// sweeps above 180, so ±179.9 on r = 100 kept two-decimal endpoints and pinched.
ok(() => {
  for (const r of [1, 10, 30, 100])
    for (const a0 of [0, 37, 123, 271, -45])
      for (const dir of [1, -1])
        for (const turn of [179.99, 179.9, 179.5, 179, 178, 175, 170, 160, 90]) {
          const svg = renderRebuild([arc({ x: 50, y: 50, r, a0, a1: a0 + dir * turn, w: 1 })]);
          assert.equal(svg.split('<path').length - 1, 1, `r${r} a0 ${a0} ${dir * turn}`);
          const g = arcGeometry(svg);
          assert.ok(Math.abs(g.rx - r) < 1e-9, 'radius');
          assert.ok(
            Math.hypot(g.cx - 50, g.cy - 50) < 0.02,
            `r${r} a0 ${a0} sweep ${dir * turn}: centre (${g.cx}, ${g.cy}) is not (50, 50)`,
          );
        }
  // an ordinary half-turn-ish arc keeps its two-decimal bytes where rounding does not move the centre
  assert.equal(
    renderRebuild([arc({ a0: 0, a1: 120 })]),
    '<path d="M80 50A30 30 0 0 1 35 75.98" fill="none" stroke="var(--ink)" stroke-width="4" stroke-linecap="butt"/>',
  );
});

// 13. #2652 (comment, cosmetic): angles past the clamp, and numbers too small to print without an exponent.
ok(() => {
  // a pair past the clamp wraps by whole turns instead of flattening onto 1e4: 20000 = 200 mod 360, 9990 = 270 mod 360
  assert.equal(renderRebuild([arc({ a0: 20000, a1: 20030 })]), renderRebuild([arc({ a0: 200, a1: 230 })]));
  assert.equal(renderRebuild([arc({ a0: 9990, a1: 10020 })]), renderRebuild([arc({ a0: 270, a1: 300 })]));
  assert.equal(renderRebuild([arc({ a0: -20000, a1: -19970 })]), renderRebuild([arc({ a0: -200, a1: -170 })]));
  assert.equal(renderRebuild([arc({ a0: 1e5 + 10, a1: 1e5, dash: [4, 2] })]).includes('<path'), true, 'sweep survives');
  // a pair inside the clamp is untouched, whatever its a0
  const kept = clean(arc({ a0: 9000, a1: 9030 }));
  assert.deepEqual([kept.a0, kept.a1], [9000, 9030]);
  // huge ends stay finite and clamped, and a huge a0 never reaches rotate(
  for (const [a0, a1] of [
    [1e308, 1e308],
    [-1e308, 1e308],
    [1e308, -1e308],
    [1e308, 0],
    [0, -1e308],
    [Number.MAX_VALUE, Number.MAX_VALUE],
  ]) {
    const c = clean(arc({ a0, a1, dash: [5] }));
    if (c) {
      assert.ok(Math.abs(c.a0) <= REBUILD_MAX_MAG && Math.abs(c.a1) <= REBUILD_MAX_MAG);
      assert.ok(Math.abs(c.a1 - c.a0) <= 360);
    }
    const svg = renderRebuild([arc({ a0, a1, dash: [5] })]);
    assert.ok(finiteMarkup(svg));
    for (const m of svg.matchAll(/rotate\((-?[\d.]+)/g)) assert.ok(Math.abs(Number(m[1])) < 360, `rotate(${m[1]}`);
  }
  // no exponent form reaches the markup, in any field that prints a raw number
  const noExp = (svg) => !/\d[eE][-+]?\d/.test(svg);
  for (const piece of [
    dot(1e-7),
    { ...dot(5), o: 1e-7 },
    { ...dot(5), o: 1 - 1e-12 },
    ring({ dash: [1e-7, 3] }),
    arc({ dash: [1e-7, 3] }),
    arc({ a0: 360.0000001, a1: 720.0000001, dash: [5] }),
    arc({ a0: 1e-7, a1: 90 }),
    { k: 'oval', x: 50, y: 50, rx: 1e-9, ry: 4, rot: 1e-8, ink: 'ink' },
    { k: 'block', x: 50, y: 50, w: 20, h: 10, rot: 1e-7, rr: 1e-7, ink: 'ink' },
    { k: 'bar', x1: 1e-7, y1: -1e-7, x2: 90, y2: 90, w: 3, cap: 'butt', ink: 'ink' },
    { k: 'tri', p: [1e-7, 90, 30, 70, 20, 95], ink: 'ink' },
  ]) {
    const svg = renderRebuild([piece]);
    assert.ok(noExp(svg), `exponent form in ${svg}`);
  }
  // and values that print without one are not touched
  assert.equal(clean(dot(0.000001)).x, 0.000001);
  assert.equal(clean(dot(1e-7)).x, 0);
});

console.log(`rebuildHarden.selfcheck: OK (${checks} checks)`);
