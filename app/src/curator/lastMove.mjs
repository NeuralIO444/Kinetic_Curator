// lastMove.mjs — which persona moved last (persona plan, step 6). DIRECTORS shows one move and one undo, so DAVIS and LOIS
// each say at which bar their last move landed, and the newer one is the one shown and taken back.

const bars = { davis: null, lois: null };

/** `bar` of the persona's last move that still stands, or null when there is none. */
export function noteLastMove(persona, bar) {
  if (persona in bars) bars[persona] = Number.isInteger(bar) ? bar : null;
}
/** 'davis' | 'lois' | null */
export function lastMover() {
  if (bars.lois !== null && (bars.davis === null || bars.lois >= bars.davis)) return 'lois';
  return bars.davis !== null ? 'davis' : null;
}
