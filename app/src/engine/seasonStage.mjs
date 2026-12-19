// seasonStage.mjs — teamLab TL7.2 (#2750, slice #2724): what a season does to one resolved frame.
//
// Three calls, made by the resolver (gl/liveResolve.mjs) only while the frame's input carries a `season` (SET on):
//   seasonFx         a standing bloom's intensity leans
//   seasonParticles  the swarm's count leans, both ways, under the governor's cap
//   seasonItems      ordinary marks and swarm bodies read the leaned swatch weights; marks thin in the cool half, and under
//                    LIFECYCLE the slots their layout holds empty are named (TL8.2, engine/vacancies.mjs)
//
// A DRIFT, NEVER A SWAP. The weights are not re-dealt: that would recolour the stage in one frame. Each mark keeps the swatch it was
// dealt until the lean reaches that mark's own seeded turn, then crossfades to a swatch that gained weight, and goes back the same way
// as the lean falls. Where it goes is read at the lean's cap, so it depends only on the lean's side and never jumps on the way.
//
// Thinning is by opacity, mark by mark, because adding or removing one mark re-lays grid, poisson and other layouts (Matt's ruling,
// 2026-12-16: marks only fade, in the cool half; the swarm leans both ways). His ruling on #2755 the same day lets marks GROW as well,
// without re-laying anything: they fill slots the layout holds empty. A season with no `vacancy` (LIFECYCLE off) holds none.
//
// THE LOOK IS LAW: the palette is read, never written; a turning mark moves between two of its own swatches. A Look that binds swatches to
// tags (#2416), heroes, words, and any mark already wearing a colour that is not a swatch (a dish's mixed pigment, a ground lean) keep
// what they have. Every call returns its argument untouched at a lean of 0.
//
// Pure: no clock, no dice, no store.

import { SEASON_CAPS, leanBloom, leanSwatchWeights } from './seasons.mjs';
import { swatchWeights } from '../data/swatchWeights.js';
import { hexToRgb255Strict, rgb255ToHex } from './colorHex.mjs';
import { morphEase } from './kernel/easing.mjs';
import { ACCENT_OFFSET } from './kernel/color/index.js';
import { isVacant } from './vacancies.mjs';

/** The share of marks in transit at once: how much of a lean one mark's own change takes. Small = fewer at a time, each quicker. */
export const SEASON_EDGE = 0.05;

const SALT_TURN = 0x5ea50; // when a mark turns
const SALT_PICK = 0x71de; // which gaining swatch it goes to
const SALT_THIN = 0x7411; // when a mark fades
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lean = (v, cap) => (Number.isFinite(v) ? clamp(v, -cap, cap) : 0);

/** A string and a salt to 0..1. */
function hash01(str, salt) {
  let h = salt | 0;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 15), 0x2545f491);
  h = Math.imul(h ^ (h >>> 13), 0x85ebca6b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** How far through its own change a mark is, 0..1, when `share` of the marks should have changed and its turn comes at `h`. */
const turned = (share, h) => morphEase(clamp((share * (1 + SEASON_EDGE) - h) / SEASON_EDGE, 0, 1));

/** Two hexes, t of the way (already eased); an unreadable one gives way to the other. */
function mix(a, b, t) {
  if (t >= 1) return b;
  const p = hexToRgb255Strict(a);
  const q = hexToRgb255Strict(b);
  if (!p || !q) return q ? b : a;
  return rgb255ToHex(p.map((v, i) => v + (q[i] - v) * t));
}

/** An FX layer whose bloom leans; any other layer, an unlit bloom, or a lean of 0 comes back as it is. */
export function seasonFx(layer, season) {
  const b = lean(season?.bloom, SEASON_CAPS.bloom);
  if (b === 0 || !Array.isArray(layer?.effects) || !layer.effects.some((e) => e?.kind === 'bloom')) return layer;
  return {
    ...layer,
    effects: layer.effects.map((e) =>
      e?.kind === 'bloom' ? { ...e, params: { ...e.params, intensity: leanBloom(e.params?.intensity, b) } } : e,
    ),
  };
}

/** The swarm's count under the lean: a fractional number (the swarm fades its newest body by the fraction), never past `max`. A lock holds it. */
export function seasonParticles(count, season, max, locks = null) {
  const d = lean(season?.density, SEASON_CAPS.density);
  if (d === 0 || locks?.particleCount || !Number.isFinite(count) || !(max > 0) || count > max) return count;
  return Math.min(max, count * (1 + d));
}

/**
 * Which swatches give marks away under a temperature lean, how many, and who receives them; null when nothing moves.
 * give[i]  the share of swatch i's marks that should have left it
 * gain[i]  swatch i's part of what is given, read at the cap
 */
export function seasonTransport(palette, temperature) {
  const t = lean(temperature, SEASON_CAPS.temperature);
  const base = swatchWeights(palette);
  if (t === 0 || base.length < 2) return null;
  const ratio = (weights) => weights.map((w, i) => (base[i] > 0 ? w / base[i] : 1));
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const now = ratio(leanSwatchWeights(palette, t));
  const far = ratio(leanSwatchWeights(palette, Math.sign(t) * SEASON_CAPS.temperature));
  const farMean = mean(far);
  const gain = far.map((r, i) => Math.max(0, r - farMean) * base[i]);
  const total = gain.reduce((x, y) => x + y, 0);
  if (!(total > 1e-9)) return null;
  const nowMean = mean(now);
  return { give: now.map((r) => Math.max(0, 1 - r / nowMean)), gain: gain.map((g) => g / total) };
}

/** A mark's identity for its turns: `p12` for an ordinary mark and its mirror images, the body's own seed offset in a swarm; else null. */
function identityOf(item, swarm) {
  if (swarm) return Number.isFinite(item.seedOffset) ? `b${item.seedOffset}` : null;
  return /^p\d+/.exec(item.key ?? '')?.[0] ?? null;
}

/**
 * The frame's items under the season.
 *   season   the input's { temperature, density, … }
 *   swarm    these items are live swarm bodies (their count leans instead of their opacity)
 *   bound    the Look binds swatches to tags: no recolouring
 *   locks    the layer's locked params: a locked COUNT is never thinned, and holds no slot empty
 * A mark in an empty slot comes back with `vacant: true`, in place in the list; the lifecycle stage takes it off the stage.
 */
export function seasonItems(items, { season, palette, seed, swarm = false, bound = false, locks = null }) {
  const plan = bound ? null : seasonTransport(palette, season?.temperature);
  const thin = swarm || locks?.count ? 0 : Math.max(0, -lean(season?.density, SEASON_CAPS.density));
  const share = swarm || locks?.count ? 0 : (season?.vacancy ?? 0);
  if (!plan && thin === 0 && !(share > 0)) return items;
  const swatches = palette?.swatches ?? [];
  return items.map((item) => {
    const id = identityOf(item, swarm);
    if (id === null) return item;
    let out = item;
    const slot = swatches[item.colorSlot] === item.color ? item.colorSlot : swatches.indexOf(item.color);
    const t = plan && slot >= 0 ? turned(plan.give[slot], hash01(id, seed ^ SALT_TURN)) : 0;
    if (t > 0) {
      let x = hash01(id, seed ^ SALT_PICK);
      let to = plan.gain.findIndex((g) => (x -= g) < 0);
      if (to < 0) to = plan.gain.findLastIndex((g) => g > 0);
      out = { ...item, color: mix(item.color, swatches[to], t) };
      if (item.accent) out.accent = mix(item.accent, swatches[(to + ACCENT_OFFSET) % swatches.length], t);
    }
    const gone = thin > 0 ? turned(thin, hash01(id, seed ^ SALT_THIN)) : 0;
    if (gone > 0) out = { ...out, alpha: out.alpha * (1 - gone) };
    // `p12`: the mark's number in its layout, the same for its mirror images, so a group opens together
    const empty =
      share > 0 && item.locked !== true && isVacant(Number(id.slice(1)), { share, density: season.density, seed });
    return empty ? { ...out, vacant: true } : out;
  });
}
