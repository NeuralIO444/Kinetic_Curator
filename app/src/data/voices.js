// Mode personas (#280) — curated voices for the instrument.
//
// A voice is a COMPLETE state: palette, full layout params, an FX chain
// description, and asset selection. Loading a chip always lands somewhere
// beautiful; the performer's hands take it from there.
//
// Four flagships are fully voiced. The remaining modes are stubs — their
// chips keep the current mode-switch behavior until they are voiced later.
//
// Voice state shape:
//   {
//     params:  { ...DEFAULT_LAYOUT_PARAMS, ...overrides },  // complete
//     palette: { bg, ink, swatches[8] },                    // complete
//     fx:      { grain 0..1, vignette, posterize, edge, glow 0..1, contrast },
//     assets:  'all' | { [assetId]: boolean },
//   }
//
// Motion knobs: `jitter` is placement-static (baked once per layout, it cannot
// shimmer); `lifeDrift` is the per-frame shimmer/breath scale (liveLoop) — tune
// a chip's liveliness with lifeDrift, not jitter.
//
// The fx chain is authored data: glow/fade/tunnel/prism ride on the
// accumulation params the live engine already understands (accumulationOptics
// etc.), so those ARE wired. Grain / vignette / posterize / edge / contrast
// are declarative for now — captured, interpolated through MIX, and ready
// for the global post-pass when it lands.

import {
  DEFAULT_LAYOUT_PARAMS,
  PARAM_SPEC,
  MODE_IDS,
  STAMP_KEYS,
  DRIP_KEYS,
  validateLayoutParams,
} from './layout-modes.js';
import { normalizeHex, resolvePalette } from './palettes.js';

/** Swatch slots per voice palette — matches the 8-slot catalog shape. */
export const VOICE_SWATCH_COUNT = 8;

/** Default FX chain — photographic-neutral. */
export const DEFAULT_FX = {
  grain: 0,
  vignette: false,
  posterize: false,
  edge: false,
  glow: 0,
  contrast: 1.0,
};

/** Cycle a short accent list out to 8 swatch slots. */
function swatches8(colors) {
  const clean = colors.map((c) => normalizeHex(c) || '#888888');
  const out = [];
  for (let i = 0; i < VOICE_SWATCH_COUNT; i++) out.push(clean[i % clean.length]);
  return out;
}

/**
 * The three flagship voices. `blendSeconds` is the voice's signature MIX
 * length — Night Migration blends long, Chrome Parade cuts on the beat,
 * Deep Water dissolves over ten seconds.
 */
// #516 motion factors — each flagship's chip idea as numbers on EXISTING params
// (all lerped by MIX, no mixer change): drift = lifeDrift, flow = noiseSpeed,
// windPush = wind, flockEnergy = swarmCohesion + damping + gravityWells,
// breathSwell = breath + metabolism, audioAnswer = audioModDepth/ScaleMod/AlphaMod,
// behaveCut = behave (an enum: cuts at t>0 by the spine-E rule). Values are
// taste-adjustable on play.
export const FLAGSHIP_VOICES = [
  {
    id: 'swarm',
    name: 'SWARM',
    title: 'Night Migration',
    vibe: 'Starlings over a marsh at dusk — ten thousand wings, one mind.',
    glyph: 'swarm',
    blendSeconds: 4,
    palette: {
      bg: '#0A0E1A',
      ink: '#F8FAFC',
      swatches: swatches8(['#22D3EE', '#F59E0B', '#E879F9', '#F8FAFC']),
    },
    params: {
      mode: 'swarm',
      count: 160,
      scale: [0.3, 1.1],
      rotate: [-180, 180],
      alpha: [60, 100],
      zTiers: 4,
      jitter: 24,
      density: 55,
      bleed: false,
      mirror: false,
      overlap: true,
      blendMode: 'screen',
      hueRotate: 0,
      paletteShift: 'auto',
      accumulation: true,
      accumulationFade: 4, // #743 second cut
      accumulationOptics: 0.18,
      accumulationTunnel: 0,
      accumulationPrism: 0,
      noiseFreq: 0.005,
      noiseSpeed: 0.5,
      displacement: 0,
      particleCount: 120,
      swarmCohesion: 0.6, // slider max — past this the flock is one blob (#272)
      gravityWells: 2.5,
      damping: 0.95,
      breath: 0.3, // #516 SWARM breathes as one body
      metabolism: 0.5,
      body: 3,
      flap: 0.35,
      tight: 0.55,
      wind: 1,
      symmetry: 'none',
      behave: 'flock',
      contactRadius: 0,
      contactRestitution: 0.5,
      contactRepel: 0,
      contactMode: 'none',
      collideMask: 0xffffffff,
      audioModDepth: 0.65,
      audioScaleMod: 0.45,
      audioAlphaMod: 0.25,
      lifeDrift: 0.35,
    },
    fx: { grain: 0.35, vignette: true, posterize: false, edge: false, glow: 0.2, contrast: 1.0 },
    assets: {
      dot_single_01: true,
      org_petal_01: true,
      org_leaf_01: true,
      line_swoosh_01: true,
    },
  },
  {
    id: 'hype',
    name: 'HYPE',
    title: 'Chrome Parade',
    vibe: 'Rave flyer meets TE product launch — bold graphic moth organisms, unapologetic color on black.',
    glyph: 'hype',
    blendSeconds: 0.8,
    palette: {
      bg: '#000000',
      ink: '#FFE600',
      swatches: swatches8(['#FF2D78', '#00E5FF', '#FFE600', '#7C3AED']),
    },
    params: {
      mode: 'hype',
      count: 90,
      scale: [1.2, 2.6],
      rotate: [-70, 70],
      alpha: [85, 100],
      zTiers: 3,
      jitter: 30,
      density: 70,
      bleed: false,
      mirror: false,
      overlap: true,
      blendMode: 'screen',
      hueRotate: 0,
      paletteShift: 'band',
      accumulation: true,
      accumulationFade: 3, // short punchy trails — cuts on the beat
      accumulationOptics: 0.5,
      accumulationTunnel: 0,
      accumulationPrism: 0,
      noiseFreq: 0.005,
      noiseSpeed: 0.5,
      displacement: 0,
      particleCount: 90,
      swarmCohesion: 0.3,
      gravityWells: 0.5,
      damping: 0.97,
      breath: 0.4, // #516 HYPE wings swell with the flap
      metabolism: 0.8,
      body: 6,
      flap: 0.85,
      tight: 0.7,
      wind: 1.5,
      symmetry: 'bilateral',
      behave: 'scatter',
      contactRadius: 0,
      contactRestitution: 0.5,
      contactRepel: 0,
      contactMode: 'none',
      collideMask: 0xffffffff,
      audioModDepth: 0.8,
      audioScaleMod: 0.6,
      audioAlphaMod: 0.3,
      lifeDrift: 0.3, // #515: was 0.5 — read as rattle, not pulse
    },
    fx: { grain: 0, vignette: false, posterize: true, edge: true, glow: 0.5, contrast: 1.25 },
    assets: {
      flora_flower_01_r: true,
      flora_vine_01_r: true,
      line_spiral_01_r: true,
      org_petal_01: true,
    },
  },
  {
    id: 'murmuration',
    name: 'MURM',
    title: 'Deep Water',
    vibe: 'Oceanic drift — slow ribbons of light in dark water. The ambient set.',
    glyph: 'deep',
    blendSeconds: 10,
    palette: {
      bg: '#02121A',
      ink: '#A5F3FC',
      swatches: swatches8(['#0EA5E9', '#2DD4BF', '#A5F3FC', '#134E4A']),
    },
    params: {
      mode: 'murmuration',
      count: 320,
      scale: [0.4, 1.0],
      rotate: [-180, 180],
      alpha: [35, 70],
      zTiers: 5,
      jitter: 20,
      density: 75,
      bleed: false,
      mirror: false,
      overlap: true,
      blendMode: 'screen',
      hueRotate: 0,
      paletteShift: 'split',
      accumulation: true,
      accumulationFade: 24, // ~0.96 keep → half-life frames; trails are the subject
      accumulationOptics: 0.25,
      accumulationTunnel: 0.6,
      accumulationPrism: 0.4,
      noiseFreq: 0.005,
      noiseSpeed: 0.3,
      displacement: 0,
      particleCount: 220,
      swarmCohesion: 0.5,
      gravityWells: 0.8,
      damping: 0.99,
      breath: 0.5, // #516 MURM: slow, deep swell
      metabolism: 0.3,
      body: 3,
      flap: 0.3,
      tight: 0.5,
      wind: 0.6,
      symmetry: 'none',
      behave: 'flock',
      contactRadius: 0,
      contactRestitution: 0.5,
      contactRepel: 0,
      contactMode: 'none',
      collideMask: 0xffffffff,
      audioModDepth: 0.5,
      audioScaleMod: 0.35,
      audioAlphaMod: 0.2,
      lifeDrift: 0.15,
    },
    fx: { grain: 0.3, vignette: true, posterize: false, edge: false, glow: 0.25, contrast: 1.0 },
    assets: {
      rad_orbit_01: true,
      rad_rings_01: true,
      hae_tendril_01: true,
      dot_field_01: true,
    },
  },
  // #704 — DARK GLASS: chiaroscuro as a mode you step into with ONE press. The
  // CHIAROSCURO Look (presets.js) and palette (palettes.js) stay separate chips
  // (#555 axes); this voice is the all-axes object (#735) that also brings the
  // cast — four crystalline facets whose inline two-stop ink/accent gradients
  // are the TE-limited gradients of #704 part 2 (palette slots only, so they
  // resolve through the live palette like every flat asset). Params mirror the
  // CHIAROSCURO Look; palette mirrors the CHIAROSCURO catalog entry. The halo
  // FX (#715) is an FX layer, which a voice cannot carry — one extra press.
  {
    id: 'dark-glass',
    name: 'DARK GLASS',
    title: 'Dark Glass', // not 'Chiaroscuro': that name is the Look + palette (TAXONOMY twin rule)
    vibe: 'A few lit facets turning in a dark room — amber glass, one violet light.',
    glyph: 'glass',
    blendSeconds: 3,
    palette: {
      bg: '#0d0a08',
      ink: '#e89b3c',
      swatches: swatches8(['#e89b3c', '#f5c26b', '#c2691f', '#7c5cff', '#5a44c8', '#8a6a3a']),
    },
    params: {
      mode: 'fibonacci',
      count: 24,
      scale: [1.6, 3.0],
      rotate: [-180, 180],
      alpha: [70, 100],
      zTiers: 5,
      // #1129 PR1 — glass body: this voice's instances are translucent bodies;
      // the placement pass flags them and sorts the set back-to-front by
      // z-tier so overlaps composite in depth order.
      glass: true,
      jitter: 42,
      density: 50,
      bleed: false,
      mirror: false,
      overlap: true,
      blendMode: 'normal', // facets occlude; screen would lift the dark ground
      paletteShift: 'zone',
      accumulation: true,
      accumulationFade: 14,
      accumulationOptics: 0.08,
      lifeDrift: 0.1,
      noiseSpeed: 0.1,
      displacement: 8,
      flap: 0.1,
      wind: 0.35,
      behave: 'cruise',
      // #287 bio-drives (every flagship carries both): a slow room-sized breath,
      // the calmest metabolism of the four — glass turns, it does not graze.
      breath: 0.25,
      metabolism: 0.15,
    },
    fx: { grain: 0.15, vignette: true, posterize: false, edge: false, glow: 0.08, contrast: 1.0 },
    assets: {
      xsh07: true, // hex gem — the faceted solid
      xsh01: true, // shard — crisp crystal with a violet edge
      xsh05: true, // twin prism — overlapping planes, depth
      xsh03: true, // radial burst — the soft light source in the room
    },
  },
];

/**
 * Stub voices — the 12 layout tiles. Layout axis only (#555): a tile rides the
 * MIX road (loadStubMode) to change `mode`, and never touches motion, color or
 * shapes. `id` is the layout mode id; `assets` is this mode's curated 4-shape
 * set (the dice/miner cast source). #1771: `wardrobe` is the four more shapes the
 * promoted voice wears (S3-coherent, data/voiceDeck.js) — the SHAPES chip is the
 * full eight, no `slice(0, 4)` ceiling (fullShapeSet).
 * #2150: glyph ids are removed from these sets in place (never filtered
 * downstream — isShapeSetActive is an exact-set identity): stratified, rails
 * and layers lose their typ_* wardrobe letters, abacus loses pxg_arch +
 * typ_Z/typ_6. Abacus keeps stamp_glyph_01 (Q1: a symbol mark) and
 * stamp_num_01 (Q2: a badged graphic) — both stay dealable under the ruling.
 */
export const STUB_VOICES = [
  {
    id: 'random',
    name: 'random',
    glyph: 'rand',
    vibe: 'Static Bloom: channel-surfing between accidents. Confetti TV.',
    assets: ['dot_single_01', 'geo_cross_01', 'line_dash_01', 'dot_confetti_01'],
    wardrobe: ['dot_field_03', 'line_spiral_01_r', 'dot_ring_01', 'line_hatch_02_r'],
  },
  {
    id: 'grid',
    name: 'grid',
    glyph: 'grid',
    vibe: 'Control Room: brutalist order. Swiss grid, every node in its cell.',
    assets: ['geo_square_01', 'geo_hex_01', 'line_solid_01', 'geo_cross_02'],
    wardrobe: ['geo_pent_01', 'geo_octa_01', 'line_step_01', 'geo_diamond_03'],
  },
  {
    id: 'fibonacci',
    name: 'fibonacci',
    glyph: 'phi',
    vibe: 'Nautilus: golden-spiral growth. Sacred geometry, slow reveal.',
    assets: ['flora_flower_01_r', 'line_spiral_01_r', 'rad_rings_01', 'flora_sprig_01_r'],
    wardrobe: ['flora_palm_01_r', 'hae_radiolarian_02_r', 'hae_radiolarian_01_r', 'hae_mycelium_01'],
  },
  {
    id: 'radial',
    name: 'radial',
    glyph: 'rad',
    vibe: 'Radar: sonar pings and target locks. Military calm.',
    assets: ['rad_rings_01', 'rad_orbit_01', 'rad_target_01', 'rad_starburst_01'],
    wardrobe: ['hae_coral_01', 'rad_orbit_dot_01', 'hae_diatom_02_r', 'hae_starfish_01_r'],
  },
  {
    id: 'noise',
    name: 'noise warp',
    glyph: 'noise',
    vibe: 'Bad Reception: warped broadcast, signal decay. Analog horror.',
    assets: ['line_squiggle_01', 'line_zigzag_01', 'line_hatch_01_r', 'dot_field_02'],
    wardrobe: ['dot_field_05', 'scn05', 'scn11', 'scn01'],
  },
  {
    id: 'stratified',
    name: 'stratified',
    glyph: 'strat',
    vibe: 'Sediment: geological layers. Deep time, compressed.',
    assets: ['line_solid_01', 'line_double_01', 'geo_trapezoid_01', 'geo_parallelo_01'],
    wardrobe: ['geo_hex_02'],
  },
  {
    id: 'flow',
    name: 'wave',
    glyph: 'flow',
    vibe: 'River: current lines drifting downstream. Hydrology.',
    assets: ['line_squiggle_02', 'line_swoosh_01', 'org_blob_01', 'hae_tendril_01'],
    wardrobe: ['line_spiral_01_r', 'line_loop_01', 'org_pod_02', 'org_blob_05'],
  },
  {
    id: 'rails',
    name: 'rails',
    glyph: 'rail',
    vibe: 'Transit Map: commuter lines, schedule adherence. Urban systems.',
    assets: ['line_solid_01', 'line_dash_02', 'geo_cross_01', 'line_arrow_01'],
    wardrobe: ['geo_hex_03', 'line_arrow_03', 'line_squiggle_03'],
  },
  {
    id: 'layers',
    name: 'layers',
    glyph: 'z',
    vibe: 'Z-Stack: depth slices, parallax archaeology. Core samples.',
    assets: ['geo_square_02', 'geo_parallelo_01', 'line_double_01', 'geo_halfcircle_01_r'],
    wardrobe: ['geo_hex_01', 'geo_square_01'],
  },
  {
    id: 'ca',
    name: 'cellular',
    glyph: 'ca',
    vibe: 'Petri Dish: cellular colonies on agar. Wet biology.',
    assets: ['org_blob_02', 'dot_field_01', 'org_petal_01', 'dot_single_01'],
    wardrobe: ['dot_field_04', 'dot_confetti_01', 'org_blob_04', 'org_pod_02'],
  },
  {
    id: 'orbit',
    name: 'orbit',
    glyph: 'orbit',
    vibe: 'Planetarium: gravitational ballet. Moons and patience.',
    assets: ['rad_orbit_01', 'rad_orbit_02', 'rad_orbit_dot_01', 'dot_single_01'],
    wardrobe: ['dot_confetti_02', 'rad_rings_03', 'rad_rings_01', 'rad_rings_02'],
  },
  {
    id: 'abacus',
    name: 'abacus',
    glyph: 'abacus',
    vibe: 'Counting House: beads on wires. Arithmetic made visible.',
    assets: ['geo_hex_02', 'stamp_glyph_01', 'stamp_num_01', 'geo_circle_01'],
    wardrobe: ['geo_cross_02'],
  },
  {
    id: 'dla',
    name: 'DLA growth',
    glyph: 'coral',
    vibe: 'Coral Reef: wandering particles stick and crystallize — dendritic arms bloom from a seed. Living geology.', // #834
    assets: ['hae_coral_01', 'hae_mycelium_01', 'hae_tendril_01', 'hae_fern_01'],
    wardrobe: ['hae_diatom_02_r', 'org_blob_04', 'org_lobe_01', 'org_blob_05'],
  },
  {
    id: 'totem',
    name: 'totem',
    glyph: 'totem',
    vibe: 'Cloud Face: a drifting field, and a shape in it you are not sure you saw. LITERAL turns it up.', // #3022
    assets: ['org_blob_01', 'org_blob_02', 'hae_sponge_01_r', 'dot_field_01'],
    wardrobe: ['bio06', 'bio05', 'org_blob_dotted_01', 'org_blob_outline_01'],
  },
  {
    id: 'voronoi-cells',
    name: 'voronoi cells',
    glyph: 'cell',
    vibe: 'True Voronoi: gapless cellular fill. Each mark belongs to one cell.', // #1196
    assets: ['geo_hex_01', 'geo_hex_02', 'dot_field_01', 'org_blob_01'],
    wardrobe: ['dot_field_04', 'geo_burst_02_r', 'dot_confetti_02', 'dot_cluster_01'],
  },
];

/**
 * Motion chips (#555) — the animation axis. Each is a `behave` chip plus a small
 * block of motion numbers (all lerped by MIX); none touches layout, color or
 * shapes. The first-pass values are drafted taste — tune on play. Static modes
 * used to get their calm from the layout tile's motion block (#517); that calm
 * now lives here, chosen independently.
 */
export const MOTION_MODES = [
  {
    id: 'still',
    name: 'still',
    vibe: 'Held breath: barely moving.',
    params: { behave: 'cruise', lifeDrift: 0.08, noiseSpeed: 0.1, wind: 0.3, flap: 0.1, breath: 0 },
  },
  {
    id: 'drift',
    name: 'drift',
    vibe: 'Slow current: everything leans the same way.',
    params: { behave: 'cruise', lifeDrift: 0.3, noiseSpeed: 0.4, wind: 0.8, flap: 0.3, breath: 0.15 },
  },
  {
    id: 'flow',
    name: 'river',
    vibe: 'River: a steady downstream push.',
    params: { behave: 'cruise', lifeDrift: 0.25, noiseSpeed: 0.7, wind: 1.2, flap: 0.4, breath: 0.1 },
  },
  {
    id: 'flock',
    name: 'flock',
    vibe: 'One mind: tight, turning together.',
    params: { behave: 'flock', lifeDrift: 0.35, noiseSpeed: 0.5, wind: 1.0, flap: 0.5, breath: 0.2 },
  },
  {
    id: 'orbit',
    name: 'orbit',
    vibe: 'Planetarium: circling a pull point.',
    params: { behave: 'orbit', lifeDrift: 0.2, noiseSpeed: 0.35, wind: 0.6, flap: 0.35, breath: 0.1 },
  },
  {
    id: 'scatter',
    name: 'scatter',
    vibe: 'Static bloom: restless, no agreement.',
    params: { behave: 'scatter', lifeDrift: 0.3, noiseSpeed: 0.6, wind: 1.0, flap: 0.6, breath: 0 },
  },
  {
    id: 'mold',
    name: 'mold',
    vibe: 'Slow growth: breathing colonies.',
    params: { behave: 'mold', lifeDrift: 0.15, noiseSpeed: 0.2, wind: 0.5, flap: 0.2, breath: 0.5 },
  },
];

/**
 * #2045 (Canon S2) — a voice's STYLE lives with its definition.
 *
 * Until now this file knew nothing about style: a voice's style existed only in data/voiceDeck.js's sidecar
 * tables, so anything reading the definitions directly (the MIX path, the shape sets) was style-blind. This is
 * the one home of that knowledge, in Canon terms (data/canon/styles.js ids); the deck's `styles` is now a view
 * over it. One row per definition in this file — the 4 flagships, then the 15 mode tiles, in file order.
 *
 * A voice may carry more than one style, and the order is the pairing order the deal reads (SWARM is Memphis
 * first, then Japanese). That is the standing shape, not an edge case.
 *
 * Why a table beside the definitions and not a `styles` key on each one: the deck hands the flagship
 * definition out BY REFERENCE (`def` is the FLAGSHIP_VOICES entry itself), so a new key on it would change the
 * bytes of every dealt flagship. The style belongs to the definition; it is declared next to it, here.
 */
export const VOICE_STYLES = Object.freeze({
  // the flagships
  swarm: Object.freeze(['memphis', 'japanese']),
  hype: Object.freeze(['japanese', 'memphis']),
  murmuration: Object.freeze(['op', 'engraved']),
  'dark-glass': Object.freeze(['techno']),
  // the 15 mode tiles
  random: Object.freeze(['memphis', 'op']),
  grid: Object.freeze(['swiss']),
  fibonacci: Object.freeze(['japanese', 'engraved']),
  radial: Object.freeze(['op', 'engraved']),
  noise: Object.freeze(['grunge', 'techno', 'memphis']),
  stratified: Object.freeze(['swiss', 'bauhaus']),
  flow: Object.freeze(['organic', 'japanese', 'memphis']),
  rails: Object.freeze(['swiss', 'memphis']),
  layers: Object.freeze(['bauhaus', 'swiss']),
  ca: Object.freeze(['organic', 'memphis']),
  orbit: Object.freeze(['op']),
  abacus: Object.freeze(['pixel', 'swiss']),
  dla: Object.freeze(['engraved', 'organic']),
  totem: Object.freeze(['organic']),
  'voronoi-cells': Object.freeze(['memphis', 'op', 'organic']),
});

const NO_STYLES = Object.freeze([]);

/**
 * #2045 — the Canon style(s) of a voice definition, by id or by the definition itself (a flagship or a mode
 * tile). Frozen, in pairing order; [] for a voice this file does not define (a user voice, a family variant —
 * a variant's style is its family, data/voiceDeck.js).
 */
export function voiceStyles(defOrId) {
  const id = typeof defOrId === 'string' ? defOrId : defOrId && defOrId.id;
  return (typeof id === 'string' && Object.hasOwn(VOICE_STYLES, id) && VOICE_STYLES[id]) || NO_STYLES;
}

/** #2045 — every voice this file defines with its style(s): `{ id, kind: 'flagship' | 'tile', styles }`, file order. */
export function voiceStyleReport() {
  return [
    ...FLAGSHIP_VOICES.map((v) => ({ id: v.id, kind: 'flagship', styles: voiceStyles(v) })),
    ...STUB_VOICES.map((v) => ({ id: v.id, kind: 'tile', styles: voiceStyles(v) })),
  ];
}

/** #1771 — a promoted stub voice's full wardrobe: the curated four + the four it gained. */
export function fullShapeSet(stub) {
  return [...stub.assets, ...(stub.wardrobe || [])];
}

/**
 * Shape chips (#555) — the assets axis: curated pools, one per flagship voice
 * (4 shapes) and per layout tile (#1771: the promoted voice's full 8-shape wardrobe). A chip swaps the asset pool
 * only, at the press (the live loop's item-morph flies nodes into their new
 * costumes) — never at the end of a MIX.
 */
export const SHAPE_SETS = [
  ...FLAGSHIP_VOICES.map((v) => ({ id: v.id, name: v.name.toLowerCase(), ids: Object.keys(v.assets) })),
  ...STUB_VOICES.map((v) => ({ id: v.id, name: v.name, ids: fullShapeSet(v) })),
];

/** A shape chip reads as active while the enabled pool is exactly its set. */
export const isShapeSetActive = (enabledAssets, set) => {
  const on = Object.keys(enabledAssets || {}).filter((k) => enabledAssets[k]);
  return on.length === set.ids.length && set.ids.every((id) => enabledAssets[id]);
};

// ── #733 shape mixer: off → 1 → 2 → 3 → off, up to four chips on ─────────
/** Chips that may be on at once. A fifth tap is refused, never evicts. */
export const SHAPE_MIX_MAX = 4;

/** The chips that get the 4-state mixer: the 12 layout-costume shape sets. */
export const MIXABLE_SHAPE_IDS = STUB_VOICES.map((v) => v.id);

/**
 * Union of the asset ids the on-chips contribute. Order: SHAPE_SETS order, so
 * the result is deterministic for a given levels map.
 */
export function shapeMixIds(levels) {
  const seen = new Set();
  for (const set of SHAPE_SETS) if (levels?.[set.id] > 0) for (const id of set.ids) seen.add(id);
  return [...seen];
}

/**
 * Normalized pick weights for a levels map { chipId: 1|2|3 }. Each on-chip
 * gives its ids weight `level`; an id in two sets sums its weights FIRST, then
 * everything is divided by the same total so the weights add to 1.
 * Returns null when nothing is on.
 */
export function shapeMixWeights(levels) {
  const w = {};
  let total = 0;
  for (const set of SHAPE_SETS) {
    const lv = levels?.[set.id] || 0;
    if (!(lv > 0)) continue;
    for (const id of set.ids) {
      w[id] = (w[id] || 0) + lv;
      total += lv;
    }
  }
  if (!total) return null;
  for (const id of Object.keys(w)) w[id] /= total;
  return w;
}

/**
 * The mixer's levels are only live while the enabled pool is exactly the
 * union of the on-chips' sets. Any other writer of enabledAssets (asset
 * panel, a voice, import) silently retires them — no invalidation hooks.
 */
export function liveShapeLevels(levels, enabledAssets) {
  const ids = shapeMixIds(levels);
  if (!ids.length) return {};
  const on = Object.keys(enabledAssets || {}).filter((k) => enabledAssets[k]);
  return on.length === ids.length && ids.every((id) => enabledAssets[id]) ? levels : {};
}

/**
 * #2495 — the one line that names a refused fifth chip. `refusal` is the
 * record cycleShapeLevel banks on the cap refusal ({ id }); `levels` is the
 * standing live levels map. The line stands only while the record still
 * describes the stage: the refused chip still off and the mix still full.
 * Anything else — a chip went off, the pool was rewritten, no refusal — is
 * null, so a stale record can never name a state that no longer holds.
 */
export function shapeMixRefusalLine(refusal, levels) {
  if (!refusal || !refusal.id) return null;
  const lv = levels || {};
  const on = Object.values(lv).filter((x) => x > 0).length;
  if (lv[refusal.id] > 0 || on < SHAPE_MIX_MAX) return null;
  const set = SHAPE_SETS.find((x) => x.id === refusal.id);
  if (!set) return null;
  return `${set.name} stays off — shapes full (${on}/${SHAPE_MIX_MAX} on)`;
}

/** A motion chip reads as active while every param it sets is at its value. */
export const isMotionActive = (layoutParams, motion) =>
  Object.entries(motion.params).every(([k, v]) => layoutParams?.[k] === v);

export const FLAGSHIP_VOICE_IDS = FLAGSHIP_VOICES.map((v) => v.id);

/** Resolve a voice definition to a complete, validated voice state. */
export function resolveVoiceState(def) {
  const { params: safe } = validateLayoutParams({ ...DEFAULT_LAYOUT_PARAMS, ...(def.params || {}) });
  const pal = def.palette || {};
  return {
    params: safe,
    palette: {
      bg: normalizeHex(pal.bg) || '#0a0a0a',
      ink: normalizeHex(pal.ink) || '#f0f0e8',
      swatches: swatches8(Array.isArray(pal.swatches) && pal.swatches.length ? pal.swatches : ['#888888']),
    },
    fx: sanitizeFx(def.fx),
    assets: def.assets === 'all' ? 'all' : { ...(def.assets || {}) },
    blendSeconds: Number.isFinite(def.blendSeconds) && def.blendSeconds > 0 ? def.blendSeconds : 2,
    // #1153: an earned voice's layer stack (compact, already sanitized by the shelf); factory voices carry none
    stack: def.stack && typeof def.stack === 'object' ? def.stack : null,
  };
}

/** Clamp a raw fx block to the known shape. */
export function sanitizeFx(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const num01 = (v, d) => (Number.isFinite(Number(v)) ? Math.min(1, Math.max(0, Number(v))) : d);
  return {
    grain: num01(r.grain, DEFAULT_FX.grain),
    vignette: !!r.vignette,
    posterize: !!r.posterize,
    edge: !!r.edge,
    glow: num01(r.glow, DEFAULT_FX.glow),
    contrast: Number.isFinite(Number(r.contrast))
      ? Math.min(3, Math.max(0.25, Number(r.contrast)))
      : DEFAULT_FX.contrast,
  };
}

// ── MIX interpolation ─────────────────────────────────────────────────────
// Numbers and numeric arrays lerp; enums/booleans (and anything else) switch
// at the midpoint — the classic dissolve point. Int-bounded params round.

const INT_KEYS = new Set(
  Object.entries(PARAM_SPEC)
    .filter(([, spec]) => spec.int)
    .map(([k]) => k),
);

function isNumArray(v) {
  return Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === 'number' && Number.isFinite(x));
}

function lerpParamValue(from, to, t) {
  if (typeof from === 'number' && typeof to === 'number') return from + (to - from) * t;
  if (isNumArray(from) && isNumArray(to) && from.length === to.length) {
    return from.map((f, i) => f + (to[i] - f) * t);
  }
  // #1202 — scale is {x:[lo,hi], y:[lo,hi]}; interpolate both axes. A legacy
  // array mixes against a linked pair.
  const fromPair = Array.isArray(from) ? { x: from, y: from } : from;
  const toPair = Array.isArray(to) ? { x: to, y: to } : to;
  if (
    fromPair &&
    toPair &&
    typeof fromPair === 'object' &&
    typeof toPair === 'object' &&
    isNumArray(fromPair.x) &&
    isNumArray(toPair.x)
  ) {
    const lerpAxis = (a, b) =>
      isNumArray(a) && isNumArray(b) && a.length === b.length ? a.map((v, i) => v + (b[i] - v) * t) : t <= 0 ? a : b;
    return {
      x: lerpAxis(fromPair.x, toPair.x),
      y: lerpAxis(fromPair.y ?? fromPair.x, toPair.y ?? toPair.x),
    };
  }
  // Spine E: stop snapping enums at 0.5. At t=0 return `from`; for t>0 return `to`
  // so the live target renders while the held outgoing frame dissolves over it.
  return t <= 0 ? from : to !== undefined ? to : from;
}

function lerpHex(a, b, t) {
  const pa = parseHex(a);
  const pb = parseHex(b);
  if (!pa || !pb) return t < 0.5 ? a : b;
  const c = pa.map((v, i) => Math.round(v + (pb[i] - v) * t));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function parseHex(hex) {
  if (typeof hex !== 'string') return null;
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * Blend two complete voice states. t=0 → from, t=1 → to. The palette
 * crossfades color-by-color; the params crossfade continuously. Enums and
 * assets take the target for t>0 while the loop's GPU hold dissolves the old frame.
 */
export function mixVoiceState(from, to, t) {
  const tc = Math.min(1, Math.max(0, t));
  const params = {};
  const keys = new Set([...Object.keys(from.params || {}), ...Object.keys(to.params || {})]);
  for (const k of keys) {
    // #2924 — a scene without the stamp is drawn without it, from the first mixed frame on
    // #2765 DR2 — an unarmed target Look never inherits DRIP_KEYS during a voiceMix crossfade
    if (tc > 0 && (STAMP_KEYS.includes(k) || DRIP_KEYS.includes(k)) && to.params?.[k] === undefined) continue;
    let v = lerpParamValue(from.params?.[k], to.params?.[k], tc);
    if (INT_KEYS.has(k) && typeof v === 'number') v = Math.round(v);
    params[k] = v;
  }
  const n = Math.max(from.palette?.swatches?.length || 0, to.palette?.swatches?.length || 0, 1);
  const swatches = [];
  for (let i = 0; i < n; i++) {
    swatches.push(
      lerpHex(
        from.palette?.swatches?.[i] ?? from.palette?.swatches?.[0] ?? '#888888',
        to.palette?.swatches?.[i] ?? to.palette?.swatches?.[0] ?? '#888888',
        tc,
      ),
    );
  }
  const fx = {};
  for (const k of Object.keys(DEFAULT_FX)) {
    const f = from.fx?.[k];
    const o = to.fx?.[k];
    fx[k] = typeof f === 'number' && typeof o === 'number' ? f + (o - f) * tc : tc <= 0 ? f : o !== undefined ? o : f;
  }
  return {
    params,
    palette: {
      bg: lerpHex(from.palette?.bg || '#000000', to.palette?.bg || '#000000', tc),
      ink: lerpHex(from.palette?.ink || '#ffffff', to.palette?.ink || '#ffffff', tc),
      swatches,
    },
    fx,
    assets: tc <= 0 ? from.assets : to.assets || from.assets,
    blendSeconds: to.blendSeconds ?? from.blendSeconds ?? 2,
  };
}

/**
 * The render-effective state for one frame: when a voice MIX is in flight,
 * the live loop reads the interpolated state instead of the raw store.
 * Palette comes back as overrides over the current catalog id so
 * resolvePalette keeps working unchanged.
 */
/**
 * Snapshot stops across one MIX. Color feeds the texture atlas (comboKey =
 * asset+ink+accent, #265), which bakes literal hex into pixels; count/
 * particleCount reshape which and how many assets get placed. Either one
 * changing invalidates the atlas, and the live loop holds the last frame
 * while it rebakes — measured on this instrument mid-mix at full per-frame
 * precision: ~85% of frames stall (median 15fps, spikes to 220ms) versus a
 * clean 60fps idle, because color and count both drift every single frame.
 * See docs/ORGANIC_MOTION.md §2.5 — same finding, independently.
 *
 * Stepping the params/palette the resolver sees to a bounded number of
 * snapshots turns that into a handful of brief holds instead of a
 * near-constant freeze. It still reads as evolution, not a jump cut: swarm/
 * hype physics, breathing, and audio-reactivity keep running live at 60fps
 * within each held snapshot — only the MIX's own target position pauses
 * between stops. Step COUNT scales with the mix's own duration (a flat
 * count would make HYPE's 0.8s signature cut choppy or MURM's 10s dissolve
 * needlessly rebake-prone) — ~6 rebakes/second of blend, clamped so a very
 * short or very long mix still gets a sane number of stops. Measured with
 * this: stalls drop from ~85% of frames to under 10%, median frame time
 * back to the clean-idle 16.6ms.
 *
 * This is the pragmatic fix, not the ideal one — ORGANIC_MOTION.md's "keep
 * drawing motion on existing combos while new ones bake" would give fully
 * continuous color with zero freeze, at the cost of the render pipeline
 * tolerating a stale/incomplete atlas (today renderer.mjs throws on a
 * missing cell). Left for that follow-up; this fix needs no pipeline
 * changes and is fully reversible by deleting this function's body.
 */
export function resolveLiveRenderState(s) {
  const mix = s.voiceMix;
  if (!mix || !mix.from || !mix.to) {
    return {
      layoutParams: s.layoutParams,
      paletteId: s.paletteId,
      paletteOverrides: s.paletteOverrides,
    };
  }
  const t = mix.t ?? 0;
  // Always Alive / Spine D: smooth parameter and color lerp at 60fps (no 6-step jitter)
  const mSmooth = mixVoiceState(mix.from, mix.to, t);
  return {
    layoutParams: mSmooth.params,
    paletteId: s.paletteId,
    paletteOverrides: {
      bg: mSmooth.palette.bg,
      ink: mSmooth.palette.ink,
      swatches: mSmooth.palette.swatches,
    },
  };
}

/** Snapshot the current live state as a complete voice state (capture / mix-from). */
export function captureLiveVoiceState(s) {
  const mix = s.voiceMix;
  let params;
  let palette;
  let fx;
  if (mix && mix.from && mix.to) {
    const m = mixVoiceState(mix.from, mix.to, mix.t ?? 0);
    params = m.params;
    palette = m.palette;
    fx = m.fx;
  } else {
    params = { ...s.layoutParams };
    const p = resolvePalette(s.paletteId, s.paletteOverrides, s.userPalettes);
    palette = { bg: p.bg, ink: p.ink, swatches: [...p.swatches] };
    fx = {
      ...DEFAULT_FX,
      glow: Number.isFinite(Number(params.accumulationOptics)) ? Number(params.accumulationOptics) : 0,
    };
  }
  const enabled = s.enabledAssets || {};
  const ids = Object.keys(enabled);
  // #2522 — a null/empty live map means "everything" to the resolver, so it captures as 'all', never as a stored {}.
  const allOn = ids.length === 0 || ids.every((id) => !!enabled[id]);
  return {
    params: validateLayoutParams({ ...DEFAULT_LAYOUT_PARAMS, ...params }).params,
    palette: {
      bg: normalizeHex(palette.bg) || '#0a0a0a',
      ink: normalizeHex(palette.ink) || '#f0f0e8',
      swatches: swatches8(palette.swatches && palette.swatches.length ? palette.swatches : ['#888888']),
    },
    fx: sanitizeFx(fx),
    assets: allOn ? 'all' : { ...enabled },
    blendSeconds: 2,
  };
}

/** True when an id is a flagship voice (#704: not every flagship id is a mode id). */
export function isFlagshipVoiceId(id) {
  return FLAGSHIP_VOICE_IDS.includes(id);
}

/** All mode ids that appear as chips (flagships + stubs). */
export function voiceChipModeIds() {
  return [...FLAGSHIP_VOICE_IDS, ...STUB_VOICES.map((v) => v.id)];
}

// Re-exported for the selfcheck without pulling the store in.
export { MODE_IDS };
