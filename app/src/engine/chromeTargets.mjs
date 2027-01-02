// chromeTargets.mjs — #2768 (Loot CH2, Refs #2413): per-tag / per-role chrome fill binding.
//
// Modelled directly on `engine/colorTargets.mjs` (#2416). A Look may declare `chromeTargets`
// in any of these forms:
//   - `['metal', 'chrome']`                     — authored asset tags (`asset.tags`)
//   - `[{ tag: 'blob' }, { role: 'hero' }]`     — tag and/or role objects (OR semantics)
//   - `'*'`                                     — every mark on the layer
// A layer may also set `layoutParams.material === 'chrome'` for a layer-wide chrome fill.
//
// Dormant tags (no mark in the active pool carries them) bind nothing, so a Look stays
// byte-identical until matching assets are on stage. Chrome composes orthogonally with
// `glass` (per Matt's ruling in #2768 / `docs/design/loot-gaps-spec.md` §4); mutually
// exclusive ink ramps (`plate`, `wash`, `stipple`) yield to `chrome` on flagged marks.
import { CHROME_MATERIAL } from './chromeBody.mjs';

/**
 * Resolve a Look's chrome bindings against the active asset pool and optional `layoutParams`.
 * Returns `null` when nothing binds (every shipped Look today), so unflagged builds stay
 * zero-overhead and byte-identical.
 *
 * @returns {{ all: boolean, byAsset: Set<string>, roles: Set<string> } | null}
 */
export function resolveChromeTargets(look, assets, layoutParams = null) {
  if (layoutParams?.material === CHROME_MATERIAL) {
    return { all: true, byAsset: new Set(), roles: new Set() };
  }
  const spec = look?.chromeTargets;
  if (!spec) return null;
  if (spec === '*') {
    return { all: true, byAsset: new Set(), roles: new Set() };
  }
  if (!Array.isArray(spec) || spec.length === 0) return null;

  const pool = Array.isArray(assets) ? assets : [];
  const tags = new Set();
  const roles = new Set();
  let all = false;

  for (const entry of spec) {
    if (entry === '*') {
      all = true;
      break;
    }
    if (typeof entry === 'string' && entry.length > 0) {
      tags.add(entry);
    } else if (entry && typeof entry === 'object') {
      if (typeof entry.tag === 'string' && entry.tag.length > 0) tags.add(entry.tag);
      if (typeof entry.role === 'string' && entry.role.length > 0) roles.add(entry.role);
    }
  }

  if (all) return { all: true, byAsset: new Set(), roles: new Set() };

  const byAsset = new Set();
  if (tags.size > 0) {
    for (const a of pool) {
      if (!a || !a.id || !Array.isArray(a.tags)) continue;
      if (a.tags.some((t) => tags.has(t))) byAsset.add(a.id);
    }
  }

  if (byAsset.size === 0 && roles.size === 0) return null;
  return { all: false, byAsset, roles };
}

/**
 * Return true when `item` matches the resolved chrome binding set.
 * Supports explicit `item.role`, cast hero markers (`castSlot` → `'hero'`,
 * `castLead` → `'lead'`), and asset-id tag matches (string or object `item.asset`).
 */
export function isChromeTarget(targets, item) {
  if (!targets || !item) return false;
  if (targets.all) return true;
  const id = item.assetId ?? (typeof item.asset === 'string' ? item.asset : item.asset?.id);
  if (id && targets.byAsset.has(id)) return true;
  if (targets.roles.size > 0) {
    if (typeof item.role === 'string' && targets.roles.has(item.role)) return true;
    if (item.castSlot !== undefined && targets.roles.has('hero')) return true;
    if (item.castLead === true && targets.roles.has('lead')) return true;
  }
  return false;
}
