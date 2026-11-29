// engine/figureBirths.mjs — #2568 slice 5 (ruling Q5): the BIRTH BEAT's channel — which figure-gated
// creature tiles were born, and when.
//
// On the deal frame a dealt creature's parts gather into place instead of appearing. For a take to
// replay that gather identically, the beat must be a pure function of the recorded frame inputs — so
// the births are derived from the input sequence itself, by a fold that lives in the RESOLVER (the
// gaitBlend precedent, #2329 follow-up): the resolver steps it once per resolveLayers call — live
// frames, replayed frames and seek catch-up frames alike — and publishes the frame's read through
// gl/liveResolve.mjs's getLastFigureBirths(), which the loop stamps on the contract doc (the
// fluidPull pattern, #2178). The scene contract hands it to the expansion as an opt; the expansion
// offsets each newborn figure's parts by an envelope over the channel's own clock.
//
// THE CLOCK: births are stamped in the resolver's DRIVER time (driverTimeSec over the frame's
// recorded loopTimeMs at the frame's kinemeRate — the same anchored kineme clock construction the
// contract's t is built from, folded from recorded inputs). The contract doc's kinemeTime is a
// loop-local clock that a replay does not reproduce (it anchors when the loop starts and accumulates
// real frame pacing), so stamping births in it would make the beat the one device that replays
// differently; the channel therefore carries its own time, exactly as gaitWorn carries driverSec.
// The publication is { births: { <tile instance key>: <driverSec of its first standing frame> },
// driverSec } — plain data, never landed on the contract.
//
// THE LAW:
//   · A tile's birth is the first frame whose resolved stage has the tile STANDING (a placed item
//     whose pool record is a figure-gated creature tile: category creature, source wetlab, a valid
//     rig, a valid LOOK gate). While it stands continuously the stamp never moves.
//   · A tile that leaves the stage loses its entry; its next standing frame is a new birth (a
//     re-deal gathers again — that is the deal frame the ruling names).
//   · No gated tile standing → the publication is null and the frame is exactly what it was.
//   · The fold never writes to the resolver's outputs: it reads the finished frame. Resolver
//     outputs (and every take recorded before this slice) are untouched by it.
//   · The fold rides the resolver snapshot as an OPTIONAL key (the gaitBlend terms), so a take
//     begun mid-session restores the births in flight; a pre-slice snapshot restores empty.

/** The most birth entries the fold keeps (a stage's gated tiles are far fewer; this bounds a hostile snapshot). */
export const FIGURE_BIRTHS_MAX = 256;
const KEY_MAX = 128;
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const keyOk = (k) => typeof k === 'string' && k.length > 0 && k.length <= KEY_MAX;

/** Is this a well-formed births snapshot? (Fail-closed: a recorded snapshot must never throw the resolver.) */
export function checkFigureBirthsSnapshot(snap) {
  if (!snap || typeof snap !== 'object' || Array.isArray(snap) || !Array.isArray(snap.b)) return false;
  if (snap.b.length > FIGURE_BIRTHS_MAX) return false;
  for (const e of snap.b) {
    if (!Array.isArray(e) || e.length !== 2 || !keyOk(e[0]) || !fin(e[1])) return false;
  }
  return true;
}

/**
 * The fold. step(standingKeys, driverSec) once per resolved frame: standingKeys is the frame's set of
 * standing gated tile instance keys. Returns the frame's publication — { births, driverSec } with a
 * fresh births object — or null when no gated tile stands (the hard gate).
 */
export function createFigureBirths() {
  let births = new Map(); // tile instance key → driverSec of its first standing frame

  function step(standing, tSec) {
    const t = fin(tSec) ? tSec : 0;
    const now = standing instanceof Set ? standing : new Set(standing || []);
    for (const k of now) if (keyOk(k) && !births.has(k)) births.set(k, t);
    for (const k of [...births.keys()]) if (!now.has(k)) births.delete(k);
    while (births.size > FIGURE_BIRTHS_MAX) births.delete(births.keys().next().value); // oldest first
    if (!births.size) return null;
    const out = {};
    for (const k of [...births.keys()].sort()) out[k] = births.get(k);
    return { births: out, driverSec: t };
  }

  return {
    step,
    get size() {
      return births.size;
    },
    /** JSON-safe snapshot, or null when the fold is empty (the resolver snapshot then carries no key). */
    snapshot() {
      if (!births.size) return null;
      return { b: [...births.keys()].sort().map((k) => [k, births.get(k)]) };
    },
    /** Restore a snapshot() (absent / malformed = an empty fold, as a fresh resolver's). */
    restore(snap) {
      births = new Map();
      if (!checkFigureBirthsSnapshot(snap)) return;
      for (const [k, t] of snap.b) births.set(k, t);
    },
    reset() {
      births = new Map();
    },
  };
}
