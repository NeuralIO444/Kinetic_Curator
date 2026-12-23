// layoutKeep.mjs — a layout that comes with settings of its own (#3022). Pure.
//
// TOTEM needs many small marks that overlap. A press on its tile sets them in one go, and a press on another tile gives back
// what stood before. What the player changed while on TOTEM is kept for TOTEM, so coming back finds it (Matt's law of Dec 20,
// 2026: settings stick per layout). A locked dial is never touched. `kept` lives for the session: `{ own, before }`.
export const TOTEM_SETUP = Object.freeze({
  count: 640,
  scale: Object.freeze({ x: Object.freeze([0.3, 1]), y: Object.freeze([0.3, 1]) }),
  alpha: Object.freeze([45, 90]),
  overlap: true,
});
/** What stands aside while TOTEM is up, and what TOTEM keeps on top of that. */
const SHARED = Object.keys(TOTEM_SETUP);
const OWN = [...SHARED, 'totemLiteral', 'totemSense', 'fillShape'];

const take = (from, keys) => Object.fromEntries(keys.filter((k) => from[k] !== undefined).map((k) => [k, from[k]]));
const lay = (over, values, keys, locked) => {
  const next = { ...over };
  for (const k of keys) {
    if (locked?.[k]) continue;
    if (values[k] === undefined) delete next[k];
    else next[k] = values[k];
  }
  return next;
};

/** The params a press on tile `mode` starts from, and what to remember. The mode itself is the caller's to set. */
export function landLayout(params, mode, kept = null, locked = null) {
  const [from, to] = [params.mode === 'totem', mode === 'totem'];
  if (from === to) return { params, kept };
  if (to)
    return {
      params: lay(params, { ...TOTEM_SETUP, ...kept?.own }, OWN, locked),
      kept: { own: kept?.own ?? null, before: take(params, OWN) },
    };
  return {
    params: kept?.before ? lay(params, kept.before, OWN, locked) : params,
    kept: { own: take(params, OWN), before: null },
  };
}
