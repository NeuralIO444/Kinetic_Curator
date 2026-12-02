// castStage.selfcheck.mjs — Casting C2 (#2597; spec docs/design/casting-spec.md §3): the casting step. One check per
// behaviour: determinism, zones never overlap, heroes stay on canvas, GRID heroes on grid points, count 0 → empty,
// the 12 cap, the poem leads (a whisper never does), locks hold across a reseed, the symmetry lead on the axis —
// plus the footprint measure and the seed stream it draws on.
import assert from 'node:assert/strict';
import { castStage, footprintUnits, heroFootprintPx, CAST_CHANNEL } from './castStage.js';
import { CAST_MAX, CAST_COUNT_DEFAULT, CAST_SUPPORT_STEP } from './cast.js';
import { HERO_CREATURE_SCALE } from './creatureRig.js';
import { computeGeometrySoA } from './placement.js';
import { STRING_CHANNEL_GROUPS } from './kernel/rng.js';
import { placePiece } from '../poets/placement.js';
import { GIBSON } from '../poets/gibson.js';

let n = 0;
const ok = (name) => console.log(`  ok ${++n} — ${name}`);
const W = 1000;
const H = 700;
const EPS = 0.01; // the record rounds to 3 decimals
const hex = (i) => i.toString(16).padStart(8, '0');
const construct = (i, over = {}) => ({
  id: `user:cn-${hex(i)}`,
  category: 'construct',
  weight: 'medium',
  svg: '',
  ...over,
});
const creature = (i, over = {}) => ({
  id: `user:cr-${hex(i)}`,
  category: 'creature',
  source: 'wetlab',
  weight: 'medium',
  svg: '',
  ...over,
});
const mark = (i) => ({ id: `mark-${i}`, weight: 'heavy', svg: '' });
const POOL = [mark(1), construct(1), creature(2), mark(2), construct(3), creature(4), construct(5), mark(3)];
const grid = (seed = 7, count = 80, w = W, h = H) =>
  computeGeometrySoA({
    mode: 'grid',
    count,
    seed,
    jitter: 0,
    density: 100,
    zTiers: 1,
    bleed: false,
    canvasW: w,
    canvasH: h,
  });
const lcg = (s) => () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
const poemOf = (over = {}) => {
  const p = GIBSON[0];
  const { stamps, layout } = placePiece(p, lcg(1), { aspect: W / H });
  return { poetId: 'gibson', pieceId: p.id, layout, aspect: W / H, stamps, ...over };
};
const base = (over = {}) => ({
  points: grid(),
  pool: POOL,
  count: 3,
  room: 0.35,
  scaleRange: [0.4, 0.9],
  seed: 7,
  canvasW: W,
  canvasH: H,
  ...over,
});
const footOf = (cast, h) =>
  heroFootprintPx(
    POOL.find((a) => a.id === h.assetId),
    h.scale,
  );

// 0 — the footprint measure and the stream
{
  assert.equal(footprintUnits(construct(9)), 50 * Math.SQRT2, 'a bare tile covers its whole box');
  const wide = construct(9, { svg: '<g transform="translate(80 40) rotate(0) scale(0.5)"><path d=""/></g>' });
  assert.ok(
    Math.abs(footprintUnits(wide) - Math.hypot(80, 40)) < 1e-9,
    'a construct part overhanging the box widens it',
  );
  const far = construct(9, { svg: '<g transform="translate(400 400) rotate(0) scale(1)"></g>' });
  assert.equal(footprintUnits(far), 100 * Math.SQRT2, 'ink past the atlas cell is never drawn: clamped to it');
  const rigged = creature(9, { rig: { bones: [{ id: 'a', parent: null, x: 50, y: 50, angle: 0, len: 90 }] } });
  assert.ok(Math.abs(footprintUnits(rigged) - 90) < 1e-9, 'a creature limb reaching past the box widens it');
  assert.ok(
    Math.abs(heroFootprintPx(creature(9), 1) - 50 * Math.SQRT2 * HERO_CREATURE_SCALE) < 1e-9,
    'creature × hero',
  );
  assert.equal(STRING_CHANNEL_GROUPS[CAST_CHANNEL], 'asset', 'the pick rides the ASSET stream');
  ok('footprint: box, construct parts (cell-clamped), creature bones; creatures × HERO_CREATURE_SCALE; asset stream');
}

// 1 — determinism
{
  const a = castStage(base());
  const b = castStage(base({ points: grid(), pool: [...POOL] }));
  assert.deepEqual(a, b);
  assert.equal(a.heroes.length, 3);
  assert.deepEqual(castStage(base({ count: undefined })).heroes.length, CAST_COUNT_DEFAULT, 'absent count → default');
  const seeds = new Set();
  for (let s = 1; s <= 12; s++)
    seeds.add(
      castStage(base({ seed: s }))
        .heroes.map((h) => h.assetId)
        .join(),
    );
  assert.ok(seeds.size > 1, 'the seed recasts who');
  const off = castStage(base({ seedOffsets: { asset: 99 } }));
  const colourOnly = castStage(base({ seedOffsets: { color: 99 } }));
  assert.deepEqual(colourOnly, a, 're-rolling colour never recasts');
  assert.ok(off, 're-rolling asset is a valid cast');
  ok('determinism: same inputs → same cast; the seed recasts; a colour re-roll never does');
}

// Fixtures for the geometric laws: seeds × counts × rooms, with and without a poem.
const casts = [];
for (let s = 1; s <= 10; s++)
  for (const count of [1, 3, 6, 12])
    for (const room of [0, 0.35, 1]) {
      casts.push(castStage(base({ seed: s, count, room, points: grid(s, 120) })));
      casts.push(castStage(base({ seed: s, count, room, points: grid(s, 120), poem: poemOf() })));
    }

// 2 — no two zones overlap
{
  for (const c of casts) {
    assert.equal(c.zones.length, c.heroes.length, 'one zone per hero');
    for (let i = 0; i < c.zones.length; i++)
      for (let j = i + 1; j < c.zones.length; j++) {
        const a = c.zones[i];
        const b = c.zones[j];
        assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= a.r + b.r - EPS, `zones ${i}/${j} overlap`);
      }
  }
  ok('no two zones overlap (10 seeds × 4 counts × 3 rooms, with and without a poem)');
}

// 3 — heroes stay on canvas
{
  let seen = 0;
  for (const c of casts)
    for (const h of c.heroes) {
      if (h.kind === 'type') continue;
      const f = footOf(c, h);
      assert.ok(h.x - f >= -EPS && h.x + f <= W + EPS && h.y - f >= -EPS && h.y + f <= H + EPS, 'footprint on canvas');
      seen++;
    }
  assert.ok(seen > 100);
  ok('every hero footprint stays on canvas');
}

// 4 — GRID heroes land on grid points
{
  for (let s = 1; s <= 6; s++) {
    const soa = grid(s, 120);
    const pts = new Set(Array.from({ length: soa.n }, (_, i) => `${soa.x[i].toFixed(3)},${soa.y[i].toFixed(3)}`));
    const c = castStage(base({ seed: s, count: 5, points: soa }));
    assert.ok(c.heroes.length > 0);
    for (const h of c.heroes) assert.ok(pts.has(`${h.x.toFixed(3)},${h.y.toFixed(3)}`), `${h.slot} on a grid point`);
  }
  ok('with a GRID layout, heroes stand on grid points');
}

// 5 — count 0 → empty
{
  const empty = { v: 1, lead: null, heroes: [], zones: [] };
  assert.deepEqual(castStage(base({ count: 0 })), empty);
  assert.deepEqual(castStage(base({ count: 0, poem: poemOf() })), empty, 'even with a poem armed');
  assert.deepEqual(castStage(base({ count: -4 })), empty);
  assert.deepEqual(castStage(base({ pool: [mark(1), mark(2)] })), empty, 'no hero in the pool → nobody cast');
  ok('count 0 (or no hero in the pool) → an empty cast');
}

// 6 — the 12 cap
{
  const big = Array.from({ length: 30 }, (_, i) => construct(100 + i));
  const pts = grid(3, 900, 4000, 3000);
  const c = castStage(
    base({ pool: big, count: 40, points: pts, canvasW: 4000, canvasH: 3000, scaleRange: [0.2, 0.6] }),
  );
  assert.equal(c.heroes.length, CAST_MAX);
  assert.deepEqual(
    c.heroes.map((h) => h.slot),
    Array.from({ length: CAST_MAX }, (_, i) => `h${i}`),
  );
  assert.equal(new Set(c.heroes.map((h) => h.assetId)).size, CAST_MAX, 'no asset cast twice');
  const withPoem = castStage(base({ pool: big, count: 40, points: pts, canvasW: 4000, canvasH: 3000, poem: poemOf() }));
  assert.ok(withPoem.heroes.length <= CAST_MAX, 'the poem counts against the 12');
  ok('count clamps to CAST_MAX = 12 (the poem counts against it), no repeats');
}

// 7 — the poem leads; a whisper never does
{
  const c = castStage(base({ poem: poemOf() }));
  assert.equal(c.lead, 'h0');
  assert.equal(c.heroes[0].kind, 'type');
  assert.equal(c.heroes.length, 3, 'the poem counts against the hero count');
  assert.equal(c.heroes[0].scale, 0.9, 'the lead takes the top of the scale range');
  for (const h of c.heroes.slice(1)) assert.ok(Math.abs(h.scale - CAST_SUPPORT_STEP * 0.9) < EPS, 'objects step down');
  const w = castStage(base({ poem: poemOf({ register: 'whisper' }) }));
  const lead = w.heroes.find((h) => h.slot === w.lead);
  assert.ok(lead && lead.kind !== 'type', 'a whispered poem never leads');
  assert.ok(
    w.heroes.some((h) => h.kind === 'type'),
    'a whispered poem is still a hero (its room stands)',
  );
  const solo = castStage(base({ count: 1, poem: poemOf({ register: 'whisper' }) }));
  assert.equal(solo.lead, null, 'a whisper alone leads nobody');
  const noPoem = castStage(base());
  assert.equal(noPoem.heroes[0].slot, noPoem.lead);
  assert.equal(noPoem.heroes[0].scale, 0.9);
  ok('an armed poem is h0 and the lead; supporting heroes step down; a whisper never leads');
}

// 8 — locks hold across a reseed
{
  const first = castStage(base({ seed: 11, count: 4 }));
  const locked = first.heroes.filter((h) => h.slot === 'h0' || h.slot === 'h2');
  for (let s = 12; s <= 20; s++) {
    const re = castStage(base({ seed: s, count: 4, locks: locked, points: grid(s, 120) }));
    for (const l of locked) {
      const h = re.heroes.find((x) => x.slot === l.slot);
      assert.ok(h, `${l.slot} still stands`);
      assert.deepEqual([h.assetId, h.x, h.y], [l.assetId, l.x, l.y], `${l.slot} keeps asset and spot`);
    }
    assert.equal(new Set(re.heroes.map((h) => h.assetId)).size, re.heroes.length, 'a locked asset is not cast twice');
  }
  const gone = castStage(base({ seed: 12, locks: [{ ...locked[0], assetId: 'user:cn-deadbeef' }] }));
  assert.ok(!gone.heroes.some((h) => h.assetId === 'user:cn-deadbeef'), 'a lock on an asset gone from the pool drops');
  ok('locks keep slot, asset and spot across reseeds');
}

// 9 — symmetry: the single lead stands nearest the axis / centre
{
  for (let s = 1; s <= 6; s++) {
    const soa = grid(s, 120);
    for (const [sym, dist] of [
      ['x', (p) => Math.abs(p.x - W / 2)],
      ['y', (p) => Math.abs(p.y - H / 2)],
      ['xy', (p) => Math.hypot(p.x - W / 2, p.y - H / 2)],
    ]) {
      const c = castStage(base({ seed: s, points: soa, symmetry: sym }));
      const lead = c.heroes.find((h) => h.slot === c.lead);
      const f = footOf(c, lead);
      let best = Infinity;
      for (let i = 0; i < soa.n; i++) {
        const p = { x: soa.x[i], y: soa.y[i] };
        if (Math.min(p.x, W - p.x, p.y, H - p.y) >= f) best = Math.min(best, dist(p));
      }
      assert.ok(Math.abs(dist(lead) - best) < EPS, `seed ${s} ${sym}: the lead is nearest the axis`);
    }
  }
  ok('under symmetry the lead takes the clear point nearest the axis / centre');
}

console.log(`castStage.selfcheck: ${n} ok`);
