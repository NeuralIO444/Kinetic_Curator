// data/canon/content.js — #2709: the content kinds as Canon records (the integration law, clause 3: "on file in Canon").
//
// Built on data/canon/motion.js's three rules:
// 1. NO NEW LIST. Every record derives from the family's own shared list (pattern/patternKinds.mjs,
//    engine/creatureKinds.mjs, …); this file adds only the descriptor. content.selfcheck fails when a list gains a
//    kind with no descriptor, or a descriptor outlives its kind.
// 2. THE ENGINE STAYS THE ENGINE. No render or deal path imports this module.
// 3. HONEST ABSENCE. `tradition` is a named lineage [name, origin] only where one really stands behind the kind, and
//    null otherwise — none is invented. `reference` is the loot a kind was built from, as its own code header cites
//    it. `styles` is DERIVED, never hand-assigned: the Canon styles whose own Looks name the kind (a row's `named`).
//    Today one Look names one: BLOCK TEAR (group pixel) declares its cut, so fx:slice belongs to pixel. Every
//    other kind has no style yet, because no Look names it.
//
// Part 2 (#2709 Canon follow-up): effects, beasts and math join, one KINDS row each, under the same rules.
// Effect and math names come from their catalogs' own labels, never retyped here.
//
// Part 3 (teamLab TL4.4, #2745): the trail joins as one kind, `trail:line` (engine/trailKinds.mjs) — the per-citizen
// line the TRAILS dial draws. No lineage and no reference: no code header names a source for it, and no teamLab work
// title or imagery is borrowed (the behaviour is a line that lingers and dissolves, nothing more).
import { PATTERN_KIND_VOCAB, isDealtPatternMode } from '../../pattern/patternKinds.mjs';
import { CREATURE_KIND_VOCAB } from '../../engine/creatureKinds.mjs';
import { FX_KIND_VOCAB } from '../../fx/fxKinds.mjs';
import { FX_EFFECT_DEFS, FX_MENU_KINDS } from '../../fx/fxFilters.js';
import { BEAST_KIND_VOCAB } from '../../engine/beastKinds.mjs';
import { MATH_KIND_VOCAB } from '../../fx/mathKinds.mjs';
import { TRAIL_KIND_VOCAB } from '../../engine/trailKinds.mjs';
import { MATH_EFFECT_DEFS } from '../../fx/mathFilters.js';
import { COMPOSITION_PRESETS } from '../presets.js';
import { CANON_STYLE_IDS, isCanonStyle } from './styles.js';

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
  LIVING: { name: 'Living', tradition: ['Reaction-diffusion', 'P. Gray and S. K. Scott, 1983'], reference: null },
});
const CREATURE_DESCRIBE = Object.freeze({
  moth: { name: 'Moth', tradition: null, reference: null },
  dish: { name: 'Dish creature', tradition: null, reference: null },
  assembled: { name: 'Assembled', tradition: null, reference: null },
});

// Effects: a lineage only where the kind's own code names its source. Dither's law is "ordered Bayer"
// (gl/effects/fxShaders.mjs); riso's is the Risograph (engine/risoFinish.mjs, fxFilters' hint); the gradient map's
// law cites the Photoshop gradient-map move (fx/gradientMap.mjs) — a reference, not a lineage. Everything else is
// honestly null: an unsharp mask, a bloom or a halftone screen has no single named origin to credit.
const FX_DESCRIBE = Object.freeze({
  rgbSplit: { tradition: null, reference: null },
  displace: { tradition: null, reference: null },
  halo: { tradition: null, reference: null },
  bloom: { tradition: null, reference: null }, // #2736 — the chroma-gated bloom has no single named origin
  grade: { tradition: null, reference: null },
  gradientMap: { tradition: null, reference: 'the Photoshop gradient-map move (fx/gradientMap.mjs)' },
  sharpen: { tradition: null, reference: null },
  haze: { tradition: null, reference: null },
  feedbackWarp: { tradition: null, reference: null },
  slice: { tradition: null, reference: null },
  tear: { tradition: null, reference: null },
  grain: { tradition: null, reference: null },
  scanlines: { tradition: null, reference: null },
  dither: { tradition: ['Ordered (Bayer) dithering', 'Bryce Bayer, 1973'], reference: null },
  stipple: { tradition: null, reference: null },
  riso: { tradition: ['Risograph printing', 'Riso Kagaku, 1986'], reference: null },
  posterize: { tradition: null, reference: null },
  invert: { tradition: null, reference: null },
  solarize: { tradition: null, reference: null },
  edge: { tradition: null, reference: null },
});
// Beasts: one kind. engine/jansenMeasures.js names the Jansen linkage and its research note.
const BEAST_DESCRIBE = Object.freeze({
  strandbeest: {
    name: 'Strandbeest',
    tradition: ['Strandbeest (the Jansen linkage)', 'Theo Jansen, 1990'],
    reference: 'docs/design/strandbeest-linkage-research-2026-10-29.md',
  },
});
// Trails: one kind. engine/trail.mjs names no outside source.
const TRAIL_DESCRIBE = Object.freeze({
  line: { name: 'Trail line', tradition: null, reference: null },
});
// Math: tone ops. No op's code names a source, so every lineage is null.
// Spelled out (not generated from the list) so the drift guard bites: a new op needs its own descriptor.
const MATH_DESCRIBE = Object.freeze({
  gain: { tradition: null, reference: null },
  lift: { tradition: null, reference: null },
  contrast: { tradition: null, reference: null },
  saturate: { tradition: null, reference: null },
  threshold: { tradition: null, reference: null },
  quantize: { tradition: null, reference: null },
  knee: { tradition: null, reference: null },
  tempTint: { tradition: null, reference: null },
  vignette: { tradition: null, reference: null },
  channelMix: { tradition: null, reference: null },
  hueRotate: { tradition: null, reference: null },
  levelsFixed: { tradition: null, reference: null },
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
  {
    family: 'fx',
    owner: 'fx/fxKinds.mjs',
    source: () => FX_KIND_VOCAB,
    describe: FX_DESCRIBE,
    name: (kind) => FX_EFFECT_DEFS[kind].label,
    // a Look that declares its `slicer` cut names the Slicer (#2466)
    named: (look) => (look.slicer ? ['slice'] : []),
    // dealt: in FX_MENU_KINDS — the add menu and the KINETIC deal (#2466)
    extra: (kind) => ({ dealt: FX_MENU_KINDS.includes(kind) }),
  },
  {
    family: 'beast',
    owner: 'engine/beastKinds.mjs',
    source: () => BEAST_KIND_VOCAB,
    describe: BEAST_DESCRIBE,
    extra: () => ({}),
  },
  {
    family: 'math',
    owner: 'fx/mathKinds.mjs',
    source: () => MATH_KIND_VOCAB,
    describe: MATH_DESCRIBE,
    name: (kind) => MATH_EFFECT_DEFS[kind].label,
    extra: () => ({}),
  },
  {
    family: 'trail',
    owner: 'engine/trailKinds.mjs',
    source: () => TRAIL_KIND_VOCAB,
    describe: TRAIL_DESCRIBE,
    extra: () => ({}),
  },
]);

/** The families on file, in registry order. */
export const CANON_CONTENT_FAMILIES = Object.freeze(KINDS.map((k) => k.family));

// style membership: the Canon-style groups whose Looks name each record (only rows with a `named` reader)
function tally() {
  const uses = new Map(); // namespaced id -> Set(styleId)
  for (const k of KINDS) {
    if (!k.named) continue;
    for (const look of COMPOSITION_PRESETS) {
      if (!isCanonStyle(look.group)) continue;
      for (const kind of k.named(look)) {
        const id = canonContentId(k.family, kind);
        if (!uses.has(id)) uses.set(id, new Set());
        uses.get(id).add(look.group);
      }
    }
  }
  return uses;
}

function build() {
  const uses = tally();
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
          name: k.name ? k.name(kind) : d.name,
          tradition: d.tradition ? Object.freeze([...d.tradition]) : null,
          reference: d.reference,
          styles: Object.freeze(CANON_STYLE_IDS.filter((st) => uses.get(canonContentId(k.family, kind))?.has(st))),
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
