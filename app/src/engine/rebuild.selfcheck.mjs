// node src/engine/rebuild.selfcheck.mjs
// #2629 — B0: the kc-rebuild/1 record, sanitizeRebuild and the kit renderer (pure).
// The expected SVG strings are pinned literally: they are the output of the prototype rebuild() in
// studio/assetRebuild/decompose.mjs (docs/design/stage-reachability-audit-2026-11-30.md, branch
// docs/stage-reachability-audit), run on the same fixed pieces. The prototype is not on main, so it is not imported.
import assert from 'node:assert/strict';
import { REBUILD_KIND, REBUILD_MAX_PIECES, REBUILD_PIECE_KINDS, sanitizeRebuild, renderRebuild } from './rebuild.js';

let checks = 0;
const ok = (fn) => {
  fn();
  checks++;
};

const isAsset = (id) => id === 'hae_radiolarian_01';
const rec = (over = {}) => ({
  kind: REBUILD_KIND,
  of: 'hae_radiolarian_01',
  pieces: [{ k: 'dot', x: 50, y: 50, r: 10, ink: 'ink' }],
  ...over,
});
const dot = (over = {}) => ({ k: 'dot', x: 1, y: 2, r: 3, ink: 'ink', ...over });

// 1. garbage in → null
ok(() => {
  for (const raw of [null, undefined, 42, 'kc-rebuild/1', true, [rec()], {}]) {
    assert.equal(sanitizeRebuild(raw, isAsset), null, `garbage ${JSON.stringify(raw)} → null`);
  }
});
ok(() => assert.equal(sanitizeRebuild(rec({ kind: 'kc-rebuild/2' }), isAsset), null, 'wrong kind → null'));
ok(() => assert.equal(sanitizeRebuild(rec({ kind: 'construct/1' }), isAsset), null, 'other record kind → null'));
ok(() => assert.equal(sanitizeRebuild(rec({ of: 'nope' }), isAsset), null, 'unknown of → null'));
ok(() => assert.equal(sanitizeRebuild(rec({ of: 7 }), isAsset), null, 'non-string of → null'));
ok(() => assert.equal(sanitizeRebuild(rec(), null), null, 'no isAssetId → null'));
ok(() => assert.equal(sanitizeRebuild(rec({ pieces: [] }), isAsset), null, 'zero pieces → null'));
ok(() => assert.equal(sanitizeRebuild(rec({ pieces: 'dot' }), isAsset), null, 'pieces not an array → null'));
ok(() =>
  assert.equal(sanitizeRebuild(rec({ pieces: [{ k: 'star', x: 1 }] }), isAsset), null, 'only unknown kinds → null'),
);
ok(() => assert.equal(sanitizeRebuild(rec({ pieces: [dot({ x: NaN })] }), isAsset), null, 'only NaN pieces → null'));

// 2. a valid record passes through with its own fields
ok(() => {
  const r = sanitizeRebuild(rec({ iou: 0.981 }), isAsset);
  assert.deepEqual(r, {
    kind: REBUILD_KIND,
    of: 'hae_radiolarian_01',
    pieces: [{ k: 'dot', x: 50, y: 50, r: 10, ink: 'ink' }],
    iou: 0.981,
  });
});

// 3. caps: 65 valid pieces → 64, in draw order
ok(() => {
  assert.equal(REBUILD_MAX_PIECES, 64);
  const many = Array.from({ length: 65 }, (_, i) => dot({ x: i }));
  const r = sanitizeRebuild(rec({ pieces: many }), isAsset);
  assert.equal(r.pieces.length, 64);
  assert.equal(r.pieces[63].x, 63, 'the first 64 kept in draw order');
});
ok(() => {
  // invalid pieces do not count toward the cap
  const pieces = [
    ...Array.from({ length: 3 }, () => ({ k: 'junk' })),
    ...Array.from({ length: 64 }, (_, i) => dot({ x: i })),
  ];
  assert.equal(sanitizeRebuild(rec({ pieces }), isAsset).pieces.length, 64);
});

// 4. unknown kinds dropped; prototype-ish keys are not kinds
ok(() => {
  const r = sanitizeRebuild(
    rec({ pieces: [{ k: 'star', x: 1 }, dot(), { k: 'constructor', x: 1 }, { k: '__proto__' }, dot({ x: 9 })] }),
    isAsset,
  );
  assert.deepEqual(
    r.pieces.map((p) => p.k),
    ['dot', 'dot'],
  );
});

// 5. NaN and non-finite numbers dropped; a missing required field drops the piece
ok(() => {
  const r = sanitizeRebuild(
    rec({
      pieces: [
        dot({ x: NaN }),
        dot({ r: Infinity }),
        dot({ y: '3' }),
        { k: 'dot', x: 1, y: 2, ink: 'ink' },
        dot({ x: 5 }),
      ],
    }),
    isAsset,
  );
  assert.equal(r.pieces.length, 1);
  assert.equal(r.pieces[0].x, 5);
});

// 6. ink sanitised
ok(() => {
  const ink = (v) => sanitizeRebuild(rec({ pieces: [dot({ ink: v })] }), isAsset).pieces[0].ink;
  assert.equal(ink('ink'), 'ink');
  assert.equal(ink('accent'), 'accent');
  assert.equal(ink('#abc'), '#abc');
  assert.equal(ink('#A1B2C3D4'), '#A1B2C3D4');
  assert.equal(ink('red'), 'ink');
  assert.equal(ink('#12'), 'ink');
  assert.equal(ink('#123456789'), 'ink');
  assert.equal(ink('#abc" onload="x'), 'ink', 'an injected attribute is never kept');
  assert.equal(ink(undefined), 'ink');
  assert.equal(ink(5), 'ink');
});

// 7. optional o clamped 0–1; cap defaults to butt; iou only when finite 0–1
ok(() => {
  const p = (over) => sanitizeRebuild(rec({ pieces: [dot(over)] }), isAsset).pieces[0];
  assert.equal(p({ o: 2 }).o, 1);
  assert.equal(p({ o: -1 }).o, 0);
  assert.equal(p({ o: 0.25 }).o, 0.25);
  assert.equal(p({}).o, undefined, 'no o when absent');
  assert.equal(p({ o: 'half' }).o, undefined, 'a non-number o is dropped, the piece kept');
  const bar = (cap) =>
    sanitizeRebuild(rec({ pieces: [{ k: 'bar', x1: 0, y1: 0, x2: 1, y2: 1, w: 1, cap, ink: 'ink' }] }), isAsset)
      .pieces[0].cap;
  assert.equal(bar(undefined), 'butt');
  assert.equal(bar('round'), 'round');
  assert.equal(bar('square'), 'square');
  assert.equal(bar('bevel'), 'butt');
  assert.equal(sanitizeRebuild(rec({ iou: 1.5 }), isAsset).iou, undefined);
  assert.equal(sanitizeRebuild(rec({ iou: NaN }), isAsset).iou, undefined);
});

// 8. tri needs six finite numbers
ok(() => {
  const r = sanitizeRebuild(
    rec({
      pieces: [
        { k: 'tri', p: [0, 0, 1, 0, 0, 1], ink: 'accent' },
        { k: 'tri', p: [0, 0, 1], ink: 'ink' },
      ],
    }),
    isAsset,
  );
  assert.equal(r.pieces.length, 1);
  assert.equal(r.pieces[0].k, 'tri');
});

// 9. each kind renders the expected element
const one = (piece) => renderRebuild([piece]);
ok(() =>
  assert.equal(one({ k: 'dot', x: 1, y: 2, r: 3, ink: 'ink' }), '<circle cx="1" cy="2" r="3" fill="var(--ink)"/>'),
);
ok(() =>
  assert.equal(
    one({ k: 'ring', x: 1, y: 2, r: 3, w: 0.5, ink: 'accent' }),
    '<circle cx="1" cy="2" r="3" fill="none" stroke="var(--accent)" stroke-width="0.5"/>',
  ),
);
ok(() =>
  assert.equal(
    one({ k: 'oval', x: 1, y: 2, rx: 3, ry: 4, rot: 5, ink: 'ink' }),
    '<ellipse cx="1" cy="2" rx="3" ry="4" transform="rotate(5 1 2)" fill="var(--ink)"/>',
  ),
);
ok(() =>
  assert.equal(
    one({ k: 'ovalRing', x: 1, y: 2, rx: 3, ry: 4, rot: 5, w: 1, ink: '#fff' }),
    '<ellipse cx="1" cy="2" rx="3" ry="4" transform="rotate(5 1 2)" fill="none" stroke="#fff" stroke-width="1"/>',
  ),
);
ok(() =>
  assert.equal(
    one({ k: 'block', x: 10, y: 10, w: 4, h: 6, rot: 0, ink: 'ink' }),
    '<rect x="8" y="7" width="4" height="6" transform="rotate(0 10 10)" fill="var(--ink)"/>',
  ),
);
ok(() =>
  assert.equal(
    one({ k: 'block', x: 10, y: 10, w: 4, h: 6, rot: 0, rr: 1, ink: 'ink' }),
    '<rect x="8" y="7" width="4" height="6" rx="1" transform="rotate(0 10 10)" fill="var(--ink)"/>',
  ),
);
ok(() =>
  assert.equal(
    one({ k: 'frame', x: 10, y: 10, w: 4, h: 6, rot: 0, sw: 1, ink: 'ink' }),
    '<rect x="8" y="7" width="4" height="6" transform="rotate(0 10 10)" fill="none" stroke="var(--ink)" stroke-width="1"/>',
  ),
);
ok(() =>
  assert.equal(
    one({ k: 'bar', x1: 0, y1: 1, x2: 2, y2: 3, w: 4, cap: 'round', ink: 'ink' }),
    '<line x1="0" y1="1" x2="2" y2="3" stroke="var(--ink)" stroke-width="4" stroke-linecap="round"/>',
  ),
);
ok(() =>
  assert.equal(
    one({ k: 'tri', p: [0, 0, 10, 0, 0, 10], ink: 'accent' }),
    '<path d="M0 0L10 0L0 10Z" fill="var(--accent)" stroke="var(--accent)" stroke-width="0.35" stroke-linejoin="round"/>',
  ),
);
ok(() =>
  assert.equal(
    one({ k: 'dot', x: 1, y: 2, r: 3, ink: 'ink', o: 0.5 }),
    '<circle cx="1" cy="2" r="3" fill="var(--ink)" opacity="0.5"/>',
  ),
);
// B2 (#2631) appended petal and arc; the original eight keep their order. The new kinds are tested in rebuildKit.selfcheck.mjs.
ok(() =>
  assert.deepEqual(REBUILD_PIECE_KINDS, [
    'dot',
    'ring',
    'oval',
    'ovalRing',
    'block',
    'frame',
    'bar',
    'tri',
    'petal',
    'arc',
  ]),
);

// 10. renderRebuild drops garbage and cannot inject markup
ok(() => {
  assert.equal(renderRebuild(null), '');
  assert.equal(renderRebuild([{ k: 'star' }, dot({ x: NaN }), null]), '');
  assert.equal(renderRebuild([dot({ ink: '"/><script>' })]), '<circle cx="1" cy="2" r="3" fill="var(--ink)"/>');
});

// 11. prototype parity: the fixed eight-kind set renders exactly as the prototype rebuild() does
ok(() => {
  const fixed = [
    { k: 'dot', x: 50, y: 50, r: 12.345, ink: 'ink' },
    { k: 'ring', x: 20.5, y: 30, r: 8, w: 2.25, ink: 'accent' },
    { k: 'oval', x: 70, y: 40.123, rx: 9, ry: 4.5, rot: 30, ink: 'ink', o: 0.5 },
    { k: 'ovalRing', x: 33.333, y: 66.666, rx: 10, ry: 5, rot: -15, w: 1.5, ink: '#abc' },
    { k: 'block', x: 40, y: 40, w: 20, h: 10, rot: 45, rr: 2, ink: 'accent' },
    { k: 'frame', x: 60, y: 60, w: 16, h: 8, rot: 0, sw: 1, ink: 'ink' },
    { k: 'bar', x1: 5, y1: 5, x2: 95, y2: 95.5, w: 3, cap: 'round', ink: 'ink' },
    { k: 'tri', p: [10, 90, 30, 70.25, 20, 95], ink: 'accent' },
  ];
  assert.equal(
    renderRebuild(fixed),
    '<circle cx="50" cy="50" r="12.345" fill="var(--ink)"/>' +
      '<circle cx="20.5" cy="30" r="8" fill="none" stroke="var(--accent)" stroke-width="2.25"/>' +
      '<ellipse cx="70" cy="40.123" rx="9" ry="4.5" transform="rotate(30 70 40.123)" fill="var(--ink)" opacity="0.5"/>' +
      '<ellipse cx="33.333" cy="66.666" rx="10" ry="5" transform="rotate(-15 33.333 66.666)" fill="none" stroke="#abc" stroke-width="1.5"/>' +
      '<rect x="30" y="35" width="20" height="10" rx="2" transform="rotate(45 40 40)" fill="var(--accent)"/>' +
      '<rect x="52" y="56" width="16" height="8" transform="rotate(0 60 60)" fill="none" stroke="var(--ink)" stroke-width="1"/>' +
      '<line x1="5" y1="5" x2="95" y2="95.5" stroke="var(--ink)" stroke-width="3" stroke-linecap="round"/>' +
      '<path d="M10 90L30 70.25L20 95Z" fill="var(--accent)" stroke="var(--accent)" stroke-width="0.35" stroke-linejoin="round"/>',
  );
});

// 12. a hand-written rebuild of a simple asset (the prototype's decompose() of a circle, a rect and a line) renders identically
ok(() => {
  const pieces = [
    { k: 'dot', x: 30, y: 30, r: 10, ink: '#000' },
    { k: 'block', x: 60, y: 55, w: 20, h: 10, rot: 0, ink: '#000' },
    { k: 'bar', x1: 0, y1: 90, x2: 100, y2: 90, w: 4, cap: 'round', ink: '#000' },
  ];
  assert.equal(
    renderRebuild(sanitizeRebuild(rec({ pieces }), isAsset).pieces),
    '<circle cx="30" cy="30" r="10" fill="#000"/><rect x="50" y="50" width="20" height="10" transform="rotate(0 60 55)" fill="#000"/><line x1="0" y1="90" x2="100" y2="90" stroke="#000" stroke-width="4" stroke-linecap="round"/>',
  );
});

console.log(`rebuild.selfcheck: OK (${checks} checks)`);
