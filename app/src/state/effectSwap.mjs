// effectSwap.mjs — #2707: CURATE may swap one effect for another it scores clearly higher (Matt's rulings of 2026-12-08, 12-09
// and 12-22). Part of the KINETIC curator pass (kineticSweep.mjs): the layout nudge is picked first and stays as it is.
//
//   at most one swap a tap, and at most one every 4 bars, however fast the taps come
//   only an effect already on the stage leaves, and one from the add menu takes its place: nothing is added or removed
//   never to INVERT, and an INVERT on the stage is left alone (only the artist puts it there)
//   an effect the artist placed or adjusted is theirs for 32 bars; so is one they brought back by undoing a swap, and one
//   they took off (or undid) does not come back in that time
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
 * score); `isTheirs(layerId, kind)` says which effects are the artist's, `isRefused(kind)` which they took off.
 * @returns {{ layers: object[], swap: { layerId: string, from: string, to: string } } | null}
 */
export function swapPass({ layers, layoutParams, scene, curator, isTheirs = () => false, isRefused = () => false }) {
  if (!curator?.weighsEffects || typeof curator.score !== 'function' || !Array.isArray(layers)) return null;
  const kinds = rollFxKinds(FX_MENU_KINDS).filter((k) => !isRefused(k));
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
  let refused = new Map(); // kind → bar
  let swaps = []; // the swaps of the last 32 bars, oldest first: { layerId, from, to, bar }
  const key = (layerId, kind) => `${layerId} ${kind}`;
  const has = (layers, id, kind) => !!layers?.find((l) => l?.id === id)?.effects?.some((e) => e?.kind === kind);
  return {
    /** The artist placed or adjusted this effect. */
    hand(layerId, kind, bar) {
      theirs.set(key(layerId, kind), bar);
      refused.delete(kind);
    },
    /** The artist took this effect off. */
    off(kind, bar) {
      refused.set(kind, bar);
    },
    /**
     * An undo took the stack from `before` to `after`. Undoing a swap is the artist's word on both effects. When the dead-frame
     * guard did it, it is nobody's word: the swap is spent, so the pass it deals again leaves the effects alone.
     */
    undid(before, after, bar, byMachine = false) {
      if (byMachine) return;
      const came = (id, kind) => has(after, id, kind) && !has(before, id, kind);
      const went = (id, kind) => has(before, id, kind) && !has(after, id, kind);
      // one they took off and brought back is theirs again
      for (const l of after)
        for (const e of l?.effects || [])
          if (refused.has(e?.kind) && came(l.id, e.kind)) theirs.set(key(l.id, e.kind), bar);
      for (const { layerId, from, to } of swaps) {
        if (!came(layerId, from) || !went(layerId, to)) continue;
        theirs.set(key(layerId, from), bar);
        refused.set(to, bar);
      }
    },
    swapped(swap, bar) {
      swaps = [...swaps.filter((s) => bar - s.bar < SWAP_HANDS_OFF_BARS), { ...swap, bar }];
    },
    /** Read before a pass: may a swap land now, and which effects are off limits. */
    read(bar) {
      for (const words of [theirs, refused])
        for (const [k, at] of words) {
          if (bar < at) words.set(k, bar);
          else if (bar - at >= SWAP_HANDS_OFF_BARS) words.delete(k);
        }
      swaps = swaps.map((s) => (bar < s.bar ? { ...s, bar } : s));
      const last = swaps[swaps.length - 1];
      return {
        open: !last || bar - last.bar >= SWAP_EVERY_BARS,
        isTheirs: (layerId, kind) => theirs.has(key(layerId, kind)),
        isRefused: (kind) => refused.has(kind),
      };
    },
    reset() {
      theirs = new Map();
      refused = new Map();
      swaps = [];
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
