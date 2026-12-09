// studio/headManifest.mjs — #2444 migration step 4 (§5.1 + §5.2 of the contract surface
// inventory): the XGBoost head family + training pipeline, and the persona nightly that
// feeds it, stated in the ONE contract format, kc-surface-contract/1 — the format #2461
// slice 4 defined in app/src/personas/personaManifest.mjs, whose constant this module
// imports rather than re-typing (one format, defined once; the migration converges
// surfaces onto it, it does not fork per-surface dialects).
//
//   GENERATED FROM THE FAMILY'S OWN EVIDENCE — this generator reads only what the heads
//       themselves ship: the two artifacts on disk in studio/ (cost-head-model.json,
//       culture-forecast-model.json) and their reports / rows / scorecard; the app-side
//       feature universes and earn-in gates (the curator modules the trainers bind —
//       decisionFeatures, queenTimingFeatures, voiceFeatures, poemFitFeatures,
//       restageFeatures, cultureForecastFeatures, tasteHead.js's gate constants); the row
//       extractors' format constants; the trainers' own report-format constants and CLI
//       subcommands, parsed from their Python source (the step-3 source-text treatment —
//       a reshaped trainer fails generation loudly, never silently); and for §5.2 the
//       launchd plist template + personaNightly.sh's own chain steps, parsed from the
//       files on disk. The committed contract (studio/heads.manifest.json, written by
//       app/scripts/writeHeadManifest.mjs) restates those facts in the format's names;
//       headManifest.selfcheck.mjs pins it byte-identical to a fresh generation — a head
//       retrained, a report rewritten or a gate moved without regeneration fails the
//       build (#2444 ruling 4).
//   NOTHING RETRAINS, NOTHING SHIPS FROM HERE: every model JSON, report, rows file,
//       trainer, extractor, verifier and consumer is read, never written, by this module.
//       The contract is bookkeeping over artifacts that already carry their evidence
//       (the inventory's §5.1 migration note).
//   EARN-IN STATES ARE STATED AS FOUND, NEVER UPGRADED: dieOff earned in (its report says
//       so, with the numbers); deadGround trained and below the bar; dishCost untrained
//       (its labels are null by design and the artifact carries no entry for it); the
//       restage head untrained (no artifact exists and none is fabricated — its consumer
//       states the gate is closed); the taste-family heads (persona / queen / voice /
//       poem-fit / persona-adjust — the #2362 slice 2 rails, gate-closed: zero labeled
//       rows exist: the ruling join that would label them is built, but no real take has fed it) carry NO
//       shipped artifact or report on disk in the repo — they ship
//       into the adapters data home's taste.json under the nightly, outside the repo —
//       so their entries state that absence and claim no earn-in. The cost head predates
//       the A2 earn-in law; its entry states its own ship gate (the report's calibration
//       coverage target) and the numbers its report records.
//   THE VERSIONS, AS THEY ARE (step 3's precedent): this family carries no single stamp
//       of its own, so — step 2's precedent — this module introduces kc-head-family/1 as
//       the surface stamp, defined here in one place. Every head's own version is stated
//       where it rides and never collapsed into it: kc-taste/1 for the taste file,
//       kc-culture-forecast version 1, the restage artifact's declared kc-restage-head
//       version 1, and the cost artifact's version stated as the null it carries (the
//       artifact has no version field; 'kc-cost-model/1' names a DIFFERENT artifact —
//       the MLX linear cost model app/scripts/predictCostTier.mjs gates, absent in-repo).
//   #2444 ruling 3: DESCRIPTION ONLY. The manifest states what the surface CAN do and
//       grants nothing — the Act entries restate the trainers', extractors' and
//       verifiers' own invocations; no acting is wired here, and this module is imported
//       by nothing in the live instrument (tooling + its selfcheck only).
//
// The mapping, family part → contract name:
//   each head (artifact / report / trainer / verifier / consumer / gate)
//                              → discover.heads (one entry per head, generated from its
//                                report + verifier per the §5.1 migration note: features,
//                                artifact path, train command, verify command, earn-in state)
//   the nightly (§5.2)         → discover.nightly (schedule from the plist, chain from the
//                                script, inputs/outputs as the script states them, and the
//                                outside-CI fact stated as the inventory frames it)
//   the family's reads         → query (the head entries, a head's artifact, a head's
//                                report, the nightly's log — §5.2's Query ◐ as-is)
//   trainers / extractors / the nightly's own verbs
//                              → act (typed schemas; the per-head invocations ride the
//                                head entries, pinned there)
//   verifier scripts + the app-side gates + the reports themselves
//                              → verify (the readback that a shipped artifact is the
//                                artifact the app walks, and that it earned its slot)

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SURFACE_CONTRACT_FORMAT } from '../app/src/personas/personaManifest.mjs';
import {
  ADJUST_MIN_LABELED_ROWS,
  EARN_IN_MIN_LABELED_TURNS,
  HEAD_MIN_FIDELITY,
  PERSONA_ADJUST_ROW_KIND,
  PERSONA_ADJUST_ROW_VERSION,
  PERSONA_HEAD_IDS,
  PERSONA_HEAD_STRUCTURE,
  POEMFIT_MIN_LABELED_ROWS,
  QUEEN_TIMING_MIN_TAKES,
  TASTE_KIND,
  TASTE_VERSION,
  VOICE_HORN_IDS,
  XGB_HEAD_KIND,
} from '../app/src/curator/tasteHead.js';
import {
  PERSONA_ADJUST_FEATURES_VERSION,
  davisAdjustFeatureNames,
  loisAdjustFeatureNames,
  personaAdjustFeatureNames,
} from '../app/src/curator/personaAdjustFeatures.mjs';
import { DECISION_FEATURES_VERSION, decisionFeatureNames } from '../app/src/curator/decisionFeatures.mjs';
import { QUEEN_TIMING_FEATURES_VERSION, queenTimingFeatureNames } from '../app/src/curator/queenTimingFeatures.mjs';
import { VOICE_FEATURES_VERSION, voiceFeatureNames } from '../app/src/curator/voiceFeatures.mjs';
import { POEMFIT_FEATURES_VERSION, poemFitFeatureNames } from '../app/src/curator/poemFitFeatures.mjs';
import { RESTAGE_FEATURES_VERSION, restageFeatureNames } from '../app/src/curator/restageFeatures.mjs';
import {
  RESTAGE_HEAD_KIND,
  RESTAGE_HEAD_VERSION,
  RESTAGE_MIN_LABELED_ROWS,
  RESTAGE_RUNGS,
} from '../app/src/curator/restageHead.mjs';
import {
  CULTURE_FORECAST_FEATURES_VERSION,
  CULTURE_FORECAST_OUTPUTS,
  FORECAST_HORIZON_BEATS,
  dishForecastFeatureNames,
} from '../app/src/curator/cultureForecastFeatures.mjs';
import {
  CULTURE_FORECAST_KIND,
  CULTURE_FORECAST_VERSION,
  FORECAST_MIN_HELD_OUT,
  FORECAST_MIN_LABELED_ROWS,
} from '../app/src/curator/cultureForecastHead.mjs';
import { LABELED_TURNS_FORMAT, LABELED_TURNS_VERSION } from './labelExtractor.mjs';
import { PERSONA_ROWS_FORMAT, PERSONA_ROWS_VERSION } from './personaRows.mjs';
import { QUEEN_ROWS_FORMAT, QUEEN_ROWS_VERSION } from './queenRows.mjs';
import { VOICE_ROWS_FORMAT, VOICE_ROWS_VERSION } from './voiceRows.mjs';
import { POEMFIT_ROWS_FORMAT, POEMFIT_ROWS_VERSION } from './poemFitRows.mjs';

/** This surface's id in the contract. */
export const HEAD_MANIFEST_SURFACE_ID = 'head-family';
/** The surface's own version, introduced by this contract module (see the header note). */
export const HEAD_FAMILY_SCHEMA = 'kc-head-family/1';
/** The committed contract file, relative to the repo root (written by app/scripts/writeHeadManifest.mjs). */
export const HEAD_CONTRACT_FILE = 'studio/heads.manifest.json';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..');
const readRepo = (rel) => readFileSync(join(REPO, rel), 'utf8');
const readJson = (rel) => JSON.parse(readRepo(rel));

// ── source-text reads (the step-3 treatment: parse, and fail loudly on a reshaped source) ────

/** A `NAME = "value"` string constant from a Python source. Throws when absent. */
function pyStringConst(src, name, file) {
  const m = src.match(new RegExp(`^${name} = "([^"]*)"`, 'm'));
  if (!m) throw new Error(`headManifest: ${name} not found in ${file}`);
  return m[1];
}

/** A `NAME = 123` integer constant from a Python source. Throws when absent. */
function pyIntConst(src, name, file) {
  const m = src.match(new RegExp(`^${name} = (\\d+)\\s*$`, 'm'));
  if (!m) throw new Error(`headManifest: ${name} not found in ${file}`);
  return Number(m[1]);
}

/** A Python CLI's subcommands, in source order, from its add_parser calls. */
function pySubcommands(src, file) {
  const subs = [...src.matchAll(/add_parser\("([^"]+)"\)/g)].map((m) => m[1]);
  if (!subs.length) throw new Error(`headManifest: no subcommands parsed from ${file}`);
  return subs;
}

/** The nightly's chain steps, in run order, from personaNightly.sh's own `echo "+ …"` lines. */
function nightlyChain(src) {
  const steps = [...src.matchAll(/echo "\+ ([^"]+)"/g)].map((m) => m[1]);
  if (!steps.length) throw new Error('headManifest: no chain steps parsed from personaNightly.sh');
  return steps;
}

/** The launchd template's ruled facts: label, program, schedule, run-at-load, env keys. */
function parsePlist(src) {
  const strAfter = (key) => {
    const m = src.match(new RegExp(`<key>${key}</key>\\s*<string>([^<]*)</string>`));
    if (!m) throw new Error(`headManifest: plist key ${key} not found`);
    return m[1];
  };
  const argsBlock = src.match(/<key>ProgramArguments<\/key>\s*<array>([\s\S]*?)<\/array>/);
  if (!argsBlock) throw new Error('headManifest: plist ProgramArguments not found');
  const programArguments = [...argsBlock[1].matchAll(/<string>([^<]*)<\/string>/g)].map((m) => m[1]);
  const schedBlock = src.match(/<key>StartCalendarInterval<\/key>\s*<dict>([\s\S]*?)<\/dict>/);
  if (!schedBlock) throw new Error('headManifest: plist StartCalendarInterval not found');
  const intIn = (block, key) => {
    const m = block.match(new RegExp(`<key>${key}</key>\\s*<integer>(\\d+)</integer>`));
    if (!m) throw new Error(`headManifest: plist schedule key ${key} not found`);
    return Number(m[1]);
  };
  const envBlock = src.match(/<key>EnvironmentVariables<\/key>\s*<dict>([\s\S]*?)<\/dict>/);
  if (!envBlock) throw new Error('headManifest: plist EnvironmentVariables not found');
  const envKeys = [...envBlock[1].matchAll(/<key>(KC_[A-Z_]+)<\/key>/g)].map((m) => m[1]);
  const runAtLoad = /<key>RunAtLoad<\/key>\s*<true\/>/.test(src);
  return {
    label: strAfter('Label'),
    programArguments,
    hour: intIn(schedBlock[1], 'Hour'),
    minute: intIn(schedBlock[1], 'Minute'),
    envKeys,
    runAtLoad,
  };
}

// ── Act / Query / Verify schemas (JSON-Schema-shaped, descriptive) ────────────────────────────

const RUN_OUTPUT = {
  type: 'object',
  description:
    "the process result: an exit code and the streamed output. The trainers and verifiers print their own verdicts and there is no shared result schema, so the exit code is the machine-readable answer and the output is the human one",
  properties: {
    exitCode: { type: 'integer', description: '0 = pass / shipped-or-honestly-refused; non-zero = a named failure' },
    stdout: { type: 'string', description: "the tool's own output; its verdict lines are its last word" },
    stderr: { type: 'string' },
  },
  required: ['exitCode'],
};

const TRAIN_FAILURES = [
  'python3 without xgboost: the guarded fit path degrades to a clear note and nothing ships — never a traceback, never a fabricated model (xgb_head_selfcheck.py pins the degradation)',
  'below the earn-in bar: a first head under the bar never ships — the taste-family trainers leave taste.json byte-unchanged and log the attempt (verdict below-bar) in the store history; the file trainers still write their report with the gate stated, so a below-bar result is a record, not a failure',
  'the held-out floor: below 30 held-out rows (the taste family) or an empty corpus, nothing ships that run and the watermark does not move — the corpus is retried when it grows',
  'a malformed incumbent or rows artifact fails the shape gate up front, before anything is written — a bad entry is no incumbent for its slot and can never crash a run halfway',
];

// ── generation ────────────────────────────────────────────────────────────────────────────────

/** The head-family contract manifest as data, generated from the family's own evidence. Deterministic. */
export function buildHeadManifest() {
  // the artifacts + reports on disk in studio/
  const costModel = readJson('studio/cost-head-model.json');
  const costReport = readJson('studio/cost-head-report.json');
  const costReplay = readJson('studio/cost-replay-report.json');
  const cultureModel = readJson('studio/culture-forecast-model.json');
  const cultureReport = readJson('studio/culture-forecast-report.json');
  const cultureRows = readJson('studio/culture-forecast-rows.json');

  // the trainers' own constants + CLI shape, parsed from their Python source
  const personaTrainerSrc = readRepo('studio/train_persona_heads.py');
  const poemFitTrainerSrc = readRepo('studio/train_poem_fit_head.py');
  const restageTrainerSrc = readRepo('studio/train_restage_head.py');
  const personaReportFormat = {
    format: pyStringConst(personaTrainerSrc, 'REPORT_FORMAT', 'train_persona_heads.py'),
    version: pyIntConst(personaTrainerSrc, 'REPORT_VERSION', 'train_persona_heads.py'),
  };
  const personaSubcommands = pySubcommands(personaTrainerSrc, 'train_persona_heads.py');
  const poemFitReportFormat = {
    format: pyStringConst(poemFitTrainerSrc, 'REPORT_FORMAT', 'train_poem_fit_head.py'),
    version: pyIntConst(poemFitTrainerSrc, 'REPORT_VERSION', 'train_poem_fit_head.py'),
  };
  const poemFitSubcommands = pySubcommands(poemFitTrainerSrc, 'train_poem_fit_head.py');
  const adjustTrainerSrc = readRepo('studio/train_persona_adjust_head.py');
  const adjustReportFormat = {
    format: pyStringConst(adjustTrainerSrc, 'REPORT_FORMAT', 'train_persona_adjust_head.py'),
    version: pyIntConst(adjustTrainerSrc, 'REPORT_VERSION', 'train_persona_adjust_head.py'),
  };
  const restageRowKind = pyStringConst(restageTrainerSrc, 'RESTAGE_ROW_KIND', 'train_restage_head.py');

  // §5.2's sources: the plist template + the nightly script
  const plist = parsePlist(readRepo('studio/launchd/com.neuralio.kineticcurator.persona-retrain.plist'));
  const chain = nightlyChain(readRepo('studio/personaNightly.sh'));

  const tasteArtifact = (section, store) => ({
    location: 'the adapters data home (outside the repo)',
    file: 'taste.json',
    section,
    presentInRepo: false,
    format: TASTE_KIND,
    formatVersion: TASTE_VERSION,
    store,
  });
  const dataHomeEarnIn = (gate) => ({
    state: 'no-artifact-on-disk',
    gate,
    evidence:
      'no taste.json and no train report on disk in the repo — the trainer ships into the adapters data home under the nightly (see discover.nightly); the repo records no shipped entry, so no earn-in is claimed here',
  });
  const spearmanGate = { minHeldOut: HEAD_MIN_FIDELITY };

  const heads = [
    {
      id: 'cost',
      name: 'Governor cost head (#1578, XGBoost T4)',
      artifact: {
        path: 'studio/cost-head-model.json',
        present: true,
        kind: costModel.kind,
        version: costModel.version ?? null,
        versionNote:
          "the artifact carries no version field — stated as the null it is. 'kc-cost-model/1' names a different artifact (the MLX linear cost model app/scripts/predictCostTier.mjs gates, mlx_artifacts/cost_model.json — absent in-repo, so that gate loud-skips); the inventory's §5.1 annotation conflated the two, and the code is stated here as it is",
        objective: costModel.objective,
        tau: costModel.tau,
        calibration: costModel.calibration,
        baseScore: costModel.baseScore,
        trees: costModel.trees.length,
      },
      features: costModel.features,
      featuresSource: 'the artifact itself (studio/cost-head-model.json)',
      rows: {
        dataset: {
          kind: costReport.dataset.kind,
          version: costReport.dataset.version,
          rows: costReport.rows.length,
          source:
            'measured on a real device by the bench harness (app/src/gl/parity/costBench.mjs): one row per corpus recipe, label = measured frame ms',
        },
        evaluation:
          'grouped by recipe family (leave-one-family-out): the corpus has exactly two families, parity and grid',
        folds: costReport.folds.map((f) => f.heldOutFamily),
      },
      train: {
        trainer: 'studio/train_cost_head.py',
        command:
          'python3 studio/train_cost_head.py <dataset.json> [--out studio/cost-head-model.json] [--report studio/cost-head-report.json]',
        selfcheck: 'studio/train_cost_head_selfcheck.py',
      },
      report: {
        path: 'studio/cost-head-report.json',
        model: costReport.model,
        hyperparams: costReport.hyperparams,
        oof: costReport.oof,
        companions: [
          {
            path: 'studio/cost-replay-report.json',
            kind: costReplay.kind,
            role: 'the governor-replay ship/kill judge (#1578 slice C): replays the corpus against the same artifact and records its verdict',
          },
        ],
      },
      verify: [
        {
          command: 'node studio/verify_cost_model.mjs',
          note: "proves the artifact through the app's real evaluator (validateCostModel + predictMs): every measured row predicts a finite positive ms, and the JS walk reproduces the trainer's reported in-sample predictions within tolerance",
        },
      ],
      consumers: [
        'app/src/hooks/costHead.mjs (the evaluator the governor walks: predictMs / validateCostModel)',
        'app/src/gl/parity/costReplay.mjs (the replay judge reads the same artifact)',
      ],
      earnIn: {
        state: 'shipped',
        gate: null,
        gateNote:
          "the A2 earn-in law (≥200 rows + held-out Spearman) does not govern this head — it predates it (#1578/T4). Its own ship gate is the report's calibration coverage target: calibrated predictions must cover ≥ the target share of held-out actuals",
        evidence: {
          coverageTarget: costReport.hyperparams.coverageTarget,
          coverageBeforeCalibration: costReport.oof.coverageBeforeCalibration,
          coverageAfterCalibration: costReport.oof.coverageAfterCalibration,
          falseCheapAfterCalibration: costReport.oof.falseCheapAfterCalibration,
          rows: costReport.rows.length,
        },
      },
    },
    {
      id: 'persona',
      name: 'Persona steering heads (Persona Adapters A2, #2395)',
      artifact: tasteArtifact(
        'personas',
        '<taste dir>/persona-heads/<id>/<kind>/v<n>.json — every shipped version’s entry artifact, plus history.jsonl logging every attempt and rollback',
      ),
      heads: { ids: [...PERSONA_HEAD_IDS], structure: PERSONA_HEAD_STRUCTURE, headKind: XGB_HEAD_KIND },
      features: decisionFeatureNames(),
      featuresVersion: DECISION_FEATURES_VERSION,
      featuresSource:
        "app/src/curator/decisionFeatures.mjs (decisionFeatureNames) — the universe the app's validator checks shipped entries against. The per-kind live-true subsets (solo / trade / cut) are the extractor's law (studio/personaRows.mjs, Q1 on #2395): rows carry only what a head sees live",
      rows: {
        labeled: {
          format: LABELED_TURNS_FORMAT,
          version: LABELED_TURNS_VERSION,
          extractor: 'studio/labelExtractor.mjs',
          note: "A0: takes + the taste ledgers → Matt's labeled turns (the band learns from his acts, never from persona opinions)",
        },
        rows: {
          format: PERSONA_ROWS_FORMAT,
          version: PERSONA_ROWS_VERSION,
          extractor: 'studio/personaRows.mjs',
          note: 'labeled turns joined back to their takes and encoded through the app’s own decisionFeatures — one row per labeled decision { id, kind, takeSeed, features, label, weight }',
        },
      },
      train: {
        trainer: 'studio/train_persona_heads.py',
        subcommands: personaSubcommands,
        commands: {
          train:
            'python3 studio/train_persona_heads.py train --rows <rows.json> --taste <taste.json> [--store <dir>] [--force] [--report <report.json>]',
          rollback:
            'python3 studio/train_persona_heads.py rollback --id <persona> --kind <solo|trade|cut> --taste <taste.json> [--store <dir>]',
          chemistry:
            'python3 studio/train_persona_heads.py chemistry --rows <rows.json> --taste <taste.json> [--store <dir>] (A5: recomputes the taste `relations` offsets from the same rows — no tree head, stated here so the trainer’s whole Act surface is named)',
        },
        reportFormat: personaReportFormat,
        note: 'one head per persona per decision kind, fit only on the live-true rows; a challenger ships only on a strict beat of the incumbent on the same held-out slice (split by take, deterministic)',
      },
      verify: [
        {
          command:
            'node studio/verify_persona_heads.mjs --taste <taste.json> --rows <rows.json> --report <report.json>',
          note: "proves a shipped taste through the app's own evaluators (validateTaste + validatePersonasSection whole), matches every shipped entry to the report's version / labeledTurns / heldOut, reproduces the held-out Spearman by the JS walk, and prints which heads steeringHeads actually admits — a shipped-but-sub-gate head is visible as shipped-but-silent",
        },
      ],
      consumers: ['app/src/curator/tasteHead.js (steeringHeads — the earn-in gate the band reads)'],
      earnIn: dataHomeEarnIn({ minLabeledTurns: EARN_IN_MIN_LABELED_TURNS, ...spearmanGate }),
    },
    {
      id: 'queen-timing',
      name: "The Queen's timing-inclination head (Persona Adapters A6, #2399)",
      artifact: tasteArtifact(
        'queenTiming',
        '<taste dir>/persona-heads/queen/timing/v<n>.json — shipped versions archived in the same store as the persona heads',
      ),
      heads: { ids: ['queen'], kinds: ['timing'], headKind: XGB_HEAD_KIND },
      features: queenTimingFeatureNames(),
      featuresVersion: QUEEN_TIMING_FEATURES_VERSION,
      featuresSource: 'app/src/curator/queenTimingFeatures.mjs (queenTimingFeatureNames)',
      rows: {
        format: QUEEN_ROWS_FORMAT,
        version: QUEEN_ROWS_VERSION,
        extractor: 'studio/queenRows.mjs',
        note: "one timing row per leaned turn of a labeled take; labels are take-level (the take's ledger verdict, both ways)",
      },
      train: {
        trainer: 'studio/train_persona_heads.py',
        subcommand: 'queen',
        command:
          'python3 studio/train_persona_heads.py queen --rows <queen-rows.json> --taste <taste.json> [--store <dir>] [--force]',
        reportFormat: personaReportFormat,
      },
      verify: [
        {
          command:
            'node studio/verify_persona_heads.mjs --taste <taste.json> --rows <rows.json> --report <report.json>',
          note: 'the whole-taste gate: validateQueenTimingSection rides the same verifier that proves the persona heads',
        },
      ],
      consumers: ['app/src/curator/tasteHead.js (queenTimingEarnedIn / queenTimingInclination)'],
      earnIn: dataHomeEarnIn({ minLabeledTakes: QUEEN_TIMING_MIN_TAKES, ...spearmanGate, unit: 'labeled takes' }),
    },
    {
      id: 'voice',
      name: "The horns' voice heads (Persona Adapters A7, #2400)",
      artifact: tasteArtifact(
        'voice',
        '<taste dir>/persona-heads/<horn>/voice/v<n>.json — shipped versions archived in the same store as the persona heads',
      ),
      heads: { ids: [...VOICE_HORN_IDS], kinds: ['voice'], headKind: XGB_HEAD_KIND },
      features: voiceFeatureNames(),
      featuresVersion: VOICE_FEATURES_VERSION,
      featuresSource: 'app/src/curator/voiceFeatures.mjs (voiceFeatureNames)',
      rows: {
        format: VOICE_ROWS_FORMAT,
        version: VOICE_ROWS_VERSION,
        extractor: 'studio/voiceRows.mjs',
        note: 'one row per labeled line-moment (a moment where a signed line would fire). Honest state from the extractor itself: with the shipped copy matrix (every line unsigned) lineFor never fires, so the extractor emits zero rows — the machinery ships dark until lines are signed and labels accumulate',
      },
      train: {
        trainer: 'studio/train_persona_heads.py',
        subcommand: 'voice',
        command:
          'python3 studio/train_persona_heads.py voice --rows <voice-rows.json> --taste <taste.json> [--store <dir>] [--force]',
        reportFormat: personaReportFormat,
      },
      verify: [
        {
          command:
            'node studio/verify_persona_heads.mjs --taste <taste.json> --rows <rows.json> --report <report.json>',
          note: 'the whole-taste gate: validateVoiceSection rides the same verifier that proves the persona heads',
        },
      ],
      consumers: [
        'app/src/curator/tasteHead.js (voiceHeads — the earn-in gate)',
        'app/src/curator/voiceChooser.mjs (the live chooser the heads would steer)',
      ],
      earnIn: dataHomeEarnIn({ minLabeledTurns: EARN_IN_MIN_LABELED_TURNS, ...spearmanGate, unit: 'labeled line-moments' }),
    },
    {
      id: 'poem-fit',
      name: 'Poem-fit head (#2570, XGBoost expansion draft #3)',
      artifact: tasteArtifact(
        'poemfit',
        '<taste dir>/poemfit-heads/v<n>.json — every shipped version’s entry artifact, plus history.jsonl logging every attempt',
      ),
      heads: { kinds: ['poemfit'], headKind: XGB_HEAD_KIND },
      features: poemFitFeatureNames(),
      featuresVersion: POEMFIT_FEATURES_VERSION,
      featuresSource: 'app/src/curator/poemFitFeatures.mjs (poemFitFeatureNames)',
      rows: {
        format: POEMFIT_ROWS_FORMAT,
        version: POEMFIT_ROWS_VERSION,
        extractor: 'studio/poemFitRows.mjs',
        note: "banked poem records → label rows on the fit line (0 = reads empty, 0.5 = fits, 1 = reads crowded): fieldRevision rulings first, then poemKeeps accepts, then fieldReview coverage rejects. This head's rows do NOT ride the nightly chain — its corpus is the poem-deal review history, not the takes/ledgers the nightly reads",
      },
      train: {
        trainer: 'studio/train_poem_fit_head.py',
        subcommands: poemFitSubcommands,
        command:
          'python3 studio/train_poem_fit_head.py train --rows <poemfit-rows.json> --taste <taste.json> [--store <dir>] [--force] [--report <report.json>]',
        reportFormat: poemFitReportFormat,
        note: 'the fit bands ship with the head, fixed at training time from the train slice’s scores (the midpoint between neighbouring label-group means); a corpus missing any of the three label groups cannot fix both bands and does not ship',
      },
      verify: [
        {
          command:
            'node studio/verify_persona_heads.mjs --taste <taste.json> --rows <rows.json> --report <report.json>',
          note: 'the whole-taste gate: validateTaste covers the poemfit section (validatePoemFitSection) in the same verifier that proves the persona heads',
        },
      ],
      consumers: ['app/src/curator/tasteHead.js (makePoemFitScorer / poemFitRequest — the critical pass’s request rule)'],
      earnIn: dataHomeEarnIn({ minLabeledRows: POEMFIT_MIN_LABELED_ROWS, ...spearmanGate }),
    },
    {
      id: 'restage',
      name: 'Restage-prediction head (#2569, XGBoost expansion draft #2)',
      artifact: {
        path: 'studio/restage-head-model.json',
        present: existsSync(join(REPO, 'studio/restage-head-model.json')),
        declaredKind: RESTAGE_HEAD_KIND,
        declaredVersion: RESTAGE_HEAD_VERSION,
        headKind: XGB_HEAD_KIND,
        note: 'the declared shape is the app-side rails’ (restageHead.mjs: RESTAGE_HEAD_KIND / RESTAGE_HEAD_VERSION); no artifact file exists — see earnIn',
      },
      features: restageFeatureNames(),
      featuresVersion: RESTAGE_FEATURES_VERSION,
      featuresSource:
        'app/src/curator/restageFeatures.mjs (restageFeatureNames) — the dealt scene’s composition plus the cost head’s per-recipe predictions as features',
      classes: [...RESTAGE_RUNGS],
      rows: {
        kind: restageRowKind,
        source:
          "the app's labeled-row collection path (app/src/curator/restageHead.mjs): one row per dealt scene — the scene's composition at deal time vs the rung the never-pause ladder (#2536) actually settled on; only live-true rows train",
        state:
          'the settled-rung label does not exist in telemetry yet — the ladder that settles is #2536’s, and a take’s stress record is not a settled rung and is never read as one (the trainer’s own honest state, 2026-11-29)',
      },
      train: {
        trainer: 'studio/train_restage_head.py',
        command:
          'python3 studio/train_restage_head.py <rows.json> [--out studio/restage-head-model.json] [--report studio/restage-head-report.json]',
        selfcheck: 'studio/train_restage_head_selfcheck.py',
        note: 'the trainer ships the artifact either way once rows exist — a below-gate artifact still proves nothing live, because the app refuses to score with it',
      },
      report: {
        path: 'studio/restage-head-report.json',
        present: existsSync(join(REPO, 'studio/restage-head-report.json')),
        note: 'the trainer writes a report (rows, held-out Spearman, the gate’s verdict) when it runs; it has never run on a real corpus, so no report is on disk',
      },
      verify: [
        {
          command: 'node src/curator/restageHead.selfcheck.mjs (from app/, via app/selfcheck.manifest)',
          note: 'no standalone verifier script exists for this head — stated as-is. The readback is the app-side rails themselves: validateRestageArtifact at the taste-file trust boundary + restageHeadEarnedIn, pinned by the restageHead selfcheck',
        },
      ],
      consumers: [
        'app/src/curator/restageHead.mjs (rails only — nothing in the live app imports its scorer, and with the gate closed the only consumer-visible answer is null: no advice)',
      ],
      earnIn: {
        state: 'untrained',
        gate: { minLabeledRows: RESTAGE_MIN_LABELED_ROWS, ...spearmanGate },
        evidence:
          'no trained artifact exists and none is fabricated to fill the slot (restageHead.mjs: THE GATE IS CLOSED); until rows accrue there is nothing to train',
      },
    },
    {
      id: 'culture-forecast',
      name: 'CULTURE dish-forecast heads (#2571, XGBoost expansion draft #4)',
      artifact: {
        path: 'studio/culture-forecast-model.json',
        present: true,
        kind: cultureModel.kind,
        version: cultureModel.version,
        featuresVersion: cultureModel.featuresVersion,
        trainedAt: cultureModel.trainedAt,
        note: 'one artifact, three output heads — each output earns in on its own rows, per-output like the K-deal gate per stratum',
      },
      features: dishForecastFeatureNames(),
      featuresVersion: CULTURE_FORECAST_FEATURES_VERSION,
      featuresSource:
        'app/src/curator/cultureForecastFeatures.mjs (dishForecastFeatureNames) — pinned equal to each trained output’s own feature list in the artifact',
      rows: {
        path: 'studio/culture-forecast-rows.json',
        kind: cultureRows.kind,
        version: cultureRows.version,
        featuresVersion: cultureRows.featuresVersion,
        horizonBeats: FORECAST_HORIZON_BEATS,
        rows: cultureRows.rows.length,
        generator:
          'studio/gen_culture_forecast_corpus.mjs — drives the shipped CULTURE sim as-is and emits rows only through buildForecastDataset; the trainer is read-only against CULTURE (it trains on banked rows only)',
      },
      train: {
        trainer: 'studio/train_culture_forecast_head.py',
        command:
          'python3 studio/train_culture_forecast_head.py <rows.json> [--out studio/culture-forecast-model.json] [--report studio/culture-forecast-report.json]',
        selfcheck: 'studio/train_culture_forecast_head_selfcheck.py',
        note: 'one regressor per output over the one feature universe; the held-out split is deterministic (every 5th take by takeId, held out whole — takes never straddle)',
      },
      report: {
        path: 'studio/culture-forecast-report.json',
        scorecard: 'studio/culture-forecast-scorecard.md',
        earnInBar: cultureReport.hyperparams.earnIn,
        note: 'the scorecard is the human record of the first earn-in run (2026-11-29): corpus, split, per-output results, and the JS/Python walk agreement (max |Δ| at float epsilon over all rows)',
      },
      outputs: CULTURE_FORECAST_OUTPUTS.map((id) => {
        const rep = cultureReport.outputs[id];
        const art = cultureModel.outputs[id];
        const state =
          rep.rowsUsed === 0 ? 'untrained' : rep.earnIn === true ? 'earned-in' : 'not-earned-in';
        return {
          id,
          state,
          rowsUsed: rep.rowsUsed,
          trainRows: rep.trainRows,
          heldOutRows: rep.heldOutRows,
          heldOutSpearman: rep.heldOutSpearman,
          artifactEntry: art
            ? {
                version: art.version,
                labeledRows: art.labeledRows,
                heldOut: art.heldOut,
                features: art.head.features,
                trees: art.head.trees.length,
              }
            : null,
          model: rep.model ?? null,
          ...(rep.calibration ? { calibration: { ...rep.calibration, band: cultureReport.hyperparams.calibrationBand } } : {}),
          ...(rep.note ? { note: rep.note } : {}),
        };
      }),
      verify: [
        {
          command: 'node src/curator/cultureForecast.selfcheck.mjs (from app/, via app/selfcheck.manifest)',
          note: 'no standalone verifier script exists for this head — stated as-is. The readback is the app-side validator (validateCultureForecast in cultureForecastHead.mjs, which accepts the shipped artifact) + the per-output earn-in gate (cultureForecastEarnedIn), pinned by the cultureForecast selfcheck, plus the scorecard’s recorded JS/Python walk agreement',
        },
      ],
      consumers: [
        'app/src/curator/cultureForecastHead.mjs (rails only in this slice — no live consumer is wired; an output’s scorer exists only past its earn-in gate)',
      ],
      earnIn: {
        state: 'per-output',
        gate: { minLabeledRows: FORECAST_MIN_LABELED_ROWS, minHeldOut: FORECAST_MIN_HELD_OUT },
        evidence:
          'dieOff earned in (1,167 rows, held-out Spearman 0.339505 ≥ 0.3); deadGround trained and not earned in (−0.055531); dishCost untrained (0 usable rows — its labels are null by design on headless corpora). The per-output states ride outputs[] above, from the report as it stands',
      },
    },
    {
      id: 'persona-adjust',
      name: 'Per-persona stage-adjustment heads (#2362 slice 2 — LOIS discrete, DAVIS continuous)',
      artifact: tasteArtifact(
        'adjust',
        '<taste dir>/adjust-heads/<persona>/v<n>.json — every shipped version’s entry artifact per persona, plus history.jsonl logging every attempt (the trainer’s store)',
      ),
      heads: { ids: ['lois', 'davis'], kinds: ['lois', 'davis'], headKind: XGB_HEAD_KIND },
      features: [
        ...loisAdjustFeatureNames(),
        ...davisAdjustFeatureNames().filter((n) => !loisAdjustFeatureNames().includes(n)),
      ],
      featuresByPersona: { lois: loisAdjustFeatureNames(), davis: davisAdjustFeatureNames() },
      featuresVersion: PERSONA_ADJUST_FEATURES_VERSION,
      featuresSource:
        "app/src/curator/personaAdjustFeatures.mjs — TWO universes, one per persona (featuresByPersona states each exactly), disjoint in their context domains (ruling 5: LOIS density / composition pressure / type crowding; DAVIS motion continuity / decay / shimmer); tasteHead.js validates each entry's head against its own persona's universe only, so a cross-domain head refuses the section",
      rows: {
        kind: PERSONA_ADJUST_ROW_KIND,
        version: PERSONA_ADJUST_ROW_VERSION,
        artifactFormat: pyStringConst(adjustTrainerSrc, 'ROWS_FORMAT', 'train_persona_adjust_head.py'),
        source:
          "the app's labeled-row contract (app/src/curator/tasteHead.js: personaAdjustRowFromAction / validatePersonaAdjustRow): one row per executed adjustment from slice 1's attributed action record (app/src/personas/personaActionRecord.mjs) joined to Matt's asserted ruling (kept → label 1, overridden → label 0); only live-true rows validate, and a row is never fabricated — no asserted ruling, no row",
        state:
          'zero labeled rows exist — no real persona-adjustment take has been recorded yet. The ruling join (kept vs overridden, ruling 2) is built (studio/personaAdjustRows.mjs, #2362 slice 4: conservative labels only — a lock on the moved parameter or a ledger pass is overridden, a ledger keep is kept, silence is no row; only LOIS layout-family moves join); with no takes it honestly emits zero rows. No rows artifact exists and none is fabricated',
        extractor: 'studio/personaAdjustRows.mjs',
      },
      train: {
        trainer: 'studio/train_persona_adjust_head.py',
        subcommand: 'train',
        command:
          'python3 studio/train_persona_adjust_head.py train --rows <persona-adjust-rows.json> --taste <taste.json> [--store <dir>] [--force] [--report <report.json>]',
        reportFormat: adjustReportFormat,
        selfcheck: 'studio/train_persona_adjust_head_selfcheck.py',
        note: 'one independent pass per persona (ruling 1: separate fits, held-out scores, watermarks and store versions); the held-out split is by take (Q3), a first head ships only at held-out Spearman ≥ 0.3 and a challenger only on a strict beat (Q4). Retraining law: on new ruling corpora only, and every retrained artifact re-earns-in from scratch (the spec’s doctrine defaults)',
      },
      verify: [
        {
          command: 'node src/curator/personaAdjustHeads.selfcheck.mjs (from app/, via app/selfcheck.manifest)',
          note: 'the readback is the app-side rails themselves: validateAdjustSection at the taste-file trust boundary + adjustHeadEarnedIn + rankPersonaAdjustments (the binding-order door), pinned by the suite — format, domain law, gate edges, gate-closed rules-order identity. The whole-taste verifier (verify_persona_heads) also covers the section, since validateTaste dispatches it',
        },
        {
          command: 'node studio/personaAdjustChain.selfcheck.mjs (from app/, via app/selfcheck.manifest as ../studio/personaAdjustChain.selfcheck.mjs)',
          note: 'the join → trainer → readback chain end to end: synthetic takes and ledgers through the real personaAdjustRows CLI and the real trainer — zero rows ship nothing and leave the taste byte-unchanged, a below-floor corpus ships nothing, and a full corpus ships LOIS’s head (held-out Spearman 1.0 on the injected fixture fit) which the app validates, gates open for LOIS only, and ranks by. DAVIS stays no-corpus: under the 2026-12-07 join ruling his moves produce no rows',
        },
      ],
      consumers: [
        'app/src/curator/tasteHead.js (makePersonaAdjustScorer / rankPersonaAdjustments / personaAdjustGateState — rails only in this slice: nothing in the live app calls the ranker, and with the gate closed the ranker returns candidates in rules order untouched)',
      ],
      earnIn: {
        state: 'no-artifact-on-disk',
        gate: { minLabeledRows: ADJUST_MIN_LABELED_ROWS, ...spearmanGate },
        evidence:
          "no taste.json adjust section and no train report on disk in the repo — zero labeled rows exist (the ruling join is built but no real take has fed it), so both heads stand shut, each on its own gate (ruling 1), and persona behavior is exactly today's rules; no earn-in is claimed here",
      },
    },
  ];

  const nightly = {
    id: 'persona-nightly',
    name: 'Persona nightly / label capture (Persona Adapters A3, #2396) — inventory §5.2',
    label: plist.label,
    schedule: {
      hour: plist.hour,
      minute: plist.minute,
      cadence: 'nightly, local time (a sleeping Studio coalesces the run to next wake — harmless under the trainer’s watermark)',
      runAtLoad: plist.runAtLoad,
      source:
        'studio/launchd/com.neuralio.kineticcurator.persona-retrain.plist — a TEMPLATE: personaNightlyInstall.sh renders it into ~/Library/LaunchAgents with the checkout’s real absolute paths substituted, and validates its own output before loading',
    },
    program: {
      arguments: plist.programArguments,
      script: 'studio/personaNightly.sh',
      note: 'the plist’s program is /bin/bash on the rendered checkout path of the script; the script itself is the surface’s one Act verb (see act: nightly-run)',
    },
    chain,
    chainNote:
      'the night’s chain, parsed from the script’s own step lines: A0 labels → persona/queen/voice rows → the persona trainer’s train / chemistry / queen / voice passes → verify_persona_heads as a logged ALARM only (Q4: it never gates and never un-ships). The script never passes --force and never invokes rollback',
    config: {
      env: plist.envKeys,
      dataHome:
        '~/Library/Application Support/com.neuralio.kineticcurator/adapters (Q5’s ruled default; KC_ADAPTERS_HOME overrides) — the canonical taste.json, the persona-heads store beside it, scratch, the last report and this log',
      note: 'every path arrives by environment (the LaunchAgent sets them all absolute — launchd’s PATH is near-empty, so nothing is guessed); the job runs from Matt’s existing working clone, as-is, and NEVER pulls (Q6)',
    },
    inputs: [
      'the desktop app’s takes dir (KC_TAKES_DIR) — read in place, never written',
      'the desktop app’s ledgers dir (KC_LEDGERS_DIR) — read in place, never written',
      'the canonical taste.json in the data home (seeded once by the install; a re-install never overwrites it)',
    ],
    outputs: [
      'the canonical taste.json, updated in place by the trainer when a head ships (a no-ship night leaves it byte-unchanged)',
      'last-report.json in the data home (the trainer’s kc-persona-train-report for the night)',
      'nightly.log in the data home — the night’s whole record (Q3: log only, a failed night is a section in the log, never a notification)',
      'the persona-heads store beside the taste (every shipped version + history.jsonl)',
      'scratch rows in the data home (labeled / rows / queen-rows / voice-rows)',
    ],
    install: {
      command: 'studio/personaNightlyInstall.sh --taste <taste export> [--seed-empty] [options]',
      note: 'checks the interpreters (python3 must import xgboost), sanity-checks the chain, seeds the canonical taste (never overwriting an existing one), renders + self-validates the plist, runs the Q7 dry-run BEFORE loading, then loads the agent',
    },
    uninstall: {
      command: 'studio/personaNightlyUninstall.sh [--home <root>]',
      note: 'boots the agent out and removes its plist — and nothing else: the data home (taste, store, history, logs) is deliberately left untouched, so removing the schedule never destroys rollback history',
    },
    verify: [
      {
        command: 'node ../studio/personaNightly.selfcheck.mjs (from app/, via app/selfcheck.manifest)',
        note: 'drives the real wrapper / install / uninstall CLIs in a sandbox HOME against fixture takes + ledgers (the trainer’s fit via a stub xgboost): seed, dry-run isolation, a shipping night, the watermark’s second-night no-op, uninstall’s byte-identical data home, the lock’s stand-down',
      },
    ],
    ciVisibility:
      'outside-ci — the nightly runs on Matt’s Mac under launchd, outside the repo’s CI sight: the contract can describe it, the CI pin cannot watch it the same way (the inventory’s §5.2 note, stated as-is). Its selfcheck above DOES run in CI; the schedule itself does not',
    feeds: 'the row extractors of §5.1 (labelExtractor → personaRows / queenRows / voiceRows → train_persona_heads) — the poem-fit head’s corpus does not ride this chain',
  };

  const headIds = heads.map((h) => h.id);
  const extractorIds = ['labelExtractor', 'personaRows', 'queenRows', 'voiceRows', 'poemFitRows', 'personaAdjustRows'];

  return {
    format: SURFACE_CONTRACT_FORMAT,
    surface: {
      id: HEAD_MANIFEST_SURFACE_ID,
      version: HEAD_FAMILY_SCHEMA,
      descriptionOnly: true,
      effect:
        'none — a manifest states what a surface can do and grants nothing; acting follows the standing authority rules (#2444 ruling 3)',
    },
    discover: {
      capabilities: ['heads.list', 'head.artifact', 'head.report', 'nightly.log'],
      commands: ['train-head', 'extract-rows', 'verify-head', 'nightly-run', 'nightly-install', 'nightly-uninstall'],
      subSurfaces: [...headIds, nightly.id],
      heads,
      nightly,
    },
    query: [
      {
        id: 'heads.list',
        source: 'this contract (discover.heads + discover.nightly), generated from the family’s own evidence files',
        note: 'the per-head entries: features, artifact path, train command, verify command, earn-in state — the §5.1 migration note’s five fields, per head, plus the nightly entry (§5.2)',
        output: {
          type: 'array',
          description: 'one entry per head, in family order, then the nightly entry',
          items: { type: 'object' },
        },
      },
      {
        id: 'head.artifact',
        source: 'the artifact file named in the head’s entry (discover.heads[].artifact)',
        note: 'a head’s artifact as data: the two studio artifacts read directly; the taste-family entries read as the named section of the data home’s taste.json (outside the repo — the path is stated, the content is not the repo’s to publish)',
        output: { type: 'object', description: 'the artifact JSON, or the named taste section' },
      },
      {
        id: 'head.report',
        source: 'the report file named in the head’s entry (discover.heads[].report)',
        note: 'a head’s training evidence as data: held-out scores, row counts, the gate’s verdict — the earn-in states in this contract are read from these files, never from prose',
        output: { type: 'object', description: 'the report JSON (the culture scorecard is its markdown companion)' },
      },
      {
        id: 'nightly.log',
        source: 'the adapters data home (outside the repo): nightly.log + last-report.json',
        note: 'the nightly’s run record — the only Query the §5.2 surface offers, and it lives outside the repo (the inventory’s Query ◐ for this surface, stated as-is)',
        output: { type: 'string', description: 'the log text; last-report.json is the trainer report object for the latest night' },
      },
    ],
    act: [
      {
        id: 'train-head',
        description:
          'train (or retrain) one head with its own trainer, on rows its own extractor produced. The exact invocation per head rides discover.heads[].train.command — this entry is the typed schema over those invocations',
        via: 'the studio trainers (python3)',
        command: 'python3 studio/train_<head>.py … (per head: discover.heads[].train.command)',
        input: {
          type: 'object',
          properties: {
            head: { enum: headIds, description: 'the head to train' },
            rows: { type: 'string', description: 'the rows artifact the head’s extractor produced (its format is stated in the head’s entry)' },
            taste: {
              type: 'string',
              description: 'the taste.json the taste-family trainers ship into (the data home’s canonical file under the nightly); not used by the cost / restage / culture trainers, which write standalone artifacts',
            },
          },
          required: ['head', 'rows'],
        },
        output: RUN_OUTPUT,
        failureModes: TRAIN_FAILURES,
      },
      {
        id: 'extract-rows',
        description:
          'run one row extractor: turn takes + ledgers (or banked poem records, for poemFitRows) into the versioned rows artifact a trainer consumes',
        via: 'the studio extractors (node)',
        command: 'node studio/<extractor>.mjs … (per extractor: discover.heads[].rows)',
        input: {
          type: 'object',
          properties: {
            extractor: { enum: extractorIds, description: 'the extractor to run' },
          },
          required: ['extractor'],
        },
        output: RUN_OUTPUT,
        failureModes: [
          'unlabeled material contributes nothing and is counted, never guessed at — a take in neither ledger, a take with no valid record, an unsigned line: the extractors emit zero rows for it and say so',
          'a malformed input artifact fails the extractor’s own format check and nothing is written',
        ],
      },
      {
        id: 'verify-head',
        description:
          'run a head’s verification: the studio verifiers for the cost and taste families, the app-side selfchecks for the restage and culture rails. The exact readback per head rides discover.heads[].verify',
        via: 'the studio verifiers (node) + the app selfchecks',
        command: 'node studio/verify_<head>.mjs … (per head: discover.heads[].verify)',
        input: {
          type: 'object',
          properties: {
            head: { enum: headIds, description: 'the head to verify' },
          },
          required: ['head'],
        },
        output: RUN_OUTPUT,
        failureModes: [
          'exit 1 with a named failure: the artifact the app walks is not the artifact the trainer judged (a version / labeledTurns / heldOut mismatch, or the JS walk disagrees with the trainer’s scores past tolerance)',
          'verify_persona_heads needs a real training run’s taste + rows + report; with none on disk it cannot run — in the repo its proof rides the nightly selfcheck’s fixture chain instead (stated, never faked)',
        ],
      },
      {
        id: 'nightly-run',
        description:
          'run the persona nightly once, by hand: the full A0 → A2 chain against the data home (or, with --dry-run, against scratch copies — the canonical taste and store byte-untouched)',
        via: 'studio/personaNightly.sh',
        command: 'studio/personaNightly.sh [--dry-run]',
        input: {
          type: 'object',
          properties: {
            dryRun: { type: 'boolean', description: 'true = the Q7 dry-run against copies; default false' },
          },
          required: [],
        },
        output: RUN_OUTPUT,
        failureModes: [
          'exit 0 = the night ran (a verify FAIL inside it is a logged alarm, per Q4 — the ships stand)',
          'exit 1 = the night failed; the failing step is named in nightly.log (a missing chain file, interpreter or canonical taste fails preflight loudly, before anything is touched)',
          'exit 3 = another run holds the lock and this run stood down; exit 2 = bad arguments',
        ],
      },
      {
        id: 'nightly-install',
        description:
          'install the nightly schedule: seed the canonical taste, render + validate the LaunchAgent plist, prove the Q7 dry-run, then load the agent',
        via: 'studio/personaNightlyInstall.sh',
        command: 'studio/personaNightlyInstall.sh --taste <taste export> [--seed-empty] [options]',
        input: {
          type: 'object',
          properties: {
            taste: { type: 'string', description: 'the seed taste export (required on first install unless seedEmpty)' },
            seedEmpty: { type: 'boolean', description: 'explicit opt-in to seed an empty taste when there is genuinely none' },
          },
          required: [],
        },
        output: RUN_OUTPUT,
        failureModes: [
          'any failed check stops the install loudly with nothing loaded: an interpreter that cannot import xgboost, a missing chain file, no seed given, a plist that fails its own validation, or a failed dry-run',
          'an existing canonical taste is never overwritten by a re-install',
        ],
      },
      {
        id: 'nightly-uninstall',
        description:
          'remove the nightly schedule: boot the LaunchAgent out and delete its plist — and nothing else (the data home is left untouched by design)',
        via: 'studio/personaNightlyUninstall.sh',
        command: 'studio/personaNightlyUninstall.sh [--home <root>]',
        input: { type: 'object', properties: {}, required: [] },
        output: RUN_OUTPUT,
        failureModes: [
          'no plist at the expected path is a stated no-op, not an error — there was nothing to remove',
        ],
      },
    ],
    verify: [
      {
        id: 'verifier-scripts',
        source: { module: 'studio/verify_cost_model.mjs + studio/verify_persona_heads.mjs' },
        note: 'the family’s standalone gates: each loads a shipped artifact and proves it through the APP’s own evaluators (not mirrors) — the cost artifact against the trainer’s in-sample predictions, a taste against the report’s stamps and the JS walk’s reproduced Spearman. Exit 0 is the readback',
      },
      {
        id: 'app-side-gates',
        source: {
          module:
            'app/src/curator/tasteHead.js + cultureForecastHead.mjs + restageHead.mjs + app/src/hooks/costHead.mjs',
        },
        note: 'every consumer re-validates at the taste-file trust boundary and applies the earn-in gate itself (steeringHeads, queenTimingEarnedIn, voiceHeads, poemFitHeadEarnedIn, cultureForecastEarnedIn, restageHeadEarnedIn, validateCostModel) — a shipped artifact the app refuses is visible at the boundary, and a below-gate head is silent there, never steering',
      },
      {
        id: 'reports-and-scorecards',
        source: 'the report / rows / scorecard files named in discover.heads[].report',
        note: 'the evidence trail is the readback: cost-head-report.json’s out-of-fold coverage, culture-forecast-report.json + its scorecard (per-output Spearman, the gate’s verdict, the JS/Python walk agreement), and — in the data home — the persona trainers’ report files + the stores’ history.jsonl (every attempt and rollback, with held-out scores)',
      },
    ],
  };
}

/** The canonical bytes of the contract file: regeneration is byte-identical or it is drift. */
export const serializeHeadManifest = () => `${JSON.stringify(buildHeadManifest(), null, 2)}\n`;
