// trail.mjs — teamLab TL4.1 (#2742, epic #2717, slice #2721; spec docs/design/teamlab-spec.md §5 + §11).
//
// THE `kc-trail/1` RECORD: a per-citizen RING BUFFER of where a moving citizen has been, with the four things that make it
// a line: SAMPLE SPACING, LINGER (in beats), a DISSOLVE curve and a WIDTH TAPER. It is the model and nothing else: no GL,
// no store, no DOM, no clock, no Math.random (nothing here is random at all: same inputs → same buffer).
//
// SCOPE: citizens — cast heroes, creatures, beasts, constructs (a citizen is any stable string id, as in
// engine/lifecycleStage.mjs `layerId|key`). NOT swarm agents: a swarm's lines are a medium, not a record of each one.
//
// Fold, modelled on lifecycle.mjs: time arrives only as the LOOP clock's beat position (`advance(pos)`, gl/musicalClock.mjs
// `pos`), so a take replays it; a rewind of `pos` empties the record (a take that restarted has no history). A citizen's
// position arrives through `step(id, x, y)`; the record keeps a sample each time it has moved a SPACING from the last one
// (so the line's detail does not depend on the frame rate), filling a long step along the segment at that spacing; a jump
// longer than BREAK_SPACINGS spacings (a deal, a cut, a wrap) starts a NEW STROKE instead of drawing a line across the stage.
//
// DISSOLVE: a sample's alpha is a pure function of its age over `lingerBeats` (u = age/linger in [0, 1]). The default is
// EXPONENTIAL — house doctrine (docs/TRAILS_EMITTERS_REPORT.md: "linear fade ... wrong aesthetics — exponential stays") —
// normalised so it is 1 at u = 0 and EXACTLY 0 at u = 1 (a bare e^-ku never reaches zero; a line that never ends is not a
// dissolve). A sample older than the linger is removed. `linear` is offered for a later dial, never the default.
//
// TAPER: width along the line, 0 = the head (newest) → 1 = the tail. Default `head`: widest at the head, thinning to
// `TAIL_WIDTH` of it at the tail (a Choice for Matt: the sources are silent).
//
// CAPS: per-citizen ring of MAX_POINTS (the oldest is overwritten), at most MAX_CITIZENS tracked (a newcomer past the cap
// is ignored, deterministically: first come), and a TOTAL point budget the governor can lower (`shedTo`): over it the
// OLDEST samples go first, ties by id. Citizens × points is therefore bounded.
//
// OFF: `amount` 0 (the TRAILS dial at 0) is an early return everywhere — `step` records nothing, `snapshotState()` is null
// and `active()` is false — so a gate that is off is the legacy path byte for byte. Not wired (TL4.2 draws it; the resolver
// snapshot wiring is reported in the staging report, not done here).
//
// STILLS: the record holds history only. A still that draws NO trail simply never steps it; a still that REHEARSES K steps
// (the wetWarmup precedent) calls `rehearseTrails` below. Which one is Matt's Choice — both are possible with this record.

/** The record's name (the `kc-gait/1` / `kc-rebuild/1` pattern). */
export const TRAIL_RECORD = 'kc-trail/1';

/** PROVISIONAL taste values — every one is a Choice for Matt (docs/staging/agent2-2742-trail-record.md). */
export const TRAIL_DEFAULTS = Object.freeze({
  /** Canvas px between kept samples. */
  spacing: 10,
  /** How long a sample lives, in beats (a bar at 4/4). */
  lingerBeats: 4,
  /** `exponential` | `linear`. */
  dissolve: 'exponential',
  /** Steepness k of the exponential (u = 1 is exactly 0 whatever k). */
  dissolveK: 4,
  /** `head` (widest at the head) | `tail` | `none` (uniform). */
  taper: 'head',
  /** The tail's width as a fraction of the head's, under `head` taper. */
  tailWidth: 0.1,
  /** Samples one citizen's ring holds. */
  maxPoints: 48,
  /** Citizens tracked. */
  maxCitizens: 64,
});

/** A step longer than this many spacings starts a new stroke (a teleport is not a line). */
export const BREAK_SPACINGS = 6;
/** Most samples one `step` may fill along a segment (bounds a hostile jump). */
export const MAX_FILL = 12;

export const DISSOLVES = Object.freeze(['exponential', 'linear']);
export const TAPERS = Object.freeze(['head', 'tail', 'none']);

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** The dissolve: u = age / linger → alpha in [0, 1]; 1 at 0, EXACTLY 0 at 1 and beyond. */
export function dissolveAlpha(curve, u, k = TRAIL_DEFAULTS.dissolveK) {
  if (!fin(u) || u >= 1) return 0;
  if (u <= 0) return 1;
  if (curve === 'linear') return 1 - u;
  const kk = fin(k) && k > 0 ? k : TRAIL_DEFAULTS.dissolveK;
  const e1 = Math.exp(-kk);
  return (Math.exp(-kk * u) - e1) / (1 - e1);
}

/** The taper: s = position along the line (0 head → 1 tail) → width factor in (0, 1]. */
export function taperWidth(kind, s, tailWidth = TRAIL_DEFAULTS.tailWidth) {
  const t = clamp01(fin(s) ? s : 0);
  const tw = clamp01(fin(tailWidth) ? tailWidth : TRAIL_DEFAULTS.tailWidth);
  if (kind === 'none') return 1;
  if (kind === 'tail') return tw + (1 - tw) * t;
  return 1 - (1 - tw) * t;
}

/** A parameter table with every entry valid (defaults fill the rest). */
export function sanitizeTrailParams(p) {
  const d = TRAIL_DEFAULTS;
  const o = { ...d };
  if (p && typeof p === 'object') {
    if (fin(p.spacing) && p.spacing >= 1) o.spacing = p.spacing;
    if (fin(p.lingerBeats) && p.lingerBeats >= 0.25) o.lingerBeats = p.lingerBeats;
    if (DISSOLVES.includes(p.dissolve)) o.dissolve = p.dissolve;
    if (fin(p.dissolveK) && p.dissolveK > 0) o.dissolveK = p.dissolveK;
    if (TAPERS.includes(p.taper)) o.taper = p.taper;
    if (fin(p.tailWidth)) o.tailWidth = clamp01(p.tailWidth);
    if (fin(p.maxPoints) && p.maxPoints >= 2) o.maxPoints = Math.min(256, Math.floor(p.maxPoints));
    if (fin(p.maxCitizens) && p.maxCitizens >= 1) o.maxCitizens = Math.min(512, Math.floor(p.maxCitizens));
  }
  return Object.freeze(o);
}

const sigOk = (v) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 0xffffffff;

/**
 * @param {{ amount?: number, params?: object }} [opts] `amount` is the TRAILS dial 0..1 (0 = off: inert).
 */
export function createTrailRecord({ amount = 1, params } = {}) {
  const P = sanitizeTrailParams(params);
  const on = fin(amount) && amount > 0;
  let pos = null; // the loop's beat position (null until the first advance)
  let budget = P.maxPoints * P.maxCitizens; // the total point budget (the governor lowers it)
  let linger = P.lingerBeats; // beats a sample lives: the build's default until the TRAILS dial moves it (setLingerBeats)
  /** id → { ring: Array<[x, y, beat, brk]>, head, count, cur: [x, y, beat] } — a true ring, oldest at (head - count); `cur` is the citizen's exact position (the line's live head). */
  const rings = new Map();

  const cap = P.maxPoints;
  const pointsOf = (r) => {
    const out = [];
    for (let i = 0; i < r.count; i++) out.push(r.ring[(r.head - r.count + i + cap * 2) % cap]); // oldest → newest
    return out;
  };
  const push = (r, x, y, brk) => {
    r.ring[r.head] = [x, y, pos, brk ? 1 : 0];
    r.head = (r.head + 1) % cap;
    if (r.count < cap) r.count += 1;
  };
  const newest = (r) => (r.count ? r.ring[(r.head - 1 + cap) % cap] : null);
  const total = () => {
    let n = 0;
    for (const r of rings.values()) n += r.count;
    return n;
  };
  /** Remove the `n` oldest samples of a ring. */
  const dropOldest = (r, n) => {
    r.count = Math.max(0, r.count - n);
  };
  const prune = () => {
    for (const [id, r] of rings) {
      let dead = 0;
      for (let i = 0; i < r.count; i++) {
        const age = pos - r.ring[(r.head - r.count + i + cap * 2) % cap][2];
        if (age >= linger) dead += 1;
        else break; // oldest → newest: the rest are younger
      }
      if (dead) dropOldest(r, dead);
      if (!r.count && pos - r.cur[2] >= linger) rings.delete(id);
    }
  };
  const shed = () => {
    let over = total() - budget;
    while (over > 0) {
      // the oldest sample anywhere goes first; ties by id so the result never depends on insertion order
      let pick = null;
      let pickBeat = Infinity;
      for (const id of [...rings.keys()].sort()) {
        const r = rings.get(id);
        if (!r.count) continue;
        const b = r.ring[(r.head - r.count + cap * 2) % cap][2];
        if (b < pickBeat) {
          pickBeat = b;
          pick = id;
        }
      }
      if (pick === null) break;
      const r = rings.get(pick);
      dropOldest(r, 1);
      if (!r.count) rings.delete(pick); // shed to the budget: a citizen with nothing left is forgotten
      over -= 1;
    }
  };

  return {
    record: TRAIL_RECORD,
    params: P,
    get amount() {
      return on ? amount : 0;
    },

    /** The loop clock's beat position, once per frame before any `step`. A rewind empties the record. */
    advance(p) {
      if (!on || !fin(p)) return;
      if (pos !== null && p < pos) rings.clear();
      pos = p;
      prune();
    },

    /** A citizen's position this frame (canvas px). Keeps a sample per spacing moved; a jump starts a new stroke. */
    step(id, x, y, sig) {
      if (!on || pos === null || typeof id !== 'string' || !fin(x) || !fin(y)) return;
      let r = rings.get(id);
      // teamLab TL4.3 (#2744) — an optional SIGNATURE: the uint32 hash of the curve a family signs its path with (the line is the
      // citizen's path; the signature is whose path it is). Stamped when given, kept for the ring's life, never invented here.
      if (r && sigOk(sig)) r.sig = sig >>> 0;
      if (!r) {
        if (rings.size >= P.maxCitizens) return; // the citizen cap: first come, deterministic
        r = { ring: new Array(cap), head: 0, count: 0, cur: [x, y, pos] };
        if (sigOk(sig)) r.sig = sig >>> 0;
        rings.set(id, r);
        push(r, x, y, true);
        shed();
        return;
      }
      r.cur = [x, y, pos];
      const last = newest(r);
      if (!last) {
        push(r, x, y, true); // every sample dissolved while it stood still: a fresh stroke
        shed();
        return;
      }
      const dx = x - last[0];
      const dy = y - last[1];
      const dist = Math.hypot(dx, dy);
      if (dist < P.spacing) return;
      if (dist > BREAK_SPACINGS * P.spacing) {
        push(r, x, y, true); // a teleport: a new stroke, no line across the stage
      } else {
        // samples at EXACT multiples of the spacing along the segment (so the line's detail is the same at any frame rate);
        // the part of the step not yet a sample is the live head, which `read` draws from `cur`
        const n = Math.min(MAX_FILL, Math.floor(dist / P.spacing));
        for (let i = 1; i <= n; i++) {
          const f = (i * P.spacing) / dist;
          push(r, last[0] + dx * f, last[1] + dy * f, false);
        }
      }
      shed();
    },

    /** Forget a citizen outright (its trail does NOT have to be forgotten when it leaves: it dissolves on its own). */
    forget(id) {
      rings.delete(id);
    },

    /**
     * The line of a citizen, HEAD first: [{ x, y, age (beats), u (age/linger), alpha (dissolve), s (0 head → 1 tail),
     * width (taper), brk (this sample starts a stroke, so do not join it to the older one) }]. Empty when none.
     */
    read(id) {
      const r = rings.get(id);
      if (!on || !r || pos === null) return [];
      const pts = pointsOf(r).reverse(); // newest first
      // the live head: the citizen's exact position, unless it IS the newest sample
      const nw = pts[0];
      if (!nw || nw[0] !== r.cur[0] || nw[1] !== r.cur[1]) pts.unshift([r.cur[0], r.cur[1], r.cur[2], 0]);
      const span = Math.max(1, pts.length - 1);
      const out = [];
      for (let i = 0; i < pts.length; i++) {
        const [x, y, beat, brk] = pts[i];
        const age = pos - beat;
        const u = age / linger;
        const alpha = dissolveAlpha(P.dissolve, u, P.dissolveK);
        if (alpha <= 0) continue;
        const s = i / span;
        out.push({ x, y, age, u, alpha, s, width: taperWidth(P.taper, s, P.tailWidth), brk: brk === 1 });
      }
      return out;
    },

    /** The TRAILS dial's seat (TL4.2): the beats a sample lives, clamped to [0.25, the build's lingerBeats]. */
    setLingerBeats(b) {
      if (fin(b)) linger = Math.max(0.25, Math.min(P.lingerBeats, b));
    },
    get lingerBeats() {
      return linger;
    },
    has: (id) => rings.has(id),
    /** The signature hash a ring was stamped with (TL4.3), or null when it has none. */
    signatureOf(id) {
      const r = rings.get(id);
      return r && r.sig !== undefined ? r.sig : null;
    },
    ids: () => [...rings.keys()].sort(),
    /** Total samples held (all citizens). */
    size: () => total(),
    /** The governor's rung: hold at most `n` samples in all (the oldest go first). Never raises the cap above the build's. */
    shedTo(n) {
      budget = fin(n) ? Math.max(0, Math.min(P.maxPoints * P.maxCitizens, Math.floor(n))) : P.maxPoints * P.maxCitizens;
      shed();
    },
    /** True while any sample stands (the idle early-return test). */
    active: () => on && rings.size > 0,
    reset() {
      rings.clear();
      pos = null;
    },

    /** Null when empty; else a plain-JSON copy (rides the resolver snapshot as an OPTIONAL key). */
    snapshotState() {
      if (!on || !rings.size) return null;
      const L = {};
      for (const id of [...rings.keys()].sort()) {
        const r = rings.get(id);
        L[id] = { cur: [...r.cur], pts: pointsOf(r).map((p) => [p[0], p[1], p[2], p[3]]) };
        if (r.sig !== undefined) L[id].sig = r.sig; // TL4.3: OPTIONAL — absent for every ring that carries none
      }
      return { record: TRAIL_RECORD, pos, budget, rings: L };
    },

    restoreState(s) {
      rings.clear();
      pos = null;
      if (!on || !s || typeof s !== 'object' || !s.rings || typeof s.rings !== 'object') return;
      pos = fin(s.pos) ? s.pos : null;
      if (fin(s.budget)) budget = Math.max(0, Math.min(P.maxPoints * P.maxCitizens, Math.floor(s.budget)));
      for (const id of Object.keys(s.rings).sort().slice(0, P.maxCitizens)) {
        const row = s.rings[id];
        if (!row || !Array.isArray(row.pts) || !Array.isArray(row.cur) || !row.cur.slice(0, 3).every(fin)) continue;
        const ok = row.pts.filter((p) => Array.isArray(p) && p.slice(0, 3).every(fin)).slice(-cap);
        const r = { ring: new Array(cap), head: 0, count: 0, cur: [row.cur[0], row.cur[1], row.cur[2]] };
        if (sigOk(row.sig)) r.sig = row.sig >>> 0;
        for (const p of ok) {
          r.ring[r.head] = [p[0], p[1], p[2], p[3] === 1 ? 1 : 0];
          r.head = (r.head + 1) % cap;
          r.count += 1;
        }
        rings.set(id, r);
      }
      if (pos === null) rings.clear();
      else prune();
    },
  };
}

/**
 * The stills precedent (gl/wetWarmup.mjs): a still has no history, so a still that wants a trail REHEARSES `steps` frames of
 * the citizens' motion first. `positionsAt(k)` → [{ id, x, y }] for rehearsal step k (0 = the oldest). Beats advance by
 * `beatsPerStep`, ending on `endPos`. A still that wants NO trail just never calls this. Pure; returns the record.
 */
export function rehearseTrails(record, steps, beatsPerStep, endPos, positionsAt) {
  const K = Math.max(0, Math.floor(steps));
  if (!K || !fin(beatsPerStep) || !fin(endPos) || typeof positionsAt !== 'function') return record;
  for (let k = 0; k < K; k++) {
    record.advance(endPos - (K - 1 - k) * beatsPerStep);
    const list = positionsAt(k);
    if (Array.isArray(list)) for (const c of list) if (c) record.step(c.id, c.x, c.y);
  }
  return record;
}
