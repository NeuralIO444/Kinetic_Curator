// countLaw.mjs — COUNT: what a stamp reads now, and how far it has rolled to it. A pure reading of the motion clock, so a take
// shows the same numbers every time. The writing rolls up like a mechanical counter: quick in, slow settle.
import { COUNT_CHARS, COUNT_MARKS } from '../data/countMarks.mjs';
import { svgStrokes } from '../engine/rebuildDecompose.js';
import { MOTION_SEC_PER_BEAT } from './frameClock.mjs';
import { drawEase } from './growLaw.mjs';

/** Beats between two steps for a dial position: under 75% every two bars, up to 150% every bar, above it every beat. */
export const countBeats = (amount) => (amount < 0.75 ? 8 : amount < 1.5 ? 4 : 1);
/** The roll takes this many beats, or this share of a short step. */
const ROLL = 1;
const ROLL_SHARE = 0.6;

/**
 * The frame's COUNT block for the contract: { law, n, roll }: the number of the bar (from 1) and how far it has rolled in. A
 * loop capture counts its own bars, so it closes; `whole` (a still) is never caught mid-roll. Null with the dial at zero.
 */
export function countFrame({ law = Infinity, kinemeTime, amount = 1, loop = null, whole = false }) {
  if (!(amount > 0)) return null;
  const beats = Math.max(0, loop ? (loop.p * loop.sec) / MOTION_SEC_PER_BEAT : kinemeTime / MOTION_SEC_PER_BEAT) || 0;
  const every = countBeats(amount);
  const n = Math.floor(beats / every + 1e-9);
  const roll = whole || n === 0 ? 1 : drawEase((beats - n * every) / Math.min(ROLL, every * ROLL_SHARE));
  return { law, n: n + 1, roll };
}

/** What a stamp reads at step `n`: a place in COUNT_CHARS per character. */
export function countReads(mark, n) {
  const digits = mark.read.filter((c) => c === '0').length;
  const number = String(n % 10 ** digits).padStart(digits, '0');
  let d = 0;
  return mark.read.map((c) => {
    if (c === '0') return Number(number[d++]);
    if (c === 'A') return 10 + ((COUNT_CHARS.indexOf(mark.from) - 10 + n - 1) % 26);
    return COUNT_CHARS.indexOf(c[1]);
  });
}

/** The code of a counting stamp in the engraving block's first parameter: -3 and below (GROW holds -1 and just under). */
const CODE = 3;

/**
 * The sixteen floats a counting stamp packs in the engraving block: [middle x, y, height, step], the characters now, the ones
 * before (-1 = none), and [-(3 + field ink + 3 × writing ink), roll, half the window's width, height].
 */
export function countWords(assetId, frame) {
  const mark = COUNT_MARKS[assetId];
  const now = countReads(mark, frame.n);
  const was = countReads(mark, Math.max(1, frame.n - 1));
  const four = (list) => [0, 1, 2, 3].map((i) => list[i] ?? -1);
  return [
    ...mark.at,
    mark.high,
    mark.step,
    ...four(now),
    ...four(was),
    -(CODE + mark.on + 3 * mark.ink),
    frame.roll,
    ...mark.window,
  ];
}

// ── the characters ──────────────────────────────────────────────────────────────────────────────────────────────────
/** Texels across a character's own 100-unit box; characters stand COUNT_COLS to a row under the marks' maps. */
export const COUNT_CELL = 64;
export const COUNT_COLS = 6;
export const COUNT_ROWS = Math.ceil(COUNT_CHARS.length / COUNT_COLS);
/** In the pack a capital is this tall (data/assets/assets-letterforms.js). */
export const COUNT_CAP = 80;

/** How far each texel is inside (+) or outside (-) the drawing, in its own units; two numbers a texel, the second unused. */
export function charMap(svg) {
  const rings = svgStrokes(svg).flatMap((el) => el.lines);
  const edges = rings.flatMap((ring) =>
    ring.map(([x0, y0], i) => {
      const [x1, y1] = ring[(i + 1) % ring.length];
      return [x0, y0, x1 - x0, y1 - y0, (x1 - x0) ** 2 + (y1 - y0) ** 2 || 1];
    }),
  );
  const out = new Float32Array(COUNT_CELL * COUNT_CELL * 2);
  const unit = 100 / COUNT_CELL;
  for (let row = 0; row < COUNT_CELL; row++)
    for (let c = 0; c < COUNT_CELL; c++) {
      const x = (c + 0.5) * unit;
      const y = (row + 0.5) * unit;
      let best = Infinity;
      let odd = false;
      for (const [x0, y0, dx, dy, sq] of edges) {
        const u = Math.min(1, Math.max(0, ((x - x0) * dx + (y - y0) * dy) / sq));
        best = Math.min(best, (x0 + u * dx - x) ** 2 + (y0 + u * dy - y) ** 2);
        if (y0 > y !== y0 + dy > y && x < (dx * (y - y0)) / dy + x0) odd = !odd;
      }
      out[(row * COUNT_CELL + c) * 2] = Math.sqrt(best) * (odd ? 1 : -1);
    }
  return out;
}
