// scripts/selfcheckManifest.mjs — #2444 migration step 2 (§2.1 of the contract surface
// inventory): the selfcheck system stated in the ONE contract format, kc-surface-contract/1 —
// the format #2461 slice 4 defined in personas/personaManifest.mjs, whose constant this module
// imports rather than re-typing (one format, defined once; the migration converges surfaces
// onto it, it does not fork per-surface dialects).
//
//   GENERATED FROM THE ONE LIST — this generator reads ONLY app/selfcheck.manifest (the plain-
//       text suite list) plus the format constant. The committed contract file
//       (scripts/selfcheckSystem.manifest.json, written by scripts/writeSelfcheckManifest.mjs)
//       restates that list in the format's names; there is no second hand-maintained list of
//       suites (the inventory's lesson, the uiRegistry lesson of step 1). Families are derived
//       mechanically from each command's file path — never hand-listed.
//       selfcheckManifest.selfcheck.mjs pins the committed file byte-identical to a fresh
//       generation: a manifest change without regeneration fails the build (#2444 ruling 4).
//   WRAP, DON'T REBUILD (the inventory's migration note for §2.1): the manifest format itself
//       does NOT change — the plain-text list, the runner (scripts/runSelfcheck.mjs) and every
//       suite stay exactly as they are; this contract describes the system from outside and
//       stamps the two versions §2.1 lacked (format version + the surface's own version).
//   THE SURFACE VERSION IS DEFINED HERE: the selfcheck system carried no schema stamp of its
//       own (the inventory's FV ○ / SV ○ for §2.1), so this module introduces
//       kc-selfcheck-system/1, following the kc-<surface>/<n> convention of the surfaces
//       already under the law (kc-persona-surface/1, kc-agent-ui/1). It lives here so a future
//       bump is one line, and the drift selfcheck pins the literal.
//   THE RECURSION, STATED: the drift selfcheck for this contract is itself a suite line in
//       app/selfcheck.manifest (registered beside the runner's own selfcheck), so the contract
//       describes its own pin. Registration came first; this generation was made after it, and
//       the drift check passes on that final state or fails the build.
//   #2444 ruling 3: DESCRIPTION ONLY. The manifest states what the surface CAN do and grants
//       nothing — the Act entries restates the runner's and npm's own invocations; no acting
//       is wired here, and this module is imported by nothing in the live instrument (tooling
//       + its selfcheck only).
//
// The mapping, selfcheck-system part → contract name:
//   selfcheck.manifest lines   → discover.suites (every command, in execution order, with its
//                                file and its mechanically derived family) — the manifest IS
//                                the Discover payload (§2.1: Discover ● already)
//   path families              → discover.subSurfaces (family id + suite count, first-
//                                appearance order)
//   the surface's reads        → query: the list itself, the runner's validation read
//                                (manifestProblems), and a suite's own source — the only ways
//                                this surface can be read (§2.1: Query ◐, stated as-is)
//   the runner + npm scripts   → act: run-all / run-one / sweep / cost-tiers, invocations
//                                restated verbatim from package.json; run-one's file domain is
//                                the manifest's own file list, generated — never re-typed
//   exit code + verdict line   → verify, plus the runner's completeness check (the readback
//                                that the Discover list is complete by construction)

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SURFACE_CONTRACT_FORMAT } from '../src/personas/personaManifest.mjs';

/** This surface's id in the contract. */
export const SELFCHECK_MANIFEST_SURFACE_ID = 'selfcheck-system';
/** The surface's own version, introduced by this contract module (see the header note). */
export const SELFCHECK_SYSTEM_SCHEMA = 'kc-selfcheck-system/1';
/** The committed contract file, relative to app/ (written by scripts/writeSelfcheckManifest.mjs). */
export const SELFCHECK_CONTRACT_FILE = 'scripts/selfcheckSystem.manifest.json';
/** The one list this contract is generated from, relative to app/. */
export const SELFCHECK_LIST_FILE = 'selfcheck.manifest';

const APP = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * The manifest's own parse rule, as its header states it: one command per line, blank lines
 * and `#` lines ignored, order kept. (The drift selfcheck pins this parse equal to the
 * runner's own parseManifest — the two readings of the one list cannot drift apart.)
 */
export function parseSuiteCommands(text) {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));
}

/**
 * A suite's family, derived mechanically from its file path — never hand-listed:
 * a file under src/<area>/ belongs to src/<area>; a loose file under src/ belongs to src;
 * ../studio/… belongs to studio; anything else belongs to its first path segment
 * (scripts, qa, eslint-rules).
 */
export function familyOf(file) {
  const parts = file.split('/');
  if (parts[0] === '..') return parts[1];
  if (parts[0] === 'src') return parts.length > 2 ? `src/${parts[1]}` : 'src';
  return parts[0];
}

const fileOf = (command) => command.split(/\s+/)[1];
const argsOf = (command) => command.split(/\s+/).slice(2);

// ── Act / Query / Verify schemas (JSON-Schema-shaped, descriptive) ─────────────────────────────

const RUN_OUTPUT = {
  type: 'object',
  description:
    'the process result: an exit code and the streamed output. Suites print their own verdict lines and there is no shared result schema, so the exit code is the machine-readable answer and the output is the human one',
  properties: {
    exitCode: { type: 'integer', description: '0 = pass; non-zero = fail' },
    stdout: {
      type: 'string',
      description: "the suite's own output, streamed through; its last word is its verdict line",
    },
    stderr: { type: 'string' },
  },
  required: ['exitCode'],
};

const RUN_ALL_FAILURES = [
  'validation runs before any suite: a manifest problem — a duplicate entry, a command that is not "node <file>", a listed file that does not exist, or a *.selfcheck.mjs under src/ that is not listed — prints the problems and exits 2; nothing runs',
  'suites run in manifest order and the run stops at the first failure: the runner exits with that suite\'s exit code (1 when the suite died on a signal) and prints "selfcheck FAILED: <command>" — suites after the failure do not run',
];

// ── generation ──────────────────────────────────────────────────────────────────────────────────

/** The selfcheck-system contract manifest as data, generated from the one list only. Deterministic. */
export function buildSelfcheckManifest() {
  const commands = parseSuiteCommands(readFileSync(join(APP, SELFCHECK_LIST_FILE), 'utf8'));
  const suites = commands.map((command, i) => {
    const file = fileOf(command);
    const args = argsOf(command);
    return { order: i + 1, command, file, family: familyOf(file), ...(args.length ? { args } : {}) };
  });
  const families = [];
  for (const s of suites) {
    const f = families.find((x) => x.id === s.family);
    if (f) f.suites += 1;
    else families.push({ id: s.family, suites: 1 });
  }
  const files = suites.map((s) => s.file);
  return {
    format: SURFACE_CONTRACT_FORMAT,
    surface: {
      id: SELFCHECK_MANIFEST_SURFACE_ID,
      version: SELFCHECK_SYSTEM_SCHEMA,
      manifest: SELFCHECK_LIST_FILE,
      runner: { module: 'scripts/runSelfcheck.mjs' },
      descriptionOnly: true,
      effect:
        'none — a manifest states what a surface can do and grants nothing; acting follows the standing authority rules (#2444 ruling 3)',
    },
    discover: {
      capabilities: ['manifest.list', 'manifest.problems', 'suite.source'],
      commands: ['run-all', 'run-one', 'sweep', 'cost-tiers'],
      subSurfaces: families,
      suites,
    },
    query: [
      {
        id: 'manifest.list',
        source: SELFCHECK_LIST_FILE,
        note: 'the suite list itself, in execution order — the same parse the runner runs (blank lines and # lines in the file are ignored)',
        output: {
          type: 'array',
          description: 'the suite commands in execution order',
          items: { type: 'string' },
        },
      },
      {
        id: 'manifest.problems',
        source: { module: 'scripts/runSelfcheck.mjs', export: 'manifestProblems' },
        note: "the runner's validation as a read: what would stop a run before it starts. An empty list is the completeness readback — every listed file exists, no command is duplicated, and every suite on disk under src/ is listed",
        output: {
          type: 'array',
          description: 'the problems with the manifest as parsed; empty = the manifest is complete and consistent',
          items: { type: 'string' },
        },
      },
      {
        id: 'suite.source',
        source: 'the suite files named under discover.suites',
        note: "a suite's checks are readable only by running it or reading its source — there is no separate check index (the inventory's Query ◐ for this surface, stated as-is)",
        output: { type: 'string', description: "the suite file's source text" },
      },
    ],
    act: [
      {
        id: 'run-all',
        description:
          'run every suite in the manifest, top to bottom, output streaming through, stopping at the first failure (npm run selfcheck)',
        via: 'npm run selfcheck',
        command: 'node scripts/runSelfcheck.mjs',
        input: {
          type: 'object',
          properties: {
            manifest: {
              type: 'string',
              description:
                "the SELFCHECK_MANIFEST env override: an alternate manifest path, used by the runner's own selfcheck; the disk-completeness check is skipped for an override. Default: app/selfcheck.manifest",
            },
          },
          required: [],
        },
        output: RUN_OUTPUT,
        failureModes: RUN_ALL_FAILURES,
      },
      {
        id: 'run-one',
        description:
          "run one suite directly, by its manifest file — the runner is not involved; the suite's own exit code and output are the whole answer",
        via: 'direct',
        command: 'node <file>',
        input: {
          type: 'object',
          properties: {
            file: { enum: files, description: "the suite's file, exactly as the manifest lists it" },
            args: {
              type: 'array',
              items: { type: 'string' },
              description: 'extra arguments appended after the file (the manifest itself lists no args today)',
            },
          },
          required: ['file'],
        },
        output: RUN_OUTPUT,
        failureModes: [
          'the suite exits non-zero (its own code) and prints its own failure output — there is no wrapper, no retry, and no verdict translation',
          'a file outside the stated enum is outside this surface: the manifest is the complete list by construction, because a run-all fails validation when a suite on disk under src/ is not listed',
        ],
      },
      {
        id: 'sweep',
        description:
          'run only the uniform-sweep section of the debug selfcheck — the browser property tests on the debug page (npm run selfcheck:sweep)',
        via: 'npm run selfcheck:sweep',
        command: 'node src/gl/debug/debug.selfcheck.mjs --sweep-only',
        input: { type: 'object', properties: {}, required: [] },
        output: RUN_OUTPUT,
        failureModes: [
          'exits non-zero when the sweep property tests fail',
          'with no headless Chromium available the section prints "SWEEP TESTS SKIPPED: no headless Chromium" and its property tests do not run — the skip is stated in the output, never silent',
        ],
      },
      {
        id: 'cost-tiers',
        description:
          'run the measured-cost-tier gate: the declared cost tiers against the committed measurements, node-only, no GPU (npm run selfcheck:cost-tiers)',
        via: 'npm run selfcheck:cost-tiers',
        command: 'node src/gl/costTiers.selfcheck.mjs',
        input: { type: 'object', properties: {}, required: [] },
        output: RUN_OUTPUT,
        failureModes: [
          'exits non-zero when a declaration is invalid (tier outside 0–3, a bad estimate, a malformed memory gate) or coverage breaks either way — a measured effect undeclared, or a declaration unmeasured; the gate is fail-closed',
        ],
      },
    ],
    verify: [
      {
        id: 'exit-code',
        source: { module: 'scripts/runSelfcheck.mjs' },
        note: "every act answers an exit code: 0 = pass. run-all exits 2 when the manifest itself is invalid (before any suite runs) and otherwise exits with the first failing suite's code — so the code states how far trust extends",
      },
      {
        id: 'verdict-line',
        source: { module: 'the suite files named under discover.suites' },
        note: 'each suite prints its own verdict line as its last word (e.g. "<name>.selfcheck: N checks passed", "<name>.selfcheck: OK"). There is no shared result schema across suites — the verdict line plus the exit code is the whole readback (the inventory states this as-is)',
      },
      {
        id: 'manifest-completeness',
        source: { module: 'scripts/runSelfcheck.mjs', export: 'manifestProblems' },
        note: 'the runner validates the manifest against the disk on every run-all — an unlisted suite under src/, a duplicate, or a missing file fails the run before any suite executes — so the Discover list is complete by construction, not by convention',
      },
    ],
  };
}

/** The canonical bytes of the contract file: regeneration is byte-identical or it is drift. */
export const serializeSelfcheckManifest = () => `${JSON.stringify(buildSelfcheckManifest(), null, 2)}\n`;
