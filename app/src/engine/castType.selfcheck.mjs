// castType.selfcheck.mjs — Casting C5 (#2600; spec docs/design/casting-spec.md rules 7–8): type as a hero, end to end —
// castLive → castStage → buildPlacements. An armed poem is the hero h0 and the lead (a whisper never leads); its zone
// keeps ordinary marks out in EVERY register; the plate's own dimming stands on top, unchanged; CAST off is today's
// poem path byte for byte.
import assert from 'node:assert/strict';
import { buildPlacements, fieldRoomZonePx } from './buildPlacements.js';
import { castForLayer } from './castLive.js';
import { CAST_MAX, heroRoleOf } from './cast.js';
import { placePiece } from '../poets/placement.js';
import { GIBSON } from '../poets/gibson.js';
import { fieldDealReport } from '../poets/fieldForm.js';
import { mkRng } from './prng.js';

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
  zTiers: 1,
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
    // a real plate: Whittier's own face-bound deal (a hand-flagged form would not pass the door)
    const { form } = fieldDealReport({ poetId: 'greenleaf', pieceId: 'g1', plate: true }, mkRng(42), { aspect: W / H });
    assert.equal(form.plate, true, 'the fixture is a plate');
    return form;
  }
  const p = GIBSON[0];
  const { stamps, layout } = placePiece(p, lcg(1), { aspect: W / H });
  return { poetId: 'gibson', pieceId: p.id, layout, aspect: W / H, stamps, ...over };
};
const REGISTERS = {
  full: {},
  whisper: { register: 'whisper' },
  plate: { plate: true },
};
const lp = (form) => ({ ...LP, ...(form ? { fieldForm: form } : null) });
const castOf = (form, over = {}) =>
  castForLayer({
    castOn: true,
    layoutParams: lp(form),
    seed: SEED,
    activeAssets: POOL,
    caps: CAPS,
    canvasW: W,
    canvasH: H,
    ...over,
  });
const build = (form, cast) =>
  buildPlacements({
    layoutParams: lp(form),
    seed: SEED,
    activeAssets: POOL,
    palette: PALETTE,
    caps: CAPS,
    canvasW: W,
    canvasH: H,
    cast,
  });
const boxOf = (form) => fieldRoomZonePx(form.stamps, form.aspect, W, H); // [x0, y0, x1, y1] — the padded ink box
const isMark = (it) => it.castSlot === undefined && /^p\d+-/.test(it.key || '');

// 1 — the armed poem is hero h0 and the lead; it counts against the count; the biggest object steps to supporting.
{
  const form = poem();
  const c = castOf(form);
  assert.equal(c.lead, 'h0');
  const h0 = c.heroes.find((h) => h.slot === 'h0');
  assert.equal(h0.kind, 'type', 'the poem is h0');
  assert.equal(c.heroes.length, 3, 'default count 3 includes the poem');
  const scales = c.heroes.filter((h) => h.kind !== 'type').map((h) => h.scale);
  assert.ok(
    scales.length === 2 && scales.every((s) => s < h0.scale),
    'every object hero is supporting, a step below the lead',
  );
  const many = castForLayer({
    castOn: true,
    layoutParams: { ...lp(form), castCount: 40 },
    seed: SEED,
    activeAssets: POOL,
    caps: CAPS,
    canvasW: W,
    canvasH: H,
  });
  assert.ok(many.heroes.length <= CAST_MAX);
  const noPoem = castOf(null);
  assert.ok(
    noPoem.heroes.every((h) => h.kind !== 'type'),
    'no poem armed → no type hero',
  );
  ok('an armed poem is h0 and the lead, counts against the count, and the object heroes stand supporting');
}

// 2 — a whisper is a hero (its room stands) but never the lead.
{
  const c = castOf(poem({ register: 'whisper' }));
  assert.ok(
    c.heroes.some((h) => h.kind === 'type'),
    'the whispered poem is a hero',
  );
  const lead = c.heroes.find((h) => h.slot === c.lead);
  assert.ok(lead && lead.kind !== 'type', 'but a whisper never leads');
  assert.equal(
    castOf(poem({ register: 'whisper' }), { layoutParams: { ...lp(poem({ register: 'whisper' })), castCount: 1 } })
      .lead,
    null,
    'a whisper alone leads nobody',
  );
  ok('a whispered poem is a hero but never the lead');
}

// 3 — no ordinary mark centre inside the poem's padded box, in EVERY register.
for (const [name, over] of Object.entries(REGISTERS)) {
  const form = poem(over);
  const c = castOf(form);
  const { items } = build(form, c);
  const [x0, y0, x1, y1] = boxOf(form);
  const marks = items.filter(isMark);
  assert.ok(marks.length > 20, `${name}: marks dealt`);
  const inside = marks.filter((it) => it.x > x0 && it.x < x1 && it.y > y0 && it.y < y1);
  assert.equal(inside.length, 0, `${name}: ${inside.length} mark centres stand in the padded box`);
  // and the room is the cast's doing: with CAST off the same poem has marks in that box
  const off = build(form, null)
    .items.filter(isMark)
    .filter((it) => it.x > x0 && it.x < x1 && it.y > y0 && it.y < y1);
  assert.ok(off.length > 0, `${name}: CAST off leaves marks in the box (the fixture's box is not empty)`);
}
ok('no mark centre stands in the poem’s padded box — full, whisper and plate — and CAST off would have put some there');

// 4 — the plate's dimming is unchanged on top: a plate build equals a full-voice build with the plate's alpha factor
//     applied to exactly the items whose footprint reaches the zone (PLATE_ROOM_ALPHA = 0.15).
{
  const formFull = poem();
  const formPlate = poem({ plate: true });
  const cast = castOf(formFull);
  const a = build(formFull, cast).items.filter(isMark);
  const b = build(formPlate, cast).items.filter(isMark);
  assert.equal(a.length, b.length, 'same marks (the zone is the same in both registers)');
  const [x0, y0, x1, y1] = boxOf(formPlate);
  let dimmed = 0;
  for (let i = 0; i < a.length; i++) {
    assert.equal(a[i].key, b[i].key);
    const hx = 50 * a[i].scale;
    const hy = 50 * (a[i].scaleY ?? a[i].scale);
    const reaches = a[i].x + hx >= x0 && a[i].x - hx <= x1 && a[i].y + hy >= y0 && a[i].y - hy <= y1;
    const want = reaches ? a[i].alpha * 0.15 : a[i].alpha;
    assert.ok(Math.abs(b[i].alpha - want) < 1e-9, `${a[i].key}: plate alpha ${b[i].alpha} vs ${want}`);
    if (reaches) dimmed++;
  }
  assert.ok(dimmed > 0, 'the fixture has marks whose footprint reaches the zone, so the dimming is exercised');
  ok(`plate dimming unchanged: ${dimmed} marks reach the zone and read at 0.15 of their alpha, the rest untouched`);
}

// 5 — CAST off: today's poem path, byte for byte (null / absent / non-record), in every register.
for (const [name, over] of Object.entries(REGISTERS)) {
  const form = poem(over);
  const ref = JSON.stringify(
    buildPlacements({
      layoutParams: lp(form),
      seed: SEED,
      activeAssets: POOL,
      palette: PALETTE,
      caps: CAPS,
      canvasW: W,
      canvasH: H,
    }),
  );
  for (const cast of [null, undefined, {}, { v: 99 }])
    assert.equal(JSON.stringify(build(form, cast)), ref, `${name}: cast ${JSON.stringify(cast)} reads as off`);
  assert.equal(castOf(form, { castOn: false }), null, `${name}: CAST off casts nobody`);
}
ok('CAST off: the poem path is byte-identical in every register');

// 6 — the live hold follows the poem: the same form reuses the cast, a changed or disarmed form recasts at once.
{
  const hold = {};
  const f1 = poem();
  const a = castOf(f1, { hold });
  assert.equal(castOf(f1, { hold }), a, 'the same armed form: the held cast');
  const f2 = poem({ register: 'whisper' });
  const b = castOf(f2, { hold });
  assert.notEqual(b, a);
  assert.equal(JSON.stringify(b), JSON.stringify(castOf(f2)), 'the held recast equals a fresh one');
  const c = castOf(null, { hold });
  assert.ok(
    c.heroes.every((h) => h.kind !== 'type'),
    'disarming the poem drops the type hero at once',
  );
  ok('the hold follows the armed poem: same form reused, a changed or disarmed form recasts');
}

assert.ok(POOL.some((a) => heroRoleOf(a) === 'hero'));
console.log(`castType.selfcheck: ${n} checks passed`);
