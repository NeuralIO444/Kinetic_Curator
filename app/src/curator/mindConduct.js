// mindConduct.js — #1483 trio audio direction, stage 1: what the trio may do to the audio show. Pure, fail-closed.
//
//   Davis conducts: he proposes one edit to the route table (add / remove / retarget / depth), inside the target's clamps
//   and the 16-route cap, and it lands on a phrase boundary (4 bars), at most one per phrase.
//   LOIS judges: a show that stays pinned and flat is a failed show (BURN), and Davis re-rolls to the next preset.
//   The artist is sovereign: a target the artist touched is owned until OWN_PHRASES phrases (32 bars) after their last touch, and a proposal against it is dropped.
//   Boldness is tier-gated (the engagement tier, Mind 3): tier 1 makes no route edits.
//   Stage 2: he may also re-tune the spectrum marks on the CONTENT strata (STIMULI -> SPECTRUM: which frequency a mark
//   listens by, and how much it scales / displaces / colours by it) — the `spectrum` op, same gate, same phrase, same
//   sovereignty (moving a marks dial by hand owns it), tier 3 and up.
//
// Nothing here touches the bus, the clock or the store. mindContract validates a reply's `route`; mindRules asks
// davisRoute / flatShow; the live driver (a later PR) applies what passes the gate and records the delta.
import { STAGE_CONTROLS, paramTarget, stageControl } from './stageMoves.mjs';
import { ROUTE_INPUTS, ROUTE_TARGETS, MAX_ROUTES } from '../gl/audioRoutes.mjs';
import { routeDepthRange } from '../data/audioRoutes.js';
import { personaTuning, TUNING_DEFAULTS } from '../personas/tuning.mjs';

// #2382: the persona numbers in this module (LOIS's brake and flat read, Davis's caps, openers and
// backoff) live in the persona tuning table (personas/tuning.json, `kc-persona-tuning/1`, spec §3c).
// The exported constants are the SHIPPED values; the mechanics read the table in force through
// LOIS_TUNING / DAVIS_TUNING, so a DEV-mode edit moves the live value without a reload.
const LOIS_TUNING = () => personaTuning().personas.lois.knobs;
const DAVIS_TUNING = () => personaTuning().personas.davis.knobs;
const LOIS_DEFAULTS = TUNING_DEFAULTS.personas.lois.knobs;
const DAVIS_DEFAULTS = TUNING_DEFAULTS.personas.davis.knobs;

export const PHRASE_BARS = 4;

/**
 * #2092 (Matt's Ruling, 2026-11-11): the artist's ownership of a target lapses this many phrases (8 phrases = 32 bars)
 * after their LAST touch of it; each new touch restarts the count. A locked marks dial is not covered here: it stays
 * owned for as long as it is locked (trioLive reads the lock itself).
 */
export const OWN_PHRASES = 8;
export const OWN_BARS = OWN_PHRASES * PHRASE_BARS;
export const ROUTE_OPS = Object.freeze(['add', 'remove', 'retarget', 'depth', 'spectrum', 'param']);
/**
 * Which ops each engagement tier may make (Mind 3 tiers: t1 faces only · t2 depth nudges · t3 add/retarget · t4 all).
 * Persona plan step 5's `param` op moves a BUILD or colour control (stageMoves.mjs): it shows on the stage, so tier 3 and up.
 * Stage 2's `spectrum` op re-tunes how the marks listen — a structural change like a retarget, so tier 3 and up.
 */
export const TIER_OPS = Object.freeze({
  t1: Object.freeze([]),
  t2: Object.freeze(['depth']),
  t3: Object.freeze(['depth', 'add', 'retarget', 'spectrum', 'param']),
  t4: Object.freeze(['depth', 'add', 'retarget', 'remove', 'spectrum', 'param']),
});

// ── stage 2: the spectrum marks (gl/spectrumMarks.mjs) ──────────────────────────────────────────────────────────────
/** The marks' dials, by the name a `spectrum` op uses -> the layout key the STIMULI -> SPECTRUM panel moves. */
export const SPECTRUM_PARAMS = Object.freeze({
  map: 'spectrumMap',
  scale: 'spectrumScale',
  displace: 'spectrumDisplace',
  colour: 'spectrumColour',
});
/** How many listening maps there are (INDEX, ANGLE, POSITION, HASH — gl/spectrumMarks.mjs SPECTRUM_MAPS). */
export const SPECTRUM_MAP_COUNT = 4;
const SPECTRUM_MAP_NAMES = Object.freeze(['INDEX', 'ANGLE', 'POSITION', 'HASH']);
/** The sovereignty target a `spectrum` op touches (owned when the artist moves that dial by hand). */
export const spectrumTarget = (key) => `spectrum.${key}`;
const spectrumValue = (key, v) => {
  if (!Number.isFinite(v)) return null;
  if (key === 'map') return Number.isInteger(v) && v >= 0 && v < SPECTRUM_MAP_COUNT ? v : null;
  return v >= 0 && v <= 1 ? Math.round(v * 1000) / 1000 : null;
};
/** A persona backs off for this many bars once the artist has reverted its edits BACKOFF_REVERTS times. */
export const BACKOFF_REVERTS = DAVIS_DEFAULTS.backoff.reverts;
export const BACKOFF_BARS = DAVIS_DEFAULTS.backoff.bars;
/** The rules backend keeps at most this many routes of its own in the table. */
export const DAVIS_MAX_ROUTES = DAVIS_DEFAULTS.maxRoutes;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const hasTarget = (t) => typeof t === 'string' && Object.prototype.hasOwnProperty.call(ROUTE_TARGETS, t);
// a route target, or (stage 2) a spectrum-marks dial: both can be owned by the artist's hand
const isOwnable = (t) =>
  hasTarget(t) ||
  (typeof t === 'string' &&
    (Object.keys(SPECTRUM_PARAMS).some((k) => t === `spectrum.${k}`) ||
      STAGE_CONTROLS.some((c) => t === paramTarget(c.key))));
/** #2092 — every target the artist's hand can own: the route targets plus the spectrum-marks dials (sorted). The DEV
 * view shows how many of these the artist holds. Data only. */
export const ownableTargets = () =>
  [
    ...Object.keys(ROUTE_TARGETS),
    ...Object.keys(SPECTRUM_PARAMS).map(spectrumTarget),
    ...STAGE_CONTROLS.map((c) => paramTarget(c.key)),
  ].sort();
const hasInput = (i) => typeof i === 'string' && ROUTE_INPUTS.includes(i);
// out of range is malformed, not clamped: an untrusted reply that says 90 has told us something is wrong
const depthIn = (target, d) => {
  if (!Number.isFinite(d)) return null;
  const { min, max } = routeDepthRange(target);
  return d >= min && d <= max ? d : null;
};

/**
 * A route edit as a clean object, or null when malformed. `undefined` in -> `undefined` out (nothing said).
 *   { op:'add', input, target, depth } · { op:'remove', input, target } · { op:'retarget', input, from, to } ·
 *   { op:'depth', input, target, depth } · stage 2: { op:'spectrum', key: map|scale|displace|colour, value }
 *   (map an integer 0..3, an amount 0..1) · persona plan step 5: { op:'param', key, value } (stageMoves.mjs)
 */
export function validateRouteOp(raw) {
  if (raw === undefined) return undefined;
  if (raw === null) return null; // an explicit "no edit": the caller treats null as nothing, never as malformed
  if (isObj(raw) && raw.op === 'spectrum') {
    const key = Object.prototype.hasOwnProperty.call(SPECTRUM_PARAMS, raw.key) ? raw.key : null;
    // a number only: Number(null) / Number('') / Number(true) would pass as 0 / 0 / 1
    const value = key && typeof raw.value === 'number' ? spectrumValue(key, raw.value) : null;
    return value === null ? false : { op: 'spectrum', key, value };
  }
  if (isObj(raw) && raw.op === 'param') {
    const c = stageControl(raw.key);
    const v = raw.value;
    return c && typeof v === 'number' && v >= 0 && v <= c.top ? { op: 'param', key: c.key, value: v } : false;
  }
  if (!isObj(raw) || !ROUTE_OPS.includes(raw.op) || !hasInput(raw.input)) return false;
  if (raw.op === 'retarget')
    return hasTarget(raw.from) && hasTarget(raw.to) && raw.from !== raw.to
      ? { op: 'retarget', input: raw.input, from: raw.from, to: raw.to }
      : false;
  if (!hasTarget(raw.target)) return false;
  if (raw.op === 'remove') return { op: 'remove', input: raw.input, target: raw.target };
  const depth = depthIn(raw.target, Number(raw.depth));
  return depth === null ? false : { op: raw.op, input: raw.input, target: raw.target, depth };
}

/** The targets an edit would touch (for the sovereignty check). */
export function opTargets(op) {
  if (!op) return [];
  if (op.op === 'spectrum') return [spectrumTarget(op.key)];
  if (op.op === 'param') return [paramTarget(op.key)];
  return op.op === 'retarget' ? [op.from, op.to] : [op.target];
}

const pairIndex = (table, input, target) => table.findIndex((r) => r && r.input === input && r.target === target);

/**
 * Apply one edit to a table. Pure. Returns { routes, delta } or null when it cannot apply (a missing or duplicate pair, a
 * full table). `delta` is what a take records: { op, before, after } where before/after are the affected route or null.
 */
export function applyRouteOp(table, op, by = null) {
  if (!Array.isArray(table) || !op) return null;
  // a row keeps its tag (`by`) unless this edit is the one that makes it Davis's
  const routes = table.map((r) => ({
    input: r.input,
    target: r.target,
    depth: r.depth,
    ...(r.by ? { by: r.by } : {}),
  }));
  const mark = (row) => (by ? { ...row, by } : row);
  if (op.op === 'add') {
    if (routes.length >= MAX_ROUTES || pairIndex(routes, op.input, op.target) >= 0) return null;
    const after = mark({ input: op.input, target: op.target, depth: op.depth });
    routes.push(after);
    return { routes, delta: { op: 'add', before: null, after } };
  }
  if (op.op === 'remove') {
    const i = pairIndex(routes, op.input, op.target);
    if (i < 0) return null;
    const [before] = routes.splice(i, 1);
    return { routes, delta: { op: 'remove', before, after: null } };
  }
  if (op.op === 'retarget') {
    const i = pairIndex(routes, op.input, op.from);
    if (i < 0 || pairIndex(routes, op.input, op.to) >= 0) return null;
    const before = { ...routes[i] };
    const { min, max } = routeDepthRange(op.to);
    routes[i] = mark({ input: op.input, target: op.to, depth: Math.min(max, Math.max(min, routes[i].depth)) }); // the new target's own ceiling
    return { routes, delta: { op: 'retarget', before, after: routes[i] } };
  }
  if (op.op === 'depth') {
    const i = pairIndex(routes, op.input, op.target);
    if (i < 0) return null;
    const before = { ...routes[i] };
    routes[i] = mark({ ...routes[i], depth: op.depth });
    return { routes, delta: { op: 'depth', before, after: routes[i] } };
  }
  return null;
}

/** The tag a route row carries when Davis made or changed it (the MATRIX shows it; touching the row clears it). */
export const DAVIS_TAG = 'davis';

/** One line for the persona feed: what an edit is, in the route table's own words. */
export function describeOp(op) {
  if (!op || typeof op !== 'object') return '';
  const d = (v) => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : '?');
  if (op.op === 'add') return `+ ${op.input} > ${op.target} ${d(op.depth)}`;
  if (op.op === 'remove') return `- ${op.input} > ${op.target}`;
  if (op.op === 'retarget') return `${op.input}: ${op.from} > ${op.to}`;
  if (op.op === 'depth') return `${op.input} > ${op.target} depth ${d(op.depth)}`;
  if (op.op === 'param') return `${stageControl(op.key)?.label ?? op.key} ${d(op.value)}`;
  if (op.op === 'spectrum')
    return op.key === 'map'
      ? `marks listen by ${SPECTRUM_MAP_NAMES[op.value] ?? '?'}`
      : `marks ${op.key} ${d(op.value)}`;
  return '';
}

/** The next bar a proposal made at `bar` may land on: the phrase boundary at or after it. */
export function landingBar(bar) {
  if (!Number.isInteger(bar)) return null;
  const r = ((bar % PHRASE_BARS) + PHRASE_BARS) % PHRASE_BARS;
  return r === 0 ? bar : bar + (PHRASE_BARS - r);
}

export const phraseOf = (bar) => Math.floor(bar / PHRASE_BARS);

// ── Davis's rules-backend presets ────────────────────────────────────────────────────────────────────────────────────
// Today the mids and treble bands drive nothing by default, so wiring them somewhere musical is his opening job. Each
// candidate is a route to ADD; `bpm` (optional) is the tempo range it suits. Depths are inside every target's range
// (the selfcheck proves it). Deterministic: no clock, no random.
// `bold` (0..1, #1483 "how hot") is how daring a move is: light colour/glow/alpha wiring is safe (0..0.3), moving the
// marks' size and hue is bolder (0.5..0.6), squashing them and driving the motion clock is daring (0.7..1). The
// conducting temperature orders his tries by it; LOIS's brake caps it.
export const PRESETS = Object.freeze({
  low: Object.freeze([
    { input: 'band.mids', target: 'render.glow', depth: 0.3, bold: 0 },
    { input: 'band.air', target: 'render.breath', depth: 0.04, bold: 0.2 },
    { input: 'band.pres', target: 'render.alpha', depth: 6, bold: 0.1 },
  ]),
  mid: Object.freeze([
    { input: 'band.mids', target: 'render.scale', depth: 0.15, bold: 0.5 },
    { input: 'band.pres', target: 'render.glow', depth: 0.4, bold: 0.2 },
    { input: 'band.air', target: 'color.hue', depth: 20, bold: 0.6 },
    { input: 'band.edge', target: 'clock.kinemeRate', depth: 0.6, bpm: [100, 220], bold: 0.8 },
  ]),
  high: Object.freeze([
    { input: 'band.edge', target: 'render.squash', depth: 0.3, bold: 0.7 },
    { input: 'band.air', target: 'clock.kinemeRate', depth: 1, bpm: [110, 220], bold: 0.9 },
    { input: 'band.pres', target: 'render.scale', depth: 0.25, bold: 0.5 },
    { input: 'band.mids', target: 'clock.kinemeRate', depth: 1.5, bpm: [100, 220], bold: 1 },
    { input: 'band.air', target: 'render.glow', depth: 0.5, bold: 0.3 },
  ]),
});
export const ENERGY_LEVELS = Object.freeze(['low', 'mid', 'high']);

/**
 * #1483 "how hot" (Matt 2026-10-16): the conducting lean is a TEMPERATURE ON PROPOSAL BOLDNESS — cool = safe, proven
 * moves; hot = daring picks. Davis is the wild man (Matt 2026-10-27): every move stays in his reach at any heat, and
 * the temperature only ORDERS his tries — cool, the safer moves of his level come first; hot, the daring ones do. The
 * order is by bands of distance from the heat (BOLD_BAND wide); the seed rotates inside a band.
 */
export const BOLD_BAND = DAVIS_DEFAULTS.boldBand;
const clampUnit = (v) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
/** How far down his order a candidate sits for a heat (0 = tried first). An unrated candidate counts as daring. */
export const boldBand = (bold, heat) =>
  Math.max(
    0,
    Math.floor(Math.abs((Number.isFinite(bold) ? bold : 1) - clampUnit(heat)) / DAVIS_TUNING().boldBand - 1e-9),
  );
/**
 * LOIS's brake (Matt 2026-10-27; restraint, not caution, per the 2026-11-18 ruling: one idea, cut the rest).
 * When the artist has been passing a lot (his keep-rate read, flatBias, at or over BRAKE_AT), he holds Davis
 * to the safe moves — bold at most BRAKE_MAX — until keeps come back.
 * #2159 (Matt's fix ruling 2 of 3, 2026-11-12) answers the brake: plain is a cue to push. Under the brake, ONE
 * bolder move stays in Davis's reach as his reply — the first bolder candidate in his own order — so a flat
 * call gets a visibly bolder answer instead of the safest one. Exactly one: the brake still takes every other
 * bolder move out of reach, and every other bound (route caps, phrase ledger, engagement tier) is untouched.
 */
export const BRAKE_AT = LOIS_DEFAULTS.brake.at;
export const BRAKE_MAX = LOIS_DEFAULTS.brake.max;

/**
 * Davis's rules-backend conducting. Pure.
 * @param show  the context's `show` block (mindContext): { energy, bpm, silent, routes:[{input,target,depth}], owned:[], flatBars, ... }
 * @param seed  the decision seed (document seed x bar), so the same dish conducts the same way
 * @param heat  0..1, the conducting temperature: it orders his tries inside the level (boldBand) — never what is in reach.
 *              What is in reach narrows only on LOIS's brake (`show.brake`: the safe moves, bold <= BRAKE_MAX,
 *              plus the one bolder reply #2159 allows — the first bolder candidate in his order).
 * @param trace optional array (#2160, the skip trace): every candidate he discards pushes one `{ reason, input, target }`
 *              line, and a null for a reason of the whole call (silence, a full table, his few). Observability only:
 *              the trace never changes what he returns.
 * @returns an add op (or, on a flat show, a retarget of one of his own rows), or null (nothing worth doing: silence, a full
 *          table, he already holds his few, every candidate already wired or owned)
 */
/**
 * #2160 (Matt's fix ruling 3 of 3, 2026-11-12): the skip family — why davisRoute discarded a candidate (or the whole
 * call). Each reason is at most 16 characters, the record's reason width.
 */
export const SKIP = Object.freeze({
  silent: 'silent', // the show is silent: nothing to conduct
  tableFull: 'table-full', // the route table is at MAX_ROUTES
  holdsFew: 'holds-few', // he already holds DAVIS_MAX_ROUTES rows
  tempo: 'tempo', // the preset's bpm window does not fit the tempo
  brake: 'brake', // LOIS's brake: bolder than BRAKE_MAX
  owned: 'owned', // the target is the artist's
  rowOwned: 'row-owned', // a retarget: the row he would move sits on an owned target
  sameTarget: 'same-target', // a retarget onto the target the row already drives
  justLeft: 'just-left', // a retarget back to a target he moved a row off in the last LEFT_BARS bars
  paired: 'paired', // that input -> target pair is already on the table
});

/**
 * How long a target he moved a row off is left alone. On a flat show he moves one row every phrase, and with two good
 * candidates he sent the mids to the glow, back to the breath, and to the glow again (Matt's log, 2026-12-22): on stage
 * that is a pop every phrase. He goes somewhere new, or he lets it play.
 */
export const LEFT_BARS = 32;

export function davisRoute(show, seed = 0, heat = 0, trace = null) {
  const skip = Array.isArray(trace)
    ? (reason, c = null) => trace.push({ reason, input: c ? c.input : null, target: c ? c.target : null })
    : () => {};
  if (!show) return null;
  if (show.silent) {
    skip(SKIP.silent);
    return null;
  }
  const level = ENERGY_LEVELS.includes(show.energy) ? show.energy : 'mid';
  const table = Array.isArray(show.routes) ? show.routes : [];
  if (table.length >= MAX_ROUTES) {
    skip(SKIP.tableFull);
    return null;
  }
  const owned = new Set(Array.isArray(show.owned) ? show.owned : []);
  const left = new Set(Array.isArray(show.left) ? show.left : []);
  const bpm = Number.isFinite(show.bpm) ? show.bpm : null;
  const fits = (c) => !c.bpm || bpm === null || (bpm >= c.bpm[0] && bpm <= c.bpm[1]);
  // a flat show re-rolls as soon as LOIS has read it flat (the flatness window is itself a phrase), and again for every
  // further phrase it stays flat: each moves to the next preset level, then wraps
  const rerolls = Math.ceil(Math.max(0, Number(show.flatBars) || 0) / PHRASE_BARS);
  const order = ENERGY_LEVELS.indexOf(level);
  const pool = [];
  for (let k = 0; k < ENERGY_LEVELS.length; k++) {
    const lvl = ENERGY_LEVELS[(order + rerolls + k) % ENERGY_LEVELS.length];
    for (const c of PRESETS[lvl]) {
      if (fits(c)) pool.push(c);
      else if (k === 0) skip(SKIP.tempo, c); // his own level's moves the tempo rules out (the other levels are fallbacks)
    }
  }
  const start = pool.length
    ? (seed >>> 0) % Math.min(pool.length, PRESETS[ENERGY_LEVELS[(order + rerolls) % 3]].length)
    : 0;
  // the temperature orders his tries: his level first (energy decides it), then the band of boldness nearest the heat,
  // then the seed's rotation. LOIS's brake is the only thing that takes a move out of reach.
  const lead = PRESETS[ENERGY_LEVELS[(order + rerolls) % 3]].filter(fits).length;
  const braked = show.brake === true;
  // his order is settled first (his level, the band nearest the heat, the seed's rotation); the brake reads it after
  const ordered = pool
    .map((c, i) => ({
      c,
      lvl: i < lead ? 0 : 1,
      band: boldBand(c.bold, heat),
      rot: (i - start + pool.length) % pool.length,
    }))
    .sort((a, b) => a.lvl - b.lvl || a.band - b.band || a.rot - b.rot);
  // #2159: under the brake, the first bolder candidate in his order stays in reach — the one bolder reply. Every
  // other bolder move is taken out, named in the trace as before. The exemption never depends on the trace, so
  // the trace still never changes what he returns (#2160).
  let answered = false;
  const tries = ordered
    .filter((t) => {
      if (!braked || (Number.isFinite(t.c.bold) ? t.c.bold : 1) <= LOIS_TUNING().brake.max) return true;
      if (!answered) {
        answered = true;
        return true;
      }
      skip(SKIP.brake, t.c);
      return false;
    })
    .map((t) => t.c);
  const mine = table.filter((r) => r && r.by === DAVIS_TAG);
  // a flat show with a route of his: move it somewhere else (one move, no pile-up)
  if (rerolls > 0 && mine.length > 0) {
    const m = mine[0];
    for (const c of tries) {
      // the order of these tests is the order the reason is read in: the first that holds names the skip
      if (c.target === m.target) skip(SKIP.sameTarget, c);
      else if (owned.has(c.target)) skip(SKIP.owned, c);
      else if (owned.has(m.target)) skip(SKIP.rowOwned, c);
      else if (left.has(c.target)) skip(SKIP.justLeft, c);
      else if (pairIndex(table, m.input, c.target) >= 0) skip(SKIP.paired, c);
      else return { op: 'retarget', input: m.input, from: m.target, to: c.target };
    }
    return null;
  }
  if (mine.length >= DAVIS_TUNING().maxRoutes) {
    skip(SKIP.holdsFew);
    return null; // he conducts with a few, he does not fill the table
  }
  for (const c of tries) {
    if (owned.has(c.target)) skip(SKIP.owned, c);
    else if (pairIndex(table, c.input, c.target) >= 0) skip(SKIP.paired, c);
    else return { op: 'add', input: c.input, target: c.target, depth: c.depth };
  }
  return null;
}

// ── stage 2: Davis re-tunes the spectrum marks ──────────────────────────────────────────────────────────────────
/** The amount he turns on first, by the energy of the show: quiet shows colour, busy ones push the marks around. */
export const SPECTRUM_OPENERS = DAVIS_DEFAULTS.spectrumOpeners;
/**
 * Davis's rules-backend move on the spectrum marks. Pure. Only asked when the route table has nothing for him (davisRoute
 * returned null), so stage 1's conducting is unchanged; one edit a phrase either way (the conductor's ledger).
 *   - marks off (every amount 0): turn one amount on — SPECTRUM_OPENERS[energy] — unless that dial is owned
 *   - a flat show with the marks on: re-roll how they listen (the next map, past the owned and the current one)
 *   - otherwise nothing: he does not fiddle with marks that are working
 * @param show  the `show` block, with `marks: { map, scale, displace, colour }` (absent = no marks to tune: null)
 * @returns a `spectrum` op or null
 */
export function davisSpectrum(show, seed = 0) {
  if (!show || show.silent || !isObj(show.marks)) return null;
  const m = show.marks;
  const owned = new Set(Array.isArray(show.owned) ? show.owned : []);
  const amounts = ['scale', 'displace', 'colour'];
  const on = amounts.some((k) => Number(m[k]) > 0);
  if (!on) {
    const level = ENERGY_LEVELS.includes(show.energy) ? show.energy : 'mid';
    const pick = DAVIS_TUNING().spectrumOpeners[level];
    return owned.has(spectrumTarget(pick.key)) ? null : { op: 'spectrum', key: pick.key, value: pick.value };
  }
  const flat = Number(show.flatBars) > 0;
  if (!flat || owned.has(spectrumTarget('map'))) return null;
  const cur = Number.isInteger(m.map) && m.map >= 0 && m.map < SPECTRUM_MAP_COUNT ? m.map : 0;
  // the next map along, offset by the seed so the same dish re-rolls the same way; never the one already listening
  const step = 1 + ((seed >>> 0) % (SPECTRUM_MAP_COUNT - 1));
  return { op: 'spectrum', key: 'map', value: (cur + step) % SPECTRUM_MAP_COUNT };
}

// ── LOIS: is the show flat? ─────────────────────────────────────────────────────────────────────────────────────────
/** How hard the keep-rate may move LOIS's flat-show threshold: +/- this share of it (0.5 = from half to one and a half). */
export const FLAT_BIAS_SWING = LOIS_DEFAULTS.flatRead.biasSwing;

/**
 * LOIS's keep-rate read, in -1..+1. Pure. Keeping a lot (a high keep rate) is -1: he loosens, and lets a steady show
 * ride. Rolling past frame after frame without keeping (passes pile up) is +1: he tightens, and calls it flat sooner.
 * No rolls, or only a few, is near 0: there is nothing to read yet.
 * @param keeps keeps in the recent window
 * @param rolls rolls in the same window (a pass is a roll nobody kept)
 */
export function flatBias({ keeps, rolls } = {}) {
  // the rate he reads as "happy with what is happening" (a keep for about one roll in seven), and the
  // roll count the bias needs before it reads at full strength — both are his tuning (flatRead).
  const { happyKeepRate, biasFullAtRolls } = LOIS_TUNING().flatRead;
  const r = Number.isFinite(rolls) && rolls > 0 ? rolls : 0;
  if (r === 0) return 0;
  const k = Number.isFinite(keeps) && keeps > 0 ? Math.min(keeps, r) : 0;
  const rate = k / r;
  const lean = Math.max(-1, Math.min(1, (happyKeepRate - rate) / happyKeepRate)); // 0 keeps: +1; at 0.3 or more: -1
  return lean * Math.min(1, r / biasFullAtRolls);
}

/**
 * The show is flat when the sound is on and the picture has nothing to move with. LOIS reads it two ways:
 *   - stage 2 (#1483), the spectrum, when every bar of the window carried one (the show block's `spectrum`):
 *       HELD  the spectrum barely travelled bar to bar all phrase (mean flux under FLUX_HELD — a drone, a held chord,
 *             a loop that never changes colour), or
 *       NOISE it stayed a wall of noise all phrase (mean spectral flatness over NOISE_FLAT — no structure to follow);
 *   - stage 1, the seven bands, otherwise: every band stopped moving (spread under eps) or all pinned near the top.
 * Silence is not a failed show. Pure state machine fed one sample a bar. The keep-rate bias moves BOTH "how still is
 * still" thresholds the same way (setBias), never the noise wall.
 */
/** Mean bar-to-bar spectrum flux (showSpectrum's 0..1 unit) under which a phrase reads as held. A first value. */
export const FLUX_HELD = LOIS_DEFAULTS.flatRead.fluxHeld;
/** Mean spectral flatness (1 = white noise) over which a phrase reads as a wall of noise. A first value. */
export const NOISE_FLAT = LOIS_DEFAULTS.flatRead.noiseFlat;

export function createFlatness({ windowBars = PHRASE_BARS, eps, minLevel, pinned } = {}) {
  // the "still" thresholds default to LOIS's tuning (flatRead), read live so a DEV edit moves them;
  // a caller passing a value explicitly keeps it.
  const epsNow = () => eps ?? LOIS_TUNING().flatRead.eps;
  const minLevelNow = () => minLevel ?? LOIS_TUNING().flatRead.minLevel;
  const pinnedNow = () => pinned ?? LOIS_TUNING().flatRead.pinned;
  const rows = [];
  const specs = []; // one per row: { flux, flatness } or null (that bar carried no spectrum)
  let flatBars = 0;
  let scale = 1; // the keep-rate bias, as a factor on the "still" thresholds
  let lastWhy = null; // 'held' | 'noise' | 'still' | 'pinned' | null
  const unit = (v) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
  const specOf = (sp) =>
    sp && Number.isFinite(sp.flux) && Number.isFinite(sp.flatness)
      ? { flux: unit(sp.flux), flatness: unit(sp.flatness) }
      : null;
  const reading = () => {
    if (rows.length === 0) return { level: 0, spread: 0, full: false, source: null };
    const n = rows[0].length;
    let level = 0;
    let spread = 0;
    for (let b = 0; b < n; b++) {
      let mean = 0;
      for (const r of rows) mean += r[b];
      mean /= rows.length;
      let v = 0;
      for (const r of rows) v += (r[b] - mean) * (r[b] - mean);
      level += mean;
      spread += Math.sqrt(v / rows.length);
    }
    const out = { level: level / n, spread: spread / n, full: rows.length >= windowBars, source: 'bands' };
    if (specs.length && specs.every(Boolean)) {
      out.source = 'spectrum';
      out.flux = specs.reduce((a, s) => a + s.flux, 0) / specs.length;
      out.flatness = specs.reduce((a, s) => a + s.flatness, 0) / specs.length;
    }
    return out;
  };
  return {
    /**
     * One sample per bar: an array of band levels (any length), or null for no audio (clears the run); and, from
     * stage 2, that bar's spectrum summary { flux, flatness } (or null: this bar is judged on the bands).
     */
    push(bands, spectrum = null) {
      if (!Array.isArray(bands) || bands.length === 0) {
        rows.length = 0;
        specs.length = 0;
        flatBars = 0;
        lastWhy = null;
        return false;
      }
      rows.push(bands.map(unit));
      specs.push(specOf(spectrum));
      if (rows.length > windowBars) {
        rows.shift();
        specs.shift();
      }
      const r = reading();
      const flat = LOIS_TUNING().flatRead;
      let why = null;
      if (r.full && r.level >= minLevelNow()) {
        if (r.source === 'spectrum') {
          if (r.flux < flat.fluxHeld * scale) why = 'held';
          else if (r.flatness > flat.noiseFlat) why = 'noise';
        } else if (r.spread < epsNow() * scale) why = 'still';
        else if (r.level > pinnedNow()) why = 'pinned';
      }
      lastWhy = why;
      flatBars = why ? flatBars + 1 : 0;
      return why !== null;
    },
    flatBars: () => flatBars,
    /** Why the last bar read flat ('held' | 'noise' on the spectrum, 'still' | 'pinned' on the bands), or null. */
    why: () => lastWhy,
    /** LOIS's keep-rate read (flatBias): -1 loosens (how still it must be falls), +1 tightens (a livelier show is called flat). */
    setBias(b) {
      scale = 1 + LOIS_TUNING().flatRead.biasSwing * (Number.isFinite(b) ? Math.max(-1, Math.min(1, b)) : 0);
    },
    /** The "still" threshold now, as moved by the bias: the spectrum's flux bar when it is judging, else the bands' spread. */
    threshold: () => (reading().source === 'spectrum' ? LOIS_TUNING().flatRead.fluxHeld : epsNow()) * scale,
    reading,
    reset() {
      rows.length = 0;
      specs.length = 0;
      flatBars = 0;
      lastWhy = null;
    },
  };
}

// ── sovereignty, the rate limit and the backoff ──────────────────────────────────────────────────────────────────────
/**
 * The conductor's ledger. Pure state, no clock: every call is told the bar.
 *   touch(targets, bar)     the artist acted on these targets at `bar`: they are owned until OWN_BARS bars after the
 *                            last touch (a call with no integer bar stamps nothing: that ownership never lapses)
 *   release(targets)         the artist handed these back (double-tap reset, #2092): owned no longer, at once
 *   owned(bar) / isOwned(t, bar)  who is owned AT `bar` (no integer bar: every stamped or unstamped target)
 *   consider(op, {bar,tier}) -> { ok: true, landBar } | { ok: false, reason: 'tier'|'owned'|'cooldown'|'malformed' }
 *                            (a second edit in a phrase is not dropped: it lands on the next boundary)
 *   commit(landBar)          an edit landed in that phrase
 *   revert(bar)              the artist undid / reverted a persona edit: BACKOFF_REVERTS of them start a cool-down
 */
/**
 * The phrase ledger's bound (#2154, H3): one entry per phrase that has had its edit. `consider` only
 * ever looks up phrases at or after the current one, so past this cap the oldest entries are evicted —
 * at 16384 phrases (65536 bars, days of continuous conducting) the cap sits far beyond any real
 * performance, so inside one the ledger behaves exactly as if it were unbounded.
 */
export const PHRASE_LEDGER_MAX = 16384;
export function createConductor() {
  const owned = new Map(); // target -> the bar of the last touch (null: touched with no bar, never lapses)
  const phrases = new Set();
  let reverts = 0;
  let coolUntil = -Infinity;
  // Owned at `bar`: touched, and fewer than OWN_BARS bars ago. A stamp in the FUTURE (bar < stamp: the counter went
  // backwards and nobody rebased) is treated as lapsed, never as extended (#2093's rule).
  const live = (t, bar) => {
    if (!owned.has(t)) return false;
    const at = owned.get(t);
    if (at === null || !Number.isInteger(bar)) return true;
    return bar >= at && bar - at < OWN_BARS;
  };
  return {
    touch(targets, bar) {
      const at = Number.isInteger(bar) ? bar : null;
      for (const t of Array.isArray(targets) ? targets : [targets]) if (isOwnable(t)) owned.set(t, at);
    },
    /**
     * #2092 PR 3 (Matt, 2026-11-17): the artist handed these targets back (the double-tap reset). Ownership ends at
     * once, whatever the stamp. A locked marks dial is owned by its lock, which trioLive reads separately, not here.
     */
    release(targets) {
      for (const t of Array.isArray(targets) ? targets : [targets]) owned.delete(t);
    },
    owned: (bar) => [...owned.keys()].filter((t) => live(t, bar)).sort(),
    isOwned: (t, bar) => live(t, bar),
    consider(op, { bar, tier } = {}) {
      if (!op || !ROUTE_OPS.includes(op.op) || !Number.isInteger(bar)) return { ok: false, reason: 'malformed' };
      if (!(TIER_OPS[tier] || []).includes(op.op)) return { ok: false, reason: 'tier' };
      if (bar < coolUntil) return { ok: false, reason: 'cooldown' };
      if (opTargets(op).some((t) => live(t, bar))) return { ok: false, reason: 'owned' };
      // one edit per phrase: a proposal that would land in a phrase that has had its edit waits for the next boundary
      // A request is released on a bar tick, AFTER that bar's own tick has run, so the earliest it can land is the next
      // boundary strictly after it: a request at bar 8 lands at 12, never at 8 (and never one bar late, at 9).
      let landBar = landingBar(bar + 1);
      while (phrases.has(phraseOf(landBar))) landBar += PHRASE_BARS;
      return { ok: true, landBar };
    },
    commit(landBar) {
      if (Number.isInteger(landBar)) {
        phrases.add(phraseOf(landBar));
        while (phrases.size > PHRASE_LEDGER_MAX) phrases.delete(phrases.values().next().value); // oldest out
      }
    },
    revert(bar) {
      reverts++;
      const backoff = DAVIS_TUNING().backoff;
      if (reverts >= backoff.reverts && Number.isInteger(bar)) {
        coolUntil = bar + backoff.bars;
        reverts = 0;
      }
    },
    cooling: (bar) => bar < coolUntil,
    /**
     * #2093: the bar counter started over (a restarted loop). The phrase ledger and the cool-down are in OLD bar
     * numbers, so clear them. The ownership stamps are in old numbers too: they are cleared, not carried over (a stamp
     * from the old count would otherwise stretch ownership across the restart). The revert count is kept.
     */
    rebase() {
      phrases.clear();
      owned.clear();
      coolUntil = -Infinity;
    },
    reset() {
      owned.clear();
      phrases.clear();
      reverts = 0;
      coolUntil = -Infinity;
    },
  };
}
