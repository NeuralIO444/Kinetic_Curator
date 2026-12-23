// #592 — sequencing with memory. The CURATE button deals phrases, not
// unrelated rolls: sparse follows sparse, heat follows heat.
//
// A plain uniform roll has no memory, so three presses are three strangers.
// These are row-stochastic transition tables over the DISCRETE choices
// (mode / behave / paletteShift), conditioned on the value that last landed.
// The arc that produces — surprise, develop, return — is the whole point.
//
// Selection, not interpolation: this picks a value, it does not blend toward
// one, so there is no MIX consequence and enums still cut at t>0.

import { MODE_IDS, BEHAVE_MODES, PALETTE_SHIFTS } from '../data/layout-modes.js';

/**
 * Families, and the affinity between them. Rows are BUILT from this rather
 * than hand-typed: a hand-typed 15x15 mode table is 225 numbers nobody can
 * keep summing to 1, and the first edit that broke it would be silent.
 *
 *   self  — land on the same value again. Deliberately small: a press that
 *           changes nothing reads as a dead button.
 *   kin   — a different value in the same family. The bulk of the mass: this
 *           is "develop", the second press.
 *   far   — another family. The surprise, and the way back out of a corner.
 */
const AFFINITY = { self: 0.06, kin: 0.64, far: 0.3 };

const FAMILIES = {
  mode: {
    ordered: ['grid', 'rails', 'abacus', 'stratified', 'truchet', 'lsystem'],
    radial: ['fibonacci', 'phyllotaxis', 'radial', 'orbit'],
    live: ['swarm', 'hype', 'murmuration'],
    loose: [
      'random',
      'noise',
      'layers',
      'flow',
      'ca',
      'voronoi',
      'poisson',
      'gaussian',
      'circlepack',
      'voronoi-cells',
      'fill',
      'totem', // #3022
    ], // #1193, #1194, #1195, #1196, #2980
    // #720 — growth organisms. Without a family, a new mode's row can never
    // reach another un-familied mode (far excludes null-family values), so
    // every mode must belong to one — the "every value reachable" invariant.
    growth: ['dla', 'eden', 'colonize', 'streamline', 'living'], // #1197, #1794 (streamline grows traces from the node graph, like colonize grows toward attractors)
  },
  behave: {
    calm: ['cruise', 'orbit'],
    tight: ['flock', 'mold'],
    loose: ['scatter'],
    chaotic: ['levy', 'lorenz'],
    hand: ['seek', 'flee'],
  },
  paletteShift: {
    whole: ['auto', 'split'],
    banded: ['band', 'zone', 'colorfield'], // colour laid out in areas
  },
};

const DOMAINS = { mode: MODE_IDS, behave: BEHAVE_MODES, paletteShift: PALETTE_SHIFTS };

/** family id for one value, or null when the value is not in the spec. */
function familyOf(key, value) {
  const fams = FAMILIES[key] || {};
  for (const [fam, members] of Object.entries(fams)) {
    if (members.includes(value)) return fam;
  }
  return null;
}

/**
 * Build one row: P(to | from) over the whole domain, summing to exactly 1.
 * The mass for a band is split evenly across its members, so a family with
 * more members does not become more likely overall — kin is kin.
 */
function buildRow(key, from) {
  const domain = DOMAINS[key];
  const fromFam = familyOf(key, from);
  const kin = domain.filter((v) => v !== from && familyOf(key, v) === fromFam && fromFam !== null);
  const far = domain.filter((v) => v !== from && familyOf(key, v) !== fromFam);
  const row = {};
  let mass = 0;
  const give = (v, w) => {
    row[v] = (row[v] || 0) + w;
    mass += w;
  };
  give(from, AFFINITY.self);
  for (const v of kin) give(v, AFFINITY.kin / kin.length);
  for (const v of far) give(v, AFFINITY.far / far.length);
  // A family of one has no kin; its kin mass would otherwise vanish and the
  // row would sum to less than 1. Renormalising is what keeps it stochastic
  // whatever the family shapes are.
  for (const v of Object.keys(row)) row[v] /= mass;
  return row;
}

/** The full table for one key: every from-state's row. Built once. */
function buildTable(key) {
  const table = {};
  for (const from of DOMAINS[key]) table[from] = buildRow(key, from);
  return table;
}

export const TRANSITIONS = Object.freeze({
  mode: buildTable('mode'),
  behave: buildTable('behave'),
  paletteShift: buildTable('paletteShift'),
});

export const MARKOV_KEYS = Object.freeze(Object.keys(TRANSITIONS));

/** Does this key have a chain at all? */
export function hasChain(key) {
  return Object.hasOwn(TRANSITIONS, key);
}

/**
 * Draw the next value for `key` given the one that last landed.
 *
 * FAIL-OPEN, and it says so: an unknown from-state (a project from another
 * build, a value retired since) falls back to a uniform roll over the domain
 * rather than refusing or throwing — a dead CURATE button is worse than an
 * unconditioned one. The `fellBack` flag rides out with the value so the
 * panel can be honest that this press had no memory behind it; swallowing it
 * would make the whole "memory" story unverifiable in performance.
 *
 * @returns {{ value: string, fellBack: boolean }}
 */
export function markovPick(key, from, rng) {
  const domain = DOMAINS[key];
  if (!domain) return { value: from, fellBack: true };
  // rng is part of the call contract: CURATE injects the seeded (seed,
  // press #) stream. A missing rng rolls 0, never Math.random (#1667) — an
  // unseeded roll here would land in layoutParams and silently break the
  // take's replay, with no error anywhere.
  const roll = typeof rng === 'function' ? rng() : 0;
  const u = Number.isFinite(roll) ? Math.min(1, Math.max(0, roll)) : 0;
  const row = Object.hasOwn(TRANSITIONS[key], from) ? TRANSITIONS[key][from] : null;
  if (!row) {
    return { value: domain[Math.min(domain.length - 1, Math.floor(u * domain.length))], fellBack: true };
  }
  let acc = 0;
  for (const v of domain) {
    acc += row[v] || 0;
    if (u < acc) return { value: v, fellBack: false };
  }
  // Float dust at the top of the range: the last value owns it.
  return { value: domain[domain.length - 1], fellBack: false };
}
