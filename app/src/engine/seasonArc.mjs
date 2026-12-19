// seasonArc.mjs — teamLab TL7.2 (#2750, slice #2724): the performed arc. One set, its clock, who may overrule it, and what the take records.
//
// The loop calls seasonInput(store view, loop time) once a frame. SET off returns one frozen empty object, so the resolver's input has
// exactly the keys it always had. SET on returns { season: { phase, temperature, density, bloom, content } }: the optional key a take
// records, which is all the stage reads, so a take plays back its own season whatever the dial says then.
//
// THE CLOCK is loop time since the set began, so pausing the loop pauses the set. A new SET length begins a new set; loading a project
// does too (restartSeason). The loop's clock starting over under a running set does not.
//
// THE PERFORMER WINS. The arc never writes the store, so a leaned value that changes there was changed by someone else:
//   · a change that comes with a deal (a new seed, a landing, a new Voice) is a new picture: the leans go on over it;
//   · any other change releases that lean, and only that one, until the next deal;
//   · a locked swatch holds the temperature lean off for as long as it is locked. COUNT and particle locks are read per layer, by the
//     resolver (engine/seasonStage.mjs).
// A released or returning lean glides (SEASON_GLIDE_MS), never snaps. SET off is the exception: zero at once, the legacy path.
//
// THE ARC NEVER LANDS A CHAPTER. `content` is only read when the performer deals (seasonDealLean).
//
// THE CONDUCTING SURFACE is standingSeason(): the leans as they stand. Nothing conducts them in this slice (Matt's ruling, 2026-12-16).

import {
  NO_SEASON,
  SEASON_CAPS,
  SEASON_END_DEFAULT,
  sanitizeSet,
  seasonAt,
  seasonDealWeight,
  seasonSwell,
} from './seasons.mjs';
import { chapterById } from '../data/chapters.js';

/** How long a whole lean takes to be let go or taken up again. A Choice for Matt. */
export const SEASON_GLIDE_MS = 4000;

const LEANS = Object.freeze(Object.keys(SEASON_CAPS));
const NO_INPUT = Object.freeze({});
/** A loop clock that falls back further than this has started over (a dropped frame falls back by less). */
const CLOCK_RESTART_MS = 1000;
/** Four decimals: far below anything visible, and a resting value stays one value in the take's log. */
const round = (v) => Math.round(v * 1e4) / 1e4 + 0;

const bloomsOf = (layers) =>
  (Array.isArray(layers) ? layers : []).flatMap((l) =>
    (Array.isArray(l?.effects) ? l.effects : [])
      .filter((e) => e?.kind === 'bloom')
      .map((e) => `${l.id}:${e.params?.intensity}`),
  );

export function createSeasonArc() {
  let minutes = 0;
  let origin = 0;
  let last = 0;
  let standing = NO_SEASON;
  let stamp = NO_INPUT;
  let levels = null; // each lean as it stands, gliding to what the season asks
  let seen = null; // the leaned values last frame
  let released = new Set();
  let layersSeen = null;
  let blooms = [];

  function off() {
    minutes = 0;
    standing = NO_SEASON;
    levels = null;
    seen = null;
    released = new Set();
    return NO_INPUT;
  }

  /** The override law: compare the leaned values with last frame's. */
  function watch(s) {
    const lp = s.layoutParams || {};
    const now = {
      deal: `${s.seed}|${s.kineticChapterId}|${s.kineticLanding?.seq}|${s.kineticVoiceId}`,
      layer: s.activeLayerId,
      temperature: `${s.paletteId}|${JSON.stringify(s.paletteOverrides ?? null)}`,
      density: `${lp.count}|${lp.particleCount}`,
      bloom: blooms.join(),
    };
    if (seen && seen.deal !== now.deal) released = new Set();
    else if (seen) {
      if (now.bloom !== seen.bloom) released.add('bloom');
      // another layer taking the focus brings its own palette and counts with it; nobody changed them
      if (now.layer === seen.layer) for (const k of ['temperature', 'density']) if (now[k] !== seen[k]) released.add(k);
    }
    seen = now;
  }

  return {
    /** The season as it stands, after the override law: NO_SEASON while SET is off. */
    standing: () => standing,
    /** Begin the set again on the next frame (a project was loaded). */
    restart() {
      off();
    },
    /** One frame: what the resolver's input gains. */
    input(s, loopMs) {
      const set = sanitizeSet(s?.seasonMinutes);
      if (set === 0) return off();
      if (set !== minutes) {
        minutes = set;
        origin = loopMs;
        last = loopMs;
        seen = null;
        released = new Set();
        levels ??= Object.fromEntries(LEANS.map((k) => [k, 0]));
      } else if (last - loopMs > CLOCK_RESTART_MS) {
        origin = loopMs - (last - origin);
        last = loopMs;
      }
      const dt = Math.max(0, loopMs - last);
      last = Math.max(last, loopMs);
      if (s.layers !== layersSeen) {
        layersSeen = s.layers;
        blooms = bloomsOf(s.layers);
      }
      watch(s);
      const asked = seasonAt({
        setMinutes: set,
        loopMs: loopMs - origin,
        atEnd: SEASON_END_DEFAULT,
        bloomInStack: blooms.length > 0,
        chapter: chapterById(s.kineticChapterId),
      });
      const swatchLocked = Object.values(s.paletteLocks || {}).some(Boolean);
      const next = { on: true, phase: round(asked.phase) };
      for (const k of LEANS) {
        const target = released.has(k) || (k === 'temperature' && swatchLocked) ? 0 : asked[k];
        const step = (SEASON_CAPS[k] * dt) / SEASON_GLIDE_MS;
        levels[k] += Math.min(step, Math.max(-step, target - levels[k]));
        next[k] = round(levels[k]);
      }
      if (!standing.on || Object.keys(next).some((k) => next[k] !== standing[k])) {
        standing = Object.freeze(next);
        const recorded = { ...next };
        delete recorded.on;
        stamp = Object.freeze({ season: Object.freeze(recorded) });
      }
      return stamp;
    },
  };
}

const live = createSeasonArc(); // the instrument has one stage, so one set

/** The live loop's call: what this frame's resolver input gains ({} while SET is off). */
export const seasonInput = (s, loopMs) => live.input(s, loopMs);
/** The season on the stage now: the DEV readout's source, and the surface a conductor would move. */
export const standingSeason = () => live.standing();
/** A project was loaded: its set begins at the beginning. */
export const restartSeason = () => live.restart();

/**
 * The deal lean for a press made in `chapterId`: a function from an asset record to its weight, or null when nothing leans (SET off, no
 * chapter, a chapter without a style of its own, or a season at rest). null is every dealer's path as before.
 */
export function seasonDealLean(chapterId, season = live.standing()) {
  const chapter = chapterById(chapterId);
  if (!season.on || !chapter?.style) return null;
  // from the phase, not the standing `content`: the first landing of a set is dealt before its chapter stands
  const content = seasonSwell(season.phase) * SEASON_CAPS.content;
  return content > 0 ? (record) => seasonDealWeight(record, chapter, content) : null;
}
