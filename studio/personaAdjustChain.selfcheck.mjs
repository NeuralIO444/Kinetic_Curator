// personaAdjustChain.selfcheck.mjs — #2362 slice 5: the ruling join → trainer → app readback chain, end to end.
//
//   node studio/personaAdjustChain.selfcheck.mjs   (also in app/selfcheck.manifest as ../studio/…)
//
// Slices 2–4 pinned each half of this chain separately: the join (personaAdjustRows.selfcheck) with synthetic
// takes, the trainer (train_persona_adjust_head_selfcheck.py) with hand-built Python rows, and a source-text
// parity check between their format constants. This suite runs the REAL chain the way the studio runs it:
//
//   synthetic takes + ledgers ── personaAdjustRows.mjs CLI ──▶ persona-adjust-rows.json
//   rows ── train_persona_adjust_head.py ──▶ taste.json `adjust` section ──▶ the app's own readback
//   (validateAdjustSection / personaAdjustGateState / rankPersonaAdjustments)
//
// Three legs, one per honest state of the corpus:
//   ZERO  — no labeled rows (today's state): the join emits an empty artifact and the REAL trainer CLI
//           reports no-corpus for both personas, writes nothing, and leaves the taste byte-unchanged.
//           (At zero rows the trainer never reaches a fit, so no xgboost is needed for this leg.)
//   FLOOR — a handful of rows: below the held-out floor nothing ships and the taste stays untouched.
//   SHIP  — a full corpus (250 rows): the trainer ships LOIS's head at held-out Spearman 1.0 and the app
//           reads it back through its own trust boundary — the gate opens for LOIS only and the ranker
//           works her candidates in the head's order (ruling 4), while DAVIS stays shut: under the
//           2026-12-07 conservative join ruling his moves produce no rows, so his corpus is empty by law.
//
// The SHIP leg's fit is an injected fixture head (the trainer selfcheck's pattern: a direction split of
// known scores) — CI has no xgboost, and the fit internals are curator.py's shared, separately pinned
// functions. Everything else in the chain — the join's rows, the trainer's split / ship law / store, the
// artifact bytes, the app's walk over them — is the production code, unmodified.
import assert from "node:assert";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createInputLog } from "../app/src/engine/kernel/replay/inputLog.js";
import {
  adjustHeadEarnedIn,
  personaAdjustGateState,
  rankPersonaAdjustments,
  validateAdjustSection,
} from "../app/src/curator/tasteHead.js";
import { PERSONA_ACTION_RECORD_VERSION } from "../app/src/personas/personaActionRecord.mjs";

const here = dirname(fileURLToPath(import.meta.url));
let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  ok ${n} — ${name}`);
};

// ── synthetic takes ─────────────────────────────────────────────────────────────
// One take = five LOIS layout moves on `density` (raises and lowers alternating) plus one DAVIS move.
// Every take carries a ledger KEEP, so the unlocked moves are kept; the two LOWER moves are locked back
// inside their lock windows, so they are overridden — the join's precedence rule (a targeted lock beats
// the take-level blanket), exercised in every take. Each take therefore yields exactly 5 rows
// (3 kept / 2 overridden) and every take is class-mixed, so any by-take held-out split is too.
const CTX = { density: 40, population: 120, typeCrowding: 0.1 };
const MOVES = [
  [2, "lois", "density", 40, 65, CTX],
  [3, "davis", "trait.wing", 1, 2],
  [4, "lois", "density", 65, 40, CTX],
  [6, "lois", "density", 40, 65, CTX],
  [8, "lois", "density", 65, 40, CTX],
  [10, "lois", "density", 40, 65, CTX],
];
const LOCKS = { 5: { density: true }, 6: {}, 9: { density: true }, 10: {} };

function take({ seed, actions = MOVES, locksFrom = LOCKS, frames = 12 }) {
  const log = createInputLog();
  let locked = {};
  for (let f = 0; f < frames; f++) {
    if (locksFrom[f]) locked = { ...locksFrom[f] };
    log.record({ seed, lockedParams: { ...locked }, loopTimeMs: f });
  }
  const perf = {
    inputs: log.finish
      ? log.finish()
      : { version: 1, frames, steps: log.steps },
  };
  if (actions)
    perf.actions = { version: PERSONA_ACTION_RECORD_VERSION, actions };
  return perf;
}

function writeCorpus(dir, takeCount) {
  const takesDir = join(dir, "takes");
  const ledgersDir = join(dir, "ledgers");
  mkdirSync(takesDir);
  mkdirSync(ledgersDir);
  const keeps = [];
  for (let i = 0; i < takeCount; i++) {
    const seed = 2000 + i;
    writeFileSync(
      join(takesDir, `take-${i}.json`),
      JSON.stringify(take({ seed })),
    );
    keeps.push(
      JSON.stringify({
        seed,
        recipe: { layoutParams: null, paletteId: null },
        timestamp: `2026-12-0${1 + (i % 9)}T00:00:00.000Z`,
        keepContext: null,
        projectRef: null,
      }),
    );
  }
  writeFileSync(join(ledgersDir, "keeps.jsonl"), keeps.join("\n") + "\n");
  writeFileSync(join(ledgersDir, "passes.jsonl"), "");
  return { takesDir, ledgersDir };
}

function runJoin(dir, takesDir, ledgersDir) {
  const out = join(dir, "rows.json");
  execFileSync(
    "node",
    [
      join(here, "personaAdjustRows.mjs"),
      "--takes",
      takesDir,
      "--ledgers",
      ledgersDir,
      "--out",
      out,
    ],
    { stdio: "pipe" },
  );
  return { path: out, artifact: JSON.parse(readFileSync(out, "utf8")) };
}

// The SHIP/FLOOR legs drive the trainer module with an injected fixture fit (CI has no xgboost) —
// the same direction-split head the trainer's own selfcheck ships with, mirrored here.
const DRIVER = `
import json, sys
sys.path.insert(0, sys.argv[1])
import train_persona_adjust_head as tah

def fixture_head(rows, train_idx, columns):
    return {
        "kind": "xgboost-trees",
        "objective": "binary:logistic",
        "baseScore": 0.0,
        "fidelity": 0.0,
        "fitOn": len(train_idx),
        "features": ["direction"],
        "trees": [{"f": 0, "op": "=", "v": "raise", "y": {"leaf": 2.0}, "n": {"leaf": -2.0}, "gain": 1.0}],
    }

rows = json.load(open(sys.argv[2]))
taste = json.load(open(sys.argv[3]))
report = tah.train(rows, taste, sys.argv[4], now="2026-12-09T00:00:00Z",
                   fit_fns={"lois": fixture_head, "davis": fixture_head})
if report["shipped"]:
    with open(sys.argv[3], "w") as fh:
        fh.write(tah.canonical(taste))
with open(sys.argv[5], "w") as fh:
    fh.write(json.dumps(report, sort_keys=True))
`;

function runTrainerModule(dir, rowsPath, tastePath) {
  const driver = join(dir, "chain_driver.py");
  writeFileSync(driver, DRIVER);
  const reportPath = join(dir, "report.json");
  execFileSync(
    "python3",
    [driver, here, rowsPath, tastePath, join(dir, "adjust-heads"), reportPath],
    { stdio: "pipe" },
  );
  return JSON.parse(readFileSync(reportPath, "utf8"));
}

const freshTaste = () => ({ kind: "kc-taste", version: 1 });

// ── ZERO: the empty corpus through the real CLI ─────────────────────────────────
ok(
  "ZERO — no labeled rows: the join emits an empty artifact; the real trainer CLI reports no-corpus for both personas, writes nothing, leaves the taste byte-unchanged",
  () => {
    const dir = mkdtempSync(join(tmpdir(), "adjust-chain-zero-"));
    try {
      const takesDir = join(dir, "takes");
      const ledgersDir = join(dir, "ledgers");
      mkdirSync(takesDir);
      mkdirSync(ledgersDir);
      // one take with no actions section at all — the common case in the wild today
      writeFileSync(
        join(takesDir, "silent.json"),
        JSON.stringify(take({ seed: 7, actions: null })),
      );
      writeFileSync(join(ledgersDir, "keeps.jsonl"), "");
      writeFileSync(join(ledgersDir, "passes.jsonl"), "");
      const rows = runJoin(dir, takesDir, ledgersDir);
      assert.equal(rows.artifact.rows.length, 0);
      assert.equal(rows.artifact.summary.skipped, 1);

      const tastePath = join(dir, "taste.json");
      writeFileSync(tastePath, `${JSON.stringify(freshTaste(), null, 2)}\n`);
      const before = readFileSync(tastePath, "utf8");
      const reportPath = join(dir, "report.json");
      execFileSync(
        "python3",
        [
          join(here, "train_persona_adjust_head.py"),
          "train",
          "--rows",
          rows.path,
          "--taste",
          tastePath,
          "--store",
          join(dir, "adjust-heads"),
          "--report",
          reportPath,
        ],
        { stdio: "pipe" },
      );
      const report = JSON.parse(readFileSync(reportPath, "utf8"));
      assert.equal(report.shipped, false);
      assert.equal(report.rowsSeen, 0);
      assert.equal(report.personas.lois.verdict, "no-corpus");
      assert.equal(report.personas.davis.verdict, "no-corpus");
      assert.equal(
        readFileSync(tastePath, "utf8"),
        before,
        "the taste file is byte-unchanged",
      );
      assert.equal(
        existsSync(join(dir, "adjust-heads")),
        false,
        "no store, no artifacts, no history — nothing was written",
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
);

// ── FLOOR: rows exist but cannot be judged yet ──────────────────────────────────
ok(
  "FLOOR — 15 rows: below the held-out floor the trainer ships nothing and the taste stays untouched",
  () => {
    const dir = mkdtempSync(join(tmpdir(), "adjust-chain-floor-"));
    try {
      const { takesDir, ledgersDir } = writeCorpus(dir, 3);
      const rows = runJoin(dir, takesDir, ledgersDir);
      assert.equal(rows.artifact.rows.length, 15);
      const tastePath = join(dir, "taste.json");
      writeFileSync(tastePath, `${JSON.stringify(freshTaste(), null, 2)}\n`);
      const before = readFileSync(tastePath, "utf8");
      const report = runTrainerModule(dir, rows.path, tastePath);
      assert.equal(report.shipped, false);
      assert.equal(report.personas.lois.verdict, "heldout-floor");
      assert.equal(report.personas.davis.verdict, "no-corpus");
      assert.equal(readFileSync(tastePath, "utf8"), before);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
);

// ── SHIP: the full corpus, read back through the app's own doors ────────────────
ok(
  "SHIP — 250 joined rows train LOIS's head (Spearman 1.0, all 250 stamped); the app validates the shipped section, opens LOIS's gate only, and the ranker works her candidates in the head's order",
  () => {
    const dir = mkdtempSync(join(tmpdir(), "adjust-chain-ship-"));
    try {
      const { takesDir, ledgersDir } = writeCorpus(dir, 50);
      const rows = runJoin(dir, takesDir, ledgersDir);
      assert.equal(rows.artifact.rows.length, 250);
      assert.equal(rows.artifact.summary.kept, 150);
      assert.equal(rows.artifact.summary.overridden, 100);
      assert.equal(
        rows.artifact.summary.notLois,
        50,
        "every DAVIS move is counted, none becomes a row (the 2026-12-07 join law)",
      );
      assert.ok(
        rows.artifact.rows.every((r) => r.persona === "lois"),
        "the corpus is LOIS's alone",
      );

      const tastePath = join(dir, "taste.json");
      writeFileSync(tastePath, `${JSON.stringify(freshTaste(), null, 2)}\n`);
      const report = runTrainerModule(dir, rows.path, tastePath);
      assert.equal(report.rowsSeen, 250);
      assert.equal(report.rowsDropped, 0);
      assert.equal(report.personas.lois.verdict, "shipped");
      assert.equal(report.personas.lois.heldOutSpearman, 1.0);
      assert.equal(
        report.personas.davis.verdict,
        "no-corpus",
        "DAVIS has no rows to train on — his pass is honest, not skipped",
      );
      assert.equal(report.shipped, true);
      assert.ok(
        existsSync(join(dir, "adjust-heads", "lois", "v1.json")),
        "the shipped version's artifact is in the store",
      );
      assert.equal(
        existsSync(join(dir, "adjust-heads", "davis")),
        false,
        "no DAVIS store — nothing of his was written",
      );

      // the app's own readback of the file the trainer wrote
      const taste = JSON.parse(readFileSync(tastePath, "utf8"));
      assert.deepEqual(Object.keys(taste.adjust), ["lois"]);
      const entry = taste.adjust.lois;
      assert.equal(entry.version, 1);
      assert.equal(
        entry.labeledRows,
        250,
        "Q6: ALL of the persona's labeled rows are stamped, train + held-out",
      );
      assert.equal(entry.heldOut, 1.0);
      assert.equal(adjustHeadEarnedIn(entry), true);
      assert.deepEqual(
        validateAdjustSection(taste.adjust),
        taste.adjust,
        "the shipped section passes the app's trust-boundary validation exactly as written",
      );
      const gate = personaAdjustGateState(taste);
      assert.equal(gate.lois.loaded, true);
      assert.equal(gate.lois.earnedIn, true);
      assert.equal(gate.davis.loaded, false);
      assert.equal(gate.davis.earnedIn, false);

      // ruling 4, live in the rails: the head's order binds for LOIS, rules order stands elsewhere
      const lower = { parameter: "density", before: 65, after: 40, context: CTX };
      const raise = { parameter: "density", before: 40, after: 65, context: CTX };
      assert.deepEqual(
        rankPersonaAdjustments(taste, "lois", [lower, raise]),
        [raise, lower],
        "the earned-in head works the raise first — its ranked order, not the rules'",
      );
      assert.deepEqual(
        rankPersonaAdjustments(taste, "davis", [lower, raise]),
        [lower, raise],
        "DAVIS has no earned-in head: his candidates keep rules order",
      );
      assert.deepEqual(
        rankPersonaAdjustments(freshTaste(), "lois", [lower, raise]),
        [lower, raise],
        "a taste with no adjust section ranks nothing — rules order, exactly as today",
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
);

console.log(`personaAdjustChain.selfcheck: ${n} checks ok`);
