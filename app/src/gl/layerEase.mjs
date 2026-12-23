// layerEase.mjs — layers and effects come on and leave smoothly (Matt, 2026-12-22: "From effects, glows. Etc. everything
// should come on very organically and smooth by default").
//
// The loop draws an eased view of the store's layers: a layer that is shown, hidden, added or taken away fades; an effect
// that is added or dropped fades in its place in the chain; a dial that jumps travels. The document always holds what was
// chosen. The view goes into the resolver's input, so a take records what was drawn, and a take is played as it is.
//
// THE HAND AND THE BEAT WIN. Nothing waits: a change starts on the next frame, a dial follows a drag closely, and a tap
// back turns the fade around where it stands. A blend mode melts into the next one, and the grey of a MATH solo comes up. The beat drives effects after this, on the frame's own envelope.
//
// At rest the store's own list is returned, the same object: no work, and the frame is what it was.
import { FX_EFFECT_DEFS } from '../fx/fxFilters.js';
import { MATH_EFFECT_DEFS } from '../fx/mathFilters.js';

/** How long a layer or an effect takes to come on or leave, seconds. */
export const EASE_SEC = 0.7;
/** How quickly a dial follows (radians a second, critically damped): there in about half a second, no overshoot. */
export const DIAL_SPEED = 12;
/** Effects that move the picture grow from no movement: cross-fading them would show it twice. */
export const GROWS = Object.freeze({
  rgbSplit: ['dx'],
  displace: ['scale', 'warp'],
  slice: ['range'],
  tear: ['amount'],
  feedbackWarp: ['amount'],
});
/** Dials that count things or name a pattern: they have no half-way. */
const STEPS = new Set(['seed', 'slices', 'bands', 'cell', 'levels', 'steps']);
/** Dials that go round: they take the short way. */
const ROUND = new Set(['hue', 'degrees']);
const REST = 1e-3;

const smooth = (u) => u * u * (3 - 2 * u);
const round180 = (v) => (v >= -180 && v <= 180 ? v : ((((v + 180) % 360) + 360) % 360) - 180);
const opacityOf = (l) => (Number.isFinite(Number(l.layerOpacity ?? 1)) ? Number(l.layerOpacity ?? 1) : 1);
const isAdjust = (l) => l.type === 'fx' || l.type === 'math';
const isContent = (l) => !isAdjust(l) && l.type !== 'pattern';
const defOf = (kind) => FX_EFFECT_DEFS[kind] || MATH_EFFECT_DEFS[kind] || null;

/** The items of `next`, with those of `prev` that are gone left in their old place. */
function withGone(prev, next, keyOf) {
  const have = new Set(next.map(keyOf));
  const out = [...next];
  for (let i = 0; i < prev.length; i++) {
    if (have.has(keyOf(prev[i]))) continue;
    const before = i > 0 ? out.findIndex((x) => keyOf(x) === keyOf(prev[i - 1])) : -1;
    out.splice(before + 1, 0, prev[i]);
    have.add(keyOf(prev[i]));
  }
  return out;
}

/** One per loop. view(layers) is what to draw now; advance(dt) moves time, only for a frame that was shown. */
export function createLayerEase() {
  let seen = null; // the store's list last looked at
  let solo = null; // the MATH track that is soloed
  let rows = []; // { id, layer, u, to, op, fx: [{ key, e, u, to, dials: Map }] }, in drawing order
  let moving = false;
  let drawn = null; // the view for this moment; rebuilt after a change or an advance

  const dial = (target) => ({ x: target, v: 0, to: target });
  const effectRows = (layer, before, fresh, sec) => {
    if (!isAdjust(layer) || !Array.isArray(layer.effects)) return [];
    const count = {};
    const now = layer.effects
      .filter((e) => e && typeof e.kind === 'string')
      .map((e) => ({ key: `${e.kind}#${(count[e.kind] = (count[e.kind] || 0) + 1)}`, e }));
    const old = new Map(before.map((r) => [r.key, r]));
    const next = now.map(({ key, e }) => {
      const r = old.get(key) || { key, u: fresh ? 1 : 0, dials: new Map(), sec };
      r.e = e;
      if (r.to !== 1) r.sec = sec;
      r.to = 1;
      for (const k of Object.keys(defOf(e.kind)?.params || {})) {
        const v = Number(e.params?.[k]);
        if (!Number.isFinite(v) || STEPS.has(k)) continue;
        const d = r.dials.get(k);
        if (d && r.u > 0) {
          if (ROUND.has(k)) d.x += 360 * Math.round((v - d.x) / 360);
          d.to = v;
        } else r.dials.set(k, dial(v));
      }
      return r;
    });
    const all = withGone(before, next, (r) => r.key);
    for (const r of all) {
      if (next.includes(r)) continue;
      if (r.to !== 0) r.sec = sec;
      r.to = 0;
    }
    return all;
  };

  const look = (layers, sec = EASE_SEC) => {
    const first = seen === null;
    seen = layers;
    const old = new Map(rows.map((r) => [r.id, r]));
    const ids = new Set(layers.map((l) => l.id));
    // a new Look deals new layers: its effect track takes over from the one that left, so what they share just travels
    const leaving = rows.filter((r) => isAdjust(r.layer) && !ids.has(r.id));
    // with the whole cast changed there is nothing to fade against: the marks have their own way of arriving
    const castStays = rows.some((r) => isContent(r.layer) && r.to > 0 && ids.has(r.id));
    const next = layers.map((layer) => {
      let r = old.get(layer.id);
      if (!r && isAdjust(layer)) {
        const i = leaving.findIndex((x) => x.layer.type === layer.type);
        if (i >= 0) {
          r = leaving.splice(i, 1)[0];
          r.id = layer.id;
        }
      }
      const shown = layer.visible !== false;
      const whole = first || (!r && isContent(layer) && !castStays);
      if (!r) r = { id: layer.id, u: whole && shown ? 1 : 0, op: dial(opacityOf(layer)), fx: [] };
      const fresh = !r.layer; // a new track fades in whole: its effects are not faded a second time
      r.layer = layer;
      r.to = shown ? 1 : 0;
      r.op.to = opacityOf(layer);
      if (r.u === 0) r.op = dial(r.op.to);
      r.fx = effectRows(layer, r.fx, fresh, sec);
      // the blend mode: from the one it was. Tapped back half way, the same melt runs the other way.
      const mode = layer.layerBlendMode || 'normal';
      // A third one waits for the melt under way, which hurries.
      const b = r.blend;
      if (fresh || r.u === 0) r.blend = { from: mode, to: mode, u: 1, next: null };
      else if (b.u < 1 && mode !== b.from && mode !== b.to) b.next = mode;
      else if (b.to !== mode) r.blend = { from: b.to, to: mode, u: b.u < 1 ? 1 - b.u : 0, next: null };
      else b.next = null;
      const alone = layer.type === 'math' && layer.id === solo ? 1 : 0;
      if (fresh && first) r.solo = alone;
      r.solo ??= 0;
      r.soloTo = alone;
      return r;
    });
    // marks that were deleted go at once: the resolver no longer knows them
    const stay = rows.filter((r) => next.includes(r) || !isContent(r.layer));
    rows = withGone(stay, next, (r) => r.id);
    for (const r of rows) if (!next.includes(r)) r.to = r.soloTo = 0;
    moving = rows.some(rowMoves);
    drawn = null;
  };

  const dialMoves = (d) => d.x !== d.to || d.v !== 0;
  const rowMoves = (r) =>
    r.u !== r.to ||
    r.blend.u < 1 ||
    r.solo !== r.soloTo ||
    dialMoves(r.op) ||
    r.fx.some((f) => f.u !== f.to || [...f.dials.values()].some(dialMoves));

  const drawEffect = (f, layerIn) => {
    const u = smooth(f.u) * layerIn;
    const params = { ...(f.e.params || {}) };
    for (const [k, d] of f.dials) params[k] = ROUND.has(k) ? round180(d.x) : d.x;
    const grows = GROWS[f.e.kind];
    if (u >= 1) return { ...f.e, params };
    if (!grows) return { ...f.e, params, wet: u };
    for (const k of grows) if (Number.isFinite(Number(params[k]))) params[k] *= u;
    return { ...f.e, params };
  };
  const draw = () => {
    const out = [];
    for (const r of rows) {
      if (r.to === 0 && r.u === 0) {
        if (r.layer.visible === false && seen.includes(r.layer)) out.push(r.layer);
        continue;
      }
      if (!rowMoves(r)) {
        out.push(r.layer);
        continue;
      }
      const u = smooth(r.u);
      const l = { ...r.layer, visible: true };
      if (isAdjust(r.layer)) {
        l.layerOpacity = r.op.x;
        l.effects = r.fx.filter((f) => f.u > 0 || f.to > 0).map((f) => drawEffect(f, u));
        if (r.solo !== r.soloTo) l.soloMix = smooth(r.solo);
      } else {
        l.layerOpacity = r.op.x * u;
        if (r.blend.u < 1) {
          l.layerBlendMode = r.blend.to;
          l.blendFrom = { mode: r.blend.from, mix: smooth(r.blend.u) };
        }
      }
      out.push(l);
    }
    return out;
  };

  const step = (d, dt) => {
    // the exact critically damped step: stable at any frame time, no substeps
    const a = d.x - d.to;
    const b = d.v + DIAL_SPEED * a;
    const e = Math.exp(-DIAL_SPEED * dt);
    d.x = d.to + (a + b * dt) * e;
    d.v = (d.v - DIAL_SPEED * b * dt) * e;
    if (Math.abs(d.x - d.to) < REST && Math.abs(d.v) < REST * DIAL_SPEED) {
      d.x = d.to;
      d.v = 0;
    }
  };
  const toward = (r, dt) => {
    const by = dt / (r.sec ?? EASE_SEC);
    r.u = r.to > r.u ? Math.min(r.to, r.u + by) : Math.max(r.to, r.u - by);
  };

  return {
    /** What to draw. `whole`: a played take, a still, or a paused stage after a change shows the layers as they are.
     *  `sec`: how long the effects this change brings and sends off take (a CURATE swap crosses in one beat). */
    view(layers, whole = false, soloId = null, sec = EASE_SEC) {
      if (!Array.isArray(layers) || layers.includes(null) || layers.includes(undefined)) return layers;
      const same = layers === seen && soloId === solo;
      solo = soloId;
      if (whole) {
        if (!same || moving) {
          seen = null;
          rows = [];
          look(layers);
        }
        return layers;
      }
      if (!same) look(layers, sec);
      if (!moving) return layers;
      return (drawn ??= draw());
    },
    /** Is this the list last drawn? A paused stage keeps a half-done fade until the list changes. */
    knows: (layers) => layers === seen,
    /** Is what the stage draws exactly this list? */
    atRest: (layers) => layers === seen && !moving,
    advance(dt) {
      if (!moving || !(dt > 0)) return;
      const h = Math.min(0.1, dt);
      for (const r of rows) {
        toward(r, h);
        step(r.op, h);
        r.blend.u = Math.min(1, r.blend.u + ((r.blend.next ? 2 : 1) * h) / EASE_SEC);
        if (r.blend.u === 1 && r.blend.next) r.blend = { from: r.blend.to, to: r.blend.next, u: 0, next: null };
        r.solo = r.soloTo > r.solo ? Math.min(1, r.solo + h / EASE_SEC) : Math.max(r.soloTo, r.solo - h / EASE_SEC);
        for (const f of r.fx) {
          toward(f, h);
          for (const d of f.dials.values()) step(d, h);
        }
        r.fx = r.fx.filter((f) => f.to > 0 || f.u > 0);
      }
      rows = rows.filter((r) => r.to > 0 || r.u > 0 || seen.includes(r.layer));
      moving = rows.some(rowMoves);
      drawn = null;
    },
  };
}
