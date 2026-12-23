// node src/data/familiesRegistration.selfcheck.mjs
// #2773 FM1 (loot spec §6, for #2417): register the `scene` and `figure` families so pool weights and
// #2416 colour bindings can address them — before any asset exists. Matt's ruling (2026-12-13): scene
// takes the prefix `sce`; `scn` stays with its 12 live scanline assets (family `experimental`) — nothing
// is renamed, nothing moves. `fig` was uncontested.
//
// The Done-when: while both families are empty, the deal and every golden are byte-identical. The
// digests pinned in §5 were measured on main 41927d35 BEFORE the registration landed — the record
// table, the mixed deal (two seeded streams), the coherent deal and every chapter deck — so this suite
// is the proof, not a re-measurement of the changed tree against itself.
import assert from 'node:assert/strict';
import { ASSETS_REDRAWN, byOldNames } from './assets/assets-redrawn.js';
import { createHash } from 'node:crypto';
import { ASSETS } from './assets/index.js';
import { FAMILIES, FAMILY_BY_PREFIX, assetFamily, assetRecords, assetsWhere, countBy } from './assetStyle.js';
import { dealableRecords, dealMixedPool, dealPoolFor } from '../state/rollPool.mjs';
import { mkRng } from '../engine/prng.js';
import { CHAPTERS, chapterAssets } from './chapters.js';
import { sanitizeKit } from './kits.js';

const sha = (s) => createHash('sha256').update(s).digest('hex');
const records = assetRecords(ASSETS);
const redrawn = new Set(ASSETS_REDRAWN.map((a) => a.id));
// the two spirals and the hatch that came with the redraws are the one addition to the deals
const asThen = (r) => !/^line_(spiral_0[23]|hatch_03)$/.test(r.id);

// 1. registration: both families are in FAMILIES, both prefixes resolve, and the ruling holds —
//    `scn` still points at experimental (it was never unused: the scanline pack lives there).
assert.ok(FAMILIES.includes('scene'), 'scene is a registered family');
assert.ok(FAMILIES.includes('figure'), 'figure is a registered family');
assert.equal(FAMILY_BY_PREFIX.sce, 'scene', 'sce → scene');
assert.equal(FAMILY_BY_PREFIX.fig, 'figure', 'fig → figure');
assert.equal(FAMILY_BY_PREFIX.scn, 'experimental', 'scn stays experimental (Matt, 2026-12-13)');

// 2. prefix resolution through the public read: the new prefixes land in their families, imports
//    carrying them too, and the live scanline pack is untouched.
assert.equal(assetFamily({ id: 'sce_arch' }), 'scene');
assert.equal(assetFamily({ id: 'fig_standing' }), 'figure');
assert.equal(assetFamily({ id: 'user:sce_arch' }), 'scene', 'the user: strip applies before the prefix read');
const scanlines = ASSETS.filter((a) => /^scn\d+$/.test(a.id));
assert.equal(scanlines.length, 12, 'the scanline pack is 12 assets (scn01–scn12)');
for (const a of scanlines) assert.equal(assetFamily(a), 'experimental', `${a.id} stays experimental`);

// 3. both families are empty in the library census, and addressable filters read them as empty
//    (an empty answer, not an error) — the state FM2/FM3 inherit.
const census = countBy(records, 'family');
assert.equal(census.scene ?? 0, 0, 'scene holds 0 assets');
assert.equal(census.figure ?? 0, 0, 'figure holds 0 assets');
assert.equal(census.experimental, 48, 'experimental is unmoved (48, scanlines included)');
assert.deepEqual(assetsWhere(records, { families: ['scene'] }), []);
assert.deepEqual(assetsWhere(records, { families: ['figure'] }), []);
assert.deepEqual(assetsWhere(records, { families: ['scene', 'figure'] }), []);

// 4. addressability: a kit (the pool-weight surface) may now name the families — before registration
//    the sanitizer dropped them as unknown words.
const kit = sanitizeKit({ id: 'fm1-probe', name: 'FM1 probe', where: { families: ['scene', 'figure'] } });
assert.deepEqual(kit.where.families, ['scene', 'figure'], 'kits can address scene and figure by name');

// 5. the Done-when, byte for byte: every digest below was measured on main 41927d35 before this
//    registration existed. If any differs, the registration moved the instrument — that is a defect
//    in this slice, never a reason to re-pin the digest.
assert.equal(
  // the redraws are records of their own beside the ones measured then
  sha(JSON.stringify(records.filter((r) => !redrawn.has(r.id)))),
  '28e4d8eacb18327e7eaceb57f3fea89de518f304254ad5c6fb4ee55a47f9b112',
  'the record table (id → family/category/style/tags) is byte-identical',
);
for (const [seed, digest] of [
  [1767, '458333fcd03e059e81e11ea2760f5a3a8c45ccb075378429c050c460c3aa0b89'],
  [42, 'f5785930831511825f672727f6b463e23514aa4754be7d35c99d80fad2f2a269'],
]) {
  const dealable = dealableRecords(ASSETS).filter(asThen);
  const rng = mkRng(seed);
  const seq = [];
  for (let i = 0; i < 800; i++) seq.push(dealMixedPool(dealable, rng));
  assert.equal(
    sha(JSON.stringify(byOldNames(seq))),
    digest,
    `the mixed deal (seed ${seed}, 800 rolls) is byte-identical`,
  );
}
{
  const dealable = dealableRecords(ASSETS).filter(asThen);
  const coh = dealPoolFor(dealable, mkRng(3), { categories: ['floral', 'organic'], styles: ['japanese'] });
  const fb = dealPoolFor(dealable, mkRng(9), { categories: ['no-such-category'] });
  assert.equal(
    sha(JSON.stringify(byOldNames([coh, fb]))),
    '8ce49cb0d46f6a0d24b4dece7badc63d7f3e8fe0b829e03ea43a2c304fb8b532',
    'the coherent deal (match + fallback) is byte-identical',
  );
}
const CHAPTER_DECKS_41927d35 = {
  marks: '40f4e12993c8a23ed95f54a9ca61da6b528a82b0c438b2cb42f8c38ee9eb4edd',
  engraving: 'd7a11ca1dc5efa2284e45c44c8a4aef4065bdabbe8e891c6a272ee40a1253134',
  bauhaus: '61d658669008344b6e9f9c722530224f01d7f72929d0875fc7d1aed955ddd4fa',
  swiss: '7316748f23d39beb535d1de57f92bf79cdede33e5ea8f42eb9015b995b454126',
  'op-art': '812b5cc35b6f4bc5818559f761175efb19bb1879de1f00116f9296898d70a40e',
  japan: 'baf80ed787b80aef0f596b9121b7d5966e3b5fed1949ad26e23bd29f1326226b',
  memphis: '24da241a22735d16509eeb64af76ca979196cef28786afc1322c794597934182',
  grunge: '791a97bea5d3ff9f37e1507c2e9d3fa271424aad88a44cba7da0a98ed7f2dbe2',
  now: '4eeead9a9b22fec4811e9f0a436fdce23f06e15663608e0ea826dafc78935c94',
};
for (const c of CHAPTERS)
  assert.equal(
    sha(JSON.stringify(byOldNames(chapterAssets(c.id).filter((id) => asThen({ id }))))),
    CHAPTER_DECKS_41927d35[c.id],
    `the ${c.id} chapter deck is byte-identical`,
  );

console.log(
  `familiesRegistration.selfcheck: ok (#2773 — scene/figure registered empty, scn unmoved, deal + decks byte-identical to 41927d35)`,
);
