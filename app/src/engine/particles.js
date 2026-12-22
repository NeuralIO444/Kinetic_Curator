/**
 * particles.js — swarm cloud + hype organisms.
 * Organism weights live in organisms/behave.js — not inline magic.
 *
 * Kernel v2 (#108) swarm SoA. Two changes, both measured (see
 * docs/KERNEL_V1_PLAN.md §16):
 *
 *   1. Particle state lives in parallel typed arrays instead of one heap
 *      object per particle. The boids neighbour loop reads x/y/vx/vy for
 *      ~25 neighbours per particle per step; as objects that is a pointer
 *      chase per neighbour into scattered heap memory, as columns it is a
 *      contiguous read.
 *   2. The spatial hash is a counting-sort uniform grid over Int32Arrays
 *      instead of a Map keyed by `${cx},${cy}`. The old version allocated a
 *      fresh key string for all nine neighbour cells of every particle on
 *      every step — 3.9M string allocations across a 400x120 bake.
 *
 * Both preserve behaviour EXACTLY, which is the reason the grid is built the
 * way it is below: neighbours are visited in the same order as the Map
 * version (ox outer, oy inner; within a cell, ascending particle index), and
 * the grid is sized to the particles' actual cell extent rather than clamped
 * to the canvas. Float addition is not associative, so any reordering of the
 * separation/alignment/cohesion sums would perturb the last bits and, over
 * 120 steps of a chaotic system, produce a visibly different swarm.
 * particles.selfcheck.mjs pins five configurations to hashes captured from
 * the pre-SoA implementation.
 */

import { createNoise } from './noise.js';
import { runDishContacts, contactBodyRadius } from './dishContacts.mjs'; // #1407 — cross-strata shared grid (call site below); #1408 — the shared radius law
import { feedDishDeform, stepDishDeform, clearDishDeform } from './dishDeform.mjs'; // #1410 — impact deform (call sites below; the law lives in the module)
import {
  feedDishCoalesce,
  stepDishCoalesce,
  clearDishCoalesce,
  clearDishCoalesceSlot,
  COALESCE_TOUCH,
} from './dishCoalesce.mjs'; // #1411 — coalescence (call sites below; the law lives in the module)
import { stepDishPigment, syncDishPigment } from './dishPigment.mjs'; // #1412 — pigment exchange (call sites below; the law lives in the module)
import {
  dishMediumFor,
  mediumClingCapture,
  mediumDampRetention as mediumDampRetentionAt,
  mediumFrictionImpulse,
  noteDishContactStamp,
  FRIC_MAX,
  DRY_MEDIUM,
} from './dishMedium.mjs'; // #1413 — the medium: WETNESS as viscosity + cling (call sites below; the law lives in the module); #1595 (D1) — its friction; #1841 — its field source + contact stamps (the retention law is aliased: update() has a local of the function's name)
import { spinContactVt, spinInertia, spinInvMassT, spinDeltaOmega, spinStepOmega, spinWrapAngle } from './dishSpin.mjs'; // #1596 (D2) — spin: ω/θ columns, torque from D1's jt (call sites below; the law lives in the module)
import { solveDishLinks, noteBondGrip, BOND_TOUCH, BOND_GRIP_VT } from './dishLinks.mjs'; // #1597 (D3) — constraints: declared distance/spring links, XPBD-solved on predicted positions after the integration loop, and bonds formed from sustained wet grip (call sites below; the law lives in the module)
import { dishThermalFor, crowdingRepelGain, COLD_THERMAL } from './dishThermal.mjs'; // #1538 — petri §4's missing rows: TEMPO as thermal jitter, DENSITY as crowding pressure on the repel gain (call sites below; the law lives in the module)
import {
  dishCurrentsFor,
  advectAxis,
  attractorDriftSign,
  NO_CURRENTS,
  CURRENT_SPEED,
  ATTRACTOR_DRIFT_SPEED,
} from './dishCurrents.mjs'; // #1414 — the medium II: currents by mass (call sites below; the law lives in the module)
import { obstacleFor, pointerForce } from './obstacle.mjs'; // teamLab TL6.2 (#2753)
import { dishTrailsFor, sampleTrailReadGradient, NO_TRAILS, TRAIL_GAIN } from './dishTrails.mjs'; // #1415 — trails: the stigmergy substrate (call sites below; the law lives in the module)
import {
  dishEcologyFor,
  ecologyBreedAllowed,
  ecologyNoteBirth,
  ecologyNoteDeath,
  stepDishEcology,
} from './dishEcology.mjs'; // #1416 — ecology: the dish's population regime (call sites below; the law lives in the module)
import { stepBehaveEase, BEHAVE_GAIN_EPS } from './organisms/behaveEase.mjs';
import { CH, hashU01, rngForIndex } from './kernel/rng.js';
// #1240 — deterministic trig (opt-in). ParticleSystem threads a trig source
// through init/update/getItems: NATIVE_TRIG by default (the exact Math.*
// references — byte-identical to today), DET_TRIG when the bake opts in.
import { resolveTrig, NATIVE_TRIG } from './kernel/trig.mjs';
import { MOTH_LADDERS } from '../data/bodies/demoLadder.js';
import { CONTACT_MODES, isOrganismMode, symmetryParts } from '../data/layout-modes.js';
import {
  resolveEffectiveBehave,
  resolveWindMode,
  orbitForce,
  levyStep,
  LEVY_FLIGHT_FRAMES,
  lorenzAdvance,
  lorenzSeed,
  LORENZ_DT,
  resolveSeekGain,
  resolveBehave,
} from './organisms/behave.js';
import { createScentField } from './kernel/field/scent.js';
import { snapshotParticleSystem, restoreParticleSystem } from './particlesSnapshot.mjs'; // #1367 — state snapshot (the surface lives in its own module)
import { registerCostTier } from '../gl/costTiers.mjs';
import { calmPushes, calmShare, edgeRoll } from './calmFlight.mjs'; // #2925: HYPE and DEEP ease in and out
import { roamPull } from './wideRoam.mjs'; // #2926: SWARM uses the whole stage
import { lawFor } from './motionLaw.mjs'; // teamLab TL1.3 (#2734): the speed and turn ceilings come from the motion law

/**
 * #1408 — per-asset contact radius trim: a silhouette factor carried on the
 * asset record (`radiusTrim`, default 1.0 — data, not UI). Malformed data
 * (absent, non-numeric, non-positive) reads as 1.0, so a bad record can
 * never zero or NaN a body's disc. Stored per particle in `contactTrim`
 * at spawn (like `cgroup`), inherited at breed from the costume parent,
 * and exchanged at swap — the disc follows the visible costume.
 */
export function assetRadiusTrim(rec) {
  const t = rec ? Number(rec.radiusTrim) : NaN;
  return Number.isFinite(t) && t > 0 ? t : 1;
}

/**
 * #287 bio-drives — the grazer trait lives here (per-agent, set at init
 * from the voice-level `graze` fraction, inherited at breed). The trait's
 * cost is the per-item tint applied in the existing instance mapping
 * (liveResolve.mjs / bake/index.js): grazer items are stamped in the
 * palette's background color, so the ACCUM over-composite erases beneath
 * them — no new GPU pass, no contract change. Tier 0: the work rides an
 * existing per-frame mapping and is never shed. (costTiers.mjs is
 * import-safe here: zero imports, no cycle — an engine→gl import by
 * directory only.)
 */
registerCostTier('engine/graze-tint', {
  tier: 0,
  memoryBytes: 0,
  timeMs: 0.01,
  notes:
    '#287 bio-drives: grazer agents tint to the palette bg in the existing ' +
    'item→instance mapping; the ACCUM over-composite does the erasing. ' +
    'One stable atlas combo per asset, baked once. Never shed.',
});

export const ATTRACTOR_GAIN = 8;
const ROCK_OUT = { x: 0, y: 0 };
const TAU = Math.PI * 2;
// teamLab TL1.3 (#2734): the turn ceiling (Spine C #389: 600 deg/s, 10 deg/frame at 60 Hz) and the cloud / moth speed
// ceilings (8.0 / 1.65) moved into the motion law (engine/motionLaw.mjs: turn.degPerSec, speed.cloud, speed.moth). The
// v0 rows ARE those numbers, so an update() under v0 is today's step exactly; update() takes the frame's law, and a caller
// that names none gets v0 (absent = v0, R9) — the live stage's resolver always names the frame's own.
const LAW_V0 = lawFor(0);
const BOUNCE = 0.62;
const MARGIN = 8;

/**
 * #287 — parse a CSS hex color ('#rgb' or '#rrggbb') to [r, g, b] 0..255.
 * Unparseable input yields white; never throws (the leak working copy must
 * survive user palettes).
 */
function hexToRgb3(hex) {
  const h = String(hex || '').replace('#', '');
  const v =
    h.length === 3
      ? h
          .split('')
          .map((c) => c + c)
          .join('')
      : h;
  const n = parseInt(v, 16);
  if (!Number.isFinite(n) || v.length !== 6) return [255, 255, 255];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** #287 — [r, g, b] 0..255 → '#rrggbb'. */
function rgb3ToHex(r, g, b) {
  const q = (v) =>
    Math.round(Math.min(255, Math.max(0, v)))
      .toString(16)
      .padStart(2, '0');
  return `#${q(r)}${q(g)}${q(b)}`;
}

export class ParticleSystem {
  constructor() {
    this.n = 0;
    this.canvasW = 1000;
    this.canvasH = 700;
    this._noise = null;
    this._layout = null;
    this._cap = 0;
    this._allocate(0);
    // Scent field (#287): the shared invisible substrate. Created lazily on
    // the first organism update; it persists across init() calls (a fresh
    // cast keeps the old ground's scent, which decays on its own), so it
    // lives here — not in _allocate, which re-runs on population growth.
    this._scent = null;
    // Monotonic update counter (#287): drives the pigment write-back
    // cadence and the curiosity hash. Never reset by init().
    this._step = 0;
    // #1240 — trig source for this system. NATIVE_TRIG until init() resolves
    // the trig opt; always the exact Math.* references unless the bake
    // explicitly opts into deterministic trig.
    this._trig = NATIVE_TRIG;
    // Cold columns — never touched by the physics inner loops.
    this.color = [];
    // #1237 — palette slot per particle, riding with color[]. Accent
    // derivation reads the slot, never indexOf(color), so duplicate hexes
    // in different slots keep their own accent (see kernel/color).
    this.colorSlot = [];
    this.spine = [];
    this._grid = null;
    // Contact state (#167). alive gates every loop; _dead is the freelist
    // `die` recycles into and `breed` consumes from.
    this._dead = [];
    this._breedSeq = 0;
    // #278 — signature of the palette swatch set colors were last resolved
    // from. init() sets it; update() re-resolves on change (see below).
    this._colorSig = null;
    // #710 — behave id seen by the last update(). update() re-seeds the
    // Lorenz phase state on entry into the lorenz behave (see below).
    this._lastBehave = null;
    // #1410 — deform switch as last seen by update() (params carry it
    // spread-only, like dishSession). Undefined until the first update:
    // the dish feed reads it as ON, matching the params default.
    this._deformOn = undefined;
    // #1411 — coalescence switch, tracker, and composed fields (law in
    // dishCoalesce.mjs). Same spread-only params convention as deform.
    this._coalesceOn = undefined;
    this._coalesce = null;
    this._coalesceFields = null;
    // #1597 (D3) — bond state (law in dishLinks.mjs): grip dwell
    // and formed bonds for this system. Allocated lazily by the
    // first wet grip note — null in every dry scene, so no dry
    // path ever touches it.
    this._dishBonds = null;
    // #1412 — pigment exchange switch (law in dishPigment.mjs). Same
    // spread-only params convention as deform/coalesce.
    this._pigmentOn = undefined;
    // Authored population from the last init — tracked separately from the
    // runtime population (this.n), which `breed` grows past the authored
    // count. update() re-inits only when the authored count changes, so
    // newborns survive to the next frame instead of being wiped.
    this._authoredCount = 0;
  }

  /** Hot columns. Float64, not Float32: these carry the simulation state
   *  forward step to step, and narrowing would compound rounding error
   *  across 120+ integrations as well as breaking the behaviour hashes. */
  _allocate(cap) {
    this._cap = cap;
    this.x = new Float64Array(cap);
    this.y = new Float64Array(cap);
    this.vx = new Float64Array(cap);
    this.vy = new Float64Array(cap);
    this.ax = new Float64Array(cap);
    this.ay = new Float64Array(cap);
    this.mass = new Float64Array(cap);
    // #1408 — per-particle contact radius trim (from the asset record at
    // spawn; see assetRadiusTrim). 1 = the mark's disc is its live scale.
    this.contactTrim = new Float64Array(cap).fill(1);
    // #1410 — petri dish B1 deform columns (law in dishDeform.mjs).
    // deformMem/MemX/MemY: the spring state (dent amount + axis).
    // deformAmt/AxisX/AxisY: the rendered squash getItems forwards.
    // Render-only: no physics loop ever reads them.
    this.deformMem = new Float64Array(cap);
    this.deformMemX = new Float64Array(cap).fill(1);
    this.deformMemY = new Float64Array(cap);
    this.deformAmt = new Float64Array(cap);
    this.deformAxisX = new Float64Array(cap).fill(1);
    this.deformAxisY = new Float64Array(cap);
    // #1416 — petri dish C4 ecology: per-body crowding exposure
    // (step-counted die-pressure state; law in dishEcology.mjs).
    // State only — no physics loop reads it; the pressure step that
    // consumes it can only kill through the ordinary death path.
    this.ecoCrowd = new Float64Array(cap);
    // #1596 — petri dish D2 spin columns (law in dishSpin.mjs).
    // omega: the body's angular velocity (rad/step), written ONLY
    // by the two passes' friction blocks as torque from D1's jt —
    // exactly 0 for any body friction has never touched, which is
    // what keeps the dry engine bit-identical. theta: omega's
    // integral (radians, wrapped), a render-only roll the item
    // forward adds to the heading when nonzero.
    this.omega = new Float64Array(cap);
    this.theta = new Float64Array(cap);
    this.scale = new Float64Array(cap);
    // #451 — scale before the #287 breath multiplier, so a sort key can
    // rank items by their designed size without the ±50% breath swing
    // flipping draw order every time two close-in-size items' breath
    // phases cross. Written at every site this.scale is.
    this.baseScale = new Float64Array(cap);
    this.rotation = new Float64Array(cap);
    this.alpha = new Float64Array(cap);
    this.phase = new Float64Array(cap);
    this.u = new Float64Array(cap);
    this.seedOffset = new Float64Array(cap);
    // #558 — per-node uniqueness (Always-Alive Protocol rule 4: no two
    // nodes in lockstep unison). Assigned at instantiation from seeded
    // hash channels only (never the load-bearing r() stream, never
    // wall-clock); evaluated per-agent by #806 (phase vs loopTimeMs).
    // phaseOffset: static phase offset in [0,1) — siblings start out of phase.
    // driftMul / speedMul: fractional multipliers on lifeDrift / noiseSpeed.
    // noiseSeed: per-agent noise-domain seed for wobble/sway decorrelation.
    this.phaseOffset = new Float64Array(cap);
    this.driftMul = new Float64Array(cap);
    this.speedMul = new Float64Array(cap);
    this.noiseSeed = new Float64Array(cap);
    this.assetIndex = new Int32Array(cap);
    // #167 — contact columns. alive is the live/dead gate (die/breed);
    // cgroup is the particle's collide layer, stable for its lifetime
    // (swap changes the costume, not the layer).
    this.alive = new Uint8Array(cap);
    this.cgroup = new Uint8Array(cap);
    // #287 bio-drives — per-agent inner life. energy drains with fatigue
    // and restores when the agent feeds (crowded or on strong scent);
    // drive is the slow curiosity random-walk state; grazer marks agents
    // whose instances are stamped in the palette bg (eroders); leakRgb is
    // the drifting working copy of the agent's pigment (written back to
    // color[] on a slow cadence so the atlas isn't churned per-frame).
    this.energy = new Float64Array(cap);
    this.drive = new Float64Array(cap);
    this.grazer = new Uint8Array(cap);
    // #583 — per-agent Lorenz state (the ride the lorenz row follows).
    this.lorenzX = new Float64Array(cap);
    this.lorenzY = new Float64Array(cap);
    this.lorenzZ = new Float64Array(cap);
    this.leakRgb = new Float64Array(cap * 3);
    // Grid scratch, reallocated with the population.
    this._cellOf = new Int32Array(cap);
    this._order = new Int32Array(cap);
  }

  /**
   * Grow every column, preserving state (#167 breed). _allocate is the
   * fresh-start path (init); this is the only path that copies.
   */
  _ensureCapacity(minCap) {
    if (minCap <= this._cap) return;
    const newCap = Math.max(minCap, this._cap * 2 || 16);
    const grow = (arr) => {
      const next = new arr.constructor(newCap);
      next.set(arr);
      return next;
    };
    // #287 — leakRgb packs 3 channels per agent, so it grows 3x.
    const grow3 = (arr) => {
      const next = new arr.constructor(newCap * 3);
      next.set(arr);
      return next;
    };
    this.x = grow(this.x);
    this.y = grow(this.y);
    this.vx = grow(this.vx);
    this.vy = grow(this.vy);
    this.ax = grow(this.ax);
    this.ay = grow(this.ay);
    this.mass = grow(this.mass);
    this.contactTrim = grow(this.contactTrim);
    this.deformMem = grow(this.deformMem);
    this.deformMemX = grow(this.deformMemX);
    this.deformMemY = grow(this.deformMemY);
    this.deformAmt = grow(this.deformAmt);
    this.deformAxisX = grow(this.deformAxisX);
    this.deformAxisY = grow(this.deformAxisY);
    this.ecoCrowd = grow(this.ecoCrowd); // #1416 — exposure survives population growth
    this.omega = grow(this.omega); // #1596 — spin survives population growth
    this.theta = grow(this.theta);
    this.scale = grow(this.scale);
    this.baseScale = grow(this.baseScale);
    this.rotation = grow(this.rotation);
    this.alpha = grow(this.alpha);
    this.phase = grow(this.phase);
    this.u = grow(this.u);
    this.seedOffset = grow(this.seedOffset);
    this.phaseOffset = grow(this.phaseOffset);
    this.driftMul = grow(this.driftMul);
    this.speedMul = grow(this.speedMul);
    this.noiseSeed = grow(this.noiseSeed);
    this.assetIndex = grow(this.assetIndex);
    this.alive = grow(this.alive);
    this.cgroup = grow(this.cgroup);
    this.energy = grow(this.energy);
    this.lorenzX = grow(this.lorenzX);
    this.lorenzY = grow(this.lorenzY);
    this.lorenzZ = grow(this.lorenzZ);
    this.drive = grow(this.drive);
    this.grazer = grow(this.grazer);
    this.leakRgb = grow3(this.leakRgb);
    this._cellOf = grow(this._cellOf);
    this._order = grow(this._order);
    this.color.length = newCap;
    this.colorSlot.length = newCap;
    this.spine.length = newCap;
    // _cellStart/_fill are sized per grid build; they reallocate as needed.
    this._cap = newCap;
  }

  physicsCount() {
    return this.n;
  }

  // #1367 — mid-session state snapshot/restore (see particlesSnapshot.mjs for the
  // surface and its exclusions). Restore is atomic and fail-closed (false = refused,
  // system untouched). The wiring init() would have done (noise, trig) is re-derived
  // from the snapshot itself, so a restored system never needs an init() call — and
  // must not get one: init() scatters a fresh population over the restored state.
  snapshotState() {
    return snapshotParticleSystem(this);
  }

  restoreState(snap) {
    return restoreParticleSystem(this, snap, { createNoise, createScentField, resolveTrig });
  }

  resetPhase() {
    this.phase.fill(0, 0, this.n);
  }

  /**
   * #427 — adopt-on-enter. Called right after init() when this mode was
   * just entered from a different layout (a mode chip click), before any
   * physics step or getItems() read: overwrites the given particles'
   * starting x/y (and resets their spine trail, so segments/wings don't
   * still point at the old scattered position) to wherever they actually
   * were on screen a frame ago. Velocity/phase/energy stay whatever init()
   * just rolled — only position teleports are what #427 was about; motion
   * character starting fresh for the new mode is fine. Unlisted particles
   * (a new item-morph pairing had nothing to adopt from) keep their fresh,
   * seed-scattered position untouched.
   */
  adoptPositions(pairs) {
    // pairs: [{ i, x, y }]
    for (const { i, x, y } of pairs) {
      if (i < 0 || i >= this.n) continue;
      this.x[i] = x;
      this.y[i] = y;
      this.spine[i] = [{ x, y }];
    }
  }

  init(count, canvasW, canvasH, activeAssets, palette, seed, seedOffsets = null, opts = {}) {
    // #1240 — resolve the trig source first: every trig call below (and in
    // _spawnRange) reads this._trig, so the bake's opt-in covers init too.
    // Throws on an unknown mode — never a silent fallback.
    this._trig = resolveTrig(opts.trig);
    this._behaveEase = null;
    this._push = null; // #2925
    this.canvasW = canvasW;
    this.canvasH = canvasH;
    // #818 — one climate. seedOffsets.noise is a domain offset applied at
    // sample time, not a second createNoise. Zero offset stays seed || 444.
    this._noiseSeed = seed || 444;
    this._noise = createNoise(this._noiseSeed);
    if (!activeAssets || activeAssets.length === 0) {
      this.n = 0;
      this._authoredCount = 0;
      this.color = [];
      this.spine = [];
      return;
    }
    if (count > this._cap) this._allocate(count);
    this.n = count;
    this._authoredCount = count;
    this._floatCount = count;
    this.color = new Array(count);
    this.colorSlot = new Array(count);
    this.spine = new Array(count);
    this._spawnRange(0, count, activeAssets, palette, seed, seedOffsets, opts);
    // A population (re)init clears all contact state: dead slots, the
    // breed sequence, and the freelist belong to the old population.
    this._dead = [];
    this._breedSeq = 0;
    // #1410 — a fresh cast starts undented.
    this.deformMem.fill(0);
    this.deformAmt.fill(0);
    // #1416 — and unexposed: no body carries crowding pressure
    // across a re-seed.
    this.ecoCrowd.fill(0);
    // #1596 — and unspun: a fresh cast has no spin and no roll.
    this.omega.fill(0);
    this.theta.fill(0);
    // #1411 — and unmerged: no pair carries dwell across a re-seed.
    clearDishCoalesce(this);
    // #1597 — and unbonded: no pair carries a bond across a re-seed.
    this._dishBonds = null;
    // #278 — colors were just (re)assigned from this swatch set.
    this._colorSig = (palette?.swatches || ['#ffffff']).join('|');
    // #710 — a (re)init is a fresh cast: the next update re-evaluates the
    // behave-entry transition from scratch.
    this._lastBehave = null;
  }

  /**
   * #710 — seed one agent's Lorenz phase state from the seeded hashes,
   * clear of the origin fixed point. Shared by _spawnRange and the
   * restart-from-seed on lorenz-behave entry, so the two can never drift:
   * entry state is always exactly the seeded state. Same drive-init
   * precedent as the grazer trait: separate hashes (not the sequential
   * r() stream), so the six load-bearing placement draws in _spawnRange
   * keep their exact sequence and legacy seeds still reproduce
   * bit-identical positions.
   */
  _seedLorenzState(i, seed) {
    const l = lorenzSeed(
      hashU01(seed >>> 0, CH.dyn, 12288 + i),
      hashU01(seed >>> 0, CH.dyn, 16384 + i),
      hashU01(seed >>> 0, CH.dyn, 20480 + i),
    );
    this.lorenzX[i] = l.x;
    this.lorenzY[i] = l.y;
    this.lorenzZ[i] = l.z;
  }

  /**
   * #558 — per-node uniqueness channels for the instanced array. Spread
   * onto items wherever seedOffset rides, so the render path carries the
   * full per-agent identity #806 will evaluate (phase vs loopTimeMs).
   */
  _uniqueness(i) {
    return {
      phaseOffset: this.phaseOffset[i],
      driftMul: this.driftMul[i],
      speedMul: this.speedMul[i],
      noiseSeed: this.noiseSeed[i],
    };
  }

  _spawnRange(start, end, activeAssets, palette, seed, seedOffsets, opts = {}) {
    const swatches = palette?.swatches || ['#ffffff'];
    const grazeFrac = Math.min(1, Math.max(0, Number(opts.graze) || 0));
    const T = this._trig; // #1240 — trig source (native Math.* by default)
    for (let i = start; i < end; i++) {
      // Draw order here is load-bearing: r() is a sequential stream, so the
      // six draws below must stay in this order to reproduce a given seed.
      // The dyn channel rides the spatial sub-seed stream (#305).
      const r = rngForIndex(seed >>> 0, CH.dyn, i, seedOffsets);
      const x = MARGIN + r() * Math.max(1, this.canvasW - MARGIN * 2);
      const y = MARGIN + r() * Math.max(1, this.canvasH - MARGIN * 2);
      const mass = r() * 0.8 + 0.4;
      const angle = r() * TAU;
      const speed = r() * 0.55 + 0.15;
      const seedOffset = r() * 10000;

      this.x[i] = x;
      this.y[i] = y;
      this.vx[i] = T.cos(angle) * speed;
      this.vy[i] = T.sin(angle) * speed;
      this.ax[i] = 0;
      this.ay[i] = 0;
      this.mass[i] = mass;
      this.scale[i] = mass;
      this.baseScale[i] = mass;
      this.rotation[i] = angle * (180 / Math.PI);
      this.alpha[i] = 0;
      this.phase[i] = 0;
      this.u[i] = 0;
      this.seedOffset[i] = seedOffset;
      // #558 — per-node uniqueness: separate hashes (not the sequential
      // r() stream), so the six load-bearing placement draws above keep
      // their exact sequence and legacy seeds still reproduce bit-identical
      // positions. Same precedent as the grazer trait and #710/#583.
      this.phaseOffset[i] = hashU01(seed >>> 0, CH.dyn, 24576 + i);
      this.driftMul[i] = 0.8 + 0.4 * hashU01(seed >>> 0, CH.dyn, 28672 + i);
      this.speedMul[i] = 0.8 + 0.4 * hashU01(seed >>> 0, CH.dyn, 32768 + i);
      this.noiseSeed[i] = hashU01(seed >>> 0, CH.dyn, 36864 + i) * 10;
      this.assetIndex[i] = i % activeAssets.length;
      this.contactTrim[i] = assetRadiusTrim(activeAssets[this.assetIndex[i]]); // #1408
      this.alive[i] = 1;
      this.cgroup[i] = (i % activeAssets.length) % 32;
      this.color[i] = swatches[i % swatches.length];
      this.colorSlot[i] = i % swatches.length; // #1237 — the slot rides with the color
      this.spine[i] = [{ x, y }];
      // #287 bio-drives: a fresh cast starts sated and curious. The grazer
      // draw is a separate hash (not a 7th r() draw) so the six load-bearing
      // draws above keep their exact sequence — legacy seeds reproduce
      // bit-identical positions.
      this.energy[i] = 1;
      this.drive[i] = hashU01(seed >>> 0, CH.dyn, 4096 + i);
      this.grazer[i] = hashU01(seed >>> 0, CH.dyn, 8192 + i) < grazeFrac ? 1 : 0;
      // #583 — seed this agent's Lorenz ride via the shared helper (#710),
      // so spawn and behave-entry can never drift apart.
      this._seedLorenzState(i, seed);
      const [lr, lg, lb] = hexToRgb3(this.color[i]);
      this.leakRgb[i * 3] = lr;
      this.leakRgb[i * 3 + 1] = lg;
      this.leakRgb[i * 3 + 2] = lb;
    }
  }

  /**
   * Counting-sort uniform grid.
   *
   * Sized to the particles' actual cell extent, NOT clamped to the canvas:
   * cloud particles wrap at ±120px, so their cell coordinates go negative,
   * and clamping would merge out-of-bounds cells into the edge ones and
   * change who counts as a neighbour. An empty cell yields start === end,
   * which is exactly what a Map miss did before.
   */
  _buildSpatialHash(cellSize) {
    const n = this.n;
    const cellOf = this._cellOf;
    const alive = this.alive;

    let minCx = Infinity;
    let minCy = Infinity;
    let maxCx = -Infinity;
    let maxCy = -Infinity;
    let live = 0;
    for (let i = 0; i < n; i++) {
      // #167 — dead particles (die) are not neighbours of anyone.
      if (!alive[i]) {
        cellOf[i] = -1;
        continue;
      }
      live++;
      const cx = Math.floor(this.x[i] / cellSize);
      const cy = Math.floor(this.y[i] / cellSize);
      if (cx < minCx) minCx = cx;
      if (cx > maxCx) maxCx = cx;
      if (cy < minCy) minCy = cy;
      if (cy > maxCy) maxCy = cy;
    }
    if (live === 0) {
      minCx = 0;
      minCy = 0;
      maxCx = 0;
      maxCy = 0;
    }

    const cols = maxCx - minCx + 1;
    const rows = maxCy - minCy + 1;
    const numCells = cols * rows;

    // +1 so cellStart[c+1] is readable for the last cell.
    let cellStart = this._cellStart;
    if (!cellStart || cellStart.length < numCells + 1) {
      cellStart = new Int32Array(numCells + 1);
      this._cellStart = cellStart;
    } else {
      cellStart.fill(0, 0, numCells + 1);
    }

    for (let i = 0; i < n; i++) {
      if (!alive[i]) continue;
      const cx = Math.floor(this.x[i] / cellSize) - minCx;
      const cy = Math.floor(this.y[i] / cellSize) - minCy;
      const c = cy * cols + cx;
      cellOf[i] = c;
      cellStart[c + 1]++;
    }
    for (let c = 0; c < numCells; c++) cellStart[c + 1] += cellStart[c];

    // Scatter in ascending particle index so within-cell order matches the
    // old Map-of-arrays push order.
    let fill = this._fill;
    if (!fill || fill.length < numCells + 1) {
      fill = new Int32Array(numCells + 1);
      this._fill = fill;
    }
    fill.set(cellStart.subarray(0, numCells + 1));
    const order = this._order;
    for (let i = 0; i < n; i++) {
      if (!alive[i]) continue;
      order[fill[cellOf[i]]++] = i;
    }

    this._grid = { cellStart, order, cols, rows, minCx, minCy, cellSize };
    return this._grid;
  }

  /**
   * Contact integrator (#167) — the one integrator for organism contacts.
   * Runs between the force pass and the velocity/position integration, so
   * contact impulses flow through the same damping, speed clamp, and wall
   * handling as every other force. No Matter/cannon/Rapier, no rigid
   * stacks, no CCD, no 3D: one pairwise pass per step.
   *
   * Each particle is a disc whose radius is its mark's live size:
   * `contactBodyRadius(radius, scale, trim)` — `radius` px is the disc of a
   * scale-1, trim-1 mark (#1408), the `scale` column (growth, shrink, the
   * breath pulse) sizes it per frame, and the asset record's `radiusTrim`
   * trims it per costume. For every interacting pair with
   * dist < ri + rj, in a fixed visit order (ascending i; per i the same
   * ox-outer/oy-inner grid walk as the boids loop; each unordered pair once
   * from the lower index):
   *
   *   1. Positional depenetration — always, for every mode except none with
   *      radius 0 (the pass doesn't run at all then). Mass-weighted split,
   *      so `mass` is the hit response and assets genuinely occupy space.
   *   2. Velocity impulse — bounce (restitution 0–1) and stick (restitution
   *      0, perfectly inelastic) kill the approaching normal velocity.
   *   3. Repel — same-collide-group neighbours get extra separating
   *      velocity proportional to overlap: personal space, not a bounce.
   *   4. Events, on approach (vn < 0) only: swap exchanges assetIndex,
   *      die marks the higher-index particle dead (its index goes on the
   *      freelist), breed spawns a child into a dead slot or — only under
   *      the quality cap — a fresh one.
   *
   * Pair interaction is gated by collideMask: bit g set means collide-group
   * g participates. Determinism: the visit order is fixed, there is no
   * Math.random/Date.now anywhere in the pass, and breed's jitter comes
   * from hashU01(seed, CH.dyn, …) keyed by a per-system breed sequence, so
   * the same seed + params + step count always yields the same contacts.
   *
   * @param {object} ctx radius, restitution, repel, mode, umask, breedCap,
   *   seed, organism, minScale, maxScale, minAlpha, maxAlpha, medium
   *   (#1413 — the resolved dishMediumFor() curves; absent = dry),
   *   wetSampler (#1841 — the shared field's read, or null: with it,
   *   each pair's medium resolves from the field at the pair's
   *   midpoint and `medium` never runs), wetStamps (#1841 — the
   *   session's contact-stamp list, or null when no field is
   *   attached), ecology (#1416 — the resolved dishEcologyFor()
   *   state; absent = outside the dish, the pass exactly as #167
   *   shipped it)
   */
  _contactPass(ctx) {
    const {
      radius,
      restitution,
      repel,
      mode,
      umask,
      breedCap,
      seed,
      organism,
      minScale,
      maxScale,
      minAlpha,
      maxAlpha,
      seedOffsets,
      medium,
      wetSampler,
      wetStamps,
      ecology,
    } = ctx;
    // #1416 — ecology's governance of this pass (law in
    // dishEcology.mjs): absent/null = not in the dish (population
    // events exactly as dealt); { on: false } = in the dish with the
    // mode off (breed/die events suppressed — populations exactly as
    // dealt); { on: true } = in the mode (breed gated by density and
    // the pooled cap, births/deaths noted on the ledger).
    const eco = ecology || null;
    const ecoOn = !!(eco && eco.on);
    const med = medium || DRY_MEDIUM; // #1413 — no medium handed in: the dry path
    const T = this._trig; // #1240 — trig source (native Math.* by default)
    const n0 = this.n;
    if (n0 < 2 || !(radius > 0)) return;
    // #1408 — per-body radii into scratch (reused across passes; grows
    // only when the population does, so the hot path allocates nothing).
    // The grid cell must cover the largest pair sum, 2 * maxR.
    const SCALE = this.scale;
    const TRIM = this.contactTrim;
    let RAD = this._contactRadii;
    if (!RAD || RAD.length < n0) {
      RAD = new Float64Array(n0);
      this._contactRadii = RAD;
    }
    let maxR = 0;
    for (let i = 0; i < n0; i++) {
      const ri = this.alive[i] ? contactBodyRadius(radius, SCALE[i], TRIM[i]) : 0;
      RAD[i] = ri;
      if (ri > maxR) maxR = ri;
    }
    if (!(maxR > 0)) return;
    // 3x3 cells of 2*maxR cover every pair with dist < ri + rj. A second
    // grid — the boids grid keeps its exact cell size and visit order
    // (behaviour lock).
    const { cellStart, order, cols, rows, minCx, minCy, cellSize } = this._buildSpatialHash(maxR * 2);
    const X = this.x;
    const Y = this.y;
    const VX = this.vx;
    const VY = this.vy;
    const MASS = this.mass;
    const OMEGA = this.omega; // #1596 (D2) — spin column (law in dishSpin.mjs)
    const ALIVE = this.alive;
    const CG = this.cgroup;
    const AI = this.assetIndex;
    const canImpulse = mode === 'bounce' || mode === 'stick';
    // stick is bounce with restitution 0. #1413 — the medium biases
    // the bounce toward stick as the dish gets wetter (restK is 1
    // when dry: the pre-C1 coefficient bit for bit). #1841 — the
    // medium (and with it the bounce coefficient e) resolves PER
    // PAIR inside the loop: with the shared field attached, from
    // the field sampled at the pair's midpoint; without it, every
    // pair takes the step's one resolved medium (med) exactly as
    // #1413 shipped — medPair === med, e as computed here before.
    const wantSwap = mode === 'swap';
    const wantDie = mode === 'die';
    const wantBreed = mode === 'breed';
    // Slots born this pass (breed into a recycled index < n0) sit out the
    // rest of the pass: a newborn overlapping its parents must not breed
    // again before depenetration has had a step to push it clear.
    const newborn = new Set();

    for (let i = 0; i < n0; i++) {
      if (!ALIVE[i] || newborn.has(i)) continue;
      const ri = RAD[i];
      if (!(ri > 0)) continue; // #1408 — a zero-size mark touches nothing
      const ga = CG[i];
      if (!((umask >>> ga) & 1)) continue;
      const cx = Math.floor(X[i] / cellSize) - minCx;
      const cy = Math.floor(Y[i] / cellSize) - minCy;
      for (let ox = -1; ox <= 1; ox++) {
        const ncx = cx + ox;
        if (ncx < 0 || ncx >= cols) continue;
        for (let oy = -1; oy <= 1; oy++) {
          const ncy = cy + oy;
          if (ncy < 0 || ncy >= rows) continue;
          const c = ncy * cols + ncx;
          const end = cellStart[c + 1];
          for (let k = cellStart[c]; k < end; k++) {
            const j = order[k];
            if (j <= i || !ALIVE[j] || newborn.has(j)) continue;
            const gb = CG[j];
            if (!((umask >>> gb) & 1)) continue;
            const rj = RAD[j];
            if (!(rj > 0)) continue; // #1408 — both discs positive, or no contact
            const rsum = ri + rj; // #1408 — per-body disc sum
            // Re-read: i may already have moved this pass.
            const xi = X[i];
            const yi = Y[i];
            const dx = X[j] - xi;
            const dy = Y[j] - yi;
            const d2 = dx * dx + dy * dy;
            // #1411 — coalescence dwell: a pair in contact, or in a near
            // touch (depenetration parks a resting pair exactly at rsum,
            // on the rejected side of the test below), accrues one step
            // of dwell. Per-system pairs only — the family gate: the
            // cross-strata pass never feeds, so different families never
            // merge. State only (law in dishCoalesce.mjs).
            if (d2 < rsum * COALESCE_TOUCH * (rsum * COALESCE_TOUCH)) feedDishCoalesce(this, i, j);
            // #1841 — this pair's medium (the note at canImpulse
            // above): the field's answer at the pair's midpoint, or
            // the step's resolved medium when no field is attached.
            const medPair = wetSampler ? dishMediumFor(wetSampler(xi + dx / 2, yi + dy / 2)) : med;
            const e = mode === 'bounce' ? restitution * medPair.restK : 0;
            if (d2 >= rsum * rsum) {
              // #1597 (D3) — bond grip at a NEAR touch: a resting pair
              // parks exactly at rsum, on this rejected side of the
              // test, where the friction block below can never read
              // it (the #1411 geometry). In the BOND_TOUCH band a wet
              // pair whose contact-point slide sits under the grip
              // ceiling is held, not passing — one grip step, noted
              // for the formation count (law in dishLinks.mjs). In
              // contact, the friction block's stick verdict is the
              // grip authority instead; a pair is never noted twice
              // for one step.
              if (medPair.fricK > 0 && d2 < rsum * BOND_TOUCH * (rsum * BOND_TOUCH)) {
                const dN = Math.sqrt(d2);
                const gtx = -dy / dN,
                  gty = dx / dN;
                const gvt = spinContactVt((VX[j] - VX[i]) * gtx + (VY[j] - VY[i]) * gty, OMEGA[i], ri, OMEGA[j], rj);
                if (Math.abs(gvt) <= BOND_GRIP_VT) noteBondGrip(this, i, j);
              }
              continue;
            }
            let dist = Math.sqrt(d2);
            let nx;
            let ny;
            if (dist > 1e-9) {
              nx = dx / dist;
              ny = dy / dist;
            } else {
              // Exactly coincident discs: deterministic golden-angle normal
              // from the index pair — never NaN, never random.
              const ang = (i * 2.399963229728653 + j * 1.2) % TAU;
              nx = T.cos(ang);
              ny = T.sin(ang);
              dist = 0;
            }
            const overlap = rsum - dist;
            const m1 = MASS[i];
            const m2 = MASS[j];
            const w1 = 1 / m1;
            const w2 = 1 / m2;
            const wSum = w1 + w2;
            // 1 — positional depenetration, mass-weighted.
            const corr = overlap / wSum;
            X[i] = xi - nx * corr * w1;
            Y[i] = yi - ny * corr * w1;
            X[j] = X[j] + nx * corr * w2;
            Y[j] = Y[j] + ny * corr * w2;
            // Relative normal velocity, pre-impulse.
            const vn = (VX[j] - VX[i]) * nx + (VY[j] - VY[i]) * ny;
            // #1410 — per-body normal Δv this resolution hands out, for
            // the deform feed below (impulse magnitude, not direction).
            let dvI = 0;
            let dvJ = 0;
            // #1595 (D1) — the normal impulse this pair exchanges this
            // step (bounce + cling; repel is personal space, not contact
            // load, and stays out): friction's Coulomb budget.
            let jnTotal = 0;
            // 2 — bounce / stick impulse on approach.
            if (vn < 0 && canImpulse) {
              const jimp = (-(1 + e) * vn) / wSum;
              VX[i] -= nx * jimp * w1;
              VY[i] -= ny * jimp * w1;
              VX[j] += nx * jimp * w2;
              VY[j] += ny * jimp * w2;
              dvI += jimp * w1;
              dvJ += jimp * w2;
              jnTotal = Math.abs(jimp);
            }
            // 3 — repel: same-layer personal space, extra separating
            // velocity scaled by overlap fraction. Independent of approach:
            // personal space pushes even when the pair is drifting apart.
            if (repel > 0 && ga === gb) {
              const jr = (repel * (overlap / rsum) * 0.5) / wSum;
              VX[i] -= nx * jr * w1;
              VY[i] -= ny * jr * w1;
              VX[j] += nx * jr * w2;
              VY[j] += ny * jr * w2;
              dvI += jr * w1;
              dvJ += jr * w2;
            }
            // #1413 — cling: the wet medium's surface tension (law in
            // dishMedium.mjs). Read on the post-impulse, post-repel
            // velocities, so a wet bounce can be recaptured by the
            // tension it lands in; the capture removes a budget of the
            // separating normal velocity and never reverses it. Every
            // mode: the medium biases, the mode decides — events below
            // still key on the approach velocity, which cling (a
            // separation effect) never touches. Dry (clingK 0) skips
            // the branch entirely.
            if (medPair.clingK > 0) {
              const vnNow = (VX[j] - VX[i]) * nx + (VY[j] - VY[i]) * ny;
              if (vnNow > 0) {
                const cap = mediumClingCapture(medPair.clingK, vnNow);
                if (cap > 0) {
                  const jc = -cap / wSum;
                  VX[i] -= nx * jc * w1;
                  VY[i] -= ny * jc * w1;
                  VX[j] += nx * jc * w2;
                  VY[j] += ny * jc * w2;
                  dvI += Math.abs(jc) * w1;
                  dvJ += Math.abs(jc) * w2;
                  jnTotal += Math.abs(jc);
                }
              }
            }
            // #1595 (D1) — friction: the tangential half of the
            // impulse (law in dishMedium.mjs), the mirror of the
            // cross-strata block in dishContacts.mjs — same-kind
            // collisions are most of the dish, and friction that
            // existed only across strata would be a lie you can feel.
            // Read on the post-impulse, post-repel, post-cling
            // velocities, for every mode, exactly as cling reads
            // them: the medium biases, the mode decides, and the
            // events below still key on the approach velocity, which
            // friction never touches. #1596 (D2) — the slide is read
            // at the contact point (v + ω×r) and spread over the
            // spin-inclusive tangential mass (law in dishSpin.mjs),
            // and the same clamped jt torques both discs
            // (Δω = −R·jt/I): no new budget, no second friction.
            // The #1410 feed below still reads normal Δv only
            // (dvI/dvJ are not touched): whether tangential drag —
            // or spin — should shear the dent is a feel question
            // for after the stage plays (D1's deliberate non-witness,
            // carried). Dry (fricK 0) skips the block entirely —
            // and with it every ω write in the engine.
            if (medPair.fricK > 0) {
              const mu = FRIC_MAX * medPair.fricK;
              const tx = -ny,
                ty = nx;
              const vt = spinContactVt((VX[j] - VX[i]) * tx + (VY[j] - VY[i]) * ty, OMEGA[i], ri, OMEGA[j], rj);
              if (vt !== 0) {
                const iI = spinInertia(MASS[i], ri);
                const iJ = spinInertia(MASS[j], rj);
                const jt = mediumFrictionImpulse(mu, jnTotal, vt, spinInvMassT(wSum, ri, iI, rj, iJ));
                if (jt !== 0) {
                  VX[i] -= tx * jt * w1;
                  VY[i] -= ty * jt * w1;
                  VX[j] += tx * jt * w2;
                  VY[j] += ty * jt * w2;
                  OMEGA[i] += spinDeltaOmega(ri, jt, iI);
                  OMEGA[j] += spinDeltaOmega(rj, jt, iJ);
                }
                // #1597 (D3) — bond formation (law in dishLinks.mjs):
                // the pair GRIPPED this step iff friction's stick
                // impulse fit its Coulomb budget — jt is then the
                // unclamped stick value −vt/kt itself, not the
                // clamp. A saturated jt means the pair slid: no
                // grip. (kt recomputed for the verdict: the helper
                // is pure arithmetic, and the impulse call above
                // keeps its D1/D2 pinned form.)
                if (jt === -vt / spinInvMassT(wSum, ri, iI, rj, iJ)) noteBondGrip(this, i, j);
              } else {
                // No slide demand at all — resting wet contact is
                // grip by definition (the pair is held, not sliding).
                noteBondGrip(this, i, j);
              }
            }
            // #1410 — the dent: this resolution's impulse + pressure feed
            // both bodies' deform springs (law in dishDeform.mjs; this
            // file takes the call site only). State only — positions and
            // velocities are already final for this pair.
            feedDishDeform(this, i, this, j, nx, ny, dvI, dvJ, overlap, rsum);
            // #1841 — the press (law in dishMedium.mjs): this pair's
            // contact stamps the shared field at its midpoint, scaled
            // by the wet it carries (medPair.wet). Recorded on the
            // session's list for the driver to serve with the next
            // wet-frame request; null when no field is attached.
            if (wetStamps) noteDishContactStamp(wetStamps, xi + dx / 2, yi + dy / 2, medPair.wet);
            // 4 — events fire on approach only, so a resting pair doesn't
            // strobe its response every step.
            if (vn >= 0) continue;
            if (wantSwap) {
              const t = AI[i];
              AI[i] = AI[j];
              AI[j] = t;
              // #1408 — the disc follows the costume: trim swaps too.
              const tt = this.contactTrim[i];
              this.contactTrim[i] = this.contactTrim[j];
              this.contactTrim[j] = tt;
            } else if (wantDie) {
              // #1416 — in the dish with the ecology mode off, the
              // event is suppressed (populations exactly as dealt);
              // in the mode, the death fires as dealt and is noted.
              if (!eco || ecoOn) {
                ALIVE[j] = 0;
                this._dead.push(j);
                if (ecoOn) ecologyNoteDeath(eco);
              }
            } else if (wantBreed) {
              // #1416 — the breed gate (law in dishEcology.mjs): in
              // the dish with the mode off the event is suppressed;
              // in the mode it must read sparse at the parents'
              // midpoint and fit the pooled cap before it fires.
              if (eco && !ecoOn) {
                // suppressed — the dish's populations are as dealt
              } else if (ecoOn && !ecologyBreedAllowed(eco, (xi + X[j]) / 2, (yi + Y[j]) / 2)) {
                // gated — crowded ground, or the pool is full
              } else {
                const cs = this._breed(i, j, seed, breedCap, minScale, maxScale, minAlpha, maxAlpha, seedOffsets);
                if (cs >= 0) {
                  newborn.add(cs);
                  if (ecoOn) ecologyNoteBirth(eco);
                }
              }
            }
          }
        }
      }
    }

    if (organism) {
      // Contact depenetration moved heads after the spine was rebuilt;
      // re-pin segment 0 so the body doesn't lag the head by a frame.
      for (let s = 0; s < this.n; s++) {
        if (!ALIVE[s]) continue;
        const sp = this.spine[s];
        if (sp && sp.length) {
          sp[0].x = X[s];
          sp[0].y = Y[s];
        }
      }
    }
  }

  /**
   * Breed one child from parents i, j (#167). The child takes a dead slot
   * first (die recycles the index); it grows the population only under the
   * quality cap. It spawns at the parents' midpoint — overlapping both —
   * and the next step's depenetration pushes it clear. All jitter is
   * hashU01(seed, CH.dyn, …) keyed by a per-system breed sequence:
   * deterministic per seed and history.
   */
  _breed(i, j, seed, breedCap, minScale, maxScale, minAlpha, maxAlpha, seedOffsets = null) {
    let cs;
    const T = this._trig; // #1240 — trig source (native Math.* by default)
    if (this._dead.length > 0) {
      cs = this._dead.pop();
    } else {
      if (this.n >= breedCap) return -1;
      this._ensureCapacity(this.n + 1);
      cs = this.n;
      this.n += 1;
    }
    const seq = this._breedSeq;
    this._breedSeq += 1;
    const r1 = hashU01(seed, CH.dyn, 7919 + seq * 4, seedOffsets);
    const r2 = hashU01(seed, CH.dyn, 7920 + seq * 4, seedOffsets);
    const r3 = hashU01(seed, CH.dyn, 7921 + seq * 4, seedOffsets);
    const r4 = hashU01(seed, CH.dyn, 7922 + seq * 4, seedOffsets);
    const m1 = this.mass[i];
    const m2 = this.mass[j];
    const tm = m1 + m2;
    const mx = (this.x[i] + this.x[j]) / 2;
    const my = (this.y[i] + this.y[j]) / 2;
    const cm = tm / 2;
    const cvx = (this.vx[i] * m1 + this.vx[j] * m2) / tm;
    const cvy = (this.vy[i] * m1 + this.vy[j] * m2) / tm;
    this.x[cs] = mx;
    this.y[cs] = my;
    this.vx[cs] = cvx + (r1 - 0.5) * 0.6;
    this.vy[cs] = cvy + (r2 - 0.5) * 0.6;
    this.ax[cs] = 0;
    this.ay[cs] = 0;
    this.mass[cs] = cm;
    this.scale[cs] = minScale + cm * (maxScale - minScale);
    this.baseScale[cs] = this.scale[cs];
    this.rotation[cs] = T.atan2(cvy, cvx) * (180 / Math.PI);
    this.alpha[cs] = minAlpha + cm * (maxAlpha - minAlpha);
    this.phase[cs] = 0;
    this.u[cs] = 0;
    this.seedOffset[cs] = (this.seedOffset[i] + this.seedOffset[j]) / 2;
    // The child inherits one parent's costume and collide layer, seeded.
    this.assetIndex[cs] = r3 < 0.5 ? this.assetIndex[i] : this.assetIndex[j];
    this.contactTrim[cs] = r3 < 0.5 ? this.contactTrim[i] : this.contactTrim[j]; // #1408 — trim follows the costume
    this.cgroup[cs] = r4 < 0.5 ? this.cgroup[i] : this.cgroup[j];
    this.alive[cs] = 1;
    this.color[cs] = r3 < 0.5 ? this.color[i] : this.color[j];
    // #1237 — the slot follows the inherited color (same r3 coin flip), so
    // a bred child of a duplicate-hex parent keeps the parent's slot.
    this.colorSlot[cs] = r3 < 0.5 ? this.colorSlot[i] : this.colorSlot[j];
    this.spine[cs] = [{ x: mx, y: my }];
    // #287 bio-drives — inner life is heritable: energy/drive average
    // (the child starts between its parents' states), grazer follows the
    // collide layer's coin flip, and the pigment working copy follows the
    // costume-inheriting parent so the drift starts from the visible color.
    this.energy[cs] = (this.energy[i] + this.energy[j]) / 2;
    this.drive[cs] = (this.drive[i] + this.drive[j]) / 2;
    // #1596 (D2) — spin is heritable body state like the velocity
    // above: the child starts between its parents' spins
    // (mass-weighted, the COM idiom), with no accumulated roll.
    this.omega[cs] = (this.omega[i] * m1 + this.omega[j] * m2) / tm;
    this.theta[cs] = 0;
    this.grazer[cs] = r4 < 0.5 ? this.grazer[i] : this.grazer[j];
    // #583 — a child inherits one parent's ride outright rather than the
    // average: averaging two points on opposite lobes lands near the origin,
    // which is the fixed point, and the child would never move again.
    {
      const lp = r3 < 0.5 ? i : j;
      this.lorenzX[cs] = this.lorenzX[lp];
      this.lorenzY[cs] = this.lorenzY[lp];
      this.lorenzZ[cs] = this.lorenzZ[lp];
    }
    const cp3 = (r3 < 0.5 ? i : j) * 3;
    this.leakRgb[cs * 3] = this.leakRgb[cp3];
    this.leakRgb[cs * 3 + 1] = this.leakRgb[cp3 + 1];
    this.leakRgb[cs * 3 + 2] = this.leakRgb[cp3 + 2];
    clearDishDeform(this, cs); // #1410 — a newborn starts undented
    clearDishCoalesceSlot(this, cs); // #1411 — and inherits no pair's dwell
    this.ecoCrowd[cs] = 0; // #1416 — and no dead body's crowding exposure
    return cs;
  }

  /**
   * Spine A (#387) — dtSec: seconds since the last frame, clamped by the
   * caller (liveLoop: 8–50 ms). Default 1/60 preserves bit-identical
   * behaviour for the selfcheck harness and the studio bake, where the
   * implicit step was always one frame at 60 Hz.
   *
   * `time` is now loop-accumulated elapsed milliseconds (not Date.now()).
   * liveResolve passes the running clock; the selfcheck passes synthetic
   * values — both deterministic. The ms convention matches the reference
   * engine so the selfcheck comparison stays exact.
   */
  update(layoutParams, activeAssets, palette, seed, time, attractor, seedOffsets = null, dtSec = 1 / 60, law = LAW_V0) {
    if (this.n === 0) return;
    const T = this._trig; // #1240 — trig source (native Math.* by default)
    this._step += 1;
    this._layout = layoutParams;
    // #1410 — the deform switch and the stillness flag ride the params
    // spread-only, like dishSession: never serialized, absent = on /
    // motion allowed. Read here so the dish feed (which runs inside
    // another system's update) and the end-of-step composer agree.
    this._deformOn = layoutParams.deform !== false;
    this._coalesceOn = layoutParams.coalesce !== false; // #1411 — same spread-only switch
    this._pigmentOn = layoutParams.pigment !== false; // #1412 — same spread-only switch
    const deformStill = !!layoutParams.reducedMotion;
    // #710 — restart-from-seed: entering the lorenz behave re-seeds every
    // agent's Lorenz phase state from the seeded hashes, so re-tapping the
    // pill restarts the identical dance (rehearsable) — never a random one,
    // never a resume of the frozen poles. Persist-across-exits was rejected
    // as unrehearsable by feel. Phase state only: positions keep gliding
    // through the behave-switch blend, untouched here.
    const behaveId = layoutParams.behave;
    if (behaveId === 'lorenz' && this._lastBehave !== 'lorenz') {
      for (let i = 0; i < this.n; i++) this._seedLorenzState(i, seed);
    }
    this._lastBehave = behaveId;
    // dtFrames: 1.0 at 60 fps, 2.0 at 30 fps, 0.5 at 120 fps.
    // Multiplied into every per-frame quantity so the physics integrates
    // in real time regardless of frame rate.
    const dtFrames = dtSec * 60;
    const targetCount = layoutParams.particleCount || 100;
    this._floatCount = targetCount;
    const targetCap = Math.max(1, Math.ceil(targetCount));
    if (this._authoredCount !== targetCap) {
      if (targetCap > this._cap) this._ensureCapacity(targetCap);
      if (this.n < targetCap) {
        this._spawnRange(this.n, targetCap, activeAssets, palette, seed, seedOffsets, {
          graze: layoutParams.graze || 0,
        });
      }
      this.n = targetCap;
      this._authoredCount = targetCap;
    }
    // #818 — injected world noise is the owner. The fallback is the same
    // climate (seed || 444). A noise offset shifts the sample, below.
    if (layoutParams.noise) {
      this._noise = layoutParams.noise;
      this._noiseSeed = null;
    } else {
      const ns = seed || 444;
      if (!this._noise || this._noiseSeed !== ns) {
        this._noise = createNoise(ns);
        this._noiseSeed = ns;
      }
    }
    // #278 — palette clicks never recolored the live swarm: colors were
    // baked at init() and update() never revisited them. Re-resolve
    // per-particle colors when the swatch set changes (content-compare —
    // the loop hands a fresh palette object every frame, so identity would
    // miss every time). In-place over the existing array: no allocation,
    // no GC churn. Breeding tints written between switches survive until
    // the next switch, at which point the new palette takes over —
    // matching the still-layer path, where colors re-resolve every frame.
    {
      const swatches = palette?.swatches || ['#ffffff'];
      const sig = swatches.join('|');
      if (this._colorSig !== sig) {
        this._colorSig = sig;
        const n = this.n;
        const cols = this.color;
        for (let i = 0; i < n; i++) {
          const s = i % swatches.length;
          cols[i] = swatches[s];
          this.colorSlot[i] = s; // #1237 — keep the slot with the re-resolved color
        }
        // #1412 — the pigment working copy re-seeds from the new
        // colours (law in dishPigment.mjs): earned pigment belongs to
        // the palette that earned it; the new palette takes over.
        syncDishPigment(this);
      }
    }
    const noise = this._noise;
    const domainOffsetX =
      Number(
        layoutParams.noiseDomainOffsetX ??
          layoutParams.noiseDomainOffset ??
          (seedOffsets?.noise ? seedOffsets.noise * 100 : 0),
      ) || 0;
    const domainOffsetY =
      Number(
        layoutParams.noiseDomainOffsetY ??
          layoutParams.noiseDomainOffset ??
          (seedOffsets?.noise ? seedOffsets.noise * 100 : 0),
      ) || 0;
    const {
      noiseFreq = 0.005,
      noiseSpeed = 0.5,
      swarmCohesion = 1.5,
      gravityWells = 1.0,
      damping = 0.95,
      scale: scaleParam = [0.4, 1.6],
      alpha = [40, 100],
      wind = 1,
      body = 3,
      tight = 0.55,
      // #167 — organism contacts. radius 0 disables the pass entirely.
      contactRadius = 0,
      contactRestitution = 0.5,
      contactRepel = 0,
      contactMode = 'none',
      collideMask = 0xffffffff,
      maxParticles,
      // #287 bio-drives. metabolism 0 = drives off (legacy behaviour).
      metabolism = 0,
      breath = 0,
      // Spine C (#389): motionSmoothing knob wires heading spring lambda scale.
      motionSmoothing = true,
    } = layoutParams;

    const organism = isOrganismMode(layoutParams.mode);
    // #479 Option B — table row + any per-layer overrides, shared with the
    // DAVIS readout/editor via resolveEffectiveBehave() so the two can
    // never disagree on what "effective" means.
    const rawProfile = organism ? resolveEffectiveBehave(layoutParams) : null;
    // #722 — ease the verb row over ~1s of sim time (dtSec, not wall).
    // Retarget from the current blend. Wind kernel held until the ease lands.
    // Lorenz is not a hard cut: its gain eases, and the ODE step warms with it.
    let profile = rawProfile;
    let windHold = null;
    if (organism && rawProfile) {
      const id = layoutParams.behave || 'cruise';
      const stepped = stepBehaveEase(this._behaveEase, id, rawProfile, dtSec, layoutParams.mode);
      this._behaveEase = stepped.state;
      profile = stepped.profile;
      windHold = stepped.windHold;
    }
    // #287 — the scent field exists only for organism casts (drives,
    // chemotaxis, and feeding all read it). Created lazily so cloud-mode
    // sessions never pay for it; persists across init() calls.
    // #509 phase 2 — the resolver may pass one SHARED field
    // (layoutParams.scentField, spread-only like modSteer, never stored):
    // every organism layer then deposits into and reads the same ground,
    // which is the whole point (stigmergy across layers). The shared field
    // is stepped once per tick by the resolver — never here — so per-layer
    // updates must not step it (N layers would decay N× and order-depend).
    const sharedScent = layoutParams.scentField || null;
    if (!sharedScent && organism && !this._scent) this._scent = createScentField();
    const meta = Math.min(2, Math.max(0, metabolism));
    const drivesOn = organism && meta > 0;
    // Chemotaxis is a mold-only sense: the profile opts in with a
    // chemotaxis gain, and pays a deposit so the colony sustains itself.
    const chemOn = organism && (profile.chemotaxis || 0) > BEHAVE_GAIN_EPS;
    // #582 — Levy is a levy-only sense, gated exactly like chemotaxis: the
    // profile opts in with a gain, so no other verb can reach the branch and
    // every existing row integrates the identical force sum it did before.
    // (profile is null outside organism mode, so every read stays behind the
    // organism gate — a cloud cast must not touch the row at all.)
    const levyOn = organism && (profile.levyGain || 0) > BEHAVE_GAIN_EPS;
    const levyGain = levyOn ? profile.levyGain : 0;
    const levyAlpha = levyOn ? profile.levyAlpha : 0;
    // #583 — lorenz is a lorenz-only sense, gated exactly like chemotaxis, so
    // no other verb can reach the branch and every existing row integrates the
    // identical force sum. (profile is null outside organism mode.)
    const lorenzOn = organism && (profile.lorenzGain || 0) > BEHAVE_GAIN_EPS;
    // #710 — phase advances on the selected verb, even while gain is still
    // easing up from epsilon. Otherwise re-entry's first frame skips the
    // step the original entry took and the seeded dance drifts.
    const lorenzPhase = organism && behaveId === 'lorenz';
    const lorenzGain = lorenzOn ? profile.lorenzGain : 0;
    const lorenzRho = lorenzPhase ? rawProfile.lorenzRho || profile.lorenzRho || 28 : 0;
    const leak = Math.min(1, Math.max(0, Number(palette?.leak) || 0));
    const leakOn = organism && leak > 0;
    const maxSpeed = organism ? law.speed.moth : law.speed.cloud; // TL1.3 (#2734): the law's ceilings
    const damp = organism ? Math.max(damping, 0.97) : damping;
    // #1202 — scale is {x, y} now; the particle system is scalar, so it
    // reads the X range (linked = today's behavior, provable no-op).
    const scale = Array.isArray(scaleParam) ? scaleParam : (scaleParam?.x ?? [0.4, 1.6]);
    const [minScale, maxScale] = scale;
    const [minAlpha, maxAlpha] = alpha;
    // Spine A (#387): `time` is now loop-accumulated milliseconds (not
    // Date.now()). The conversion factor stays 0.001 so the selfcheck
    // and the reference engine (particles.reference.mjs) agree exactly.
    const nt = time * noiseSpeed * 0.001;
    const windMul = organism ? wind * profile.wind : 1;

    // Spine F (#392): Divergence-free curl wind default for flock / murmuration / mold.
    // Scatter, cloud swarm, and cruise HYPE keep point wind (noise3D -> angle).
    // #479 — factored into resolveWindMode() (organisms/behave.js) so the
    // DAVIS readout can show it without duplicating this derivation.
    // #722 — explicit windMode/windType still wins. Otherwise hold the
    // kernel we were on until the behave ease completes (no mid-blend flip).
    const useCurl =
      layoutParams.windMode || layoutParams.windType
        ? resolveWindMode(layoutParams) === 'curl'
        : windHold
          ? windHold === 'curl'
          : resolveWindMode(layoutParams) === 'curl';

    const sepRadius = organism ? profile.sepR : 35;
    const aliRadius = organism ? profile.aliR : 60;
    const cohRadius = organism ? profile.cohR : 70;
    // #509 phase 1 — MOD steering: transient per-layer multipliers from a
    // MOD patch (see modSteerByLayer in liveResolve.mjs). Identity by
    // default; folded into whichever weight source is live (table or
    // slider) so drives-hunger below still composes. Never serialized
    // (layoutParams spread only — the store never sees modSteer).
    const steer = layoutParams.modSteer || null;
    const steerAli = steer && Number.isFinite(Number(steer.ali)) ? Number(steer.ali) : 1;
    const steerCoh = steer && Number.isFinite(Number(steer.coh)) ? Number(steer.coh) : 1;
    const steerSep = steer && Number.isFinite(Number(steer.sep)) ? Number(steer.sep) : 1;
    const sepW = (organism ? profile.sep : 1.8) * steerSep;
    const aliW = (organism ? profile.ali : 1.0) * steerAli;
    const cohW = (organism ? profile.coh : swarmCohesion) * steerCoh;
    const attractMul = organism ? profile.attract : 1;
    // #584 — seek/flee retune the force below rather than adding a second
    // attractor. Rows without a seekGain resolve to 1, so nothing changes for
    // them; flee is a negative gain, which flips the same vector.
    // #711 — the row's seekGain now reaches the swarm attractor path too, so
    // the chips act in every mode, not just hype. resolveBehave (raw table)
    // suffices here: seekGain is table-only, never a per-layer override (see
    // BEHAVE_OVERRIDE_FIELDS), so it matches the effective row exactly.
    const seekMul = organism ? resolveSeekGain(profile) : resolveSeekGain(resolveBehave(layoutParams.behave));
    // #1414 — the currents, resolved once per system-step (law in
    // dishCurrents.mjs): in the dish (contactRadius > 0 — the gate
    // C1 set for the medium) the wind and the attractor stop pushing
    // and start carrying — each becomes a velocity the body relaxes
    // toward at a rate inverse to its mass. Outside the dish both
    // hold NO_CURRENTS and the legacy force terms below run
    // bit-identical. The attractor's strength folds its knobs and
    // the row's seek gain together; a zero anywhere resolves off,
    // where the legacy term computes exactly zero anyway.
    const windCurrents = contactRadius > 0 ? dishCurrentsFor(windMul) : NO_CURRENTS;
    const attractorCurrents =
      contactRadius > 0 ? dishCurrentsFor(gravityWells * attractMul * Math.abs(seekMul)) : NO_CURRENTS;
    const rock = obstacleFor({
      dial: layoutParams.obstacle,
      radius: layoutParams.obstacleRadius,
      seed,
      step: this._step,
    });
    const well =
      rock.on && attractor
        ? {
            x: attractor.x,
            y: attractor.y,
            pulls: gravityWells > 0 && attractMul > 0,
            strength: gravityWells * attractMul * ATTRACTOR_GAIN * seekMul,
            drift: ATTRACTOR_DRIFT_SPEED * attractorDriftSign(seekMul),
            currents: attractorCurrents,
          }
        : null;
    // #1415 — the trail reading, resolved once per system-step (law in
    // dishTrails.mjs): this stratum's own trail field and the session's
    // total, behind the same gate C1 set (in the dish = contactRadius
    // > 0). NO_TRAILS whenever the dish holds no substrate — ACCUM
    // never up — and the read below then adds exactly zero.
    const trails = contactRadius > 0 ? dishTrailsFor(layoutParams.dishSession || null, this) : NO_TRAILS;
    const maxRadius = Math.max(sepRadius, aliRadius, cohRadius);
    const maxRadius2 = maxRadius * maxRadius;
    const sepRadius2 = sepRadius * sepRadius;
    const aliRadius2 = aliRadius * aliRadius;
    const cohRadius2 = cohRadius * cohRadius;
    const numParticles = this.n;
    // K3 swarm takeover (#2188) — a spread-only seam on the params, like dishSession: { n, fx, fy } = the GPU kernel's steering
    // acceleration for this system's n agents (the same force sum the loop below computes, from this system's own state, already
    // divided by mass and damped by vigor). When present the force loop below does not run: the accelerations are added to the
    // accumulators (so contact impulses already there still count) and everything after is the legacy step unchanged: the
    // contact pass, damping, thermal kick, speed clamp, integration in float64. Absent = the legacy path, bit for bit.
    let gpuStep = layoutParams.gpuStep && layoutParams.gpuStep.n === numParticles ? layoutParams.gpuStep : null;
    const { cellStart, order, cols, rows, minCx, minCy, cellSize } = this._buildSpatialHash(maxRadius);
    const cx0 = this.canvasW / 2;
    const cy0 = this.canvasH / 2;

    // Hoist the columns the inner loops touch. Property loads off `this`
    // inside a 3-deep loop are the one thing SoA can still get wrong.
    const X = this.x;
    const Y = this.y;
    const VX = this.vx;
    const VY = this.vy;
    const AX = this.ax;
    const AY = this.ay;
    const MASS = this.mass;
    const OMEGA = this.omega;
    const THETA = this.theta; // #1596 (D2) — spin columns
    const ALIVE = this.alive;
    // #287 — drive columns (hoisted; the force loop reads them per agent).
    const ENERGY = this.energy;
    const DRIVE = this.drive;
    const LZX = this.lorenzX;
    const LZY = this.lorenzY;
    const LZZ = this.lorenzZ;
    const LEAKRGB = this.leakRgb;
    const SCENT = sharedScent || this._scent;
    const seedU = seed >>> 0;

    // The organism form of the seam: a function, called HERE with the step's own resolved values (the eased profile, radii, weights,
    // wind kernel, the senses that are on, the step counter), so the kernel's params come from the one derivation above and can never
    // drift from it. It returns the same { n, fx, fy } and writes the drive / Lorenz / pigment state it advanced straight into this
    // system's columns (vigor below reads the new energy, as the legacy loop does).
    if (!gpuStep && typeof layoutParams.gpuStepFn === 'function' && numParticles > 0) {
      const r = layoutParams.gpuStepFn({
        system: this,
        law, // TL1.3 (#2734): the GPU kernel caps speed under the same law as this step
        n: numParticles,
        organism,
        dtFrames,
        step: this._step,
        seed: seedU,
        noiseSeed: this._noiseSeed,
        noiseFreq,
        domainOffsetX,
        domainOffsetY,
        nt,
        useCurl,
        windMul,
        windCurrents,
        attractorCurrents,
        sepRadius,
        aliRadius,
        cohRadius,
        sepW,
        aliW,
        cohW,
        attractor:
          attractor &&
          Number.isFinite(attractor.x) &&
          Number.isFinite(attractor.y) &&
          gravityWells > 0 &&
          attractMul > 0
            ? attractor
            : null,
        attractStrength: gravityWells * attractMul * ATTRACTOR_GAIN * seekMul,
        attractDrift: ATTRACTOR_DRIFT_SPEED * attractorDriftSign(seekMul),
        meta: drivesOn ? meta : 0,
        chemotaxis: chemOn ? profile.chemotaxis : 0,
        levy: levyOn ? { gain: levyGain, alpha: levyAlpha } : null,
        lorenz: lorenzPhase ? { rho: lorenzRho, gain: lorenzGain } : null,
        leak: leakOn ? leak : 0,
        scent: SCENT,
      });
      if (r && r.n === numParticles) gpuStep = r;
    }
    if (gpuStep) {
      const GFX = gpuStep.fx;
      const GFY = gpuStep.fy;
      for (let i = 0; i < numParticles; i++) {
        if (!ALIVE[i]) continue;
        let gx = GFX[i];
        let gy = GFY[i];
        // #1415 — the trail read is a per-body field sample, not a neighbour term: it stays here (the same line as the loop below).
        if (trails.on) {
          const tg = sampleTrailReadGradient(trails, X[i] / this.canvasW, Y[i] / this.canvasH);
          gx += (tg.gx * TRAIL_GAIN) / MASS[i];
          gy += (tg.gy * TRAIL_GAIN) / MASS[i];
        }
        // the organism's centre pull (orbit) is a pure function of the position: it joins the steering sum here, before vigor
        if (organism && profile.orbit) {
          const o = orbitForce(X[i], Y[i], cx0, cy0, profile.orbit);
          gx += o.fx / MASS[i];
          gy += o.fy / MASS[i];
        }
        if (drivesOn) {
          // fatigue damps the whole steering sum (never the contact impulses already in AX), on the energy the kernel just advanced
          const vigor = 0.45 + 0.55 * ENERGY[i];
          gx *= vigor;
          gy *= vigor;
        }
        AX[i] += gx;
        AY[i] += gy;
      }
    }
    for (let i = 0; i < (gpuStep ? 0 : numParticles); i++) {
      // Dead slots integrate nothing and their forces are never consumed
      // (integration skips them; _breed zeroes ax/ay on recycle) — skip the
      // noise3D pair entirely. Behaviour-identical, saves ~2 noise calls
      // per dead particle per frame.
      if (!ALIVE[i]) continue;
      const pxi = X[i];
      const pyi = Y[i];
      const m = MASS[i];
      let fax = AX[i];
      let fay = AY[i];

      if (useCurl) {
        if (!this._curlOut) this._curlOut = { x: 0, y: 0 };
        noise.curl2(
          pxi * noiseFreq + domainOffsetX,
          pyi * noiseFreq + domainOffsetY,
          nt + this.seedOffset[i] * 0.0001,
          0.5,
          this._curlOut,
        );
        if (windCurrents.on) {
          // #1414 — the wind is the dish's current: the body relaxes
          // toward the field's velocity (the curl vector, scaled to a
          // speed), coupled by inverse mass. Field untouched.
          fax += advectAxis(this._curlOut.x * CURRENT_SPEED, VX[i], windCurrents.coupling, m);
          fay += advectAxis(this._curlOut.y * CURRENT_SPEED, VY[i], windCurrents.coupling, m);
        } else {
          fax += (this._curlOut.x * 0.8 * windMul) / m;
          fay += (this._curlOut.y * 0.8 * windMul) / m;
        }
      } else {
        const nval = noise.noise3D(
          pxi * noiseFreq + domainOffsetX,
          pyi * noiseFreq + domainOffsetY,
          nt + this.seedOffset[i] * 0.0001,
        );
        const windAngle = nval * TAU;
        const windShape =
          (noise.noise3D(pxi * noiseFreq + 200 + domainOffsetX, pyi * noiseFreq + 200 + domainOffsetY, nt) + 1.0) * 0.4;
        if (windCurrents.on) {
          // #1414 — point wind as a current: same shape, strength
          // factored out of the magnitude into the coupling, so the
          // target is the field's velocity and wind 0 is absence.
          fax += advectAxis(T.cos(windAngle) * windShape * CURRENT_SPEED, VX[i], windCurrents.coupling, m);
          fay += advectAxis(T.sin(windAngle) * windShape * CURRENT_SPEED, VY[i], windCurrents.coupling, m);
        } else {
          const windMag = windShape * windMul;
          fax += (T.cos(windAngle) * windMag) / m;
          fay += (T.sin(windAngle) * windMag) / m;
        }
      }

      if (organism && profile.orbit) {
        const o = orbitForce(pxi, pyi, cx0, cy0, profile.orbit);
        fax += o.fx / m;
        fay += o.fy / m;
      }
      if (well && pointerForce(rock, well, pxi, pyi, VX[i], VY[i], m, VX[i], VY[i], ROCK_OUT)) {
        fax += ROCK_OUT.x;
        fay += ROCK_OUT.y;
      }
      // #454 — defense in depth: the primary fix guards the attractor at
      // its source (useCanvasViewport.js's zero-size-rect case), but a
      // non-finite x/y here would otherwise divide dx/d to NaN below (the
      // speed clamp further down can't bound NaN — every NaN comparison
      // is false) and poison every particle's position permanently.
      if (
        !rock.on &&
        attractor &&
        Number.isFinite(attractor.x) &&
        Number.isFinite(attractor.y) &&
        gravityWells > 0 &&
        attractMul > 0
      ) {
        const dx = attractor.x - pxi;
        const dy = attractor.y - pyi;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d > 5) {
          if (attractorCurrents.on) {
            // #1414 — chemotaxis rides the same term structure as the
            // current: the body relaxes toward a drift velocity
            // along the well's axis — toward it for a seeking group
            // (food, light), away for a fleeing one (threat), the
            // sign being the row's seek gain (#584). The target
            // flips with the direction, so seekers pool at the well
            // instead of diving through it.
            const drift = ATTRACTOR_DRIFT_SPEED * attractorDriftSign(seekMul);
            fax += advectAxis((dx / d) * drift, VX[i], attractorCurrents.coupling, m);
            fay += advectAxis((dy / d) * drift, VY[i], attractorCurrents.coupling, m);
          } else {
            const forceMag = (gravityWells * attractMul * ATTRACTOR_GAIN * seekMul) / Math.max(20, d * 0.05);
            fax += ((dx / d) * forceMag) / m;
            fay += ((dy / d) * forceMag) / m;
          }
        }
      }

      let sepX = 0;
      let sepY = 0;
      let sepCount = 0;
      let aliX = 0;
      let aliY = 0;
      let aliCount = 0;
      let cohX = 0;
      let cohY = 0;
      let cohCount = 0;
      // #287 LEAK — pigment drift accumulators (neighbour average, folded
      // into the existing cohesion walk; no second traversal).
      let leakR = 0;
      let leakG = 0;
      let leakB = 0;
      // #287 DRIVES — hunger seeks density: the cohesion pull strengthens
      // as energy falls. Computed before the walk so the force below uses
      // the modulated weight.
      const hunger = drivesOn ? 1 - ENERGY[i] : 0;
      const cohWeff = drivesOn ? cohW * (1 + hunger * 1.6) : cohW;
      const cx = Math.floor(pxi / cellSize) - minCx;
      const cy = Math.floor(pyi / cellSize) - minCy;
      // ox outer, oy inner — the Map version's visit order. Changing it
      // reorders the float sums below and moves the behaviour hashes.
      for (let ox = -1; ox <= 1; ox++) {
        const ncx = cx + ox;
        if (ncx < 0 || ncx >= cols) continue;
        for (let oy = -1; oy <= 1; oy++) {
          const ncy = cy + oy;
          if (ncy < 0 || ncy >= rows) continue;
          const c = ncy * cols + ncx;
          const end = cellStart[c + 1];
          for (let k = cellStart[c]; k < end; k++) {
            const j = order[k];
            if (j === i) continue;
            const dx = X[j] - pxi;
            const dy = Y[j] - pyi;
            const d2 = dx * dx + dy * dy;
            // A 3x3 block of maxRadius-sized cells is a 3r x 3r square, but
            // only the radius-r disc can contribute — about 65% of candidates
            // are out of range. Rejecting on squared distance skips their
            // sqrt entirely.
            //
            // Exact, not approximate: sqrt is correctly rounded, so for
            // d2 >= maxRadius2 the sqrt is >= maxRadius (or rounds to exactly
            // maxRadius), and every `dist < radius` test below is false for
            // all three radii. Skipping contributes the same nothing.
            if (d2 >= maxRadius2) continue;
            // Alignment/cohesion only test "is this neighbour within radius"
            // — a squared-distance compare answers that without a sqrt.
            // Separation needs the actual unit vector (dx/dist, dy/dist), so
            // it alone pays for the real sqrt, and only when it is in range.
            if (d2 > 0 && d2 < sepRadius2) {
              const dist = Math.sqrt(d2);
              sepX -= dx / dist;
              sepY -= dy / dist;
              sepCount++;
            }
            if (d2 > 0 && d2 < aliRadius2) {
              aliX += VX[j];
              aliY += VY[j];
              aliCount++;
            }
            if (d2 > 0 && d2 < cohRadius2) {
              cohX += X[j];
              cohY += Y[j];
              cohCount++;
              // #287 LEAK — fold the neighbour's pigment into the drift
              // accumulators. Reads only; the sep/ali/coh sums above are
              // untouched, so the legacy force hashes can't move.
              if (leakOn) {
                const jo3 = j * 3;
                leakR += LEAKRGB[jo3];
                leakG += LEAKRGB[jo3 + 1];
                leakB += LEAKRGB[jo3 + 2];
              }
            }
          }
        }
      }
      if (sepCount > 0) {
        const mag = Math.sqrt(sepX * sepX + sepY * sepY) || 1;
        fax += ((sepX / sepCount / mag) * sepW * sepCount) / m;
        fay += ((sepY / sepCount / mag) * sepW * sepCount) / m;
      }
      if (aliCount > 0 && aliW) {
        const mag = Math.sqrt(aliX * aliX + aliY * aliY) || 1;
        fax += ((aliX / aliCount / mag) * aliW * aliCount) / m;
        fay += ((aliY / aliCount / mag) * aliW * aliCount) / m;
      }
      if (cohCount > 0 && cohW) {
        const steerX = cohX / cohCount - pxi;
        const steerY = cohY / cohCount - pyi;
        const mag = Math.sqrt(steerX * steerX + steerY * steerY) || 1;
        fax += ((steerX / mag) * cohWeff) / m;
        fay += ((steerY / mag) * cohWeff) / m;
      }
      // #287 LEAK — drift the pigment working copy toward the neighbours'
      // average. The visible color[] is only rewritten on the slow cadence
      // after the integration loop (atlas churn guard).
      if (leakOn && cohCount > 0) {
        // Spine A (#387): dt-correct pigment leak rate.
        const kk = leak * 0.004 * dtFrames;
        const o3 = i * 3;
        LEAKRGB[o3] += (leakR / cohCount - LEAKRGB[o3]) * kk;
        LEAKRGB[o3 + 1] += (leakG / cohCount - LEAKRGB[o3 + 1]) * kk;
        LEAKRGB[o3 + 2] += (leakB / cohCount - LEAKRGB[o3 + 2]) * kk;
      }
      if (drivesOn) {
        // #287 DRIVES — the slow inner life, updated in the force pass so
        // feeding can read the neighbour count from this same walk.
        // Fatigue: energy drains at the metabolism rate; feeding restores
        // it — in company, and on strong colony scent (mold sustains
        // itself; a lone cast tires across the set).
        // Spine A (#387): dt-correct energy/drive rates.
        let e = ENERGY[i] - 0.0016 * meta * dtFrames;
        if (cohCount > 0) e += 0.0012 * meta * dtFrames;
        e += SCENT.sample(pxi / this.canvasW, pyi / this.canvasH) * 0.002 * meta * dtFrames;
        ENERGY[i] = e < 0 ? 0 : e > 1 ? 1 : e;
        // Curiosity: a slow deterministic random walk on the drive value.
        // The hash key mixes the step counter so each agent wanders on its
        // own schedule; the +104729 offset keeps it clear of the init and
        // breed draw keys on the same channel.
        const h = hashU01(seedU, CH.dyn, this._step * 131071 + 104729 + i);
        let dd = DRIVE[i] + (h - 0.5) * 0.06 * meta * dtFrames;
        DRIVE[i] = dd < 0 ? 0 : dd > 1 ? 1 : dd;
        // Curious agents wander: a smooth noise-field detour scaled by the
        // drive value and the metabolism rate.
        if (DRIVE[i] > 0.001) {
          const wob = noise.noise3D(
            pxi * noiseFreq + 500,
            pyi * noiseFreq + 500,
            nt + this.seedOffset[i] * 0.0001 + 7.3,
          );
          const wa = wob * TAU;
          const wmag = DRIVE[i] * meta * 0.6;
          fax += (T.cos(wa) * wmag) / m;
          fay += (T.sin(wa) * wmag) / m;
        }
      }
      // #582 LEVY — forage: hold, then stride. The magnitude is heavy-tailed,
      // but a heavy tail drawn fresh EVERY frame is not a Levy walk: over any
      // window you can actually see, ~F independent draws average out and the
      // motion reads Brownian (measured: max/median displacement 6.3 at gain 0
      // vs 6.7 with the branch on — indistinguishable). A flight has to be
      // COMMITTED to. So the draw is keyed by a flight epoch, not the step:
      // each agent holds one heading and one magnitude for LEVY_FLIGHT_FRAMES,
      // then re-draws. Most flights are a hold, a rare one saturates the speed
      // clamp for its whole duration — which is the stride you see.
      //
      // The per-agent phase offset staggers the epoch boundaries; without it
      // every agent would re-draw on the same frame and the field would
      // twitch in unison. Keys are offset (+224717/+224737/+224753) to stay
      // clear of the init, breed and curiosity draws on this channel.
      if (levyOn) {
        const phase = hashU01(seedU, CH.dyn, 224717 + i) * LEVY_FLIGHT_FRAMES;
        const epoch = Math.floor((this._step + phase) / LEVY_FLIGHT_FRAMES);
        const ul = hashU01(seedU, CH.dyn, epoch * 7919 + 224737 + i);
        const ua = hashU01(seedU, CH.dyn, epoch * 7919 + 224753 + i);
        const stride = levyStep(ul, levyAlpha) * levyGain;
        const ang = ua * TAU;
        fax += (T.cos(ang) * stride) / m;
        fay += (T.sin(ang) * stride) / m;
      }
      // #583 LORENZ — ride the flow. The agent's own Lorenz state advances one
      // RK2 step per frame and its VELOCITY is the steering direction, so the
      // heading is bounded but never repeats: it circles one lobe, then flips.
      // Normalised, because the raw derivative runs to ~200 while the whole
      // force budget here is order 1 — the direction is the signal, the gain
      // is the authority. State is per agent, so a flock does not ride in
      // lockstep; it is advanced here (not in the integrator) because it is a
      // steering input, not a position.
      if (lorenzPhase) {
        // #722 — phase is the #710 reseed (full step). The ride warms
        // through eased lorenzGain, applied only once the blend clears epsilon.
        const adv = lorenzAdvance(LZX[i], LZY[i], LZZ[i], lorenzRho, LORENZ_DT * dtFrames);
        LZX[i] = adv.x;
        LZY[i] = adv.y;
        LZZ[i] = adv.z;
        if (lorenzOn) {
          const mag = Math.sqrt(adv.dx * adv.dx + adv.dy * adv.dy);
          if (mag > 1e-9) {
            fax += ((adv.dx / mag) * lorenzGain) / m;
            fay += ((adv.dy / mag) * lorenzGain) / m;
          }
        }
      }
      // #287 MOLD — chemotaxis: climb the scent gradient. Gated to
      // profiles that declare a chemotaxis gain (mold only).
      if (chemOn) {
        const g = SCENT.gradient(pxi / this.canvasW, pyi / this.canvasH);
        fax += (g.gx * profile.chemotaxis) / m;
        fay += (g.gy * profile.chemotaxis) / m;
      }
      // #1415 — stigmergy: climb this stratum's own trail gradient,
      // descend the ground the other strata wore (the gradient algebra
      // lives in dishTrails.mjs — 2·∇own − ∇total). A sense, like
      // chemotaxis above: it joins the same pre-fatigue steering sum,
      // so vigor damps it the same way, and the contact impulses in AX
      // are never touched. Bounded by the field's saturation and
      // TRAIL_GAIN: trails persuade, never steer. NO_TRAILS adds
      // nothing — the branch is not even entered.
      if (trails.on) {
        const tg = sampleTrailReadGradient(trails, pxi / this.canvasW, pyi / this.canvasH);
        fax += (tg.gx * TRAIL_GAIN) / m;
        fay += (tg.gy * TRAIL_GAIN) / m;
      }
      if (drivesOn) {
        // Fatigue damps steering authority — tired creatures respond
        // weakly. Applied to the steering (fax minus the incoming contact
        // impulses in AX), never to the impulses themselves.
        const vigor = 0.45 + 0.55 * ENERGY[i];
        const sx = fax - AX[i];
        const sy = fay - AY[i];
        fax = AX[i] + sx * vigor;
        fay = AY[i] + sy * vigor;
      }
      AX[i] = fax;
      AY[i] = fay;
    }

    // #1407 — the dish: one shared grid across strata. When the resolver
    // (or the bake driver) armed the session this frame, the first enrolled
    // system to reach this point runs the cross-strata pass over every
    // enrolled system's current state — the others still hold their
    // end-of-last-step snapshot, so the pass reads one consistent world.
    // The module disarms the session, so later systems skip. No session,
    // not armed, or not enrolled: nothing runs and this system stays
    // bit-identical to the #167 engine alone. Logic lives in
    // dishContacts.mjs; this file takes the call site only.
    const dishSession = layoutParams.dishSession || null;
    // #1841 — the shared wet field's read, attached to the session by
    // the driver (law in dishMedium.mjs): with it, this step's medium
    // is the field's, sampled per pair and per body; without it, the
    // knob's, exactly as #1413 shipped.
    const wetSampler = dishSession ? dishSession.wetSampler || null : null;
    if (dishSession && dishSession.armed) runDishContacts(dishSession, this);

    // #1416 — petri dish C4: this step's ecology resolution (law in
    // dishEcology.mjs), taken AFTER the cross-strata pass so the
    // breed gate and the pressure step below read the density field
    // the pass just stamped (B3) — every stratum in the step reads
    // the same step's field. Null outside the dish (no session, not
    // enrolled, or enrolment radius 0): the contact pass and the
    // population run exactly as #167 shipped them.
    const ecology = contactRadius > 0 ? dishEcologyFor(dishSession, this) : null;

    // #167 — contact pass. Between forces and integration so impulses flow
    // through the same damping, speed clamp, and wall handling. Skipped
    // entirely when contactRadius is 0: the swarm is then bit-identical to
    // the pre-contact engine (behaviour lock).
    // #1413 — the medium, mapped here at the contact pass call site (law
    // in dishMedium.mjs): this stratum's WETNESS (accumulationWetness,
    // the #970 knob) resolves to curves that bias the pass (restitution,
    // cling) and ride this step's integrator damping (drag). The medium
    // exists only where the dish does — inside this same gate — so a
    // contact-less swarm keeps the pre-C1 path bit for bit, and dry
    // (WETNESS 0, the default) is the identity on all three curves.
    let mediumDampRetention = 1;
    // #1841 — with the field attached, the integrator's drag samples
    // per body (below), so the step's uniform retention stays the
    // identity and the knob medium serves only as the pass's
    // no-field fallback (which, with a sampler attached, never runs).
    let wetDrag = null;
    // #1538 — TEMPO resolved beside the medium (law in
    // dishThermal.mjs): the dish's thermal energy, read from the
    // dishTempo param and the frame's stillness flag (spec §7 —
    // thermal reads the stillness law, not the knob). Exactly the
    // cold identity unless this step runs in a hot dish, so the
    // pre-#1538 integrator arithmetic is untouched bit for bit.
    let thermal = COLD_THERMAL;
    if (contactRadius > 0 && this.n > 1) {
      const medium = dishMediumFor(layoutParams.accumulationWetness);
      if (wetSampler) wetDrag = wetSampler;
      else mediumDampRetention = medium.dampRetention;
      thermal = dishThermalFor(layoutParams.dishTempo, deformStill);
      this._contactPass({
        radius: contactRadius,
        restitution: Math.max(0, Math.min(1, contactRestitution)),
        // #1538 — DENSITY as crowding pressure: the density param
        // scales the repel gain around its shipped default (gain
        // exactly 1 there — dishThermal.mjs), so a default dish
        // presses exactly as it did before the reinterpretation.
        repel: Math.max(0, contactRepel) * crowdingRepelGain(layoutParams.density),
        mode: CONTACT_MODES.includes(contactMode) ? contactMode : 'none',
        umask: collideMask >>> 0,
        medium,
        wetSampler,
        wetStamps: wetSampler ? dishSession.wetStamps : null,
        ecology,
        // #167 — breed grows the population only under the quality cap.
        // Callers thread it in (useSwarmTick: caps.maxParticles; studio
        // bake: caps.maxParticles); without it breed only recycles dead
        // slots and never grows n.
        // #1416 — in the ecology mode the pooled ledger is the cap
        // (the pass's gate checks it before every birth), so the
        // per-system ceiling steps aside entirely.
        breedCap: ecology && ecology.on ? Infinity : Number.isFinite(maxParticles) ? maxParticles : this.n,
        seed: seed >>> 0,
        seedOffsets,
        organism,
        minScale,
        maxScale,
        minAlpha,
        maxAlpha,
      });
    }

    const pad = 120;
    const bodyLen = Math.max(1, Math.min(7, Math.round(body || 1)));
    const follow = Math.max(0.05, Math.min(0.95, tight));

    // Spine A (#387): dt-correct damping. pow(damp, 1.0) === damp
    // exactly at 60 fps, preserving selfcheck golden hashes.
    // #1413 — the medium's drag multiplies in the same pow form;
    // mediumDampRetention is exactly 1 unless this step ran a wet
    // contact pass, so the dry path's product is bit-identical.
    const dampDt = Math.pow(damp, dtFrames) * Math.pow(mediumDampRetention, dtFrames);
    // #1538 — the thermal kick's dt form: a random walk's variance
    // adds per step, so the kick scales with sqrt(dtFrames) and the
    // DIFFUSION RATE is what stays frame-rate true. Exactly 1 at
    // 60 fps, like every other dt form in this integrator.
    const dtSqrt = Math.sqrt(dtFrames);
    // #2925 — calm flight (spread-only, like dishSession): each bird follows its push through a short lag. Off = absent.
    const calm = layoutParams.calmFlight === true ? calmShare(dtSec) : 0;
    this._push = calm > 0 ? calmPushes(this._push, this._cap) : null;
    const roam = calm > 0 && layoutParams.wideRoam === true ? { x: 0, y: 0 } : null; // #2926 (spread-only)

    for (let i = 0; i < numParticles; i++) {
      // #167 — dead particles (die) hold no state and integrate nothing.
      if (!this.alive[i]) continue;
      // Spine A (#387): dt-correct integration.
      // v_new = (v_old + a * dtFrames) * dampDt
      // #1841 — with the shared field attached, the medium's drag is
      // sampled at the body (the same retention law, read here): a
      // dry reading resolves the identity retention, so the product
      // below is the uniform dry product exactly, per body.
      const dampI = wetDrag
        ? Math.pow(damp, dtFrames) * Math.pow(mediumDampRetentionAt(wetDrag(X[i], Y[i])), dtFrames)
        : dampDt;
      if (calm > 0) {
        const push = this._push;
        let rollX = organism ? edgeRoll(X[i], this.canvasW) : 0;
        let rollY = organism ? edgeRoll(Y[i], this.canvasH) : 0;
        if (roam) {
          roamPull(i, X[i], Y[i], time * 0.001, this.canvasW, this.canvasH, roam);
          rollX += roam.x;
          rollY += roam.y;
        }
        AX[i] = push.x[i] += (AX[i] + rollX - push.x[i]) * calm;
        AY[i] = push.y[i] += (AY[i] + rollY - push.y[i]) * calm;
      }
      let vxi = (VX[i] + AX[i] * dtFrames) * dampI;
      let vyi = (VY[i] + AY[i] * dtFrames) * dampI;
      // #1538 — TEMPO: the thermal kick (law in dishThermal.mjs).
      // A Brownian velocity impulse, one draw per axis per body per
      // step from the dyn channel — step-mixed keys in the curiosity
      // walk's idiom, offset far clear of the init / breed /
      // curiosity / levy draws on the channel. Before the speed
      // clamp, so the clamp governs the final velocity exactly as
      // it governs any other impulse. thermal.amp is exactly 0 in a
      // cold or held dish: the branch never runs and the cold path's
      // arithmetic is the pre-#1538 arithmetic bit for bit.
      if (thermal.amp > 0) {
        const tk = this._step * 131071 + i;
        vxi += (hashU01(seedU, CH.dyn, tk + 1048573) * 2 - 1) * thermal.amp * dtSqrt;
        vyi += (hashU01(seedU, CH.dyn, tk + 1048583) * 2 - 1) * thermal.amp * dtSqrt;
      }
      const speed = Math.sqrt(vxi * vxi + vyi * vyi);
      if (speed > maxSpeed) {
        vxi = (vxi / speed) * maxSpeed;
        vyi = (vyi / speed) * maxSpeed;
      }
      // Spine A (#387): dt-correct position step. vxi * 1.0 === vxi at 60 fps.
      let pxi = X[i] + vxi * dtFrames;
      let pyi = Y[i] + vyi * dtFrames;
      AX[i] = 0;
      AY[i] = 0;
      if (speed > 0.04) {
        const next = T.atan2(vyi, vxi) * (180 / Math.PI);
        if (organism || calm > 0) {
          let dlt = next - this.rotation[i];
          while (dlt > 180) dlt -= 360;
          while (dlt < -180) dlt += 360;
          let step = dlt;
          // Spine C (#389): critically damped heading instead of snap / 10°-per-frame.
          // motionSmoothing acts as the lambda scale.
          if (motionSmoothing !== false) {
            const lambdaScale = typeof motionSmoothing === 'number' ? Math.max(0, motionSmoothing) : 1.0;
            const baseLambda = profile?.lambda || (layoutParams.behave === 'scatter' ? 16 : 10);
            const lambda = baseLambda * lambdaScale;
            step = dlt * (1 - Math.exp(-lambda * dtSec));
          }
          const maxTurn = law.turn.degPerSec * dtSec; // TL1.3 (#2734): the law's turn ceiling
          if (step > maxTurn) step = maxTurn;
          if (step < -maxTurn) step = -maxTurn;
          this.rotation[i] += step;
        } else {
          this.rotation[i] = next;
        }
      }
      const mi = MASS[i];
      // Spine A (#387): dt-correct phase advance.
      const ph = (this.phase[i] + 0.004 * noiseSpeed * dtFrames) % 1;
      this.phase[i] = ph;
      let sc = minScale + mi * (maxScale - minScale);
      this.baseScale[i] = sc; // #451 — pre-breath, for order-stable sorting
      // #287 SWELL — breathing multiplies the base scale by
      // 1 + breath * 0.5 * energy * sin(phase + seedOffset). The 0.5 caps
      // the swing at ±50%: the issue's bare `1 + breath * sin(...)` would
      // collapse agents to zero scale at full breath, which reads as a
      // glitch, not a breath. Amplitude follows the agent's energy (1 in
      // cloud mode, where drives never run), so tired creatures breathe
      // shallow. Phase is the flap phase, offset per agent, so the cast
      // never breathes in lockstep. breath = 0 keeps the legacy
      // assignment bit-identical.
      if (breath > 0) {
        sc *= 1 + breath * 0.5 * ENERGY[i] * T.sin(ph * TAU + this.seedOffset[i]);
      }
      this.scale[i] = sc;
      this.alpha[i] = minAlpha + mi * (maxAlpha - minAlpha);
      const spdU = Math.max(0, Math.min(1, speed / maxSpeed));
      if (organism) {
        const flapU = 0.5 + 0.5 * T.sin(ph * TAU + this.seedOffset[i]);
        this.u[i] = Math.max(0, Math.min(1, 0.5 * flapU + 0.5 * spdU));
      } else {
        this.u[i] = spdU;
      }
      if (organism) {
        if (pxi < MARGIN) {
          pxi = MARGIN;
          vxi = Math.abs(vxi) * BOUNCE;
        } else if (pxi > this.canvasW - MARGIN) {
          pxi = this.canvasW - MARGIN;
          vxi = -Math.abs(vxi) * BOUNCE;
        }
        if (pyi < MARGIN) {
          pyi = MARGIN;
          vyi = Math.abs(vyi) * BOUNCE;
        } else if (pyi > this.canvasH - MARGIN) {
          pyi = this.canvasH - MARGIN;
          vyi = -Math.abs(vyi) * BOUNCE;
        }

        let sp = this.spine[i];
        if (!sp || !sp.length) sp = [{ x: pxi, y: pyi }];
        const head = { x: pxi, y: pyi };
        const nextSpine = [head];
        // Spine A (#387): dt-correct spine follow. The per-frame lerp
        // fraction `follow` becomes `1 - pow(1 - follow, dtFrames)`.
        // At dtFrames=1: 1 - pow(1 - follow, 1) === follow exactly.
        const followDt = 1 - Math.pow(1 - follow, dtFrames);
        for (let s = 1; s < bodyLen; s++) {
          const prev = nextSpine[s - 1];
          const cur = sp[s] || sp[sp.length - 1] || head;
          nextSpine.push({ x: cur.x + (prev.x - cur.x) * followDt, y: cur.y + (prev.y - cur.y) * followDt });
        }
        this.spine[i] = nextSpine;
      } else {
        if (pxi < -pad) pxi = this.canvasW + pad;
        else if (pxi > this.canvasW + pad) pxi = -pad;
        if (pyi < -pad) pyi = this.canvasH + pad;
        else if (pyi > this.canvasH + pad) pyi = -pad;
      }
      X[i] = pxi;
      Y[i] = pyi;
      VX[i] = vxi;
      VY[i] = vyi;
      // #1596 (D2) — spin integration: damp + clamp ω and advance
      // θ by the damped rate (law in dishSpin.mjs). Only a body the
      // friction blocks have spun ever enters — ω is exactly 0
      // everywhere else in the engine, so an unspun population's
      // step arithmetic is the pre-D2 arithmetic bit for bit.
      const omI = OMEGA[i];
      if (omI !== 0) {
        const w = spinStepOmega(omI, dtFrames);
        OMEGA[i] = w;
        THETA[i] = spinWrapAngle(THETA[i] + w * dtFrames);
      }
    }

    // #1597 (D3) — links: distance/spring constraints between this
    // system's own bodies, declared per Look on layoutParams
    // (spread-only, like dishSession: never stored, never
    // serialized — absent means no DECLARED links; a dry dish is
    // then the D2 engine bit for bit, while a wet dish may still
    // form bonds from grip) AND bonds formed from sustained wet
    // grip during play (ruled by Matt 2026-10-16; state on the
    // system, law in dishLinks.mjs). Solver: XPBD inside this
    // integrator (ruled by Matt 2026-10-16) — the integration loop
    // above is the prediction; the solve projects the predicted
    // positions and folds the correction back into velocity
    // (Δx/dtFrames), here, before any state step reads positions.
    // Inside the dish gate, like the medium: links are contact
    // law, and a contact-less swarm has no dish to hold them.
    const dishLinks = layoutParams.dishLinks;
    const formedBonds = this._dishBonds && this._dishBonds.formed.size > 0;
    if (contactRadius > 0 && this.n > 1 && ((dishLinks && dishLinks.length) || formedBonds)) {
      solveDishLinks(this, dishLinks, dtFrames);
    }

    // #287 — scent deposit, then the field's own diffuse+decay step. The
    // deposit amount is profile-driven: mold colonies lay trails (and so
    // sustain themselves through scent feeding); other profiles deposit 0
    // but the field still decays. Coordinates are normalized; the field
    // clamps at the edges.
    // deposit amount is profile-driven: mold colonies lay trails (and so
    // sustain themselves through scent feeding); other profiles deposit 0
    // but the field still decays. Coordinates are normalized; the field
    // clamps at the edges. Shared or own — deposits land in the field the
    // reads above sampled (SCENT), so cross-layer trails actually meet.
    const depositField = sharedScent || this._scent;
    if (organism && depositField) {
      const dep = profile.deposit || 0;
      if (dep > 0) {
        const cw = this.canvasW;
        const chh = this.canvasH;
        for (let i = 0; i < numParticles; i++) {
          if (!ALIVE[i]) continue;
          depositField.deposit(X[i] / cw, Y[i] / chh, dep);
        }
      }
      // #509 phase 2 — shared fields step once per tick at the resolver
      // (all deposits landed); own fields step here as before.
      if (!sharedScent) depositField.step();
    }

    // #287 LEAK — pigment write-back cadence. The drift accumulates in
    // leakRgb every step, but color[] (the string the atlas bakes) is only
    // rewritten every 600 steps (~10 s at 60 fps), quantized to 4 bits per
    // channel. Quantization keeps the combo set stable so the atlas bakes
    // once per visible shift instead of churning per frame.
    if (leakOn && this._step % 600 === 0) {
      const q = (v) => Math.round(Math.min(255, Math.max(0, v)) / 16) * 16;
      for (let i = 0; i < numParticles; i++) {
        if (!ALIVE[i]) continue;
        const o3 = i * 3;
        this.color[i] = rgb3ToHex(q(LEAKRGB[o3]), q(LEAKRGB[o3 + 1]), q(LEAKRGB[o3 + 2]));
      }
    }

    // #1410 — petri dish B1: advance the deform springs and compose the
    // rendered squash (law in dishDeform.mjs; this file takes the call
    // site only). Render state only — nothing in the physics above reads
    // it, so the step is free to run or not without moving a single body.
    stepDishDeform(this, dtSec, { reducedMotion: deformStill });
    // #1411 — petri dish B2: advance the coalescence dwell clock and
    // compose this step's merge fields (law in dishCoalesce.mjs). State
    // only, like the deform step above — physics never reads it.
    stepDishCoalesce(this, { reducedMotion: deformStill });
    // #1412 — petri dish B3: the pairs B2's step just composed trade
    // pigment (law in dishPigment.mjs). Colour state only — the trade
    // writes the pigment working copy and color[], never a physics
    // column, so it runs after the coalescence step by construction.
    stepDishPigment(this, dtSec, { reducedMotion: deformStill, shed: !!layoutParams.pigmentShed });
    // #1416 — petri dish C4: sustained crowding thins (law in
    // dishEcology.mjs). Population state only — the step accrues
    // exposure and kills through the ordinary death path; no physics
    // column moves. Participating strata only (the resolution is
    // null or off everywhere else).
    if (ecology && ecology.on) {
      stepDishEcology(this, ecology, { reducedMotion: deformStill });
    }
  }

  getItems(activeAssets) {
    if (!activeAssets || activeAssets.length === 0) return [];
    const lp = this._layout || {};
    const frac = this._floatCount && this._floatCount > 0 ? this._floatCount - Math.floor(this._floatCount) : 0;
    if (!isOrganismMode(lp.mode)) {
      // #167 — dead particles (die) render nothing.
      const items = [];
      for (let i = 0; i < this.n; i++) {
        if (!this.alive[i]) continue;
        let alpha = this.alpha[i];
        if (i === this.n - 1 && frac > 0.001) {
          alpha *= frac;
        }
        // #1596 (D2) — a spun body's roll (θ, radians) rides on
        // top of its heading rotation; θ = 0 forwards the heading
        // exactly as the pre-D2 item carried it.
        const rotI = this.theta[i] !== 0 ? this.rotation[i] + this.theta[i] * (180 / Math.PI) : this.rotation[i];
        items.push({
          x: this.x[i],
          y: this.y[i],
          scale: this.scale[i],
          baseScale: this.baseScale[i],
          rotation: rotI,
          alpha,
          asset: activeAssets[this.assetIndex[i] % activeAssets.length],
          color: this.color[i],
          u: this.u[i],
          colorSlot: this.colorSlot[i], // #1237 — palette slot for accent derivation
          // #287 — grazer flag rides the item so the instance mapping can
          // stamp grazers in the palette bg (eroders).
          graze: this.grazer[i] === 1,
          // #343 — MOD coupling reads a source track's motionMetrics, which
          // needs per-item velocity. Scene units/tick, same as #309's smear.
          vx: this.vx[i],
          vy: this.vy[i],
          // Spine C (#389): per-agent phase for layered life
          seedOffset: this.seedOffset[i],
          // #1410 — impact deform rides the item only while the body is
          // dented or wobbling; at rest the fields are absent, so a rest
          // item is exactly the pre-B1 item.
          ...(this.deformAmt[i] > 0
            ? { deformAmt: this.deformAmt[i], deformAxisX: this.deformAxisX[i], deformAxisY: this.deformAxisY[i] }
            : null),
          ...this._uniqueness(i),
        });
      }
      return items;
    }
    return this._organismItems(activeAssets, lp, frac);
  }

  _organismItems(activeAssets, lp, frac = 0) {
    const T = this._trig; // #1240 — trig source (native Math.* by default)
    const bodyLen = Math.max(1, Math.min(7, Math.round(lp.body || 1)));
    const flap = Number.isFinite(lp.flap) ? lp.flap : 0.35;
    const symmetry = lp.symmetry || 'none';
    const items = [];
    for (let i = 0; i < this.n; i++) {
      if (!this.alive[i]) continue; // #167 — dead particles render nothing.
      const asset = activeAssets[this.assetIndex[i] % activeAssets.length];
      const px = this.x[i];
      const py = this.y[i];
      const pscale = this.scale[i];
      const pbaseScale = this.baseScale[i]; // #451 — pre-breath, for sort stability
      // #1596 (D2) — the body's roll rides its heading, as in the
      // flat path: θ = 0 forwards the heading untouched.
      const protation = this.theta[i] !== 0 ? this.rotation[i] + this.theta[i] * (180 / Math.PI) : this.rotation[i];
      let palpha = this.alpha[i];
      if (i === this.n - 1 && frac > 0.001) {
        palpha *= frac;
      }
      const pu = this.u[i];
      const pcolor = this.color[i];
      // #287 — grazer flag rides every item of a grazer organism so the
      // instance mapping can stamp it in the palette bg (eroders).
      const gz = this.grazer[i] === 1;
      // #1410 — the body's deform rides its spine segments (not the
      // wings: appendages at a reach offset are not the body mass).
      const dfm =
        this.deformAmt[i] > 0
          ? { deformAmt: this.deformAmt[i], deformAxisX: this.deformAxisX[i], deformAxisY: this.deformAxisY[i] }
          : null;
      const sp = this.spine[i] && this.spine[i].length ? this.spine[i] : [{ x: px, y: py }];
      const vx = this.vx[i];
      const vy = this.vy[i];
      for (let s = 0; s < bodyLen; s++) {
        const pt = sp[Math.min(s, sp.length - 1)];
        items.push({
          x: pt.x,
          y: pt.y,
          scale: pscale * (1 - s * 0.1),
          baseScale: pbaseScale * (1 - s * 0.1),
          rotation: protation,
          alpha: palpha * (1 - s * 0.08),
          asset,
          color: pcolor,
          u: pu,
          colorSlot: this.colorSlot[i], // #1237
          key: `o${i}-s${s}`,
          role: s === 0 ? 'body' : 'segment',
          graze: gz,
          vx,
          vy,
          seedOffset: this.seedOffset[i],
          ...(dfm || null), // #1410 — see above
          ...this._uniqueness(i),
        });
      }
      if (symmetry === 'bilateral') {
        const heading = protation * (Math.PI / 180);
        const pxh = T.cos(heading);
        const pyh = T.sin(heading);
        const amp = flap * T.sin(this.phase[i] * TAU + this.seedOffset[i]);
        const reach = 16 + Math.abs(amp) * 20;
        // #109A — one blend ladder per moth, round-robin over the shipped set.
        const ladderId = MOTH_LADDERS[i % MOTH_LADDERS.length].id;
        items.push({
          x: px - pyh * reach,
          y: py + pxh * reach,
          scale: pscale * 0.7,
          baseScale: pbaseScale * 0.7,
          rotation: protation + amp * 18,
          alpha: palpha,
          asset,
          color: pcolor,
          u: pu,
          key: `o${i}-wl`,
          role: 'wing',
          colorSlot: this.colorSlot[i], // #1237
          ladderId,
          graze: gz,
          vx,
          vy,
          seedOffset: this.seedOffset[i],
          ...this._uniqueness(i),
        });
        items.push({
          x: px + pyh * reach,
          y: py - pxh * reach,
          scale: pscale * 0.7,
          baseScale: pbaseScale * 0.7,
          rotation: protation - amp * 18,
          alpha: palpha,
          asset,
          color: pcolor,
          u: pu,
          key: `o${i}-wr`,
          role: 'wing',
          _mirrored: true,
          colorSlot: this.colorSlot[i], // #1237
          ladderId,
          graze: gz,
          vx,
          vy,
          seedOffset: this.seedOffset[i],
          ...this._uniqueness(i),
        });
      } else {
        // #287 — radial fans. The bilateral pair above generalizes to an
        // N-fold fan around the heading. #1202 — RADIAL is pure cyclic
        // rotation (no mirrors); KALEIDO is true dihedral: odd arms are
        // mirrors of their even neighbors across the fold axis (position
        // mirrored, rotation mirrored as 2*fold - rotation, chirality
        // flipped). Ladders round-robin per arm so adjacent arms can blend
        // different wing-open frames.
        const { kind: symKind, folds } = symmetryParts(symmetry);
        if ((symKind === 'radial' || symKind === 'kaleido') && folds >= 3) {
          const heading = protation * (Math.PI / 180);
          const amp = flap * T.sin(this.phase[i] * TAU + this.seedOffset[i]);
          const reach = 16 + Math.abs(amp) * 20;
          for (let k = 0; k < folds; k++) {
            const a = heading - Math.PI / 2 + (TAU * k) / folds;
            const mirrored = symKind === 'kaleido' && k % 2 === 1;
            // Fold axis between arm k-1 and arm k, in degrees (world frame).
            const foldDeg = ((heading - Math.PI / 2 + (TAU * (k - 0.5)) / folds) * 180) / Math.PI;
            const evenRot = protation + amp * 18;
            const ladderId = MOTH_LADDERS[(i + k) % MOTH_LADDERS.length].id;
            items.push({
              x: px + T.cos(a) * reach,
              y: py + T.sin(a) * reach,
              scale: pscale * 0.7,
              baseScale: pbaseScale * 0.7,
              rotation: mirrored ? 2 * foldDeg - evenRot : evenRot,
              alpha: palpha,
              asset,
              color: pcolor,
              u: pu,
              key: `o${i}-f${k}`,
              role: 'wing',
              ladderId,
              graze: gz,
              colorSlot: this.colorSlot[i], // #1237
              vx,
              vy,
              seedOffset: this.seedOffset[i],
              ...this._uniqueness(i),
              ...(mirrored ? { _mirrored: true } : null),
            });
          }
        }
      }
    }
    return items;
  }
}
