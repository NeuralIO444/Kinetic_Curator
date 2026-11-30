// dishFluidStage.mjs — FERROFLUID (#1997): the fluid on the resolver's stage. Pure of DOM and clocks.
//
// The resolver is a pure function of the recorded input stream, so the fluid lives HERE, driven only by the
// per-frame stamp the live loop writes on the input — `input.dishFluid = { wakeMs, step, cycleSteps, shed }`,
// with the magnets and dials riding beside it (`input.dishFluidMagnets`, `input.dishFluidDial`). Absent stamp
// = no fluid: the stage drops its state and touches nothing, and a frame without the keys is byte-identical
// to a build without this module.
//
//   ONE INSTANCE, ONE KERNEL — this stage steps the kernel (engine/dishFluid.mjs) at the KERNEL
//   GRID (192×108, #2178 channel 3 — decoupled from the dish grid) at 1/FLUID_GRID_STEP_DIVISOR of
//   the stamp rate. That instance is the whole system: its published density — box-averaged down
//   to the dish grid (96×54), the coupling resolution every consumer already reads — is what the
//   culture's births read (engine/dishFluidCouple.mjs); its fine field at the kernel grid rides
//   the plan beside it (plan.densityFine) for consumers that read finer; it is the
//   state a snapshot restores, and it is the field the stage's attached body seats on (the GPU
//   channel, engine/dishFluidChannel.mjs, driven by the attachment plan this stage publishes). Pure JS over
//   the recorded stream, so the coupling, the snapshot and the visible body are exact on every
//   device. (The first build carried a second, GPU display instance rendering a fluid floor;
//   Matt's ruling later on 2026-11-08 made the system invisible — assets attach to it instead —
//   and the display instance was removed.)
//
//   WAKE / CYCLE — the stamp is a cycle clock (the field culture's shape): when wakeMs changes the
//   fluid re-seeds from the seeded stream under the new wake's seed key, magnets first. A stamp BEHIND
//   the stage (a replay seeking back inside the cycle) rebuilds from the cycle seed — the field at
//   step s of a wake is always the same field.
//
//   COUPLING READ — the culture field handed in (ctx.coupleField) is the culture stage's publication
//   from the LAST applied frame (the resolver captures it before either stage applies): one frame
//   behind, held constant across this frame's steps — the dish's standing read discipline. The fluid's
//   own publication (publishedFluid) is read by the culture side on the next frame, the same way.
//
//   SNAPSHOT — { wakeMs, seed, seedKey, gridStep, magnets, dial, state } where state is the grid
//   field itself (both phases, plain arrays) AT THE KERNEL GRID (192×108 since #2178 channel 3;
//   a pre-slice snapshot's 96×54 state is a different shape and is refused by shape, exactly as
//   any wrong-shaped state always was — see the staging report's recorded-shape flag). The state rides because the fluid's consumed
//   coupling input (the culture's field) CHANGES during a wake — unlike the culture's terrain,
//   which is static per wake and so replays exactly from its seed marks. A step count plus the
//   last field could not reproduce the field the steps actually consumed, so the field itself
//   is the rider: restore loads it verbatim and the continuation is exact under the standing
//   rule (exact iff the subsequent stamped inputs are the take's own).

import {
  createFluid,
  stepFluid,
  fluidDensity,
  fluidKernelDensity,
  fluidSeedKey,
  fluidSeatRows,
  sanitizeMagnets,
  sanitizeFluidDial,
  clampFluidRung,
  FLUID_GRID_COLS,
  FLUID_GRID_ROWS,
  FLUID_KERNEL_COLS,
  FLUID_KERNEL_ROWS,
  FLUID_GRID_STEP_DIVISOR,
  FLUID_SHED_RUNGS,
} from './dishFluid.mjs';

/**
 * K1 slice 3a (#2186) — the fluid's STEP-0 field for a stamp: both phases, as fresh Float32Arrays. This is what a
 * GPU backend uploads as its starting state (the seed is hash-derived and exact everywhere — K0 S5), so a replay
 * that seeks back re-seeds and re-runs on the same device from the same bytes. Pure.
 */
export function fluidSeedState(wakeMs, seed, magnets) {
  const sim = createFluid({
    cols: FLUID_KERNEL_COLS,
    rows: FLUID_KERNEL_ROWS,
    seedKey: fluidSeedKey(Number(seed) | 0, wakeMs),
    magnets: sanitizeMagnets(magnets),
  });
  return { u: Float32Array.from(sim.u), v: Float32Array.from(sim.v) };
}

export function createDishFluidStage() {
  let st = null; // { wakeMs, seed, seedKey, sim, magnets, dial, coupleRef }

  // The coupling publication: ONE stable object, re-pointed on every apply (the publishedField
  // discipline). Inactive whenever no fluid runs, so a consumer can never read a retained frame.
  const publishedFluid = {
    active: false,
    cols: FLUID_GRID_COLS,
    rows: FLUID_GRID_ROWS,
    step: -1,
    wakeMs: null,
    density: null,
    // #2178 channel 3 — the same field at the kernel grid, for consumers that read finer
    // than the dish grid; null under an external (GPU-host) field, whose host publishes
    // density at the dish grid only (its sim runs at the kernel grid and its readback is
    // averaged down — gl/gpuFluidHost.mjs — but it hands this stage no fine field).
    fineCols: FLUID_KERNEL_COLS,
    fineRows: FLUID_KERNEL_ROWS,
    densityFine: null,
  };
  // The attachment plan: ONE stable object the resolver reads after this stage applies
  // (getLastDishFluidPlan). Since #2178 the body is a GPU channel, not resolver items: the
  // plan carries the exact instance's published density, the stamped magnets + dials, and
  // the governor rung's seating terms (seat grid + matter fraction — the kernel ladder's own
  // record; the channel reads its budget from the rung, not the seat/matter axes). Two
  // fields are the RESOLVER's annotations, written each frame it resolves a scene over this
  // plan: `blocked` (the bedrock mask at the dish grid, or null) and `fieldBody` (the
  // channel descriptor the contract carries — engine/dishFluidChannel.mjs — or null). Its
  // density is the publishedFluid array itself — read it the frame you get it, never
  // retain it. Inactive on the same terms.
  const plan = {
    active: false,
    seedKey: 0,
    wakeMs: null,
    step: -1,
    density: null,
    densityFine: null,
    fineCols: FLUID_KERNEL_COLS,
    fineRows: FLUID_KERNEL_ROWS,
    magnets: [],
    dial: { flow: 0.5, pull: 0.7, couple: 0.5 },
    seatCols: FLUID_GRID_COLS,
    seatRows: FLUID_GRID_ROWS,
    matterFrac: 1,
    aspectHW: 0.7,
    blocked: null,
    fieldBody: null,
  };

  function clearPublication() {
    publishedFluid.active = false;
    publishedFluid.step = -1;
    publishedFluid.wakeMs = null;
    publishedFluid.density = null;
    publishedFluid.densityFine = null;
    plan.active = false;
    plan.step = -1;
    plan.density = null;
    plan.densityFine = null;
    plan.blocked = null;
    plan.fieldBody = null;
  }

  function build(wakeMs, seed, magnets) {
    const seedKey = fluidSeedKey(seed, wakeMs);
    st = {
      wakeMs,
      seed,
      seedKey,
      sim: createFluid({ cols: FLUID_KERNEL_COLS, rows: FLUID_KERNEL_ROWS, seedKey, magnets }),
      magnets,
      dial: { flow: 0.5, pull: 0.7, couple: 0.5 },
      coupleRef: null,
      lastPublishedStep: -1,
    };
  }

  const stepOpts = (aspectHW) => ({
    magnets: st.magnets,
    pull: st.dial.pull,
    flow: st.dial.flow,
    couple: st.dial.couple,
    culture: st.coupleRef ? { cols: st.coupleRef.cols, rows: st.coupleRef.rows, level: st.coupleRef.level } : null,
    aspectHW,
  });

  /**
   * Apply the frame's stamp. `ctx`: { seed, magnets, dial, coupleField, W, H } — coupleField is the
   * culture stage's publication object ({ active, cols, rows, level }) or null. Returns true while a
   * fluid runs; false (touching nothing, state dropped) when there is no stamp.
   */
  function apply(stamp, ctx = {}) {
    if (!stamp || typeof stamp !== 'object' || !Number.isFinite(stamp.wakeMs)) {
      st = null;
      clearPublication();
      return false;
    }
    const seed = Number.isFinite(Number(ctx.seed)) ? Number(ctx.seed) | 0 : 0;
    const magnets = sanitizeMagnets(ctx.magnets);
    const dial = sanitizeFluidDial(ctx.dial);
    const aspectHW = ctx.W > 0 && ctx.H > 0 ? ctx.H / ctx.W : 0.7;
    const cf = ctx.coupleField && ctx.coupleField.active && ctx.coupleField.level ? ctx.coupleField : null;
    if (!st || st.wakeMs !== stamp.wakeMs || st.seed !== seed) {
      build(stamp.wakeMs, seed, magnets);
    }
    st.magnets = magnets;
    st.dial = dial;
    st.coupleRef = cf ? { cols: cf.cols | 0, rows: cf.rows | 0, level: cf.level, gen: cf.gen | 0 } : null;

    const rung = FLUID_SHED_RUNGS[clampFluidRung(stamp.shed)];
    const target = Math.max(0, Math.floor((Number(stamp.step) || 0) / FLUID_GRID_STEP_DIVISOR));
    if (!ctx.external && target < st.sim.step) {
      // a replay seeking back inside the cycle: rebuild from the cycle seed
      build(stamp.wakeMs, seed, magnets);
      st.magnets = magnets;
      st.dial = dial;
      st.coupleRef = cf ? { cols: cf.cols | 0, rows: cf.rows | 0, level: cf.level, gen: cf.gen | 0 } : null;
    }
    // K1 slice 3a — an EXTERNAL field: the host (a GPU backend, K0 R1 'gpu.gs.v1') owns the sim and hands this frame's
    // density in (ctx.external = { step, density }, one or more frames behind like every read here). The JS sim then
    // neither steps nor seeks — it stays the seed bookkeeping — and the published density IS the host's array (the
    // read-this-frame contract). A wrong-sized field is ignored, i.e. the JS kernel runs as always.
    const ext =
      ctx.external &&
      ctx.external.density &&
      ctx.external.density.length === FLUID_GRID_COLS * FLUID_GRID_ROWS &&
      Number.isFinite(Number(ctx.external.step))
        ? ctx.external
        : null;
    st.external = !!ext;
    if (ext) {
      publishedFluid.density = ext.density;
      publishedFluid.densityFine = null; // the external host publishes at the dish grid only
      st.lastPublishedStep = -1; // a later return to the JS kernel republishes its own field
    } else {
      const gridBound = rung.steps > 0 ? Math.max(1, Math.round(rung.steps / FLUID_GRID_STEP_DIVISOR)) : 0;
      for (let n = 0; st.sim.step < target && n < gridBound; n++) stepFluid(st.sim, stepOpts(aspectHW));

      if (st.sim.step !== st.lastPublishedStep || !publishedFluid.active) {
        publishedFluid.density = fluidDensity(st.sim);
        publishedFluid.densityFine = fluidKernelDensity(st.sim);
        st.lastPublishedStep = st.sim.step;
      }
    }
    const pubStep = ext ? Math.max(0, Math.floor(Number(ext.step))) : st.sim.step;
    publishedFluid.active = true;
    publishedFluid.step = pubStep;
    publishedFluid.wakeMs = st.wakeMs;

    plan.active = true;
    plan.seedKey = st.seedKey;
    plan.wakeMs = st.wakeMs;
    plan.step = pubStep;
    plan.density = publishedFluid.density;
    plan.densityFine = publishedFluid.densityFine;
    plan.magnets = magnets;
    plan.dial = dial;
    plan.seatCols = rung.seat;
    plan.seatRows = fluidSeatRows(rung.seat);
    plan.matterFrac = rung.matter;
    plan.aspectHW = aspectHW;
    return true;
  }

  return {
    apply,
    publishedFluid,
    plan,
    reset() {
      st = null;
      clearPublication();
    },
    get active() {
      return !!st;
    },
    /** JSON-safe snapshot while a fluid runs; null otherwise. */
    snapshot() {
      if (!st) return null;
      return {
        wakeMs: st.wakeMs,
        seed: st.seed,
        seedKey: st.seedKey,
        gridStep: st.sim.step,
        magnets: st.magnets.map((m) => ({ ...m })),
        dial: { ...st.dial },
        // the grid field itself (see the header): both phases as plain arrays. An EXTERNAL field lives on the host
        // (K1): the JS sim here is only the seed, so it rides as the seed — the host re-seeds and re-runs on restore.
        state: { u: Array.from(st.sim.u), v: Array.from(st.sim.v) },
        ...(st.external ? { external: true } : {}),
      };
    },
    /** Restore a snapshot(): rebuild the bookkeeping and load the recorded field verbatim. */
    restore(snap) {
      st = null;
      clearPublication();
      if (!snap || typeof snap !== 'object' || !Number.isFinite(snap.wakeMs)) return;
      const magnets = sanitizeMagnets(snap.magnets);
      build(snap.wakeMs, Number.isFinite(Number(snap.seed)) ? Number(snap.seed) | 0 : 0, magnets);
      st.magnets = magnets;
      st.dial = sanitizeFluidDial(snap.dial);
      const n = FLUID_KERNEL_COLS * FLUID_KERNEL_ROWS;
      if (
        snap.state &&
        Array.isArray(snap.state.u) &&
        Array.isArray(snap.state.v) &&
        snap.state.u.length === n &&
        snap.state.v.length === n
      ) {
        st.sim.u.set(snap.state.u);
        st.sim.v.set(snap.state.v);
        st.sim.step = Math.max(0, Math.floor(Number(snap.gridStep) || 0));
      }
      publishedFluid.active = true;
      publishedFluid.density = fluidDensity(st.sim);
      publishedFluid.densityFine = fluidKernelDensity(st.sim);
      publishedFluid.step = st.sim.step;
      publishedFluid.wakeMs = st.wakeMs;
      st.lastPublishedStep = st.sim.step;
      // the plan is re-published in full by the next apply; until then it carries the restored
      // field at the ladder's whole terms (the pre-rework restore set stepsAllowed 0 the same way)
      plan.active = true;
      plan.seedKey = st.seedKey;
      plan.wakeMs = st.wakeMs;
      plan.step = st.sim.step;
      plan.density = publishedFluid.density;
      plan.densityFine = publishedFluid.densityFine;
      plan.magnets = magnets;
      plan.dial = st.dial;
      plan.seatCols = FLUID_GRID_COLS;
      plan.seatRows = FLUID_GRID_ROWS;
      plan.matterFrac = 1;
    },
  };
}
