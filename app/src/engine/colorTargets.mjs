// colorTargets.mjs — #2416: per-tag colour targeting for the mark deal.
//
// A Look may bind palette slots to mark tags:
//   colorTargets: [{ slot: 1, tag: 'blob' }, { slot: 5, tag: 'blob' }]
// The binding is hard both ways (Matt, 2026-11-29; unit changed from family to
// tag, 2026-12-08): a bound slot deals only onto marks carrying its tag, and a
// mark carrying a bound tag draws only from its tags' slots. A slot may bind
// several tags and a tag several slots. Unbound marks draw every unbound slot.
//
// The tag is the asset's own authored tag (asset.tags), not the broader
// normalized vocabulary. A binding whose tag no mark in the pool carries is
// dormant, so a Look keeps its whole palette until such a mark is on.
//
// Both inks obey: a mark's fill and its accent (the gradient's second colour).
//
// No random draws: a dealt slot that is not allowed is re-aimed from its own
// number, so geometry, asset picks and every other colour stay where they were.
// Creature figure ink and word-form ink keep their own laws.

import { ACCENT_OFFSET } from './kernel/color/index.js';

/**
 * Resolve a Look against the pool and palette size. Null when nothing binds
 * (the caller then takes today's path untouched).
 */
export function resolveColorTargets(look, assets, slotCount) {
  const list = look && Array.isArray(look.colorTargets) ? look.colorTargets : null;
  if (!list || !(slotCount > 0)) return null;
  const pool = Array.isArray(assets) ? assets : [];
  const byTag = new Map(); // tag -> Set(slot)
  for (const { slot, tag } of list) {
    if (!Number.isInteger(slot) || slot < 0 || slot >= slotCount) continue;
    if (!pool.some((a) => a?.tags?.includes(tag))) continue;
    if (!byTag.has(tag)) byTag.set(tag, new Set());
    byTag.get(tag).add(slot);
  }
  if (!byTag.size) return null;
  const bound = new Set([...byTag.values()].flatMap((s) => [...s]));
  const free = Array.from({ length: slotCount }, (_, i) => i).filter((i) => !bound.has(i));
  const byAsset = new Map(); // assetId -> sorted slots, bound marks only
  for (const a of pool) {
    const slots = new Set((a?.tags || []).flatMap((t) => [...(byTag.get(t) || [])]));
    if (slots.size)
      byAsset.set(
        a.id,
        [...slots].sort((x, y) => x - y),
      );
  }
  return { byAsset, free };
}

/** The slot this mark may wear, given the slot the deal gave it. */
export function targetSlot(targets, assetId, slot) {
  if (!targets || slot < 0) return slot;
  const allowed = targets.byAsset.get(assetId) || targets.free;
  // Every slot bound and an unbound mark: keep the dealt slot rather than draw nothing.
  if (!allowed.length || allowed.includes(slot)) return slot;
  return allowed[slot % allowed.length];
}

/** The mark's accent obeys the same bindings: the standing offset from its slot, re-aimed. */
export function targetAccent(targets, assetId, swatches, slot) {
  const accentSlot = targetSlot(targets, assetId, (slot + ACCENT_OFFSET) % swatches.length);
  return swatches[accentSlot] || swatches[0];
}

/** Re-aim a dealt { color, accent, slot } for one mark — both inks. */
export function targetColor(targets, assetId, swatches, dealt) {
  if (!targets || dealt.slot < 0) return dealt;
  const slot = targetSlot(targets, assetId, dealt.slot);
  return { color: swatches[slot], accent: targetAccent(targets, assetId, swatches, slot), slot };
}
