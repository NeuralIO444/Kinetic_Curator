// pigmentStrata.mjs — PG3 (#2763): declare PAINT / LIGHT per system in the strata record.
//
// Phase PG3 of the pigment program (docs/design/loot-gaps-spec.md §2, parent issue
// 2361; site census in docs/design/pigment-survey.md §1, §2, §6). Data declarations
// only: no rendering path is changed here.
//
// Rulings carried (2026-11-18, Q1–Q4; 2026-12-09, L1):
//   - PAINT    deposited material (ink, wet deposits that soak and stain) mixes
//              spectrally via Kubelka–Munk (gl/pigmentKM.mjs, gl/pigmentPaint.mjs).
//              Declared per system, never a global switch.
//   - LIGHT    ACCUM trails, glow, bloom, and frame-level dissolves add/blend as
//              light and are never touched by spectral pigment mixing.
//   - MULTIPLY Riso overprint (engine/risoFinish.mjs, #2008) stays plain multiply,
//              explicitly NOT spectral (Matt, 2026-12-09, ruling L1).
//
// Ambiguous PG0 sites (A1–A9 in docs/design/pigment-survey.md §4) are intentionally
// NOT declared here: they wait for Matt's rulings and must not be silently decided.

/** The closed vocabulary of colour-mix laws declared per system. */
export const COLOR_MIX_LAWS = Object.freeze(['PAINT', 'LIGHT', 'MULTIPLY']);

/** The closed vocabulary of strata bands a colour-mix system belongs to. */
export const COLOR_MIX_STRATA = Object.freeze(['content', 'fx', 'accum', 'composite']);

/**
 * Per-system PAINT / LIGHT / MULTIPLY declarations in the strata record.
 * Every ruled system from PG0 (docs/design/pigment-survey.md §1, §2, §6) carries an
 * explicit declaration; undeclared systems fail closed in colorMixLawFor /
 * assertAllSystemsDeclared.
 */
export const STRATA_COLOR_MIX_SYSTEMS = Object.freeze({
  'wet-deposits': Object.freeze({
    id: 'wet-deposits',
    stratum: 'content',
    law: 'PAINT',
    spectral: true,
    surveyRef: Object.freeze(['P2', 'P3']),
    module: 'gl/vortex.mjs',
    note: 'Deposited wet layer reflectance and ACCUM pigDep absorption — already Kubelka–Munk (#1811).',
  }),
  'wet-over-composite': Object.freeze({
    id: 'wet-over-composite',
    stratum: 'content',
    law: 'PAINT',
    spectral: true,
    surveyRef: Object.freeze(['P8']),
    module: 'gl/accum.mjs',
    note: 'OVER_WET_FS two-deposit blend while wet mask is active (PG4 migration candidate).',
  }),
  'dish-pigment': Object.freeze({
    id: 'dish-pigment',
    stratum: 'content',
    law: 'PAINT',
    spectral: true,
    surveyRef: Object.freeze(['P4', 'P5']),
    module: 'engine/dishPigment.mjs',
    note: 'Dish body contact pigment trade and #287 neighbour leak on shared leakRgb (PG4 migration candidate).',
  }),
  'ground-lean': Object.freeze({
    id: 'ground-lean',
    stratum: 'content',
    law: 'PAINT',
    spectral: true,
    surveyRef: Object.freeze(['P6']),
    module: 'engine/kernel/color/index.js',
    note: 'GROUND lean applyLean — mark colour mixing toward ground tile pigment (PG2 proof site).',
  }),
  'dish-creature-drying': Object.freeze({
    id: 'dish-creature-drying',
    stratum: 'content',
    law: 'PAINT',
    spectral: true,
    surveyRef: Object.freeze(['P7']),
    module: 'engine/dishCreature.js',
    note: 'Dish creature wet slime drying toward palette ink (PG4 migration candidate).',
  }),
  'riso-overprint': Object.freeze({
    id: 'riso-overprint',
    stratum: 'fx',
    law: 'MULTIPLY',
    spectral: false,
    surveyRef: Object.freeze(['P9']),
    module: 'engine/risoFinish.mjs',
    note: 'Riso overprint finish (#2008) — plain multiply, NOT spectral (Matt, 2026-12-09, ruling L1).',
  }),
  accum: Object.freeze({
    id: 'accum',
    stratum: 'accum',
    law: 'LIGHT',
    spectral: false,
    surveyRef: Object.freeze(['L1']),
    module: 'gl/accum.mjs',
    note: 'ACCUM additive feedback trails — exposure semantics, never touched by spectral mixing.',
  }),
  glow: Object.freeze({
    id: 'glow',
    stratum: 'accum',
    law: 'LIGHT',
    spectral: false,
    surveyRef: Object.freeze(['L1']),
    module: 'gl/accum.mjs',
    note: 'Additive glow and audio-driven glow — LIGHT, never touched by spectral mixing.',
  }),
  bloom: Object.freeze({
    id: 'bloom',
    stratum: 'accum',
    law: 'LIGHT',
    spectral: false,
    surveyRef: Object.freeze(['L1']),
    module: 'gl/accum.mjs',
    note: 'Mip-chain bloom additive halo/core — LIGHT, never touched by spectral mixing.',
  }),
  'palette-mix-dissolve': Object.freeze({
    id: 'palette-mix-dissolve',
    stratum: 'composite',
    law: 'LIGHT',
    spectral: false,
    surveyRef: Object.freeze(['L2']),
    module: 'gl/paletteMix.mjs',
    note: 'Two-deck rendered-frame palette dissolve — frame light, not deposited material.',
  }),
});

/** Sorted list of every system id declared in the strata record. */
export const STRATA_SYSTEM_IDS = Object.freeze(Object.keys(STRATA_COLOR_MIX_SYSTEMS).sort());

/** PG0 §4 ambiguous sites — explicitly undeclared until Matt rules on each one. */
export const AMBIGUOUS_PG0_REFS = Object.freeze(['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9']);

/**
 * Look up the declared colour-mix law for one system.
 * Fails closed (throws RangeError) if the system is undeclared or invalid.
 */
export function colorMixLawFor(systemId, table = STRATA_COLOR_MIX_SYSTEMS) {
  if (!table || !Object.prototype.hasOwnProperty.call(table, systemId)) {
    throw new RangeError(`[pigmentStrata] undeclared colour-mix system: "${String(systemId)}"`);
  }
  const entry = table[systemId];
  if (!entry || !COLOR_MIX_LAWS.includes(entry.law)) {
    throw new RangeError(`[pigmentStrata] invalid law for "${String(systemId)}": ${String(entry?.law)}`);
  }
  return entry.law;
}

/**
 * Validate that every named system carries a well-formed PAINT / LIGHT / MULTIPLY
 * declaration in `table`. Throws on the first undeclared or inconsistent system.
 */
export function assertAllSystemsDeclared(systemIds, table = STRATA_COLOR_MIX_SYSTEMS) {
  if (!Array.isArray(systemIds) || systemIds.length === 0) {
    throw new TypeError('[pigmentStrata] systemIds must be a non-empty array');
  }
  for (const id of systemIds) {
    const law = colorMixLawFor(id, table);
    const entry = table[id];
    if (entry.id !== id) {
      throw new RangeError(`[pigmentStrata] mismatched entry id "${entry.id}" for key "${id}"`);
    }
    if (!COLOR_MIX_STRATA.includes(entry.stratum)) {
      throw new RangeError(`[pigmentStrata] invalid stratum "${entry.stratum}" for "${id}"`);
    }
    const expectSpectral = law === 'PAINT';
    if (entry.spectral !== expectSpectral) {
      throw new RangeError(
        `[pigmentStrata] spectral flag mismatch for "${id}": law=${law} requires spectral=${expectSpectral}`,
      );
    }
  }
  return true;
}
