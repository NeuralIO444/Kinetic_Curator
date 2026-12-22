// lifecycleStage.mjs — teamLab TL3.2 (#2740, epic #2717, slice #2720; spec docs/design/teamlab-spec.md §4 + §11).
//
// THE STAGE SIDE OF THE LIFECYCLE: the one object the resolver holds (beside `gaitBreak`) that turns a layer's dealt items
// into LIFECYCLE items. engine/lifecycle.mjs is the pure record (phase + progress in beats per citizen); this module is
// what the stage does with it. Everything the resolver needs is five calls (begin / apply / end / snapshot / restore),
// so the fenced file carries call sites, not logic.
//
// CITIZENS are keyed `layerId|item.key` — the M4 break-up key (Matt's ruling on #2740). An item with no key is not a
// citizen and passes through untouched.
//
// THE FOLD (derived inside the resolver, from this frame's shown list against the last one — no new input, so a take
// replays it from its recorded frames):
//   · the first frame a layer is seen, every keyed item is ADOPTED live (a toggle turned on mid-scene must not make
//     the stage vanish and regrow);
//   · a keyed item that APPEARS is a deal: it GROWS in (scale and alpha from 0);
//   · a keyed item that LEAVES the shown list is a cut: it is HELD as a ghost at its last pose and WITHERS (alpha down,
//     a slow shrink) for the full wither, then its slot rests; a cut is never one frame;
//   · a TOUCH (a pen-down hand over the citizen — the loop's recorded `lifecycleHand` — or an explicit id list) SCATTERS the citizen — a seeded, modest burst outward that fades
//     (R4: the performer's contact); it rests, then REGROWS near its freed slot with a seeded drift inside one slot
//     spacing that eases to nothing. A cut citizen whose key is still gone at regrow is released: the deal moved on.
//
// TL8.2 (#2756): A MOVING HAND (the loop's recorded `lifecycleSweep`) sends the citizens it passes to WITHER, TL3.1's slow decay: they
// rest, then regrow in their own slot as the kind they were. The same exemptions and the same once-a-phrase rule as a touch, and a touch
// on the same citizen wins. RESERVED VACANCIES: an item tagged `vacant` (engine/vacancies.mjs) is a slot held empty. It is not on the
// stage, so filling one is a deal (it GROWS in from 0) and emptying one is a cut (it WITHERS): neither is ever one frame, and no
// standing citizen hears of it. `regrow` is the stillness lean on freed slots.
//
// PIECE CAPS. Withering ghosts count against the same global piece budget the constructs and creatures share
// (engine/hierarchy.js HIER_GLOBAL_BUDGET): the resolver passes the budget left this frame; a cut that would put a ghost
// over it does not wither slowly but SCATTERS (the fast leave, 2 beats), so it still never vanishes in one frame while
// the count stays bounded. Scatter is item-level here (a seeded outward burst), for plain marks and constructs alike.
//
// off / idle is an early return: with no citizen in the record and the gate off the resolver never calls in, and `apply`
// returns the very same array while every citizen is live and nothing entered or left.
//
// Pure: no clock, no Math.random, no DOM, no store.
import { createLifecycle, lifecycleSeedFor } from './lifecycle.mjs';
import { ATTACH_BOX } from './assetAttach.js';
import { HIER_GLOBAL_BUDGET } from './hierarchy.js';
import { hashU01 } from './kernel/rng.js';
import { POEM_ONLY_STAMP_IDS } from '../poets/placement.js';
import { sweptBy } from './stillness.mjs';

/** The registered rng channel the kind draw rides (kernel/rng.js STRING_CHANNEL_GROUPS, group 'asset'). */
export const LIFECYCLE_KIND_CHANNEL = 'lifecycle-kind';
/** A phrase in beats (4 bars of 4 = cultureGait's CULTURE_PHRASE_BEATS, pinned by the selfcheck): one transform per citizen per phrase. */
export const LIFECYCLE_PHRASE_BEATS = 16;
const fnv = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

/** How far a scattering citizen travels at full scatter, as a fraction of its drawn size (taste; the gait's burst is 0.3). */
export const LIFECYCLE_SCATTER_FRAC = 0.3;
/** A regrowing citizen starts this far from its slot, as a fraction of its drawn size ("within one slot spacing"). */
export const LIFECYCLE_DRIFT_FRAC = 0.5;
/** A withering citizen shrinks by this much by the end of its decay (it fades to nothing first; taste). */
export const LIFECYCLE_WITHER_SHRINK = 0.3;
/** The reach of a touch, as a fraction of a citizen's drawn size (taste). */
export const LIFECYCLE_TOUCH_FRAC = 0.5;
const TOUCH_FRAC = LIFECYCLE_TOUCH_FRAC;
/** The ghosts a snapshot may carry (bounds a hostile snapshot; the live cap is the piece budget). */
export const LIFECYCLE_MAX_GHOSTS = HIER_GLOBAL_BUDGET;

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const alphaOf = (it) => (fin(it.alpha) ? it.alpha : 100);
const sizeOf = (it) => Math.abs(fin(it.scale) && it.scale !== 0 ? it.scale : 1) * ATTACH_BOX;
const TAU = Math.PI * 2;
/** A unit heading from a citizen's seeded draw. */
const headingOf = (seed) => ((seed >>> 0) / 4294967296) * TAU;

/** The pose of `item` in lifecycle record `g` (from lifecycle.get). Returns the SAME item when it is simply live. */
export function lifecyclePose(item, g) {
  if (!g || g.phase === 'live') return item;
  const p = g.progress;
  switch (g.phase) {
    case 'grow':
      return { ...item, scale: (fin(item.scale) ? item.scale : 1) * p, alpha: alphaOf(item) * p };
    case 'regrow': {
      const h = headingOf(g.seed);
      const d = (1 - p) * LIFECYCLE_DRIFT_FRAC * sizeOf(item);
      return {
        ...item,
        x: item.x + Math.cos(h) * d,
        y: item.y + Math.sin(h) * d,
        scale: (fin(item.scale) ? item.scale : 1) * p,
        alpha: alphaOf(item) * p,
      };
    }
    case 'wither':
      return {
        ...item,
        scale: (fin(item.scale) ? item.scale : 1) * (1 - LIFECYCLE_WITHER_SHRINK * p),
        alpha: alphaOf(item) * (1 - p),
      };
    case 'scatter': {
      const h = headingOf(g.seed);
      const d = p * LIFECYCLE_SCATTER_FRAC * sizeOf(item);
      return { ...item, x: item.x + Math.cos(h) * d, y: item.y + Math.sin(h) * d, alpha: alphaOf(item) * (1 - p) };
    }
    default:
      return null; // rest: the slot is empty
  }
}

const idOf = (layerId, item) => (item && item.key != null ? `${layerId}|${item.key}` : null);

/**
 * @param {{ seed?: number, beats?: object, law?: object }} [opts]
 */
export function createLifecycleStage({ seed = 0, beats, law } = {}) {
  const lc = createLifecycle({ seed, beats, ...(law ? { law } : {}) });
  /** @type {Map<string, { prev: Map<string, object>, ghosts: Map<string, object> }>} */
  const layers = new Map();
  let frameLast = null; // loop ms of the last begin
  let pos = 0; // integrated beats
  let touches = new Set();
  let lockedIds = new Set();
  let lockedLayers = new Set();
  let sceneSeed0 = seed >>> 0;
  /** id → the assetId a touched citizen regrew as (it stays that kind while it stands). */
  const kinds = new Map();
  /** id → the phrase index of its last transform (one per phrase). */
  const phraseOf = new Map();
  /** ids touched and awaiting the kind draw (drawn when the regrow starts, from the then-current deal pool). */
  const pendingKind = new Set();
  let handAt = null;
  let swept = null;
  let budget = HIER_GLOBAL_BUDGET;
  let used = 0;
  let seen = new Set();

  const ghostCount = () => {
    let n = 0;
    for (const L of layers.values()) n += L.ghosts.size;
    return n;
  };

  /** The other kind a touched citizen regrows as: one of the standing kinds in this layer's deal, weighted by how often the
   *  deal dealt it, never its own and never a poem/type stamp. null when the deal has only its own kind. */
  const drawKind = (list, raw, id, generation) => {
    const counts = new Map();
    for (const it of list) {
      const a = it && it.assetId;
      if (typeof a !== 'string' || a === raw.assetId || POEM_ONLY_STAMP_IDS.has(a)) continue;
      counts.set(a, (counts.get(a) || 0) + 1);
    }
    if (!counts.size) return null;
    const pool = [...counts].sort((a, b) => (a[0] < b[0] ? -1 : 1));
    const total = pool.reduce((t, [, c]) => t + c, 0);
    let u =
      hashU01(sceneSeed0, LIFECYCLE_KIND_CHANNEL, (fnv(id) + Math.imul(generation | 0, 2654435761)) >>> 0) * total;
    for (const [a, c] of pool) {
      if (u < c) return a;
      u -= c;
    }
    return pool[pool.length - 1][0];
  };

  return {
    record: lc,

    /**
     * Once per frame, before any layer applies. `loopMs` the frame's loop time, `beatMs` the BEAT clock's beat (0/absent
     * = 120 BPM), `touch` the recorded touch ids, `budgetLeft` the piece budget not already spoken for.
     * TL8.2: `regrow` the stillness lean on freed slots, `sweep` the line a moving hand travelled ({ x0, y0, x1, y1 }).
     */
    begin({
      loopMs,
      beatMs,
      touch,
      hand,
      regrow,
      sweep,
      locked,
      lockedLayers: heldLayers,
      budgetLeft,
      seed: sceneSeed,
    } = {}) {
      if (fin(sceneSeed)) {
        lc.setSeed(sceneSeed);
        sceneSeed0 = sceneSeed >>> 0;
      }
      const bm = fin(beatMs) && beatMs > 0 ? beatMs : 500;
      if (fin(loopMs)) {
        if (frameLast !== null && loopMs < frameLast) {
          // the loop clock restarted: nothing is mid-flight in a take that restarted
          lc.reset();
          layers.clear();
          kinds.clear();
          phraseOf.clear();
          pendingKind.clear();
          pos = 0;
        } else if (frameLast !== null) {
          pos += (loopMs - frameLast) / bm;
        }
        frameLast = loopMs;
      }
      lc.advance(pos, regrow);
      swept = sweep ?? null;
      // a USER LOCK protects: ids the resolver names (or an item that carries `locked: true`) are never transformed
      lockedIds = new Set(Array.isArray(locked) ? locked.filter((t) => typeof t === 'string') : []);
      // …and a whole LAYER the resolver names as held (every citizen standing in it)
      lockedLayers = new Set(Array.isArray(heldLayers) ? heldLayers.filter((t) => typeof t === 'string') : []);
      touches = new Set(Array.isArray(touch) ? touch.filter((t) => typeof t === 'string') : []);
      // the performer's contact: a pen-down hand (recorded as `lifecycleHand`, canvas px) touches what stands under it
      handAt = hand && fin(hand.x) && fin(hand.y) ? { x: hand.x, y: hand.y } : null;
      budget = fin(budgetLeft) ? Math.max(0, budgetLeft) : HIER_GLOBAL_BUDGET;
      used = 0;
      seen = new Set();
    },

    /** One layer's dealt/shown items → the LIFECYCLE items. Same array back when nothing is in flight. */
    apply(layerId, items) {
      seen.add(layerId);
      const dealt = Array.isArray(items) ? items : [];
      const list = dealt.some((it) => it?.vacant === true) ? dealt.filter((it) => it?.vacant !== true) : dealt;
      const held = list !== dealt; // some of this layer's slots stand empty
      let L = layers.get(layerId);
      const cur = new Map();
      for (const it of list) {
        const id = idOf(layerId, it);
        if (id !== null) cur.set(id, it);
      }
      if (!L) {
        // First sight of the layer: whatever stands is already alive.
        L = { prev: cur, ghosts: new Map() };
        layers.set(layerId, L);
        for (const id of cur.keys()) lc.adopt(id);
        if (!held) {
          used += list.length;
          return items;
        }
        // …its empty slots too: they stood in the picture LIFECYCLE was switched on over, so they leave by the cut below, never in a frame
        L.prev = new Map(cur);
        for (const it of dealt) {
          const id = idOf(layerId, it);
          if (id === null || L.prev.has(id)) continue;
          const { vacant: _tag, ...stood } = it;
          L.prev.set(id, stood);
          lc.adopt(id);
        }
      }
      // deals
      for (const id of cur.keys()) if (!lc.get(id)) lc.deal(id);
      // touches (a touch on a standing citizen)
      const phrase = Math.floor(pos / LIFECYCLE_PHRASE_BEATS);
      // exempt: type/poem citizens (the TYPE exception), a user-locked citizen, and one already transformed this phrase
      const exempt = (id, it) =>
        POEM_ONLY_STAMP_IDS.has(it.assetId) ||
        it.locked === true ||
        lockedIds.has(id) ||
        lockedLayers.has(layerId) ||
        phraseOf.get(id) === phrase ||
        lc.get(id)?.phase !== 'live';
      for (const [id, it] of cur) {
        if (!(touches.has(id) || (handAt && Math.hypot(it.x - handAt.x, it.y - handAt.y) <= TOUCH_FRAC * sizeOf(it))))
          continue;
        if (exempt(id, it)) continue;
        lc.touch(id);
        phraseOf.set(id, phrase);
        pendingKind.add(id);
      }
      // TL8.2: what a moving hand passed withers
      if (swept)
        for (const [id, it] of cur) {
          if (!sweptBy(swept, it.x, it.y) || exempt(id, it)) continue;
          lc.cut(id);
          phraseOf.set(id, phrase);
        }
      // cuts: a citizen that stood last frame and is gone now. It is held at its last pose.
      for (const [id, last] of L.prev) {
        if (cur.has(id)) {
          L.ghosts.delete(id); // it came back
          continue;
        }
        const g = lc.get(id);
        if (!g) continue;
        if (!L.ghosts.has(id)) {
          if (g.phase === 'grow' || g.phase === 'live' || g.phase === 'regrow') {
            // over the shared piece budget a slow wither is not allowed: the fast leave still takes beats, never a frame
            const overCap = used + list.length + ghostCount() >= budget;
            lc.cut(id);
            if (overCap) lc.touch(id);
            L.ghosts.set(id, last);
          } else if (g.phase === 'wither' || g.phase === 'scatter') {
            L.ghosts.set(id, last);
          }
        }
      }
      // compose: present items first (their own order), then ghosts
      let moved = held;
      const out = [];
      for (const raw of list) {
        const id = idOf(layerId, raw);
        if (id === null) {
          out.push(raw);
          continue;
        }
        const g = lc.get(id);
        // a touched citizen regrows as ANOTHER kind drawn from the current deal pool (this layer's standing kinds, so the
        // chapter/style weighting of the deal carries over); it keeps that kind while it stands
        if (g && (g.phase === 'regrow' || g.phase === 'live') && pendingKind.has(id)) {
          pendingKind.delete(id);
          const k = drawKind(list, raw, id, g.generation);
          if (k !== null) kinds.set(id, k);
        }
        const kind = kinds.get(id);
        const it = kind !== undefined && kind !== raw.assetId ? { ...raw, assetId: kind } : raw;
        if (it !== raw) moved = true;
        const posed = lifecyclePose(it, g);
        if (posed !== raw) moved = true;
        if (posed) out.push(posed);
      }
      for (const [id, last] of L.ghosts) {
        if (cur.has(id)) {
          L.ghosts.delete(id); // the key is back: the standing item carries the citizen, never a second copy
          continue;
        }
        const g = lc.get(id);
        if (!g || g.phase === 'live' || g.phase === 'grow' || g.phase === 'regrow') {
          // a cut that has rested and re-dealt with its key still gone: the deal moved on — the slot is released
          lc.release(id);
          L.ghosts.delete(id);
          continue;
        }
        const kind = kinds.get(id);
        const posed = lifecyclePose(kind !== undefined ? { ...last, assetId: kind } : last, g);
        if (posed) {
          out.push(posed);
          moved = true;
        }
      }
      // absent citizens with no ghost (a restore without poses, or a rest): release once they regrow
      for (const id of lc.ids()) {
        if (!id.startsWith(`${layerId}|`) || cur.has(id) || L.ghosts.has(id)) continue;
        const g = lc.get(id);
        if (g && (g.phase === 'regrow' || g.phase === 'live' || g.phase === 'grow')) lc.release(id);
      }
      // a transform is forgotten when its citizen is gone for good (not standing, not a ghost, not in the record)
      for (const id of [...kinds.keys(), ...phraseOf.keys(), ...pendingKind]) {
        if (id.startsWith(`${layerId}|`) && !cur.has(id) && !L.ghosts.has(id) && !lc.get(id)) {
          kinds.delete(id);
          phraseOf.delete(id);
          pendingKind.delete(id);
        }
      }
      L.prev = cur;
      used += out.length;
      return moved ? out : items;
    },

    /** After every layer: a layer that is gone drops its citizens. */
    end() {
      for (const layerId of [...layers.keys()]) {
        if (seen.has(layerId)) continue;
        for (const id of lc.ids()) if (id.startsWith(`${layerId}|`)) lc.release(id);
        layers.delete(layerId);
      }
    },

    /** Gate off / collapsed: every citizen is its dealt self again. */
    reset() {
      lc.reset();
      layers.clear();
      kinds.clear();
      phraseOf.clear();
      pendingKind.clear();
      frameLast = null;
      pos = 0;
    },

    /** GARDEN GD5 (#2841): one citizen's record ({ phase, progress, … }) by `layerId|item.key`, or null. Read-only. */
    stateOf: (id) => lc.get(id),

    get size() {
      return lc.ids().length;
    },
    /** True while any citizen is not simply live (the idle early-return test). */
    active: () => lc.active() || ghostCount() > 0 || kinds.size > 0,

    snapshotState() {
      const rec = lc.snapshotState();
      if (!rec && !layers.size && !kinds.size) return null;
      const L = {};
      for (const [id, v] of [...layers].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
        L[id] = { prev: [...v.prev].map(([k, it]) => [k, it]), ghosts: [...v.ghosts].map(([k, it]) => [k, it]) };
      }
      const byId = (m) => [...m].sort((a, b) => (a[0] < b[0] ? -1 : 1));
      return {
        pos,
        frameLast,
        rec,
        layers: L,
        // TL3.3: optional — absent while no citizen has been transformed (so a TL3.2 snapshot is unchanged)
        ...(kinds.size ? { kinds: byId(kinds) } : {}),
        ...(phraseOf.size ? { phrases: byId(phraseOf) } : {}),
        ...(pendingKind.size ? { pending: [...pendingKind].sort() } : {}),
      };
    },

    restoreState(s) {
      lc.reset();
      layers.clear();
      kinds.clear();
      phraseOf.clear();
      pendingKind.clear();
      frameLast = null;
      pos = 0;
      if (!s || typeof s !== 'object') return;
      pos = fin(s.pos) ? s.pos : 0;
      frameLast = fin(s.frameLast) ? s.frameLast : null;
      lc.restoreState(s.rec);
      if (Array.isArray(s.kinds))
        for (const r of s.kinds)
          if (Array.isArray(r) && typeof r[0] === 'string' && typeof r[1] === 'string') kinds.set(r[0], r[1]);
      if (Array.isArray(s.phrases))
        for (const r of s.phrases)
          if (Array.isArray(r) && typeof r[0] === 'string' && fin(r[1])) phraseOf.set(r[0], r[1]);
      if (Array.isArray(s.pending)) for (const r of s.pending) if (typeof r === 'string') pendingKind.add(r);
      // the record's own beat position is the integrated one
      if (s.layers && typeof s.layers === 'object') {
        for (const id of Object.keys(s.layers)) {
          const v = s.layers[id];
          if (!v || !Array.isArray(v.prev) || !Array.isArray(v.ghosts)) continue;
          const okRow = (r) => Array.isArray(r) && typeof r[0] === 'string' && r[1] && typeof r[1] === 'object';
          layers.set(id, {
            prev: new Map(v.prev.filter(okRow)),
            ghosts: new Map(v.ghosts.filter(okRow).slice(0, LIFECYCLE_MAX_GHOSTS)),
          });
        }
      }
    },
  };
}

export { lifecycleSeedFor };
