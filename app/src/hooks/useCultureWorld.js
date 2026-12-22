import { LIVE_MOTION_LAW } from '../engine/motionLaw.mjs';
import { useEffect, useRef } from 'react';
import { useStore } from '../state/store.js';
import {
  createCultureWorld,
  advanceCultureWorld,
  setStandingCultureWorld,
  standingCultureWorld,
  castCultureTake,
  setCultureTrails,
  setCultureRock,
} from '../engine/cultureWorld.mjs';
import { CULTURE_TAKE_SHEET } from '../engine/cultureLab.mjs';
import { CULTURE_SWARM_WORLD_W, CULTURE_SWARM_WORLD_H } from '../engine/cultureSwarm.mjs';
import { OBSTACLE_RADIUS, clampObstacle } from '../engine/obstacle.mjs';
import { peekPointer } from '../engine/pointerBus.mjs';
import { peekHandSample } from '../engine/handBus.mjs';
import { startCultureRoom } from '../curator/cultureRoomLive.js';
import { cultureOnLoopClock, noteCultureRoom } from '../engine/cultureClock.mjs'; // Beat clock BC6 (#2818)

// CULTURE Phase 0 — the app shell's seam for the dish gate (state.cultureDish, carried by
// the project document only while on). While the gate is ON, the shell owns one CULTURE
// world, which the stage loop feeds (Beat clock BC6 #2818); the world's own scheduler turns
// that into fixed 120 Hz steps (engine/cultureWorld.mjs). While the gate is OFF — the
// default, and every project that predates the gate — this hook creates nothing, starts
// no rAF, and costs nothing: the stage is exactly the stage it was. A seed change rebuilds
// the world — the Lab casts fresh each take (spec §4 Q2): no standing zoo survives it.
//
// Phase 5A — citizens immigrate THROUGH this gate: a world born here is cast at birth
// (castCultureTake — the Lab's door), so the first citizen lives in the dish only while
// the gate is on. Nothing is drawn: the world has no render path yet.
//
// Phase 5B — the take sheet casts the dish creatures and then the flagship moths (cultureLab
// CULTURE_TAKE_SHEET).
//
// Phase 5C — the take sheet adds two strandbeests; and the live room: while the gate is on the shell
// starts the room bridge (curator/cultureRoomLive.js), so the dish's room reads the stage's own audio
// and beat analysis and the citizens wear their gaits on the beat. Gate off, nothing subscribes.
//
// The effect's body is runCultureShell, exported so the gate is pinned by a selfcheck
// (hooks/useCultureWorld.selfcheck.mjs) — the hook only hands it the store's gate.

// teamLab TL6.3 — the performer as a rock in the dish: each frame the shell hands the world the performer's place and the OBSTACLE and
// RADIUS dials (the active layer's, TL6.2's own), and the world deals its rock currents from them (setCultureRock).

/** A hand sample the tracker has not replaced for this long is a hand it stopped reporting (the handBus mirror's freshness rule). */
export const HAND_STALE_MS = 250;

/**
 * TL6.3: the performer's place in the dish for this frame, or null. `read()` gives { dial, radius, handOn, canvasW } from the store. At a dial
 * of 0 nothing else is read. A fresh hand outranks the pointer, as on the stage. Places map by canvas fraction onto the dish's
 * extent, and RADIUS (canvas px) by the width, so the rock covers the same share of both.
 */
export function createDishRock(read) {
  let sample = null;
  let since = 0;
  return (now) => {
    const { dial, radius, handOn, canvasW } = read();
    if (clampObstacle(dial) === 0) return null;
    const pointer = peekPointer();
    const hand = handOn ? peekHandSample() : null;
    if (hand !== sample) {
      sample = hand;
      since = now;
    }
    const at = hand && hand.present && now - since < HAND_STALE_MS ? hand : pointer;
    if (!at) return null;
    return {
      x: at.nx * CULTURE_SWARM_WORLD_W,
      y: at.ny * CULTURE_SWARM_WORLD_H,
      dial,
      radius: ((radius ?? OBSTACLE_RADIUS) * CULTURE_SWARM_WORLD_W) / canvasW,
    };
  };
}

/**
 * The shell's one effect, as a pure-ish function of (gate, seed, host): gate OFF → no world, no
 * cast, no frame request, the standing world cleared; gate ON → a fresh world, cast at birth,
 * registered as standing and fed from the host's frame clock. `host` supplies
 * requestAnimationFrame / cancelAnimationFrame (the window's, in the app) and an optional
 * `onWorld(world | null)` the hook uses to keep its ref, and an optional `listen` (the bus's `on`, the
 * room bridge's subscription door — a suite hands in its own), and an optional `rock(now)` (TL6.3: the performer's place in the
 * dish, or null; absent = none), and an optional `law` (the clock law; absent = the live law). Returns the cleanup (or
 * undefined).
 */
export function runCultureShell(on, seed, host) {
  const onWorld = host.onWorld || (() => {});
  if (on !== true) {
    onWorld(null);
    setStandingCultureWorld(null);
    return undefined;
  }
  // teamLab TL4.3 (#2744): the dish's beasts write the shared trail record while the TRAILS dial is up (host.trails, 0..1; absent = 0 = off)
  const world = createCultureWorld({ seed, motionLaw: LIVE_MOTION_LAW, trails: host.trails || 0 }); // teamLab TL1.3 (#2734): the live dish steps under the live law
  castCultureTake(world, CULTURE_TAKE_SHEET);
  onWorld(world);
  setStandingCultureWorld(world);
  // Beat clock BC6 (#2818): under the loop law the stage's loop feeds this world (engine/cultureClock.mjs), so the shell
  // runs no rAF; the room bridge only notes what it hears, and the loop reads the rock through `readRock`.
  const onLoop = cultureOnLoopClock(host.law);
  if (onLoop && host.rock) world.readRock = host.rock;
  // the live room (slice C): subscribed only here, after the gate's refusal above — gate off, nothing listens
  const stopRoom = startCultureRoom(world, {
    ...(host.listen ? { listen: host.listen } : {}),
    ...(onLoop ? { setRoom: noteCultureRoom } : {}),
  });
  let raf = 0;
  let last = null;
  const tick = (now) => {
    if (host.rock) setCultureRock(world, host.rock(now)); // TL6.3 (#2748)
    if (last !== null) advanceCultureWorld(world, Math.max(0, (now - last) / 1000));
    last = now;
    raf = host.requestAnimationFrame(tick);
  };
  if (!onLoop) raf = host.requestAnimationFrame(tick);
  return () => {
    if (!onLoop) host.cancelAnimationFrame(raf);
    stopRoom();
    // Clear only what is still this world's: a newer world, once registered, stays standing.
    if (standingCultureWorld() === world) {
      onWorld(null);
      setStandingCultureWorld(null);
    }
  };
}

export function useCultureWorld() {
  const on = useStore((s) => s.cultureDish === true);
  const seed = useStore((s) => s.seed);
  const trails = useStore((s) => s.layoutParams?.trails ?? 0); // teamLab TL4.3 (#2744): the TRAILS dial
  const ref = useRef(null);

  useEffect(
    () =>
      runCultureShell(on, seed, {
        requestAnimationFrame: (f) => requestAnimationFrame(f),
        cancelAnimationFrame: (id) => cancelAnimationFrame(id),
        onWorld: (w) => {
          ref.current = w;
        },
        rock: createDishRock(() => {
          const s = useStore.getState();
          const { obstacle, obstacleRadius } = s.layoutParams || {};
          return { dial: obstacle, radius: obstacleRadius, handOn: s.handEnabled === true, canvasW: s.canvasW };
        }),
        trails: useStore.getState().layoutParams?.trails ?? 0, // read at birth: the dial's own effect below moves it after
      }),
    [on, seed],
  );

  // the dial moves the standing world's record on and off without rebuilding the world (the cast is the Lab's, not ours)
  useEffect(() => {
    if (ref.current) setCultureTrails(ref.current, trails);
  }, [trails]);

  return ref;
}
