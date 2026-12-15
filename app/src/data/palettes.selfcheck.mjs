// node src/data/palettes.selfcheck.mjs
import assert from 'node:assert';
import {
  PALETTES,
  FAMILY_PALETTES,
  resolvePalette,
  normalizeHex,
  getCatalogPalette,
  paletteRollPoolIds,
  deriveLineInk,
} from './palettes.js';
import { chipWindowStart } from '../components/paletteChipWindow.mjs';

const id = 'praystation';
const base = getCatalogPalette(id);

const clean = resolvePalette(id, null);
assert.deepStrictEqual(clean.swatches, base.swatches);
assert.strictEqual(clean.bg, base.bg);
assert.strictEqual(clean.dirty, false);

const ov = resolvePalette(id, { swatches: ['#ffffff'] });
assert.strictEqual(ov.swatches[0], '#ffffff');
assert.strictEqual(ov.swatches[1], base.swatches[1]);
assert.strictEqual(ov.dirty, true);

const mutated = resolvePalette(id, { swatches: ['#111111'] });
mutated.swatches[0] = '#dead00';
assert.strictEqual(PALETTES.find((p) => p.id === id).swatches[0], base.swatches[0]);

assert.strictEqual(normalizeHex('abc'), '#aabbcc');
assert.strictEqual(normalizeHex('#FF00AA'), '#ff00aa');
assert.strictEqual(normalizeHex('nope'), null);

// #287 — leak rides resolvePalette: declared values pass through, every
// other palette defaults to 0 (colors hold).
assert.strictEqual(resolvePalette('kiln-columns', null).leak, 0.5);
assert.strictEqual(resolvePalette('petri-bloom', null).leak, 0.35);
assert.strictEqual(resolvePalette('sepia-plate', null).leak, 0.5);
assert.strictEqual(resolvePalette('lithograph', null).leak, 0);
assert.strictEqual(resolvePalette('cyanotype', null).leak, 0.3);
assert.strictEqual(resolvePalette('praystation', null).leak, 0);
for (const p of PALETTES) {
  const r = resolvePalette(p.id, null);
  assert.ok(typeof r.leak === 'number' && r.leak >= 0 && r.leak <= 1, `${p.id}: leak must be 0..1`);
}
// The three plate palettes exist with light grounds (fade-to-paper).
for (const [pid, name] of [
  ['sepia-plate', 'SEPIA PLATE'],
  ['lithograph', 'LITHOGRAPH'],
  ['cyanotype', 'CYANOTYPE'],
]) {
  const r = resolvePalette(pid, null);
  assert.strictEqual(r.name, name);
}

// ── #704 CHIAROSCURO ────────────────────────────────────────────────────────
// The mode is a LOOK, so its palette has measurable properties, not just taste.
{
  const cs = PALETTES.find((p) => p.id === 'chiaroscuro');
  assert.ok(cs, 'the chiaroscuro palette must exist');

  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const lum = (h) => {
    const c = rgb(h)
      .map((v) => v / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const contrast = (h) => (lum(h) + 0.05) / (lum(cs.bg) + 0.05);
  const hueOf = (h) => {
    const [r, g, b] = rgb(h).map((v) => v / 255);
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    const d = mx - mn;
    if (!d) return -1;
    const deg = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return (deg * 60 + 360) % 360;
  };

  // NEAR-BLACK, and WARM. A cool ground kills the amber — that is the whole
  // reason this is not #000.
  assert.ok(lum(cs.bg) < 0.01, `the ground must be near-black (lum ${lum(cs.bg).toFixed(4)})`);
  const [br, , bb] = rgb(cs.bg);
  assert.ok(br > bb, `the ground must be WARM, not neutral black (${cs.bg})`);

  // AMBER ink.
  const inkHue = hueOf(cs.ink);
  assert.ok(inkHue >= 20 && inkHue <= 50, `the ink must be amber (hue ${inkHue.toFixed(0)})`);

  // A BLUE-VIOLET accent must be in the ramp — the only cool light here.
  assert.ok(
    cs.swatches.some((sw) => {
      const h = hueOf(sw);
      return h >= 240 && h <= 285;
    }),
    'chiaroscuro needs a blue-violet accent',
  );

  // Chiaroscuro is a RANGE, not a flat poster: the ramp has to run from
  // something that recedes into the ground to something that catches light.
  const cons = cs.swatches.map(contrast);
  assert.ok(Math.min(...cons) < 3.5, 'something must recede toward the ground');
  assert.ok(Math.max(...cons) > 8, 'something must catch the light');
  assert.ok(Math.max(...cons) / Math.min(...cons) > 3, 'the ramp must actually be a ramp');

  // Every swatch stays legible against this ground — nothing disappears.
  for (const sw of cs.swatches) {
    assert.ok(contrast(sw) > 2, `${sw} vanishes into the ground (contrast ${contrast(sw).toFixed(2)})`);
  }
  // The ink is in the ramp, so a lit facet and its own fill agree.
  assert.ok(cs.swatches.includes(cs.ink), 'the ink must also be a swatch');
}

// ── #952 KIN roll pool + strip window ───────────────────────────────────────
// The roll pool is all 39 system palettes plus saved user palettes, system
// first, deduped. The strip window always keeps the active palette visible.
{
  // #1854 re-pin: the catalog grew 37 → 39 (ochre-wall + bone-dust, the Marks chapter's palettes).
  // #2738 re-pin: 39 → 42 (the three bloom light-on-dark records, TL2.3).
  assert.strictEqual(PALETTES.length, 42, `42 system palettes ship, got ${PALETTES.length}`);
  assert.strictEqual(new Set(PALETTES.map((p) => p.id)).size, 42, 'system ids unique');

  const pool = paletteRollPoolIds();
  assert.strictEqual(pool.length, 42, 'no user palettes → 42');
  assert.deepStrictEqual(
    pool,
    PALETTES.map((p) => p.id),
    'system ids, catalog order',
  );
  assert.strictEqual(pool[0], 'praystation', 'ORIGIN first');

  const withUsers = paletteRollPoolIds([
    { id: 'user-abc', name: 'MINE' },
    { id: 'user-def', name: 'YOURS' },
  ]);
  assert.strictEqual(withUsers.length, 44, '42 + 2 user palettes'); // #2738 re-pin (catalog 42)
  assert.deepStrictEqual(
    withUsers.slice(0, 42),
    PALETTES.map((p) => p.id),
    'system first',
  );
  assert.deepStrictEqual(withUsers.slice(42), ['user-abc', 'user-def'], 'user ids appended');

  const deduped = paletteRollPoolIds([
    { id: 'v01d', name: 'shadow' }, // shadows a catalog id → one slot
    { id: 'user-abc', name: 'MINE' },
    { id: 'user-abc', name: 'dupe' },
    null,
    { id: '' },
    { name: 'no id' },
  ]);
  assert.strictEqual(deduped.length, 43, 'shadow + junk collapse to one user slot'); // #2738 re-pin (42 + 1)
  assert.ok(deduped.includes('user-abc'), 'valid user id kept');
  assert.strictEqual(deduped.filter((x) => x === 'v01d').length, 1, 'no double v01d');

  const CAP = 4;
  assert.strictEqual(chipWindowStart(37, 0, CAP), 0, 'first chip → head window');
  assert.strictEqual(chipWindowStart(37, 3, CAP), 0, 'last head chip → head window');
  assert.strictEqual(chipWindowStart(37, 4, CAP), 1, 'chip 5 slides window to 1..4');
  assert.strictEqual(chipWindowStart(37, 10, CAP), 7, 'chip 11 → window 7..10');
  assert.strictEqual(chipWindowStart(37, 36, CAP), 33, 'last chip → window 33..36');
  assert.strictEqual(chipWindowStart(3, 2, CAP), 0, 'fewer than cap → no slide');
  assert.strictEqual(chipWindowStart(37, -1, CAP), 0, 'unknown active id → head window');
  assert.strictEqual(chipWindowStart(37, 0, 0), 0, 'degenerate cap → 0');
}

// ── #2104 — lineInk: the darkest LINE colour, grown by the stated rule ────
// The rule (palettes.js deriveLineInk): an authored `lineInk` wins; else the
// darkest swatch by relative luminance, EXCLUDING any swatch equal to the
// palette's own bg; ties to the earliest swatch. Every catalog palette (and
// every persona cousin) has one by this read — no hand values exist yet.
for (const p of [...PALETTES, ...FAMILY_PALETTES]) {
  const lineInk = deriveLineInk(p);
  assert.ok(normalizeHex(lineInk), `${p.id}: lineInk is a colour`);
  assert.notStrictEqual(lineInk, normalizeHex(p.bg), `${p.id}: a line the colour of the ground is no line`);
}
// The resolved palette's shape does NOT grow the key: the replay hash walks
// the resolver's output (gl/performanceFile.mjs), so its keys are contract.
assert.ok(
  !('lineInk' in resolvePalette('transit', null)),
  'resolvePalette carries no lineInk key — deriveLineInk is the read path',
);
assert.ok(!('lineInk' in resolvePalette('persona-davis~2', null)), '…for cousins too');
// Spot checks, read off the records by hand:
assert.strictEqual(
  deriveLineInk(getCatalogPalette('transit')),
  '#111111',
  'transit: the near-black swatch — the rule finds it in the swatches',
);
assert.strictEqual(
  deriveLineInk(getCatalogPalette('praystation')),
  '#b400ff',
  'praystation: its darkest swatch IS its bg (#0a0a0a) and is excluded — the violet is next',
);
assert.strictEqual(deriveLineInk(getCatalogPalette('sepia-plate')), '#2a1d10', 'sepia-plate: the deepest plate ink');
assert.strictEqual(
  deriveLineInk(getCatalogPalette('chiaroscuro')),
  '#5a44c8',
  'chiaroscuro: the deep violet is darker than the amber ink',
);
// The rule itself, on synthetic palettes:
assert.strictEqual(
  deriveLineInk({ bg: '#000000', swatches: ['#000000', '#101010', '#202020'] }),
  '#101010',
  'the bg swatch is skipped even when it is the darkest',
);
assert.strictEqual(
  deriveLineInk({ bg: '#ffffff', swatches: ['#111111', '#111111', '#333333'] }),
  '#111111',
  'a tie goes to the earliest swatch',
);
assert.strictEqual(deriveLineInk({ bg: '#123456', swatches: ['#123456'] }), '#123456', 'no eligible swatch → the bg');
assert.strictEqual(deriveLineInk(null), null, 'no palette → null');
assert.strictEqual(deriveLineInk({ swatches: 'nope' }), null, 'no swatches and no bg → null');
// The hand fix wins where a record carries one (the weights idiom); a bogus
// one falls through to the rule; a resolved palette — whose shape carries no
// lineInk — derives from its resolved colours:
{
  const authored = {
    id: 'user-line',
    name: 'USER LINE',
    era: 'test',
    bg: '#eeeeee',
    ink: '#111111',
    lineInk: '#010203',
    swatches: ['#444444', '#555555'],
  };
  assert.strictEqual(deriveLineInk(authored), '#010203', 'an authored lineInk wins');
  assert.strictEqual(
    deriveLineInk({ ...authored, lineInk: 'red' }),
    '#444444',
    'a non-colour hand fix falls through to the rule',
  );
  assert.strictEqual(
    deriveLineInk(resolvePalette('user-line', { swatches: ['#0a0a0a'] }, [authored])),
    '#0a0a0a',
    'a resolved palette derives from its resolved colours',
  );
}

console.log('palettes.selfcheck: OK');
