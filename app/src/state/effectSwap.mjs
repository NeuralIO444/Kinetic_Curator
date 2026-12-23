// effectSwap.mjs — #2707: CURATE may swap one effect for another it scores clearly higher (Matt's rulings of 2026-12-08, 12-09
// and 12-22). Part of the KINETIC curator pass (kineticSweep.mjs): the layout nudge is picked first and stays as it is.
//
//   at most one swap a tap, and at most one every 4 bars, however fast the taps come
//   only an effect already on the stage leaves, and one from the add menu takes its place: nothing is added or removed
//   never to INVERT, and an INVERT on the stage is left alone (only the artist puts it there)
//   an effect the artist placed or adjusted is theirs for 32 bars; so is one they brought back by undoing a swap
//   only when it is clearly better: a near tie leaves the stage as it is
//
// It needs a taste that has learned effects. With no taste file, or one that gives effects no weight, it is asleep and a tap
// is what it always was. A take records the stack that was drawn, so a replay never scores again.
//
// swapPass is pure. createSwapLedger holds the two clocks (whose effect, when the last swap was); the store has one, and it
// is never saved: the bars it counts are this session's.
import { FX_EFFECT_DEFS, FX_MENU_KINDS, bloomBeforeHalo, fxEffectInsertIndex, isFxLayer } from '../fx/fxFilters.js';
import { ROLL_EXCLUDED_FX, rollFxKinds, rollFxParams } from '../fx/rollSafety.js';

/** How much better a swap must score, in log-odds of a keep: a quarter turns an even chance into 56 in 100. */
export const SWAP_MARGIN = 0.25;
export const SWAP_EVERY_BARS = 4;
export const SWAP_HANDS_OFF_BARS = 32;

/** The stack with one effect in another's place: safe settings, in its own slot of the rack, bloom before halo. */
export function withSwap(layers, { layerId, from, to }) {
  return layers.map((l) => {
    if (l.id !== layerId || !isFxLayer(l)) return l;
    const effects = (l.effects || []).filter((e) => e?.kind !== from);
    effects.splice(fxEffectInsertIndex(to, effects), 0, { kind: to, params: rollFxParams(to) });
    return { ...l, effects: bloomBeforeHalo(effects) };
  });
}

/**
 * The swap this taste wants, or null. `curator` must weigh effects (curator/tasteHead.js makeMlxCurator: weighsEffects and
 * score); `isTheirs(layerId, kind)` says which effects are the artist's.
 * @returns {{ layers: object[], swap: { layerId: string, from: string, to: string } } | null}
 */
export function swapPass({ layers, layoutParams, scene, curator, isTheirs = () => false }) {
  if (!curator?.weighsEffects || typeof curator.score !== 'function' || !Array.isArray(layers)) return null;
  const kinds = rollFxKinds(FX_MENU_KINDS);
  const score = (stack) => curator.score(layoutParams, { ...scene, layers: stack });
  // the numbers read an effect as there or not, on any track: one already standing elsewhere is no news
  const standing = new Set(
    layers.filter((l) => l && isFxLayer(l)).flatMap((l) => (l.effects || []).map((e) => e?.kind)),
  );
  let best = null;
  let bar = score(layers) + SWAP_MARGIN;
  if (!Number.isFinite(bar)) return null;
  for (const l of layers) {
    if (!l || !isFxLayer(l) || l.visible === false) continue;
    for (const e of l.effects || []) {
      if (!e || !FX_EFFECT_DEFS[e.kind] || ROLL_EXCLUDED_FX.includes(e.kind) || isTheirs(l.id, e.kind)) continue;
      for (const to of kinds) {
        if (standing.has(to)) continue;
        const swap = { layerId: l.id, from: e.kind, to };
        const next = withSwap(layers, swap);
        const s = score(next);
        // the first must clear the margin, the next must beat the best so far
        if (best ? s > bar : s >= bar) {
          bar = s;
          best = { layers: next, swap };
        }
      }
    }
  }
  return best;
}

/** Whose effect is it, and when was the last swap. `bar` is the musical clock's; a restarted clock starts the count again. */
export function createSwapLedger() {
  let theirs = new Map(); // `layer kind` → bar
  let last = null; // { layerId, from, to, bar }
  const key = (layerId, kind) => `${layerId} ${kind}`;
  const has = (layers, id, kind) => !!layers?.find((l) => l?.id === id)?.effects?.some((e) => e?.kind === kind);
  return {
    /** The artist placed or adjusted this effect. */
    hand(layerId, kind, bar) {
      theirs.set(key(layerId, kind), bar);
    },
    swapped(swap, bar) {
      last = { ...swap, bar, undone: false };
    },
    /** Read before a pass: may a swap land now, and which effects are off limits. */
    read(layers, bar) {
      // the old one is back and the new one is gone: they undid it, which is their word on it
      if (last && !last.undone && has(layers, last.layerId, last.from) && !has(layers, last.layerId, last.to)) {
        last.undone = true;
        theirs.set(key(last.layerId, last.from), bar);
      }
      for (const [k, at] of theirs) {
        if (bar < at) theirs.set(k, bar);
        else if (bar - at >= SWAP_HANDS_OFF_BARS) theirs.delete(k);
      }
      if (last && bar < last.bar) last.bar = bar;
      return {
        open: !last || bar - last.bar >= SWAP_EVERY_BARS,
        isTheirs: (layerId, kind) => theirs.has(key(layerId, kind)),
      };
    },
    reset() {
      theirs = new Map();
      last = null;
    },
  };
}

// A swap crosses over in one beat, not in the time an effect that is added takes. The stack it landed in carries that.
const crossings = new WeakMap(); // layers → seconds
/** The swap landed as this stack at `bpm`. */
export function crossInOneBeat(layers, bpm) {
  crossings.set(layers, 60 / (bpm > 0 ? bpm : 120));
}
/** How long the change to this stack takes, seconds, or undefined: the usual. */
export const crossSeconds = (layers) => (layers && typeof layers === 'object' ? crossings.get(layers) : undefined);

/** The store's own ledger. */
export const swapLedger = createSwapLedger();

/** "swapped tear for bloom", or '' when the last tap swapped nothing or it has been undone since. */
export function swapWords(nudge, layers) {
  const s = nudge?.swap;
  if (!s) return '';
  const there = layers?.find((l) => l?.id === s.layerId)?.effects?.some((e) => e?.kind === s.to);
  const name = (k) => (FX_EFFECT_DEFS[k]?.label || k).toLowerCase();
  return there ? `swapped ${name(s.from)} for ${name(s.to)}` : '';
}
