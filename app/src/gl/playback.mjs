// playback.mjs — #1461 step 2: play a recorded take back through the live instrument.
//
// A take is the resolver's input sequence (performanceFile.mjs). The resolver is a pure function of it, so playing a
// take back is: hand the SAME inputs to the loop's resolver, one per frame. This module holds the take and the cursor;
// resolveTap.withResolveTap asks it to substitute the live frame's input (the seam: no change to the one-writer
// liveLoop), and the canvas panel overlays the recorded scene (layers, palette, params) on the store view the loop reads.
//
//   - one recorded frame per RESOLVED frame; the live loop's own pause (slowRender) holds the cursor and the picture
//   - seek(frame): a FRESH resolver, then the frames before the target are resolved without presenting (the resolver
//     carries swarm and feed state, so there is no shortcut: a checkpoint is a hash, not a snapshot)
//   - the personas are muted while it plays: App's frame tap is skipped (isPlaybackActive), and the recorded decisions
//     (homes, formed, limbs, traits, scaleMul) ride the recorded inputs exactly as they did live
import { replayInputs } from '../engine/kernel/replay/inputLog.js';
import { checkPerformance } from './performanceFile.mjs';
import { checkDrawLawStamp } from '../engine/drawBands.mjs'; // WEAVE DO1 (#2895): a take plays in its own draw order
import { checkMotionLawStamp } from '../engine/motionLaw.mjs'; // teamLab TL1.2 (#2733): a take plays under its own law
import { checkClockLawStamp, choreoBeatsOf, markClockOf } from '../engine/clockLaw.mjs';
import { checkGardenStamp } from '../engine/garden.js'; // GARDEN GD1 (#2837): a take plays under its own garden law // Beat clock BC2c (#2814): a take plays on its own clocks
import { checkColorModeStamp } from '../engine/colorMode.mjs'; // teamLab TL5.2 (#2747): a take plays in its own colour mode
import { sanitizeWorld } from '../data/world.js'; // #2104: a take's recorded world, stood back up in step 4
import { checkRouteRecord, routesAt } from './routeRecord.mjs';
import { checkGestureRecord, frozenAt } from './gestureRecord.mjs';
import { emit, Events } from '../composition/eventBus.js';
import { COLOR_MODES } from '../engine/colorMode.mjs'; // #2868: the set-level colour override
import { sanitizeStops } from '../engine/kernel/waypoints.mjs'; // #2980
import { MIX_DEFAULT, sanitizeMixSeconds } from './paletteMix.mjs'; // #2868: the timeline MIX's range

/** #2868 — the play timeline's MIX until someone sets one: 2 s (Matt, 2026-12-22). */
export const PLAYBACK_MIX_DEFAULT = MIX_DEFAULT;

/**
 * #2868 — the play timeline's own settings, for every take played on it (never saved with a take):
 *   mixSeconds  the one MIX its transitions run at (0–8 s, as the MIX control; the motion law's floor still binds)
 *   stops       how many points the marks pass through on each glide (0–3, waypoints.mjs; #2980)
 *   colorMode   null = each take plays its own stamped mode; 'FADE' | 'WASH' | 'INJECT' = that one for all of them
 */
const timeline = { mixSeconds: PLAYBACK_MIX_DEFAULT, stops: 0, colorMode: null };

/** The scene-defining fields of a recorded input that the loop's store view takes from the take while it plays. */
export const SCENE_KEYS = Object.freeze([
  'layers',
  'activeLayerId',
  'layerSnapshots',
  'seed',
  'seedOffsets',
  'paletteId',
  'paletteOverrides',
  'userPalettes',
  'layoutParams',
  'customAssets',
  'enabledAssets',
  'assetWeightOverrides',
  'assetAttach',
  'caGrid',
  'attractor',
  'dishPins',
  'lockedParams',
  'canvasW',
  'canvasH',
]);

let active = null; // { perf, frames, index, ended, pendingSeek, routes, gestures, gNext }
let frameTap = null;
/**
 * #1462 — observe each PLAYED frame: fn(frame, perf, { seeked }). Called once per frame the cursor plays (not while
 * held). The app uses it to re-publish the take's recorded persona decisions. One listener (or null); a throwing
 * listener is dropped.
 */
export function setPlaybackFrameTap(fn) {
  frameTap = typeof fn === 'function' ? fn : null;
}
const listeners = new Set();
const notify = () => {
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      /* a listener must not break the loop */
    }
  }
};

/** #2868 — set the play timeline's MIX (seconds). A glide under way keeps its length; the next one takes it. */
export function setPlaybackMix(seconds) {
  timeline.mixSeconds = sanitizeMixSeconds(seconds);
  notify();
  return timeline.mixSeconds;
}

/** #2980 — how many points the marks pass through on each glide of the timeline. The next glide takes it. */
export function setPlaybackStops(n) {
  timeline.stops = sanitizeStops(n);
  notify();
  return timeline.stops;
}

/** #2868 — one colour mode for the whole play timeline, or null to let each take play its own. */
export function setPlaybackColorMode(mode) {
  timeline.colorMode = COLOR_MODES.includes(mode) ? mode : null;
  notify();
  return timeline.colorMode;
}

/** #2868 — { mixSeconds, stops, colorMode }: the play timeline's settings. */
export const getPlaybackTimeline = () => ({ ...timeline });

/**
 * A recorded frame as the timeline plays it: under the take's own laws, its glides at the timeline's MIX when the take
 * was recorded for that (`sleight`, #2868), and the state wave that goes with the timeline's colour mode. The recorded
 * frame is never touched.
 */
function asPlayed(frame, a) {
  const out = { ...frame, motionLaw: a.motionLaw, drawLaw: a.drawLaw, garden: a.garden }; // TL1.2, DO1, GD1
  if (frame.sleight !== 1) return out;
  out.playbackMorph = { mixSeconds: timeline.mixSeconds, ...(timeline.stops ? { stops: timeline.stops } : {}) };
  if (timeline.colorMode === 'WASH') out.stateWave = true;
  else if (timeline.colorMode !== null) delete out.stateWave;
  return out;
}

/** Load a take and start from frame 0. Returns false for anything that is not a valid performance. */
export function startPlayback(perf) {
  let p;
  try {
    p = checkPerformance(perf);
  } catch {
    return false;
  }
  const frames = [];
  for (const input of replayInputs(p.inputs)) frames.push(input);
  if (frames.length !== p.frames) return false;
  // #1483 follow-up: a take that carries its route table plays through it (routeRecord.mjs); an older take, or a
  // malformed section, plays through the live table as before
  const routes = checkRouteRecord(p.routes);
  // #1802: a take that carries its gestures re-fires them (gestureRecord.mjs); an older take, or a malformed
  // section, fires none. The take's freeze state is asserted the moment it loads — it is the authority while
  // the take plays, and the loop may be sitting in a live state the take never had.
  const gestures = checkGestureRecord(p.gestures);
  // #2104 step 4 — the take's recorded world (step 3 stamped and validated it for exactly
  // this): it stands on the stage while the take plays. A take with no stamp was recorded
  // world-less and plays world-less (null), never under a leftover live world.
  const world = sanitizeWorld(p.world);
  // teamLab TL1.2 (#2733, R9) — the motion law the take was recorded under (absent = v0). The loop's resolver runs the
  // live law; every played frame names the take's own (input.motionLaw wins for that frame), so a v0 take played on a
  // v1 build moves exactly as it did, and a v1 take keeps its floors. checkPerformance already refused a bad stamp.
  const motionLaw = checkMotionLawStamp(p.motionLaw);
  const drawLaw = checkDrawLawStamp(p.drawLaw); // WEAVE DO1 (#2895): absent = 0, today's order
  // Beat clock BC2c (#2814, C6) — the clock law the take was recorded under (absent = v0). Its frames carry their own
  // frame-clock records (the resolver reads those); the overlay hands the law to the loop's frame clock, so the contract
  // side (GPU kinemes, phrases, the rig) counts the take's clock too — a v0 take on a v1 stage moves exactly as it did.
  const clockLaw = checkClockLawStamp(p.clockLaw);
  const garden = checkGardenStamp(p.garden); // GARDEN GD1 (#2837): absent = off (every take before GD1)
  // #2794 FILM — the render law the take was recorded under (absent = off). The overlay stands it up
  // for the whole take, never the live stage's leftover toggle.
  const film = p.film === true;
  // #2795 — the dither the take was recorded under (absent = 'bayer'). The overlay stands it up
  // for the whole take, never the live stage's leftover setting; the mask slice follows the
  // played frame, so a replay resolves with the same mask the take was recorded with.
  const dither = p.dither === 'stbn' ? 'stbn' : 'bayer';
  // teamLab TL5.2 (#2747) — the colour mode the take was played in (absent = FADE), the authority while it plays.
  const colorMode = checkColorModeStamp(p.colorMode);
  active = {
    perf: p,
    frames,
    index: 0,
    ended: false,
    pendingSeek: 0,
    routes,
    gestures,
    gNext: 0,
    world,
    motionLaw,
    drawLaw,
    clockLaw,
    garden,
    film,
    dither,
    colorMode,
  };
  if (gestures) {
    emit(Events.ACCUM_GESTURE, { action: 'freeze', value: frozenAt(gestures, 0) }, { cause: 'playback' });
  }
  notify();
  return true;
}

/** One recorded gesture back onto the bus, stamped as playback so a recording take never records it again. */
function emitGestureEntry(e) {
  const payload = e[1] === 'freeze' ? { action: 'freeze', value: e[2] } : { action: e[1] };
  emit(Events.ACCUM_GESTURE, payload, { cause: 'playback' });
}

/**
 * Fire the take's gestures due at `playedIndex`. Linear play fires each event as its frame arrives. A rewind
 * (a seek, or the load itself) skips the frames before the landing frame: their momentaries are gone with
 * them, but the freeze STATE they set is not — assert the state in force at the landing frame first, then
 * let the landing frame's own events fire.
 */
function fireGestures(a, playedIndex, rewound) {
  const evs = a.gestures.events;
  if (rewound) {
    a.gNext = 0; // the cursor restarts: events past the landing frame must fire again as play re-reaches them
    while (a.gNext < evs.length && evs[a.gNext][0] < playedIndex) a.gNext += 1;
    emit(Events.ACCUM_GESTURE, { action: 'freeze', value: frozenAt(a.gestures, playedIndex) }, { cause: 'playback' });
  }
  while (a.gNext < evs.length && evs[a.gNext][0] <= playedIndex) {
    emitGestureEntry(evs[a.gNext]);
    a.gNext += 1;
  }
}

/** Leave playback: the live instrument is back on the next frame. */
export function stopPlayback() {
  if (!active) return;
  active = null;
  notify();
}

export function isPlaybackActive() {
  return active !== null;
}

/** { frame, total, ended, perf } or null. */
export function getPlayback() {
  if (!active) return null;
  const { index, frames, ended, perf } = active;
  return { frame: index, total: frames.length, ended, perf, onTimeline: frames[0].sleight === 1 }; // #2868
}

/** Jump to a frame: a fresh resolver replays up to it on the next resolve (no presenting). */
export function seekPlayback(frame) {
  if (!active) return false;
  const f = Math.max(0, Math.min(active.frames.length - 1, Math.floor(Number(frame) || 0)));
  active.pendingSeek = f;
  active.index = f;
  active.ended = false;
  notify();
  return true;
}

export function subscribePlayback(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * The seam. Called by the resolver wrapper with the loop's LIVE input. Returns null when not playing, else
 * { input, rewindTo, catchUp } : the input to resolve now, and (after a seek) the fresh-resolver catch-up frames.
 */
export function playbackStep(liveInput) {
  if (!active) return null;
  const a = active;
  let catchUp = null;
  let rewind = false;
  if (a.pendingSeek !== null) {
    rewind = true;
    catchUp = a.frames.slice(0, a.pendingSeek).map((f) => asPlayed(f, a)); // under the take's laws
    a.pendingSeek = null;
  }
  const held = !!(liveInput && liveInput.slowRender); // the loop's own pause / shed: hold the cursor and the picture
  const playedIndex = Math.min(a.index, a.frames.length - 1);
  const recorded = a.frames[playedIndex];
  if (!held && frameTap !== null) {
    try {
      frameTap(playedIndex, a.perf, { seeked: rewind });
    } catch {
      frameTap = null;
    }
  }
  // #1802 — the take's gestures re-fire as their frames play (held frames hold them too, with the picture).
  if (!held && a.gestures) fireGestures(a, playedIndex, rewind);
  const base = held ? { ...recorded, slowRender: true } : recorded;
  // #2104 step 4 — a take recorded since worlds ride the resolve input carries its world per
  // frame (a landing mid-take replays exactly); an older stamped take's frames carry none,
  // so the stamp fills in. The recorded frame object is never mutated.
  const withWorld = base.world !== undefined ? base : { ...base, world: a.world };
  const input = asPlayed(withWorld, a);
  if (!held) {
    if (a.index < a.frames.length - 1) {
      a.index += 1;
    } else if (!a.ended) {
      a.ended = true;
      notify();
    }
  }
  return { input, rewind, catchUp };
}

/** The store view the loop reads, with the take's scene laid over it while it plays. Identity when not playing. */
export function overlayScene(state) {
  if (!active || !state) return state;
  const rec = active.frames[Math.min(active.index, active.frames.length - 1)];
  const out = { ...state };
  for (const k of SCENE_KEYS) if (rec[k] !== undefined) out[k] = rec[k];
  // #2104 step 4 — the loop's other world readers (the contract, the ground) see the same
  // world the resolver sees: the playing frame's own when it carries one, else the take's
  // stamp, else none — a take never plays under the live stage's leftover world.
  out.world = rec.world !== undefined ? rec.world : active.world;
  out.stageClear = rec.stageClear ?? 0; // persona plan step 6: the take's own cut, never the live stage's
  out.soundHush = rec.soundHush ?? 0; // step 7: and how far his hush had gone, with the part that led
  out.soundLead = rec.soundLead ?? null;
  out.stageKept = rec.stageKept ?? []; // and who stayed
  out.film = active.film; // #2794 — a take plays under its own render law, absent stamp = off
  out.dither = active.dither; // #2795 — a take plays under its own dither, absent stamp = 'bayer'
  if (active.routes) out.audioRoutes = routesAt(active.routes, active.index); // the take's routes, not today's
  // teamLab TL5.2 (#2747) — the take's colour mode and motion law, not today's: a stamped WASH take washes on replay even
  // while the live setting is FADE (and an unstamped take plays FADE), and a v0 take washes Euclidean (liveLoop reads
  // both for the tint machines).
  // #2868: a take recorded for the play timeline takes the timeline's colour mode when one is set, and its MIX.
  const onTimeline = rec.sleight === 1;
  out.colorMode = (onTimeline && timeline.colorMode) || active.colorMode;
  if (onTimeline) out.paletteMixSeconds = timeline.mixSeconds;
  out.motionLaw = active.motionLaw;
  out.markLaw = rec.markLaw === undefined ? 0 : rec.markLaw; // gl/markSeed.mjs: a take from before the law keeps its position seeds
  out.crookedLate = rec.crookedLate;
  out.calm = rec.calm ?? 0;
  out.growSince = rec.growSince; // GROW (gl/growLaw.mjs): beats since the big moment that is still redrawing the marks
  out.markClock = markClockOf(rec.frameClock, rec.choreo); // GROW, WAVE and COUNT read the bar the take was on, not the room's
  out.coast = rec.coast ?? 1; // gl/stageBreath.mjs: the take slows where it slowed, whatever the room hears now
  out.gardenLaw = active.garden; // #3060: whether LIFE sways the whole picture or is the breeze's dial
  out.choreo = rec.choreo; // and what CHOREO was asked for on this frame, at the take's own beat
  out.motionBeats = choreoBeatsOf(rec.frameClock);
  out.drawLaw = active.drawLaw; // WEAVE DO3 (#2897): the contract's FLOOR follows the take's draw law, absent stamp = 0
  out.clockLaw = active.clockLaw; // Beat clock BC2c (#2814): the loop's frame clock ticks the take's law, absent stamp = v0
  // BC4 (#2816): the loop's own tick runs at the tempo the take's clock had on this frame: no live tempo, glide or tap bends it
  if (Number.isFinite(rec.frameClock?.bpm)) {
    out.beatBpm = rec.frameClock.bpm;
    out.beatBpmBy = 'take'; // the live clock takes the store's BPM back at once when the take stops
    out.beatTap = null;
  }
  // Beat clock BC3 (#2815): the assemble trigger fold reads only the counters, so the take's law rides them
  if (out.breakSeq) out.breakSeq = { ...out.breakSeq, law: active.clockLaw };
  return out;
}
