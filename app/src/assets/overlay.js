import { ingestSvg, duplicateAsset, isHostile, disallowedTag, overlayId, errorHint } from './ingest.js';
import { sanitizeGradient } from './gradient.js';
import { normalizeRegions, normalizeRegionSlots, REGION_SLOTS } from './regionSlots.js';
import { sanitizeRegionKinemes } from '../data/regionKinemes.js';
import { sanitizeRig, sanitizeKin, sanitizeFigureLook, sanitizeFigureOrnament } from '../engine/creatureRig.js';
import { sanitizeAssetTags } from '../data/assetFacets.js';
import { sanitizeTraits } from './assetTraits.js';
import { BEAST_CATEGORY, isBeastTileId, isWetlabTile } from '../engine/creatureTileId.js';

export const OVERLAY_CAP = 32;

/**
 * #1707 — tags the LOAD path accepts on top of import's allowlist. Duplicating a canon asset keeps its markup when
 * re-ingest refuses it (duplicateIntoOverlay's fallback), and 17 canon stamps are `<text>`; refusing `text` here would
 * silently drop every duplicated stamp from a saved project. `<text>` carries no link or script surface.
 */
const LOAD_EXTRA_TAGS = Object.freeze(['text']);

/**
 * #701/#708 — this is the ONE trust boundary a custom asset's `gradient`
 * field crosses: everything else (duplicateAsset spreading `...asset`,
 * mergePool reading `asset.gradient` off canon or overlay alike) already
 * carries an object-shaped field through untouched. A project file is
 * untrusted input, so the field is re-validated here with the same
 * sanitizeGradient the bakers trust — never passed through raw. Omitted
 * (not `null`) when absent or invalid, so an asset with no gradient is
 * indistinguishable from one that never had the field, and `hasGradient()`
 * / the `raw.gradient` checks in liveLoop.mjs stay false as intended.
 */
/** #1942: the raw tag list's door — strings only, ≤ 32 chars, deduped, ≤ 24 (was passed through unvalidated). */
function cleanRawTags(tags) {
  if (!Array.isArray(tags)) return ['overlay'];
  const out = [];
  for (const t of tags) if (typeof t === 'string' && t.length > 0 && t.length <= 32 && !out.includes(t)) out.push(t);
  return out.slice(0, 24);
}

export function sanitizeOverlay(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    if (out.length >= OVERLAY_CAP) break;
    // #1707: the same tag allowlist import enforces (plus LOAD_EXTRA_TAGS), not only the hostile-pattern match
    if (isHostile(raw.svg) || disallowedTag(raw.svg, LOAD_EXTRA_TAGS)) continue;
    const id = String(raw.id || '');
    if (!id.startsWith('user:')) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    const gradient = sanitizeGradient(raw.gradient);
    // #725: region mattes — detected regions and their slot assignments.
    // Trust boundary: both are re-validated here, never passed through raw.
    // Written only when set, so an asset without mattes is indistinguishable
    // from one that never had them.
    const regions = normalizeRegions(raw.regions);
    const regionSlots = normalizeRegionSlots(raw.regionSlots);
    // #1434: per-region kineme assignments (the family defaults an import
    // was auto-tagged with) — re-validated against the record's own
    // regions with the resolver's sanitizer, never passed through raw.
    // Written only when set, like the mattes above.
    const regionKinemes = sanitizeRegionKinemes(raw.regionKinemes, regions);
    // #2709 — a beast tile is its own category. A legacy one (minted as "creature", with a "creature" tag) is moved
    // over here, at the door every saved, loaded and replayed tile passes; nothing else in it changes.
    const legacyBeast = raw.source === 'wetlab' && raw.category === 'creature' && isBeastTileId(id);
    const tile = {
      category: legacyBeast ? BEAST_CATEGORY : raw.category || 'fragments',
      source: raw.source || 'overlay',
    };
    const tags = cleanRawTags(raw.tags);
    out.push({
      id,
      category: tile.category,
      weight: raw.weight || 'medium',
      tags: legacyBeast && Array.isArray(tags) ? tags.filter((t) => t !== 'creature') : tags,
      compound: !!raw.compound,
      source: tile.source,
      svg: String(raw.svg),
      ...(gradient ? { gradient } : {}),
      ...(regions.length ? { regions } : {}),
      ...(REGION_SLOTS.some((s) => regionSlots[s]) ? { regionSlots } : {}),
      ...(regionKinemes ? { regionKinemes } : {}),
      // #1942 — measured traits (computed on arrival) and the artist's tag edits, each re-validated here
      ...((traits) => (traits ? { traits } : {}))(sanitizeTraits(raw.traits)),
      ...((tagEdits) => (tagEdits ? { tagEdits } : {}))(sanitizeAssetTags(raw.tagEdits)),
      // #1851 — a wet-lab creature tile's invisible bones, re-validated here like every field (never passed through raw)
      ...((rig) => (rig ? { rig } : {}))(isWetlabTile(tile) ? sanitizeRig(raw.rig) : null),
      // #1947 — a creature tile's family (the founder its skeleton descends from), re-validated like every field
      ...((kin) => (kin ? { kin } : {}))(isWetlabTile(tile) ? sanitizeKin(raw.kin) : null),
      // #2568 slice 1 — a creature tile's LOOK gene (the figure gate), re-validated like every field
      ...((look) => (look ? { look } : {}))(isWetlabTile(tile) ? sanitizeFigureLook(raw.look) : null),
      // #2568 slice 4 — a creature tile's ornament count (the figure gate's genome channel), re-validated
      // like every field: a bounded non-negative integer, written only when set
      ...((ornament) => (ornament != null ? { ornament } : {}))(
        isWetlabTile(tile) ? sanitizeFigureOrnament(raw.ornament) : null,
      ),
    });
  }
  return out;
}

export function mergePool(canon, overlay) {
  return [...canon, ...sanitizeOverlay(overlay)];
}

export function duplicateIntoOverlay(source, overlay) {
  const clean = sanitizeOverlay(overlay);
  const taken = new Set(clean.map((a) => a.id));
  const copy = duplicateAsset(source, taken);
  if (!copy.ok) return { ok: false, error: copy.error, hint: errorHint(copy.error), overlay: clean };
  if (clean.length >= OVERLAY_CAP)
    return { ok: false, error: 'overlay full', hint: errorHint('overlay full'), overlay: clean };
  const checked = ingestSvg(`<svg>${copy.asset.svg}</svg>`, { id: copy.asset.id.replace(/^user:/, '') });
  const asset = checked.ok ? { ...copy.asset, svg: checked.asset.svg, compound: checked.asset.compound } : copy.asset;
  return { ok: true, asset, overlay: [...clean, asset] };
}

export function ingestIntoOverlay(rawSvg, overlay, hint = 'ingest', opts = {}) {
  const clean = sanitizeOverlay(overlay);
  if (clean.length >= OVERLAY_CAP)
    return { ok: false, error: 'overlay full', hint: errorHint('overlay full'), overlay: clean };
  const taken = new Set(clean.map((a) => a.id));
  let base = String(hint || 'ingest').replace(/\.svg$/i, '');
  const source = opts.source || 'ingest';
  const ingestOpts = { id: base };
  if (opts.category) ingestOpts.category = opts.category;
  if (opts.weight) ingestOpts.weight = opts.weight;
  let parsed = ingestSvg(rawSvg, ingestOpts);
  if (!parsed.ok)
    return { ok: false, error: parsed.error, hint: parsed.hint || errorHint(parsed.error), overlay: clean };
  let n = 2;
  while (taken.has(parsed.asset.id)) {
    parsed = ingestSvg(rawSvg, { ...ingestOpts, id: `${base}_${n}` });
    n += 1;
    if (!parsed.ok)
      return { ok: false, error: parsed.error, hint: parsed.hint || errorHint(parsed.error), overlay: clean };
  }
  const asset = { ...parsed.asset, source, tags: [...new Set([...(parsed.asset.tags || []), 'overlay', source])] };
  return { ok: true, asset, overlay: [...clean, asset] };
}

export function removeFromOverlay(id, overlay) {
  if (!String(id).startsWith('user:'))
    return {
      ok: false,
      error: 'canon is read-only',
      hint: errorHint('canon is read-only'),
      overlay: sanitizeOverlay(overlay),
    };
  return { ok: true, overlay: sanitizeOverlay(overlay).filter((a) => a.id !== id) };
}

export function renameOverlayAsset(id, nextName, overlay) {
  if (!String(id).startsWith('user:'))
    return {
      ok: false,
      error: 'canon is read-only',
      hint: errorHint('canon is read-only'),
      overlay: sanitizeOverlay(overlay),
    };
  const clean = sanitizeOverlay(overlay);
  const nextId = overlayId(nextName || 'motif');
  if (clean.some((a) => a.id === nextId && a.id !== id))
    return { ok: false, error: 'id taken', hint: errorHint('id taken'), overlay: clean };
  return {
    ok: true,
    overlay: clean.map((a) => (a.id === id ? { ...a, id: nextId } : a)),
    from: id,
    to: nextId,
  };
}

export function replaceOverlayAsset(id, rawSvg, overlay) {
  if (!String(id).startsWith('user:'))
    return {
      ok: false,
      error: 'canon is read-only',
      hint: errorHint('canon is read-only'),
      overlay: sanitizeOverlay(overlay),
    };
  const clean = sanitizeOverlay(overlay);
  const parsed = ingestSvg(rawSvg, { id: String(id).replace(/^user:/, '') });
  if (!parsed.ok)
    return { ok: false, error: parsed.error, hint: parsed.hint || errorHint(parsed.error), overlay: clean };
  // #725: the old geometry is gone (regions re-detect from the new SVG),
  // but slot assignments are keyed by stable region ID — carry them so a
  // redraw that keeps the flat colors keeps its assignments. IDs that no
  // longer exist are pruned when the new regions land (see setAssetRegions).
  const prev = clean.find((a) => a.id === id);
  const slots = normalizeRegionSlots(prev?.regionSlots);
  const asset = {
    ...parsed.asset,
    id,
    source: 'replace',
    ...(prev?.tagEdits ? { tagEdits: prev.tagEdits } : {}), // #1942: a swap keeps the artist's tags; traits recompute
    ...(REGION_SLOTS.some((s) => slots[s]) ? { regionSlots: slots } : {}),
  };
  return {
    ok: true,
    overlay: clean.map((a) => (a.id === id ? asset : a)),
    asset,
  };
}
