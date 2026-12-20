// drawBands.mjs — WEAVE DO0 (#2894, epic #2903, spec docs/design/weave-spec.md §3): the stage's draw bands, and the
// `drawLaw` take stamp that will switch them on.
//
// Matt's rulings (2026-12-18): paint order is a flat plane with authored BANDS (W1) — depth tiers (zTier) keep driving
// scale and parallax only, never paint order. Bottom → top within a layer's content stratum:
//   FLOOR   beast traces, figure grounds (W4) — tagged `band: 'floor'` where they are made (DO3, #2897)
//   MARKS   ordinary marks; each mirror copy right after its original (W3)
//   TYPE    a poem that does not lead (whisper, or CAST off)
//   HEROES  supporting cast heroes (castSlot), in slot order
//   LEAD    the lead: the lead figure (castLead), a leading poem's stamps, or a standing plate (C-D) — paints last (W2)
//
// `drawBands` is a pure, STABLE partition: inside each band the items keep the order they came in, so whatever order a
// band already had (mirror pairs, the small-first or glass sorts inside MARKS, slot order inside HEROES) is untouched.
// No draws spent, no clock: replay reproduces it bit for bit.
//
// Nothing on stage calls this yet (DO0). DO1/DO2 (#2895/#2896) run the stage's lists through it under `drawLaw: 1`,
// and LIVE_DRAW_LAW moves to 1 in DO1 — not here, so no take is ever stamped with a law its frames were not painted
// under (C-A ruling: absent = today's order, so old takes and the goldens replay exactly).

/** Band names, bottom → top. */
export const BANDS = Object.freeze(['floor', 'marks', 'type', 'heroes', 'lead']);
const RANK = Object.freeze(Object.fromEntries(BANDS.map((b, i) => [b, i])));

/** A poem stamp's key (engine/buildPlacements.js fieldItems; mirror copies extend the source key, so they match too). */
const isPoemKey = (key) => typeof key === 'string' && key.startsWith('field-');

/**
 * The band an item paints in.
 * @param item  a placement or contract item.
 * @param ctx   { poemLeads?: boolean, isPlate?: (item) => boolean } — what the item itself cannot say: whether the
 *              armed poem leads the cast (casting rule 7), and which poem items are a standing plate.
 * An explicit, known `band` on the item wins (DO3 tags the floor where it is made); otherwise the band is read off the
 * fields the stage already carries, so tagging never changes an item's shape.
 */
export function bandOf(item, ctx = {}) {
  if (!item || typeof item !== 'object') return 'marks';
  if (typeof item.band === 'string' && Object.prototype.hasOwnProperty.call(RANK, item.band)) return item.band;
  if (item.castLead === true) return 'lead';
  if (item.castSlot !== undefined && item.castSlot !== null) return 'heroes';
  if (isPoemKey(item.key)) {
    if (ctx.poemLeads === true) return 'lead';
    if (typeof ctx.isPlate === 'function' && ctx.isPlate(item)) return 'lead';
    return 'type';
  }
  return 'marks';
}

/** The five bands as arrays, each in input order — for a caller that orders inside one band (MARKS: small-first, glass). */
export function splitBands(items, ctx = {}) {
  const out = { floor: [], marks: [], type: [], heroes: [], lead: [] };
  if (!Array.isArray(items)) return out;
  for (const it of items) out[bandOf(it, ctx)].push(it);
  return out;
}

/**
 * WEAVE DO1 (#2895) — the mirror under the bands: every copy right after its original (W3), never appended after the
 * heroes and the type (D1). `mirrored` is mirrorItems' output for the non-hero items — the originals, then one block of copies per
 * reflection pass, each block in the originals' order — so copy p of item i sits at (p + 1) * n + i. Heroes never copy
 * (casting rule 6): pass them in `items` and they come through alone. Returns a new array; the input is never mutated.
 */
export function interleaveMirror(items, mirrored, isHero = () => false) {
  const ordinary = items.filter((it) => !isHero(it));
  const n = ordinary.length;
  if (!n || mirrored.length === n) return items.slice();
  const passes = (mirrored.length - n) / n;
  const out = [];
  let i = 0;
  for (const it of items) {
    out.push(it);
    if (isHero(it)) continue;
    for (let p = 1; p <= passes; p++) out.push(mirrored[p * n + i]);
    i++;
  }
  return out;
}

/**
 * The stable band partition: FLOOR → MARKS → TYPE → HEROES → LEAD. Returns a new array (the same item objects); the input
 * is never mutated. A list already in band order comes back equal element for element.
 */
export function drawBands(items, ctx = {}) {
  if (!Array.isArray(items) || items.length < 2) return Array.isArray(items) ? items.slice() : [];
  const buckets = BANDS.map(() => []);
  for (const it of items) buckets[RANK[bandOf(it, ctx)]].push(it);
  return buckets.flat();
}

// ── the drawLaw take stamp (the motionLaw pattern, engine/motionLaw.mjs) ────────────────────────────────────────

/** The newest draw law this build knows. 1 = the bands above. */
export const DRAW_LAW_VERSION = 1;
/** Every draw law this build knows, oldest first. 0 = today's order (absent). */
export const DRAW_LAW_VERSIONS = Object.freeze([0, 1]);
/**
 * The law the stage PAINTS under. 1 since DO1 (#2895) wired the bands on stage (buildPlacements via the live
 * resolver); every take recorded live carries drawLaw: 1, and verify / playback replay each take under its own stamp.
 */
export const LIVE_DRAW_LAW = 1;

export function isDrawLawVersion(v) {
  return Number.isInteger(v) && v >= 0 && v <= DRAW_LAW_VERSION;
}

/** The header fields a take carries for its draw law: none for 0 (absent = today's order), `{ drawLaw: v }` otherwise. */
export function drawLawStamp(version = LIVE_DRAW_LAW) {
  if (!isDrawLawVersion(version)) throw new Error(`drawLaw ${String(version)} is not a known draw law`);
  return version === 0 ? {} : { drawLaw: version };
}

/** Take door (fail-closed): absent is lawful and reads as 0; a present stamp must be a known law. Returns the version. */
export function checkDrawLawStamp(drawLaw) {
  if (drawLaw === undefined) return 0;
  if (!isDrawLawVersion(drawLaw) || drawLaw === 0)
    throw new Error(`drawLaw ${JSON.stringify(drawLaw)} is not a stampable draw law (1..${DRAW_LAW_VERSION})`);
  return drawLaw;
}
