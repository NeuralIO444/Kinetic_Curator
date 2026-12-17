// stillness.mjs — teamLab TL8.1 (#2755, epic #2717, slice #2720; spec docs/design/teamlab-spec.md §11): stillness grows, the pure lean.
//
// When the performer stops performing, the stage slowly fills: freed slots regrow sooner and the live count leans up. The first
// action ends it, and a hand that moves sends the citizens it passes to `wither`. Not wired: TL8.2 (#2756) performs it.
//
// FULL STILLNESS (Matt, 2026-12-16, ruling 1). The clock is dishLifePhase's own idle clock (one instance of it, IDLE_MS), and ANY
// recorded action restarts it: a touch on the dishLifeTouch bus (pointer, key, MIDI, pen-down hand), a press being held, a hand that
// moves with its pen up, a deal, a roll. AUDIO IS NOT AN ACTION here: the room is the Queen's, not the performer's hands.
//
// THE RAMP (ruling 2). Nothing at the window; then both leans rise together on the house smootherstep, over STILL_RAMP_MS, to
// STILL_CAPS and no further. An action restarts the clock at once; the leans ease out (STILL_RELEASE_MS), since a count let go in one
// frame is a pop. While they ease out they only fall.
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
/** From the idle window to the full lean. A Choice for Matt. */
export const STILL_RAMP_MS = 30000;
/** How long a whole lean takes to ease out after an action. A Choice for Matt. */
export const STILL_RELEASE_MS = 2000;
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

/** How far up the ramp, 0..1, `ms` past the idle window. */
export function stillRamp(ms, rampMs = STILL_RAMP_MS) {
  if (!(ms > 0)) return 0;
  return rampMs > 0 ? morphEase(ms / rampMs) : 1;
}

/** The leans at a level 0..1, frozen. */
export function stillnessAt(level) {
  const l = capped(level, 1);
  return l === 0
    ? NO_STILLNESS
    : Object.freeze({ regrow: round(l * STILL_CAPS.regrow), density: round(l * STILL_CAPS.density) });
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
export function createStillness({ idleMs = IDLE_MS, rampMs = STILL_RAMP_MS, releaseMs = STILL_RELEASE_MS } = {}) {
  let clock = null; // null = LIFECYCLE off
  let last = 0;
  let level = 0;
  let seen = null; // last frame's touches / deal / roll
  let anchor = null; // where the hand last came to rest
  let stamp = NO_INPUT;

  function off() {
    clock = null;
    level = 0;
    seen = null;
    anchor = null;
    stamp = NO_INPUT;
    return NO_INPUT;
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
      if (clock && last - loopMs > CLOCK_RESTART_MS) off();
      if (!clock) {
        clock = createDishLifePhase({ idleMs });
        clock.touch(loopMs, 'press'); // switching LIFECYCLE on is itself an action
        last = loopMs;
      }
      const now = Math.max(last, loopMs);
      const dt = now - last;
      last = now;

      // ── every recorded action is a wake ──
      const at = isPoint(hand) ? { x: hand.x, y: hand.y } : null;
      let sweep = null;
      if (!at || !anchor) {
        if (!!at !== !!anchor && seen) clock.touch(now, 'hand'); // a hand came in or left
        anchor = at;
      } else if (Math.hypot(at.x - anchor.x, at.y - anchor.y) > HAND_STILL_PX) {
        sweep = { x0: anchor.x, y0: anchor.y, x1: at.x, y1: at.y };
        clock.touch(now, 'hand');
        anchor = at;
      }
      if (pressed) clock.touch(now, 'press');
      if (seen) {
        if (seen.touches !== touches) clock.touch(now, 'pointer');
        if (seen.deal !== deal) clock.touch(now, 'deal');
        if (seen.roll !== roll) clock.touch(now, 'roll');
      }
      seen = { touches, deal, roll };

      // ── the ramp: up with the stillness, down by the release ──
      const { wakeMs } = clock.tick(now, { hasMarks });
      const asked = wakeMs === null ? 0 : stillRamp(now - wakeMs, rampMs);
      level = Math.max(asked, releaseMs > 0 ? level - dt / releaseMs : 0, 0);
      const lean = stillnessAt(level);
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
 * The season a layer's marks read: the season's own record with the composed density. Marks only ever thin, in the cool half (Matt's
 * ruling on #2750), so on marks stillness gives back what the cool season took and never adds one. No season, or no stillness: as it came.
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
