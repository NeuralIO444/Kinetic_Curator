// grazerGround.mjs — #2951: GRAZERS erase to the background the stage SHOWS.
//
// The resolver stamps a grazing agent in the palette's bg (#287), so the ACCUM over-composite erases beneath it. The palette's
// bg is not always what is on screen: BG WHITE, a standing world's ground, a wash under way and the culture's fold all show
// another colour, and there the grazers mowed discs of the wrong one. The loop owns the background, so it re-stamps here.

/**
 * The frame's layers with every grazing item in the shown background. The layers and items are copied, never written: the
 * resolver keeps its last items for morphs and snapshots, and a colour written there would reach the take's hashes.
 * @param resolved the resolver's layers
 * @param ground   the shown background, or null when it is transparent: nothing to match, so the palette stamp stands
 * @returns the same array when nothing grazes
 */
export function grazersOnGround(resolved, ground) {
  if (!ground || !Array.isArray(resolved)) return resolved;
  const grazes = (layer) => !!layer && Array.isArray(layer.items) && layer.items.some((it) => it && it.graze === true);
  if (!resolved.some(grazes)) return resolved;
  return resolved.map((layer) =>
    grazes(layer)
      ? {
          ...layer,
          items: layer.items.map((it) => (it && it.graze === true ? { ...it, color: ground, accent: ground } : it)),
        }
      : layer,
  );
}
