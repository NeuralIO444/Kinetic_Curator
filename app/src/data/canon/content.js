// data/canon/content.js — #2709: the content kinds as Canon records (the integration law, clause 3: "on file in Canon").
//
// Built on data/canon/motion.js's three rules:
// 1. NO NEW LIST. Every record derives from the family's own shared list (pattern/patternKinds.mjs,
//    engine/creatureKinds.mjs, …); this file adds only the descriptor. content.selfcheck fails when a list gains a
//    kind with no descriptor, or a descriptor outlives its kind.
// 2. THE ENGINE STAYS THE ENGINE. No render or deal path imports this module.
// 3. HONEST ABSENCE. `tradition` is a named lineage [name, origin] only where one really stands behind the kind, and
//    null otherwise — none is invented. `reference` is the loot a kind was built from, as its own code header cites
//    it. `styles` is left empty: no Canon style's Look or voice names a pattern mode or a creature kind today, and a
//    style is never hand-assigned. When a Look names one, membership is derived from it (motion.js's tally).
//
// Beasts and math join as one KINDS row each when their shared lists land (#2712, #2713). FX is a family too; its
// row is not in this slice.
import { PATTERN_KIND_VOCAB, isDealtPatternMode } from '../../pattern/patternKinds.mjs';
import { CREATURE_KIND_VOCAB } from '../../engine/creatureKinds.mjs';

const SEP = ':';
/** The namespaced id of a content record: `<family>:<kind>`. */
export const canonContentId = (family, kind) => `${family}${SEP}${kind}`;

// ── the descriptors, keyed by the id the family's list declares ─────────────────────────────────────────────────
// tradition: [name, origin] | null · reference: the cited loot | null · name: the display name
const PATTERN_DESCRIBE = Object.freeze({
  QUILT: { name: 'Quilt', tradition: null, reference: null },
  GLYPH: { name: 'Glyph', tradition: null, reference: null },
  FIELD: { name: 'Field', tradition: null, reference: null },
  TIDES: { name: 'Tides', tradition: null, reference: null },
  REWRITE: { name: 'Rewrite', tradition: ['MarkovJunior rewrite rules', 'Maxim Gumin, 2022'], reference: null },
  BLOCKS: { name: 'Blocks', tradition: null, reference: 'Sai Karlen, "Colour Block" (2023)' },
  PICTURE: { name: 'Picture', tradition: null, reference: "Tim Wingert's image-to-shape-grid reel" },
});
const CREATURE_DESCRIBE = Object.freeze({
  moth: { name: 'Moth', tradition: null, reference: null },
  dish: { name: 'Dish creature', tradition: null, reference: null },
  assembled: { name: 'Assembled', tradition: null, reference: null },
});

// One row per family: its shared list (the source), its descriptors, and what the record adds from the list.
const KINDS = Object.freeze([
  {
    family: 'pattern',
    owner: 'pattern/patternKinds.mjs',
    source: () => PATTERN_KIND_VOCAB,
    describe: PATTERN_DESCRIBE,
    extra: (kind) => ({ dealt: isDealtPatternMode(kind) }),
  },
  {
    family: 'creature',
    owner: 'engine/creatureKinds.mjs',
    source: () => CREATURE_KIND_VOCAB,
    describe: CREATURE_DESCRIBE,
    extra: () => ({}),
  },
]);

/** The families on file, in registry order. */
export const CANON_CONTENT_FAMILIES = Object.freeze(KINDS.map((k) => k.family));

function build() {
  const out = [];
  for (const k of KINDS) {
    for (const kind of k.source()) {
      const d = k.describe[kind];
      if (!d) throw new Error(`canon/content: ${k.owner} declares "${kind}" with no Canon descriptor`);
      out.push(
        Object.freeze({
          id: canonContentId(k.family, kind),
          family: k.family,
          localId: kind,
          name: d.name,
          tradition: d.tradition ? Object.freeze([...d.tradition]) : null,
          reference: d.reference,
          styles: Object.freeze([]),
          owner: k.owner,
          ...k.extra(kind),
        }),
      );
    }
    for (const key of Object.keys(k.describe)) {
      if (!k.source().includes(key))
        throw new Error(`canon/content: descriptor "${k.family}:${key}" names a kind ${k.owner} no longer declares`);
    }
  }
  return Object.freeze(out);
}

/** Every content-kind record, in registry order. */
export const CANON_CONTENT = build();

const BY_ID = new Map(CANON_CONTENT.map((r) => [r.id, r]));

/** One record by its namespaced id, or null. */
export function canonContent(id) {
  return BY_ID.get(id) || null;
}

/** The records of one family, in list order. */
export function canonContentOfFamily(family) {
  return CANON_CONTENT.filter((r) => r.family === family);
}
