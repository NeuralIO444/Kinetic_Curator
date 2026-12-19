// stillness.mjs — teamLab TL8.1 (#2755, epic #2717, slice #2720; spec docs/design/teamlab-spec.md §11): stillness grows, the pure lean.
//
// When the performer stops performing, the stage slowly fills: freed slots regrow sooner and the live count leans up. The first
// action ends it, and a hand that moves sends the citizens it passes to `wither`. TL8.2 (#2756) performs it: stillnessInput.mjs is the loop's call.
//
// FULL STILLNESS (Matt, 2026-12-16, ruling 1). The clock is dishLifePhase's own idle clock (one instance per lean), and ANY
// recorded action restarts both: a touch on the dishLifeTouch bus (pointer, key, MIDI, pen-down hand), a press being held, a hand that
// moves with its pen up, a deal, a roll. AUDIO IS NOT AN ACTION here: the room is the Queen's, not the performer's hands.
//
// THE RAMPS (ruling 2, and Matt's regrow-window ruling of the same day). Each lean has its own window; nothing at the window, then it
// rises on the house smootherstep to its cap and no further. DENSITY: the 8 s idle window (IDLE_MS), then STILL_RAMP_MS. REGROW:
// from 1 s, full by 3 s, because a touched citizen stands again in about 4 s at 120 BPM and an 8 s window would reach nobody.
// An action restarts both clocks at once; the leans ease out (2 s, regrow 1 s), since a count let go in one frame is a pop.
// While they ease out they only fall.
//
// THE LEANS COMPOSE (ruling 3). Season density and stillness density ADD. Each is held at its own cap, the SUM is not, and the cast
// range or the governor's cap is the one ceiling on what comes out. With no stillness the season's own functions answer, unchanged.
//
// THE LIFECYCLE GATE, no other. Off returns one frozen empty object before any arithmetic, and forgets: turning it on starts a new
// count. The leans leave as OPTIONAL keys of the recorded input, present only while they are not 0, so a take replays the leans it ran
// with and never re-derives them.
//
// Pure: loop time is an argument. No wall clock, no dice, no store, no stage.

import { createDishLifePhase, IDLE_MS } from './dishLifePhase.mjs';
import { morphEase } from './kernel/easing.mjs';
import { OBSTACLE_RADIUS } from './obstacle.mjs';
import { SEASON_CAPS, leanCount } from './seasons.mjs';
import { seasonParticles } from './seasonStage.mjs';

/** The most each lean may reach. Modest defaults, Choices for Matt: freed slots fill up to 50 % faster, the count rises up to 12 %. */
export const STILL_CAPS = Object.freeze({ regrow: 0.5, density: 0.12 });
/** The regrow lean's own window and ramp: it starts 1 s into stillness and is full by 3 s (Matt, 2026-12-16, on #2755). */
export const REGROW_IDLE_MS = 1000;
export const REGROW_RAMP_MS = 2000;
/** The density lean: from its idle window (IDLE_MS, 8 s) to full. Matt, 2026-12-16, on #2755. */
export const STILL_RAMP_MS = 30000;
/** How long a whole density lean takes to ease out after an action. A Choice for Matt. */
export const STILL_RELEASE_MS = 2000;
/** The same for regrow. No longer than its window, so it is back at 0 before stillness can raise it again. A Choice for Matt. */
export const REGROW_RELEASE_MS = REGROW_IDLE_MS;
/** How far a hand must travel to have moved, canvas px: a tracked hand trembles, and a tremor is still. A Choice for Matt. */
export const HAND_STILL_PX = 12;
/** How near a moving hand withers a citizen, canvas px: the rock's RADIUS default, so the hand has one reach. A Choice for Matt. */
export const WITHER_RADIUS = OBSTACLE_RADIUS;

/** No stillness: every lean exactly 0. */
export const NO_STILLNESS = Object.freeze({ regrow: 0, density: 0 });
const NO_INPUT = Object.freeze({});
/** A loop clock that falls back further than this has started over (seasonArc's rule: a dropped frame falls back by less). */
const CLOCK_RESTART_MS = 1000;

/** Four decimals, as the season stamps: below anything visible, and a resting lean stays one value in the take's log. */
const round = (v) => Math.round(v * 1e4) / 1e4 + 0;
const isPoint = (p) => !!p && Number.isFinite(p.x) && Number.isFinite(p.y);
/** A lean no caller can push past its cap, and never below 0: stillness only grows. Junk is no lean. */
const capped = (v, cap) => (Number.isFinite(v) && v > 0 ? Math.min(cap, v) : 0);

/** How far up a ramp, 0..1, `ms` past its window. */
export function stillRamp(ms, rampMs = STILL_RAMP_MS) {
  if (!(ms > 0)) return 0;
  return rampMs > 0 ? morphEase(ms / rampMs) : 1;
}

/** The leans at their levels, each 0..1, frozen. One level given is both. */
export function stillnessAt(density, regrow = density) {
  const d = capped(density, 1);
  const r = capped(regrow, 1);
  return d === 0 && r === 0
    ? NO_STILLNESS
    : Object.freeze({ regrow: round(r * STILL_CAPS.regrow), density: round(d * STILL_CAPS.density) });
}

/**
 * The clock and its leans. One per stage.
 *   input({ ... }) → what this frame's resolver input gains, once a frame:
 *     lifecycle  the LIFECYCLE gate; anything but `true` is off
 *     loopMs     loop time
 *     hasMarks   something stands on the stage (the idle clock never wakes on an empty one)
 *     touches    the bus's running count of performer touches (dishLifeTouch.touchCount)
 *     pressed    a press or a pen-down hand is held this frame
 *     hand       the recorded attractor { x, y } in canvas px, or null
 *     deal, roll what stands dealt, as strings: a change is an action
 *   out:
 *     stillness       { regrow, density }, only while they are not 0
 *     lifecycleSweep  { x0, y0, x1, y1 }: the hand moved along this line; what it passed withers (sweptBy)
 */
export function createStillness({
  idleMs = IDLE_MS,
  rampMs = STILL_RAMP_MS,
  regrowIdleMs = REGROW_IDLE_MS,
  regrowRampMs = REGROW_RAMP_MS,
  releaseMs = STILL_RELEASE_MS,
  regrowReleaseMs = REGROW_RELEASE_MS,
} = {}) {
  let clocks = null; // { density, regrow }: the same actions, two windows. null = LIFECYCLE off
  let last = 0;
  let density = 0; // each lean's level, 0..1
  let regrow = 0;
  let seen = null; // last frame's touches / deal / roll
  let anchor = null; // where the hand last came to rest
  let stamp = NO_INPUT;

  function off() {
    clocks = null;
    density = 0;
    regrow = 0;
    seen = null;
    anchor = null;
    stamp = NO_INPUT;
    return NO_INPUT;
  }

  /** An action: both counts start over. */
  function wake(now, source) {
    clocks.density.touch(now, source);
    clocks.regrow.touch(now, source);
  }
  /** One lean's next level: up its ramp with the stillness, down by the release. */
  function next(clock, level, ms, release, { now, dt, hasMarks }) {
    const { wakeMs } = clock.tick(now, { hasMarks });
    const asked = wakeMs === null ? 0 : stillRamp(now - wakeMs, ms);
    return Math.max(asked, release > 0 ? level - dt / release : 0, 0);
  }

  return {
    /** Forget everything: the next frame starts a new count (a loop disposed, a test). */
    reset() {
      off();
    },
    input({
      lifecycle,
      loopMs,
      hasMarks = true,
      touches = 0,
      pressed = false,
      hand = null,
      deal = '',
      roll = '',
    } = {}) {
      if (lifecycle !== true) return off();
      if (!Number.isFinite(loopMs)) return stamp;
      if (clocks && last - loopMs > CLOCK_RESTART_MS) off();
      if (!clocks) {
        clocks = {
          density: createDishLifePhase({ idleMs }),
          regrow: createDishLifePhase({ idleMs: regrowIdleMs }),
        };
        wake(loopMs, 'press'); // switching LIFECYCLE on is itself an action
        last = loopMs;
      }
      const now = Math.max(last, loopMs);
      const dt = now - last;
      last = now;

      // ── every recorded action is a wake ──
      const at = isPoint(hand) ? { x: hand.x, y: hand.y } : null;
      let sweep = null;
      if (!at || !anchor) {
        if (!!at !== !!anchor && seen) wake(now, 'hand'); // a hand came in or left
        anchor = at;
      } else if (Math.hypot(at.x - anchor.x, at.y - anchor.y) > HAND_STILL_PX) {
        sweep = { x0: anchor.x, y0: anchor.y, x1: at.x, y1: at.y };
        wake(now, 'hand');
        anchor = at;
      }
      if (pressed) wake(now, 'press');
      if (seen) {
        if (seen.touches !== touches) wake(now, 'pointer');
        if (seen.deal !== deal) wake(now, 'deal');
        if (seen.roll !== roll) wake(now, 'roll');
      }
      seen = { touches, deal, roll };

      // ── the two ramps ──
      const frame = { now, dt, hasMarks };
      density = next(clocks.density, density, rampMs, releaseMs, frame);
      regrow = next(clocks.regrow, regrow, regrowRampMs, regrowReleaseMs, frame);
      const lean = stillnessAt(density, regrow);
      if (lean.regrow === 0 && lean.density === 0) stamp = NO_INPUT;
      else if (stamp.stillness?.regrow !== lean.regrow || stamp.stillness?.density !== lean.density)
        stamp = Object.freeze({ stillness: lean });
      return sweep ? { ...stamp, lifecycleSweep: sweep } : stamp;
    },
  };
}

/** How fast freed slots (rest, regrow) run under the lean: 1 at no lean, at most 1 + STILL_CAPS.regrow. */
export function regrowRate(regrow) {
  return 1 + capped(regrow, STILL_CAPS.regrow);
}

const densityOf = (stillness) => capped(stillness?.density, STILL_CAPS.density);
const seasonDensity = (season) =>
  Number.isFinite(season?.density) ? Math.min(SEASON_CAPS.density, Math.max(-SEASON_CAPS.density, season.density)) : 0;

/** The two density leans together: each at most its own cap, added. */
export function composedDensity(season, stillness) {
  return seasonDensity(season) + densityOf(stillness);
}

/**
 * A whole count (cast heroes, marks) under both leans, inside [min, max]: the cast range or the governor's cap. The same terms as
 * seasons.leanCount, which answers alone when there is no stillness: a count already outside comes back as it is.
 */
export function composedCount(count, { season = null, stillness = null, min = 0, max } = {}) {
  if (densityOf(stillness) === 0) return leanCount(count, seasonDensity(season), { min, max });
  if (!Number.isFinite(count) || !(max >= min) || count < min || count > max) return count;
  const d = composedDensity(season, stillness);
  return Math.min(Math.floor(max), Math.max(Math.ceil(min), Math.round(count * (1 + d))));
}

/**
 * Whole hundredths of a body. The swarm makes ceil(count) bodies and fades the newest by the fraction, but draws a fraction under 0.001
 * at full strength: 200 * 1.12 is 224.00000000000003, which would show a whole 225th body for a frame.
 */
const hundredths = (v) => Math.round(v * 100) / 100;

/**
 * The swarm's count under both leans: fractional (the swarm fades its newest body by the fraction), never past `max`. A locked count
 * is held against both. The same terms as seasonStage.seasonParticles, which answers alone when there is no stillness.
 */
export function composedParticles(count, { season = null, stillness = null, max, locks = null } = {}) {
  if (densityOf(stillness) === 0) return season ? seasonParticles(count, season, max, locks) : count;
  if (locks?.particleCount || !Number.isFinite(count) || !(max > 0) || count > max) return count;
  return Math.min(max, hundredths(count * (1 + composedDensity(season, stillness))));
}

/**
 * The season a layer's marks read: the season's own record with the composed density. Below 0 marks thin, so in the
 * cool half stillness gives back what the season took; above 0 they grow into the slots their layout holds empty (engine/vacancies.mjs). No season, or no stillness: as it came.
 */
export function composedSeason(season, stillness) {
  return season && densityOf(stillness) > 0 ? { ...season, density: composedDensity(season, stillness) } : season;
}

/** True when the hand's sweep passed within `radius` of (x, y). A hand at rest has no sweep, so it withers nothing. */
export function sweptBy(sweep, x, y, radius = WITHER_RADIUS) {
  if (!sweep || !Number.isFinite(x) || !Number.isFinite(y)) return false;
  const dx = sweep.x1 - sweep.x0;
  const dy = sweep.y1 - sweep.y0;
  const len2 = dx * dx + dy * dy;
  if (!(len2 > 0)) return false;
  const t = Math.min(1, Math.max(0, ((x - sweep.x0) * dx + (y - sweep.y0) * dy) / len2));
  return Math.hypot(x - sweep.x0 - t * dx, y - sweep.y0 - t * dy) <= radius;
}
