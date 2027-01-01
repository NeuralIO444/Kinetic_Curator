// choreo/ghostMoves.mjs — what the ghosts of the garden do to the stage, and INTERLOCK between its two gods, as CHOREO
// moves (the garden game, step 2). Pure.
//
//   stir        one mark swells and flickers, and the ones beside it dim: a ghost waits in it
//   crush       COMPRESSION: the marks around it slip sideways in bands, like a broken picture
//   burst       BLAST: they are thrown outward and tipped, and kick on the beat
//   square      SWISS GRIT: they pull onto a tight grid and stand straight
//   near-grid   NEAR GRID: the same calmly, small and wide, with the one mark out of line
//   interlock   INTERLOCK: the marks on both sides of a line close up into each other like teeth
//
// Every pose moves smoothly with the mark's own place and angle, so nothing jumps on a layout that moves by itself.
import { registerMove } from './moves.mjs';

const TAU = Math.PI * 2;
/** How far from its spot a ghost's hand reaches, in short sides. */
export const GHOST_REACH = 0.4;
/** NEAR GRID's is wider and lighter. */
export const NEAR_GRID_REACH = 0.46;
/** How many times a beat the mark dims. Slow on purpose: under three times a second up to 240 beats a minute. */
export const FLICKER_PER_BEAT = 0.75;
/** INTERLOCK: how wide his border is to each side, and one tooth. */
export const BORDER_REACH = 0.3;
export const TOOTH = 0.17;

const bell = (d, reach) => Math.exp(-((d / reach) ** 2));
/** 1 near the spot, 0 from `reach` on. */
const near = (d, reach) => {
  const x = Math.min(1, Math.max(0, (reach - d) / (0.45 * reach)));
  return x * x * (3 - 2 * x);
};
/** The ground around a ghost's patch clears a little, so what it did stands out (the grove's calm ring, lighter). */
const calm = (d, reach) => near(Math.abs(d - reach), 0.12) * (1 - near(d, reach));
/** The way from v to the nearest line of a grid of `cell`: pulled twice, so it lands close and still never jumps. */
const toLine = (v, cell) => {
  const pull = (u) => u - (0.95 * cell * Math.sin((TAU * u) / cell)) / TAU;
  return pull(pull(v)) - v;
};
const spotOf = ({ px, py, gap }) => {
  const d = Math.hypot(px, py);
  return { d, own: bell(d, Math.min(0.06, 0.45 * gap)) };
};

registerMove({
  id: 'stir',
  says: 'One mark swells and flickers, and the ones beside it dim a little.',
  local: true,
  pose(at) {
    const { d, own } = spotOf(at);
    const beside = near(d, 0.27) * (1 - own);
    const grow = 1 + 1.1 * own - 0.25 * beside;
    const dim = 0.5 - 0.5 * Math.cos(TAU * FLICKER_PER_BEAT * at.beat);
    return { sx: grow, sy: grow, dRot: 20 * own * Math.sin((TAU * at.beat) / 4), dAlpha: -0.8 * own * dim - 0.75 * beside };
  },
});

registerMove({
  id: 'crush',
  says: 'The marks around one spot slip sideways in bands, like a picture that broke.',
  pose(at) {
    const { d } = spotOf(at);
    const k = near(d, GHOST_REACH);
    const band = Math.sin((TAU * at.py) / 0.2);
    const slip = Math.tanh(2.5 * band);
    // the bands creep on through the bar, so the break is alive
    const creep = 0.8 + 0.2 * Math.sin((TAU * at.beat) / 8);
    const grow = 1 + k * (0.1 + 0.6 * slip);
    return {
      dx: 0.2 * slip * creep * k * at.unitPx,
      dy: toLine(at.py - 0.05, 0.1) * k * at.unitPx,
      sx: grow,
      sy: grow,
      dRot: 0.8 * toLine(at.rotation, 90) * k,
      dAlpha: -0.35 * k * Math.max(0, -slip) - 0.7 * calm(d, GHOST_REACH),
    };
  },
});

registerMove({
  id: 'burst',
  says: 'The marks around one spot are thrown outward and tipped, and kick on the beat.',
  pose(at) {
    const { d } = spotOf(at);
    const k = near(d, GHOST_REACH);
    const kick = 0.8 + 0.2 * Math.cos(TAU * at.beat);
    const out = d > 1e-6 ? (0.13 * k * kick * Math.min(1, d / 0.05)) / d : 0;
    const wild = Math.sin(23 * at.px + 31 * at.py);
    const grow = 1 + k * (0.3 + 0.4 * wild * kick);
    return {
      dx: out * at.px * at.unitPx,
      dy: out * at.py * at.unitPx,
      dRot: 44 * k * Math.sin(17 * at.px - 29 * at.py),
      sx: grow,
      sy: grow,
    };
  },
});

registerMove({
  id: 'square',
  says: 'The marks around one spot pull onto a tight grid and stand straight.',
  pose(at) {
    const { d } = spotOf(at);
    const k = near(d, GHOST_REACH);
    const grow = 1 + 0.3 * k;
    return {
      dx: toLine(at.px, 0.12) * k * at.unitPx,
      dy: toLine(at.py, 0.12) * k * at.unitPx,
      dRot: toLine(at.rotation, 90) * k,
      sx: grow,
      sy: grow,
      dAlpha: -0.7 * calm(d, GHOST_REACH),
    };
  },
});

registerMove({
  id: 'near-grid',
  says: 'The marks around one spot line up, small and calm, and one of them stands out of line.',
  pose(at) {
    const { d, own } = spotOf(at);
    const k = near(d, NEAR_GRID_REACH) * (1 - own);
    const grow = 1 - 0.35 * k + 0.6 * own;
    return {
      dx: (toLine(at.px, 0.09) * k + 0.03 * own) * at.unitPx,
      dy: (toLine(at.py, 0.09) * k - 0.02 * own) * at.unitPx,
      dRot: toLine(at.rotation, 90) * k + 28 * own,
      sx: grow,
      sy: grow,
      dAlpha: -0.7 * calm(d, NEAR_GRID_REACH),
    };
  },
});

registerMove({
  id: 'interlock',
  says: 'The marks on both sides of a line close up into each other like the teeth of a zip.',
  pose(at) {
    const across = at.px * at.ux + at.py * at.uy;
    const along = at.py * at.ux - at.px * at.uy;
    const far = Math.abs(across);
    const k = near(far, BORDER_REACH);
    // which side it stands on; a mark on the line itself is nobody's and stays
    const side = Math.tanh(across / 0.03);
    // each side has its own teeth, half a tooth apart, so one fills the other's gaps
    const way = toLine(along - (side * TOOTH) / 4, TOOTH) * k * Math.abs(side);
    const close = -side * 0.55 * far * k;
    // past the border the ground opens a little, so the seam reads
    const apart = near(Math.abs(far - BORDER_REACH), 0.16) * (1 - k);
    const grow = 1 + 0.45 * k - 0.2 * apart;
    return {
      dx: (close * at.ux - way * at.uy) * at.unitPx,
      dy: (close * at.uy + way * at.ux) * at.unitPx,
      dRot: 24 * side * k,
      sx: grow,
      sy: grow,
      dAlpha: -0.4 * apart,
    };
  },
});
