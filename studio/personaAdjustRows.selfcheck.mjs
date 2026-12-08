// personaAdjustRows.selfcheck.mjs — #2362 slice 4: the ruling join, one block per rule of Matt's 2026-12-07 ruling.
// Run: node studio/personaAdjustRows.selfcheck.mjs (also in app/selfcheck.manifest as ../studio/…)
import assert from "node:assert";
import { execFileSync } from "node:child_process";
import { gzipSync } from "node:zlib";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  PERSONA_ADJUST_ROWS_FORMAT,
  PERSONA_ADJUST_ROWS_VERSION,
  extractAdjustRows,
  joinTake,
  takeSeedOf,
} from "./personaAdjustRows.mjs";
import { verdictsFromRows } from "./labelExtractor.mjs";
import { createInputLog } from "../app/src/engine/kernel/replay/inputLog.js";
import {
  validatePersonaAdjustRow,
  PERSONA_ADJUST_ROW_KIND,
} from "../app/src/curator/tasteHead.js";
import { PERSONA_ADJUST_FEATURES_VERSION } from "../app/src/curator/personaAdjustFeatures.mjs";
import { PERSONA_ACTION_RECORD_VERSION } from "../app/src/personas/personaActionRecord.mjs";

const here = dirname(fileURLToPath(import.meta.url));
let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  ok ${n} — ${name}`);
};

const SEED = 4242;
// A take: `frames` resolver inputs carrying the seed and each frame's lockedParams (a map frame → locks standing from then on).
function take({
  actions,
  locksFrom = {},
  frames = 20,
  seed = SEED,
  band = false,
}) {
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
  if (band) perf.band = { seed };
  return perf;
}
const CTX = { density: 40, population: 120, typeCrowding: 0.1 };
const MOVE = [3, "lois", "density", 40, 65, CTX];
const keeps = (seed = SEED) =>
  verdictsFromRows([{ seed, timestamp: "2026-12-01T00:00:00Z" }], []);
const passes = (seed = SEED) =>
  verdictsFromRows([], [{ seed, timestamp: "2026-12-01T00:00:00Z" }]);
const none = verdictsFromRows([], []);
const one = (perf, verdicts) =>
  extractAdjustRows([{ name: "t", perf }], verdicts);

ok(
  "a ledger KEEP labels a LOIS layout move kept (label 1), carrying its recorded context and the take seed",
  () => {
    const a = one(take({ actions: [MOVE] }), keeps());
    assert.equal(a.rows.length, 1);
    const r = a.rows[0];
    assert.equal(r.kind, PERSONA_ADJUST_ROW_KIND);
    assert.equal(r.persona, "lois");
    assert.equal(r.ruling, "kept");
    assert.equal(r.label, 1);
    assert.equal(r.liveTrue, true);
    assert.equal(r.takeSeed, SEED);
    assert.equal(r.features.parameter, "density");
    assert.equal(r.features.family, "layout");
    assert.equal(r.features.num.density, 40);
    assert.equal(r.features.num.population, 120);
    assert.equal(r.features.num.typeCrowding, 0.1);
    assert.equal(r.features.num.delta, 25);
    assert.deepEqual(
      validatePersonaAdjustRow(r),
      r,
      "the row is exactly the app contract",
    );
    assert.equal(a.format, PERSONA_ADJUST_ROWS_FORMAT);
    assert.equal(a.version, PERSONA_ADJUST_ROWS_VERSION);
    assert.equal(a.featuresVersion, PERSONA_ADJUST_FEATURES_VERSION);
  },
);

ok("a ledger PASS labels the move overridden (label 0)", () => {
  const r = one(take({ actions: [MOVE] }), passes()).rows[0];
  assert.equal(r.ruling, "overridden");
  assert.equal(r.label, 0);
});

ok(
  "a LOCK on the moved parameter after the move is overridden — and beats a ledger keep (the targeted label beats the blanket)",
  () => {
    const t = take({ actions: [MOVE], locksFrom: { 8: { density: true } } });
    assert.equal(one(t, none).rows[0].ruling, "overridden", "no ledger needed");
    assert.equal(
      one(t, keeps()).rows[0].ruling,
      "overridden",
      "a kept take, the move locked back",
    );
  },
);

ok(
  "silence is neutral: no ledger verdict and no lock → NO row, counted",
  () => {
    const a = one(take({ actions: [MOVE] }), none);
    assert.equal(a.rows.length, 0);
    assert.equal(a.summary.noSignal, 1);
    assert.equal(a.summary.moves, 1);
    assert.equal(
      one(take({ actions: [MOVE] }), undefined).rows.length,
      0,
      "no ledger map at all is silence too",
    );
  },
);

ok(
  "a lock on ANOTHER parameter, a lock that predates the move, or one past the next move on the parameter is not an override",
  () => {
    assert.equal(
      one(take({ actions: [MOVE], locksFrom: { 8: { count: true } } }), none)
        .rows.length,
      0,
      "another parameter",
    );
    assert.equal(
      one(take({ actions: [MOVE], locksFrom: { 0: { density: true } } }), none)
        .rows.length,
      0,
      "standing before the move",
    );
    const two = [MOVE, [6, "lois", "density", 65, 80, CTX]];
    const late = one(
      take({ actions: two, locksFrom: { 10: { density: true } } }),
      none,
    );
    assert.equal(
      late.rows.length,
      1,
      "the lock at 10 belongs to the SECOND move only",
    );
    assert.equal(late.rows[0].features.num.after, 80);
  },
);

ok(
  "only LOIS layout-family moves join: DAVIS, review.*, fieldForm.*, route:*, trait.* produce no row",
  () => {
    const acts = [
      [1, "davis", "density", 1, 2],
      [2, "davis", "trait.wing", 1, 2],
      [3, "davis", "route:beat>marks.density", null, 0.5],
      [4, "lois", "review.scale", 1, 2],
      [5, "lois", "fieldForm.x", 1, 2],
      [6, "lois", "count", 10, 20],
    ];
    const a = one(take({ actions: acts }), keeps());
    assert.equal(a.rows.length, 1);
    assert.equal(a.rows[0].features.parameter, "count");
    assert.equal(a.summary.notLois, 3);
    assert.equal(a.summary.notLayout, 2);
  },
);

ok(
  "a move recorded with no context yields a move-only row (never an invented context)",
  () => {
    const r = one(take({ actions: [[3, "lois", "density", 40, 65]] }), keeps())
      .rows[0];
    for (const k of [
      "density",
      "population",
      "typeCrowding",
      "compositionPressure",
    ])
      assert.ok(!(k in r.features.num), k);
    assert.equal(r.features.num.delta, 25);
  },
);

ok(
  "a take with no (or a malformed) actions section is skipped and counted; the seed reads band-first, then the first input",
  () => {
    assert.equal(one(take({ actions: null }), keeps()).summary.skipped, 1);
    const bad = take({ actions: [[3, "lois", "density", 40, 65]] });
    bad.actions.version = 99;
    assert.equal(one(bad, keeps()).summary.skipped, 1);
    assert.equal(one(null, keeps()).summary.skipped, 1);
    assert.equal(takeSeedOf(take({ actions: null, seed: 7 })), 7);
    assert.equal(
      takeSeedOf({ ...take({ actions: null, seed: 7 }), band: { seed: 9 } }),
      9,
    );
    assert.equal(takeSeedOf({ inputs: { version: 99, steps: [] } }), null);
  },
);

ok(
  "a take whose seed has no ledger entry is silence; a keep rescues a pass only when strictly later",
  () => {
    assert.equal(one(take({ actions: [MOVE] }), keeps(1)).rows.length, 0);
    const later = verdictsFromRows(
      [{ seed: SEED, timestamp: "2026-12-03T00:00:00Z" }],
      [{ seed: SEED, timestamp: "2026-12-01T00:00:00Z" }],
    );
    assert.equal(one(take({ actions: [MOVE] }), later).rows[0].ruling, "kept");
    const tie = verdictsFromRows(
      [{ seed: SEED, timestamp: "2026-12-01T00:00:00Z" }],
      [{ seed: SEED, timestamp: "2026-12-01T00:00:00Z" }],
    );
    assert.equal(
      one(take({ actions: [MOVE] }), tie).rows[0].ruling,
      "overridden",
    );
  },
);

ok(
  "pure and deterministic: the same takes and ledgers give the same artifact; joinTake counts every move once",
  () => {
    const t = take({
      actions: [MOVE, [5, "lois", "count", 10, 20, { density: 40 }]],
      locksFrom: { 9: { count: true } },
    });
    const a = JSON.stringify(one(t, keeps()));
    assert.equal(a, JSON.stringify(one(t, keeps())));
    const j = joinTake(t, keeps().get(SEED));
    assert.equal(j.counts.moves, 2);
    assert.equal(j.counts.kept + j.counts.overridden, 2);
    assert.equal(j.counts.overridden, 1, "the locked count move");
  },
);

ok(
  "the CLI reads takes + ledgers from disk and writes the trainer-format artifact",
  () => {
    const dir = mkdtempSync(join(tmpdir(), "adjust-rows-"));
    try {
      mkdirSync(join(dir, "takes"));
      mkdirSync(join(dir, "ledgers"));
      writeFileSync(
        join(dir, "takes", "a.kcperf"),
        gzipSync(JSON.stringify(take({ actions: [MOVE] }))),
      );
      writeFileSync(
        join(dir, "takes", "b.json"),
        JSON.stringify(take({ actions: [MOVE], seed: 77 })),
      );
      writeFileSync(
        join(dir, "ledgers", "keeps.jsonl"),
        `${JSON.stringify({ seed: SEED, recipe: { layoutParams: null, paletteId: null }, timestamp: "2026-12-01T00:00:00.000Z", keepContext: null, projectRef: null })}\n`,
      );
      const out = join(dir, "rows.json");
      execFileSync(
        "node",
        [
          join(here, "personaAdjustRows.mjs"),
          "--takes",
          join(dir, "takes"),
          "--ledgers",
          join(dir, "ledgers"),
          "--out",
          out,
        ],
        {
          stdio: "pipe",
        },
      );
      const art = JSON.parse(readFileSync(out, "utf8"));
      assert.equal(art.format, PERSONA_ADJUST_ROWS_FORMAT);
      assert.equal(art.rows.length, 1, "seed 77 has no ledger entry: silence");
      assert.equal(art.rows[0].takeSeed, SEED);
      assert.equal(art.summary.takes, 2);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
);

ok(
  "the artifact format matches the trainer exactly (kind / versions read from the trainer source)",
  () => {
    const py = readFileSync(join(here, "train_persona_adjust_head.py"), "utf8");
    const get = (k) =>
      py.match(new RegExp(`^${k} = (.+)$`, "m"))[1].replace(/"/g, "");
    assert.equal(get("ROWS_FORMAT"), PERSONA_ADJUST_ROWS_FORMAT);
    assert.equal(Number(get("ROWS_VERSION")), PERSONA_ADJUST_ROWS_VERSION);
    assert.equal(get("ROW_KIND"), PERSONA_ADJUST_ROW_KIND);
    assert.equal(
      Number(get("PERSONA_ADJUST_FEATURES_VERSION")),
      PERSONA_ADJUST_FEATURES_VERSION,
    );
  },
);

console.log(`personaAdjustRows.selfcheck: ${n} checks ok`);
