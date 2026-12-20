// clockLive.js — #1458: the live driver of the musical clock. One call per resolved frame with the loop time and the
// BPM; it publishes clock:beat / clock:bar for each tick, stamps the envelope with the clock's musical time, and
// releases quantised emits (emitOn) on the tick they were waiting for.
//
// The bus carries decisions, not frames: there is no per-frame tick event. The renderer and the personas read the
// phase straight from now() every frame.
//
// Beat clock BC1 (#2813) — ONE musical clock: the live stage drives this module from the loop's frame clock record
// (gl/frameClock.mjs, observeFrameClock: the record's own ticks and restart), so the bus and the stage share one clock.
// While a take plays, the resolve tap does not run, so the bus publishes nothing (Matt, 2026-12-20: the bus stays
// silent in replay) — and when the take ends it resumes on the same clock, with no jump. observeClock (the bus's own
// clock) stays for the selfchecks and any caller without a loop.
import { createMusicalClock } from '../gl/musicalClock.mjs';
import { emit, Events, setStampProvider, releaseTick, clearPending, resetEnvelope } from './eventBus.js';

const clock = createMusicalClock();
let loopMs = 0;
let fromRecord = null; // BC1: the last frame-clock record's musical view, while the loop drives the bus

setStampProvider(() => ({ loopMs, ...stampOf(fromRecord || clock.now()) }));
const stampOf = (v) => ({ bar: v.bar, beat: v.beat, phase: +v.phase.toFixed(4), bpm: v.bpm });

/** The musical time right now: { pos, bar, beat, phase, bpm }. */
export function getMusicalTime() {
  return fromRecord ? { ...fromRecord } : clock.now();
}

/** The loop clock's current time in ms (what the bus stamps as meta.loopMs). */
export function getLoopMs() {
  return loopMs;
}

/** The bus side of one advance: the restart and the beat / bar ticks, published; the tick list returned. */
function publish(r) {
  if (r.restarted) {
    clearPending();
    resetEnvelope();
    // #2781: the same restart reaches the stateful drivers whose stamps the loop reads every frame (the QUEEN's
    // recast epoch, TASTE's steps). They cannot wait for the next downbeat to notice — a still captured right
    // after the restart would inherit their leftover phase — so the restart is published here, where the bus
    // drops what was waiting, and each driver resets its own state on it.
    emit(Events.CLOCK_RESTART, stampOf(r), { cause: 'clock' });
  } // a restarted scene starts a fresh take's sequence
  for (const t of r.ticks) {
    if (t.type === 'beat') {
      emit(Events.CLOCK_BEAT, { bar: t.bar, beat: t.beat, bpm: t.bpm }, { cause: 'clock' });
      releaseTick('beat');
    } else {
      emit(Events.CLOCK_BAR, { bar: t.bar, bpm: t.bpm }, { cause: 'clock' });
      releaseTick('bar');
    }
  }
  return r.ticks;
}

/** Drive the bus's own clock (selfchecks; a caller without a loop). Returns the tick list (the bus has been told). */
export function observeClock(loopTimeMs, bpm) {
  fromRecord = null;
  const r = clock.advance(loopTimeMs, bpm);
  if (Number.isFinite(loopTimeMs)) loopMs = loopTimeMs;
  return publish(r);
}

/**
 * Beat clock BC1 (#2813) — drive the bus from the loop's frame clock record (one musical clock): the record's musical
 * view becomes now(), its loop time the bus stamp, its ticks and restart are published. A missing or malformed record
 * (a frame from before BC1) publishes nothing.
 */
export function observeFrameClock(rec) {
  if (!rec || typeof rec !== 'object' || !Number.isFinite(rec.beatPos)) return [];
  fromRecord = { pos: rec.beatPos, bar: rec.bar, beat: rec.beat, phase: rec.phase, bpm: rec.bpm };
  if (Number.isFinite(rec.loopMs)) loopMs = rec.loopMs;
  return publish({
    ...fromRecord,
    ticks: Array.isArray(rec.ticks) ? rec.ticks : [],
    restarted: rec.restarted === true,
  });
}

/** Start over (tests; a take begins from a fresh clock). */
export function resetClock() {
  clock.reset();
  fromRecord = null;
  loopMs = 0;
  clearPending();
  resetEnvelope();
  emit(Events.CLOCK_RESTART, stampOf(clock.now()), { cause: 'clock' }); // #2781: a fresh clock is a restart
}
