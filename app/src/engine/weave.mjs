// weave.mjs — WEAVE WV1 to WV3 (#2899, #2900, #2901, epic #2903, spec docs/design/weave-spec.md §4): the live over-under.
//
// The strands of a stage (its Canon style pools, else its cast roles) pass through each other on the beat: one rises a
// band while its neighbour sinks a band, a front leaving the stage centre on 16th slots, and both slide home before the
// phrase ends. Paint order is all it moves: no mark changes place, size or colour.
//
//   planner   weavePass / weaveShifts: a pure function of the motion beat, the seed and the placed marks. A mark's
//             SHIFT is how far, in bands, it stands off its home: −1..1.
//   order     weaveOrder: a list sorted by home + shift, kernel/depthKey.mjs's stable sliding key (no flip at either end).
//   stage     createWeave: the QUEEN's start beat, TASTE's reading of the pass just played and LOIS's damp, per layer.
//
// Rulings: marks and supporting heroes only (W6); TYPE, FLOOR and LEAD never move, nothing crosses LEAD or goes under
// FLOOR (W2, §4.3); one band at most (W12); home every phrase (W10); no pass while a GD3 layout morph is out (C-G).
// No clock, no random: seeded draws on the garden channel, all state plain JSON (it rides the resolver snapshot).
import { depthKey, depthWeight, sortByDepthKey } from './kernel/depthKey.mjs';
import { BANDS, bandOf } from './drawBands.mjs';
import { castRoleOf, gardenDraw, rolePoolId, stylePoolId, PHRASE_BEATS } from './garden.js';
import { morphPhraseIn, MORPH_BLOCK_PHRASES } from './gardenMorph.mjs';
import { cultureDampStep, cultureDampTarget } from './cultureGait.mjs'; // the gait M6 damp shape
import { ACCENT_BAR_BEATS } from './accentClock.mjs';
import { canonBehavesFor } from '../data/canon/garden.js';
import { CANON_STYLE_IDS } from '../data/canon/styles.js';
import { POSE_IDENTITY, registerMotionSource } from './motionCore/index.js';
import { registerCostTier } from '../gl/costTiers.mjs';

/** One front slot: a 16th note. */
export const WEAVE_SLOT_BEATS = 0.25;
/** The share of a slot over which two slots join, so a drifting mark never jumps a whole slot. */
const SLOT_JOIN = 0.25;
/** The beats left at a phrase's end with every strand home. */
export const WEAVE_HOME_MARGIN_BEATS = 1;
/** The least a dealt pass moves, in bands. Choice for Matt. */
export const WEAVE_AMOUNT_MIN = 0.7;
/** The chance a strand sits a phrase out, when more than two stand. Choice for Matt. */
export const WEAVE_REST_CHANCE = 0.25;
/** TASTE: a pass fails when marks cover more than this share of the poem's letters. Choice for Matt. */
export const WEAVE_CLUTTER_SHARE = 0.35;
/** TASTE: a pass fails when marks cover more than this share of the supporting heroes. Choice for Matt. */
export const WEAVE_HERO_SHARE = 0.5;
/** Beats a shed weave takes to slide home, and to come back. */
export const WEAVE_SHED_BEATS = 2;
const SALT = 0x2903;

const MARKS = BANDS.indexOf('marks');
const HEROES = BANDS.indexOf('heroes');
const LEAD = BANDS.indexOf('lead');
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp01 = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x);
const smooth = (x) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
/** Sleight's curve (itemMorph's smootherstep): flat at both ends. */
const sleight = (x) => {
  const c = clamp01(x);
  return c * c * c * (c * (c * 6 - 15) + 10);
};

// ── strands ─────────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * The stage's strands, in weave order: its Canon style pools, or its cast roles when it has fewer than two styles.
 * `strandOf(item)` is the item's pool id, or null when the item never weaves (TYPE, FLOOR, LEAD, no pool).
 */
export function weaveStrands(items, styleOf, ctx = {}) {
  const styles = new Set();
  const roles = new Set();
  const free = [];
  for (const it of items) {
    const band = it ? bandOf(it, ctx) : null;
    if (band !== 'marks' && band !== 'heroes') continue;
    free.push(it);
    const s = typeof styleOf === 'function' ? styleOf(it) : null;
    if (CANON_STYLE_IDS.includes(s)) styles.add(s);
    roles.add(castRoleOf(it));
  }
  const moves = new Set(free);
  if (styles.size >= 2)
    return {
      ids: CANON_STYLE_IDS.filter((s) => styles.has(s)).map(stylePoolId),
      strandOf: (it) => {
        if (!moves.has(it)) return null;
        const s = styleOf(it);
        return styles.has(s) ? stylePoolId(s) : null;
      },
    };
  return {
    ids: ['supporting', 'ground'].filter((r) => roles.has(r)).map(rolePoolId),
    strandOf: (it) => (moves.has(it) ? rolePoolId(castRoleOf(it)) : null),
  };
}

// ── the deal ────────────────────────────────────────────────────────────────────────────────────────────────────
/** True when the garden's layout morph is dealt to this phrase: the weave waits for the next one (C-G). */
export function morphOut(seed, phrase) {
  return morphPhraseIn(seed, Math.floor(phrase / MORPH_BLOCK_PHRASES)) === phrase;
}

/**
 * DAVIS's deal for one phrase: which strands weave, which of them rises first, and how far. Null when no pass runs: the
 * stage's first phrase, a morph phrase, or fewer than two strands to cross.
 * → { signs: { [strand id]: 1 | −1 }, amount: WEAVE_AMOUNT_MIN..1 }. A `locked` strand stays home.
 */
export function weaveDeal(seed, phrase, ids, locked = null) {
  if (!(phrase >= 1) || morphOut(seed, phrase)) return null;
  const base = ((seed >>> 0) ^ SALT) >>> 0;
  const held = ids.filter((id) => !(Array.isArray(locked) && locked.includes(id)));
  const draw = (i) => gardenDraw(base, phrase * 64 + i);
  let weaving = held;
  if (held.length > 2) {
    const up = held.filter((id) => draw(2 + ids.indexOf(id)) >= WEAVE_REST_CHANCE);
    if (up.length >= 2) weaving = up;
  }
  if (weaving.length < 2) return null;
  const parity = draw(0) < 0.5 ? 0 : 1;
  const signs = {};
  weaving.forEach((id, i) => (signs[id] = i % 2 === parity ? 1 : -1)); // neighbours always part (W7)
  return { signs, amount: WEAVE_AMOUNT_MIN + (1 - WEAVE_AMOUNT_MIN) * draw(1) };
}

/** The weave record a stage runs: its most populous Canon style's (ties: the Canon order), else the first style's. */
export function weaveRecordFor(items, styleOf) {
  const counts = new Map();
  for (const it of items) {
    const s = it && typeof styleOf === 'function' ? styleOf(it) : null;
    if (CANON_STYLE_IDS.includes(s)) counts.set(s, (counts.get(s) || 0) + 1);
  }
  let style = CANON_STYLE_IDS[0];
  for (const s of CANON_STYLE_IDS) if ((counts.get(s) || 0) > (counts.get(style) || 0)) style = s;
  return canonBehavesFor(style).find((r) => r.family === 'weave') || null;
}

// ── the pass ────────────────────────────────────────────────────────────────────────────────────────────────────
/** The beat a mark at `d01` (0 centre, 1 corner) starts, after the pass does: its 16th slot, slots softly joined. */
export function weaveSlot(d01, spanBeats) {
  const slots = spanBeats / WEAVE_SLOT_BEATS;
  const x = clamp01(d01) * slots;
  const k = Math.floor(x);
  return Math.min(slots, k + smooth((x - k - (1 - SLOT_JOIN)) / SLOT_JOIN)) * WEAVE_SLOT_BEATS;
}

/**
 * How far off home a mark stands, 0..1, `into` beats after the phrase opened. The rise starts at start + slot, the way
 * home so that the farthest mark is back WEAVE_HOME_MARGIN_BEATS before the phrase ends.
 * @param w { spanBeats, edgeBeats } the record's body
 */
export function weaveEnvelope(into, start, slot, w) {
  const home = PHRASE_BEATS - WEAVE_HOME_MARGIN_BEATS - w.spanBeats - w.edgeBeats;
  const up = depthWeight(sleight((into - start - slot) / w.edgeBeats));
  const back = depthWeight(sleight((into - home - slot) / w.edgeBeats));
  return Math.max(0, up - back);
}

/**
 * Every item's shift at motion beat t (bands off home, signed), or null when no strand moves. Pure.
 * @param items the layer's PLACED items (before the garden moves them, so a slot does not drift)
 * @param o { t, seed, W, H, styleOf, start (beats into the phrase, 0 | 4), level? (0..1), locked?, ctx? (bandOf's) }
 */
export function weaveShifts(items, o) {
  if (!Array.isArray(items) || items.length < 2 || !(o.t > 0) || !(o.W > 0) || !(o.H > 0)) return null;
  const level = fin(o.level) ? clamp01(o.level) : 1;
  if (!(level > 0)) return null;
  const phrase = Math.floor(o.t / PHRASE_BEATS);
  const into = o.t - phrase * PHRASE_BEATS;
  const start = fin(o.start) ? o.start : 0;
  if (into <= start || into >= PHRASE_BEATS - WEAVE_HOME_MARGIN_BEATS) return null;
  if (!(phrase >= 1) || morphOut(o.seed, phrase)) return null; // cheap no, before the strands are read
  const { ids, strandOf } = weaveStrands(items, o.styleOf, o.ctx);
  const deal = weaveDeal(o.seed, phrase, ids, o.locked);
  const rec = deal ? weaveRecordFor(items, o.styleOf) : null;
  if (!rec) return null;
  const cx = o.W / 2;
  const cy = o.H / 2;
  const maxD = Math.hypot(cx, cy);
  let moved = false;
  const out = items.map((it) => {
    const sign = deal.signs[strandOf(it)];
    if (!sign || !fin(it.x) || !fin(it.y)) return 0;
    const e = weaveEnvelope(
      into,
      start,
      weaveSlot(Math.hypot(it.x - cx, it.y - cy) / maxD, rec.weave.spanBeats),
      rec.weave,
    );
    if (!(e > 0)) return 0;
    moved = true;
    return sign * deal.amount * level * e;
  });
  return moved ? out : null;
}

// ── the order ───────────────────────────────────────────────────────────────────────────────────────────────────
const COPY_OR_PIECE = /(?:-mxmy|-mx|-my)?(?:#.*)?$/;
/** The placed mark an item came from: a mirror copy and a construct's pieces name their original. */
const groupOf = (it) => (it && typeof it.key === 'string' ? it.key.replace(COPY_OR_PIECE, '') : null);

/**
 * The items in weave order: each one's key is its home (its band, and its place inside it) plus its shift. The SAME
 * array when nothing is off home. A mirror copy (W3) and a construct's pieces cross as one with their original: a run of them
 * shares one key, so the stable sort never seats another mark between them. An item seated after a higher band (Life's copies, a moth) keeps that seat.
 * @param shiftOf (item, index) → bands off home
 */
export function weaveOrder(items, shiftOf, ctx = {}) {
  if (!Array.isArray(items) || items.length < 2) return items;
  const n = items.length;
  const shifts = new Array(n);
  let any = false;
  for (let i = 0; i < n; i++) {
    const s = shiftOf(items[i], i);
    shifts[i] = fin(s) ? s : 0;
    if (shifts[i] !== 0) any = true;
  }
  if (!any) return items;
  const own = items.map((it) => BANDS.indexOf(bandOf(it, ctx)));
  const seat = new Array(n);
  const size = new Array(BANDS.length).fill(0);
  let top = 0;
  for (let i = 0; i < n; i++) {
    top = Math.max(top, own[i]);
    seat[i] = top;
    size[top]++;
  }
  const at = new Array(BANDS.length).fill(0);
  const keyed = new Array(n);
  for (let i = 0; i < n;) {
    const r = seat[i];
    const group = groupOf(items[i]);
    let end = i + 1;
    while (group !== null && end < n && seat[end] === r && own[end] === own[i] && groupOf(items[end]) === group) end++;
    const home = r + (at[r] + (end - i) / 2) / size[r];
    at[r] += end - i;
    let k = home;
    if (shifts[i] !== 0 && own[i] === r && (r === MARKS || r === HEROES)) {
      // one band up or down, never into LEAD, never under FLOOR (their keys lie strictly outside [MARKS, LEAD])
      const w = Math.min(1, Math.abs(shifts[i]));
      k = Math.min(LEAD, Math.max(MARKS, depthKey(home, home + Math.sign(shifts[i]), w)));
    }
    for (; i < end; i++) keyed[i] = { o: items[i], k };
  }
  return sortByDepthKey(keyed);
}

// ── TASTE ───────────────────────────────────────────────────────────────────────────────────────────────────────
/** An item's box, half extents (the scene contract's ink box: 50 units either side of centre). */
const box = (it) => {
  const s = Math.abs(fin(it.scale) ? it.scale : 1);
  return { x: it.x, y: it.y, hx: 50 * s, hy: 50 * Math.abs(fin(it.scaleY) ? it.scaleY : s) };
};
/**
 * TASTE's reading of one pass at its height: clutter = the share of the poem's letters whose centre a mark now paints
 * over, hierarchy = the same for the supporting heroes. A mark that painted over them at home already does not count.
 * → { pass, fails ⊆ ['clutter', 'hierarchy'], parts: { clutter, hierarchy } }
 */
export function scoreWeave(items, shifts, ctx = {}) {
  const woven = weaveOrder(items, (it, i) => shifts[i], ctx);
  const homeAt = new Map(items.map((it, i) => [it, i]));
  const lift = { type: [0, 0], heroes: [0, 0] };
  const above = []; // the marks painted after the item in hand
  for (let i = woven.length - 1; i >= 0; i--) {
    const it = woven[i];
    if (!it || !fin(it.x) || !fin(it.y)) continue;
    const band = bandOf(it, ctx);
    if (band === 'marks') above.push({ ...box(it), home: homeAt.get(it) });
    const sum = lift[band];
    if (!sum) continue;
    sum[1]++;
    const home = homeAt.get(it);
    if (above.some((m) => m.home < home && Math.abs(m.x - it.x) <= m.hx && Math.abs(m.y - it.y) <= m.hy)) sum[0]++;
  }
  const share = ([over, all]) => (all ? over / all : 0);
  const parts = { clutter: share(lift.type), hierarchy: share(lift.heroes) };
  const fails = [];
  if (parts.clutter > WEAVE_CLUTTER_SHARE) fails.push('clutter');
  if (parts.hierarchy > WEAVE_HERO_SHARE) fails.push('hierarchy');
  return { pass: fails.length === 0, fails, parts };
}

// ── the stage ───────────────────────────────────────────────────────────────────────────────────────────────────
const copy = (v) => JSON.parse(JSON.stringify(v));
/** A strong hit this near the phrase's first bar line, either side of it, holds the pass for the next bar line. */
const HIT_HOLD_BEATS = 2;

/**
 * One resolver's weave. frame() once per resolve, then shifts() per layer.
 *   QUEEN  the pass opens on the phrase's downbeat; when her last accent is a hit rather than the bar line (the room is
 *          pushing), it waits one bar and lands on the next.
 *   LOIS   a pass TASTE failed steps the layer's damp one notch down (−25%, floor 25%); a clean one steps it back.
 */
export function createWeave() {
  let start = null; // { phrase, beats }
  let shed = { p: 0, at: null }; // 0 = full, 1 = home
  let layers = {}; // layer key → { phrase, notch, reading }
  let now = { beat: 0, strands: {} }; // the readout only: this frame's beat in the phrase, and each layer's crossing strands
  return {
    /** `t` motion beats; `taps` the garden tapper's frame (or null); `off` the governor's weave rung. */
    frame({ t, taps = null, off = false }) {
      const phrase = Math.floor(t / PHRASE_BEATS);
      if (!start || start.phrase !== phrase) {
        const last = taps && taps.accents.length ? taps.accents[taps.accents.length - 1] : null;
        const pushing = !!last && last.kind === 'hit' && taps.now - last.beat <= HIT_HOLD_BEATS;
        start = { phrase, beats: pushing ? ACCENT_BAR_BEATS : 0 };
        // a layer that sat the last phrase out (or is gone) starts afresh, so its record is not kept
        layers = Object.fromEntries(Object.entries(layers).filter(([, l]) => l.phrase === phrase - 1));
      }
      const d = shed.at === null || t < shed.at ? 0 : (t - shed.at) / WEAVE_SHED_BEATS;
      shed = { p: clamp01(shed.p + (off ? d : -d)), at: t };
      now = { beat: t - phrase * PHRASE_BEATS, strands: {} };
    },
    /** One layer's shifts for this frame, or null. `o` as weaveShifts, without start and level. */
    shifts(key, items, o) {
      if (!start) return null;
      const phrase = start.phrase;
      let st = layers[key];
      if (!st || st.phrase !== phrase) {
        // the phrase just played, read once: TASTE sees the marks as they stand with the last pass at its height
        const follows = !!st && st.phrase === phrase - 1;
        let notch = follows ? st.notch : 0;
        let reading = null;
        if (follows) {
          const peak = weaveShifts(items, {
            ...o,
            t: (phrase - 1) * PHRASE_BEATS + PHRASE_BEATS / 2,
            start: 0,
            level: cultureDampTarget(notch),
          });
          reading = peak
            ? scoreWeave(items, peak, o.ctx)
            : { pass: true, fails: [], parts: { clutter: 0, hierarchy: 0 } };
          notch = cultureDampStep(notch, !reading.pass, false);
        }
        st = layers[key] = { phrase, notch, reading };
      }
      const shifts = weaveShifts(items, {
        ...o,
        start: start.beats,
        level: cultureDampTarget(st.notch) * (1 - sleight(shed.p)),
      });
      if (shifts)
        now.strands[key] = weaveDeal(o.seed, phrase, weaveStrands(items, o.styleOf, o.ctx).ids, o.locked).signs;
      return shifts;
    },
    /** The DEV readout (G26): where the pass stands, the strands off home, each layer's damp and TASTE's last reading. */
    readout: () =>
      copy({
        beat: now.beat,
        start: start ? start.beats : 0,
        shed: shed.p,
        layers: Object.fromEntries(
          Object.entries(layers).map(([k, v]) => [
            k,
            { strands: now.strands[k] || {}, damp: cultureDampTarget(v.notch), notch: v.notch, reading: v.reading },
          ]),
        ),
      }),
    reset() {
      start = null;
      shed = { p: 0, at: null };
      layers = {};
    },
    /** The resolver-snapshot value: null when nothing is held. */
    snapshotState: () => (start ? copy({ start, shed, layers }) : null),
    restoreState(snap) {
      const s = snap && typeof snap === 'object' ? copy(snap) : null;
      start = s?.start || null;
      shed = s?.shed || { p: 0, at: null };
      layers = s?.layers || {};
    },
  };
}

/** The readout as plain lines for the DEV X-ray. */
export function weaveLines(r) {
  if (!r) return ['off'];
  const rows = Object.entries(r.layers).map(([id, l]) => {
    const strands = Object.entries(l.strands).map(
      ([s, sign]) => `${s.split(':').pop()} ${sign > 0 ? 'over' : 'under'}`,
    );
    return `${id}: ${strands.length ? strands.join(', ') : 'home'} · damp ${Math.round(l.damp * 100)}%`;
  });
  const shed = r.shed > 0 ? ` · shed ${Math.round(r.shed * 100)}%` : '';
  return [`beat ${(Math.floor(r.beat * 4) / 4).toFixed(2)} of ${PHRASE_BEATS}, pass from ${r.start}${shed}`, ...rows];
}

// ── Motion Core (law for new movers) ────────────────────────────────────────────────────────────────────────────
registerCostTier('engine/weave', {
  tier: 0,
  memoryBytes: 0,
  timeMs: 0.1,
  notes:
    'WEAVE (#2903): one number per placed mark and one stable sort of the layer per frame, only while a pass runs (about ten beats of a sixteen-beat phrase). No pass, no texture.',
});
/** The Motion Core source: t is motion beats. A weave moves no mark, so its pose is always the identity. */
export const WEAVE_SOURCE_ID = 'garden:weave';
registerMotionSource({
  id: WEAVE_SOURCE_ID,
  family: 'driver',
  layer: 'breeze',
  kind: 'free',
  timeBase: 'bars',
  costTier: 'engine/weave',
  evaluate: () => POSE_IDENTITY,
});
