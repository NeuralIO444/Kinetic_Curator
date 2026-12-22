// lastMove.mjs — which persona moved last (persona plan, step 6). DIRECTORS shows one move and one undo, so DAVIS and LOIS
// each say at which bar their last move landed, and the newer one is the one shown and taken back. Newer is by when it was
// said, not by its bar: the bar counter starts over with REC.

const last = { davis: null, lois: null }; // { bar, seq }
let seq = 0;

/** `bar` of the persona's last move that still stands, or null when there is none. */
export function noteLastMove(persona, bar) {
  if (!(persona in last)) return;
  if (!Number.isInteger(bar)) last[persona] = null;
  else if (last[persona]?.bar !== bar) last[persona] = { bar, seq: ++seq };
}
/** 'davis' | 'lois' | null */
export function lastMover() {
  if (last.lois && (!last.davis || last.lois.seq > last.davis.seq)) return 'lois';
  return last.davis ? 'davis' : null;
}
