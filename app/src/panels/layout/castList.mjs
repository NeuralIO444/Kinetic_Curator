// castList.mjs — Casting C11 (#2606): the Cast list's rows as data. Pure, so the panel is a thin skin over it.
// One row per CAST_ROWS entry: its live count (from the standing cast; MARKS from the stage), whether its mute / lock are
// offered, and whether they are on. A row with no honest mute or lock is returned with `canMute` / `canLock` false and a
// `why` the panel shows as the cell's title — never a silent absence.
import {
  CAST_ROWS,
  CAST_ROW_LABEL,
  canMute,
  canLock,
  rowCount,
  rowMuted,
  rowLocked,
  rowHeroes,
} from '../../engine/castHand.js';

const WHY_MUTE = Object.freeze({
  lead: 'The lead is whoever leads the cast — mute the kind that leads instead',
  marks: 'Ordinary marks are the layout’s own — nothing to drop from the cast',
});
const WHY_LOCK = Object.freeze({
  type: 'The type stands where the poet put it — there is no spot to pin',
  marks: 'Ordinary marks are the layout’s own — only heroes can be pinned',
});

/** The row for the Cast entry of the active layer. `entry` = { cast } from the loop, or null. */
export function castListRows({ cast = null, marks = 0, hand = null }) {
  return CAST_ROWS.map((row) => ({
    row,
    label: CAST_ROW_LABEL[row],
    count: rowCount(row, cast, marks),
    canMute: canMute(row),
    canLock: canLock(row),
    muted: rowMuted(row, hand),
    locked: rowLocked(row, hand, cast),
    slots: rowHeroes(row, cast).map((h) => h.slot),
    whyMute: canMute(row) ? 'Drop this from the next cast' : WHY_MUTE[row] || '',
    whyLock: canLock(row) ? 'Pin these heroes — they hold through a recast' : WHY_LOCK[row] || '',
  }));
}
