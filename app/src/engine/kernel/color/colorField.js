// kernel/color/colorField.js — the `colorfield` palette shift: colour that depends on WHERE a mark stands.
//
// Three seeded points sit on the stage, each holding one palette slot. A mark near a point takes that point's
// swatch; further out it is less and less likely to, until past the point's reach it is dealt like any other mark.
// So a layout reads as pools of colour that dissolve into each other, where every other shift ignores position
// or cuts it into index bands.
//
// The idea is HColorField from HYPE_Processing (Joshua Davis and contributors, hype/HYPE_Processing v2.1.0, BSD
// 3-Clause; see docs/CREDITS.md); no code is copied. Two things differ on purpose. HYPE blends toward the point's
// colour, which makes colours the palette does not hold; here the falloff is a seeded chance of taking the swatch, so
// every mark keeps a real palette slot (the accent and the palette breath both read it). And the falloff is
// HProximity's 1 - d²/r², not HColorField's straight line, so a pool has a solid middle.
//
// Pure. Every draw is on the colour stream: re-rolling colour moves the pools, re-rolling spatial never does.
import { hashU01 } from '../rng.js';

/** The registered string channel (kernel/rng.js STRING_CHANNEL_GROUPS, the colour stream). */
export const COLOR_FIELD_CHANNEL = 'colorfield';
/** How many points a field holds (fewer when the palette has fewer distinct colours). */
export const COLOR_FIELD_POINTS = 3;
/** A point's reach, as a share of the stage diagonal. */
export const COLOR_FIELD_REACH = 0.45;
/** How far from the centre a point sits, as a share of the stage's half width / half height. */
export const COLOR_FIELD_RING = Object.freeze([0.55, 0.95]);

/**
 * Deal the field's points: evenly spaced round the centre from a seeded angle, each a seeded distance out, each on
 * its own colour (a palette may repeat a hex, so distinct slots are not enough).
 * @returns {Array<{ x: number, y: number, slot: number }>} positions in stage pixels
 */
export function dealColorField({ seed, swatches, w, h, seedOffsets = null }) {
  const draw = (k) => hashU01(seed, COLOR_FIELD_CHANNEL, k, seedOffsets);
  const free = (swatches || []).map((_, i) => i).filter((i) => swatches.indexOf(swatches[i]) === i);
  const n = Math.min(COLOR_FIELD_POINTS, free.length);
  const turn = draw(0);
  const points = [];
  for (let i = 0; i < n; i++) {
    const a = (turn + i / n) * Math.PI * 2;
    const r = COLOR_FIELD_RING[0] + (COLOR_FIELD_RING[1] - COLOR_FIELD_RING[0]) * draw(1 + i * 2);
    const [slot] = free.splice(Math.floor(draw(2 + i * 2) * free.length), 1);
    points.push({ x: (w / 2) * (1 + Math.cos(a) * r), y: (h / 2) * (1 + Math.sin(a) * r), slot });
  }
  return points;
}

/** The strongest point at (x, y) and its pull there: 1 on the point, 0 at its reach and beyond (slot -1). */
export function colorFieldPull(points, x, y, w, h) {
  const reachSq = (w * w + h * h) * COLOR_FIELD_REACH * COLOR_FIELD_REACH;
  let slot = -1;
  let pull = 0;
  for (const p of points) {
    const dx = x - p.x;
    const dy = y - p.y;
    const s = 1 - (dx * dx + dy * dy) / reachSq;
    if (s > pull) {
      pull = s;
      slot = p.slot;
    }
  }
  return { slot, pull };
}
