// specialties.mjs — what each specialist persona controls in its own area: how the stage answers a finger, and which of the
// ACCUM shader effects are its own (Matt, 2026-12-23: "give them hooks into their respective realms' specialities").
//
// A specialist works only while the artist has picked it (Matt, 2026-12-23: "Only the one I pick"): a voice in the Taste
// menu, or a horn handed the stage. specialtyLive.js is the driver; this file is the table and the arithmetic.
//
// `touch`   standing settings of the swarm's answer to the pointer. The finger is always the artist's: a persona only sets
//           whether marks follow it (gravityWells) or part round it (obstacle), and how far that reaches (obstacleRadius).
// `effects` dials it raises (or lowers: an aim of 0) for a phrase, one at a time. `aim` is where it would like the dial.
//
// Left out on purpose: anything that moves marks by itself (CHOREO's), DAVIS's and LOIS's dials, and the
// seats that hold no brush: QUEEN, GOVERNOR, TASTE and TE.
//
// Pure: no clock, no store, no random. The same seed and bar give the same move.
import { DEFAULT_LAYOUT_PARAMS, PARAM_REST, PARAM_SPEC } from '../data/layout-modes.js';
import { capMove } from './stageDoorway.mjs';

/** The dials a specialist may hold. `tags`: the library systems it speaks to. `step`: the panel's own precision. */
export const SPECIALTY_CONTROLS = Object.freeze({
  gravityWells: Object.freeze({ area: 'touch', step: 0.05, tags: Object.freeze(['motion', 'layout']) }),
  obstacle: Object.freeze({ area: 'touch', step: 0.01, tags: Object.freeze(['motion', 'layout']) }),
  obstacleRadius: Object.freeze({ area: 'touch', step: 1, tags: Object.freeze(['motion', 'layout']) }),
  accumulationOptics: Object.freeze({ area: 'shader', step: 0.005, label: 'glow', tags: Object.freeze(['material']) }),
  accumulationTunnel: Object.freeze({ area: 'shader', step: 0.01, label: 'tunnel', tags: Object.freeze(['material']) }),
  accumulationPrism: Object.freeze({
    area: 'shader',
    step: 0.01,
    label: 'prism',
    tags: Object.freeze(['material', 'color']),
  }),
  accumulationFlow: Object.freeze({
    area: 'shader',
    step: 0.01,
    label: 'curl',
    tags: Object.freeze(['material', 'motion']),
  }),
  accumulationWetness: Object.freeze({
    area: 'shader',
    step: 0.01,
    label: 'wetness',
    tags: Object.freeze(['material']),
  }),
  // INTERLOCK's (escherFit.mjs): he is a director, so he works without being picked
  interlock: Object.freeze({ area: 'fit', step: 0.01, tags: Object.freeze(['layout', 'marks']) }),
  arrange: Object.freeze({ area: 'fit', step: 0.01, tags: Object.freeze(['marks', 'fresh']) }),
  totemLiteral: Object.freeze({ area: 'fit', step: 0.01, tags: Object.freeze(['layout', 'fresh']) }),
  // not an effect: how long the trail lasts, so an effect that builds up frame by frame has the time to show
  accumulationFade: Object.freeze({ area: 'shader', step: 0.1, tags: Object.freeze(['material']) }),
});

/** The half-life (frames) the trail gets while an effect is brought in. At the default 5.4, tunnel and prism are hard to tell apart. */
export const BRING_IN_HOLD = 16;

const entry = (why, touch, touchWords, effects) =>
  Object.freeze({
    why,
    touch: Object.freeze(touch),
    touchWords,
    effects: Object.freeze(effects.map(([key, aim]) => Object.freeze({ key, aim }))),
  });

/** One row per specialist. `why` is the trait in its persona file that the row stands on. */
export const SPECIALTIES = Object.freeze({
  anadol: entry(
    'flow without a centre, pigment that never dries',
    { gravityWells: 2, obstacle: 0.35, obstacleRadius: 280 },
    'marks drift with your finger over a wide reach',
    [
      ['accumulationFlow', 0.5],
      ['accumulationWetness', 0.6],
    ],
  ),
  stock: entry(
    'one vortex in deep empty space, curls that form themselves',
    { obstacle: 1, obstacleRadius: 90 },
    'your finger is a rock that sheds a wake',
    [
      ['accumulationFlow', 0.8],
      ['accumulationOptics', 0.12],
    ],
  ),
  oxman: entry(
    'grown gradients, seams that dissolve',
    { obstacle: 0.55, obstacleRadius: 220 },
    'marks part softly round your finger',
    [
      ['accumulationWetness', 0.8],
      ['accumulationOptics', 0.08],
    ],
  ),
  menkman: entry('feedback and compression as material', {}, '', [
    ['accumulationTunnel', 0.5],
    ['accumulationPrism', 0.7],
  ]),
  reas: entry(
    'simple elements with one behaviour, left running',
    { gravityWells: 3.5, obstacle: 0 },
    'marks gather to your finger',
    [['accumulationFlow', 0.4]],
  ),
  // a small dose: "Inject disorder by percentage"
  molnar: entry(
    'order with one small disturbance',
    { obstacle: 0.7, obstacleRadius: 50 },
    'only the marks nearest your finger step aside',
    [],
  ),
  // "Cut the form"
  mohr: entry(
    'a cut that disturbs the order and never destroys it',
    { obstacle: 1, obstacleRadius: 170 },
    'your finger cuts a clean gap',
    [],
  ),
  // flat colour, no atmosphere: he only takes effects down
  benjamin: entry('flat hard-edged colour, no atmosphere', {}, '', [
    ['accumulationOptics', 0],
    ['accumulationPrism', 0],
    ['accumulationFlow', 0],
  ]),
  haeckel: entry('fine detail on an empty ground', {}, '', [['accumulationOptics', 0.06]]),
  carson: entry(
    'hot geometry, pages that tear',
    { gravityWells: 0.3, obstacle: 1, obstacleRadius: 260 },
    'your finger tears a wide hole',
    [['accumulationTunnel', 0.4]],
  ),
  // the photocopier's misregistration, light
  ashworth: entry('set perfectly, then run through the machine', {}, '', [['accumulationPrism', 0.35]]),
  greiman: entry('the spectrum across a word, layers in translucent depth', {}, '', [
    ['accumulationPrism', 0.6],
    ['accumulationOptics', 0.08],
  ]),
});

export const specialtyOf = (id) =>
  typeof id === 'string' && Object.prototype.hasOwnProperty.call(SPECIALTIES, id) ? SPECIALTIES[id] : null;

/** The value a dial stands at: what the layout says, or what its absence means. */
export const dialNow = (params, key) =>
  Number.isFinite(params?.[key]) ? params[key] : (PARAM_REST[key] ?? DEFAULT_LAYOUT_PARAMS[key] ?? 0);

const onStep = (key, v) => {
  const { step } = SPECIALTY_CONTROLS[key];
  return Math.round(Math.round(v / step) * step * 1e6) / 1e6;
};
/** Where one move takes a dial: toward `aim`, no further than the room's intensity allows (stageDoorway.mjs MOVE_SHARE). */
export const aimed = (key, from, aim, intensity) => {
  const to = capMove(from, aim, PARAM_SPEC[key].max, intensity);
  return to === aim ? aim : onStep(key, to);
};

/** The touch settings one persona would put up: [{ key, value }], only what differs and is free. Whole: nothing shows until the artist touches. */
export function touchMoves(id, { params, free }) {
  const touch = specialtyOf(id)?.touch ?? {};
  return Object.entries(touch)
    .filter(([key, value]) => free(key) && dialNow(params, key) !== value)
    .map(([key, value]) => ({ key, value }));
}

/**
 * The effect one persona turns next, { key, value, on }, or null. `turn` counts its moves, so its effects take turns. With ACCUM off
 * (`on` false) every effect starts from nothing, whatever its dial says, and one that would only go down has nothing to do.
 */
export function nextEffect(id, { params, free, intensity, turn }) {
  const effects = specialtyOf(id)?.effects ?? [];
  const on = params?.accumulation === true;
  for (let i = 0; i < effects.length; i++) {
    const { key, aim } = effects[(turn + i) % effects.length];
    if (!free(key) || (!on && aim === 0)) continue;
    const from = on ? dialNow(params, key) : 0;
    // a dial the artist already has past the aim is theirs: only a persona that wants none takes one down
    if (aim > 0 && from >= aim) continue;
    const value = aimed(key, from, aim, intensity);
    if (value !== from) return { key, value, on };
  }
  return null;
}

const SHOUT = Object.freeze({ on: 'brings in', up: 'raises', down: 'lowers' });
/** What a move did, in the words the DIRECTORS panel shows. */
export const effectWords = ({ key, on, up }) =>
  `${on ? (up ? SHOUT.up : SHOUT.down) : SHOUT.on} ${SPECIALTY_CONTROLS[key].label} for a phrase`;
