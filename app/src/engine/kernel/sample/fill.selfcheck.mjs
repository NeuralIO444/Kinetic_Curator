// node src/engine/kernel/sample/fill.selfcheck.mjs
// The FILL layout (#2980): marks fill the outline of a shape, the player's own marks first.
import assert from 'node:assert/strict';
import { fill, fillPlan, fillScale, insideShape, EDGE_EVERY, FILL_SPAN } from './fill.js';
import { FILL_MAX_POINTS, fillChoices, outlineOf, outlinePaths, pickFillOutline } from '../../fillShape.mjs';
import { svgOutlines } from '../../rebuildDecompose.js';
import { buildPlacements } from '../../buildPlacements.js';
import { castForLayer } from '../../castLive.js';
import { ASSETS } from '../../../data/assets/index.js';
import { PALETTES } from '../../../data/palettes.js';
import {
  DEFAULT_LAYOUT_PARAMS,
  dropAbsentStamps,
  normalizeLayoutParams,
  validateLayoutParams,
} from '../../../data/layout-modes.js';
import { getQualityCaps } from '../../../data/quality.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const byId = (id) => ASSETS.find((a) => a.id === id);
const LETTER = {
  id: 'user:letter',
  source: 'ingest',
  svg: '<path fill="var(--ink)" fill-rule="evenodd" d="M38 5 L62 5 L95 95 L74 95 L68 76 L32 76 L26 95 L5 95 Z M50 28 L62 60 L38 60 Z"/>',
};
const [W, H] = [1600, 1131];
const base = { w: W, h: H, seed: 7, count: 240, seedOffsets: null };
/** A stage point in the shape's own units. */
const back = (o, p) => {
  const k = Math.min((FILL_SPAN * H) / o.h, (FILL_SPAN * W) / o.w);
  return [(p.x - (W - o.w * k) / 2) / k + o.x, (p.y - (H - o.h * k) / 2) / k + o.y];
};

ok('outlines: paths with holes, circles, polygons and groups are read; a line has no inside', () => {
  const o = outlineOf(LETTER);
  assert.ok(insideShape(o.parts, 50, 70), 'the bar of the A');
  assert.ok(!insideShape(o.parts, 50, 50), 'its hole stays empty');
  assert.ok(!insideShape(o.parts, 50, 90), 'between its feet');
  assert.equal(outlineOf(LETTER), o, 'one object for one mark, so a held layout stays held');
  const moved = outlineOf({ id: 'g', svg: '<g transform="translate(10 0)"><circle cx="40" cy="50" r="30"/></g>' });
  assert.ok(Math.abs(moved.x - 20) < 0.5 && Math.abs(moved.w - 60) < 0.5);
  assert.equal(outlineOf({ id: 'l', svg: '<path d="M10 10 L90 90" stroke="var(--ink)" fill="none"/>' }), null);
  assert.ok(
    outlineOf({ id: 'r', svg: '<circle cx="50" cy="50" r="40" fill="none" stroke="var(--ink)"/>' }),
    'a ring is filled',
  );
  const orbit = outlineOf({
    id: 'o',
    svg: '<circle cx="50" cy="50" r="40" fill="none" stroke="var(--ink)"/><circle cx="50" cy="50" r="6" fill="var(--ink)"/>',
  });
  assert.ok(Math.abs(orbit.w - 80) < 0.5, 'a ring round a dot fills the ring');
  assert.equal(outlinePaths(o).length, 1);
  assert.match(outlinePaths(o)[0].d, /^M38\.0 5\.0L.*Z.*Z$/);
  assert.deepEqual(outlinePaths(null), []);
  for (const junk of [null, {}, { svg: '' }, { svg: '<path d="M"/>' }, { svg: '<circle r="1e999"/>' }])
    assert.equal(outlineOf(junk), null);
  assert.deepEqual(svgOutlines(undefined), []);
  assert.ok(
    outlineOf({ id: 'z', svg: '<path fill="#000" d="M10 10L90 10L90 90z100"/>' }),
    'a number after a Z is skipped, not read for ever',
  );
  const fine = (k) =>
    `M${Array.from({ length: k }, (_, i) => [50 + 40 * Math.cos((i * 6.2832) / k), 50 + 40 * Math.sin((i * 6.2832) / k)].map((v) => v.toFixed(3)).join(' ')).join('L')}Z`;
  const dots = Array.from({ length: 600 }, (_, i) => `<circle cx="${30 + (i % 40)}" cy="${30 + (i % 37)}" r="25"/>`);
  for (const svg of [`<path fill="#000" d="${fine(4000)}"/>`, dots.join('')]) {
    const f = outlineOf({ id: 'f', svg });
    const points = f.parts.flatMap((p) => p.rings.flat()).length;
    assert.ok(points > 60 && points <= FILL_MAX_POINTS, `${points} points kept`);
    assert.ok(insideShape(f.parts, 50, 50));
  }
  const hair = '<path fill-rule="evenodd" d="M0 0H100V100H0ZM0.3 0.3H99.7V99.7H0.3Z"/>';
  assert.equal(outlineOf({ id: 'h', svg: hair }), null, 'a hairline ring has no room for marks');
});
ok('every inner mark is inside the shape, every third walks its edge, all of them on the stage', () => {
  for (const a of [LETTER, byId('geo_star5_01'), byId('geo_star4_01'), byId('org_petal_02'), byId('org_blob_01')]) {
    const o = outlineOf(a);
    for (const count of [12, 60, 240, 800]) {
      const ctx = { ...base, count, fillShape: o };
      const seen = new Set();
      for (let i = 0; i < count; i++) {
        const p = fill({ ...ctx, i });
        assert.ok(p.x >= 0 && p.x <= W && p.y >= 0 && p.y <= H, `${a.id} ${count} ${i}`);
        seen.add(`${p.x.toFixed(2)},${p.y.toFixed(2)}`);
        if (i % EDGE_EVERY === 0) assert.ok(p.rot01 >= 0 && p.rot01 <= 1);
        else assert.ok(insideShape(o.parts, ...back(o, p)), `${a.id} ${count} ${i} is inside`);
      }
      assert.ok(seen.size > count * 0.97, `${a.id} ${count}: ${seen.size} places of ${count}`);
    }
  }
});
ok('seeded: the same stage twice, another scatter for another seed or a pressed tile, and marks drawn to fit', () => {
  const ctx = { ...base, fillShape: outlineOf(LETTER), i: 4 };
  assert.deepEqual(fill(ctx), fill({ ...ctx }));
  assert.notDeepEqual(fill(ctx), fill({ ...ctx, seed: 8 }));
  assert.notDeepEqual(fill(ctx), fill({ ...ctx, seedOffsets: { spatial: 3 } }));
  assert.ok(fillScale(ctx, [0.4, 1.6]) < 1);
  assert.ok(fillScale({ ...ctx, count: 600 }, [0.4, 1.6]) < fillScale(ctx, [0.4, 1.6]), 'more marks, smaller marks');
  assert.equal(fillScale({ ...ctx, count: 6 }, [0.1, 0.2]), 1, 'never drawn larger than they are');
  assert.ok(fillPlan({ ...base, fillShape: null }).inner.length > 100, 'no shape: a circle');
});
ok('which shape: the chosen mark, else the newest upload even when it is switched off, else one of the pool', () => {
  const other = { ...LETTER, id: 'user:other', svg: '<rect x="10" y="10" width="80" height="80" fill="var(--ink)"/>' };
  const lab = { ...other, id: 'user:lab', source: 'wetlab' };
  const pool = [byId('geo_star4_01'), byId('geo_star5_01')];
  const pick = (o) => pickFillOutline({ pool, seed: 3, ...o });
  const construct = { ...lab, id: 'user:cn-1', source: 'construct' };
  assert.equal(pick({ uploaded: [LETTER, other, lab, construct] }), outlineOf(other), 'one the player brought in');
  assert.equal(pick({ uploaded: [LETTER, other], chosen: 'user:letter' }), outlineOf(LETTER));
  assert.equal(pick({ uploaded: [], chosen: 'geo_star5_01' }), outlineOf(pool[1]));
  assert.equal(
    pick({ uploaded: [LETTER], library: [byId('org_petal_02')], chosen: 'org_petal_02' }),
    outlineOf(byId('org_petal_02')),
    'switched off, still the shape',
  );
  assert.ok(pool.map(outlineOf).includes(pick({ uploaded: [], chosen: 'gone' })), 'a mark that is gone falls back');
  assert.equal(pick({ pool: [], uploaded: null }), null);
  assert.deepEqual(
    fillChoices([LETTER, other, lab], pool).map((a) => a.id),
    ['user:other', 'user:letter', 'geo_star4_01', 'geo_star5_01'],
  );
});
ok('a big pool: the pick stops at the first mark that will do, and the picker reads only what it shows', () => {
  let read = 0;
  const big = Array.from({ length: 3000 }, (_, i) => ({
    id: `big_${i}`,
    get svg() {
      read++;
      return `<circle cx="50" cy="50" r="${20 + i / 100}"/>`;
    },
  }));
  for (let i = 0; i < 50; i++) assert.ok(pickFillOutline({ pool: big, seed: 9 }));
  assert.ok(read <= 100, `${read} reads for 50 frames`);
  read = 0;
  assert.equal(fillChoices([], big, 23).length, 23);
  assert.ok(read <= 46, `${read} reads for 23 cells`);
});
ok('on the stage: the marks sit in the shape at a size that fits, and no other layout changes', () => {
  const run = (over, uploads = [LETTER], cache = undefined) =>
    buildPlacements({
      layoutParams: { ...DEFAULT_LAYOUT_PARAMS, mode: 'fill', count: 120, density: 100, mirror: 'off', ...over },
      seed: 7,
      activeAssets: [byId('dot_sm_01') || ASSETS[0], byId('geo_star5_01')],
      uploads,
      palette: PALETTES[0],
      caps: getQualityCaps('high'),
      canvasW: W,
      canvasH: H,
      cache,
    }).items;
  const items = run({});
  assert.equal(items.length, 120);
  const o = outlineOf(LETTER);
  const inside = items.filter((p) => insideShape(o.parts, ...back(o, p))).length;
  assert.ok(inside >= 80, `${inside} of 120 inside the letter`);
  const widest = (list) => Math.max(...list.map((i) => Math.abs(i.scale ?? i.scaleX ?? i.sx)));
  assert.ok(widest(items) < 0.8 * widest(run({ mode: 'poisson' })), `${widest(items)}`);
  assert.notDeepEqual(
    run({ fillShape: 'geo_star5_01' }).map((i) => i.x),
    items.map((i) => i.x),
  );
  const cache = {};
  run({}, [LETTER], cache);
  const after = run({ fillShape: 'geo_star5_01' }, [LETTER], cache);
  assert.deepEqual(
    after.map((i) => i.x),
    run({ fillShape: 'geo_star5_01' }).map((i) => i.x),
    'a new shape is not served from the held layout',
  );
  assert.deepEqual(run({ mode: 'poisson' }), run({ mode: 'poisson' }, null));
});
ok('the setting: a mark id is kept, junk is dropped, and a scene without one goes back to the newest', () => {
  assert.equal(normalizeLayoutParams({ mode: 'fill', fillShape: 'user:letter' }).fillShape, 'user:letter');
  assert.equal(normalizeLayoutParams({ mode: 'fill' }).mode, 'fill');
  for (const junk of ['<svg>', 7, '', null, {}, 'a'.repeat(200)])
    assert.ok(!('fillShape' in normalizeLayoutParams({ fillShape: junk })), String(junk));
  assert.ok(!validateLayoutParams({ ...DEFAULT_LAYOUT_PARAMS, fillShape: 'user:letter' }).rejected.length);
  assert.ok(!('fillShape' in dropAbsentStamps({ fillShape: 'user:letter' }, {})));
  assert.equal(castForLayer({ castOn: false, layoutParams: { mode: 'fill' }, activeAssets: [] }), null);
});
console.log(`fill.selfcheck: ${n} checks passed`);
