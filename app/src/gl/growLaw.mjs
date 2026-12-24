// growLaw.mjs — GROW and WAVE: when a mark draws itself (Matt, 2026-12-23: on the big musical moments, and a gentle breath in
// between). Pure readings of the motion clock and the mark's own number, so a take draws the same picture every time.
//
//   on arrival             the line draws in instead of popping up (engine/kernel/itemMorph.mjs writes `grow` on the item)
//   at the top of a phrase every 32 beats a third of the marks, a different third each time, pull back and draw again
//   on a big moment        a drop or a persona's big move: all of them, in a ripple
//   in between             the free ends breathe back a little and the soft marks carry a slow wave (the shader does both)
import { COUNT_LAW } from '../data/countMarks.mjs';
import { GROW_IDS, GROW_MARKS, isGrowMark } from '../data/growMarks.mjs';
import { MOTION_SEC_PER_BEAT } from './frameClock.mjs';
import { GROW_MAP_SIZE } from './growMap.mjs';

/** The first mark law whose marks draw themselves (gl/markSeed.mjs LIVE_MARK_LAW); older takes keep their picture. */
export const GROW_LAW = 3;
/** Beats in a phrase (eight bars), and in one turn of the wave and the breath (two bars). */
export const GROW_PHRASE = 32;
export const WAVE_BEATS = 8;
/** A big moment is one while the stage is calmed this far (gl/stageBreath.mjs), at most once in this many beats. */
const HIT_ON = 0.5;
const HIT_OFF = 0.25;
const HIT_GAP = 16;
/** The redraw of a big moment, ripple and all, is over after this many beats. */
export const HIT_BEATS = 4;

const clamp01 = (v) => (v > 0 ? (v < 1 ? v : 1) : 0);
const smooth = (u) => u * u * (3 - 2 * u);
/** Quick in, slow settle. */
export const drawEase = (u) => smooth(1 - (1 - clamp01(u)) ** 1.8);
const share = (v) => v - Math.floor(v);

/** Pull back over `out` beats, then draw again over `back`: 1 before and after. */
function redraw(beat, out, back) {
  if (!(beat > 0) || beat >= out + back) return 1;
  return beat < out ? 1 - smooth(beat / out) : drawEase((beat - out) / back);
}

/**
 * How much of a mark is drawn now, 0..1. `seed` is its own number, `amount` the GROW dial (0..2: over 1 more marks join in at
 * a phrase), `hit` the beat of the last big moment (null = none).
 */
export function grownAt(beats, seed, amount, hit = null) {
  const a = Math.max(0, Number(amount) || 0);
  if (!(a > 0) || !Number.isFinite(beats)) return 1;
  let g = 1;
  const n = Math.floor(beats / GROW_PHRASE);
  if (n >= 1) {
    const turn = share(seed * 7.31 + n / 3);
    const joins = turn < 1 / 3 ? 1 : clamp01((a / 3 - turn) * 12);
    if (joins > 0) g = 1 - joins * (1 - redraw(beats - n * GROW_PHRASE - 2 * share(seed * 13.7), 1, 3));
  }
  if (hit !== null && beats >= hit) g = Math.min(g, redraw(beats - hit - share(seed * 5.19), 0.5, 2.5));
  return 1 - Math.min(1, a) * (1 - g);
}

/** Watches the calm a big moment brings and keeps the beat it began on. One per loop; `reset` on a new take. */
export function createGrowHits() {
  let up = false;
  let at = null;
  let last = null;
  return {
    step(calm, beats) {
      if (last !== null && beats < last - 1) at = null; // the clock started over
      last = beats;
      if (!up && calm >= HIT_ON) {
        up = true;
        if (at === null || beats - at >= HIT_GAP) at = beats;
      } else if (up && calm <= HIT_OFF) up = false;
      return at;
    },
    reset() {
      up = false;
      at = null;
      last = null;
    },
  };
}

/**
 * The frame's GROW block for the contract: { grow, wave, beats, turn, hit }. `loop` is a loop
 * capture's round (gl/frameClock.mjs loopedRecord): nothing redraws, and the wave closes with it. `whole` draws every mark in
 * full, for a still. `idle` = how much of the breath between the redraws is left (the MOTION dial). Null with both dials at zero: the marks are drawn, cut up and stepped as they were before.
 */
export function growFrame({
  law = Infinity,
  kinemeTime,
  grow = 1,
  wave = 1,
  hit = null,
  loop = null,
  whole = false,
  idle = 1,
}) {
  if (!(grow > 0) && !(wave > 0)) return null;
  const beats = kinemeTime / MOTION_SEC_PER_BEAT;
  const turn = loop
    ? share(loop.p * Math.max(1, Math.round(loop.sec / MOTION_SEC_PER_BEAT / WAVE_BEATS)))
    : share(beats / WAVE_BEATS);
  return {
    law,
    grow,
    wave,
    turn,
    ...(idle < 1 ? { idle } : {}),
    ...(whole ? { still: true } : {}),
    ...(whole || loop ? {} : { beats, ...(hit !== null ? { hit } : {}) }),
  };
}

/**
 * The sixteen floats a self-drawing mark packs in the engraving block (a line mark is never engraved): the map's cell, the piece
 * of the mark this quad shows, the wave, and rock, and [-1 less the swell, how much is drawn, breath, 1 rooted + 2 sideways]. null = this mark is drawn as ever.
 */
export function growWords(it, seed, frame, cell, geo) {
  if (!cell) return null;
  if (!isGrowMark(it.asset, frame.law)) return null;
  const mark = GROW_MARKS[it.asset];
  let grown = frame.beats === undefined ? 1 : grownAt(frame.beats, seed, frame.grow, frame.hit ?? null);
  if (it.grow !== undefined) grown = Math.min(grown, it.grow);
  const w = mark.wave;
  return [
    ...cell,
    ...(geo ? [geo.px, geo.py, geo.sx, geo.sy] : [50, 50, 1, 1]),
    w && !geo ? w.amp * frame.wave : 0,
    w ? w.len : 1,
    share(seed * 3.77),
    geo ? 0 : (mark.rock ?? 0) * frame.wave,
    -1 - (geo ? 0 : (mark.swell ?? 0) * frame.wave),
    grown,
    frame.still ? 0 : (mark.ebb ?? 0) * Math.min(1.5, frame.grow) * (frame.idle ?? 1),
    (w?.root ? 1 : 0) + (w?.side ? 2 : 0),
  ];
}

/** WAVE while LOIS clears the stage (`cut` 0..1): the marks that stay swing a third as far. A take from before COUNT keeps its own. */
export const WAVE_UNDER_CUT = 1 / 3;
export const waveNow = (dial, cut, law) =>
  law < COUNT_LAW || !(cut > 0) ? dial : dial * (1 - (1 - WAVE_UNDER_CUT) * Math.min(1, cut));

/** Where an asset's map sits in the growth texture: columns, rows, and its cell [u, v, du, dv]. Under the maps stand the
 *  characters the stamps count with, `CHARS_HIGH` texels of them. */
export const GROW_COLS = 8; // both sides stay under 4096, which practically every device takes
export const CHARS_HIGH = 384;
export const GROW_ROWS = Math.ceil(GROW_IDS.length / GROW_COLS);
/** The marks' share of the texture's height. */
const MAPS = (GROW_ROWS * GROW_MAP_SIZE) / (GROW_ROWS * GROW_MAP_SIZE + CHARS_HIGH);
export function growCell(asset) {
  const i = GROW_IDS.indexOf(asset);
  return i < 0
    ? null
    : [(i % GROW_COLS) / GROW_COLS, (Math.floor(i / GROW_COLS) / GROW_ROWS) * MAPS, 1 / GROW_COLS, MAPS / GROW_ROWS];
}
