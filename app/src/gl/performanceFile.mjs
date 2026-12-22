// performanceFile.mjs — #1353 step 3: the performance file and the replayer that proves it.
//
// A performance is the live resolver's input sequence (kernel/replay/inputLog.js), plus checkpoints: every frame's
// OUTPUT is folded into a running hash chain, and the chain is stored every CHECKPOINT_EVERY frames (the take ends on
// its last checkpoint), so every single frame is covered. Replaying the inputs through a fresh
// resolver must land on every checkpoint. That is "replay matches the live run", checked, not assumed.
//
// DETAIL IS PER MACHINE (Matt, 2026-10-11). The file is the artist's intent. The keys in MACHINE_KEYS describe the
// machine that recorded it (how much detail its governor shed, its canvas, its OS motion preference). They are in
// the file as a NOTE: verification replays them as recorded, because that is the only way to prove the replay is
// exact; any future playback must take them from the machine doing the playing. Known limit, written down here so
// it is not discovered later: `slowRender` mixes the governor's slow-render state with the artist's PAUSE (liveLoop
// passes `slowRender || !running`), so a future playback has to record `running` separately before it can split them.
//
// The stored form is gzip of JSON text, through the Web Streams API (the same code in the browser and in Node).
import { createLiveResolver, checkResolverSnapshot } from './liveResolve.mjs';
import { createInputLog, replayInputs, INPUT_LOG_VERSION } from '../engine/kernel/replay/inputLog.js';
import { KERNEL_VERSION } from '../engine/kernel/version.js';
import {
  currentSimStamp,
  checkSimStamp,
  unrunnableSimBackends,
  DEFAULT_SIM_BACKENDS,
} from '../engine/kernel/simBackends.js';
import { sanitizeWorld } from '../data/world.js';
import { LIVE_MOTION_LAW, motionLawStamp, checkMotionLawStamp } from '../engine/motionLaw.mjs';
import { LIVE_DRAW_LAW, drawLawStamp, checkDrawLawStamp } from '../engine/drawBands.mjs'; // WEAVE DO0 (#2894)
import { LIVE_CLOCK_LAW, clockLawStamp, checkClockLawStamp } from '../engine/clockLaw.mjs'; // Beat clock BC1 (#2813) / BC2c (#2814)
import { LIVE_GARDEN_LAW, gardenStamp, checkGardenStamp } from '../engine/garden.js'; // GARDEN GD0 (#2836)
import { colorModeStamp, checkColorModeStamp } from '../engine/colorMode.mjs'; // teamLab TL5.2 (#2747)

export const PERFORMANCE_FORMAT = 'kc-performance';
// Version 3 (#2178, Matt's clean-break ruling on the issue): the ferrofluid's body left the
// resolver's hashed output for a GPU channel, so a version-2 take containing fluid frames
// can never land on its checkpoints again — v2 files retire with no legacy replay path
// (parse stays fail-closed on the mismatch). Version 2 was itself the #2104 world record's
// bump; the break discipline is the same: a take format changes only by a ruling, and the
// ruling is recorded where the version lives.
// Version 4 (#2178 channel 3, the decoupled finer fluid grid; coordinator ruling at publish
// under Matt's 2026-11-29 full-auto grant, on his 2026-11-15 clean-break precedent for this
// subsystem): the stage snapshot's fluid state rider now carries the kernel-grid field
// (192×108, 20,736 numbers per phase instead of the dish grid's 5,184), so a version-3 take
// whose snapshot rides the old shape can never restore — v3 files retire with no legacy
// replay path, the same clean break as 2 → 3.
export const PERFORMANCE_VERSION = 4;
export const CHECKPOINT_EVERY = 60;
/** Recording stops here (and says so): 20 minutes at 60 fps. A longer take is a new file. */
export const MAX_FRAMES = 60 * 60 * 20;
/** Inputs that describe the recording MACHINE, not the performance. A note, never an instruction (see header). */
export const MACHINE_KEYS = Object.freeze([
  'quality',
  'perfTier1',
  'assetThin',
  'perfClampOverride',
  'slowRender',
  'reducedMotion',
  'canvasW',
  'canvasH',
  'travelIpadClass', // #1574 Q2 — the recording machine's device class, which the traveler budget reads
]);

export class PerformanceFileError extends Error {
  constructor(message) {
    super(`[performance] ${message}`);
    this.name = 'PerformanceFileError';
  }
}

// ── the frame hash: a walk of the resolver's output, folded into two 32-bit lanes ─────────────────────────────────
// Built to run EVERY frame while recording, so it is cheap: numbers are folded as their raw IEEE-754 bits (exact,
// so -0 differs from 0 and one ulp is a different hash; no number-to-text conversion), and object keys are visited
// in their own order (no sort). That makes the hash depend on key order, which is fine for its one job: the live
// run and its replay go through the same resolver code and build their objects the same way. It is not
// cryptographic (it guards against drift, not forgery) and it is identical in the browser and in Node.
const F64 = new Float64Array(1);
const U32 = new Uint32Array(F64.buffer);
let ha = 0;
let hb = 0;
function word(w) {
  ha = Math.imul(ha ^ w, 0x01000193);
  hb = (Math.imul(hb ^ w, 0x85ebca6b) ^ (hb >>> 13)) | 0;
}
function str(s) {
  for (let i = 0; i < s.length; i++) word(s.charCodeAt(i));
  word(0x1f000000 | s.length);
}
function walk(v, depth) {
  if (v === null || v === undefined) {
    word(0xa0000000);
    return;
  }
  const t = typeof v;
  if (t === 'number') {
    F64[0] = v;
    word(U32[0]);
    word(U32[1]);
    return;
  }
  if (t === 'string') {
    word(0xa0000002);
    str(v);
    return;
  }
  if (t === 'boolean') {
    word(v ? 0xa0000003 : 0xa0000004);
    return;
  }
  if (t === 'function') {
    word(0xa0000005);
    return;
  }
  if (depth > 12) {
    word(0xa0000006);
    return;
  }
  if (Array.isArray(v) || ArrayBuffer.isView(v)) {
    word(0xa0000007);
    for (let i = 0; i < v.length; i++) walk(v[i], depth + 1);
    word(0xa0000008 ^ v.length);
    return;
  }
  word(0xa0000009);
  for (const k in v) {
    if (Object.prototype.hasOwnProperty.call(v, k)) {
      str(k);
      walk(v[k], depth + 1);
    }
  }
  word(0xa000000a);
}
const hex8 = (n) => (n >>> 0).toString(16).padStart(8, '0');

/** Hash of one resolver output (16 hex chars). */
export function frameHash(output) {
  ha = 0x811c9dc5;
  hb = 0x9e3779b9;
  walk(output, 0);
  return hex8(ha) + hex8(hb);
}

/**
 * A running chain over EVERY frame: chain' = mix(chain, frame). A checkpoint stores the chain, so one differing
 * frame anywhere before it changes it. Sampling a hash only every N frames would miss a one-frame difference.
 *
 * The chain's whole state is its two 32-bit lanes, so a chain VALUE is also a chain SEED (#1367): pass one to
 * resume the chain exactly where another run left it. That is what lets a take begin mid-session — its first
 * checkpoint covers every frame before it, through the seed, without storing them.
 */
export function createHashChain(seedValue = null) {
  let ca = 0x2545f491;
  let cb = 0x6c62272e;
  if (seedValue != null) {
    if (typeof seedValue !== 'string' || !/^[0-9a-f]{16}$/.test(seedValue)) {
      throw new PerformanceFileError(`chain seed must be a chain value (16 hex chars), got ${String(seedValue)}`);
    }
    ca = parseInt(seedValue.slice(0, 8), 16) | 0;
    cb = parseInt(seedValue.slice(8, 16), 16) | 0;
  }
  return {
    /** Fold one resolver output into the chain. */
    push(output) {
      ha = ca ^ 0x811c9dc5;
      hb = cb ^ 0x9e3779b9;
      walk(output, 0);
      ca = ha;
      cb = hb;
    },
    value: () => hex8(ca) + hex8(cb),
  };
}

/**
 * #1367 — the optional take section that lets a performance begin mid-session: the resolver snapshot at the
 * frame boundary where the take's input log begins, the chain value at that boundary (the seed the take's
 * checkpoints continue from), and the session frame the boundary sat at. Validated fail-closed, shared by
 * the recorder (which refuses to build a malformed section) and checkPerformance (which refuses to read one).
 */
function checkInitialState(s) {
  if (!s || typeof s !== 'object' || Array.isArray(s)) throw new PerformanceFileError('initialState must be an object');
  if (!Number.isInteger(s.atFrame) || s.atFrame < 0)
    throw new PerformanceFileError('initialState.atFrame must be a non-negative integer');
  if (typeof s.chainSeed !== 'string' || !/^[0-9a-f]{16}$/.test(s.chainSeed))
    throw new PerformanceFileError('initialState.chainSeed must be a chain value (16 hex chars)');
  if (!checkResolverSnapshot(s.snapshot))
    throw new PerformanceFileError('initialState.snapshot is not a resolver snapshot');
  return s;
}

/**
 * #2104 step 3 — the optional world section: the world the take was dealt under, stamped at the
 * take's start (the recorder's `world` option, or the retro ring's boundary sample). The recorder
 * only ever writes the door's own output (data/world.js sanitizeWorld), so a stored world must be
 * a fixed point of that door — same shape, same values, no extra keys; anything else is not a
 * world this instrument dealt, and the file is refused, fail-closed like initialState above.
 * Shared by the recorder and the retro ring (which refuse to build a malformed section by
 * construction) and checkPerformance (which refuses to read one).
 */
function checkWorld(w) {
  if (!w || typeof w !== 'object' || Array.isArray(w)) throw new PerformanceFileError('world must be a world record');
  const f = w.finish;
  const clean = sanitizeWorld(w);
  if (
    !clean ||
    !f ||
    typeof f !== 'object' ||
    Array.isArray(f) ||
    Object.keys(w).length !== 5 ||
    Object.keys(f).length !== 1 ||
    clean.chapter !== w.chapter ||
    clean.ground !== w.ground ||
    clean.ink !== w.ink ||
    clean.boilFps !== w.boilFps ||
    clean.finish.grain !== f.grain
  )
    throw new PerformanceFileError('world is not a world record in its door shape');
  return w;
}

/**
 * Recorder. Feed it every frame's input, then that frame's output, in order (the two taps in resolveTap.mjs do
 * exactly that). `finish()` returns the performance object.
 *
 * With `initialState` (#1367) the recorder begins mid-session: its chain resumes from the section's seed, and
 * `finish()` emits the section, so the take verifies from the snapshot instead of from launch. Without it the
 * recorder is exactly the from-launch recorder it always was, and the file carries no section.
 */
export function createPerformanceRecorder({
  checkpointEvery = CHECKPOINT_EVERY,
  maxFrames = MAX_FRAMES,
  initialState = null,
  world = null,
  motionLaw = LIVE_MOTION_LAW,
  drawLaw = LIVE_DRAW_LAW, // WEAVE DO0 (#2894): the draw law the take paints under (0 = today's order, absent)
  garden = LIVE_GARDEN_LAW, // GARDEN GD0 (#2836): the GARDEN law the take plays under (0 = off, absent)
  clockLaw = LIVE_CLOCK_LAW, // Beat clock BC2c (#2814): the clock law the take runs under (0 = today's clocks, absent)
  film = false,
  dither = 'bayer',
  colorMode = 'FADE',
} = {}) {
  if (initialState != null) checkInitialState(initialState);
  // teamLab TL1.1 (#2732, R9) — the motion law the take runs under, read once at its start and stamped by finish().
  // Default: the law the stage runs (LIVE_MOTION_LAW, 0 until TL1.2–TL1.4 wire v1). The stamp is empty for v0.
  const stampedMotionLaw = motionLawStamp(motionLaw);
  // WEAVE DO0 (#2894, C-A) — the draw law, read once at the take's start. Empty for 0 (today's order), so every take is
  // exactly what it always was until DO1 moves LIVE_DRAW_LAW to 1; then a take names the band order it was painted in.
  const stampedDrawLaw = drawLawStamp(drawLaw);
  // GARDEN GD0 (#2836, §3) — the GARDEN law, read once at the take's start. Empty for 0 (off), so every take is exactly
  // what it always was until GD1 puts the garden on stage; then a take names the behaviour law it was played under.
  const stampedGarden = gardenStamp(garden);
  // Beat clock BC2c (#2814, C6) — the clock law, read once at the take's start: v1 since BC2c, so a take names the clocks
  // its movers counted; empty for v0.
  const stampedClockLaw = clockLawStamp(clockLaw);
  // teamLab TL5.2 (#2747) — the colour mode (WAVE is WASH) the take ran under, read once at its start. Empty for FADE, the
  // default, so a FADE take is exactly what it always was; WASH / INJECT stamp it so the take names the mode it was played in.
  const stampedColorMode = colorModeStamp(colorMode);
  // #2104 step 3 — the world the take is dealt under, read once at the take's start and stamped
  // by finish(). Through the door here, so what lands in the file is always the record's
  // canonical shape (checkWorld's fixed point); a null or malformed option stamps nothing.
  const stampedWorld = sanitizeWorld(world);
  // #2794 FILM — the render law the take was recorded under, read once at its start. Only `true` stamps.
  const stampedFilm = film === true;
  // #2795 — the dither the take was recorded under, read once at its start. Only 'stbn' stamps.
  const stampedDither = dither === 'stbn' ? 'stbn' : null;
  const log = createInputLog();
  const checkpoints = [];
  const chain = createHashChain(initialState ? initialState.chainSeed : null);
  let truncated = false;
  let pending = false; // an input was recorded and its output has not arrived yet
  let gpuCulture = false; // K2 slice 2b — some frame's culture grid came from the GPU (input.dishCultureCells)
  let gpuContacts = false; // K3 slice 2c — some frame's contact list came from the GPU (input.dishContactStamps)
  let gpuSwarm = false; // K3 takeover — some frame carried the swarmGpu marker (the GPU kernel's velocities drove eligible swarms)
  let gpuFluid = false; // K1 slice 4c — some frame's fluid field came from the GPU (input.dishFluidCells)
  return {
    get frames() {
      return log.frames;
    },
    get truncated() {
      return truncated;
    },
    /** The chain's current value — the seed a snapshot taken at this frame boundary would carry (#1367). */
    chainValue() {
      return chain.value();
    },
    onInput(input) {
      if (log.frames >= maxFrames) {
        truncated = true;
        pending = false;
        return;
      }
      if (input && input.dishFluidCells) gpuFluid = true;
      if (input && input.dishCultureCells) gpuCulture = true;
      if (input && input.dishContactStamps) gpuContacts = true;
      if (input && input.swarmGpu) gpuSwarm = true;
      log.record(input);
      pending = true;
    },
    onOutput(output) {
      if (!pending) return;
      pending = false;
      const frame = log.frames - 1;
      // Fold EVERY frame into the chain, now: the resolver may reuse these objects next frame, so an output cannot
      // be kept for later. A checkpoint is the chain's value, so it covers every frame up to and including itself.
      chain.push(output);
      if (frame % checkpointEvery === 0) checkpoints.push({ frame, hash: chain.value() });
    },
    /**
     * The performance object. The take ENDS ON ITS LAST CHECKPOINT: frames after it could not be verified (their
     * output was never hashed), so they are not in the file. That costs less than `checkpointEvery` frames of tail.
     */
    finish() {
      if (checkpoints.length === 0) throw new PerformanceFileError('nothing recorded: no frame has been resolved yet');
      const frames = checkpoints[checkpoints.length - 1].frame + 1;
      const inputs = log.finish();
      return {
        format: PERFORMANCE_FORMAT,
        version: PERFORMANCE_VERSION,
        kernelVersion: KERNEL_VERSION,
        // K1 slice 1 (K0 R1): which implementation ran each sim kernel — all-JS unless the GPU fluid fed a frame (4c)
        ...currentSimStamp({
          ...DEFAULT_SIM_BACKENDS,
          ...(gpuFluid ? { fluid: 'gpu.gs.v1' } : {}),
          ...(gpuCulture ? { culture: 'gpu.life.v1' } : {}),
          ...(gpuSwarm ? { swarm: 'gpu.swarm.v1' } : {}),
          ...(gpuContacts ? { contacts: 'gpu.contacts.v1' } : {}),
        }),
        frames,
        truncated,
        machineKeys: [...MACHINE_KEYS],
        checkpointEvery,
        checkpoints: checkpoints.slice(),
        inputs: { ...inputs, frames, steps: inputs.steps.slice(0, frames) },
        // #1367 — absent for a from-launch take (the file is exactly what it was before this section existed).
        ...(initialState
          ? {
              initialState: {
                atFrame: initialState.atFrame,
                chainSeed: initialState.chainSeed,
                snapshot: initialState.snapshot,
              },
            }
          : {}),
        // #2104 step 3 — the world stamp: absent when no world stood at the take's start (and
        // for every take recorded before worlds were stamped), so those files are exactly what
        // they always were. A note in the file, like the machine keys: verification does not
        // consume it and the frame hash never sees it, so a stamped take's checkpoints are the
        // very ones the same take would have carried unstamped.
        ...(stampedWorld ? { world: stampedWorld } : {}),
        // teamLab TL1.1 (#2732, R9) — the motion-law stamp: absent for law v0 (every take before the stamp, and every
        // take while the stage runs v0), so those files are exactly what they always were. A note in the header, like
        // the world: the frame hash never sees it, so a stamped take's checkpoints are the ones it would carry unstamped.
        // Optional key; PERFORMANCE_VERSION is untouched (spec §11: a bump would stop every old take loading).
        ...stampedMotionLaw,
        ...stampedDrawLaw, // WEAVE DO0 (#2894) — absent for 0
        ...stampedGarden, // GARDEN GD0 (#2836) — absent for 0 (off)
        ...stampedClockLaw, // Beat clock BC2c (#2814) — absent for v0
        // #2794 FILM — absent when off (every take before the stamp, and every un-filmed take), so those
        // files are exactly what they always were. A note in the header, like the world: the frame hash
        // never sees it; playback stands the take's own render law up (gl/playback.mjs).
        ...(stampedFilm ? { film: true } : {}),
        // #2795 — absent when 'bayer' (every take before the stamp, and every bayer take), so those
        // files are exactly what they always were. A note in the header, like film: the frame hash
        // never sees it; playback stands the take's own dither up (gl/playback.mjs).
        ...(stampedDither ? { dither: stampedDither } : {}),
        // teamLab TL5.2 (#2747) — the colour-mode stamp: absent for FADE (every take before it), 'WASH' | 'INJECT' otherwise. A note
        // in the header like the world and the law; the frame hash never sees it. Optional key; PERFORMANCE_VERSION is untouched.
        ...stampedColorMode,
      };
    },
  };
}

/** Validate a parsed performance object. Fail-closed. Returns it. */
export function checkPerformance(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) throw new PerformanceFileError('not a performance object');
  if (p.format !== PERFORMANCE_FORMAT) throw new PerformanceFileError(`unknown format ${String(p.format)}`);
  if (p.version !== PERFORMANCE_VERSION)
    throw new PerformanceFileError(`unsupported version ${String(p.version)} (want ${PERFORMANCE_VERSION})`);
  if (!Number.isInteger(p.frames) || p.frames < 1) throw new PerformanceFileError('frames must be a positive integer');
  if (!p.inputs || p.inputs.version !== INPUT_LOG_VERSION || !Array.isArray(p.inputs.steps))
    throw new PerformanceFileError('inputs must be an input log');
  if (p.inputs.steps.length !== p.frames)
    throw new PerformanceFileError(`inputs hold ${p.inputs.steps.length} frames, header says ${p.frames}`);
  if (!Array.isArray(p.checkpoints) || p.checkpoints.length === 0)
    throw new PerformanceFileError('no checkpoints: a file that cannot be verified is not a performance');
  for (const c of p.checkpoints) {
    if (!c || !Number.isInteger(c.frame) || c.frame < 0 || c.frame >= p.frames || typeof c.hash !== 'string') {
      throw new PerformanceFileError('checkpoints must be [{ frame, hash }] inside the take');
    }
  }
  if (typeof p.kernelVersion !== 'string') throw new PerformanceFileError('kernelVersion must be a string');
  // K1 slice 1 (K0 R1): the sim stamp — absent is lawful (every take before it ran all-JS); a present one must be well formed.
  try {
    checkSimStamp(p.simLaw, p.simBackends);
  } catch (e) {
    throw new PerformanceFileError(e.message);
  }
  if (p.initialState != null) checkInitialState(p.initialState);
  if (p.world != null) checkWorld(p.world); // #2104 step 3 — absent is lawful (every take before the stamp, and world-less takes)
  if (p.film !== undefined && p.film !== true) throw new PerformanceFileError('film, when stamped, must be true'); // #2794 — absent = off
  if (p.dither !== undefined && p.dither !== 'stbn')
    throw new PerformanceFileError("dither, when stamped, must be 'stbn'"); // #2795 — absent = 'bayer'
  // teamLab TL1.1 (#2732, R9) — the motion-law stamp: absent is lawful (law v0); a present one must be a known law.
  try {
    checkMotionLawStamp(p.motionLaw);
    checkDrawLawStamp(p.drawLaw); // WEAVE DO0 (#2894) — absent is lawful (today's order); a present one must be a known law
    checkGardenStamp(p.garden); // GARDEN GD0 (#2836) — absent = off; off is the only law, so a present stamp is refused
    checkClockLawStamp(p.clockLaw); // Beat clock BC1 (#2813) — absent = v0 (today's clocks); v0 is the only law, so a present stamp is refused
    checkColorModeStamp(p.colorMode); // teamLab TL5.2 (#2747) — absent is lawful (FADE); a present one must be WASH | INJECT
  } catch (e) {
    throw new PerformanceFileError(e.message);
  }
  return p;
}

/**
 * Replay a performance through a FRESH resolver and compare every checkpoint.
 * `firstMismatchFrame` is the first CHECKPOINT whose chain differs: the differing frame is at or before it, after
 * the previous checkpoint.
 * The resolver is built under the take's motion law (`resolverFactory({ motionLaw })`, TL1.2 #2733): v0 takes replay
 * under v0, v1 takes under v1.
 * @returns {{ ok, frames, checked, firstMismatchFrame, kernelMismatch, simLaw, simBackends, simUnrunnable }}
 */
export function verifyPerformance(perf, { resolverFactory = createLiveResolver } = {}) {
  const p = checkPerformance(perf);
  const sim = checkSimStamp(p.simLaw, p.simBackends); // checkPerformance already refused a malformed stamp
  const want = new Map(p.checkpoints.map((c) => [c.frame, c.hash]));
  // teamLab TL1.2 (#2733, R9) — a take replays under the motion law it was recorded under: its stamp, absent = v0.
  // WEAVE DO1 (#2895) — and under the draw law it was painted in: its stamp, absent = 0 (today's order).
  const resolver = resolverFactory({
    motionLaw: checkMotionLawStamp(p.motionLaw),
    drawLaw: checkDrawLawStamp(p.drawLaw),
    garden: checkGardenStamp(p.garden), // GARDEN GD1 (#2837): a take replays under its own garden law, absent = off
  });
  // #1367 — a mid-session take: the fresh resolver starts from the snapshot, and the chain from the seed,
  // so the take's checkpoints (relative to its own input log) compare exactly like a from-launch take's.
  // A snapshot the resolver refuses makes the take unverifiable — fail closed, like a malformed file.
  if (p.initialState && !resolver.restoreState(p.initialState.snapshot)) {
    throw new PerformanceFileError('initialState snapshot refused by the resolver');
  }
  const chain = createHashChain(p.initialState ? p.initialState.chainSeed : null);
  let f = 0;
  let checked = 0;
  let firstMismatchFrame = null;
  try {
    for (const input of replayInputs(p.inputs)) {
      chain.push(resolver.resolveLayers(input));
      if (want.has(f)) {
        checked += 1;
        if (firstMismatchFrame === null && chain.value() !== want.get(f)) firstMismatchFrame = f;
      }
      f += 1;
    }
  } finally {
    if (typeof resolver.dispose === 'function') resolver.dispose();
  }
  return {
    ok: firstMismatchFrame === null && checked === want.size,
    frames: f,
    checked,
    firstMismatchFrame,
    kernelMismatch: p.kernelVersion !== KERNEL_VERSION,
    // K1 slice 1 (K0 R1/R4): the recorded law and backends, and the kernels whose recorded backend this build cannot
    // run (reported, never silently re-run on another backend). [] today: every recorded take is all-JS.
    simLaw: sim.simLaw,
    simBackends: sim.simBackends,
    simUnrunnable: unrunnableSimBackends(sim.simBackends),
  };
}

// ── the stored form: gzip(JSON), via Web Streams (browser + Node) ───────────────────────────────────────────────
async function pump(bytes, transform) {
  const stream = new Blob([bytes]).stream().pipeThrough(transform);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Performance object → gzipped bytes (what goes in a .kcperf file). */
export async function packPerformance(perf) {
  const text = JSON.stringify(checkPerformance(perf));
  return pump(new TextEncoder().encode(text), new CompressionStream('gzip'));
}

/** Gzipped bytes → validated performance object. */
export async function unpackPerformance(bytes) {
  let text;
  try {
    text = new TextDecoder().decode(await pump(bytes, new DecompressionStream('gzip')));
  } catch (e) {
    throw new PerformanceFileError(`not a readable performance file: ${e && e.message ? e.message : e}`);
  }
  let obj;
  try {
    obj = JSON.parse(text);
  } catch (e) {
    throw new PerformanceFileError(`not valid JSON inside: ${e.message}`);
  }
  return checkPerformance(obj);
}
