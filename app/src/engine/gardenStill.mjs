// gardenStill.mjs — GARDEN GD7 (#2843, spec G28): the room's "still" command, as one recorded input.
//
// No room-command source exists in the app (the room is audio levels and persona codes), so this is the smallest one
// (Matt's ruling, 2026-12-21; no UI, G26): `requestGardenStill()` asks; the live loop's `gardenStillInput(beats)` turns
// the ask into the optional recorded input
//
//   input.gardenStill = [phrase, …]     the 16-beat phrases (motion beats) DAVIS stands the pools down for
//
// An ask names the NEXT phrase (DAVIS deals on phrase boundaries). A phrase stays listed past its end for as long as the breeze takes to rise again, so the
// garden can ease back in from it; then it drops and the frame carries no key, exactly the older input shape. Asking
// again during a still phrase holds the next one too. The garden itself crossfades (engine/gardenJudge.mjs).
import { PHRASE_BEATS } from './garden.js';
import { PHRASE_EASE_BEATS } from './gardenBreeze.mjs';

const NO_INPUT = Object.freeze({});

export function createGardenStill() {
  let asked = false;
  let last = null;
  let stamp = NO_INPUT;
  return {
    request() {
      asked = true;
    },
    /** One frame: what the resolver's input gains. `beats` is the frame clock's motionBeats (null = no v1 clock). */
    input(beats) {
      if (typeof beats !== 'number' || !Number.isFinite(beats)) return NO_INPUT;
      if (last !== null && beats < last - 1) stamp = NO_INPUT; // the clock started over: the old phrases mean nothing
      last = beats;
      const held = stamp.gardenStill || [];
      const list = held.filter((p) => beats < (p + 1) * PHRASE_BEATS + PHRASE_EASE_BEATS);
      const next = Math.floor(beats / PHRASE_BEATS) + 1;
      if (asked && !list.includes(next)) list.push(next);
      asked = false;
      if (list.length !== held.length || list.some((p, i) => p !== held[i]))
        stamp = list.length ? Object.freeze({ gardenStill: Object.freeze(list) }) : NO_INPUT;
      return stamp;
    },
  };
}

const live = createGardenStill(); // one stage, one room
/** The room says "still". */
export const requestGardenStill = () => live.request();
/** The live loop's call: {} unless a still stands. */
export const gardenStillInput = (beats) => live.input(beats);
