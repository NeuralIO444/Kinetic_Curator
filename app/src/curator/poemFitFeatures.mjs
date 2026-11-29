// curator/poemFitFeatures.mjs — #2570: the POEM-FIT feature universe.
//
// Draft #3 of the XGBoost expansion (Matt, 2026-11-27; built 2026-11-29): a tree head that
// scores poem/stage FIT for the standing poem's critical pass (#2151 — LOIS and DAVIS request
// revisions when a standing poem reads empty or crowded; today that judgment is the register
// heuristic in fieldRevision.mjs). The head rides the same rails as the shipped heads: the
// voice heads' categorical discipline (voiceFeatures.mjs — categoricals at the top level,
// versioned separately from every other universe) extended with the stage-context quantities
// the draft names. This module is the ONE definition of that universe: the app walks a
// poem-fit head over exactly the vectors this function builds, and the offline trainer
// (studio/train_poem_fit_head.py, fed by studio/poemFitRows.mjs) binds its columns to
// poemFitFeatureNames() and encodes its training rows through this same function — the A2
// law: a feature exists only if both sides compute it the same way.
//
// The pairing a vector describes is { form, stage?, doctrine? }:
//   form     the standing poem's materialized form (poets/fieldForm.js's shape: poetId,
//            pieceId, layout, aspect, stamps, script) — the poem itself.
//   stage    the stage context at judgment time, every field optional: population (marks
//            standing on the stage), dwellMs (how long this form has stood), typeAreaShare
//            (the poem's ink as a share of the frame).
//   doctrine the requesting doctrine seat when a revision record names one ('carson' reads
//            the cover pole, 'ashworth' the interior — fieldRevision.mjs's seats).
//
// Encoding law (the walker's conventions, shared with the voice, decision and K-deal
// universes): categoricals live at the top level (an absent one fails every '=' split test);
// numerics live in the `num` block under their full name (an absent one walks as 0). Any
// readable subset of a pairing yields a valid vector, and absence is one consistent fact on
// both sides of the train/walk boundary.
//
// Bump POEMFIT_FEATURES_VERSION whenever a name, a meaning or an encoding rule changes:
// heads declare the features they split on, validation binds those names to this universe,
// and a stale head's names falling out of the universe neutralizes the poemfit section
// rather than walking a lie.

import { findPoetPiece } from '../poets/fieldForm.js';

/** The poem-fit feature-universe version. The trainer stamps it into every poemfit entry it trains. */
export const POEMFIT_FEATURES_VERSION = 1;

/** Categorical poem-fit features (top level of the vector): the voice family the poem stands
 * in (its poet), the register its piece stands at, the layout it was dealt in, the script
 * face it stands in, and the doctrine seat that read it, when a record names one. */
export const POEMFIT_CATEGORICALS = Object.freeze(['poet', 'register', 'layout', 'script', 'doctrine']);
/** Numeric poem-fit features (the vector's `num` block, by bare key): the poem's own length
 * and density, and the stage-context measures the draft names — poem length/density against
 * stage population, dwell time, and type area share. */
export const POEMFIT_NUMERICS = Object.freeze([
  'lines',
  'words',
  'chars',
  'density',
  'stamps',
  'stagePopulation',
  'populationRatio',
  'dwellMs',
  'typeAreaShare',
  'aspect',
]);

/** The feature names a poem-fit head may declare, in binding order: the categoricals, then
 * `num.<key>` for each numeric. The trainer binds its columns to exactly this universe;
 * anything outside it is a head the app cannot score honestly. */
export function poemFitFeatureNames() {
  return [...POEMFIT_CATEGORICALS, ...POEMFIT_NUMERICS.map((k) => `num.${k}`)];
}

const finite = (x) => typeof x === 'number' && Number.isFinite(x);
const list = (x) => (Array.isArray(x) ? x : []);

/**
 * One poem/stage pairing → its feature vector, in the walker's shape
 * ({ ...categoricals, num: {...} }). Reads the standing form and its piece (the poem supply
 * is the source of the poem's length, density and register — poets/fieldForm.js), plus the
 * stage context the caller supplies. Every field is optional; what is absent stays absent
 * (the encoding law). A pairing whose piece the supply does not know still yields the
 * form-side vector — the register/length facts are the piece's, and without the piece they
 * are honestly absent, never invented.
 */
export function poemFitFeatures(pairing) {
  const p = pairing && typeof pairing === 'object' ? pairing : {};
  const form = p.form && typeof p.form === 'object' ? p.form : {};
  const stage = p.stage && typeof p.stage === 'object' ? p.stage : {};
  const out = { num: {} };
  if (typeof form.poetId === 'string' && form.poetId) out.poet = form.poetId;
  if (typeof form.layout === 'string' && form.layout) out.layout = form.layout;
  if (typeof form.script === 'string' && form.script) out.script = form.script;
  const doctrine =
    typeof p.doctrine === 'string' && p.doctrine
      ? p.doctrine
      : p.revision && typeof p.revision.doctrine === 'string' && p.revision.doctrine
        ? p.revision.doctrine
        : null;
  if (doctrine) out.doctrine = doctrine;
  const piece =
    typeof form.poetId === 'string' && typeof form.pieceId === 'string'
      ? findPoetPiece(form.poetId, form.pieceId)
      : null;
  if (piece) {
    out.register = typeof piece.register === 'string' && piece.register ? piece.register : 'deck';
    const lines = list(piece.lines).filter((l) => typeof l === 'string');
    const words = lines.reduce((n, l) => n + l.split(/\s+/).filter(Boolean).length, 0);
    out.num.lines = lines.length;
    out.num.words = words;
    out.num.chars = lines.reduce((n, l) => n + l.length, 0);
    if (finite(piece.density)) out.num.density = piece.density;
  }
  const stamps = list(form.stamps);
  if (stamps.length) out.num.stamps = stamps.length;
  if (finite(form.aspect)) out.num.aspect = form.aspect;
  if (finite(stage.population)) {
    out.num.stagePopulation = stage.population;
    if (stamps.length && stage.population > 0) out.num.populationRatio = stamps.length / stage.population;
  }
  if (finite(stage.dwellMs)) out.num.dwellMs = stage.dwellMs;
  if (finite(stage.typeAreaShare)) out.num.typeAreaShare = stage.typeAreaShare;
  return out;
}
