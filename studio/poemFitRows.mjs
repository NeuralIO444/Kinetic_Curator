// studio/poemFitRows.mjs — #2570: banked poem records → poem-fit label rows.
//
//   node studio/poemFitRows.mjs --sessions <file-or-dir> [--sessions ...] [--out poemfit-rows.json]
//
// Draft #3's training data: Matt's rulings on standing poems. Every accept, reject, or
// self-requested revision of a poem/stage pairing is a label row. The banked records the
// instrument already keeps are the seed (the poem-deal review history — landed poems and
// their fates):
//
//   fieldRevision (layoutSlice, #2151) — the critical pass's own record:
//     status 'answered'  → a revision was requested and the poem answered: a REVISE ruling,
//                          labeled by the record's own read (empty → 0, crowded → 1).
//     status 'silenced'  → the performer's hand overrode the pending request (form moved,
//                          held, exempt, tempo left watching): an ACCEPT ruling — Matt's
//                          hand said leave this pairing standing (label 0.5, the fit band).
//                          Outcome 'no-stock' names no ruling (the cache had nothing to
//                          answer with) and is dropped, never guessed at.
//   poemKeeps (poets/poemRow.mjs) — a form Matt banked with KEEP is an ACCEPT (0.5).
//   fieldReview (#2006) — a landed poem the review loop judged 'janky' on a COVERAGE gate
//     is a REJECT labeled by the gate's pole: 'coverage' (ink over the ceiling) → crowded
//     (1); 'coverageLow' (ink under the floor) → empty (0). Jank on any other gate is a
//     geometry verdict, not a fit ruling, and labels nothing.
//
// The label is the pairing's place on the fit line the head scores: 0 = reads empty,
// 0.5 = fits (no request), 1 = reads crowded. Held-out Spearman is computed against these
// label weights (A2). Priority when a record carries several fates: the revision record
// first (it is the pairing's own critical history), then the keep, then the review.
//
// Live-true law (A2/Q1): a row is encoded only from a form that sanitizes and a piece the
// supply knows, through the app's own poemFitFeatures — the trainer trains on exactly what
// the live scorer will see, and nothing else. Records that carry no ruling, or no honest
// form, are counted in the summary, never encoded. With no rulings banked yet this honestly
// emits zero rows — the machinery ships dark until labels accrue, exactly as the voice rows
// did before lines were signed.
import {
  existsSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  poemFitFeatures,
  POEMFIT_FEATURES_VERSION,
} from "../app/src/curator/poemFitFeatures.mjs";
import {
  findPoetPiece,
  sanitizeFieldForm,
} from "../app/src/poets/fieldForm.js";
import { isPoemKept, poemFormKey } from "../app/src/poets/poemRow.mjs";

export const POEMFIT_ROWS_FORMAT = "kc-poemfit-rows";
export const POEMFIT_ROWS_VERSION = 1;

/** The fit-line label each ruling carries: empty pole 0, fits 0.5, crowded pole 1. */
export const POEMFIT_LABELS = Object.freeze({
  empty: 0,
  fits: 0.5,
  crowded: 1,
});

/**
 * One banked record's ruling, or null when the record names none. The record is a session
 * snapshot in any of the shapes the instrument banks: { form | fieldForm | layoutParams,
 * poemKeeps?, fieldReview?, fieldRevision? }.
 */
export function fateOfRecord(record) {
  if (!record || typeof record !== "object") return null;
  const rev =
    record.fieldRevision && typeof record.fieldRevision === "object"
      ? record.fieldRevision
      : null;
  if (
    rev &&
    rev.status === "answered" &&
    (rev.read === "empty" || rev.read === "crowded")
  )
    return { ruling: "revise", read: rev.read };
  if (rev && rev.status === "silenced" && rev.outcome !== "no-stock")
    return { ruling: "accept", read: null };
  const form =
    record.form ?? record.fieldForm ?? record.layoutParams?.fieldForm ?? null;
  const keeps = record.poemKeeps ?? record.layoutParams?.poemKeeps ?? null;
  if (form && isPoemKept(keeps, form)) return { ruling: "accept", read: null };
  const review =
    record.fieldReview && typeof record.fieldReview === "object"
      ? record.fieldReview
      : null;
  if (review && review.verdict === "janky" && review.gate === "coverage")
    return { ruling: "reject", read: "crowded" };
  if (review && review.verdict === "janky" && review.gate === "coverageLow")
    return { ruling: "reject", read: "empty" };
  return null;
}

/** A ruling → its label row values: { label, weight } on the fit line. */
export function poemFitLabelFor(fate) {
  if (!fate) return null;
  if (fate.ruling === "accept")
    return { label: POEMFIT_LABELS.fits, weight: 1 };
  if (
    (fate.ruling === "revise" || fate.ruling === "reject") &&
    fate.read === "empty"
  )
    return { label: POEMFIT_LABELS.empty, weight: 1 };
  if (
    (fate.ruling === "revise" || fate.ruling === "reject") &&
    fate.read === "crowded"
  )
    return { label: POEMFIT_LABELS.crowded, weight: 1 };
  return null;
}

/**
 * Banked session records → the poem-fit rows artifact. Pure. A record with no ruling, no
 * sanitizable form, or no known piece is counted as dropped, never encoded.
 */
export function buildPoemFitRows(records) {
  const rows = [];
  let dropped = 0;
  for (const record of records || []) {
    const rawForm =
      record?.form ??
      record?.fieldForm ??
      record?.layoutParams?.fieldForm ??
      null;
    const form = sanitizeFieldForm(rawForm);
    const fate = fateOfRecord(record);
    const label = poemFitLabelFor(fate);
    const piece = form ? findPoetPiece(form.poetId, form.pieceId) : null;
    if (!form || !fate || !label || !piece) {
      dropped += 1;
      continue;
    }
    const stage =
      record.stage && typeof record.stage === "object"
        ? record.stage
        : undefined;
    const doctrine =
      record.fieldRevision && typeof record.fieldRevision.doctrine === "string"
        ? record.fieldRevision.doctrine
        : undefined;
    rows.push({
      formKey: poemFormKey(form),
      poetId: form.poetId,
      pieceId: form.pieceId,
      features: poemFitFeatures({ form, stage, doctrine }),
      label: label.label,
      weight: label.weight,
      ruling: fate.ruling,
      read: fate.read,
    });
  }
  return {
    format: POEMFIT_ROWS_FORMAT,
    version: POEMFIT_ROWS_VERSION,
    featuresVersion: POEMFIT_FEATURES_VERSION,
    rows,
    summary: { records: (records || []).length, labeled: rows.length, dropped },
  };
}

/** Session files → banked records: a file holds one record, an array of them, or { records }. */
export function recordsFromSessionJson(parsed) {
  if (Array.isArray(parsed)) return parsed;
  if (parsed && Array.isArray(parsed.records)) return parsed.records;
  if (parsed && typeof parsed === "object") return [parsed];
  return [];
}

function collectSessionFiles(paths) {
  const files = [];
  for (const p of paths) {
    if (!existsSync(p)) throw new Error(`--sessions path not found: ${p}`);
    if (statSync(p).isDirectory()) {
      for (const name of readdirSync(p).sort()) {
        if (/\.json$/i.test(name)) files.push(join(p, name));
      }
    } else {
      files.push(p);
    }
  }
  return files;
}

function main(argv) {
  const args = { sessions: [], out: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--sessions") args.sessions.push(argv[++i]);
    else if (a === "--out") args.out = argv[++i];
    else {
      console.error(`unknown argument: ${a}`);
      process.exit(2);
    }
  }
  if (!args.sessions.length) {
    console.error(
      "usage: node studio/poemFitRows.mjs --sessions <file-or-dir> [--sessions ...] [--out poemfit-rows.json]",
    );
    process.exit(2);
  }
  const records = [];
  for (const file of collectSessionFiles(args.sessions)) {
    try {
      records.push(
        ...recordsFromSessionJson(JSON.parse(readFileSync(file, "utf8"))),
      );
    } catch (e) {
      console.error(
        `[poemfit-rows] ${file}: unreadable session — skipped (${e.message})`,
      );
    }
  }
  const artifact = buildPoemFitRows(records);
  const text = JSON.stringify(artifact, null, 1) + "\n";
  if (args.out) writeFileSync(args.out, text);
  else process.stdout.write(text);
  console.error(
    `[poemfit-rows] ${artifact.summary.labeled} rows from ${artifact.summary.records} banked records ` +
      `(${artifact.summary.dropped} dropped)`,
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1])
  main(process.argv.slice(2));
