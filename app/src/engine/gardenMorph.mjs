// gardenMorph.mjs — GARDEN GD3 (#2839, spec docs/design/garden-spec.md G10–G12): layout morphs. Pure.
//
// The rulings:
//   G10  a layout morph moves the WHOLE stage, heroes included;
//   G11  type morphs fully: letters and lines scatter into the layout like any other mark (no half amplitude);
//   G12  every phrase ends home: out on the downbeat, hold, back, so the poem reads again by the next phrase; at most
//        one morph per 4 phrases.
// DAVIS deals it (G7): per block of 4 phrases, a seeded draw on the `garden` channel picks whether the block morphs
// and in which phrase (never the stage's first phrase, which is its fade-in), and the stage's most populous Canon
// style lends its morph record (layout and out / hold / back). Analytic in motion beats; no clock, no random.
// The motion law's GARDEN class caps the speed: when the farthest trip would outrun it, the out and back legs lengthen
// (the hold gives way), and if even the whole phrase is too short the trip shortens — it never snaps.
import { gardenDraw, PHRASE_BEATS } from './garden.js';
import { canonBehavesFor } from '../data/canon/garden.js';
import { CANON_STYLE_IDS } from '../data/canon/styles.js';

/** At most one morph per this many phrases (G12). */
export const MORPH_BLOCK_PHRASES = 4;
/** The share of blocks that morph at all (a taste default — Choice for Matt). */
export const MORPH_CHANCE = 0.5;
/** The beats left at a phrase's end after the trip home (so the poem reads before the next phrase). */
export const MORPH_HOME_MARGIN_BEATS = 1;

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const smooth = (x) => {
  const t = x <= 0 ? 0 : x >= 1 ? 1 : x;
  return t * t * (3 - 2 * t);
};
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/** The phrase (absolute index) the block morphs in, or −1 when it does not. Block 0 never morphs its phrase 0. */
export function morphPhraseIn(seed, block) {
  if (!(block >= 0)) return -1;
  const base = ((seed >>> 0) ^ 0x2839) >>> 0;
  if (gardenDraw(base, block * 2) >= MORPH_CHANCE) return -1;
  const first = block === 0 ? 1 : 0;
  const k =
    first +
    Math.min(
      MORPH_BLOCK_PHRASES - 1 - first,
      Math.floor(gardenDraw(base, block * 2 + 1) * (MORPH_BLOCK_PHRASES - first)),
    );
  return block * MORPH_BLOCK_PHRASES + k;
}

/** n target positions of a layout around the stage centre, inside a margin (index order = the marks' key order). */
export function layoutTargets(layout, n, W, H, seed = 0) {
  const cx = W / 2;
  const cy = H / 2;
  const r = Math.min(W, H) * 0.38;
  const out = [];
  if (layout === 'circle') {
    for (let i = 0; i < n; i++) {
      const a = (i / Math.max(1, n)) * Math.PI * 2 - Math.PI / 2;
      out.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
    }
  } else if (layout === 'spiral') {
    for (let i = 0; i < n; i++) {
      const rr = r * Math.sqrt((i + 0.5) / Math.max(1, n));
      out.push({ x: cx + rr * Math.cos(i * GOLDEN), y: cy + rr * Math.sin(i * GOLDEN) });
    }
  } else if (layout === 'scatter') {
    for (let i = 0; i < n; i++) {
      const u = gardenDraw(((seed >>> 0) ^ 0x5ca7) >>> 0, i * 2);
      const v = gardenDraw(((seed >>> 0) ^ 0x5ca7) >>> 0, i * 2 + 1);
      out.push({ x: cx + (u * 2 - 1) * r * 1.2, y: cy + (v * 2 - 1) * r });
    }
  } else {
    const cols = Math.max(1, Math.ceil(Math.sqrt(n * (W / Math.max(1, H)))));
    const rows = Math.max(1, Math.ceil(n / cols));
    const gw = (Math.min(W, H) * 0.76 * W) / Math.max(W, H);
    const gh = (Math.min(W, H) * 0.76 * H) / Math.max(W, H);
    for (let i = 0; i < n; i++) {
      const c = i % cols;
      const rw = Math.floor(i / cols);
      out.push({
        x: cx - gw / 2 + (cols === 1 ? gw / 2 : (c / (cols - 1)) * gw),
        y: cy - gh / 2 + (rows === 1 ? gh / 2 : (rw / (rows - 1)) * gh),
      });
    }
  }
  return out;
}

/**
 * The trip's timing for one morph phrase, fitted to the speed cap: { out, hold, back, reach } in beats (reach ≤ 1 is
 * the share of the trip taken). A smoothstep leg's peak speed is 1.5 × distance / leg time.
 */
export function fitTrip(rec, maxDistPx, secPerBeat, law) {
  const m = rec.morph;
  let out = m.outBeats;
  let back = m.backBeats;
  let reach = 1;
  const room = PHRASE_BEATS - MORPH_HOME_MARGIN_BEATS;
  const capPx = law && law.speed && fin(law.speed.garden) ? law.speed.garden * 60 : Infinity;
  if (secPerBeat > 0 && maxDistPx > 0 && Number.isFinite(capPx)) {
    const need = (1.5 * maxDistPx) / (capPx * secPerBeat); // beats a leg needs to stay under the cap
    if (need > out) out = need;
    if (need > back) back = need;
    if (out + back > room) {
      const legs = room / 2;
      reach = Math.min(1, legs / need);
      out = legs;
      back = legs;
    }
  }
  const hold = Math.max(0, Math.min(m.holdBeats, room - out - back));
  return { out, hold, back, reach };
}

/** How far out (0..1) the stage is at beat `into` of a morph phrase. 0 at the downbeat, 0 again before its end. */
export function morphEnvelope(into, trip) {
  if (!(into > 0)) return 0;
  if (into < trip.out) return smooth(into / trip.out) * trip.reach;
  if (into < trip.out + trip.hold) return trip.reach;
  const b = into - trip.out - trip.hold;
  if (b < trip.back) return (1 - smooth(b / trip.back)) * trip.reach;
  return 0;
}

/**
 * Apply the morph to a frame's items (after the oscillators / follow, so a morph carries the moving stage), or the
 * SAME array outside a morph phrase. Whole stage (G10), type included at full (G11).
 * @param o { t (motionBeats), seed, W, H, styleOf, secPerBeat, law (motion-law table) }
 */
export function applyMorph(items, o) {
  if (!Array.isArray(items) || !items.length || !o || !(o.t > 0)) return items;
  const W = fin(o.W) && o.W > 0 ? o.W : 0;
  const H = fin(o.H) && o.H > 0 ? o.H : 0;
  if (!W || !H) return items;
  const phrase = Math.floor(o.t / PHRASE_BEATS);
  if (morphPhraseIn(o.seed, Math.floor(phrase / MORPH_BLOCK_PHRASES)) !== phrase) return items;
  // the stage's most populous Canon style lends the morph (ties: the Canon order)
  const counts = new Map();
  const movers = [];
  items.forEach((it, i) => {
    if (!it || !fin(it.x) || !fin(it.y)) return;
    movers.push(i);
    const s = typeof o.styleOf === 'function' ? o.styleOf(it) : null;
    if (CANON_STYLE_IDS.includes(s)) counts.set(s, (counts.get(s) || 0) + 1);
  });
  if (!movers.length) return items;
  let style = null;
  for (const s of CANON_STYLE_IDS) if ((counts.get(s) || 0) > (counts.get(style) || 0)) style = s;
  const rec = style ? canonBehavesFor(style).find((r) => r.family === 'morph') : null;
  if (!rec) return items;
  // stable assignment: marks by key, targets by index
  const order = [...movers].sort((a, b) => {
    const ka = String(items[a].key ?? a);
    const kb = String(items[b].key ?? b);
    return ka < kb ? -1 : ka > kb ? 1 : a - b;
  });
  const targets = layoutTargets(rec.morph.layout, order.length, W, H, o.seed);
  // the trip is fitted to the stage's diagonal (no mark goes farther): a bound that does not move as marks oscillate,
  // so the timing is the same on every frame of the phrase (no jitter)
  const trip = fitTrip(rec, Math.hypot(W, H), o.secPerBeat, o.law);
  const e = morphEnvelope(o.t - phrase * PHRASE_BEATS, trip);
  if (e <= 0) return items;
  const out = items.slice();
  order.forEach((idx, k) => {
    const it = items[idx];
    out[idx] = { ...it, x: it.x + (targets[k].x - it.x) * e, y: it.y + (targets[k].y - it.y) * e };
  });
  return out;
}
