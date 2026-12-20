// drawLawPlacements.selfcheck.mjs — WEAVE DO1 (#2895): buildPlacements under `drawLaw: 1` (docs/design/weave-spec.md
// §2 D1–D5, §3). Pins, per defect: mirror copies right after their originals (D1, W3); the lead figure after the
// supporting heroes (D2, W2); a leading poem in LEAD and a whispered one in TYPE (D3, casting rule 7); the OVERLAP-off
// small-first sort inside MARKS only (D4); the glass sort inside MARKS only (D5); a plate in LEAD (C-D). And the law's
// two promises: absent / 0 is byte-identical to today, and law 1 only reorders (same items, same fields).
import assert from 'node:assert/strict';
import { buildPlacements } from './buildPlacements.js';
import { castForLayer } from './castLive.js';
import { placePiece } from '../poets/placement.js';
import { GIBSON } from '../poets/gibson.js';
import { fieldDealReport } from '../poets/fieldForm.js';
import { mkRng } from './prng.js';
import { BANDS, bandOf } from './drawBands.mjs';

let n = 0;
const ok = (name) => console.log(`  ok ${++n} — ${name}`);
const W = 1000;
const H = 700;
const SEED = 0x1a4f;
const hex = (i) => i.toString(16).padStart(8, '0');
const POOL = [
  { id: 'a', weight: 'heavy' },
  { id: `user:cn-${hex(1)}`, category: 'construct', weight: 'medium', svg: '' },
  { id: 'b', weight: 'medium' },
  { id: `user:cr-${hex(2)}`, category: 'creature', source: 'wetlab', weight: 'medium', svg: '' },
  { id: `user:cn-${hex(3)}`, category: 'construct', weight: 'medium', svg: '' },
  { id: 'c', weight: 'light' },
];
const MARK_POOL = POOL.filter((a) => !a.category);
const CAPS = { maxCount: 420, maxCountMirrored: 360, maxParticles: 200, allowMirror: true };
const PALETTE = { swatches: ['#111111', '#222222', '#333333', '#444444'] };
const LP = {
  composition: 'default',
  mode: 'grid',
  count: 120,
  scale: [0.4, 0.8],
  rotate: [0, 45],
  alpha: [60, 100],
  jitter: 10,
  density: 100,
  zTiers: 3,
  bleed: false,
  mirror: 'off',
  overlap: true,
  displacement: 0,
  noiseFreq: 0.005,
  noiseSpeed: 0.5,
};
const lcg = (s) => () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
const poem = (over = {}) => {
  if (over.plate) {
    const { form } = fieldDealReport({ poetId: 'greenleaf', pieceId: 'g1', plate: true }, mkRng(42), { aspect: W / H });
    assert.equal(form.plate, true, 'the fixture is a plate');
    return form;
  }
  const p = GIBSON[0];
  const { stamps, layout } = placePiece(p, lcg(1), { aspect: W / H });
  return { poetId: 'gibson', pieceId: p.id, layout, aspect: W / H, stamps, ...over };
};
const lpOf = (layout, form) => ({ ...LP, ...layout, ...(form ? { fieldForm: form } : null) });
const castOf = (layout, form) =>
  castForLayer({
    castOn: true,
    layoutParams: lpOf(layout, form),
    seed: SEED,
    activeAssets: POOL,
    caps: CAPS,
    canvasW: W,
    canvasH: H,
  });
const build = ({ layout = {}, form = null, cast = false, pool = POOL, drawLaw } = {}) =>
  buildPlacements({
    layoutParams: lpOf(layout, form),
    seed: SEED,
    activeAssets: pool,
    palette: PALETTE,
    caps: CAPS,
    canvasW: W,
    canvasH: H,
    cast: cast ? castOf(layout, form) : null,
    ...(drawLaw === undefined ? null : { drawLaw }),
  }).items;

const isPoem = (it) => typeof it.key === 'string' && it.key.startsWith('field-');
const isHero = (it) => it.castSlot !== undefined;
const isCopy = (it) => typeof it.key === 'string' && /-m[xy]{1,2}$/.test(it.key);
const sourceKey = (k) => k.replace(/-m[xy]{1,2}$/, '');
const keysOf = (items) => items.map((it) => it.key);
const sortedJSON = (items) =>
  items
    .map((it) => JSON.stringify(it))
    .sort()
    .join('\n');
// The scenes the matrix walks: every band source (cast figure lead, poem full / whisper / plate), the mirror, OVERLAP
// off, glass. A scene is { name, layout, form, cast }.
const SCENES = [];
for (const mirror of ['off', 'x', 'xy'])
  for (const overlap of [true, false])
    for (const glass of [false, true])
      for (const [reg, form] of [
        ['none', null],
        ['full', () => poem()],
        ['whisper', () => poem({ register: 'whisper' })],
        ['plate', () => poem({ plate: true })],
      ])
        for (const cast of [false, true])
          SCENES.push({
            name: `mirror ${mirror} overlap ${overlap} glass ${glass} poem ${reg} cast ${cast}`,
            layout: { mirror, overlap, glass },
            form,
            cast,
          });
const run = (s, drawLaw) => build({ layout: s.layout, form: s.form ? s.form() : null, cast: s.cast, drawLaw });

// 1 — absent and 0 are today's list, byte for byte, across the whole matrix.
for (const s of SCENES) {
  const ref = JSON.stringify(run(s));
  assert.equal(JSON.stringify(run(s, 0)), ref, `${s.name}: drawLaw 0 differs from absent`);
}
ok(`absent / drawLaw 0 byte-identical across ${SCENES.length} scenes`);

// 2 — law 1 only reorders: the same items with the same fields (a permutation), and it is deterministic.
for (const s of SCENES) {
  const a = run(s, 1);
  assert.equal(sortedJSON(a), sortedJSON(run(s)), `${s.name}: law 1 changed an item, not just the order`);
  assert.equal(JSON.stringify(a), JSON.stringify(run(s, 1)), `${s.name}: law 1 not deterministic`);
}
ok('law 1 is a permutation of today’s items, deterministic');

// 3 — every law-1 list is in band order: FLOOR → MARKS → TYPE → HEROES → LEAD.
const leadsOf = (s) => {
  if (!s.cast) return false;
  const c = castOf(s.layout, s.form ? s.form() : null);
  return !!c.lead && c.heroes.some((h) => h.slot === c.lead && h.kind === 'type');
};
for (const s of SCENES) {
  const form = s.form ? s.form() : null;
  const items = run(s, 1);
  const ctx = { poemLeads: leadsOf(s), isPlate: (it) => !!form?.plate && isPoem(it) };
  const ranks = items.map((it) => BANDS.indexOf(bandOf(it, ctx)));
  for (let i = 1; i < ranks.length; i++)
    assert.ok(
      ranks[i] >= ranks[i - 1],
      `${s.name}: ${items[i].key} (${BANDS[ranks[i]]}) after a ${BANDS[ranks[i - 1]]}`,
    );
}
ok('law 1 lists are in band order across the matrix');

// 4 — D1 (W3): each mirror copy sits right after its original (or after its original's earlier copies); no copy of a
// mark lands after a hero or the type; heroes never copy.
for (const mirror of ['x', 'y', 'xy'])
  for (const overlap of [true, false]) {
    const items = build({ layout: { mirror, overlap }, form: poem({ register: 'whisper' }), cast: true, drawLaw: 1 });
    assert.ok(items.some(isCopy), `mirror ${mirror}: copies present`);
    for (let i = 0; i < items.length; i++) {
      if (!isCopy(items[i])) continue;
      let j = i - 1;
      while (j >= 0 && isCopy(items[j]) && sourceKey(items[j].key) === sourceKey(items[i].key)) j--;
      assert.equal(
        items[j].key,
        sourceKey(items[i].key),
        `mirror ${mirror} overlap ${overlap}: ${items[i].key} not after its original`,
      );
    }
    assert.ok(!items.some((it) => isHero(it) && isCopy(it)), 'heroes never copy');
    const firstHero = items.findIndex(isHero);
    const lastMarkCopy = items.findLastIndex((it) => isCopy(it) && !isPoem(it));
    assert.ok(firstHero > lastMarkCopy, `mirror ${mirror}: a mark's copy after a hero`);
  }
ok('D1 — mirror copies right after their originals, never after heroes or type');

// 5 — D2 (W2): the lead figure paints last; the supporting heroes before it in slot order.
{
  const c = castOf({}, null);
  assert.ok(c.lead && c.heroes.find((h) => h.slot === c.lead).kind !== 'type', 'fixture: a figure leads');
  const items = build({ cast: true, drawLaw: 1 });
  const heroes = items.filter(isHero);
  assert.ok(heroes.length >= 2, 'fixture: supporting heroes');
  assert.equal(items.at(-1).castLead, true, 'the lead figure is the last item');
  const slots = heroes.filter((h) => !h.castLead).map((h) => Number(h.castSlot.slice(1)));
  assert.deepEqual(
    slots,
    [...slots].sort((a, b) => a - b),
    'supporting heroes in slot order',
  );
  // today (law 0) the lead is h0 and paints first among the heroes — the defect this law fixes
  const today = build({ cast: true }).filter(isHero);
  assert.equal(today[0].castLead, true, 'today: the lead is the first hero (D2)');
}
ok('D2 — the lead figure after the supporting heroes');

// 6 — D3 (casting rule 7): a leading poem paints after every hero; a whispered poem paints in TYPE, before the heroes.
{
  const full = build({ form: poem(), cast: true, drawLaw: 1 });
  const lastHero = full.findLastIndex(isHero);
  const firstPoem = full.findIndex(isPoem);
  assert.ok(firstPoem > lastHero && full.slice(firstPoem).every(isPoem), 'a leading poem is the last run');
  const whisper = build({ form: poem({ register: 'whisper' }), cast: true, drawLaw: 1 });
  const wFirstHero = whisper.findIndex(isHero);
  const wLastPoem = whisper.findLastIndex(isPoem);
  assert.ok(wLastPoem >= 0 && wLastPoem < wFirstHero, 'a whispered poem paints before the heroes');
  assert.ok(
    whisper.slice(0, whisper.findIndex(isPoem)).every((it) => !isPoem(it) && !isHero(it)),
    'marks under it',
  );
  // today the leading poem paints before every hero
  const today = build({ form: poem(), cast: true });
  assert.ok(today.findIndex(isPoem) < today.findIndex(isHero), 'today: the leading poem before the heroes (D3)');
}
ok('D3 — a leading poem in LEAD, a whispered poem in TYPE');

// 7 — D4: OVERLAP off sorts small-first inside MARKS only; poem glyphs and heroes keep their places.
{
  const items = build({ layout: { overlap: false }, form: poem({ register: 'whisper' }), cast: true, drawLaw: 1 });
  const marks = items.filter((it) => !isPoem(it) && !isHero(it));
  for (let i = 1; i < marks.length; i++) assert.ok(marks[i].scale >= marks[i - 1].scale, 'marks small-first');
  const lastMark = items.findLastIndex((it) => !isPoem(it) && !isHero(it));
  assert.equal(lastMark, marks.length - 1, 'every mark before the type and the heroes');
  const poemKeys = keysOf(items.filter(isPoem));
  const placed = keysOf(
    build({ layout: { overlap: true }, form: poem({ register: 'whisper' }), cast: true, drawLaw: 1 }).filter(isPoem),
  );
  assert.deepEqual(poemKeys, placed, 'the type keeps its placement order (no size sort)');
  const today = build({ layout: { overlap: false }, form: poem({ register: 'whisper' }), cast: true });
  const firstOther = today.findIndex((it) => isPoem(it) || isHero(it));
  assert.ok(
    today.slice(firstOther).some((it) => !isPoem(it) && !isHero(it)),
    'today: the size sort interleaves (D4)',
  );
}
ok('D4 — the small-first sort inside MARKS only');

// 8 — D5: glass sorts back-to-front inside MARKS only; heroes and poem stay above every mark.
{
  const items = build({ layout: { glass: true }, form: poem({ register: 'whisper' }), cast: true, drawLaw: 1 });
  const marks = items.filter((it) => !isPoem(it) && !isHero(it));
  for (let i = 1; i < marks.length; i++) assert.ok(marks[i].zTier >= marks[i - 1].zTier, 'marks back-to-front by tier');
  assert.ok(new Set(marks.map((m) => m.zTier)).size > 1, 'fixture: several tiers');
  assert.equal(
    items.findLastIndex((it) => !isPoem(it) && !isHero(it)),
    marks.length - 1,
    'marks under type and heroes',
  );
  const today = build({ layout: { glass: true }, form: poem({ register: 'whisper' }), cast: true });
  assert.ok(
    today.findIndex(isHero) < today.findLastIndex((it) => !isPoem(it) && !isHero(it)),
    'today: tier 0 heroes sink (D5)',
  );
}
ok('D5 — the glass sort inside MARKS only');

// 9 — a plate is the lead (C-D): its items paint last, with or without a cast.
for (const cast of [false, true]) {
  const items = build({ form: poem({ plate: true }), cast, drawLaw: 1 });
  const first = items.findIndex(isPoem);
  assert.ok(first > 0 && items.slice(first).every(isPoem), `cast ${cast}: the plate is the last run`);
}
ok('C-D — a plate paints last');

// 10 — a pure-marks scene (no cast, no poem, no mirror) is the same list under both laws, sorts included.
for (const overlap of [true, false])
  for (const glass of [false, true]) {
    const layout = { overlap, glass };
    assert.equal(
      JSON.stringify(build({ layout, pool: MARK_POOL, drawLaw: 1 })),
      JSON.stringify(build({ layout, pool: MARK_POOL })),
      `overlap ${overlap} glass ${glass}: a pure-marks scene moved under law 1`,
    );
  }
ok('pure-marks scenes identical under both laws');

console.log(`drawLawPlacements.selfcheck: OK (${n} checks)`);
