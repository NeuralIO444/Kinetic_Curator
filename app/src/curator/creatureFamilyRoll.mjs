// curator/creatureFamilyRoll.mjs — #2709 creatures slice 2: the KINETIC roll re-deals the creature
// citizen's family.
//
// Matt's ruling on #2709 (2026-12-08): KINETIC may change a creature family the artist set; it may
// never turn creatures on. Same shape as the patterns ruling: the artist opens the door, the
// systems may rearrange what is through it. So this roll acts only when the artist has set a family
// (an explicit `family` in assetOptions for the citizen — the artist's own option action removes
// the key when it is set back to the default, so presence means set), and it writes nothing but
// that family: enablement is never touched, in either direction. A citizen the artist turned off
// is left exactly as it stands.
//
// The families are the citizen's own list (curator/creatureCitizen.js, read by the shared kinds
// vocabulary in engine/creatureKinds.mjs). The pick is uniform over the three; a pick that lands on
// the standing family changes nothing and returns null, like a deal that lands on the standing
// look. Pure: (state, rng) in, a replacement assetOptions map or null out; the caller owns the
// store commit.
import { CREATURE_ASSET_ID, CREATURE_FAMILIES, creatureEnabled, creatureFamily } from './creatureCitizen.js';

/**
 * The family deal for one roll. Returns { family, assetOptions } when the roll moves the family,
 * or null when there is nothing lawful to move (no artist-set family, citizen off, or the dice
 * land on the standing family).
 */
export function rollCreatureFamily(state, rng) {
  if (!state || typeof rng !== 'function') return null;
  const options = state.assetOptions;
  const entry = options && typeof options === 'object' ? options[CREATURE_ASSET_ID] : null;
  if (!entry || typeof entry !== 'object' || !CREATURE_FAMILIES.includes(entry.family)) return null;
  if (!creatureEnabled(state)) return null; // off is the artist's word; the roll does not argue
  const pick = CREATURE_FAMILIES[Math.floor(rng() * CREATURE_FAMILIES.length)];
  if (!pick || pick === creatureFamily(state)) return null;
  return {
    family: pick,
    assetOptions: { ...options, [CREATURE_ASSET_ID]: { ...entry, family: pick } },
  };
}
