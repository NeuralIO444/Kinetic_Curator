// K3 wiring slice (#2188) — the GPU swarm in SHADOW. ON by default since 2026-12-10 (Matt's ruling on #2801, after the
// real-GPU stage measurement: the shadow alone ran 52.7 fps against the 40.4 fps all-off baseline): the per-Look layout
// param `gpuSwarm`, the window flag __KC_GPU_SWARM, or `?gpuSwarm=1` in the URL also ask for it, and an explicit
// __KC_GPU_SWARM === false (what the ?perf=1 toggle row writes) turns it off. When on, each eligible swarm layer's state is handed to the GPU
// kernel before the JS ParticleSystem steps, the GPU takes one step with the SAME params, and after the JS step the two
// are compared. The JS swarm stays authoritative (K0 R4: JS kernels are the reference); NOTHING from the GPU reaches the
// screen or the take. What this buys: real-input parity numbers and per-frame GPU cost + readback cost on the stage
// hardware (#2183) before any kernel takes over. Scent deposits and breeding stay on the CPU (Matt, 2026-11-16: CPU mirror).
//
// TAKEOVER (the same host, one more step): with the loop's `swarmGpu` input marker up, the layer's JS force loop is skipped and the
// kernel's steering accelerations feed the CPU's accumulators (particles.js `gpuStep` seam); the contact pass, damping, thermal kick,
// speed clamp and integration stay JS in float64, so contact impulses and everything downstream compose exactly as before.
//
// Eligible = a cloud swarm, any verb (its behave row gives the seek gain and the wind kernel, both taken from the table); dish layers and
// MOD-steered layers are covered by the force seam. An organism layer is not (its behaviour set has to move together). Anything else is skipped
// and counted, never half-simulated.
import { createGpuSwarm, SWARM_CORE_CLOUD, ATTRACTOR_GAIN } from './swarmSim.mjs';
import { lawFor } from '../engine/motionLaw.mjs'; // teamLab TL1.3 (#2734)
import { hashBase, CH } from '../engine/kernel/rng.js';
import { isOrganismMode } from '../data/layout-modes.js';
import { clampObstacle } from '../engine/obstacle.mjs'; // teamLab TL6.2 (#2753)
import { dishCurrentsFor, ATTRACTOR_DRIFT_SPEED, attractorDriftSign } from '../engine/dishCurrents.mjs';
import { resolveBehave, resolveSeekGain, resolveWindMode } from '../engine/organisms/behave.js';

/** Is the shadow wanted? ON by default (Matt's ruling on #2801, 2026-12-10). The layout param, a truthy window
 *  flag, or `?gpuSwarm=1` in the URL each ask for it, exactly as before; the one new state is the explicit off —
 *  __KC_GPU_SWARM === false, which is what the ?perf=1 toggle row writes — and it beats the default (but not an
 *  explicit ask: a layout param or a URL `gpuSwarm=1` still turns it on, the toggle row's documented honesty).
 *  No window at all (node, a headless probe) still means no shadow: there is no GPU to shadow on. */
export function gpuSwarmWanted(layoutParams, win) {
  if (layoutParams && layoutParams.gpuSwarm) return true;
  if (!win) return false;
  if (win.__KC_GPU_SWARM) return true;
  const search = win.location && typeof win.location.search === 'string' ? win.location.search : '';
  if (/(?:^|[?&])gpuSwarm=1(?:&|$)/.test(search)) return true;
  if (win.__KC_GPU_SWARM === false) return false;
  return true;
}

/**
 * Is the TAKEOVER asked for? A separate flag from the shadow's: the per-Look layout param `gpuSwarmLive`, `window.__KC_GPU_SWARM_LIVE`,
 * or `?gpuSwarmLive=1`. It rides the resolve input as `swarmGpu: 1` (recorded: the take's header then says the GPU swarm ran), and it
 * implies the host runs (the resolver starts it when the marker is up).
 */
export function gpuSwarmLiveWanted(layoutParams, win) {
  if (layoutParams && layoutParams.gpuSwarmLive) return true;
  if (!win) return false;
  if (win.__KC_GPU_SWARM_LIVE) return true;
  const search = win.location && typeof win.location.search === 'string' ? win.location.search : '';
  return /(?:^|[?&])gpuSwarmLive=1(?:&|$)/.test(search);
}

/** Why a layer can't be shadowed, or null if it can. Pure. */
export function swarmIneligibleReason(system, lp, ctx, { organisms = false } = {}) {
  if (!system || !(system.n > 0)) return 'empty';
  // (A cloud swarm reads its behave row for ONE thing, the seek gain (particles.js: every other field is organism-only), so every
  // behave id is covered: the params take the gain from the same table.)
  // (The resolver hands EVERY layer a dishSession and the shared scent field, so their presence says nothing. A layer in the dish
  // contact pass is covered since the force seam: the kernel runs its #1414 currents and the contact impulses compose on the CPU.
  // MOD steering is three weight multipliers, folded into the params.)
  // Likewise every layer gets the shared scent field handed in; what makes it an organism is its mode.
  // An organism layer is covered only by the takeover's callback seam (the kernel has the whole behaviour set); the shadow still sits it out.
  if (!organisms && (isOrganismMode(lp.mode) || lp.organism)) return 'organism';
  if (ctx && ctx.slowRender) return 'slowRender';
  // teamLab TL6.2 (#2753): the kernel has no rock. With a pointer on the stage and OBSTACLE up the layer steps on the CPU, shadow and
  // takeover alike; with no pointer there is no rock, and the kernel still covers it.
  if (ctx && ctx.attractor && clampObstacle(lp.obstacle) > 0) return 'obstacle';
  return null;
}

/** teamLab TL1.3 (#2734) — the GPU swarm's speed ceiling under a law table (absent = v0: SWARM_CORE_CLOUD's own 8.0). */
const lawSwarmMax = (law) => (law && law.speed ? law.speed.swarm : lawFor(0).speed.swarm);

/** The core params the kernel takes for this layer's step — the same mapping the parity selfcheck pins. */
export function swarmCoreParams(lp, ctx, system) {
  const off = (axis) =>
    Number(
      lp[`noiseDomainOffset${axis}`] ??
        lp.noiseDomainOffset ??
        (ctx.seedOffsets?.noise ? ctx.seedOffsets.noise * 100 : 0),
    ) || 0;
  const att = ctx.attractor || null;
  const seekMul = resolveSeekGain(resolveBehave(lp.behave)); // the table's own gain (seek 1.6, flee -1.6, every other verb 1)
  // #509 MOD steering: transient per-layer multipliers on the three boids weights (identity by default), as particles.js folds them
  const st = lp.modSteer || null;
  const mul = (k) => (st && Number.isFinite(Number(st[k])) ? Number(st[k]) : 1);
  // #1414 dish currents: inside the dish (contactRadius > 0) the wind and the well are velocities the body relaxes toward
  const inDish = lp.contactRadius > 0;
  const windCur = inDish ? dishCurrentsFor(1) : null; // the cloud swarm's windMul is 1
  const attCur = inDish ? dishCurrentsFor((lp.gravityWells ?? 1) * Math.abs(seekMul)) : null;
  return {
    ...SWARM_CORE_CLOUD,
    // teamLab TL1.3 (#2734): the kernel's speed cap (u_maxSpeed) is the frame's law (speed.swarm); no law named = v0, today's 8.0
    maxSpeed: lawSwarmMax(ctx.law),
    sepW: 1.8 * mul('sep'),
    aliW: 1.0 * mul('ali'),
    cohW: (lp.swarmCohesion ?? 1.5) * mul('coh'),
    currents: inDish
      ? {
          wind: windCur.on ? windCur.coupling : 0,
          attract: attCur.on ? attCur.coupling : 0,
          drift: ATTRACTOR_DRIFT_SPEED * attractorDriftSign(seekMul),
        }
      : null,
    damping: lp.damping ?? SWARM_CORE_CLOUD.damping,
    dtFrames: Number.isFinite(ctx.dtSec) && ctx.dtSec > 0 ? ctx.dtSec * 60 : 1, // particles.js: dtFrames = dtSec * 60
    attractor: att,
    attractStrength: att ? (lp.gravityWells ?? 1) * ATTRACTOR_GAIN * seekMul : 0,
    canvasW: ctx.canvasW,
    canvasH: ctx.canvasH,
    wind: {
      // a system on the shared world noise has no seed of its own (particles.js nulls it): the resolver says which seed the world noise is
      seed: ctx.noiseSeed ?? system._noiseSeed,
      freq: lp.noiseFreq ?? 0.005,
      offX: off('X'),
      offY: off('Y'),
      nt: ctx.loopTimeMs * (lp.noiseSpeed ?? 0.5) * 0.001,
      // #392: the flock / mold verbs (and an explicit windMode / windType) ride the divergence-free curl wind, the rest the point wind
      curl: resolveWindMode(lp) === 'curl',
    },
  };
}

/**
 * The kernel's params for an ORGANISM layer's step, from the values particles.js itself resolved for the step (the callback seam's
 * context `c`): the eased behave profile, radii, weights, wind kernel, and which senses are on all arrive already derived, so this is
 * a rename, not a second derivation. `fallbackNoiseSeed` is the resolver's world-noise seed (a system on the shared noise has none).
 */
export function organismCoreParams(c, fallbackNoiseSeed) {
  const sys = c.system;
  const inDish = !!(c.windCurrents.on || c.attractorCurrents.on);
  const base = hashBase(c.seed >>> 0, CH.dyn);
  return {
    ...SWARM_CORE_CLOUD,
    maxSpeed: lawSwarmMax(c.law), // teamLab TL1.3 (#2734): the same law particles.js stepped under
    sepR: c.sepRadius,
    aliR: c.aliRadius,
    cohR: c.cohRadius,
    sepW: c.sepW,
    aliW: c.aliW,
    cohW: c.cohW,
    currents: inDish
      ? {
          wind: c.windCurrents.on ? c.windCurrents.coupling : 0,
          attract: c.attractorCurrents.on ? c.attractorCurrents.coupling : 0,
          drift: c.attractDrift,
        }
      : null,
    dtFrames: c.dtFrames,
    attractor: c.attractor,
    attractStrength: c.attractor ? c.attractStrength : 0,
    canvasW: sys.canvasW,
    canvasH: sys.canvasH,
    wind: {
      seed: c.noiseSeed ?? fallbackNoiseSeed ?? 444,
      freq: c.noiseFreq,
      offX: c.domainOffsetX,
      offY: c.domainOffsetY,
      nt: c.nt,
      curl: c.useCurl,
      mul: c.windMul,
    },
    chemotaxis: c.chemotaxis,
    levy: c.levy ? { gain: c.levy.gain, alpha: c.levy.alpha, step: c.step, base } : null,
    lorenz: c.lorenz ? { rho: c.lorenz.rho, gain: c.lorenz.gain } : null,
    drives: c.meta > 0 ? { meta: c.meta, step: c.step, base } : null,
    leak: c.leak,
  };
}

/** Where a dead slot sits in the GPU's copy: far beyond the canvas and every force radius, each slot on its own spot. */
export const DEAD_PARK = 1e7;
export const DEAD_PARK_STEP = 1e3;

const now = () => (typeof performance !== 'undefined' ? performance.now() : 0);

export function createGpuSwarmHost(gl) {
  const layers = new Map(); // layerId -> { gpu, n }
  const scratch = new Map(); // layerId -> Float32Array: the scent grid's upload copy
  const stats = {
    frames: 0,
    skipped: {},
    agents: 0,
    gpuMsAvg: 0,
    gpuMsMax: 0,
    driftPosMax: 0,
    driftVelMax: 0,
    dead: 0, // dead slots parked in the last stepped layer
    applied: 0, // takeover: frames a layer's steering came from the GPU
  };
  const gpuFor = (id, n) => {
    let L = layers.get(id);
    if (!L || L.n !== n) {
      if (L) L.gpu.dispose();
      L = { gpu: createGpuSwarm(gl, n), n };
      layers.set(id, L);
    }
    return L.gpu;
  };
  return {
    stats,
    /** Before the JS step: returns a token for post(), or null when the layer is skipped. */
    pre(layerId, system, lp, ctx, { force = false } = {}) {
      // The SHADOW compares a whole GPU step with the JS step, and the kernel has no contact impulses: a dish layer would only
      // report its contacts as drift, so the shadow sits it out. The takeover (force) covers it: the contacts stay on the CPU.
      const why =
        swarmIneligibleReason(system, lp, ctx, { organisms: force }) ||
        (!force && lp.contactRadius > 0 ? 'contacts' : null);
      if (why) {
        stats.skipped[why] = (stats.skipped[why] || 0) + 1;
        return null;
      }
      const n = system.n;
      const t0 = now();
      const gpu = gpuFor(layerId, n);
      // Dead slots (a bred / culled population): the JS neighbour grid leaves them out, so the kernel must not see them either. They
      // are parked far outside every force radius for the GPU's copy only (distinct spots, so they never meet each other); their own
      // output is garbage nobody reads (the JS integration and the comparison both skip the dead).
      let sx = system.x.subarray(0, n);
      let sy = system.y.subarray(0, n);
      let dead = 0;
      for (let i = 0; i < n; i++) if (!system.alive[i]) dead++;
      if (dead) {
        sx = Float32Array.from(sx);
        sy = Float32Array.from(sy);
        for (let i = 0; i < n; i++) {
          if (system.alive[i]) continue;
          sx[i] = DEAD_PARK + i * DEAD_PARK_STEP;
          sy[i] = DEAD_PARK;
        }
      }
      stats.dead = dead;
      const organism = !!(isOrganismMode(lp.mode) || lp.organism);
      gpu.seed({
        x: sx,
        y: sy,
        vx: system.vx.subarray(0, n),
        vy: system.vy.subarray(0, n),
        mass: system.mass.subarray(0, n),
        seedOffset: system.seedOffset.subarray(0, n),
        // an organism's slow state lives in the system's columns; the kernel advances it and the seam writes it back
        ...(organism
          ? {
              energy: system.energy.subarray(0, n),
              drive: system.drive.subarray(0, n),
              lorenz: {
                x: system.lorenzX.subarray(0, n),
                y: system.lorenzY.subarray(0, n),
                z: system.lorenzZ.subarray(0, n),
              },
              leakRgb: system.leakRgb.subarray(0, n * 3),
            }
          : {}),
      });
      if (organism) {
        // The step itself runs inside particles.js (the callback seam, after it has resolved the eased profile): hand over the grid
        // the kernel's chemotaxis and feeding read, and a token the seam turns into the callback.
        const scent = lp.scentField || system._scent;
        if (scent && scent.copyCells) {
          let cells = scratch.get(layerId);
          if (!cells || cells.length !== scent.cols * scent.rows) {
            cells = new Float32Array(scent.cols * scent.rows);
            scratch.set(layerId, cells);
          }
          scent.copyCells(cells);
          gpu.setScent(cells, scent.cols, scent.rows);
        }
        return { gpu, n, force, organism: true, system, noiseSeed: ctx.noiseSeed, t0 };
      }
      // force = the takeover: the kernel emits its steering acceleration (read().vx/vy) and the CPU integrates; else the shadow's full step
      gpu.step(force ? { ...swarmCoreParams(lp, ctx, system), emit: 'force' } : swarmCoreParams(lp, ctx, system));
      const got = gpu.read();
      const ms = now() - t0;
      stats.frames++;
      stats.agents = n;
      stats.gpuMsAvg += (ms - stats.gpuMsAvg) / stats.frames;
      stats.gpuMsMax = Math.max(stats.gpuMsMax, ms);
      return { got, n, force };
    },
    /**
     * Takeover: the kernel's steering accelerations for this layer as the particles.js seam ({ n, fx, fy }), or null without a
     * force token. The CPU adds them to its accumulators and runs the rest of the legacy step (contacts, damping, clamp, integration).
     */
    forces(token) {
      if (!token || !token.force) return null;
      stats.applied++;
      return { n: token.n, fx: token.got.vx, fy: token.got.vy };
    },
    /**
     * Takeover: what to spread into the layer's update params. A cloud layer gets { gpuStep } (the steering accelerations, already
     * computed); an organism layer gets { gpuStepFn }, which particles.js calls once it has resolved the step: the kernel steps
     * with those values, the advanced drive / Lorenz / pigment state is written back into the system, and the accelerations return.
     */
    seam(token) {
      if (!token || !token.force) return null;
      if (!token.organism) return { gpuStep: this.forces(token) };
      return {
        gpuStepFn: (c) => {
          const { gpu, n, system } = token;
          gpu.step({ ...organismCoreParams(c, token.noiseSeed), emit: 'force' });
          const got = gpu.read();
          if (c.meta > 0 || c.leak > 0) {
            const d = gpu.readDrives();
            for (let i = 0; i < n; i++) {
              if (!system.alive[i]) continue;
              if (c.meta > 0) {
                system.energy[i] = d.energy[i];
                system.drive[i] = d.drive[i];
              }
              if (c.leak > 0) {
                system.leakRgb[i * 3] = d.leakRgb[i * 3];
                system.leakRgb[i * 3 + 1] = d.leakRgb[i * 3 + 1];
                system.leakRgb[i * 3 + 2] = d.leakRgb[i * 3 + 2];
              }
            }
          }
          if (c.lorenz) {
            const z = gpu.readLorenz();
            for (let i = 0; i < n; i++) {
              if (!system.alive[i]) continue;
              system.lorenzX[i] = z.x[i];
              system.lorenzY[i] = z.y[i];
              system.lorenzZ[i] = z.z[i];
            }
          }
          const ms = now() - token.t0;
          stats.frames++;
          stats.agents = n;
          stats.applied++;
          stats.gpuMsAvg += (ms - stats.gpuMsAvg) / stats.frames;
          stats.gpuMsMax = Math.max(stats.gpuMsMax, ms);
          return { n, fx: got.vx, fy: got.vy };
        },
      };
    },
    /** After the JS step: compare the GPU's one step against what the JS swarm just did (alive agents only). */
    post(token, system) {
      if (!token || token.force) return; // a force token carries accelerations, not a state to compare
      const { got, n } = token;
      if (system.n !== n) return; // the population changed under the step (breeding / death): nothing to compare
      for (let i = 0; i < n; i++) {
        if (!system.alive[i]) continue;
        stats.driftPosMax = Math.max(
          stats.driftPosMax,
          Math.abs(got.x[i] - system.x[i]),
          Math.abs(got.y[i] - system.y[i]),
        );
        stats.driftVelMax = Math.max(
          stats.driftVelMax,
          Math.abs(got.vx[i] - system.vx[i]),
          Math.abs(got.vy[i] - system.vy[i]),
        );
      }
    },
    dispose() {
      for (const L of layers.values()) L.gpu.dispose();
      layers.clear();
    },
  };
}
