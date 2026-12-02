# Contract surface inventory — every surface the Astryx law will cover

Status: inventory for #2444 (the Astryx contract law, spec complete 2026-11-29, Matt's four rulings).
Program home: #2461 (persona interface). Surveyed against main `101c8712` (2026-12-02).
This doc is the inventory ruling 2 requires ("everything, retroactively … the build includes an
inventory of existing surfaces and a migration order"). It changes nothing; it describes.

## 0. The contract minimum (from the #2444 spec)

Every covered surface's manifest provides four verbs' worth of description — **Discover** (what
exists: capabilities, commands, sub-surfaces), **Query** (typed reads of state/configuration, with
schemas), **Act** (typed command schemas: inputs, outputs, failure modes — description only,
ruling 3: the manifest grants nothing), **Verify** (state readback sufficient to confirm an
action's result) — plus a **format version** and the **surface's own version**, so drift is
mechanically checkable and pinned in CI (ruling 4).

Gap key used below: ● present · ◐ partial / informal · ○ absent. **FV** = format version carried,
**SV** = surface's own version carried.

## 1. Agent bridges and registries — the surfaces already shaped like the law

### 1.1 Agent UI registry + bridge — `window.__KC_UI__`

- **Lives:** `app/src/agentUi/uiRegistry.mjs` (the one registry), `app/src/agentUi/uiBridge.mjs`
  (exposes `window.__KC_UI__` on the live/hosted build), `app/src/agentUi/uiRegistry.selfcheck.mjs`;
  consumed by `app/e2e/agent-stress.mjs` (+ `agent-stress.baseline.json`).
- **Current form:** a generated manifest from a single in-code registry (Matt's ruling 2026-11-24:
  ship the manifest in the live build so agents can drive the real UI). Every entry names a
  performed control, what it does in plain words, and its lawful channel (bus event / store action
  / dispatch type / module function — pinned against the source component by the selfcheck), plus
  `reads`: the state paths the bridge reads back around every actuation.
- **Gap:** Discover ● · Query ● (reads) · Act ● (typed channels, templates for values) · Verify ●
  (readback around act is the design) · FV ○ (no format-version stamp on the manifest) · SV ◐
  (build hash exists in the footer, not in the manifest).
- **Migration note:** the closest surface in the instrument to the contract minimum — convergence
  is mostly a wrapper: stamp format + surface versions, restate the entry fields in the one
  format's names. No channel changes. **Size S. Risk: low** (one registry, one consumer, one
  selfcheck already pinning it).

### 1.2 Persona surface — FIRST / IN FLIGHT

- **Lives:** `app/src/personas/surfaceRegistry.mjs` (`kc-persona-surface/1` +
  `kc-head-consumption/1`, #2461 slice 3, PR #2471), `surfaceRegistry.selfcheck.mjs`.
- **Current form:** one in-code registry of the trio's (Davis, LOIS, Queen) reads / verbs /
  channels / limits as machine-readable data, limits imported from the enforcing modules, every
  named source export pinned by its selfcheck. Descriptive only; nothing live imports it yet.
- **Status:** the law's first full citizen. Its manifest (generated from this registry) and the
  standalone MCP bridge are #2461 slices 4–5, **being built in parallel with this inventory**
  (slice 4 first). Inventoried here for completeness; its migration is not planned in this doc.

### 1.3 MegaMind / Mind model surface

- **Lives:** `app/src/curator/megamindSurfaces.mjs` + `megamindSurfacesLive.js` (the surface
  records), `megamindVoice`, `megamindVision`, `megamindEmbed`, `megamindLink`, `megamindRecap`
  (each `.mjs` core + `Live.js` wiring + selfcheck), `app/src/panels/MegaMindPanel.jsx`,
  `MindPanel.jsx`; native side: Tauri `mind_status` / `mind_ask`. Endpoint law: Ollama only,
  CSP exactly one origin `http://127.0.0.1:11434` (Matt, 2026-11-10).
- **Current form:** per-surface record modules with fail-closed shape/grounding checks on model
  replies; no unified manifest. The surface set is enumerated in code (the surfaces registry
  inside the MegaMind lane), not published as data an agent can discover without reading source.
- **Gap:** Discover ◐ (enumerated in code, not as data) · Query ◐ (status via panel/Tauri, no
  typed schema) · Act ◐ (verbs exist per surface; schemas are the modules' own validators) ·
  Verify ◐ (grounding checks verify replies, not state readback) · FV ○ · SV ○.
- **Migration note:** describe the existing surface records in the one format; the validators
  already hold most of the schema information, so this is extraction, not invention. **Size M.
  Risk: medium** — the lane is Tauri-flavoured in practice and two known defects ride on it
  (#2489 narration discard, #2506 footer entry shape); the contract must describe the surface as
  it is, not as intended.

## 2. Verification surfaces — how an operator proves a claim

### 2.1 The selfcheck system

- **Lives:** `app/selfcheck.manifest` (884 `node …` command lines, execution order, comments
  ignored), runner `app/scripts/runSelfcheck.mjs` (+ its own selfcheck), `npm run selfcheck`,
  `selfcheck:sweep`, `selfcheck:cost-tiers`; suites live beside the code they pin
  (`*.selfcheck.mjs` across `app/src`, `app/scripts`, `app/qa`, `studio`).
- **Current form:** a manifest already — plain-text, one command per line, and the runner fails
  on an unlisted suite or a duplicate, so the manifest is complete by construction. Suites print
  their own verdict lines; there is no shared result schema.
- **Gap:** Discover ● (the manifest *is* the discovery list) · Query ◐ (a suite's checks are
  readable only by running it or reading its source) · Act ● (run one suite / run all, stop at
  first failure) · Verify ● (exit code + verdict line) · FV ○ · SV ○.
- **Migration note:** wrap, don't rebuild: a generated contract entry per suite family (or one
  entry for the system with the manifest as its Discover payload), plus version stamps. The
  manifest format itself should **not** change — 884 lines of muscle memory and CI depend on it;
  the contract describes it from outside. **Size S–M. Risk: low**, provided the wrapper is
  generated from the manifest, never a second list (the uiRegistry lesson).

### 2.2 Browser e2e + the agent stress walk

- **Lives:** `app/e2e/` — 63 `*.spec.js` Playwright specs + `agent-stress.mjs` (drives the
  shipped UI manifest, §1.1), `app/playwright.config.js`, `npm run test:e2e`.
- **Current form:** specs are code, discoverable by filename; the stress walk is manifest-driven.
  No index of what each spec proves.
- **Gap:** Discover ◐ (filenames only) · Query ○ · Act ● (run) · Verify ● (pass/fail + traces) ·
  FV ○ · SV ○.
- **Migration note:** one contract entry for the e2e surface with the spec list generated from
  the directory; per-spec descriptions only where a spec's name under-says its claim. **Size S.
  Risk: low.** (Governor-sensitive specs and runner starvation are known environment hazards —
  the contract describes the surface, it does not make CI faster.)

### 2.3 The QA harness

- **Lives:** `app/qa/` — `run.mjs`, `review.mjs`, `trio.mjs`, `board.mjs`, `diff.mjs`,
  `units.mjs`, `report.mjs`, `pipelineReview.mjs`, `lanes.json`, `scenarios/`, `units/`;
  npm scripts `qa`, `review`, `trio`, `board`, `diff`, `units`.
- **Current form:** CLI tools with a lanes config (`lanes.json` is machine-readable); reports
  are files. No schemas for the reports; invocation contracts live in `app/qa/README.md`.
- **Gap:** Discover ◐ (`lanes.json` + README) · Query ◐ · Act ● (the commands) · Verify ◐
  (report files, unversioned shape) · FV ○ · SV ○.
- **Migration note:** describe the six commands and the report shapes; `lanes.json` is the seed
  of the Discover section. **Size S. Risk: low.**

## 3. File and record contracts — the `kc-*` family

Thirty-plus distinct schema names ride the `kc-<name>/<version>` convention across `app/src`,
`studio/` and the file formats below (kc-voice/1, kc-look/1·2·9, kc-recipe/1·2·3, kc-r/1·2·3·4,
kc-persona/1, kc-persona-tuning/1, kc-gait/1, kc-creature/1, kc-construct/1, kc-assembled/1,
kc-beat/1, kc-wire/0, kc-audio-envelope/1, kc-pack/1, kc-variant/1, kc-style/1, kc-feat/1,
kc-rebuild/1, kc-taste/1, kc-cost-model/1, kc-cost-measurement/1, kc-golden-embeddings/1,
kc-sweep-failure/1, kc-persona-surface/1, kc-head-consumption/1, …). The convention is uniform —
a schema string, a validator or sanitizer, usually a selfcheck — but there is **no index**: an
agent discovers a format by grepping for it. That index is the family's main gap.

### 3.1 The take contract — `.kcperf`

- **Lives:** written/read by `app/src/components/PerformanceButton.jsx` (gzip'd `.kcperf`),
  format modules + suites (`performanceFile`, `performanceCapture`, `playback`, `replayGate`,
  the curator record suites), semantics in `docs/K0_TAKE_SEMANTICS.md`; fixtures
  `app/src/gl/fixtures/replayGate.kcperf`, `creatureRepipe.kcperf`.
- **Current form:** a versioned binary file contract with named sections (the section registry
  in PerformanceButton), checkpoint chains, and — uniquely in the instrument — a standalone
  verifier: `app/scripts/verifyPerformance.mjs` (`npm run verify:take`, `--json` output).
- **Gap:** Discover ◐ (K0 doc + section registry in code) · Query ● (unpack/read APIs) · Act ●
  (capture/play verbs) · Verify ● (the verifier CLI + replay gate) · FV ● (take format is
  versioned) · SV ◐.
- **Migration note:** formalize what exists: the contract entry restates the K0 semantics header
  (sections, versions, the decision-chain law) in the one format and names `verify:take` as its
  Verify. **Size S. Risk: low** — nothing about the file format changes; replay goldens are
  untouched.

### 3.2 Project and recipe formats

- **Lives:** `kc-recipe/1·2·3` (3 current) and the project file machinery —
  `app/src/project/`, `app/src/state/` (incl. the `all-era-project.json` fixture that keeps every
  historical shape loadable), Tauri `project_*` commands (§4.1) for on-disk project folders.
- **Current form:** versioned record formats with doors/sanitizers and era fixtures; recipe
  semantics in `docs/design/recipes-v3-spec.md`. No published schema documents; the validators
  are the spec.
- **Gap:** Discover ○ · Query ◐ (load APIs) · Act ◐ (save/load verbs, undescribed as schemas) ·
  Verify ◐ (era fixture + round-trip suites) · FV ● (per-format versions) · SV ○.
- **Migration note:** generate each format's contract entry from its validator + door, the same
  extraction pattern as §1.3. **Size M** (several eras to state honestly — old versions are
  load-only and the contract must say so). **Risk: medium** — a misstated era rule could invite
  an agent to write a shape only old code reads.

### 3.3 The remaining `kc-*` records (grouped)

- **Persona/voice/look:** kc-persona/1, kc-persona-tuning/1 (`app/src/personas/tuning.json`),
  kc-voice/1, kc-look/1·2·9, kc-style/1, kc-r/1·2·3·4 (recipe-era records). Validators +
  selfchecks throughout; the persona records are the substrate the §1.2 registry extends.
- **Stage records:** kc-gait/1, kc-creature/1, kc-construct/1, kc-assembled/1, kc-beat/1,
  kc-wire/0, kc-audio-envelope/1, kc-pack/1, kc-variant/1, kc-feat/1, kc-rebuild/1 — each a
  versioned record with a door; several are take sections or dish-internal records.
- **Measurement records:** kc-cost-model/1, kc-cost-measurement/1, kc-golden-embeddings/1,
  kc-sweep-failure/1 (schema documented in `docs/FAILURE_HISTORY_SCHEMA.md` — the family's one
  fully-prose-documented member), kc-taste/1.
- **Gap (family-wide):** Discover ○ (no index) · Query/Act — per-record, in code · Verify ◐
  (most have a selfcheck; none is named as the record's Verify in one place) · FV ● (the
  convention itself) · SV — n/a per record, the schema version *is* the version.
- **Migration note:** build the index first (a generated registry of schema name → module →
  validator → selfcheck), then one contract entry per record generated from it. Mechanical but
  wide. **Size L in aggregate, S per record. Risk: low per record**; the risk is tedium drift —
  generate, never hand-maintain.

## 4. Native and platform surfaces

### 4.1 The Tauri command surface

- **Lives:** `src-tauri/src/` — 27 `#[tauri::command]` functions registered in `main.rs`'s
  `generate_handler!`: curator (evaluate_frame, get_status), mind (status, ask), loot (scan,
  hash, read, write), project (list, list_names, read, write, make_folder, make_subfolder,
  rename, rename_folder, reachable), media (start_media_engine_export, dump_image_batch,
  media_engine_get_status), metal (init, step_boids, step_accum, get_stats, read_particles),
  batch/syphon (write_batch_frame, syphon_status).
- **Current form:** typed Rust signatures (serde) — the types exist but are not published as a
  schema an agent can read without reading Rust. The JS side calls them through scattered
  `invoke()` wrappers.
- **Gap:** Discover ○ · Query ◐ · Act ◐ (typed in Rust, undescribed as data) · Verify ○ (return
  values only) · FV ○ · SV ◐ (app version in `tauri.conf.json`).
- **Migration note:** generate the contract from the handler list + serde types (a small build
  script or a checked-in generated file pinned by a selfcheck). **Size M. Risk: medium** — first
  Rust-side generation in the repo; keep it a description of the commands, not a new call path.

### 4.2 Rust crates, WASM and kernel manifests

- **Lives:** `rust/` crates `kc-fields`, `kc-neighbor`, `swarm-bake`; `app/src/engine/kernel/`
  — `version.manifest.json`, `wasm/MANIFEST.json`, replay goldens
  (`engine/kernel/replay/goldens/*.json`); build via `scripts/build-wasm.sh`,
  `scripts/build-swarm-wasm.sh`.
- **Current form:** two JSON manifests already (kernel version, wasm build manifest) — the
  kernel knows its own version and proves replay against goldens.
- **Gap:** Discover ◐ (the manifests) · Query ◐ · Act ◐ (build scripts) · Verify ● (golden
  replay) · FV ● · SV ● (kernel version manifest).
- **Migration note:** restate the two manifests in the one format; the goldens are the Verify.
  **Size S. Risk: low–medium** (the @resvg/wasm sandbox hazards are environmental, not
  contractual).

### 4.3 The hosted web build (Vercel)

- **Lives:** `vercel.json` (build from `app/`, SPA rewrite), the hosted build itself — the same
  build that exposes `window.__KC_UI__` (§1.1) to an agent.
- **Current form:** a deploy config; no machine-readable statement of what the hosted surface is
  (routes, the UI bridge, version).
- **Gap:** Discover ○ · Query ○ · Act ○ (deploy is git-push, outside the repo's own tooling) ·
  Verify ◐ (the bridge is readable once you know it's there) · FV ○ · SV ◐ (footer build hash).
- **Migration note:** a thin contract entry: what the hosted build serves, where the bridge
  lives, which build hash is current. **Size S. Risk: low.** Borderline as a "surface" — included
  because it is the one surface an outside agent actually meets first.

## 5. Model and head artifacts — the judgment layer's files

### 5.1 The XGBoost head family + training pipeline

- **Lives:** `studio/` — trainers `train_cost_head.py`, `train_persona_heads.py`,
  `train_poem_fit_head.py`, `train_restage_head.py`, `train_culture_forecast_head.py` (each with
  a `*_selfcheck.py`, plus `xgb_head_selfcheck.py`), row extractors (`personaRows.mjs`,
  `poemFitRows.mjs`, `queenRows.mjs`, `voiceRows.mjs`, `labelExtractor.mjs`, each with a
  selfcheck), artifacts `cost-head-model.json` (kc-cost-model/1: features + trees + calibration),
  `culture-forecast-model.json`, and their `-report.json` / `-rows.json` / scorecard companions;
  verifiers `verify_cost_model.mjs`, `verify_persona_heads.mjs`. In-app consumers:
  `app/src/curator/tasteHead.js` (persona heads + earn-in), `cultureForecastHead.mjs`, the
  governor cost head (`app/scripts/predictCostTier.mjs`, `app/src/gl/mlx/declaredCostTiers.json`,
  `costTiers.selfcheck`).
- **Current form:** the best-documented artifact family after the take: every model ships with
  its training report and a verifier, and earn-in is a stated, checkable bar (≥200 labeled rows,
  held-out Spearman ≥ 0.3). But each head's contract is bespoke — features, artifact shape and
  verify command differ per head, discoverable only per-file.
- **Gap:** Discover ◐ · Query ● (reports/rows are data) · Act ◐ (train/verify commands, per-head)
  · Verify ● (verifier scripts + earn-in scorecards) · FV ◐ (kc-cost-model/1 yes; others
  unversioned) · SV ◐ (report dates/hashes, no artifact version field).
- **Migration note:** one contract entry per head generated from its report + verifier: features,
  artifact path, train command, verify command, earn-in state. **Size M. Risk: low** — nothing
  retrains; this is bookkeeping over artifacts that already carry their evidence.

### 5.2 Persona nightly / label capture

- **Lives:** `studio/personaNightly.sh` + `personaNightlyInstall.sh` / `Uninstall.sh`,
  `studio/launchd/`, `personaNightly.selfcheck.mjs`; feeds the row extractors of §5.1.
- **Current form:** shell + launchd scheduling on Matt's Mac; the pipeline's existence is
  discoverable only from the studio directory.
- **Gap:** Discover ○ · Query ◐ (run logs) · Act ◐ (install/uninstall scripts) · Verify ◐ (its
  selfcheck) · FV ○ · SV ○.
- **Migration note:** one entry describing schedule, inputs, outputs. **Size S. Risk: low**, but
  note it runs outside the repo's CI sight — the contract can describe it, the CI pin cannot
  watch it the same way.

## 6. Operator surfaces inside the app

### 6.1 The panels and the DevPanel

- **Lives:** `app/src/panels/` — 28 panel components (Build, Play, Canvas, WetLab + its strips,
  DevPanel + `devTabs.mjs`, MegaMind, Mind, Davis, GovernorTune, GovernorXray, Kernel, Census,
  Pipeline, PersonaHeads, PersonaTune, TasteTree, ShaderLab, ShelfDev, Biology, AssetPool,
  AssetInspector, Units, …) and the control components in `app/src/components/`.
- **Current form:** the *controls* are already described — by the agent UI registry (§1.1), which
  is the panels' contract as far as actuation goes. What has no description: panel-level state
  (which tab, which mode), the DevPanel's tab set, and panels as discoverable units.
- **Gap (beyond §1.1):** Discover ◐ (registry covers controls, not panels-as-units) · Query ◐
  (store reads via the bridge) · Act ● (via §1.1) · Verify ● (via §1.1 readback) · FV ○ · SV ○.
- **Migration note:** mostly rides §1.1's migration; the increment is a panel-level Discover
  section generated from `devTabs.mjs` + the panel registry in the app shell. **Size S once
  §1.1 lands. Risk: low.** Do not duplicate control descriptions — the one format must point at
  the UI registry's entries, not restate them.

### 6.2 Window dev/test hooks — `window.__KC_*`

- **Lives:** 21 distinct hooks set across `app/src` (e.g. `__KC_UI__`, `__KC_EXPOSE_STORE`,
  `__KC_GOVERNOR_OFF`, `__KC_TEST_SETTLE`, `__KC_DISH_LIFE`, `__KC_FERROFLUID`, `__KC_BAND`,
  `__KC_GPU_*`), plus `app/src/personas/devSwitches.mjs`.
- **Current form:** informal by design — test/settle switches, feature-off switches, trace
  switches. No index; an agent finds them by grep. Some are load-bearing for e2e (the settle
  switch exists by Matt's 2026-11-30 ruling for governor-sensitive specs).
- **Gap:** Discover ○ · Query ◐ · Act ● (set the flag) · Verify ◐ · FV ○ · SV ○.
- **Migration note:** an index entry (name, purpose, who consumes it, test-only vs live) —
  description only, no behaviour change. **Size S. Risk: medium** — several hooks are
  deliberately ephemeral; pinning them in a contract could freeze what should stay fluid. List
  them as *described, unpinned* in the contract, or the migration will fight the test suite.

## 7. Tooling CLIs

### 7.1 `app/scripts/` — probes, bakes, evidence

- **Lives:** 24 scripts: the selfcheck runner (§2.1), `verifyPerformance.mjs` (§3.1), bakes
  (`bakeAssetTraits.mjs`, `bakeRegionMattes.mjs`, `bake-swatch-weights.mjs`), probes and
  evidence (`censusSnapshot.mjs`, `queenEvidence.mjs`, `stressEvidence.mjs`,
  `measureStressTelemetry.mjs`, `exploreRun.mjs`, `accumRatchet.probe.mjs`,
  `dishLifeSpike.mjs`), audits (`assetCounts.mjs`, `costBudgetReport.mjs`,
  `checkSemanticGoldens.mjs`, `scoreRebuilds.mjs`), fixture tools
  (`refreshFixtureCheckpoints.mjs`, `recordReplayGateFixture.mjs`,
  `recordCreatureRepipeFixture.mjs`), `predictCostTier.mjs`, `gen-picture-seed.py`.
- **Current form:** each is a CLI with its own arg conventions (some `--json`, some not); the
  npm scripts in `app/package.json` name the sanctioned subset (`verify:take`, `evidence:stress`,
  `audit:assets`, `bake:regions`, `bake:traits`, `measure-costs`, `bench:costs`, `parity`, …).
- **Gap:** Discover ◐ (package.json names some; the rest are filename-only) · Query ◐ · Act ● ·
  Verify ◐ (selfchecks on some) · FV ○ · SV ○.
- **Migration note:** one contract entry for the scripts surface, generated from package.json +
  a per-script one-liner harvested from each file's header comment (the headers are disciplined
  — they state usage). **Size S–M. Risk: low.**

### 7.2 Root `scripts/` — generators and legacy patches

- **Lives:** `scripts/gen-*.mjs` (11 glyph/letterform generators: kana, kanji, latin, serif,
  ornaments, pixel glyphs, plates, wear, micro-HUD, bitmap), `build-wasm.sh`,
  `build-swarm-wasm.sh`, and 14 `apply-*.sh` one-shot patch scripts from 2025-era issues.
- **Current form:** generators are live tooling (asset pipeline inputs); the `apply-*` scripts
  are historical — they patched the tree once and are not runnable surfaces anymore.
- **Gap:** Discover ○ · Query ○ · Act ◐ · Verify ○ · FV ○ · SV ○.
- **Migration note:** describe the generators with §7.1's entry; mark the `apply-*` set
  **legacy/excluded** in the contract rather than migrating it — ruling 2 says no surface is
  exempt by age, but a spent patch script is not a surface, it's a fossil; the contract should
  say so explicitly instead of silently omitting it. **Size S. Risk: low.**

### 7.3 Studio CLIs and the render manifest

- **Lives:** `studio/studio.py`, `studio/curator.py`, `studio/render.mjs` (the SVG parity
  renderer), `studio/runlog.py`; the studio render pipeline writes a **manifest v2** per batch
  (content-hashed inputs, failure classes, `.jsonl` runlog under human terminal lines) —
  proven by `studio/run_manifest_selfcheck.py`; `studio/selfcheck.mjs` and the per-tool
  selfchecks.
- **Current form:** the second-most contract-shaped surface in the repo after §1.1: a versioned
  manifest with verify-by-replay (`studio.py verify` replays a batch and compares hashes).
- **Gap:** Discover ◐ (README + the manifest itself) · Query ● (manifest/runlog are data) ·
  Act ● (render/verify commands) · Verify ● (replay-verify) · FV ● (manifest v2) · SV ◐.
- **Migration note:** map, don't rewrite: the contract entry restates manifest v2's fields in
  the one format and names `studio.py verify` as Verify. **Size S. Risk: low.**

### 7.4 The loot pipeline

- **Lives:** `app/src/loot/` (`lootScan`, `lootClassify`, `lootIngest`, `lootIndex`, `lootCopy`,
  `lootLooks`, `lootPalettes`, `lootAudio`, `lootRun`, `lootBackend`, `lootNative` — most with
  selfchecks) over the Tauri `loot_*` commands (§4.1).
- **Current form:** a real operator workflow (scan a folder → classify → ingest assets) with a
  native backend; contracts are the modules' own record shapes.
- **Gap:** Discover ○ · Query ◐ · Act ◐ · Verify ◐ (per-module selfchecks) · FV ○ · SV ○.
- **Migration note:** describe the pipeline stages as one surface with the Tauri commands as its
  Act channel. **Size S–M. Risk: low.** Rides naturally with §4.1's migration.

## 8. Documentation contracts

- **Lives:** `docs/AGENT_SOP.md` (the agent operating contract — lanes, merge rules, publish
  ritual), repo-root `AGENTS.md` / `CLAUDE.md`, and the normative spec-docs: `docs/GL_CONTRACT.md`
  (+ `app/src/gl/sceneContract.js`, its implementation), `docs/K0_TAKE_SEMANTICS.md`,
  `K1_RESOLVER_SEAM.md`, `K2_CULTURE_COUPLING.md`, `K3_SWARM_COSTING.md`,
  `docs/FAILURE_HISTORY_SCHEMA.md`, `docs/DESIGN_SYSTEM.md`, `ASSET_CATEGORIES.md`, and the
  `docs/design/*` spec library this doc joins.
- **Current form:** prose contracts, several with executable counterparts (sceneContract +
  selfcheck; failure schema + validating writer). AGENT_SOP is the surface every agent reads
  first; it has no version and no machine-readable form — by design, so far.
- **Gap:** Discover ◐ (an agent is *told* to read them; no index) · Query ○ · Act — n/a
  (documents don't act; their Act is the behaviour they mandate) · Verify ◐ (where an executable
  counterpart exists) · FV ○ · SV ○.
- **Migration note:** converge last and lightest: an index entry per normative doc (what it
  governs, its executable counterpart if any, its version). Do **not** try to schema-ify prose
  rulings — the contract points at the doc; the doc stays the law's text. **Size S. Risk: low**,
  except the temptation to over-formalize, which is a real one.

## 9. Borderline — included, with reasoning

- **MIDI control surface** (`app/src/midi/`: banks, learn, map, message, targets, status + 
  selfcheck). An operator surface (hardware controllers drive the instrument; MIDI-learn is a
  typed mapping workflow), but no agent operates it and its "state" is a hardware session.
  Included because ruling 2 exempts nothing by age; expect the migration to describe it thinly
  (banks + learn as data, session as out of scope) or to rule it a performed surface like the
  stage itself. **Size S.**
- **DLC preset packs** (`dlc/pack-01-the-cuts/`: `presets.json` + README). A file format an
  operator can author and the app can load — a surface in embryo. One pack exists. Describe it
  with the recipe formats (§3.2) when those migrate. **Size S.**
- **The governor's own log** (`docs/GOVERNOR_LOG.md` + `app/src/personas/governor.mjs`,
  GovernorTune/GovernorXray panels). The governor is a Tier-2 persona under #2461 (side quest,
  only when ordered) *and* a standing instrument system with its own panels and log. Its persona
  face belongs to the persona program; its instrument face (cost tiers, shed behaviour) is
  described under §5.1/§6.1. Not a separate migration step — flagged so it isn't double-counted
  or lost between the two.

## 10. Migration order (for everything except §1.2, in flight)

Persona surface first (in flight, #2461 slices 4–5). Then:

1. **Agent UI registry + bridge (§1.1).** Closest to the minimum; only version stamps and a
   format restatement are missing. Highest live operator value — it is the surface agents
   already drive — and as second citizen it proves the one format isn't persona-shaped.
2. **Selfcheck system (§2.1).** Already a manifest; a generated wrapper, no format change to
   the manifest itself. Every builder and the publish ritual run on it, so its contract pays
   off daily, and its completeness-by-construction makes the drift pin trivially true.
3. **The take contract (§3.1).** Already versioned with a standalone verifier — the only
   surface whose Verify already exists as a CLI. Formalizing it early gives the migration a
   second proven pattern (file contracts) beside §1.1's live-surface pattern.
4. **Head artifacts + training pipeline (§5.1, §5.2).** Artifacts already ship with reports and
   verifiers; convergence is generated bookkeeping. Doing it before the wider record family
   keeps the judgment layer — the part agents most often misdescribe — honest early.
5. **The `kc-*` record index, then the record family (§3.3, §3.2).** Index first (generated:
   schema → module → validator → selfcheck), then per-record entries, project/recipe formats
   last in this step for their era risk. Wide but mechanical; deliberately after the patterns
   above are proven, because this is the step where a bad generation template would multiply.
6. **Tauri command surface + loot pipeline (§4.1, §7.4).** Real value for any future native
   automation, but it needs the repo's first Rust-side generation; safer once the format has
   survived five other surfaces.
7. **Kernel/WASM manifests + hosted build (§4.2, §4.3).** Small restatements of manifests that
   already exist; low risk, lower urgency — the kernel's goldens already verify what matters.
8. **Studio CLIs + render manifest (§7.3), QA harness (§2.3), e2e index (§2.2), app/root
   scripts (§7.1, §7.2).** The offline tooling belt. Studio's manifest v2 only needs mapping;
   the rest are generated indexes. Grouped because they share the "describe the CLI, name its
   verify" shape and none blocks another surface.
9. **Panels-as-units + window hooks (§6.1, §6.2).** Panels ride §1.1; the hooks are indexed
   last among app surfaces because several are deliberately ephemeral — describing them is
   fine, pinning them would fight the test suite. The contract should carry them as
   *described, unpinned* until each hook's owner says otherwise.
10. **Documentation contracts (§8) + borderline set (§9).** An index over the prose law, and
    thin descriptions (or explicit exclusions, e.g. the fossil `apply-*` scripts) for MIDI and
    DLC packs. Last because the prose churns with every ruling and the borderline calls deserve
    the format's mature form to judge against.
11. **The full-instrument pin (ruling 4, closing step).** As each step lands, that surface joins
    the manifest selfcheck; when steps 1–10 are in, the pin covers the instrument and a surface
    without a contract fails the build. This is not a separate build so much as the migration's
    definition of done — listed so it is planned, staffed and not left as a convention.

Sizes are per-step coordinator estimates (S ≈ one slice, M ≈ a few, L ≈ a program of slices);
only step 5 is L, and it decomposes per record.
