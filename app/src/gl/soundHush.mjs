// soundHush.mjs — LOIS lets one part of the music lead (persona plan step 7; Matt, 2026-12-23: sound reactions first).
//
// While `hush` is up, every reaction but the lead's falls back by that share, and comes back as it goes down. The route
// table is never written: this is the table the frame reads. Pure.
import { DEFAULT_ROUTES, ROUTE_TARGETS } from './audioRoutes.mjs';

const strength = (r) => {
  const t = ROUTE_TARGETS[r.target];
  const top = t ? Math.max(Math.abs(t.clamp[0]), Math.abs(t.clamp[1])) : 0;
  return top > 0 && Number.isFinite(r.depth) ? Math.abs(r.depth) / top : 0;
};
const rowsOf = (table) => (Array.isArray(table) ? table : DEFAULT_ROUTES);

/** The part of the music that moves this stage most, or null when only one part (or none) moves it: nothing to quiet. */
export function leadOf(table) {
  const by = new Map();
  for (const r of rowsOf(table)) if (strength(r) > 0) by.set(r.input, (by.get(r.input) || 0) + strength(r));
  if (by.size < 2) return null;
  let lead = null;
  for (const [input, s] of by) if (lead === null || s > by.get(lead) + 1e-9) lead = input;
  return lead;
}

/** Whether the part that leads still moves anything. */
export const stillLeads = (table, lead) => rowsOf(table).some((r) => r.input === lead);

const NAMES = Object.freeze({ level: 'loudness', mid: 'mids', 'band.sub': 'sub', 'band.pres': 'presence' });
/** The lead in the words a panel shows. */
export const leadName = (input) => (input ? (NAMES[input] ?? String(input).replace('band.', '')) : '');

/**
 * The table this frame reads. At hush 0 it is the very same table. A lead that leaves the table meanwhile changes nothing
 * for the others: they stay back until the hush itself eases off, so nothing snaps.
 * `last` is a holder the caller keeps, so a hush that stands still makes no new table.
 */
export function hushRoutes(table, hush, lead, last = {}) {
  const h = Number.isFinite(hush) ? Math.min(1, Math.max(0, hush)) : 0;
  if (h === 0 || !lead) return table;
  if (last.table !== table || last.h !== h || last.lead !== lead) {
    const out = rowsOf(table).map((r) => (r.input === lead ? r : { ...r, depth: r.depth * (1 - h) }));
    Object.assign(last, { table, h, lead, out });
  }
  return last.out;
}
