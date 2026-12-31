// RoomGlyphStrip.jsx — #3077 (phase P4 of #3023): letterbox 56x13 dot-grid glyph
// strip for THE ROOM's four director seats (spec §10). Renders pure pattern tables
// from roomGlyphs.mjs onto a crisp canvas; respects prefers-reduced-motion.
// The figures move on the QUEEN's groove: the phase is read from the one musical
// clock (composition/clockLive.js getMusicalTime().pos, in beats), so a stopped
// clock is a still figure and a take replays the same picture. The repaint timer
// only samples that clock; it never advances the phase itself.
import { useEffect, useRef, useState } from 'react';
import { GLYPH_COLS, GLYPH_ROWS, glyphMotionFor, sampleGlyphStrip } from './roomGlyphs.mjs';
import { getMusicalTime } from '../../composition/clockLive.js';

const DOT_PX = 2;
const REPAINT_MS = 100;
/** Radians of figure turn per beat at speed 1. */
const TURN_PER_BEAT = 0.7;

const SEAT_TONE = Object.freeze({
  cover: '--kc-red',
  overlap: '--kc-davis',
  interlock: '--kc-hybrid',
  'seat-open': '--dim',
});

const REDUCED_QUERY = '(prefers-reduced-motion: reduce)';

/** Live prefers-reduced-motion, following the OS switch while mounted. */
function useReducedMotion() {
  const read = () =>
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia(REDUCED_QUERY).matches;
  const [reduced, setReduced] = useState(read);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia(REDUCED_QUERY);
    const on = () => setReduced(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return reduced;
}

/** The groove position in beats (0 when the clock has nothing). */
function groovePos() {
  const t = getMusicalTime();
  return Number.isFinite(t?.pos) ? t.pos : 0;
}

/**
 * Compact 56x13 dot-grid glyph field for a single director seat.
 * @param {{ seat: 'cover'|'overlap'|'interlock'|'seat-open', stateCode: string|null, seed?: number, className?: string }} props
 */
export function RoomGlyphStrip({ seat, stateCode, seed = 1, className = '' }) {
  const canvasRef = useRef(null);
  const q = glyphMotionFor(stateCode);
  const reduced = useReducedMotion();
  const turning = !reduced && q.motion === 'turning' && q.speed > 0;

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return undefined;
    const ctx = cv.getContext('2d');
    if (!ctx) return undefined;

    const resolveInk = () => {
      if (typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') return '#e8e8e4';
      const token = SEAT_TONE[seat] || '--ink';
      const val = window.getComputedStyle(cv).getPropertyValue(token).trim();
      return val || '#e8e8e4';
    };

    const draw = () => {
      const phase = turning ? groovePos() * TURN_PER_BEAT * q.speed : 0;
      const grid = sampleGlyphStrip(seat, { phase, stateCode, seed });
      const color = resolveInk();
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.fillStyle = color;
      for (let y = 0; y < GLYPH_ROWS; y += 1) {
        for (let x = 0; x < GLYPH_COLS; x += 1) {
          const v = grid[y * GLYPH_COLS + x];
          if (v <= 0.04) continue;
          ctx.globalAlpha = v;
          ctx.fillRect(x * DOT_PX, y * DOT_PX, DOT_PX - 0.35, DOT_PX - 0.35);
        }
      }
      ctx.globalAlpha = 1;
    };

    draw();
    if (!turning) return undefined;
    const id = setInterval(draw, REPAINT_MS);
    return () => clearInterval(id);
  }, [seat, stateCode, seed, turning, q.speed]);

  return (
    <canvas
      ref={canvasRef}
      width={GLYPH_COLS * DOT_PX}
      height={GLYPH_ROWS * DOT_PX}
      className={`room-glyph-canvas ${className}`.trim()}
      data-seat={seat}
      data-motion={turning ? 'turning' : 'still'}
      aria-hidden="true"
    />
  );
}
