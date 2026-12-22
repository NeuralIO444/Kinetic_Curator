// grazerGround.mjs — #2951: GRAZERS erase to the background the stage SHOWS.
//
// The resolver stamps a grazing agent in the palette's bg (#287), so the ACCUM over-composite erases beneath it. The palette's
// bg is not always what is on screen: BG WHITE, a standing world's ground, a wash under way and the culture's fold all show
// another colour, and there the grazers mowed discs of the wrong one. The loop owns the background, so it re-stamps here.

/**
 * Paint every grazing item in the shown background, in place (the frame's own items, like applyWash).
 * @param resolved the resolver's layers
 * @param ground   the shown background, or null when it is transparent: nothing to match, so the palette stamp stands
 */
export function stampGrazers(resolved, ground) {
  if (!ground || !Array.isArray(resolved)) return;
  for (const layer of resolved) {
    if (!layer || !Array.isArray(layer.items)) continue;
    for (const it of layer.items)
      if (it && it.graze === true) {
        it.color = ground;
        it.accent = ground;
      }
  }
}
