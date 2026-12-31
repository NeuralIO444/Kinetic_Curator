// Pure phrase clock (#3082: ONE COUNT — frame clock fold).
// UI arms; these functions advance beat / wrap.
// - tickPhraseBeat(state, hooks): step-based advance for AUDIO mic attacks
//   (beatArbiter.js), EUCLID hits, and replay of takes recorded under the metro.
// - tickPhraseFromFrameClock(state, tick, hooks): bar/beat-indexed advance off
//   the frame clock's recorded record (gl/frameClock.mjs -> clockLive.js), so
//   "next phrase" in band law and "next bar" in CHOREO are the same line.
import { BEATS_PER_BAR } from '../gl/musicalClock.mjs';

function wrapPhrase(state, hooks, nextBeat = 0) {
  const origin = state.phraseOriginSeed != null ? state.phraseOriginSeed : state.seed;
  const updates = {
    phraseBeat: nextBeat,
    phraseWrapGen: (state.phraseWrapGen || 0) + 1,
    phraseDidWrap: true,
  };

  if (state.phraseMode === 'cycle-seed') {
    updates.seed = (origin + 1) >>> 0;
    updates.phraseOriginSeed = updates.seed;
    return updates;
  }

  if (state.phraseMode === 'step-ca') {
    const step = hooks.stepGrid;
    const create = hooks.createGrid;
    if (typeof step === 'function') {
      updates.caGrid = state.caGrid
        ? step(state.caGrid)
        : typeof create === 'function'
          ? create(40, 28, origin)
          : state.caGrid;
    }
    updates.seed = origin;
    return updates;
  }

  updates.seed = origin;
  return updates;
}

export function tickPhraseBeat(state, hooks = {}) {
  if (!state.phraseEnabled) return {};
  const length = Math.max(2, state.phraseLength || 8);
  const nextBeat = (state.phraseBeat || 0) + 1;
  if (nextBeat < length) return { phraseBeat: nextBeat };
  return wrapPhrase(state, hooks, 0);
}

/** Whole-beat index of a frame clock beat/bar record, or null if malformed. */
export function frameBeatIndex(tick, beatsPerBar = BEATS_PER_BAR) {
  if (!tick || typeof tick !== 'object') return null;
  if (Number.isInteger(tick.bar) && Number.isInteger(tick.beat)) {
    return tick.bar * beatsPerBar + tick.beat;
  }
  if (Number.isFinite(tick.pos)) return Math.floor(tick.pos);
  return null;
}

/**
 * Advance the phrase clock from the frame clock's recorded bar/beat (#3082).
 * Phrase boundaries land on the exact multiples of phraseLength in the frame
 * clock's beat count, staying locked to CHOREO's bars through any tempo glide.
 */
export function tickPhraseFromFrameClock(state, tick, hooks = {}) {
  if (!state.phraseEnabled) return {};
  const length = Math.max(2, state.phraseLength || 8);
  const absBeat = frameBeatIndex(tick, hooks.beatsPerBar ?? BEATS_PER_BAR);
  if (absBeat === null) return {};
  const lastAbs = Number.isInteger(hooks.lastAbsBeat) ? hooks.lastAbsBeat : null;
  if (lastAbs !== null && absBeat === lastAbs) return {};
  const nextBeat = ((absBeat % length) + length) % length;
  if (lastAbs !== null && absBeat < lastAbs) {
    // Clock jumped backwards (e.g., restart without reset): re-anchor without firing a wrap.
    return { phraseBeat: nextBeat };
  }
  const wrapped =
    lastAbs !== null ? Math.floor(absBeat / length) > Math.floor(lastAbs / length) : absBeat > 0 && nextBeat === 0;
  if (wrapped) return wrapPhrase(state, hooks, nextBeat);
  return { phraseBeat: nextBeat };
}

/**
 * Pure cursor tracking the last frame-clock beat index seen by the phrase loop.
 * Ignores duplicate beat ticks and re-anchors cleanly on CLOCK_RESTART.
 */
export function createPhraseFrameCursor({ beatsPerBar = BEATS_PER_BAR } = {}) {
  let lastAbsBeat = null;
  return {
    consume(tick) {
      const absBeat = frameBeatIndex(tick, beatsPerBar);
      if (absBeat === null) return null;
      if (lastAbsBeat !== null && absBeat === lastAbsBeat) return null;
      const prev = lastAbsBeat;
      lastAbsBeat = absBeat;
      return { absBeat, lastAbsBeat: prev };
    },
    onRestart() {
      lastAbsBeat = null;
    },
    last: () => lastAbsBeat,
  };
}
