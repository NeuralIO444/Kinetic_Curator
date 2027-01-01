// lastMove.mjs — which persona moved last (persona plan, step 6). DIRECTORS shows one move and one undo, so each source of moves
// says at which bar its last one landed, and the newer one is the one shown and taken back. Newer is by when it was
// said, not by its bar: the bar counter starts over with REC.

const last = { davis: null, lois: null, scene: null, garden: null, ghost: null, specialist: null }; // { bar, seq }
let seq = 0;

/** `bar` of the persona's last move that still stands, or null when there is none. */
export function noteLastMove(persona, bar) {
  if (!(persona in last)) return;
  if (!Number.isInteger(bar)) last[persona] = null;
  else if (last[persona]?.bar !== bar) last[persona] = { bar, seq: ++seq };
}
/** The bar one persona's last move landed on, or null. */
export const lastMoveBar = (persona) => last[persona]?.bar ?? null;
/** The newest move by anyone but these: { who, seq }, or null. `seq` is new with every move. */
export function lastMoveBut(...these) {
  let who = null;
  for (const k of Object.keys(last))
    if (!these.includes(k) && last[k] && (!who || last[k].seq > last[who].seq)) who = k;
  return who && { who, seq: last[who].seq };
}
/**
 * 'davis' (his dials and sound) | 'lois' (his cut and hush) | 'scene' (either one's palette or Look) | 'garden' (a god's move) |
 * 'ghost' (ghostsLive.js) |
 * 'specialist' (specialtyLive.js) | null
 */
export function lastMover() {
  let who = null;
  for (const k of Object.keys(last)) if (last[k] && (!who || last[k].seq > last[who].seq)) who = k;
  return who;
}
