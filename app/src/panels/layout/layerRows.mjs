// layerRows.mjs — #2607: which layer rows stand, and the one quiet line that names what wakes the hidden ones.
/** The row keys each gate shows. */
export const LAYER_ROW_GROUPS = Object.freeze({
  ground: Object.freeze(['groundLean', 'groundNudge', 'groundShadow', 'groundSnap']),
  weather: Object.freeze(['weatherAir']),
  rift: Object.freeze(['riftShear']),
});

/** The params whose rows stand for this stack. */
export function visibleLayerRows({ hasGround = false, hasWeather = false, hasRift = false } = {}) {
  return [
    ...(hasGround ? LAYER_ROW_GROUPS.ground : []),
    ...(hasWeather ? LAYER_ROW_GROUPS.weather : []),
    ...(hasRift ? LAYER_ROW_GROUPS.rift : []),
  ];
}

/** One line naming what wakes the hidden rows, or '' when every row stands. */
export function layerRowsHint({ hasGround = false, hasWeather = false, hasRift = false } = {}) {
  const parts = [];
  if (!hasGround) parts.push('GROUND · EDGE · SHADOW · SNAP with a PATTERN layer below');
  if (!hasWeather) parts.push('WEATHER with an FX HAZE above');
  if (!hasRift) parts.push('RIFT with an FX TEAR above');
  return parts.length ? `Appear: ${parts.join('; ')}.` : '';
}
