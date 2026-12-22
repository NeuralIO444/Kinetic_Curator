// phylloDrift.mjs — #2931: PHYLLO breathes through its arm families, and has three presets.
//
// Matt, Dec 20 2026: "both — animate the angle (slow drift through the arm families) and named presets for the best angles";
// Dec 22: one full drift about every two minutes; SUNFLOWER, PINWHEEL, SPOKES.
//
// The drift adds a small turn to the angle between one mark and the next, so mark i turns i times that much: the heart
// stands nearly still while the rim turns. The arms straighten, wind the other way, and come back. It goes and returns along a
// cosine, so it has no corner and no jump, and at 0 s and every two minutes after it the head stands exactly as dealt.
//
// Pure functions of (seconds, count). A pass over the placed marks, undone each frame like the other position passes.

export const PHYLLO_DRIFT_SEC = 120;
/** How far the rim has turned past the heart at the far end of the drift (degrees). Set by eye: at 540 the arms close up into a disc. */
export const PHYLLO_DRIFT_DEG = 240;

/** The chips. SEED is the head the seed deals (5, 8 or 13 arms); the other three are fixed angles (sample/stageLaw1.js). */
export const PHYLLO_LABELS = Object.freeze({
  seed: 'SEED',
  sunflower: 'SUNFLOWER',
  pinwheel: 'PINWHEEL',
  spokes: 'SPOKES',
});
export const PHYLLO_FORMS = Object.freeze(Object.keys(PHYLLO_LABELS));

/** The turn each mark adds to the one before it (degrees) at `sec`, for a head of `count` marks. */
export function phylloTurn(sec, count, amount = 1) {
  if (!(amount > 0) || !(count > 1) || !Number.isFinite(sec)) return 0;
  const way = (1 - Math.cos((2 * Math.PI * sec) / PHYLLO_DRIFT_SEC)) / 2;
  return (amount * PHYLLO_DRIFT_DEG * way) / (count - 1);
}

/** Turn the placed marks around the stage's middle, against the way the arms curl. Returns the undo, or null when nothing moved. */
export function applyPhylloDrift(soa, { turn, w, h, curl = 1 }, still = null) {
  if (!turn) return null;
  const x0 = soa.x.slice(0, soa.n);
  const y0 = soa.y.slice(0, soa.n);
  for (let k = 0; k < soa.n; k++) {
    if (still && still[k] === 1) continue;
    const a = (-curl * soa.index[k] * turn * Math.PI) / 180;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const dx = x0[k] - w / 2;
    const dy = y0[k] - h / 2;
    soa.x[k] = w / 2 + dx * c - dy * s;
    soa.y[k] = h / 2 + dx * s + dy * c;
  }
  return () => {
    soa.x.set(x0);
    soa.y.set(y0);
  };
}
