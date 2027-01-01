// usePhraseLoop — phrase clock (#3082: ONE COUNT). Arms the origin seed on
// enable; ticks METRO and EUCLID off the frame clock's recorded beat/bar ticks
// (gl/frameClock.mjs -> composition/clockLive.js -> Events.CLOCK_BEAT), so
// "next phrase" in band law and "next bar" in CHOREO are the same line even
// when tempo glides under tempo authority. AUDIO-clock ticks ride the beat
// arbiter (`app/src/state/beatArbiter.js`) as before — one attack, one ordered
// spike, no re-render race.
import { useEffect, useRef } from 'react';
import { useStore } from '../state/store.js';
import { euclidHit } from '../state/euclid.js';
import { createPhraseFrameCursor } from '../state/phraseTick.js';
import { on, Events } from '../composition/eventBus.js';

/**
 * #458 — METRO must respect the same freeze gates the other two auto-
 * triggers already do: TIME evolve (App.jsx) holds on slowRender ||
 * batchPaused, and AUDIO beats (beatArbiter.js's routeBeat) computes the
 * identical `!slowRender && !batchPaused`. METRO was the one auto-trigger
 * with no gate at all — phrase boundaries (and the evolve they can fire)
 * kept advancing through a watchdog freeze or a batch export, re-rolling
 * the seed mid-stall / mid-capture while the other two correctly held.
 * Pulled out as a pure function (mirrors routeBeat's own shape) so it's
 * unit-testable without a React renderer.
 */
export function metroTickGated(state) {
  return !state.slowRender && !state.batchPaused;
}

export function usePhraseLoop() {
  const phraseEnabled = useStore((s) => s.phraseEnabled);
  const phraseLength = useStore((s) => s.phraseLength);
  const phraseMode = useStore((s) => s.phraseMode);
  const phraseClock = useStore((s) => s.phraseClock || 'audio');
  const euclidBeats = useStore((s) => s.euclidBeats);
  const euclidSteps = useStore((s) => s.euclidSteps);
  const euclidRotate = useStore((s) => s.euclidRotate);
  const slowRender = useStore((s) => s.slowRender);
  const batchPaused = useStore((s) => s.batchPaused);

  const armedRef = useRef(false);

  useEffect(() => {
    if (phraseEnabled && !armedRef.current) {
      const seed = useStore.getState().seed;
      useStore.getState().armPhrase(seed);
      armedRef.current = true;
    }
    if (!phraseEnabled) armedRef.current = false;
  }, [phraseEnabled]);

  useEffect(() => {
    if (!phraseEnabled || phraseClock !== 'metro' || !metroTickGated({ slowRender, batchPaused })) return undefined;
    // #3082 (ONE COUNT): advance off the frame clock's beat/bar record published
    // by clockLive.js, never a second rAF interval counter.
    const cursor = createPhraseFrameCursor();
    const offBeat = on(Events.CLOCK_BEAT, (tick) => {
      const st = useStore.getState();
      if (!metroTickGated(st)) return;
      const step = cursor.consume(tick);
      if (!step) return;
      st.tickPhraseBeat({ ...tick, lastAbsBeat: step.lastAbsBeat });
    });
    const offRestart = on(Events.CLOCK_RESTART, () => cursor.onRestart());
    return () => {
      offBeat();
      offRestart();
    };
  }, [phraseEnabled, phraseClock, phraseLength, phraseMode, slowRender, batchPaused]);

  // #589 / #3082 — EUCLID rides the same frame-clock beats and freeze gates as
  // METRO, advancing the phrase on HIT steps only: the step counter moves every
  // frame-clock beat, the bar only moves on an `x`.
  //
  // The counter resets with this effect (and on CLOCK_RESTART), so changing
  // clock source or pattern restarts the figure at step 0 on the downbeat.
  useEffect(() => {
    if (!phraseEnabled || phraseClock !== 'euclid' || !metroTickGated({ slowRender, batchPaused })) return undefined;
    const cursor = createPhraseFrameCursor();
    let step = 0;
    const offBeat = on(Events.CLOCK_BEAT, (tick) => {
      const st = useStore.getState();
      if (!metroTickGated(st)) return;
      if (!cursor.consume(tick)) return;
      const hit = euclidHit(step, euclidBeats, euclidSteps, euclidRotate);
      step += 1;
      if (hit) st.tickPhraseBeat();
    });
    const offRestart = on(Events.CLOCK_RESTART, () => {
      cursor.onRestart();
      step = 0;
    });
    return () => {
      offBeat();
      offRestart();
    };
  }, [
    phraseEnabled,
    phraseClock,
    phraseLength,
    phraseMode,
    euclidBeats,
    euclidSteps,
    euclidRotate,
    slowRender,
    batchPaused,
  ]);
}
