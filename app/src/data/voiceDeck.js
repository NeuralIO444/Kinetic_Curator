// #1771 (epic #1766, slice 5) — the dealable voice deck: 72 full costumes for the KINETIC voice pass.
//
//   4  flagships — FLAGSHIP_VOICES, untouched (byte-identical; this module only reads them and adds a sidecar)
//  15  promoted stubs — every layout tile becomes a full voice: its mode + motion + a catalog palette + the full
//      8-shape wardrobe (data/voices.js `fullShapeSet`), so a stub's SHAPES chip lights exactly when the voice's
//      whole set is the pool
//  53  family variants — per S4 style group (Japanese, Grunge, Swiss, Bauhaus, Op Art, Memphis, Engraved, Marks),
//      each a different recipe: its own mode, motion, palette and count, wearing an S3-coherent pool for its
//      family. Marks joined last (#1854, Matt's 2026-10-31 ruling): the first chapter's family, authored in
//      the same slice as its pool rather than borrowed from another era.
//
// Every deck voice is kc-voice/1-shaped (resolveVoiceState reads it unchanged — no schema change) and declares:
//   categories / styles — its S3 asset pairing (data/assetStyle.js). #2045: for the flagships and the promoted
//                         tiles `styles` is a VIEW over the definition's own style (data/voices.js VOICE_STYLES);
//                         a family variant's style is its family
//   accumulation        — whether it uses the ACCUM wake/glow. S2's law (#1768): the glow moves only when a dealt
//                         voice calls for it, and this flag is what the voice pass reads
//   costTier            — 'light' | 'medium' | 'heavy', a mark budget (VOICE_COST_TIERS) checked by a headless
//                         render in voiceDeck.selfcheck. ACCUM voices are never 'light' (the wake is a tier-1 pass).
//
// Pure data + derivation; deterministic (asset pools are drawn from a seed hashed from the voice id).
import { FLAGSHIP_VOICES, STUB_VOICES, MOTION_MODES, fullShapeSet, voiceStyles } from './voices.js';
import { REDRAWN } from './assets/assets-redrawn.js';
import { resolvePalette } from './palettes.js';
import { ASSETS } from './assets/index.js';
import { POEM_ONLY_STAMP_IDS } from '../poets/placement.js'; // #2000: the poem-only union (then kana ∪ kanji); #2002: the union grew — placement's POEM_ONLY_STAMP_IDS is the one set
import { SOLO_TEXT_STAMP_IDS } from './assets/assets-stamp-radial.js'; // #2150: the bare <text> letter/number stamps
import { PIXEL_LETTER_ANATOMY_IDS } from './assets/assets-pixel-glyphs.js'; // #2150 (Q4): the letter-anatomy emblems
import { assetRecords, assetsWhere } from './assetStyle.js';
import { mkRng } from '../engine/prng.js';
import { canonFamilyPairing } from './canon/styles.js';
import { TOTEM_SETUP } from './layout-modes.js';

/** The mark budget each tier promises (resolved marks per content layer at 1080p). */
export const VOICE_COST_TIERS = Object.freeze({
  light: { maxMarks: 320, accumulation: false, note: 'static placement, no wake' },
  medium: { maxMarks: 640, accumulation: true, note: 'a wake (tier-1 ACCUM pass) or a live sim' },
  heavy: { maxMarks: 1200, accumulation: true, note: 'dense live sim + wake; shed first by the governor' },
});

const motion = (id) => MOTION_MODES.find((m) => m.id === id).params;
const sky = (paletteId) => {
  const p = resolvePalette(paletteId, null, []);
  return { bg: p.bg, ink: p.ink, swatches: [...p.swatches] };
};
const ACCUM_OFF = { accumulation: false };
const accum = (fade, optics) => ({ accumulation: true, accumulationFade: fade, accumulationOptics: optics });

// ── the flagships: a sidecar only — the defs themselves are never copied or edited ──────────────────────────────
// #2045 — the sidecar no longer carries `styles`: a flagship's style lives with its definition (data/voices.js
// VOICE_STYLES) and the deck reads it from there, like every other reader.
const FLAGSHIP_META = {
  swarm: { categories: ['dots', 'organic', 'linework'], costTier: 'heavy' },
  hype: { categories: ['floral', 'linework', 'organic'], costTier: 'heavy' },
  murmuration: { categories: ['radial', 'linework', 'dots'], costTier: 'heavy' },
  'dark-glass': { categories: ['crystalline'], costTier: 'medium' },
};

// ── the 15 promoted stubs ──────────────────────────────────────────────────────────────────────────────────────
// [stub id, title, motion chip, palette, categories, count, accumulation, costTier, fx]
// #2045 — the styles column moved to the definitions: data/voices.js VOICE_STYLES is its one home.
const PROMOTED = [
  [
    'random',
    'Static Bloom',
    'scatter',
    'static-bloom',
    ['dots', 'geometric', 'linework'],
    160,
    ACCUM_OFF,
    'light',
    { grain: 0.3 },
  ],
  ['grid', 'Control Room', 'still', 'v01d', ['geometric', 'linework'], 144, ACCUM_OFF, 'light', { contrast: 1.1 }],
  [
    'fibonacci',
    'Nautilus',
    'drift',
    'praystation',
    ['floral', 'linework', 'radial'],
    200,
    accum(8, 0.06),
    'medium',
    { glow: 0.06 },
  ],
  ['radial', 'Radar', 'orbit', 'cyanotype', ['radial'], 120, ACCUM_OFF, 'light', { vignette: true }],
  [
    'noise',
    'Bad Reception',
    'scatter',
    'glitch',
    ['linework', 'dots', 'scanlines'],
    240,
    accum(3, 0.04),
    'medium',
    { grain: 0.5, edge: true },
  ],
  ['stratified', 'Sediment', 'still', 'strata', ['linework', 'geometric'], 220, ACCUM_OFF, 'light', {}],
  ['flow', 'River', 'flow', 'river-delta', ['linework', 'organic'], 260, accum(10, 0.05), 'medium', { glow: 0.05 }],
  ['rails', 'Transit Map', 'flow', 'transit', ['linework', 'geometric'], 140, ACCUM_OFF, 'light', {}],
  ['layers', 'Z-Stack', 'drift', 'megacity', ['geometric', 'linework'], 120, ACCUM_OFF, 'light', { vignette: true }],
  ['ca', 'Petri Dish', 'mold', 'petri-bloom', ['organic', 'dots'], 200, ACCUM_OFF, 'medium', { grain: 0.15 }],
  [
    'orbit',
    'Planetarium',
    'orbit',
    'perihelion',
    ['radial', 'dots'],
    90,
    accum(6, 0.08),
    'medium',
    { glow: 0.08, vignette: true },
  ],
  [
    'abacus',
    'Counting House',
    'still',
    'kiln-columns',
    ['geometric', 'stamps'],
    120,
    ACCUM_OFF,
    'light',
    { posterize: true },
  ],
  ['dla', 'Coral Reef', 'mold', 'tidepool', ['radial', 'organic', 'linework'], 220, ACCUM_OFF, 'medium', {}],
  [
    'totem',
    'Cloud Face',
    'drift',
    'persona-oxman',
    ['organic', 'biosynthetic', 'radial', 'dots'],
    TOTEM_SETUP.count,
    ACCUM_OFF,
    'medium',
    { grain: 0.1 },
  ],
  [
    'voronoi-cells',
    'True Voronoi',
    'still',
    'folktotem',
    ['geometric', 'dots', 'organic'],
    180,
    ACCUM_OFF,
    'light',
    {},
  ],
];

// ── the 53 family variants ─────────────────────────────────────────────────────────────────────────────────────
/** Each S4 style group's asset pairing (categories the family's style actually lives in, per `npm run audit:assets`). */
// #2044 — the rows are the Canon's: each style record declares its own `pairing` (data/canon/styles.js).
export const FAMILY_PAIRING = Object.freeze(canonFamilyPairing());

/** #2107 — the techno / pixel / organic family voices: kept off the creature dice (the assembler and the breeder deal
 * from the deck as it stood before them), so every seeded creature keeps the Voice gene it always dealt. */
export const VOICES_OFF_CREATURE_DICE = Object.freeze([
  'telemetry',
  'cockpit',
  'sleeve',
  'warehouse',
  'carrier',
  'test-card',
  'sprite-sheet',
  'bit-rot',
  'scanline',
  'macroblock',
  'pixel-swarm',
  'save-point',
  'game-of-life',
  'hyphae',
  'tide-pool',
  'slime-mould',
  'lichen',
  'kelp-bed',
  'spore-cloud',
]);
// [id, title, vibe, mode, motion chip, palette, count, accumulation, costTier]
const VARIANTS = {
  japanese: [
    [
      'hanami',
      'Hanami',
      'Blossom-viewing: petals settling far apart under a pale sky.',
      'poisson',
      'drift',
      'praystation',
      70,
      ACCUM_OFF,
      'light',
    ],
    [
      'ukiyo',
      'Ukiyo',
      'The floating world: flat bands of flowers drifting downstream.',
      'stratified',
      'flow',
      'cyanotype',
      160,
      ACCUM_OFF,
      'light',
    ],
    [
      'karesansui',
      'Karesansui',
      'Dry garden: raked lines, three stones, nothing moving.',
      'rails',
      'still',
      'sepia-plate',
      90,
      ACCUM_OFF,
      'light',
    ],
    [
      'koi',
      'Koi',
      'Pond life: soft shapes circling under the surface.',
      'flow',
      'drift',
      'tidepool',
      140,
      accum(9, 0.04),
      'medium',
    ],
    [
      'kintsugi',
      'Kintsugi',
      'Golden repair: broken cells joined with a warm seam of light.',
      'voronoi',
      'still',
      'kiln-columns',
      120,
      accum(12, 0.07),
      'medium',
    ],
    [
      'noren',
      'Noren',
      'Shop curtain: three hanging layers lifting in the doorway draught.',
      'layers',
      'drift',
      'ink-nebula',
      80,
      ACCUM_OFF,
      'light',
    ],
    [
      'great-wave',
      'Great Wave',
      'Hokusai water: arcs tiled into a breaking wave.',
      'truchet',
      'flow',
      'river-delta',
      200,
      ACCUM_OFF,
      'light',
    ],
  ],
  grunge: [
    [
      'xerox',
      'Xerox',
      'Copy of a copy: stamps scattered at full toner.',
      'random',
      'scatter',
      'lithograph',
      240,
      ACCUM_OFF,
      'light',
    ],
    [
      'riso',
      'Riso',
      'Risograph burst: two inks, misregistered, heavy at the centre.',
      'gaussian',
      'scatter',
      'dirty',
      260,
      ACCUM_OFF,
      'light',
    ],
    [
      'wheatpaste',
      'Wheatpaste',
      'Posters pasted over posters, torn back along the seams.',
      'voronoi',
      'still',
      'dystopia',
      140,
      ACCUM_OFF,
      'light',
    ],
    [
      'tape-loop',
      'Tape Loop',
      'Worn cassette: the same marks dragged past the head, smearing.',
      'rails',
      'flow',
      'glitch',
      180,
      accum(4, 0.03),
      'medium',
    ],
    [
      'bootleg',
      'Bootleg',
      'Pirate sleeve: cut-up layers, each one askew.',
      'layers',
      'scatter',
      'vortex-rwb',
      110,
      ACCUM_OFF,
      'light',
    ],
    [
      'stencil-crew',
      'Stencil Crew',
      'Night stencils: a hard grid of tags, overspray at the edges.',
      'grid',
      'scatter',
      'rendah',
      196,
      ACCUM_OFF,
      'light',
    ],
    [
      'fanzine',
      'Fanzine',
      'Photocopied noise: marks warped by a bad feed.',
      'noise',
      'drift',
      'dirty',
      220,
      ACCUM_OFF,
      'light',
    ],
  ],
  swiss: [
    [
      'helvetica',
      'Helvetica',
      'Objective type: letterforms on the module, no rotation.',
      'grid',
      'still',
      'v01d',
      144,
      ACCUM_OFF,
      'light',
    ],
    [
      'zurich',
      'Zürich',
      'The jittered grid: even coverage, nothing touching.',
      'stratified',
      'still',
      'strata',
      180,
      ACCUM_OFF,
      'light',
    ],
    [
      'basel',
      'Basel',
      'Scale hierarchy: one big mark, many small, evenly spaced.',
      'poisson',
      'still',
      'transit',
      90,
      ACCUM_OFF,
      'light',
    ],
    [
      'plakat',
      'Plakat',
      'The poster: three flat planes, overprinted.',
      'layers',
      'drift',
      'vortex-rwb',
      70,
      ACCUM_OFF,
      'light',
    ],
    [
      'linear',
      'Linear',
      'Timetable lines: type running on parallel rails.',
      'rails',
      'flow',
      'megacity',
      130,
      ACCUM_OFF,
      'light',
    ],
    [
      'konkret',
      'Konkret',
      'Concrete art: geometry packed without touching.',
      'circlepack',
      'still',
      'persona-molnar',
      150,
      ACCUM_OFF,
      'light',
    ],
  ],
  bauhaus: [
    [
      'weimar',
      'Weimar',
      'The colour wheel: primaries spoked around one centre.',
      'radial',
      'orbit',
      'vortex-rwb',
      48,
      ACCUM_OFF,
      'light',
    ],
    [
      'kandinsky',
      'Kandinsky',
      'Point and plane: weighted forms in slow orbit.',
      'orbit',
      'orbit',
      'solar-max',
      50,
      ACCUM_OFF,
      'light',
    ],
    [
      'albers',
      'Albers',
      'Homage to the square: stacked bands, right angles only.',
      'stratified',
      'still',
      'kiln-columns',
      200,
      ACCUM_OFF,
      'light',
    ],
    [
      'moholy',
      'Moholy',
      'Light-space modulator: shapes overlapping into a glow.',
      'layers',
      'drift',
      'chiaroscuro',
      60,
      accum(10, 0.05),
      'medium',
    ],
    [
      'triadic',
      'Triadic',
      'Triadic ballet: costumes spinning on a gaussian stage.',
      'gaussian',
      'flock',
      'folktotem',
      120,
      ACCUM_OFF,
      'light',
    ],
    [
      'bayer',
      'Bayer',
      'Universal alphabet: geometric letters on a strict grid.',
      'grid',
      'drift',
      'praystation',
      100,
      ACCUM_OFF,
      'light',
    ],
  ],
  op: [
    [
      'riley',
      'Riley',
      'Current: hundreds of lines bent by one slow flow.',
      'flow',
      'flow',
      'v01d',
      420,
      ACCUM_OFF,
      'medium',
    ],
    [
      'vasarely',
      'Vasarely',
      'Vega: a lattice of dots swelling toward you.',
      'phyllotaxis',
      'still',
      'hydra',
      480,
      ACCUM_OFF,
      'medium',
    ],
    [
      'soto',
      'Soto',
      'Vibrating rails: lines that shimmer as you pass.',
      'rails',
      'drift',
      'static-bloom',
      200,
      ACCUM_OFF,
      'light',
    ],
    [
      'cruz-diez',
      'Cruz-Diez',
      'Physichromie: colour bands that change with the angle.',
      'stratified',
      'flow',
      'vortex-rwb',
      240,
      ACCUM_OFF,
      'light',
    ],
    [
      'interference',
      'Interference',
      'Moiré: rings orbiting over rings until a third pattern appears.',
      'radial',
      'orbit',
      'chiaroscuro',
      260,
      accum(5, 0.04),
      'medium',
    ],
    [
      'kinetic-dot',
      'Kinetic Dot',
      'Restless halftone: a dot grid that will not settle.',
      'grid',
      'scatter',
      'persona-mohr',
      300,
      ACCUM_OFF,
      'light',
    ],
  ],
  memphis: [
    [
      'milano',
      'Milano',
      'Showroom: squiggles, triangles and dots tossed at every angle.',
      'random',
      'scatter',
      'solar-max',
      130,
      ACCUM_OFF,
      'light',
    ],
    [
      'squiggle-room',
      'Squiggle Room',
      'Fat brush squiggles wobbling across a pastel wall.',
      'brush',
      'drift',
      'neon-brood',
      150,
      ACCUM_OFF,
      'light',
    ],
    [
      'terrazzo-floor',
      'Terrazzo Floor',
      'Speckled chips set into close-packed cells.',
      'voronoi-cells',
      'still',
      'petri-bloom',
      220,
      ACCUM_OFF,
      'light',
    ],
    [
      'carlton',
      'Carlton',
      'The bookcase: loud slabs stacked at angles.',
      'layers',
      'drift',
      'folktotem',
      80,
      ACCUM_OFF,
      'light',
    ],
    [
      'confetti',
      'Confetti',
      'Party flock: bright shapes wheeling as one, trailing glitter.',
      'murmuration',
      'flock',
      'praystation',
      220,
      accum(4, 0.05),
      'heavy',
    ],
    [
      'bel-air',
      'Bel Air',
      'Round shapes packed and turning, a holiday lobby.',
      'circlepack',
      'orbit',
      'persona-stock',
      130,
      ACCUM_OFF,
      'light',
    ],
  ],
  engraved: [
    [
      'haeckel-plate',
      'Haeckel Plate',
      'Kunstformen: engraved organisms packed edge to edge.',
      'circlepack',
      'still',
      'persona-haeckel',
      70,
      ACCUM_OFF,
      'light',
    ],
    [
      'radiolaria',
      'Radiolaria',
      'Glass skeletons turning in a slow ring, a faint wake behind.',
      'radial',
      'orbit',
      'cyanotype',
      64,
      accum(8, 0.04),
      'medium',
    ],
    [
      'herbarium',
      'Herbarium',
      'Pressed specimens: an L-system branch drawn in hairline.',
      'lsystem',
      'drift',
      'sepia-plate',
      120,
      ACCUM_OFF,
      'light',
    ],
    [
      'copper-reef',
      'Copper Reef',
      'Diffusion-limited growth, accreting in engraved line.',
      'dla',
      'mold',
      'lithograph',
      200,
      ACCUM_OFF,
      'medium',
    ],
    [
      'mycelium',
      'Mycelium',
      'Space-colonising threads finding food in the dark.',
      'colonize',
      'mold',
      'sepia-plate',
      160,
      ACCUM_OFF,
      'medium',
    ],
    [
      'plankton',
      'Plankton',
      'A drifting bloom of engraved microlife, glowing faintly.',
      'murmuration',
      'flock',
      'tidepool',
      180,
      accum(6, 0.05),
      'heavy',
    ],
    [
      'specimen',
      'Specimen',
      'The cabinet: one specimen per cell, upright.',
      'grid',
      'still',
      'lithograph',
      48,
      ACCUM_OFF,
      'light',
    ],
  ],
  // The first chapter's family (#1854): pigment, bone and carbon, placed once and left alone — every
  // motion is still or a slow lean, and only the pit keeps an after-image (the wall remembering).
  marks: [
    [
      'ochre-hand',
      'Ochre Hand',
      'Blown pigment: a hand held to the wall, sprayed around, left as a ghost.',
      'poisson',
      'still',
      'ochre-wall',
      44,
      ACCUM_OFF,
      'light',
    ],
    [
      'tally-row',
      'Tally Row',
      'Notches in rows on bone: somebody counted something here, and meant it.',
      'stratified',
      'still',
      'bone-dust',
      88,
      ACCUM_OFF,
      'light',
    ],
    [
      'ring-dance',
      'Ring Dance',
      'Rings around a centre, turning at the speed of a ceremony — which is barely.',
      'radial',
      'orbit',
      'ochre-wall',
      56,
      ACCUM_OFF,
      'light',
    ],
    [
      'dot-chant',
      'Dot Chant',
      'Finger dots dabbed one breath apart: a chant you can count.',
      'grid',
      'still',
      'bone-dust',
      96,
      ACCUM_OFF,
      'light',
    ],
    [
      'rain-line',
      'Rain Line',
      'Falling strokes on a dark ground: weather, remembered indoors.',
      'flow',
      'drift',
      'ochre-wall',
      64,
      ACCUM_OFF,
      'light',
    ],
    [
      'sun-sign',
      'Sun Sign',
      'Rayed suns packed shoulder to shoulder, none of them touching.',
      'circlepack',
      'still',
      'bone-dust',
      48,
      ACCUM_OFF,
      'light',
    ],
    [
      'spear-sign',
      'Spear Sign',
      'One barbed sign repeated along a border: this far, no further.',
      'random',
      'drift',
      'bone-dust',
      36,
      ACCUM_OFF,
      'light',
    ],
    [
      'pigment-pit',
      'Pigment Pit',
      'The grinding hollow: marks made here leave an after-image — the wall remembers.',
      'gaussian',
      'still',
      'ochre-wall',
      54,
      accum(12, 0.03),
      'medium',
    ],
  ],
  // #2107 (Matt, 2026-11-18) — the techno, pixel and organic families (docs/design/chapter-voices-drafts-2107.md)
  techno: [
    [
      'telemetry',
      'Telemetry',
      'Numbers stream past in strict lanes: the dashboard reading itself out loud.',
      'rails',
      'flow',
      'transit',
      300,
      ACCUM_OFF,
      'light',
    ],
    [
      'cockpit',
      'Cockpit',
      'Brackets and needles locked to the grid, ticking over while nothing moves.',
      'grid',
      'still',
      'transit',
      220,
      ACCUM_OFF,
      'light',
    ],
    [
      'sleeve',
      'Sleeve',
      'The back of a record sleeve: icons stacked to the edge, not one wasted inch.',
      'stratified',
      'still',
      'transit',
      360,
      ACCUM_OFF,
      'light',
    ],
    [
      'warehouse',
      'Warehouse',
      'Marks circle the floor at a steady tempo, lit for a moment and gone.',
      'radial',
      'orbit',
      'glitch',
      240,
      accum(4, 0.05),
      'medium',
    ],
    [
      'carrier',
      'Carrier Wave',
      'The signal before the message: a sweep across the field, again and again.',
      'flow',
      'drift',
      'glitch',
      280,
      ACCUM_OFF,
      'light',
    ],
    [
      'test-card',
      'Test Card',
      'The calibration chart: every shape in its box, waiting for the broadcast.',
      'circlepack',
      'still',
      'transit',
      120,
      ACCUM_OFF,
      'light',
    ],
  ],
  pixel: [
    [
      'sprite-sheet',
      'Sprite Sheet',
      'Every frame of the walk laid out in rows, square for square.',
      'grid',
      'still',
      'glitch',
      200,
      ACCUM_OFF,
      'light',
    ],
    [
      'bit-rot',
      'Bit Rot',
      'Blocks slip a row at a time, the file going soft at the edges.',
      'random',
      'drift',
      'persona-menkman',
      260,
      ACCUM_OFF,
      'light',
    ],
    [
      'scanline',
      'Scanline',
      'The CRT pass: squares lit in bands, top to bottom, forever.',
      'stratified',
      'flow',
      'glitch',
      300,
      ACCUM_OFF,
      'light',
    ],
    [
      'macroblock',
      'Macroblock',
      'The keyframe missed: big blocks smear where the motion should be.',
      'gaussian',
      'drift',
      'persona-menkman',
      180,
      accum(4, 0.05),
      'medium',
    ],
    [
      'pixel-swarm',
      'Pixel Swarm',
      'A flock drawn at 16 by 16: every bird a counted square.',
      'random',
      'flock',
      'glitch',
      220,
      ACCUM_OFF,
      'medium',
    ],
    [
      'save-point',
      'Save Point',
      'A few bright pixels, far apart, holding still until you come back.',
      'poisson',
      'still',
      'glitch',
      40,
      ACCUM_OFF,
      'light',
    ],
    [
      'game-of-life',
      'Game of Life',
      'Squares born and dying by four rules on the grid.',
      'ca',
      'still',
      'persona-menkman',
      300,
      ACCUM_OFF,
      'light',
    ],
  ],
  organic: [
    [
      'hyphae',
      'Hyphae',
      'Threads under the soil, reaching food by the shortest living route.',
      'colonize',
      'still',
      'persona-oxman',
      160,
      ACCUM_OFF,
      'light',
    ],
    [
      'tide-pool',
      'Tide Pool',
      'Blobs drift in a shallow pool, bumping and settling.',
      'poisson',
      'drift',
      'tidepool',
      90,
      ACCUM_OFF,
      'light',
    ],
    [
      'slime-mould',
      'Slime Mould',
      'The forager that maps a city: marks crawl toward food and leave a trail.',
      'random',
      'mold',
      'persona-oxman',
      200,
      accum(8, 0.04),
      'medium',
    ],
    [
      'lichen',
      'Lichen',
      'Slow crusts spreading across stone, a millimetre a year.',
      'dla',
      'still',
      'persona-oxman',
      140,
      ACCUM_OFF,
      'light',
    ],
    [
      'kelp-bed',
      'Kelp Bed',
      'Fronds leaning together in one long current.',
      'flow',
      'flow',
      'tidepool',
      120,
      ACCUM_OFF,
      'light',
    ],
    [
      'spore-cloud',
      'Spore Cloud',
      'A puff of spores scatters, settles, and begins again.',
      'gaussian',
      'scatter',
      'persona-oxman',
      220,
      accum(4, 0.05),
      'medium',
    ],
  ],
};

const records = assetRecords(ASSETS);
// #2000 — the family wardrobe draw reads from the catalogue minus the
// poem-only union (POEM_ONLY_STAMP_IDS, the same set every other surface
// excludes by — #2000: kana ∪ kanji; #2002: the union grew by the Latin,
// serif and ornament packs, and the draw reads the grown set so no
// poem-only stamp of any slice can enter a family wardrobe). The full
// `records` above stay as they are; only the draw's source narrows (see
// familyPool).
// #2150 — the wardrobe draw also excludes the glyphs that are not FIELD
// stamps: the solo text stamps and the pixel letter-anatomy emblems (Q4).
// The caps/digits arrive via the union itself (placement grew by
// LETTER_STAMP_IDS), so no family wardrobe can wear a solo glyph either way.
// A redraw takes the seat of the mark it stands in for. The two spirals and the hatch that came with the redraws are left to the
// rolls, so every voice wears what it wore.
const wardrobeRecords = records.filter(
  (r) =>
    !Object.hasOwn(REDRAWN, r.id) &&
    !['line_spiral_02', 'line_spiral_03', 'line_hatch_03'].includes(r.id) &&
    !POEM_ONLY_STAMP_IDS.has(r.id) &&
    !SOLO_TEXT_STAMP_IDS.includes(r.id) &&
    !PIXEL_LETTER_ANATOMY_IDS.includes(r.id),
);
const hash = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0 || 1;
};

/** An S3-coherent pool of `n` assets for a family voice, drawn deterministically from the voice id. */
function familyPool(id, categories, styles, n = 8) {
  // #1998 excluded the kanji half of the poem-only stamps at this draw,
  // and deliberately left the kana half among the candidates: removing
  // them re-draws every affected wardrobe, a behaviour change of its own.
  // #2000 makes that change deliberately. The candidates come from
  // wardrobeRecords, so no poem-only stamp — kana or kanji — can enter a
  // family wardrobe. A poem-only member is dead weight on stage: the live
  // pool excludes those ids even when a voice enables them (liveResolve),
  // so the voice silently renders on fewer marks than it wears — zurich
  // wore 7 kana of 8 and rendered on typ_W alone.
  const ids = assetsWhere(wardrobeRecords, { categories, styles }).sort();
  const rng = mkRng(hash(`voice:${id}`));
  const out = [];
  const left = [...ids];
  while (out.length < n && left.length) out.push(left.splice(Math.floor(rng() * left.length), 1)[0]);
  return out;
}
const toAssets = (ids) => Object.fromEntries(ids.map((id) => [id, true]));
const body = (mode, count, motionId, acc) => ({
  mode,
  count,
  particleCount: Math.min(count, 500),
  scale: [0.3, 1.3],
  rotate: [-90, 90],
  alpha: [55, 100],
  zTiers: 3,
  jitter: 12,
  density: 72,
  bleed: false,
  mirror: false,
  overlap: true,
  ...motion(motionId),
  ...acc,
});

const promoted = PROMOTED.map(([id, title, motionId, paletteId, categories, count, acc, costTier, fx]) => {
  const stub = STUB_VOICES.find((v) => v.id === id);
  const styles = [...voiceStyles(id)]; // #2045 — the definition's own style, not a column of this table
  return {
    id,
    name: stub.name,
    title,
    vibe: stub.vibe,
    glyph: stub.glyph,
    kind: 'promoted',
    family: null,
    blendSeconds: 2,
    palette: sky(paletteId),
    paletteId,
    params: { ...body(id, count, motionId, acc), ...(id === 'totem' ? TOTEM_SETUP : null) }, // #3022: dealt or pressed, the same field
    fx: { grain: 0, vignette: false, posterize: false, edge: false, glow: 0, contrast: 1, ...fx },
    assets: toAssets(fullShapeSet(stub)),
    categories,
    styles,
    accumulation: acc.accumulation === true,
    costTier,
  };
});

const variants = Object.entries(VARIANTS).flatMap(([family, rows]) =>
  rows.map(([id, title, vibe, mode, motionId, paletteId, count, acc, costTier]) => ({
    id,
    name: id,
    title,
    vibe,
    glyph: family,
    kind: 'family',
    family,
    blendSeconds: 2,
    palette: sky(paletteId),
    paletteId,
    params: body(mode, count, motionId, acc),
    fx: { grain: family === 'grunge' ? 0.4 : 0, vignette: family === 'engraved', posterize: family === 'memphis' },
    assets: toAssets(familyPool(id, FAMILY_PAIRING[family], [family])),
    categories: FAMILY_PAIRING[family],
    styles: [family],
    accumulation: acc.accumulation === true,
    costTier,
  })),
);

const flagships = FLAGSHIP_VOICES.map((def) => ({
  def, // the flagship object itself — same reference, never cloned or edited
  kind: 'flagship',
  categories: FLAGSHIP_META[def.id].categories,
  styles: [...voiceStyles(def.id)], // #2045 — a view over the definition-level style (two styles stay two)
  costTier: FLAGSHIP_META[def.id].costTier,
  accumulation: def.params.accumulation === true,
}));

/**
 * The deck: one record per dealable voice — `{ id, kind, def, categories, styles, accumulation, costTier }`. `def` is
 * a kc-voice/1 definition resolveVoiceState accepts; for a flagship it IS the FLAGSHIP_VOICES entry.
 */
export const VOICE_DECK = Object.freeze([
  ...flagships.map((f) => ({ id: f.def.id, ...f })),
  ...[...promoted, ...variants].map((def) => ({
    id: def.id,
    kind: def.kind,
    def,
    categories: def.categories,
    styles: def.styles,
    accumulation: def.accumulation,
    costTier: def.costTier,
  })),
]);

export const VOICE_DECK_COUNT = VOICE_DECK.length;

/** A deck voice by id (null when unknown). */
export function deckVoice(id) {
  return VOICE_DECK.find((v) => v.id === id) || null;
}
