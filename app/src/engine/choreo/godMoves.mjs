// choreo/godMoves.mjs — what the two gods of the garden do to the stage, as CHOREO moves (the garden game, step 1). Pure.
//
//   grove (DAVIS)   a patch of the stage blooms: the marks around one place grow and bunch into petals
//   moon (LOIS)     a round of empty ground opens: the marks in it step out to its edge, the ones at its heart fade
//
// Each has a place, not only a reach. A move carries one number of its own, its direction, so the place is read from it:
// PLACE_OUT of the short side from the middle, that way. Time, wind-up, weight and the limit are CHOREO's, as for any move.
import { registerMove } from './moves.mjs';

/** How far from the middle a god's place lies, as a share of the short side. */
export const PLACE_OUT = 0.2;
/** How wide the flower is, and its petals. */
export const GROVE_REACH = 0.4;
export const PETALS = 5;
/** How far a petal bends on its way out, in radians per short side. */
const PETAL_LEAN = 1.6;
/** How wide the ring of calm around it is. */
const MOAT = 0.1;
/** The moon's edge. */
export const MOON_EDGE = 0.25;
/** Marks nearer the moon's heart than this share of its edge fade out. CHOREO's limit keeps a mark from walking all the way. */
export const MOON_HEART = 0.6;

const smooth = (x) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};
/** The mark from the god's place, in shares of the short side: { x, y, far }. */
const fromPlace = ({ x, y, unitPx, ux, uy }) => {
  const px = x / unitPx - PLACE_OUT * ux;
  const py = y / unitPx - PLACE_OUT * uy;
  return { x: px, y: py, far: Math.hypot(px, py) };
};

registerMove({
  id: 'grove',
  says: 'A patch of the stage blooms: marks around one place grow and turn into the petals of a flower.',
  pose(at) {
    const p = fromPlace(at);
    // how far along its petal a mark stands: a petal is long down its middle and short beside it, so its rim is the flower's
    const turn = PETALS * (Math.atan2(p.y, p.x) - PETAL_LEAN * p.far);
    const rim = GROVE_REACH * (0.72 + 0.28 * Math.cos(turn));
    const near = 1 - smooth((p.far / rim - 0.8) / 0.4);
    // in the petal marks grow and close up around its middle; past the rim they shrink, fade and step back, so the flower stands clear
    const moat = p.far > rim ? Math.exp(-(((p.far - rim) / MOAT) ** 2)) : 0;
    if (near === 0 && moat < 0.01) return {};
    const side = (-0.5 * Math.sin(turn) * near * at.unitPx) / PETALS;
    const out = p.far > 1e-6 ? (0.09 * moat * at.unitPx) / p.far : 0;
    const grow = 1 + 0.95 * near - 0.5 * moat * (1 - near);
    const dAlpha = -0.92 * smooth(1.4 * moat) * (1 - near);
    return { dx: out * p.x - side * p.y, dy: out * p.y + side * p.x, dRot: 32 * near, sx: grow, sy: grow, dAlpha };
  },
});

registerMove({
  id: 'moon',
  says: 'A round of empty ground opens: marks step out to its edge and the ones at its heart fade.',
  pose(at) {
    const p = fromPlace(at);
    // past the edge the neighbours give a little way too, so the ring is not a cut
    const out = p.far < MOON_EDGE ? MOON_EDGE - 0.9 * p.far : 0.1 * MOON_EDGE * Math.exp(-(p.far - MOON_EDGE) / 0.08);
    const k = p.far > 1e-6 ? (out * at.unitPx) / p.far : 0;
    const heart = smooth((MOON_HEART * MOON_EDGE - p.far) / (0.4 * MOON_HEART * MOON_EDGE));
    return { dx: k * p.x, dy: k * p.y, dAlpha: -heart };
  },
});
