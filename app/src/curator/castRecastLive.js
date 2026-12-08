// castRecastLive.js — Casting C9 (#2604): the live driver of the QUEEN's recast. clock:bar → one phrase boundary → her
// call (castRecast.mjs). Presses restart her count. The loop reads `getCastRecast()` and stamps it on the resolver input
// (a recorded input — a take keeps it, and a replay re-derives the same casts, stamped by C6).
import { on, Events } from '../composition/eventBus.js';
import { createCastRecaster, PHRASE_BARS } from './castRecast.mjs';

let recaster = createCastRecaster();

/** The recast epoch the loop stamps: 0 until she has recast once. */
export const getCastEpoch = () => recaster.epoch();

/** @returns stop() */
export function startCastRecast({ isOn = () => true, call = null, every } = {}) {
  recaster = createCastRecaster({ every, call });
  const stop = [];
  stop.push(
    on(Events.CLOCK_BAR, (p) => {
      if (!p || p.bar % PHRASE_BARS !== 0) return;
      if (!isOn()) {
        recaster.press(); // CAST off: nothing to recast, and her count does not bank up
        return;
      }
      recaster.onBar(p.bar);
    }),
  );
  for (const k of ['KINETIC_TAP', 'LAYOUT_PRESET']) if (Events[k]) stop.push(on(Events[k], () => recaster.press()));
  return () => {
    for (const off of stop) off();
    recaster.reset();
  };
}
