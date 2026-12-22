// switchEase.mjs — the scene's own switches come on and leave smoothly: the light, and FILM (Matt, 2026-12-22: "everything
// should come on very organically and smooth by default"). Layers, effects, blend modes and solo have gl/layerEase.mjs.
//
// THE LIGHT rises from no light: at 0 every mark is lit by plain white from all sides, which is the unlit picture exactly.
// Its dials and its place glide; a change of colour runs through the colours between.
// FILM is two ways to work out the same picture, with nothing between them. So the last picture of the old way stays on
// the glass and melts into the new one (gl/renderer.mjs holdPresented / present).
//
// At rest the store's own light is returned, the same object, and nothing is held.
import { sanitizeLight } from '../data/light.js';
import { DIAL_SPEED, EASE_SEC } from './layerEase.mjs';

/** The FILM melt, seconds: the old picture stands still while it goes, so it goes quicker than an effect. */
export const FILM_SEC = 0.45;
const DIALS = ['x', 'y', 'height', 'intensity', 'ambient', 'bevel', 'spec', 'pool'];
/** The dials that are lengths on the stage: they are home within a tenth of a unit, the others within a thousandth. */
const LENGTHS = new Set(['x', 'y', 'height']);

const clamp01 = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x);
const smooth = (x) => {
  const u = clamp01(x);
  return u * u * (3 - 2 * u);
};

/** One per loop. view() is what to draw now; advance(dt) moves time, only for a frame that was shown. */
export function createSwitchEase() {
  let seen; // the store's light last looked at; undefined = never
  let light = null; // the last light there was, kept while it goes out
  let u = 0; // 0 = out, 1 = on
  let dials = null; // name → { x, v, to }
  let colour = null; // { from: [[slot, share], ...], u } while the slot changes: from what was showing, however many colours that was
  let film; // the last FILM asked for
  let melt = 0; // 1 → 0 while the old picture goes

  const dialMoves = (d) => d.x !== d.to || d.v !== 0;
  const lightMoves = () =>
    u !== (seen ? 1 : 0) || !!colour || (u > 0 && !!dials && Object.values(dials).some(dialMoves));

  const melting = () => (colour ? { from: colour.from, mix: smooth(colour.u) } : null);
  /** What shows now as shares of the palette's slots, so a change of mind starts from there and nothing is ever dropped. */
  const showing = () => {
    if (!colour) return [[light.slot, 1]];
    const mix = smooth(colour.u);
    const shares = new Map(colour.from.map(([s, w]) => [s, w * (1 - mix)]));
    shares.set(light.slot, (shares.get(light.slot) || 0) + mix);
    return [...shares];
  };

  const look = (raw, whole) => {
    const next = sanitizeLight(raw);
    const cold = whole || seen === undefined;
    seen = raw || null;
    if (cold) u = next ? 1 : 0;
    if (!next) {
      if (cold) dials = colour = null;
      return;
    }
    if (cold || u === 0 || !dials) {
      dials = Object.fromEntries(DIALS.map((k) => [k, { x: next[k], v: 0, to: next[k] }]));
      colour = null;
    } else {
      for (const k of DIALS) dials[k].to = next[k];
      if (light && next.slot !== light.slot) colour = { from: showing(), u: 0 };
    }
    light = next;
  };

  return {
    /** The light to draw. `whole`: a played take, a still or a paused change shows it as it is. */
    light(raw, whole = false) {
      if ((raw || null) !== (seen ?? null) || seen === undefined || (whole && lightMoves())) look(raw, whole);
      if (!lightMoves()) return raw;
      if (!dials || u === 0) return raw && u === 0 ? { ...light, intensity: 0, ambient: 1, pool: 0, rise: 0 } : null;
      const k = smooth(u);
      const l = { ...light };
      for (const d of DIALS) l[d] = dials[d].x;
      l.intensity *= k;
      l.ambient = 1 + (l.ambient - 1) * k;
      l.pool *= k;
      if (u < 1) l.rise = k;
      if (colour) l.slotFrom = melting();
      return l;
    },
    /** FILM as asked for. True once, on the frame it changes: hold the picture on the glass before this one is drawn. */
    filmTurned(on, whole = false) {
      const turned = film !== undefined && film !== !!on && !whole;
      film = !!on;
      if (turned) melt = 1;
      else if (whole) melt = 0;
      return turned;
    },
    /** How much of the held picture still shows, 0..1. It gives way at once: a still picture that lingers reads as a stall. */
    held: () => melt ** 1.5,
    knows: (raw) => seen !== undefined && (raw || null) === seen,
    advance(dt) {
      if (!(dt > 0)) return;
      const h = Math.min(0.1, dt);
      melt = Math.max(0, melt - h / FILM_SEC);
      if (!lightMoves()) return;
      u = seen ? Math.min(1, u + h / EASE_SEC) : Math.max(0, u - h / EASE_SEC);
      if (colour && (colour.u += h / EASE_SEC) >= 1) colour = null;
      const e = Math.exp(-DIAL_SPEED * h);
      for (const k of DIALS) {
        const d = dials?.[k];
        if (!d || !dialMoves(d)) continue;
        const a = d.x - d.to;
        const b = d.v + DIAL_SPEED * a;
        d.x = d.to + (a + b * h) * e;
        d.v = (d.v - DIAL_SPEED * b * h) * e;
        const rest = LENGTHS.has(k) ? 0.1 : 1e-3;
        if (Math.abs(d.x - d.to) < rest && Math.abs(d.v) < rest * DIAL_SPEED) {
          d.x = d.to;
          d.v = 0;
        }
      }
    },
  };
}
