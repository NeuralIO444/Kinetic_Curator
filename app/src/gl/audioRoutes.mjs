// audioRoutes.mjs — the audio → render routes, in one place (#613).
//
// The live loop (liveLoop.mjs) turns the shaped audio envelope into scale,
// alpha, breath and glow. The STIMULI modulation matrix shows those same
// routes live. Both call this function, so the panel can never drift from
// what renders. Pure; the math is exactly the loop's pre-#613 inline code.
//
// #790 (assignable matrix), engine first: the routes are now data — a flat table
// of { input, target, depth } evaluated by evaluateRoutes(). DEFAULT_ROUTES is
// today's hardcoded set; while no table is passed (routes == null) the loop runs
// the ORIGINAL inline math below, bit for bit, so nothing moves until a table is
// assigned. A table evaluates to the same numbers within float rounding
// (audioRoutes.selfcheck pins both).
//
// Routes today (mid and treble drive nothing — the matrix says so):
//   SCALE  ← beat · 0.38 · scaleMod  +  (bass · 0.55 + level · 0.35) · 0.28   (× depth)
//   ALPHA  ← beat · 18 · alphaMod                                            (× depth)
//   BREATH ← beat · 0.035                                                    (× depth)
//   GLOW   ← min(1, beat · 0.8 + level · 0.4)                                (× depth)
//
// #3084 (CHOREO fold-in sweep §2.5): every target in ROUTE_TARGETS declares whether
// it is a motion-strength target (mapping to a CHOREO layer via askLevel) or a
// non-motion target (colour, FX, light, alpha, pattern — stays STIMULI's own).
import { LEVEL_MAX } from '../engine/choreo/score.mjs';

// ── vocabulary ───────────────────────────────────────────────────────────
/** Coarse inputs come from the shaped audio; band.* from the meter tap (PR3). */
export const COARSE_INPUTS = Object.freeze(['beat', 'level', 'bass', 'mid', 'treble']);
export const BAND_INPUTS = Object.freeze([
  'band.sub',
  'band.bass',
  'band.mud',
  'band.mids',
  'band.edge',
  'band.pres',
  'band.air',
]);
export const ROUTE_INPUTS = Object.freeze([...COARSE_INPUTS, ...BAND_INPUTS]);

/**
 * Targets, dotted so MIDI learn (#617) can address the same ids. Only the four
 * that are safe per-frame today, plus color.hue, clock.kinemeRate,
 * light.intensity and render.squash (#790 — all shipped). `clamp` bounds the
 * OUTPUT (ACCUM-class targets must stay finite). glow is the DOM frame glow
 * (box-shadow), not a GL glow. (render.hue is the #803 engine id; color.hue
 * is the shipped #790 target id — both feed the same hue output. Same for
 * render.kineme / clock.kinemeRate → the kinemeRate output, and render.sun /
 * light.intensity → the sun output.)
 */
export const ROUTE_TARGETS = Object.freeze({
  'render.scale': Object.freeze({ clamp: [0.5, 3] }),
  'render.alpha': Object.freeze({ clamp: [0, 60] }),
  'render.breath': Object.freeze({ clamp: [0, 0.2] }),
  'render.glow': Object.freeze({ clamp: [0, 1] }),
  'render.hue': Object.freeze({ clamp: [-180, 180] }),
  'color.hue': Object.freeze({ clamp: [-180, 180] }), // #790: shipped hue target id
  'render.squash': Object.freeze({ clamp: [0, 1] }),
  'render.kineme': Object.freeze({ clamp: [0, 4] }),
  'clock.kinemeRate': Object.freeze({ clamp: [0, 4] }), // #790: shipped kineme-rate target id
  'render.accum': Object.freeze({ clamp: [0, 40] }),
  'render.sun': Object.freeze({ clamp: [0, 1] }),
  'light.intensity': Object.freeze({ clamp: [0, 1] }), // #790: shipped light target id
  // #1110 — PATTERN tracks. The output is an OFFSET added to the track's own value (then clamped to that
  // param's range by sanitizePattern), applied to every pattern track. density is in tiles.
  'pattern.drift': Object.freeze({ clamp: [-1, 1] }),
  'pattern.mix': Object.freeze({ clamp: [-1, 1] }),
  'pattern.hero': Object.freeze({ clamp: [-1, 1] }),
  'pattern.grout': Object.freeze({ clamp: [-1, 1] }),
  'pattern.density': Object.freeze({ clamp: [-8, 8] }),
});

/** The pattern params a route may move, in output order. */
export const PATTERN_ROUTE_PARAMS = Object.freeze(['drift', 'mix', 'hero', 'grout', 'density']);

/**
 * #3084 (CHOREO fold-in sweep §2.5): per-target motion / non-motion split.
 * Motion-strength targets map to the CHOREO layer whose strength they modulate
 * through `askLevel(layer, amount)`; non-motion targets (`null`) stay STIMULI's
 * own (colour, FX, light, alpha, pattern ground).
 */
export const ROUTE_TARGET_CHOREO_LAYER = Object.freeze({
  'render.scale': 'beat',
  'render.breath': 'beat',
  'render.squash': 'beat',
  'render.kineme': 'breeze',
  'clock.kinemeRate': 'breeze',
  'render.alpha': null,
  'render.glow': null,
  'render.hue': null,
  'color.hue': null,
  'render.accum': null,
  'render.sun': null,
  'light.intensity': null,
  'pattern.drift': null,
  'pattern.mix': null,
  'pattern.hero': null,
  'pattern.grout': null,
  'pattern.density': null,
});

export const MOTION_ROUTE_TARGETS = Object.freeze(
  Object.keys(ROUTE_TARGET_CHOREO_LAYER).filter((t) => ROUTE_TARGET_CHOREO_LAYER[t] !== null),
);

export const NON_MOTION_ROUTE_TARGETS = Object.freeze(
  Object.keys(ROUTE_TARGET_CHOREO_LAYER).filter((t) => ROUTE_TARGET_CHOREO_LAYER[t] === null),
);

/** True when `target` modulates a stage motion strength (folds to CHOREO askLevel). */
export function isMotionRouteTarget(target) {
  return (
    Object.prototype.hasOwnProperty.call(ROUTE_TARGET_CHOREO_LAYER, target) &&
    ROUTE_TARGET_CHOREO_LAYER[target] !== null
  );
}

/**
 * Partition a route table into `{ motion, nonMotion }` without mutating input.
 * `null` resolves against `DEFAULT_ROUTES`; empty `[]` yields `{ motion: [], nonMotion: [] }`.
 * Cached per table object (the frame hot path never allocates for an unchanged table).
 */
const splitCache = new WeakMap();
export function splitAudioRoutes(routes) {
  const list = Array.isArray(routes) ? routes : routes == null ? DEFAULT_ROUTES : [];
  const hit = splitCache.get(list);
  if (hit) return hit;
  const motion = [];
  const nonMotion = [];
  for (const r of list) {
    if (!r || typeof r !== 'object' || !Object.prototype.hasOwnProperty.call(ROUTE_TARGETS, r.target)) continue;
    if (isMotionRouteTarget(r.target)) motion.push(r);
    else nonMotion.push(r);
  }
  const out = Object.freeze({ motion: Object.freeze(motion), nonMotion: Object.freeze(nonMotion) });
  splitCache.set(list, out);
  return out;
}

/** Most routes a table may hold. */
export const MAX_ROUTES = 16;

/** Today's hardcoded routes as a table. depth is in the target's natural units. */
export const DEFAULT_ROUTES = Object.freeze(
  [
    { input: 'beat', target: 'render.scale', depth: 0.38 },
    { input: 'bass', target: 'render.scale', depth: 0.55 * 0.28 },
    { input: 'level', target: 'render.scale', depth: 0.35 * 0.28 },
    { input: 'beat', target: 'render.alpha', depth: 18 },
    { input: 'beat', target: 'render.breath', depth: 0.035 },
    { input: 'beat', target: 'render.glow', depth: 0.8 },
    { input: 'level', target: 'render.glow', depth: 0.4 },
  ].map(Object.freeze),
);

// ── table evaluation ─────────────────────────────────────────────────────
const num = (v) => (Number.isFinite(v) ? v : 0);
const READ = {
  beat: (a) => num(a?.beatPulse),
  level: (a) => num(a?.rms),
  bass: (a) => num(a?.bass),
  mid: (a) => num(a?.mid),
  treble: (a) => num(a?.treble),
};
for (const id of BAND_INPUTS) {
  const key = id.slice(5);
  READ[id] = (_a, bands) => num(bands?.[key]);
}

// Compile once per table reference (edits make a new array, so the cache can
// never go stale): flat arrays, no per-frame allocation in the hot path.
const compiled = new WeakMap();
function compile(routes) {
  let c = compiled.get(routes);
  if (c) return c;
  const usable = routes
    .filter((r) => r && READ[r.input] && ROUTE_TARGETS[r.target] && Number.isFinite(r.depth))
    .slice(0, MAX_ROUTES);
  c = {
    read: usable.map((r) => READ[r.input]),
    target: usable.map((r) => r.target),
    depth: usable.map((r) => r.depth),
    // the legacy quirk, preserved: SCALE-mod scales only the beat → scale term
    beatScale: usable.map((r) => r.input === 'beat' && r.target === 'render.scale'),
    usesBands: usable.some((r) => r.input.startsWith('band.')),
    n: usable.length,
  };
  compiled.set(routes, c);
  return c;
}

const clampTo = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));

/** True when the table reads any band.* input (the loop only feeds bands then). */
export function routesUseBands(routes) {
  return Array.isArray(routes) && compile(routes).usesBands;
}

/** Evaluate a route table. Same four outputs as the legacy path. */
export function evaluateRoutes(a, { depth, scaleMod, alphaMod }, routes, bands = null) {
  const c = compile(routes);
  let scale = 0,
    alpha = 0,
    breath = 0,
    glow = 0,
    hue = 0,
    squash = 0,
    kinemeRate = 0,
    accum = 0,
    sun = 0;
  const pat = {};
  for (let i = 0; i < c.n; i++) {
    const v = c.read[i](a, bands) * c.depth[i];
    switch (c.target[i]) {
      case 'render.scale':
        scale += c.beatScale[i] ? v * scaleMod : v;
        break;
      case 'render.alpha':
        alpha += v;
        break;
      case 'render.breath':
        breath += v;
        break;
      case 'render.glow':
        glow += v;
        break;
      case 'render.hue':
      case 'color.hue':
        hue += v;
        break;
      case 'render.squash':
        squash += v;
        break;
      case 'render.kineme':
      case 'clock.kinemeRate':
        kinemeRate += v;
        break;
      case 'render.accum':
        accum += v;
        break;
      case 'render.sun':
      case 'light.intensity':
        sun += v;
        break;
      default:
        if (c.target[i].startsWith('pattern.')) pat[c.target[i].slice(8)] = (pat[c.target[i].slice(8)] || 0) + v;
        break;
    }
  }
  const out = {
    scaleMul: clampTo(1 + scale * depth, ROUTE_TARGETS['render.scale'].clamp),
    alphaBoost: clampTo(alpha * alphaMod * depth, ROUTE_TARGETS['render.alpha'].clamp),
    breathAudio: clampTo(breath * depth, ROUTE_TARGETS['render.breath'].clamp),
    glow: clampTo(Math.min(1, glow) * depth, ROUTE_TARGETS['render.glow'].clamp),
  };
  const used = new Set(c.target);
  if (used.has('render.hue') || used.has('color.hue')) out.hue = clampTo(hue * depth, ROUTE_TARGETS['color.hue'].clamp);
  if (used.has('render.squash')) out.squash = clampTo(squash * depth, ROUTE_TARGETS['render.squash'].clamp);
  if (used.has('render.kineme') || used.has('clock.kinemeRate'))
    out.kinemeRate = clampTo(kinemeRate * depth, ROUTE_TARGETS['clock.kinemeRate'].clamp);
  if (used.has('render.accum')) out.accum = clampTo(accum * depth, ROUTE_TARGETS['render.accum'].clamp);
  if (used.has('render.sun') || used.has('light.intensity'))
    out.sun = clampTo(sun * depth, ROUTE_TARGETS['light.intensity'].clamp);
  // #1110 — only the pattern params a route targets appear, so a table without one adds no key
  for (const k of Object.keys(pat))
    (out.pattern ||= {})[k] = clampTo(pat[k] * depth, ROUTE_TARGETS[`pattern.${k}`].clamp);
  return out;
}

/**
 * @param {{bass:number, rms:number, beatPulse:number}} a shaped audio
 * @param {{depth:number, scaleMod:number, alphaMod:number}} p
 * @param {Array|null} [routes] a route table, or null = today's routes (the
 *   original inline math, untouched — the parity path)
 * @param {object|null} [bands] live meter bands { sub, bass, mud, mids, edge, pres, air }
 * @returns {{scaleMul:number, alphaBoost:number, breathAudio:number, glow:number}}
 */
export function audioRoutes(a, { depth, scaleMod, alphaMod }, routes = null, bands = null) {
  if (Array.isArray(routes)) return evaluateRoutes(a, { depth, scaleMod, alphaMod }, routes, bands);
  return {
    scaleMul: 1 + (a.beatPulse * 0.38 * scaleMod + (a.bass * 0.55 + a.rms * 0.35) * 0.28) * depth,
    alphaBoost: a.beatPulse * 18 * alphaMod * depth,
    breathAudio: a.beatPulse * 0.035 * depth,
    glow: Math.min(1, a.beatPulse * 0.8 + a.rms * 0.4) * depth,
  };
}

/**
 * Matrix rows: one per (input → target) term. `depth` is the route's raw
 * gain (the knob side); `live` is what that term contributes right now.
 * Audio off → every live value is 0 (idle, never a frozen ghost).
 * Inputs with no route (mid, treble) are listed with target null.
 *
 * With a route table (#790) there is one row per usable route instead: the
 * same effective-gain convention (route depth × the target's modifier ×
 * master depth), and the rows still sum to what evaluateRoutes renders.
 */
export function audioMatrixRows(a, { depth, scaleMod, alphaMod }, enabled = true, routes = null, bands = null) {
  const on = enabled ? 1 : 0;
  if (Array.isArray(routes)) {
    const usable = routes
      .filter((r) => r && READ[r.input] && ROUTE_TARGETS[r.target] && Number.isFinite(r.depth))
      .slice(0, MAX_ROUTES);
    return usable.map((r) => {
      const mod =
        r.target === 'render.alpha' ? alphaMod : r.input === 'beat' && r.target === 'render.scale' ? scaleMod : 1;
      const gain = r.depth * mod * depth;
      const label = r.input.startsWith('band.') ? `BAND ${r.input.slice(5).toUpperCase()}` : r.input.toUpperCase();
      return {
        input: label,
        target: r.target.split('.').pop(),
        depth: gain,
        live: READ[r.input](a, bands) * on * gain,
        inputId: r.input,
        targetId: r.target,
      };
    });
  }
  const beat = (a?.beatPulse || 0) * on;
  const bass = (a?.bass || 0) * on;
  const level = (a?.rms || 0) * on;
  const row = (input, target, gain, value) => ({ input, target, depth: gain, live: value * gain });
  return [
    row('BEAT', 'scale', 0.38 * scaleMod * depth, beat),
    row('BASS', 'scale', 0.55 * 0.28 * depth, bass),
    row('LEVEL', 'scale', 0.35 * 0.28 * depth, level),
    row('BEAT', 'alpha', 18 * alphaMod * depth, beat),
    row('BEAT', 'breath', 0.035 * depth, beat),
    row('BEAT', 'glow', 0.8 * depth, beat),
    row('LEVEL', 'glow', 0.4 * depth, level),
    { input: 'MID', target: null, depth: 0, live: 0 },
    { input: 'TREBLE', target: null, depth: 0, live: 0 },
  ];
}

// ── #1477: a fresh project has no routes ([]) ───────────────────────────────────────────────────────────────
/** The built-in metro breath at a full beat pulse (the old default table's beat -> breath depth). */
export const METRO_BREATH = 0.035;

/** An explicit empty table: the artist has no routes of their own (a fresh project, or CLEAR). */
export const hasNoRoutes = (routes) => Array.isArray(routes) && routes.length === 0;

/**
 * The table the frame uses. While her set plays (#1475) and the artist has no routes, it uses the default routing
 * (null) so the set is not inert; real audio never does (AUTO builds the table).
 */
export function effectiveRoutes(routes, setPlaying) {
  return setPlaying && hasNoRoutes(routes) ? null : routes;
}

/**
 * The metro's own breath: with an empty table, no audio and no set, the dialed BEAT's pulse breathes the stage a
 * little, so an empty table is not inert. Routing the beat anywhere, or real audio, replaces it. Pure. 0..0.2.
 */
export function metroBreath({ routes, audioOn, metro, beatPulse }) {
  if (!hasNoRoutes(routes) || audioOn || !metro) return 0;
  const p = Number.isFinite(beatPulse) ? Math.min(1, Math.max(0, beatPulse)) : 0;
  return Math.min(0.2, METRO_BREATH * p);
}

// ── #3084: fold motion-strength STIMULI routes into CHOREO askLevel calls ───────────────────
/**
 * Convert active motion-strength routes in `routes` into CHOREO `askLevel` asks.
 * Each motion target contributes a normalized delta against its ceiling to its
 * mapped CHOREO layer (`beat` or `breeze`), centered at 1.0 (as made) and clamped
 * to `[0, LEVEL_MAX]`. Returns `[]` when no motion routes exist or all motion
 * route terms are silent (zero), so idle audio never perturbs CHOREO levels.
 */
export function motionRouteLevelAsks(a, { depth = 1, scaleMod = 1, alphaMod = 1 } = {}, routes = null, bands = null) {
  if (!Array.isArray(routes) || routes.length === 0) return [];
  const { motion } = splitAudioRoutes(routes);
  if (motion.length === 0) return [];
  const c = compile(motion);
  const d = num(depth);
  const sm = num(scaleMod);
  if (d === 0 || c.n === 0) return [];

  const byLayer = new Map();
  for (let i = 0; i < c.n; i++) {
    const raw = c.read[i](a, bands);
    if (raw === 0) continue;
    const target = c.target[i];
    const layer = ROUTE_TARGET_CHOREO_LAYER[target];
    if (!layer) continue;
    const ceil = ROUTE_TARGETS[target].clamp[1];
    if (!(ceil > 0)) continue;
    const scaled = raw * c.depth[i] * (c.beatScale[i] ? sm : 1) * d;
    if (scaled === 0) continue;
    const norm = scaled / ceil;
    let entry = byLayer.get(layer);
    if (!entry) {
      entry = { delta: 0, targets: [] };
      byLayer.set(layer, entry);
    }
    entry.delta += norm;
    if (!entry.targets.includes(target)) entry.targets.push(target);
  }
  if (byLayer.size === 0) return [];

  // Keep alphaMod referenced symmetrically with evaluateRoutes signature (unused by motion targets).
  void alphaMod;
  const asks = [];
  for (const layer of ['beat', 'breeze']) {
    const entry = byLayer.get(layer);
    if (!entry || entry.delta === 0) continue;
    const level = Math.min(LEVEL_MAX, Math.max(0, 1 + entry.delta));
    asks.push(Object.freeze({ layer, level, targets: Object.freeze(entry.targets) }));
  }
  return Object.freeze(asks);
}

/**
 * Dispatch motion-strength route asks into CHOREO's `askLevel(layer, amount)`.
 * Pure adapter: callers pass `askLevel` from `engine/choreo/score.mjs` (or a
 * score instance's `askLevel` in tests), so asks ease over LEVEL_EASE_BEATS,
 * obey CHOREO limits, and record in takes.
 *
 * `held` (optional, a Set the caller keeps between frames): the layers this path
 * moved off 1.0 last frame. A layer that goes quiet (silence, depth 0, its route
 * removed) is asked back to 1.0 exactly once, so CHOREO eases it home instead of
 * holding the last loud level. Layers this path never moved are never touched
 * (a dial's or persona's own level stands).
 */
export function applyMotionRouteLevels(a, params, routes, bands, askLevelFn, held = null) {
  const asks = motionRouteLevelAsks(a, params, routes, bands);
  if (typeof askLevelFn !== 'function') return asks;
  for (const ask of asks) askLevelFn(ask.layer, ask.level);
  if (held instanceof Set) {
    const now = new Set(asks.map((x) => x.layer));
    for (const layer of held) if (!now.has(layer)) askLevelFn(layer, 1);
    held.clear();
    for (const layer of now) held.add(layer);
  }
  return asks;
}

/** The live path: one dispatcher per score, remembering which layers it holds so silence eases them home. */
export function createMotionRouteDispatcher(askLevelFn) {
  const held = new Set();
  return Object.freeze({
    frame: (a, params, routes, bands) => applyMotionRouteLevels(a, params, routes, bands, askLevelFn, held),
    held: () => [...held],
  });
}
