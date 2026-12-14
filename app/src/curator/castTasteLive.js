// castTasteLive.js — Casting C10 (#2605): the live driver of the hierarchy judge. clock:bar → a phrase boundary → one
// verdict, at most one step (castTaste.mjs). A press (KINETIC tap, a Look) is a new deal: the steps clear. The loop reads
// `getCastSteps()` and stamps it on the resolver input, so a take records the steps and a replay re-applies them.
// #2781: a clock restart (REC, a still's rewind) starts a fresh take, so the steps clear with it — the stamp is read
// on every frame's input, so the reset rides clock:restart itself, not the next downbeat (a still captured right
// after the restart must not inherit the old scene's steps).
import { on, Events } from '../composition/eventBus.js';
import { createCastTaste } from './castTaste.mjs';
import { PHRASE_BARS } from './castRecast.mjs';

let taste = createCastTaste();
let baseMarks = null; // { [layerId]: n } the ordinary marks each layer placed (the Cast list's MARKS count)
let baseCasts = null; // the casts the last resolve stood on (by layer id) — the loop hands them in each frame

/** The loop's hand-off: the BASE casts the last resolve stood on (the stamped ones, never the eased frame). */
export const setCastBase = (casts, marks = null) => {
  baseCasts = casts || null;
  baseMarks = marks || null;
};
export const getCastMarks = () => baseMarks;
export const getCastBase = () => baseCasts;

/** The steps stamp the loop puts on the input: null until something has stepped. */
export const getCastSteps = () => taste.stamp();

/**
 * @param isOn    () => CAST gate
 * @param getCtx  () => { cast, count, room, range, locked } the standing base cast and the dials, read at the phrase; null → skip
 * @returns stop()
 */
export function startCastTaste({ isOn = () => true, getCtx }) {
  taste = createCastTaste();
  const stop = [];
  stop.push(on(Events.CLOCK_RESTART, () => taste.reset()));
  stop.push(
    on(Events.CLOCK_BAR, (p) => {
      if (!p || p.bar % PHRASE_BARS !== 0) return;
      if (!isOn()) return; // CAST off: no verdict, no step
      let ctx;
      try {
        ctx = getCtx();
      } catch {
        return;
      }
      if (!ctx || !ctx.cast) return;
      taste.onBar(p.bar, ctx);
    }),
  );
  for (const k of ['KINETIC_TAP', 'LAYOUT_PRESET']) if (Events[k]) stop.push(on(Events[k], () => taste.press()));
  return () => {
    for (const off of stop) off();
    taste.reset();
  };
}
