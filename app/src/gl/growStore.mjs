// growStore.mjs — the growth maps, each made once and kept. A map costs 5 to 60 ms, so the live stage makes them ahead of
// time, one per idle moment; a mark that is drawn before its turn gets its map there and then, so the picture never depends
// on when the browser was idle.
import { ASSETS } from '../data/assets/index.js';
import { GROW_IDS, GROW_MARKS } from '../data/growMarks.mjs';
import { COUNT_CHARS } from '../data/countMarks.mjs';
import { charMap } from './countLaw.mjs';
import { growMap } from './growMap.mjs';

const made = new Map(); // asset -> its map, or null when its drawing holds no line

export function growMapOf(asset) {
  if (!made.has(asset)) {
    const art = Object.hasOwn(GROW_MARKS, asset) ? ASSETS.find((a) => a.id === asset) : null;
    made.set(asset, art ? growMap(art.svg, GROW_MARKS[asset]) : null);
  }
  return made.get(asset);
}

/** The map of a character a stamp can show (COUNT), by its place in COUNT_CHARS. */
const chars = new Map();
export function charMapOf(i) {
  if (!chars.has(i)) chars.set(i, charMap(ASSETS.find((a) => a.id === `typ_${COUNT_CHARS[i]}`).svg));
  return chars.get(i);
}

let warming = false;
/** Makes the maps that are still missing, one per idle moment. Asking again does nothing. */
export function warmGrowMaps(idle = globalThis.requestIdleCallback) {
  if (warming || typeof idle !== 'function') return;
  warming = true;
  const next = () => {
    const id = GROW_IDS.find((i) => !made.has(i));
    if (!id) return;
    growMapOf(id);
    idle(next);
  };
  idle(next);
}
