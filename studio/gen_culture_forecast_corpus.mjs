// studio/gen_culture_forecast_corpus.mjs — #2571 earn-in: the offline corpus generator
// for the CULTURE dish forecasting head.
//
//     node studio/gen_culture_forecast_corpus.mjs [--out studio/culture-forecast-rows.json]
//                                                 [--takes 36]
//
// Drives the shipped CULTURE sim AS-IS (engine/cultureWorld.mjs, read-only — nothing in
// the CULTURE lane is modified): creates seeded worlds, sets a room, casts a take through
// castCultureTake, steps with stepCultureWorld, and assembles dish snapshots ONLY from
// the published read faces the features module names:
//   cultureLifeField(world)     → snapshot.lifeField (arrays copied at the snapshot beat:
//                                 the field's own arrays are reused in place by the sim)
//   cultureCitizenAt(world, i)  → per-citizen layout (plan, age, head position)
//   cultureCitizenLife(world,i) → per-citizen life (fat, starvation clock, cause/decay)
//   cultureMorsels(world)       → snapshot.morselCount
//   cultureSoilAt(world, x, y)  → whether a citizen's head stands on dead ground
//   world.gait.room             → snapshot.roomEnergy (the room set through setCultureRoom)
//   world.gait.beats            → the beat clock (see BEAT below)
// Rows are emitted ONLY through curator/cultureForecastFeatures.mjs
// buildForecastRow / buildForecastDataset — never hand-rolled.
//
// BEAT: one beat is one beat of the dish's own gait clock (world.gait.beats — the clock
// cultureGait accumulates on the swarm cadence at the room's tempo, the CLOCK_BEAT
// lineage). takeAgeBeats and citizen ages are read in gait beats; the forecast horizon
// is FORECAST_HORIZON_BEATS (8) gait beats after the snapshot beat. Citizen age in gait
// beats = gait.beats at the snapshot minus gait.beats when the citizen was first seen
// alive (cast citizens: 0; citizens born mid-take: their first-seen beat).
//
// SNAPSHOT FIELDS POPULATED vs ABSENT (honest headless accounting):
//   populated: lifeField, citizens (kind/age/fat/starving/onDead), morselCount,
//              roomEnergy (when the room carries an energy), takeAgeBeats, prevDeadShare
//   absent:    densityField — curator/dishDensityLive.js publishes the STAGE dish's
//              contact-density field (engine/dishDensity, fed by the live resolver);
//              a headless CULTURE world has no resolver frame, so there is no honest
//              density field for it. pressure / pinCount — curator/dishPressure.js reads
//              the stage's pins; a headless world has no pins. Leaving all three absent
//              is the encoding law's consistent absence, on both sides of the boundary.
//   kind mapping: a citizen's plan is its kind, except the strandbeest plan, whose
//              citizens the app itself calls beasts (cultureGait's 'beast' tree) —
//              they are passed as kind 'beast', everything else by its plan name.
//
// LABELS: deaths = snapshot citizens whose cultureCitizenLife reading at the outcome
// beat carries a cause (soil / starvation / predation — counted off the life readings,
// per the features contract); deadGround = the realized dead share of the outcome
// beat's life field (cells with level < 0.5, the extractor's own living line);
// dishCost = null — the label means the live dish's realized frame cost, and a
// headless sandbox has no dish frame to cost; a wall-clock sim-step timing measured
// here would not be that quantity and would break the sim's byte-determinism.
// The rails train the two share outputs on these rows; dishCost stays untrained.
//
// DETERMINISM: the sim is CPU-deterministic by law (cultureWorldSimLaw 'js-exact');
// with dishCost null every row is a pure function of (seed, sheet, room, schedule).
// Re-running with the same --takes regenerates byte-identical output (verified for a
// subset in the earn-in staging report).
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  createCultureWorld,
  castCultureTake,
  stepCultureWorld,
  cultureLifeField,
  cultureCitizenAt,
  cultureCitizenLife,
  cultureMorsels,
  cultureSoilAt,
  setCultureRoom,
} from "../app/src/engine/cultureWorld.mjs";
import {
  CULTURE_CAST_SHEET,
  CULTURE_TAKE_SHEET,
} from "../app/src/engine/cultureLab.mjs";
import {
  FORECAST_HORIZON_BEATS,
  buildForecastRow,
  buildForecastDataset,
} from "../app/src/curator/cultureForecastFeatures.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};
const OUT = opt("out", join(here, "culture-forecast-rows.json"));
const N_TAKES = Number(opt("takes", "36"));
const GENERATED_AT = "2026-11-29";

// ── the take schedule: variety by construction (seeds / rooms / sheets / lengths) ──
const SHEETS = [
  CULTURE_CAST_SHEET,
  CULTURE_TAKE_SHEET,
  { plan: "dish", count: 6 },
  { plan: "moth", count: 4 },
  { plan: "strandbeest", count: 3 },
  {
    roster: [
      { plan: "dish", count: 5 },
      { plan: "moth", count: 3 },
    ],
  },
  {
    roster: [
      { plan: "dish", count: 4 },
      { plan: "strandbeest", count: 2 },
    ],
  },
  { plan: "dish", count: 10 },
];
const ROOMS = [
  { energy: "low", silent: 0, bpm: 72 },
  { energy: "mid", silent: 0, bpm: 90 },
  { energy: "mid", silent: 0, bpm: 120 },
  { energy: "high", silent: 0, bpm: 132 },
  { energy: "high", silent: 0, bpm: 150 },
  { energy: "low", silent: 1, bpm: 84 }, // a silent room: no morsels land — starvation pressure
  { energy: null, silent: 1, bpm: 120 }, // no reading: roomEnergy stays absent
  { energy: "mid", silent: 1, bpm: 100 },
];
const SAMPLE_EVERY_BEATS = 4;

function takeSpec(k) {
  return {
    takeId: `culture-forecast-take-${String(k + 1).padStart(2, "0")}`,
    seed: 2571 * 1000 + k * 7919 + 17,
    sheet: SHEETS[k % SHEETS.length],
    room: ROOMS[k % ROOMS.length],
    // every 4th take changes room energy/tempo halfway through (a restage mid-take)
    roomSwitch: k % 4 === 3 ? ROOMS[(k + 3) % ROOMS.length] : null,
    lengthBeats: 112 + ((k * 37) % 5) * 16, // 112..176 beats
  };
}

const deadShareOf = (field) => {
  let dead = 0;
  for (let i = 0; i < field.level.length; i++) if (field.level[i] < 0.5) dead++;
  return field.level.length ? dead / field.level.length : 0;
};

function runTake(spec) {
  const world = createCultureWorld({ seed: spec.seed });
  setCultureRoom(world, spec.room);
  castCultureTake(world, spec.sheet);
  const rows = [];
  const pending = []; // snapshots waiting for their outcome beat
  const birthBeat = new Map(); // citizen index -> gait beat first seen alive
  let prevDeadShare = null;
  let nextSample = SAMPLE_EVERY_BEATS;
  let switched = false;

  const snapshot = () => {
    const field = cultureLifeField(world);
    const citizens = [];
    const aliveIdx = [];
    for (let i = 0; i < world.citizens.list.length; i++) {
      const layout = cultureCitizenAt(world, i);
      if (!layout.alive) continue;
      if (!birthBeat.has(i)) birthBeat.set(i, world.gait.beats);
      const life = cultureCitizenLife(world, i);
      const head = layout.parts[0];
      const soil = cultureSoilAt(world, head.x, head.y);
      citizens.push({
        kind: layout.plan === "strandbeest" ? "beast" : layout.plan,
        age: world.gait.beats - birthBeat.get(i),
        fat: life.fat,
        starving: life.starving > 0,
        onDead: !soil.living,
      });
      aliveIdx.push(i);
    }
    const snap = {
      lifeField: {
        cols: field.cols,
        rows: field.rows,
        gen: field.gen,
        level: Array.from(field.level),
        activity: Array.from(field.activity),
      },
      citizens,
      morselCount: cultureMorsels(world).length,
      takeAgeBeats: world.gait.beats,
    };
    const energy = world.gait.room.energy;
    if (energy) snap.roomEnergy = energy;
    if (prevDeadShare !== null) snap.prevDeadShare = prevDeadShare;
    prevDeadShare = deadShareOf(field);
    return { snap, aliveIdx, beat: world.gait.beats };
  };

  const settleOutcomes = () => {
    while (
      pending.length &&
      world.gait.beats >= pending[0].beat + FORECAST_HORIZON_BEATS - 1e-9
    ) {
      const p = pending.shift();
      let deaths = 0;
      for (const i of p.aliveIdx) {
        const life = cultureCitizenLife(world, i);
        if (life.cause) deaths++; // died within the horizon, per its life reading
      }
      const row = buildForecastRow(
        p.snap,
        {
          deaths,
          deadShare: deadShareOf(cultureLifeField(world)),
          dishCostMs: null,
        },
        { takeId: spec.takeId },
      );
      if (row) rows.push(row);
    }
  };

  while (world.gait.beats < spec.lengthBeats) {
    stepCultureWorld(world);
    if (
      !switched &&
      spec.roomSwitch &&
      world.gait.beats >= spec.lengthBeats / 2
    ) {
      setCultureRoom(world, spec.roomSwitch);
      switched = true;
    }
    if (world.gait.beats >= nextSample) {
      pending.push(snapshot());
      nextSample += SAMPLE_EVERY_BEATS;
    }
    settleOutcomes();
  }
  // drain: step the remaining horizon so the last snapshots label too
  const endBeat = world.gait.beats;
  while (pending.length) {
    stepCultureWorld(world);
    settleOutcomes();
    if (world.gait.beats > endBeat + FORECAST_HORIZON_BEATS + 1) break; // safety, never expected
  }
  return rows;
}

const allRows = [];
const perTake = [];
for (let k = 0; k < N_TAKES; k++) {
  const spec = takeSpec(k);
  const rows = runTake(spec);
  perTake.push(`${spec.takeId}: ${rows.length}`);
  allRows.push(...rows);
}
const dataset = { ...buildForecastDataset(allRows), generatedAt: GENERATED_AT };
writeFileSync(OUT, JSON.stringify(dataset, null, 1) + "\n");
console.log(
  `gen_culture_forecast_corpus: ${dataset.rows.length} valid rows from ${N_TAKES} takes -> ${OUT}`,
);
for (const line of perTake) console.log(`  ${line}`);
