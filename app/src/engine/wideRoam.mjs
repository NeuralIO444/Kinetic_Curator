// wideRoam.mjs — #2926: SWARM uses the whole stage.
//
// Matt, Dec 20 2026: "wider roam — the flock uses the whole stage"; the same day: every animation a layout makes is smooth
// and follows the 12 principles. Under layout law 1 (data/layout-modes.js), so an old take, link or keep flies as it was.
//
// The flock used to knot: whoever gathered pulled the rest in, and two thirds of the stage stood empty at any moment. Now it
// is a few flights of one flock. Each follows a point that sweeps the stage on a slow closed curve, and the curves are
// spaced round the clock, so while one flight crosses the left another turns on the right. Within a flight every bird keeps
// its own place, so it reads as a loose sheet and not a ball. The pull is soft and grows from nothing: the wind, the
// neighbours and the player's hands still decide how a bird flies, this only decides where the flock has not been.
// Every push also goes through #2925's lag (engine/calmFlight.mjs), so birds bank instead of twitching. Their speed is theirs.
//
// Pure: no clock, no dice. A bird's flight and place come from its number, the curves from the layer's own time.

export const ROAM_FLIGHTS = 5;
/** Seconds for one sweep across and one up and down. They never line up, so the paths do not repeat for minutes. */
export const ROAM_X_SEC = 37;
export const ROAM_Y_SEC = 23;
/** How far the sweeps reach from the middle, and how far a bird's own place stands from its flight's point (stage shares). */
export const ROAM_REACH = 0.34;
export const ROAM_SPREAD = 0.26;
/** The most it pulls (px per frame²), and how far a bird must be from its place to feel all of it (share of the short side). */
export const ROAM_PULL = 0.5;
export const ROAM_FULL = 0.5;

const TAU = Math.PI * 2;
// the golden ratio and its plane sibling: places that never line up, for any number of birds
const place = (i, step) => ((i * step) % 1) * 2 - 1;

/** Does this layer roam wide? */
export const roamsWide = (lp) => !!lp && lp.layoutLaw >= 1 && lp.mode === 'swarm';

/** Where bird `i` belongs at `sec` on a stage `w` x `h`. */
export function roamHome(i, sec, w, h, out = { x: 0, y: 0 }) {
  const turn = (i % ROAM_FLIGHTS) / ROAM_FLIGHTS;
  const n = Math.floor(i / ROAM_FLIGHTS) + 1;
  out.x = w * (0.5 + ROAM_REACH * Math.sin(TAU * (sec / ROAM_X_SEC + turn)) + ROAM_SPREAD * place(n, 0.7548776662));
  out.y = h * (0.5 + ROAM_REACH * Math.sin(TAU * (sec / ROAM_Y_SEC + turn * 2)) + ROAM_SPREAD * place(n, 0.569840291));
  return out;
}

/** The pull on bird `i` at (x, y): toward its place, rising along a smoothstep with the distance. */
export function roamPull(i, x, y, sec, w, h, out = { x: 0, y: 0 }) {
  roamHome(i, sec, w, h, out);
  const dx = out.x - x;
  const dy = out.y - y;
  const d = Math.sqrt(dx * dx + dy * dy);
  const u = Math.min(1, d / (ROAM_FULL * Math.min(w, h)));
  const f = d > 1e-6 ? (ROAM_PULL * u * u * (3 - 2 * u)) / d : 0;
  out.x = dx * f;
  out.y = dy * f;
  return out;
}
