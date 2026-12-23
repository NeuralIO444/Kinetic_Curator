// layoutKeep.mjs — a layout that comes with settings of its own (#3022). Pure.
//
// TOTEM needs many small marks that overlap. A press on its tile sets them in one go, and a press on another tile gives back
// what stood before. What stood travels in the params themselves (`layoutBefore`, only while TOTEM is up), so an undo, a
// favorite, a take and a saved project each carry their own, and a TOTEM that came another way has none and gives nothing back.
// What the player changed while on TOTEM is kept for the session (`own`), so coming back finds it (Matt's law of Dec 20,
// 2026: settings stick per layout). A locked dial is never touched.
import { LAYOUT_BEFORE_KEYS, TOTEM_SETUP } from '../data/layout-modes.js';

const take = (from) =>
  Object.fromEntries(LAYOUT_BEFORE_KEYS.filter((k) => from[k] !== undefined).map((k) => [k, from[k]]));
// LITERAL's lock holds what its panel holds: how much, and what of
const held = (locked, k) => locked?.[k] || (k === 'totemSense' && locked?.totemLiteral);
const lay = (over, values, locked) => {
  const next = { ...over };
  for (const k of LAYOUT_BEFORE_KEYS) {
    if (held(locked, k)) continue;
    if (values[k] === undefined) delete next[k];
    else next[k] = values[k];
  }
  return next;
};

/**
 * What a press starts from: the layout on its way in, when TOTEM is one of the two (a tile's MIX takes 2 s to land). A MIX
 * toward a whole voice, or one held by hand, has not arrived, and a press starts from what stands.
 */
export function standingLayout(params, mix) {
  const to = mix?.auto && mix.to?.paletteId === null ? mix.to.params : null; // a layout-only MIX names no palette
  return to && (to.mode === 'totem' || params.mode === 'totem') ? to : params;
}

/** The params a press on tile `mode` starts from, and TOTEM's own settings to remember. The mode itself is the caller's to set. */
export function landLayout(params, mode, own = null, locked = null) {
  const [from, to] = [params.mode === 'totem', mode === 'totem'];
  if (from === to) return { params, own };
  if (to) return { params: { ...lay(params, { ...TOTEM_SETUP, ...own }, locked), layoutBefore: take(params) }, own };
  const { layoutBefore, ...rest } = params;
  return layoutBefore ? { params: lay(rest, layoutBefore, locked), own: take(params) } : { params: rest, own };
}
