// frameClock.mjs — Beat clock BC1 (#2813, spec docs/design/beat-clock-spec.md §3.1): the ONE frame clock.
//
// Extracted from gl/liveLoop.mjs (the first one-writer split, Matt's grant 2026-12-20). The loop ticks it once per
// built frame, before the resolve; its record rides the resolver input (so a take carries it) and is the single musical
// clock: composition/clockLive.js reads the record instead of owning a clock (it publishes the record's beat and bar
// ticks on the bus), and the contract's kineme time and phrase position read the same record.
//
//   { law, loopMs, loopSec, beatPos, bar, beat, phase, bpm, rateStep, motionBeats, kinemeTime, ticks, restarted }
//
// Law v0 (the only law until BC2 #2814): every value is today's, computed exactly as the loop computed it —
// `kinemeTime` is the anchored kinemeRate clock (data/kinemes.js createKinemeClock), the musical fields are the
// integrated BEAT clock (gl/musicalClock.mjs), `motionBeats` is null (BC2 fills it). `driverSec` stays the resolver's
// own (it is resolver state a take replays; BC2 moves it). Pure: no clock of its own, no Date.now — the loop hands it
// the frame's loop time.
import { createKinemeClock } from '../data/kinemes.js';
import { createMusicalClock } from './musicalClock.mjs';
import { LIVE_CLOCK_LAW, isClockLawVersion } from '../engine/clockLaw.mjs';

export {
  CLOCK_LAW_VERSION,
  CLOCK_LAW_VERSIONS,
  LIVE_CLOCK_LAW,
  isClockLawVersion,
  clockLawStamp,
  checkClockLawStamp,
} from '../engine/clockLaw.mjs';

/** One frame clock: tick it once per built frame with the frame's loop time, BEAT and effective kinemeRate. */
export function createFrameClock({ law = LIVE_CLOCK_LAW } = {}) {
  if (!isClockLawVersion(law)) throw new Error(`clockLaw ${String(law)} is not a known clock law`);
  const kineme = createKinemeClock();
  const music = createMusicalClock();
  let last = null;
  return {
    /** The frame's record (also kept as `last()`). */
    tick({ loopTimeMs, bpm, kinemeRate }) {
      const loopMs = loopTimeMs;
      const loopSec = loopTimeMs / 1000;
      const kinemeTime = kineme.at(loopSec, kinemeRate);
      const m = music.advance(loopTimeMs, bpm);
      last = {
        law,
        loopMs,
        loopSec,
        beatPos: m.pos,
        bar: m.bar,
        beat: m.beat,
        phase: m.phase,
        bpm: m.bpm,
        rateStep: kinemeRate,
        motionBeats: null,
        kinemeTime,
        ticks: m.ticks,
        restarted: m.restarted,
      };
      return last;
    },
    last: () => last,
  };
}

/** The musical view of a record, in the shape the phrase clock and the bus read ({ pos, bar, beat, phase, bpm }). */
export function musicalOf(rec) {
  return { pos: rec.beatPos, bar: rec.bar, beat: rec.beat, phase: rec.phase, bpm: rec.bpm };
}
