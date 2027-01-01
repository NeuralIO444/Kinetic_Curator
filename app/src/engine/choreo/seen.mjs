// choreo/seen.mjs — the marks CHOREO placed last, for a persona that has to pick one of them (the garden game, step 2).
//
// One slot per layer, a reference and no copy. Taking a layer's marks empties every slot, so whoever asks once a bar never
// reads a stage that is no longer drawn: a swarm places no marks here, and then there are none to pick.

const seen = new Map(); // layerKey → { items, W, H }

export const seeMarks = (items, { layerKey, W, H }) => {
  seen.set(layerKey, { items, W, H });
};

/** The layer's marks as last placed, { items, W, H }, or null when none were since the last call. Read only. */
export function takeSeenMarks(layerKey) {
  const marks = seen.get(layerKey) ?? null;
  seen.clear();
  return marks;
}
