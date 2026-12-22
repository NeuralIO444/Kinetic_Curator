// accentClock.mjs — the accent clock: bar downbeats plus strong audio hits (GARDEN G20, WEAVE W8). Pure and shared:
// GARDEN GD4's QUEEN taps (#2840) read it, and WEAVE WV3 (#2901) times its passes off the same record. No slice's
// own state lives here.
//
// Both sources are RECORDED resolver inputs, so a take replays its accents:
//   beats  the frame clock's musical beatPos (input.frameClock.beatPos): the bar line the room hears, whatever the
//          motion rate step
//   drive  input.beatDrive, the shaped audio beat pulse (null with no audio: downbeats only)
// A hit is a RISE of the pulse: it is exactly 0 until a beat detector (mic, file or set) fires, and its peak depends
// on the frame rate, so a level threshold would be wrong. No Date.now, no Math.random.

export const ACCENT_BAR_BEATS = 4;
/** A rise in the pulse this big is a hit. */
export const HIT_RISE = 0.02;
/** A hit taps only this long after the last accent: a kick on every beat is not an accent on every beat. */
export const HIT_MIN_BEATS = 2;
/** A downbeat this close after a hit is that same accent; a bar line seen later than this is missed, not replayed. */
export const SAME_ACCENT_BEATS = 0.5;
/** How long an accent stays on the record. */
export const ACCENT_KEEP_BEATS = 8;

const fin = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * One accent clock. tick() once per resolved frame (a repeat of the same frame adds nothing); the record is
 *   { count, last, accents: [{ n, beat, kind: 'downbeat' | 'hit' }] }
 * `n` counts accents since the clock started (what a rotation indexes), `accents` holds those of the last
 * ACCENT_KEEP_BEATS, `last` is the newest or null. Time going back (a restart) starts over.
 */
export function createAccentClock() {
  let s = null; // { beats, bar, floor, count, lastBeat, accents }

  const record = () => ({
    count: s ? s.count : 0,
    last: s && s.accents.length ? s.accents[s.accents.length - 1] : null,
    accents: s ? s.accents : [],
  });
  const add = (beat, kind) => {
    s.accents = [...s.accents, Object.freeze({ n: s.count, beat, kind })];
    s.count += 1;
    s.lastBeat = beat;
  };

  return {
    tick({ beats, drive } = {}) {
      if (!fin(beats) || beats < 0) return record();
      const level = fin(drive) && drive > 0 ? drive : 0;
      const bar = Math.floor(beats / ACCENT_BAR_BEATS);
      if (!s || beats < s.beats) {
        s = { beats, bar: bar - 1, floor: level, count: 0, lastBeat: null, accents: [] };
      }
      if (bar > s.bar) {
        const line = bar * ACCENT_BAR_BEATS;
        const merged = s.lastBeat !== null && line - s.lastBeat < SAME_ACCENT_BEATS;
        if (!merged && beats - line <= SAME_ACCENT_BEATS) add(line, 'downbeat');
        s.bar = bar;
      }
      if (level - s.floor >= HIT_RISE) {
        if (s.lastBeat === null || beats - s.lastBeat >= HIT_MIN_BEATS) add(beats, 'hit');
        s.floor = level;
      } else if (level < s.floor) s.floor = level;
      s.beats = beats;
      if (s.accents.length && beats - s.accents[0].beat > ACCENT_KEEP_BEATS)
        s.accents = s.accents.filter((a) => beats - a.beat <= ACCENT_KEEP_BEATS);
      return record();
    },
    /** Plain data, or null for a clock that never ticked (a take opened mid-session replays the same accents). */
    snapshotState: () => (s ? { ...s, accents: s.accents.map((a) => ({ ...a })) } : null),
    restoreState(snap) {
      s =
        snap && fin(snap.beats) && Array.isArray(snap.accents)
          ? { ...snap, accents: snap.accents.map((a) => Object.freeze({ ...a })) }
          : null;
    },
  };
}
