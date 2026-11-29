// node studio/poemFitRows.selfcheck.mjs
// #2570 — the poem-fit label collection path: banked poem records (the poem-deal review
// history — landed poems and their fates) become trainable rows for the poem-fit head.
//   1. the fates: an answered revision labels by its read; a silenced one is Matt's hand
//      accepting the pairing; a KEEP banks an accept; a coverage jank rejects by its pole
//   2. the non-rulings: no-stock silences, clean reviews, other-gate jank, unknown pieces
//      and unruled records label nothing — counted, never encoded
//   3. the rows are trainable: features bind to the poem-fit universe, labels sit on the
//      fit line (0 empty / 0.5 fits / 1 crowded), and the artifact carries its summary
import assert from "node:assert/strict";
import {
  buildPoemFitRows,
  fateOfRecord,
  poemFitLabelFor,
  POEMFIT_ROWS_FORMAT,
} from "./poemFitRows.mjs";
import { poemFitFeatureNames } from "../app/src/curator/poemFitFeatures.mjs";
import { fieldFormForDeal } from "../app/src/poets/fieldForm.js";
import { mkRng } from "../app/src/engine/prng.js";

let checks = 0;
const ok = (name) => {
  checks++;
  console.log(`  ok ${checks} — ${name}`);
};

const deal = (poetId, pieceId, seed = 3) =>
  fieldFormForDeal({ poetId, pieceId }, mkRng(seed));
const crowdedForm = deal("gibson", "w11"); // interior register
const emptyForm = deal("gibson", "w5"); // cover register
const deckForm = deal("greenleaf", "g1");

// ── 1. the fates ────────────────────────────────────────────────────────────
{
  assert.deepEqual(
    fateOfRecord({ fieldRevision: { status: "answered", read: "crowded" } }),
    {
      ruling: "revise",
      read: "crowded",
    },
  );
  assert.deepEqual(
    fateOfRecord({ fieldRevision: { status: "silenced", outcome: "held" } }),
    {
      ruling: "accept",
      read: null,
    },
  );
  assert.deepEqual(poemFitLabelFor({ ruling: "revise", read: "empty" }), {
    label: 0,
    weight: 1,
  });
  assert.deepEqual(poemFitLabelFor({ ruling: "reject", read: "crowded" }), {
    label: 1,
    weight: 1,
  });
  assert.deepEqual(poemFitLabelFor({ ruling: "accept", read: null }), {
    label: 0.5,
    weight: 1,
  });
  const artifact = buildPoemFitRows([
    {
      form: crowdedForm,
      fieldRevision: {
        status: "answered",
        read: "crowded",
        doctrine: "ashworth",
      },
    },
    {
      form: emptyForm,
      fieldRevision: { status: "answered", read: "empty", doctrine: "carson" },
    },
    {
      form: deckForm,
      fieldRevision: { status: "silenced", outcome: "form-moved" },
    },
    { layoutParams: { fieldForm: deckForm, poemKeeps: [deckForm] } },
    { form: crowdedForm, fieldReview: { verdict: "janky", gate: "coverage" } },
    { form: emptyForm, fieldReview: { verdict: "janky", gate: "coverageLow" } },
  ]);
  assert.equal(artifact.format, POEMFIT_ROWS_FORMAT);
  assert.equal(artifact.summary.labeled, 6, "every ruled record lands a row");
  assert.deepEqual(
    artifact.rows.map((r) => r.label),
    [1, 0, 0.5, 0.5, 1, 0],
    "labels sit on the fit line: crowded 1, empty 0, accepted pairings 0.5",
  );
  assert.equal(
    artifact.rows[0].features.doctrine,
    "ashworth",
    "the revision record’s doctrine rides the row",
  );
  ok(
    "fates: answered revision labels by its read; silenced = accept; KEEP = accept; coverage jank rejects by pole",
  );
}

// ── 2. the non-rulings ──────────────────────────────────────────────────────
{
  const artifact = buildPoemFitRows([
    {
      form: deckForm,
      fieldRevision: { status: "silenced", outcome: "no-stock" },
    },
    { form: deckForm, fieldRevision: { status: "pending", read: "empty" } },
    { form: deckForm, fieldReview: { verdict: "clean", gate: null } },
    { form: deckForm, fieldReview: { verdict: "janky", gate: "crop" } },
    { form: deckForm },
    {
      form: {
        poetId: "nobody",
        pieceId: "x",
        layout: "grid",
        aspect: 1,
        stamps: [{ ch: "A" }],
      },
    },
    null,
  ]);
  assert.equal(artifact.summary.labeled, 0, "no ruling, no row");
  assert.equal(
    artifact.summary.dropped,
    7,
    "every non-ruling is counted, never encoded",
  );
  ok(
    "non-rulings: no-stock, pending, clean, other-gate jank, unruled, unknown piece, null — dropped and counted",
  );
}

// ── 3. trainable shape ──────────────────────────────────────────────────────
{
  const names = new Set(poemFitFeatureNames());
  const artifact = buildPoemFitRows([
    {
      form: crowdedForm,
      stage: { population: 120, dwellMs: 45000, typeAreaShare: 0.3 },
      fieldRevision: {
        status: "answered",
        read: "crowded",
        doctrine: "ashworth",
      },
    },
  ]);
  const [row] = artifact.rows;
  for (const k of Object.keys(row.features))
    if (k !== "num") assert.ok(names.has(k), `categorical ${k} is declared`);
  for (const k of Object.keys(row.features.num))
    assert.ok(names.has(`num.${k}`), `numeric ${k} is declared`);
  assert.equal(row.features.poet, "gibson", "the voice family rides the row");
  assert.equal(row.features.register, "interior");
  assert.equal(
    row.features.num.stagePopulation,
    120,
    "the stage context rides the row",
  );
  assert.equal(row.features.num.dwellMs, 45000);
  assert.equal(row.features.num.typeAreaShare, 0.3);
  assert.ok(
    row.formKey && row.poetId === "gibson" && row.pieceId === "w11",
    "the row names its pairing",
  );
  ok(
    "trainable shape: features bind to the declared universe; stage context and pairing identity ride along",
  );
}

console.log(`poemFitRows.selfcheck: OK (${checks} checks)`);
