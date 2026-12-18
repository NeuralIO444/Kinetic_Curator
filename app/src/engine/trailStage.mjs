// trailStage.mjs — teamLab TL4.2 (#2743, epic #2717, slice #2721; spec §5). The stage the resolver holds for TRAILS.
//
// The pure `kc-trail/1` record (trail.mjs) knows nothing about marks; this folds the resolver's shown items into it:
//  - a CITIZEN is a keyed item (`layerId|item.key`, the lifecycle's id) that MOVES. A mark that never moves is never
//    stepped, so it never takes one of the record's citizen slots and leaves no line. Swarm agents are not resolver items,
//    so they are out by construction (a swarm's lines are a medium, not a record of each one).
//  - once a citizen is in the record it is stepped every frame, so its line follows it to a stop and then dissolves.
//  - the line reads its ink from the citizen's CURRENT colour at draw time (liveLoop, after WASH/INJECT/FADE have rewritten
//    `item.color`): the same per-instance ink carrier the marks use, so a palette change tints the lines with the marks.
//    This stage keeps the last colour/size/alpha only to draw a line whose citizen has gone.
//  - the TRAILS dial (0..1) scales the LINGER only (Matt, 2026-12-15): linger = the build's beats × dial. 0 = off.
//
// Time is the LOOP clock integrated in beats (the lifecycle stage's rule): pos += (loopMs − last)/beatMs; a loopMs rewind
// resets. Pure: no clock, no Math.random, no DOM. Off (dial 0) is an early return: nothing is stepped, `apply`-free.
import { createTrailRecord } from './trail.mjs';
import { ATTACH_BOX } from './assetAttach.js';

/** PROVISIONAL taste values (Choices for Matt, docs/staging/agent2-2743-trails-render.md). */
export const TRAIL_WIDTH_FRAC = 0.12; // head width as a fraction of the citizen's drawn size
export const TRAIL_MIN_WIDTH = 1.5; // scene px: a hairline never goes below this
export const TRAIL_ALPHA = 0.6; // the head's opacity, times the citizen's own alpha
/** A citizen has "moved" when it is further than this from where the stage last anchored it (scene px). */
export const TRAIL_MOVE_EPS = 0.5;

/** A creature's parts (`creature:i:halo:…`, `creature:i:rig:…`): not citizens of their own. */
const PART_KEY = /:(halo|rig):/;
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const sizeOf = (it) => (fin(it.scale) ? Math.abs(it.scale) : 0.5) * ATTACH_BOX;
const alphaOf = (it) => (fin(it.alpha) ? Math.max(0, Math.min(100, it.alpha)) / 100 : 1);

export function createTrailStage({ params } = {}) {
  const rec = createTrailRecord({ amount: 1, params });
  let pos = 0;
  let frameLast = null;
  let amount = 0;
  let beatMs = 500;
  /** id → [x, y]: where the stage last saw each keyed item (to tell a mover from a standing mark). */
  const seen = new Map();
  /** id → { color, w, a }: the last ink / head width / alpha of a citizen in the record (to draw a line whose citizen left). */
  const meta = new Map();
  const touched = new Set(); // layer ids observed this frame

  return {
    record: rec,
    get size() {
      return rec.size();
    },
    active: () => amount > 0 && rec.active(),

    /** Once per frame, before any layer: the loop clock, the dial and the governor's shed. */
    begin({ loopMs, beatMs: bm, amount: dial, shed } = {}) {
      amount = fin(dial) && dial > 0 ? Math.min(1, dial) : 0;
      if (!amount) return;
      if (fin(bm) && bm > 0) beatMs = bm;
      if (fin(loopMs)) {
        if (frameLast !== null && loopMs < frameLast) {
          rec.reset(); // the loop rewound: a take that restarted has no history
          seen.clear();
          meta.clear();
          pos = 0;
        } else if (frameLast !== null) {
          pos += (loopMs - frameLast) / beatMs;
        }
        frameLast = loopMs;
      }
      rec.setLingerBeats(rec.params.lingerBeats * amount);
      rec.advance(pos);
      // the governor's rung: shed = hold nothing (the whole piece, like the contact shadow); not shed = the build's budget
      rec.shedTo(shed === true ? 0 : Infinity);
      touched.clear();
    },

    /** The layer's shown items, after the lifecycle pose. Steps every keyed mover (and every citizen already in the record). */
    observe(layerId, items) {
      if (!amount || !Array.isArray(items)) return;
      touched.add(layerId);
      // a key that two items share is not an identity (a construct's pieces all read `construct`): not a citizen
      const dup = new Set();
      const once = new Set();
      for (const it of items) {
        if (!it || typeof it.key !== 'string') continue;
        if (once.has(it.key)) dup.add(it.key);
        once.add(it.key);
      }
      for (const it of items) {
        if (!it || typeof it.key !== 'string' || !fin(it.x) || !fin(it.y)) continue;
        // a creature is ONE line, from its body: its halo and rig pieces are parts of it, not citizens
        if (dup.has(it.key) || PART_KEY.test(it.key)) continue;
        const id = `${layerId}|${it.key}`;
        // `seen` is an ANCHOR, not last frame's position: a slow mover (a few px a beat at 60 fps is a tenth of a pixel a frame)
        // still crosses TRAIL_MOVE_EPS from where it was anchored, enters the record, and re-anchors there.
        const was = seen.get(id);
        if (!was) seen.set(id, [it.x, it.y]);
        const moved = was ? Math.hypot(it.x - was[0], it.y - was[1]) > TRAIL_MOVE_EPS : false;
        if (moved) seen.set(id, [it.x, it.y]);
        if (!moved && !rec.has(id)) continue;
        rec.step(id, it.x, it.y, it.sig); // TL4.3: `sig` (a uint32 signature hash) rides only on items that carry one
        meta.set(id, {
          color: typeof it.color === 'string' ? it.color : null,
          w: Math.max(TRAIL_MIN_WIDTH, TRAIL_WIDTH_FRAC * sizeOf(it)),
          a: alphaOf(it),
        });
      }
    },

    /** After the layer loop: a layer that is gone drops its `seen` rows; the record's own lines dissolve by themselves. */
    end() {
      for (const id of [...seen.keys()]) {
        const layer = id.slice(0, id.indexOf('|'));
        if (!touched.has(layer)) seen.delete(id);
      }
      for (const id of [...meta.keys()]) if (!rec.has(id)) meta.delete(id);
    },

    /**
     * The lines of one layer, head first: [{ key, color, w, a, pts: [{ x, y, alpha, width, brk }] }]. Width is in scene px
     * (the head's width × the taper); alpha already carries the dissolve AND the citizen's own alpha. [] when none.
     */
    lines(layerId) {
      if (!amount) return [];
      const out = [];
      const pre = `${layerId}|`;
      for (const id of rec.ids()) {
        if (!id.startsWith(pre)) continue;
        const m = meta.get(id);
        const pts = rec.read(id);
        if (pts.length < 2 || !m) continue;
        const sig = rec.signatureOf(id);
        out.push({
          key: id.slice(pre.length),
          ...(sig !== null ? { sig } : {}), // TL4.3: absent unless the citizen carries a signature
          color: m.color,
          pts: pts.map((p) => ({
            x: p.x,
            y: p.y,
            alpha: p.alpha * m.a * TRAIL_ALPHA,
            width: p.width * m.w,
            brk: p.brk,
          })),
        });
      }
      return out;
    },

    reset() {
      rec.reset();
      seen.clear();
      meta.clear();
      touched.clear();
      frameLast = null;
      pos = 0;
    },

    /** Null when nothing is held; else a plain-JSON copy (an OPTIONAL key of the resolver snapshot). */
    snapshotState() {
      const r = rec.snapshotState();
      if (!r) return null;
      return {
        pos,
        frameLast,
        rec: r,
        meta: [...meta].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([id, m]) => [id, m.color, m.w, m.a]),
      };
    },
    restoreState(s) {
      rec.reset();
      seen.clear();
      meta.clear();
      frameLast = null;
      pos = 0;
      if (!s || typeof s !== 'object') return;
      rec.restoreState(s.rec);
      pos = fin(s.pos) ? s.pos : 0;
      frameLast = fin(s.frameLast) ? s.frameLast : null;
      if (Array.isArray(s.meta)) {
        for (const r of s.meta) {
          if (Array.isArray(r) && typeof r[0] === 'string' && fin(r[2]) && fin(r[3])) {
            meta.set(r[0], { color: typeof r[1] === 'string' ? r[1] : null, w: r[2], a: r[3] });
          }
        }
      }
    },
  };
}
