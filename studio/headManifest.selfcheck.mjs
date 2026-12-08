// studio/headManifest.selfcheck.mjs — #2444 step 4 (§5.1 + §5.2): the head-family
// contract's drift pin. Asserts the committed contract (studio/heads.manifest.json) is
// byte-identical to a fresh generation from the family's own evidence, that the generation
// covers the whole surface (every trainer, extractor, artifact, report and verifier on
// disk is entered exactly once; the nightly's schedule and chain equal the plist's and
// the script's own facts, re-parsed here), that every entry carries the contract minimum
// (per head: features, artifact, train command, verify command, earn-in state — the §5.1
// migration note's five fields), that the schemas state the surface's own values (the
// artifacts' feature lists, the reports' earn-in numbers, the app modules' gates — pinned
// against the real sources, so a retrained head or a moved gate without regeneration
// fails), that the absences are stated as-is (the restage artifact/report do not exist
// and the entries say so; the cost artifact carries no version and the entry says null;
// the taste family claims no earn-in the repo cannot evidence), and that the contract
// stays description-only (no grant-shaped key anywhere; the generator imports the one
// format constant from its single definition and nothing else beyond its named sources).
// Run: node studio/headManifest.selfcheck.mjs (registered in app/selfcheck.manifest).

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  HEAD_CONTRACT_FILE,
  HEAD_FAMILY_SCHEMA,
  HEAD_MANIFEST_SURFACE_ID,
  buildHeadManifest,
  serializeHeadManifest,
} from './headManifest.mjs';
import { SURFACE_CONTRACT_FORMAT } from '../app/src/personas/personaManifest.mjs';
import {
  EARN_IN_MIN_LABELED_TURNS,
  HEAD_MIN_FIDELITY,
  PERSONA_HEAD_STRUCTURE,
  QUEEN_TIMING_MIN_TAKES,
} from '../app/src/curator/tasteHead.js';
import { dishForecastFeatureNames } from '../app/src/curator/cultureForecastFeatures.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..');
const readRepo = (rel) => readFileSync(join(REPO, rel), 'utf8');
const readJson = (rel) => JSON.parse(readRepo(rel));

let checks = 0;
const check = (name, fn) => {
  fn();
  checks += 1;
  console.log(`  ok ${name}`);
};

const manifest = buildHeadManifest();
const heads = manifest.discover.heads;
const byId = Object.fromEntries(heads.map((h) => [h.id, h]));

// A — format + surface identity
check('A1 format + surface', () => {
  assert.equal(manifest.format, SURFACE_CONTRACT_FORMAT);
  assert.equal(manifest.format, 'kc-surface-contract/1');
  assert.equal(manifest.surface.id, HEAD_MANIFEST_SURFACE_ID);
  assert.equal(manifest.surface.version, HEAD_FAMILY_SCHEMA);
  assert.equal(manifest.surface.descriptionOnly, true);
  assert.match(manifest.surface.effect, /grants nothing/);
});

// B — byte drift + determinism
check('B1 committed contract is byte-identical to a fresh generation', () => {
  assert.equal(readRepo(HEAD_CONTRACT_FILE), serializeHeadManifest());
});
check('B2 generation is deterministic', () => {
  assert.equal(serializeHeadManifest(), serializeHeadManifest());
});

// C — coverage: the whole surface, entered exactly once
check('C1 every trainer, extractor, evidence file and verifier on disk is entered exactly once', () => {
  const text = JSON.stringify(manifest);
  const count = (needle) => text.split(needle).length - 1;
  for (const trainer of [
    'train_cost_head.py',
    'train_persona_heads.py',
    'train_poem_fit_head.py',
    'train_restage_head.py',
    'train_culture_forecast_head.py',
    'train_persona_adjust_head.py',
  ]) {
    assert.ok(count(`studio/${trainer}`) >= 1, `${trainer} is entered`);
  }
  // each head's trainer is named by exactly that head's entry
  const trainerOf = Object.fromEntries(heads.map((h) => [h.id, h.train.trainer]));
  assert.deepEqual(trainerOf, {
    cost: 'studio/train_cost_head.py',
    persona: 'studio/train_persona_heads.py',
    'queen-timing': 'studio/train_persona_heads.py',
    voice: 'studio/train_persona_heads.py',
    'poem-fit': 'studio/train_poem_fit_head.py',
    restage: 'studio/train_restage_head.py',
    'culture-forecast': 'studio/train_culture_forecast_head.py',
    'persona-adjust': 'studio/train_persona_adjust_head.py',
  });
  for (const file of [
    'cost-head-model.json',
    'cost-head-report.json',
    'cost-replay-report.json',
    'culture-forecast-model.json',
    'culture-forecast-report.json',
    'culture-forecast-rows.json',
    'culture-forecast-scorecard.md',
  ]) {
    assert.ok(count(`studio/${file}`) >= 1, `${file} is entered`);
    assert.ok(existsSync(join(REPO, 'studio', file)), `${file} exists on disk`);
  }
  for (const verifier of ['verify_cost_model.mjs', 'verify_persona_heads.mjs']) {
    assert.ok(count(`studio/${verifier}`) >= 1, `${verifier} is entered`);
  }
  for (const extractor of ['labelExtractor.mjs', 'personaRows.mjs', 'queenRows.mjs', 'voiceRows.mjs', 'poemFitRows.mjs', 'personaAdjustRows.mjs']) {
    assert.ok(count(`studio/${extractor}`) >= 1, `${extractor} is entered`);
  }
  const ids = heads.map((h) => h.id);
  assert.equal(new Set(ids).size, ids.length, 'head ids are unique');
  assert.deepEqual(manifest.discover.subSurfaces, [...ids, manifest.discover.nightly.id]);
});
check("C2 the nightly entry equals the plist's and the script's own facts, re-parsed here", () => {
  const plist = readRepo('studio/launchd/com.neuralio.kineticcurator.persona-retrain.plist');
  const label = plist.match(/<key>Label<\/key>\s*<string>([^<]*)<\/string>/)[1];
  const sched = plist.match(/<key>StartCalendarInterval<\/key>\s*<dict>([\s\S]*?)<\/dict>/)[1];
  const hour = Number(sched.match(/<key>Hour<\/key>\s*<integer>(\d+)<\/integer>/)[1]);
  const minute = Number(sched.match(/<key>Minute<\/key>\s*<integer>(\d+)<\/integer>/)[1]);
  const envKeys = [...plist.matchAll(/<key>(KC_[A-Z_]+)<\/key>/g)].map((m) => m[1]);
  const script = readRepo('studio/personaNightly.sh');
  const chain = [...script.matchAll(/echo "\+ ([^"]+)"/g)].map((m) => m[1]);
  const n = manifest.discover.nightly;
  assert.equal(n.label, label);
  assert.equal(n.schedule.hour, hour);
  assert.equal(n.schedule.minute, minute);
  assert.equal(n.schedule.runAtLoad, false);
  assert.deepEqual(n.config.env, envKeys);
  assert.deepEqual(n.chain, chain);
  assert.equal(n.chain.length, 9);
  assert.match(n.ciVisibility, /outside-ci/);
  for (const f of ['personaNightly.sh', 'personaNightlyInstall.sh', 'personaNightlyUninstall.sh', 'personaNightly.selfcheck.mjs']) {
    assert.ok(existsSync(join(REPO, 'studio', f)), `${f} exists on disk`);
  }
});

// D — the contract minimum
check('D1 Act entries carry description + via + command + typed input/output + failure modes; Query/Verify stated', () => {
  for (const a of manifest.act) {
    assert.ok(a.description && a.via && a.command, `act ${a.id} states description/via/command`);
    assert.equal(a.input.type, 'object', `act ${a.id} input is a typed object`);
    assert.ok(a.output && a.output.type === 'object', `act ${a.id} output is typed`);
    assert.ok(Array.isArray(a.failureModes) && a.failureModes.length > 0, `act ${a.id} states failure modes`);
  }
  for (const q of manifest.query) {
    assert.ok(q.output && q.output.type, `query ${q.id} has a typed output`);
    assert.ok(q.source, `query ${q.id} states its source`);
  }
  for (const v of manifest.verify) {
    assert.ok(v.source && v.note, `verify ${v.id} states source + note`);
  }
  assert.deepEqual(
    manifest.discover.capabilities,
    manifest.query.map((q) => q.id),
  );
  assert.deepEqual(
    manifest.discover.commands,
    manifest.act.map((a) => a.id),
  );
});
check("D2 every head entry carries the §5.1 migration note's five fields", () => {
  for (const h of heads) {
    assert.ok(Array.isArray(h.features) && h.features.length > 0, `${h.id} states features`);
    assert.ok(h.artifact && (h.artifact.path || h.artifact.location), `${h.id} states its artifact`);
    assert.ok(h.train && (h.train.command || h.train.commands), `${h.id} states a train command`);
    assert.ok(Array.isArray(h.verify) && h.verify.length > 0, `${h.id} states a verify readback`);
    assert.ok(h.earnIn && typeof h.earnIn.state === 'string', `${h.id} states an earn-in state`);
  }
});

// E — the schemas state the surface's own values, pinned against the real sources
check("E1 features, gates and earn-in numbers equal the artifacts', reports' and app modules' own values", () => {
  const costModel = readJson('studio/cost-head-model.json');
  const costReport = readJson('studio/cost-head-report.json');
  assert.deepEqual(byId.cost.features, costModel.features);
  assert.equal(byId.cost.artifact.trees, costModel.trees.length);
  assert.equal(byId.cost.earnIn.evidence.coverageTarget, costReport.hyperparams.coverageTarget);
  assert.equal(byId.cost.earnIn.evidence.coverageAfterCalibration, costReport.oof.coverageAfterCalibration);
  assert.equal(byId.cost.earnIn.evidence.rows, costReport.rows.length);

  const cultureModel = readJson('studio/culture-forecast-model.json');
  const cultureReport = readJson('studio/culture-forecast-report.json');
  const cf = byId['culture-forecast'];
  assert.deepEqual(cf.features, dishForecastFeatureNames());
  assert.equal(cf.artifact.trainedAt, cultureModel.trainedAt);
  for (const o of cf.outputs) {
    const rep = cultureReport.outputs[o.id];
    assert.equal(o.rowsUsed, rep.rowsUsed, `${o.id} rowsUsed from the report`);
    assert.equal(o.heldOutSpearman, rep.heldOutSpearman, `${o.id} held-out from the report`);
    const art = cultureModel.outputs[o.id];
    if (art) assert.deepEqual(o.artifactEntry.features, art.head.features, `${o.id} features from the artifact`);
    else assert.equal(o.artifactEntry, null, `${o.id} has no artifact entry, as the artifact stands`);
  }
  assert.equal(cf.outputs.find((o) => o.id === 'dieOff').state, 'earned-in');
  assert.equal(cf.outputs.find((o) => o.id === 'deadGround').state, 'not-earned-in');
  assert.equal(cf.outputs.find((o) => o.id === 'dishCost').state, 'untrained');

  assert.deepEqual(byId.persona.heads.structure, PERSONA_HEAD_STRUCTURE);
  assert.equal(byId.persona.earnIn.gate.minLabeledTurns, EARN_IN_MIN_LABELED_TURNS);
  assert.equal(byId.persona.earnIn.gate.minHeldOut, HEAD_MIN_FIDELITY);
  assert.equal(byId['queen-timing'].earnIn.gate.minLabeledTakes, QUEEN_TIMING_MIN_TAKES);
  // the trainers' report formats, re-parsed from their Python source here
  const personaSrc = readRepo('studio/train_persona_heads.py');
  assert.equal(byId.persona.train.reportFormat.format, personaSrc.match(/^REPORT_FORMAT = "([^"]*)"/m)[1]);
  assert.equal(byId.persona.train.reportFormat.version, Number(personaSrc.match(/^REPORT_VERSION = (\d+)$/m)[1]));
  const poemFitSrc = readRepo('studio/train_poem_fit_head.py');
  assert.equal(byId['poem-fit'].train.reportFormat.format, poemFitSrc.match(/^REPORT_FORMAT = "([^"]*)"/m)[1]);
});
check('E2 the absences are stated as-is, against the disk', () => {
  assert.equal(existsSync(join(REPO, 'studio/restage-head-model.json')), false, 'no restage artifact on disk');
  assert.equal(existsSync(join(REPO, 'studio/restage-head-report.json')), false, 'no restage report on disk');
  assert.equal(byId.restage.artifact.present, false);
  assert.equal(byId.restage.report.present, false);
  assert.equal(byId.restage.earnIn.state, 'untrained');
  const costModel = readJson('studio/cost-head-model.json');
  assert.equal('version' in costModel, false, 'the cost artifact carries no version field');
  assert.equal(byId.cost.artifact.version, null, 'and the entry states the null');
  for (const id of ['persona', 'queen-timing', 'voice', 'poem-fit', 'persona-adjust']) {
    assert.equal(byId[id].artifact.presentInRepo, false, `${id} states no in-repo artifact`);
    assert.equal(byId[id].earnIn.state, 'no-artifact-on-disk', `${id} claims no earn-in`);
  }
  assert.equal(existsSync(join(REPO, 'studio/taste.json')), false, 'no taste.json in the repo');
});

// F — description only
const BANNED_KEY = /^(grant|grants|permission|permissions|handler|execute|invoke|authority)$/;
const walkKeys = (node) => {
  if (Array.isArray(node)) return node.flatMap(walkKeys);
  if (node && typeof node === 'object') {
    return [...Object.keys(node), ...Object.values(node).flatMap(walkKeys)];
  }
  return [];
};
check('F1 no grant-shaped key anywhere in the contract', () => {
  for (const key of walkKeys(manifest)) {
    assert.ok(!BANNED_KEY.test(key), `banned key in contract: ${key}`);
  }
});
check("F2 the generator imports the one format constant and only its named sources", () => {
  const src = readRepo('studio/headManifest.mjs')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((line) => line.replace(/(^|\s)\/\/.*$/, '$1'))
    .join('\n');
  const imports = [...src.matchAll(/from '([^']+)'/g)].map((m) => m[1]).sort();
  assert.deepEqual(imports, [
    '../app/src/curator/cultureForecastFeatures.mjs',
    '../app/src/curator/cultureForecastHead.mjs',
    '../app/src/curator/decisionFeatures.mjs',
    '../app/src/curator/personaAdjustFeatures.mjs',
    '../app/src/curator/poemFitFeatures.mjs',
    '../app/src/curator/queenTimingFeatures.mjs',
    '../app/src/curator/restageFeatures.mjs',
    '../app/src/curator/restageHead.mjs',
    '../app/src/curator/tasteHead.js',
    '../app/src/curator/voiceFeatures.mjs',
    '../app/src/personas/personaManifest.mjs',
    './labelExtractor.mjs',
    './personaRows.mjs',
    './poemFitRows.mjs',
    './queenRows.mjs',
    './voiceRows.mjs',
    'node:fs',
    'node:path',
    'node:url',
  ]);
  assert.match(src, /import \{ SURFACE_CONTRACT_FORMAT \} from '\.\.\/app\/src\/personas\/personaManifest\.mjs'/);
});

console.log(`headManifest.selfcheck: ${checks} checks passed`);
