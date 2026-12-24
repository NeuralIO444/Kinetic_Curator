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
import { createTempoClock } from './tempoAuthority.mjs'; // Beat clock BC4 (#2816)
import { LIVE_CLOCK_LAW, TEMPO_LAW, MOTION_SEC_PER_BEAT, MOTION_BPM, isClockLawVersion } from '../engine/clockLaw.mjs';
import { BEATS_PER_BAR } from './musicalClock.mjs';

export {
  CLOCK_LAW_VERSION,
  CLOCK_LAW_VERSIONS,
  LIVE_CLOCK_LAW,
  MOTION_SEC_PER_BEAT,
  MOTION_BPM,
  isClockLawVersion,
  isStampableClockLaw,
  motionBeatsOf,
  motionSecOf,
  gaitBeatOf,
  clockLawStamp,
  checkClockLawStamp,
} from '../engine/clockLaw.mjs';

// ── law v1 (BC2a #2814): the musical rate steps (C3) and motionBeats ─────────────────────────────────────────────
/** The kinemeRate dial's musical steps (C3). */
export const RATE_STEPS = Object.freeze([0.25, 0.5, 2 / 3, 1, 2, 4]);
/** The step nearest a dial value, in log space (ratios, not differences); a non-finite or non-positive dial is 1×. */
export function snapRateStep(rate) {
  if (!(typeof rate === 'number' && Number.isFinite(rate) && rate > 0)) return 1;
  let best = 1;
  let bestD = Infinity;
  for (const s of RATE_STEPS) {
    const d = Math.abs(Math.log(rate / s));
    if (d < bestD - 1e-12) {
      best = s;
      bestD = d;
    }
  }
  return best;
}

/** Time that goes back by less than this is a held tick taken again, not a restart (the loop rolls a held tick's time back). */
const HELD_BACK_MS = 250;

/** The musical clock rounds a frame that lands a hair short of a bar line up to the new bar; the step changes there too. */
const ON_THE_LINE = 1e-6;

/**
 * The v1 integrator: motionBeats counts the musical clock's beats times the step in force. A new step waits for the
 * next bar (C3: never mid-beat — the first frame whose bar index differs takes it) and the count carries on from where
 * it stands, so a step change bends the future and never jumps. The count is anchored at LOOP ZERO, like v0's kineme
 * clock (data/kinemes.js createKinemeClock: kinemeTime = loopSec at 1×): the first frame (and a restart, time going
 * back) sets it to the loop time in beats × the step, so at a steady tempo and 1× v1 moves exactly as v0 (BC2c: the
 * default stage holds). A frame the musical clock could not read (non-finite time) holds.
 */
function createMotionBeats() {
  let step = null;
  let pending = 1;
  let lastPos = null;
  let lastBar = null;
  let mb = 0;
  let lastMs = null;
  let lost = 0; // motion beats a coast has cost (gl/stageBreath.mjs): the way back to the bar
  return (m, dial, restarted, loopMs, coast = 1) => {
    pending = snapRateStep(dial);
    const back = lastMs !== null && Number.isFinite(loopMs) ? lastMs - loopMs : 0;
    if (
      (lost !== 0 || coast !== 1) &&
      step !== null &&
      lastPos !== null &&
      back > 0 &&
      back < HELD_BACK_MS &&
      loopMs > 0
    ) {
      // a coast has been here, so the count is no longer the loop time's: undo the held tick's own beats, and keep the rest
      const beats = (back / 1000) * (m.bpm / 60) * step;
      mb -= beats * coast;
      lost -= beats * (1 - coast);
    } else if (step === null || restarted || lastPos === null || !(m.pos >= lastPos)) {
      step = step === null || restarted || lastPos === null ? pending : step;
      const loopBeats = Number.isFinite(loopMs) ? (Math.max(0, loopMs) / 1000) * (m.bpm / 60) : m.pos;
      mb = loopBeats * step;
      lost = 0;
    } else {
      const before = mb;
      // the beats since last frame, split at the first bar line crossed: before it at the old step, after it at the new
      const lineAt = (lastBar + 1) * BEATS_PER_BAR;
      if (pending !== step && m.bar !== lastBar && m.pos >= lineAt - ON_THE_LINE) {
        mb += (lineAt - lastPos) * step + (m.pos - lineAt) * pending;
        step = pending;
      } else mb += (m.pos - lastPos) * step;
      if (coast !== 1) {
        const full = mb - before;
        mb = before + full * coast;
        lost += full - full * coast;
      }
    }
    lastPos = m.pos;
    lastBar = m.bar;
    if (Number.isFinite(loopMs)) lastMs = loopMs;
    return { step, motionBeats: mb, lost };
  };
}

/** One frame clock: tick it once per built frame with the frame's loop time, BEAT and effective kinemeRate. */
export function createFrameClock({ law = LIVE_CLOCK_LAW } = {}) {
  if (!isClockLawVersion(law)) throw new Error(`clockLaw ${String(law)} is not a known clock law`);
  const kineme = createKinemeClock();
  const music = createMusicalClock();
  // BC2c (#2814): both laws' integrators always run, so the law can change per tick — a v0 take played on a v1 stage
  // ticks v0 and the live stage picks v1 back up on the same clocks, with no restart and no jump.
  const motion = createMotionBeats();
  // BC4 (#2816): law 3's clock and its movers' count run beside the others for the same reason, so a tap or a glide
  // never touches what a law 0–2 tick returns.
  const tempoMusic = createTempoClock();
  const tempoMotion = createMotionBeats();
  // CHOREO (#3060): the wind's own count, at the dial's rate, whatever a sound route does to the movers' clock
  const windMotion = createMotionBeats();
  const windTempoMotion = createMotionBeats();
  let last = null;
  let coastLost = 0;
  let windLost = 0;
  return {
    /** The frame's record (also kept as `last()`). */
    tick({ loopTimeMs, bpm, kinemeRate, windRate = kinemeRate, law: tickLaw, tempo, coast = 1, windCoast = coast }) {
      const lawNow = tickLaw === undefined || tickLaw === null ? law : tickLaw;
      if (!isClockLawVersion(lawNow)) throw new Error(`clockLaw ${String(lawNow)} is not a known clock law`);
      const loopMs = loopTimeMs;
      const loopSec = loopTimeMs / 1000;
      const kinemeTime = kineme.at(loopSec, kinemeRate);
      const plain = music.advance(loopTimeMs, bpm);
      const plainMv = motion(plain, kinemeRate, plain.restarted, loopTimeMs, coast);
      const bent = tempoMusic.advance(loopTimeMs, bpm, tempo);
      const bentMv = tempoMotion(bent, kinemeRate, bent.restarted, loopTimeMs, coast);
      const plainWind = windMotion(plain, windRate, plain.restarted, loopTimeMs, windCoast);
      const bentWind = windTempoMotion(bent, windRate, bent.restarted, loopTimeMs, windCoast);
      const authority = lawNow >= TEMPO_LAW;
      const m = authority ? bent : plain;
      const mv = authority ? bentMv : plainMv;
      const wind = authority ? bentWind : plainWind;
      const v1 = lawNow >= 1 ? mv : null; // v0: today's record, byte for byte
      last = {
        law: lawNow,
        loopMs,
        loopSec,
        beatPos: m.pos,
        bar: m.bar,
        beat: m.beat,
        phase: m.phase,
        bpm: m.bpm,
        rateStep: v1 ? v1.step : kinemeRate,
        motionBeats: v1 ? v1.motionBeats : null,
        // BC2b (#2814): under v1 the kineme clock IS motionBeats in kineme seconds — the one time base the GPU kinemes,
        // region / cell kinemes, phrases, the assembled rig, the beast crank and roam and figure spin read (the contract's
        // kinemeTime). v0: the anchored kinemeRate clock, exactly as before.
        kinemeTime: v1 ? v1.motionBeats * MOTION_SEC_PER_BEAT : kinemeTime,
        ticks: m.ticks,
        restarted: m.restarted,
        // only where the two have parted, so a record without such a route is what it always was
        ...(v1 && wind.motionBeats !== mv.motionBeats
          ? { wind: { motionBeats: wind.motionBeats, step: wind.step } }
          : {}),
        // BC4: what a law-3 tick was fed, so the record alone says why the beat bent (`bpm` above is the tempo in force)
        ...(authority && tempo
          ? { tempo: { bpm, by: tempo.by === 'queen' ? 'queen' : 'hand', tap: tempo.tap ? { ...tempo.tap } : null } }
          : {}),
      };
      coastLost = mv.lost;
      windLost = wind.lost;
      return last;
    },
    last: () => last,
    /** Motion beats the coasts have cost since the clock started (gl/stageBreath.mjs reads it to land back on the bar). */
    coastLost: () => coastLost,
    /** The same for the wind, which MOTION does not hold back. */
    windLost: () => windLost,
  };
}

/** The most a loop may hurry the movement to close in whole bars. */
export const LOOP_HURRY = 1.5;

/** What is left of a beat's pulse after a sixtieth of a second. */
export const BEAT_DECAY = 0.9;
/** How far one beat raises the pulse (0..1). */
export const BEAT_ATTACK = 0.55;

/**
 * A frame of a loop capture (#2980): the same record, read `p` of the way (0..1) through a loop of whole bars, so every
 * mover with a beat in it ends exactly where it began. The bars are the nearest to `seconds` at the tempo in force, one at
 * least. The stage's own clock is not touched. loop = { p, seconds, anchor }: `anchor` is one object for the whole
 * capture and keeps where it started. `pace` (0..1) is MOTION's: the movers go that much less far round, and at 0
 * they stand; the wind and the pulse go round as ever. `lostMs` is what MOTION had held
 * back when the loop began (it goes on growing under it): the slow movers start from there. Under law 0 there is no count to close, and the record comes back as it is.
 */
export function loopedRecord(rec, loop) {
  if (!loop || !(rec && rec.law >= 1 && Number.isFinite(rec.motionBeats))) return rec;
  const { anchor } = loop;
  anchor.ms ??= rec.loopMs - (loop.lostMs ?? 0);
  if (anchor.from === undefined) {
    const full = loop.seconds * (rec.bpm / 60) * rec.rateStep;
    const bars = (b) => Math.max(1, Math.round(b / BEATS_PER_BAR)) * BEATS_PER_BAR;
    anchor.pace = loop.pace ?? 1;
    anchor.pulse = bars(full);
    // at a crawl a whole bar would hurry the movers, so they stand while the wind and the pulse go round
    const paced = full * anchor.pace;
    anchor.stands = anchor.pace < 1 && bars(paced) > paced * LOOP_HURRY;
    anchor.from = anchor.stands ? rec.motionBeats : Math.ceil(rec.motionBeats);
    anchor.beats = anchor.stands ? 0 : bars(paced);
    // a length too short for its tempo is left to run on: whole bars would hurry the picture
    anchor.fits = anchor.pulse <= full * LOOP_HURRY;
  }
  if (!anchor.fits) return rec;
  // the lead-in runs before 0: what has no beat to close on (a beast on its walk) goes on over the cut, and dissolves
  const { p } = loop;
  const motionBeats = anchor.from + p * anchor.beats;
  // the wind goes round over its own count, chosen on the first frame: a route that parts the two later moves neither line
  anchor.wind ??= rec.wind
    ? { from: rec.wind.motionBeats, beats: (anchor.pulse * rec.wind.step) / rec.rateStep }
    : { from: anchor.from, beats: anchor.pulse };
  anchor.parted ||= !!rec.wind || anchor.pace < 1;
  const round = (from, beats) => from + (beats * Math.sin(2 * Math.PI * p)) / (2 * Math.PI);
  return {
    ...rec,
    motionBeats,
    kinemeTime: motionBeats * MOTION_SEC_PER_BEAT,
    ...(anchor.parted
      ? {
          wind: {
            motionBeats: anchor.wind.from + p * anchor.wind.beats,
            step: rec.wind?.step ?? rec.rateStep,
            beats: round(anchor.wind.from, anchor.wind.beats),
          },
        }
      : {}),
    loop: {
      from: anchor.from * MOTION_SEC_PER_BEAT,
      sec: anchor.beats * MOTION_SEC_PER_BEAT,
      p,
      beats: round(anchor.from, anchor.beats),
      ms:
        anchor.ms +
        ((anchor.stands ? 0 : anchor.pace) * loop.seconds * 1000 * Math.sin(2 * Math.PI * p)) / (2 * Math.PI),
      flown: (anchor.stands ? 0 : anchor.pace) * loop.seconds * 1000, // ms of the movers' own time in the loop
      pulse: p * anchor.pulse,
      anchor,
    },
  };
}

/** The record as CHOREO reads it: the wind's own count in place of the movers', where the two have parted. */
export function windRecord(rec) {
  if (!rec?.wind) return rec;
  const { motionBeats, step, beats } = rec.wind;
  return {
    ...rec,
    motionBeats,
    rateStep: step,
    ...(rec.loop ? { loop: { ...rec.loop, beats } } : {}),
  };
}

/** The metro's pulse in a loop capture: one attack on each beat of the loop, with the stage's own decay (hooks/useBeatDecay.js). */
export function loopedPulse(rec) {
  const at = rec.loop.pulse;
  const beat = at - Math.floor(at + 1e-9);
  return BEAT_ATTACK * BEAT_DECAY ** (60 * Math.max(0, beat) * (60 / rec.bpm));
}

/** The picture's idle breath in a loop capture: its seconds go round a circle too (engine/kineme.js slowSec). */
export function loopedLife(lifeSec, { p, seconds, anchor }) {
  anchor.life ??= lifeSec;
  return anchor.life + (seconds / (2 * Math.PI)) * Math.sin(2 * Math.PI * p);
}

/**
 * The musical view the kineme PHRASES count (BC2b #2814). v0: the record's musical view (musicalOf). v1: motionBeats as
 * the position, at the fixed MOTION_BPM, so a phrase cycles on the same clock as the GPU kinemes (kinemeTime) — a rate
 * step bends it like every mover, and a tap never re-anchors its cycles (its bpm never changes).
 */
export function phraseViewOf(rec) {
  // BC3 (#2815): the view names its law, so the phrases and the contract's kineme table play that law's periods
  if (!(rec && rec.law >= 1 && typeof rec.motionBeats === 'number' && Number.isFinite(rec.motionBeats)))
    return { ...musicalOf(rec), law: rec.law };
  const pos = Math.max(0, rec.motionBeats);
  const w = Math.floor(pos);
  const bar = Math.floor(w / BEATS_PER_BAR);
  return { pos, bar, beat: w % BEATS_PER_BAR, phase: pos - w, bpm: MOTION_BPM, law: rec.law };
}

/** The musical view of a record, in the shape the phrase clock and the bus read ({ pos, bar, beat, phase, bpm }). */
export function musicalOf(rec) {
  return { pos: rec.beatPos, bar: rec.bar, beat: rec.beat, phase: rec.phase, bpm: rec.bpm };
}
