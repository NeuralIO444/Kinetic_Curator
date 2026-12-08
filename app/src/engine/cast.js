// engine/cast.js — Casting C0 (#2595; spec docs/design/casting-spec.md §2): the cast record, its door, and the hero
// role of a pool asset. Pure: no store, no clock, no Math.random. Nothing on stage reads it yet — the casting step is
// C2, the placement seam C3.
//
// A HERO is a construct, creature or beast tile — and an armed poem (kind 'type', placed by C5). Up to CAST_MAX
// heroes stand at once; one of them may be the lead (spec §0 rulings 3–4, 7).
import { isConstructTile, isConstructTileId } from './constructAssembler.js';
import { isCreatureTile, isCreatureTileId } from './creatureTileId.js';
import { isBeastTileId } from './beastTile.js';

/** The record version the door accepts. */
export const CAST_VERSION = 1;
/** At most this many heroes stand at once (ruling 3). */
export const CAST_MAX = 12;
/** The hero count a stage uses when no Look or chapter sets one (Choice for Matt, spec §6). */
export const CAST_COUNT_DEFAULT = 3;
/** The room a hero keeps clear, as a multiple of its final footprint radius (Choice for Matt, spec §6). */
export const CAST_ROOM_DEFAULT = 0.35;
/** A supporting hero's size against the lead's (Choice for Matt, spec §6). */
export const CAST_SUPPORT_STEP = 0.7;
/** C10 (#2605) — DAVIS's contrast step: each step lowers the supporting scale by this much, at most CAST_CONTRAST_MAX times. */
export const CAST_CONTRAST_STEP = 0.05;
export const CAST_CONTRAST_MAX = 4;
/** The supporting scale factor after `n` contrast steps (0 → CAST_SUPPORT_STEP, byte-identical). */
export const supportStepFor = (n) => {
  const k = Number.isFinite(n) ? Math.max(0, Math.min(CAST_CONTRAST_MAX, Math.floor(n))) : 0;
  return k ? CAST_SUPPORT_STEP - k * CAST_CONTRAST_STEP : CAST_SUPPORT_STEP;
};
/** The kinds a hero may be. */
export const CAST_KINDS = Object.freeze(['construct', 'creature', 'beast', 'type']);

const SLOT_RE = /^h([0-9]|1[01])$/;
const finite = (n) => typeof n === 'number' && Number.isFinite(n);
const r3 = (n) => Math.round(n * 1000) / 1000;

/**
 * What kind of hero a pool asset is, or null for an ordinary mark. By what the record is first (category + source),
 * then by its pool id, so a tile drawn from a record and a bare id agree. The house constructs (category
 * 'construct') are constructs too.
 */
export function heroKindOf(asset) {
  if (!asset || typeof asset !== 'object') return null;
  const id = typeof asset.id === 'string' ? asset.id : '';
  if (isConstructTile(asset) || isConstructTileId(id) || asset.category === 'construct') return 'construct';
  // A beast tile is minted with the creature category + wetlab source, so test its id first (C2 QA finding).
  if (isBeastTileId(id)) return 'beast';
  if (isCreatureTile(asset) || isCreatureTileId(id)) return 'creature';
  return null;
}

/** 'hero' for a construct, creature or beast tile; 'mark' for everything else. */
export const heroRoleOf = (asset) => (heroKindOf(asset) ? 'hero' : 'mark');

function sanitizeHero(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (typeof raw.slot !== 'string' || !SLOT_RE.test(raw.slot)) return null;
  if (!CAST_KINDS.includes(raw.kind)) return null;
  if (typeof raw.assetId !== 'string' || !raw.assetId || raw.assetId.length > 120) return null;
  if (![raw.x, raw.y, raw.scale, raw.room].every(finite)) return null;
  if (!(raw.scale > 0) || raw.room < 0) return null;
  return {
    slot: raw.slot,
    kind: raw.kind,
    assetId: raw.assetId,
    x: r3(raw.x),
    y: r3(raw.y),
    scale: r3(raw.scale),
    room: r3(raw.room),
  };
}

function sanitizeZone(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (![raw.x, raw.y, raw.r].every(finite) || !(raw.r > 0)) return null;
  return { x: r3(raw.x), y: r3(raw.y), r: r3(raw.r) };
}

/**
 * The door for a cast record (spec §2). Not an object, or the wrong version → null. Heroes: each validated, a
 * repeated slot keeps its first, capped at CAST_MAX in the order given. `lead` must name a standing slot, else null.
 * Zones: finite circles with a positive radius, at most two per hero (a hero and its type box).
 * @returns { v, lead, heroes, zones } or null.
 */
export function sanitizeCast(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (raw.v !== CAST_VERSION) return null;
  const heroes = [];
  const seen = new Set();
  for (const h of Array.isArray(raw.heroes) ? raw.heroes : []) {
    if (heroes.length >= CAST_MAX) break;
    const hero = sanitizeHero(h);
    if (!hero || seen.has(hero.slot)) continue;
    seen.add(hero.slot);
    heroes.push(hero);
  }
  const lead = typeof raw.lead === 'string' && seen.has(raw.lead) ? raw.lead : null;
  const zones = [];
  for (const z of Array.isArray(raw.zones) ? raw.zones : []) {
    if (zones.length >= CAST_MAX * 2) break;
    const zone = sanitizeZone(z);
    if (zone) zones.push(zone);
  }
  return { v: CAST_VERSION, lead, heroes, zones };
}

/** A placement item / contract instance key that belongs to a cast hero: `h<slot>-<assetId>` (ordinary marks are `p…`). */
export const isCastHeroKey = (key) => typeof key === 'string' && /^h\d{1,2}-/.test(key);
