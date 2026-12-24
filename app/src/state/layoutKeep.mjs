// layoutKeep.mjs — a layout that comes with settings of its own (#3022). Pure.
//
// TOTEM and LIVING need many small marks that overlap. A press on such a tile sets them in one go, and a press on another tile gives back
// what stood before. What stood travels in the params themselves (`layoutBefore`, only while it is up), so an undo, a
// favorite, a take and a saved project each carry their own, and one that came another way has none and gives nothing back.
// What the player changed while there is kept for the session (`own`), so coming back finds it (Matt's law of Dec 20,
// 2026: settings stick per layout). A locked dial is never touched.
import { LAYOUT_SETUPS, layoutBeforeKeys } from '../data/layout-modes.js';

const take = (from, mode) =>
  Object.fromEntries(
    layoutBeforeKeys(mode)
      .filter((k) => from[k] !== undefined)
      .map((k) => [k, from[k]]),
  );
// LITERAL's lock holds what its panel holds: how much, and what of
const held = (locked, k) => locked?.[k] || (k === 'totemSense' && locked?.totemLiteral);
const lay = (over, values, locked, mode) => {
  const next = { ...over };
  for (const k of layoutBeforeKeys(mode)) {
    if (held(locked, k)) continue;
    if (values[k] === undefined) delete next[k];
    else next[k] = values[k];
  }
  return next;
};

const setupOf = (mode) => (Object.hasOwn(LAYOUT_SETUPS, mode) ? LAYOUT_SETUPS[mode] : null);

/**
 * What a press starts from: the layout on its way in, when one of the two has settings of its own (a tile's MIX takes 2 s to
 * land). A MIX toward a whole voice, or one held by hand, has not arrived, and a press starts from what stands.
 */
export function standingLayout(params, mix) {
  const to = mix?.auto && mix.to?.paletteId === null ? mix.to.params : null; // a layout-only MIX names no palette
  return to && (setupOf(to.mode) || setupOf(params.mode)) ? to : params;
}

/**
 * The params a press on tile `mode` starts from, and what to remember of the layouts with settings of their own, by mode.
 * The mode itself is the caller's to set. `artists`: the same params without what a persona has borrowed, which is never the player's own.
 */
export function landLayout(params, mode, own = null, locked = null, artists = params) {
  if (params.mode === mode) return { params, own };
  let [at, kept] = [params, own];
  if (setupOf(params.mode)) {
    const { layoutBefore, ...rest } = params;
    at = layoutBefore ? lay(rest, layoutBefore, locked, params.mode) : rest;
    if (layoutBefore) kept = { ...own, [params.mode]: take(artists, params.mode) };
  }
  const setup = setupOf(mode);
  if (setup) at = { ...lay(at, { ...setup, ...kept?.[mode] }, locked, mode), layoutBefore: take(at, mode) };
  return { params: at, own: kept };
}
