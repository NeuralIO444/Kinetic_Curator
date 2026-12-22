// resolveTap.mjs — #1353 step 2: the one place the live loop's frame inputs can be observed.
//
// liveLoop hands every frame's `input` to the resolver. A performance is exactly that input sequence (the resolver is
// a pure function of it: liveResolve.determinism.selfcheck.mjs). This module is the tap: liveLoop builds its resolver
// through withResolveTap(createLiveResolver), so every resolveLayers(input) call passes its input through tapResolveInput(input) first,
// and whoever wants the stream registers a listener. With no listener it is a single null check and the very same
// resolver call, so the live path is unchanged.
//
// A listener must never break the frame: it runs inside try/catch, and a throwing listener is dropped (reported
// once) rather than taking the instrument down.
import { playbackStep, getPlayback } from './playback.mjs'; // #1461 step 2

let listener = null;

/** Register the one listener (or null to remove it). Returns the previous listener. */
export function setResolveTap(fn) {
  const prev = listener;
  listener = typeof fn === 'function' ? fn : null;
  return prev;
}

/** Called for EVERY resolver call, including frames liveLoop later rejects (the resolver's state advanced). */
export function tapResolveInput(input) {
  if (listener === null) return;
  try {
    listener(input);
  } catch (e) {
    listener = null;
    console.warn('[resolveTap] listener threw and was removed:', e && e.message ? e.message : e);
  }
}

let outputListener = null;

/** Register the one OUTPUT listener (or null). It sees what the resolver returned for the input just tapped. */
export function setResolveOutputTap(fn) {
  const prev = outputListener;
  outputListener = typeof fn === 'function' ? fn : null;
  return prev;
}

/** Called after every resolver call with its result. Same rule: a throwing listener is dropped, never fatal. */
export function tapResolveOutput(output) {
  if (outputListener === null) return;
  try {
    outputListener(output);
  } catch (e) {
    outputListener = null;
    console.warn('[resolveTap] output listener threw and was removed:', e && e.message ? e.message : e);
  }
}

let frameListener = null;

/**
 * Register the one FRAME listener (or null): fn(input, output) after every resolver call, for a reader that needs
 * both together (dish pressure counts the marks the resolver placed around the input's pins). Separate from the
 * two taps above, which belong to the performance recorder. Same rule: a throwing listener is dropped.
 */
export function setResolveFrameTap(fn) {
  const prev = frameListener;
  frameListener = typeof fn === 'function' ? fn : null;
  return prev;
}

// #1694 slice 1 — the creature decision providers that used to live here (formed / limbs / traits /
// hosted / pressure, registered by App from curator/formationLive.js) are RETIRED: the resolver owns
// the spawn channel now and publishes its decisions itself (gl/liveResolve.mjs getLastSpawnDecisions),
// and the loop stamps them on the next frame's input. Nothing registers or reads providers any more.

let swapListener = null;

/**
 * #1367 — register the one resolver-SWAP listener (or null): it fires whenever withResolveTap replaces
 * the inner resolver (a requested reset, a playback rewind), BEFORE the next frame is resolved by the
 * new one. A listener that carries resolver history (the retroactive capture ring) clears itself here:
 * a snapshot taken from the old resolver can never seed a take across the swap. Same rule as the other
 * taps: a throwing listener is dropped, never fatal.
 */
export function setResolverSwapListener(fn) {
  const prev = swapListener;
  swapListener = typeof fn === 'function' ? fn : null;
  return prev;
}

function notifyResolverSwap() {
  if (swapListener === null) return;
  try {
    swapListener();
  } catch (e) {
    swapListener = null;
    console.warn('[resolveTap] swap listener threw and was removed:', e && e.message ? e.message : e);
  }
}

let snapshotter = null;

/** #1367 — a snapshot of the live resolver's state, or null when no loop is running / it cannot. */
export function snapshotLiveResolver() {
  if (snapshotter === null) return null;
  try {
    return snapshotter();
  } catch {
    return null;
  }
}

let resetRequested = false;

/** #1949 — the input the resolver actually ran this frame: a take's recorded input during playback, else the live one. */
let lastInput = null;
export function lastResolvedInput() {
  return lastInput;
}

let playedFrame = null;

/**
 * #2795 — the played index of the take frame the last step through the tap presented, or null
 * while no take is playing. The step resolves the frame the cursor points at and only then moves
 * on — it steps past the frame (linear play), holds on it (the loop's own pause/shed) or sits on
 * it (the end) — so the played index is the cursor's position when the step began. The tap is the
 * one seat that sees both sides of the step, which is why this translation lives here and not in
 * the loop. A seek's catch-up frames resolve inside the step, never through this cache: the frame
 * a seek presents is its target, the cursor's position when that step began.
 */
export function takeFrame() {
  return getPlayback() ? playedFrame : null;
}

/**
 * Ask for a FRESH resolver before the next frame (#1353 step 4: `rec` restarts the scene). A performance replays
 * from a fresh resolver, so a take has to begin on one: the swarm, the feed delay, the shared scent and the morph
 * ledgers all carry state a file that starts mid-session could not reproduce. The swap happens at the top of the
 * next resolveLayers call, before the input is tapped, so the first recorded frame is the fresh resolver's first.
 */
export function requestResolverReset() {
  resetRequested = true;
}

let nextAside = false;

/**
 * The next resolve is not a frame of the stage: an export taken while a layer fades shows what was chosen, which is not
 * what the stage is drawing. The stage keeps its own state, and no take or ring records the frame.
 */
export function resolveNextAside() {
  nextAside = true;
}

/**
 * The live loop's resolver, with its inputs and outputs observable and a restart on request. Takes the FACTORY (so
 * it can build a fresh one), and exposes exactly what the loop uses: resolveLayers and dispose. resolveLayers hands
 * the SAME input object to the resolver and returns the same result.
 */
export function withResolveTap(createResolver) {
  if (typeof createResolver !== 'function')
    throw new TypeError('[resolveTap] withResolveTap needs the resolver factory');
  let inner = createResolver();
  // #1367 — snapshot whoever is current: the delegate reads `inner` at call time, so it follows swaps.
  snapshotter = () => (inner && typeof inner.snapshotState === 'function' ? inner.snapshotState() : null);
  // resolveNextAside: a twin of the resolver answers and is thrown away.
  const resolveAside = (input) => {
    const twin = createResolver();
    try {
      const snap = typeof inner.snapshotState === 'function' ? inner.snapshotState() : null;
      if (snap && typeof twin.restoreState === 'function') twin.restoreState(snap);
      lastInput = input;
      return twin.resolveLayers(input);
    } finally {
      if (typeof twin.dispose === 'function') twin.dispose();
    }
  };
  return {
    resolveLayers(liveInput) {
      if (nextAside) {
        nextAside = false;
        return resolveAside(liveInput);
      }
      // #1461 step 2 — playing a take: the recorded input replaces the live one, one per resolved frame. After a seek
      // the resolver starts fresh and the frames before the target are resolved here without presenting.
      const cursor = getPlayback(); // #2795: read before the step — the step moves it
      const pb = playbackStep(liveInput);
      playedFrame = pb && cursor ? cursor.frame : null; // #2795: the frame this step presented
      let input = liveInput;
      if (pb) {
        input = pb.input;
        if (pb.rewind) {
          if (typeof inner.dispose === 'function') inner.dispose();
          inner = createResolver();
          resetRequested = false;
          notifyResolverSwap();
          for (const f of pb.catchUp) inner.resolveLayers(f);
        }
      }
      if (resetRequested) {
        resetRequested = false;
        if (typeof inner.dispose === 'function') inner.dispose();
        inner = createResolver();
        notifyResolverSwap();
      }
      lastInput = input; // #1949 — the frame's effective input (the contract reads the room's codes from it)
      if (!pb) tapResolveInput(input); // a take being played is never re-recorded
      const output = inner.resolveLayers(input);
      if (!pb) tapResolveOutput(output);
      if (frameListener !== null && !pb) {
        try {
          frameListener(input, output);
        } catch (e) {
          frameListener = null;
          console.warn('[resolveTap] frame listener threw and was removed:', e && e.message ? e.message : e);
        }
      }
      return output;
    },
    dispose() {
      if (typeof inner.dispose === 'function') inner.dispose();
    },
    // #2950/#2957: the test still rewinds the loop clock; the morphs under way are stamped again
    restamp(at) {
      if (inner && typeof inner.restamp === 'function') inner.restamp(at);
    },
    // GARDEN GD8 (#2844): the governor's sensor, read from whoever is current (it follows swaps, like the snapshotter)
    gardenAwake() {
      return !!(inner && typeof inner.gardenAwake === 'function' && inner.gardenAwake());
    },
    // #2986: where the last resolve stood its GARDEN marks — the loop reads the water there for the next frame's stamp
    gardenMarks() {
      return inner && typeof inner.gardenMarks === 'function' ? inner.gardenMarks() : [];
    },
  };
}
