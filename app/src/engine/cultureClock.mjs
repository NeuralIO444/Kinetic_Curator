// cultureClock.mjs — Beat clock BC6 (#2818, spec docs/design/beat-clock-spec.md, ruling C7): CULTURE on the loop clock.
//
// Under law CULTURE_LOOP_LAW the dish has no clock of its own. Each built frame makes ONE stamp
//   { dtS, room: { energy, silent, bpm }, rock: null | { x, y, dial, radius }, trails }
// that rides the resolver input (so a take carries it), and the world is fed from that stamp and nothing else:
//   dtS    the loop clock's delta for the frame; 0 while the stage holds
//   room   what the room bridge last heard (noteCultureRoom); it reaches the world only here
//   rock   the performer's place (TL6.3), read once per frame by the shell's reader (world.readRock)
//   trails the TRAILS amount the world stands under
// A world born the same and fed the same stamps ends on the same hash (cultureWorldHash). At most
// CULTURE_CATCHUP_MAX_STEPS steps run per frame; whole steps past that are counted in world.droppedSteps.
// A world's FIRST stamp also carries `born: { seed, motionLaw }` (#2959): the dish started over here. A take restarts the
// dish on its first frame (restartCultureWorld), so its first stamp has one and replayCultureFrame can rebuild the dish from
// the stamps alone. A dish born again mid-take (a new seed) stamps a second one. A capture that begins mid-session (the
// retro ring) has none, and says so by its absence.
// Older laws: no stamp, and the shell keeps feeding the world from its own rAF (hooks/useCultureWorld.js).
// Pure: no clock, no DOM — the caller hands it the frame's delta.
import { LIVE_CLOCK_LAW, CULTURE_LOOP_LAW } from './clockLaw.mjs';
import {
  advanceCultureWorld,
  castCultureTake,
  createCultureWorld,
  setCultureRoom,
  setCultureRock,
  setCultureTrails,
} from './cultureWorld.mjs';
import { CULTURE_TAKE_SHEET } from './cultureLab.mjs';
import { normalizeCultureRoom } from './cultureGait.mjs';

/** Most 120 Hz steps one frame may run: 4 = 33 ms of dish, so the dish keeps time down to 30 fps. */
export const CULTURE_CATCHUP_MAX_STEPS = 4;

/** Does this law run the dish on the loop clock? Absent = the live law. */
export function cultureOnLoopClock(law = LIVE_CLOCK_LAW) {
  return law >= CULTURE_LOOP_LAW;
}

/** The room bridge's door under the loop law: keep the reading for the next frame's stamp. */
export function noteCultureRoom(world, room) {
  world.heard = normalizeCultureRoom(room);
  return world.heard;
}

/** A dish at birth, cast: the one the shell stands up, and the one a take's `born` names. */
export function bornCultureWorld({ seed = 0, motionLaw = 0, trails = 0 } = {}) {
  const world = createCultureWorld({ seed, motionLaw, trails });
  castCultureTake(world, CULTURE_TAKE_SHEET);
  return world;
}

/**
 * Start this dish over, in place: the shell, the room bridge and the loop keep the world they hold. What the world was
 * handed from outside stays (the room last heard, the rock's reader); everything it grew goes.
 */
export function restartCultureWorld(world) {
  if (!world) return null;
  const { seed, motionLaw = 0, trails, heard, readRock } = world;
  const fresh = bornCultureWorld({ seed, motionLaw, trails: trails ? trails.amount : 0 });
  for (const key of Object.keys(world)) delete world[key];
  Object.assign(world, fresh, heard ? { heard } : {}, readRock ? { readRock } : {});
  bornStamped.delete(world);
  return world;
}

/** The worlds whose birth a stamp has already told. */
const bornStamped = new WeakSet();

/** This frame's stamp, or null (no world standing, or a law that does not run the dish on the loop clock). */
export function cultureFrameStamp(world, { dtSec, held = false, nowMs = 0, law = LIVE_CLOCK_LAW } = {}) {
  if (!world || !cultureOnLoopClock(law)) return null;
  const rock = world.readRock ? world.readRock(nowMs) : null;
  const born = bornStamped.has(world) ? null : { seed: world.seed, motionLaw: world.motionLaw ?? 0 };
  bornStamped.add(world);
  return {
    ...(born ? { born } : {}),
    dtS: !held && Number.isFinite(dtSec) && dtSec > 0 ? dtSec : 0,
    room: { ...(world.heard || world.gait.room) },
    rock: rock ? { x: rock.x, y: rock.y, dial: rock.dial, radius: rock.radius } : null,
    trails: world.trails ? world.trails.amount : 0,
  };
}

/** Feed a world one stamp (live, or a take's recorded one). Returns how many fixed steps ran. */
export function stepCultureFrame(world, stamp) {
  if (!world || !stamp) return 0;
  setCultureRoom(world, stamp.room);
  setCultureTrails(world, stamp.trails);
  setCultureRock(world, stamp.rock);
  return advanceCultureWorld(world, stamp.dtS, CULTURE_CATCHUP_MAX_STEPS);
}

/**
 * A take's dish, one recorded stamp at a time: a stamp that carries `born` begins a new world, and every stamp steps the
 * one that stands. Returns the world to hand back with the next stamp; null while no birth has been seen (a capture that
 * began mid-session cannot rebuild its dish).
 */
export function replayCultureFrame(world, stamp) {
  if (!stamp) return world;
  const w = stamp.born ? bornCultureWorld(stamp.born) : world;
  if (w) stepCultureFrame(w, stamp);
  return w;
}

/**
 * The loop's one call: stamp the frame, feed the world, and return the keys to spread into the resolver input.
 * `takeStarts` = this is a take's first frame: the dish starts over, as the resolver does.
 */
export function feedCultureFrame(world, { takeStarts = false, ...frame }) {
  if (world && takeStarts && cultureOnLoopClock(frame.law)) restartCultureWorld(world);
  const culture = cultureFrameStamp(world, frame);
  if (!culture) return null;
  stepCultureFrame(world, culture);
  return { culture };
}
