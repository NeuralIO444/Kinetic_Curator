// agentUi/uiManifest.selfcheck.mjs — #2444 migration step 1: the agent-UI contract manifest + the law pin.
//
// Pins the slice's contract (inventory §1.1 + §0's contract minimum; #2444 spec rulings 3–4,
// 2026-11-29), in the shape #2461 slice 4 set for the persona surface:
//   A  the format is the ONE contract format (kc-surface-contract/1, imported from its
//      definition site — never re-typed) and the surface states its own version, the registry
//      schema it is generated from (kc-agent-ui/1)
//   B  DRIFT: the committed manifest file is byte-identical to a fresh generation from the
//      registry — a registry change without regeneration fails here (#2444 ruling 4)
//   C  coverage: every registry control appears exactly once under Discover, in registry
//      order; panels are the registry's; commands are exactly the controls with a lawful
//      channel; capabilities are exactly the registered read surface; controls without a
//      channel state no Act entry — their registry note (the reason) rides on Discover
//   D  the contract minimum: every Act with the channel restated verbatim + typed input +
//      output + failure modes; every Query with a typed output; Verify readback stated
//   E  the Act input schemas state the registry's own values — option enums, segment stops
//      and ranges equal the entry's, so a schema cannot drift from the registry
//   F  description only (#2444 ruling 3): no grant-shaped data anywhere in the manifest, and
//      the generator reads only the registry (+ the format definition) — it is not a call
//      path into the instrument or the bridge
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SURFACE_CONTRACT_FORMAT } from '../personas/personaManifest.mjs';
import { UI_MANIFEST_FILE, UI_MANIFEST_SURFACE_ID, buildUiManifest, serializeUiManifest } from './uiManifest.mjs';
import { AGENT_UI_SCHEMA, PANELS, UI_CONTROLS } from './uiRegistry.mjs';

let passed = 0;
const ok = (name, fn) => {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
};
console.log('uiManifest.selfcheck');

const HERE = dirname(fileURLToPath(import.meta.url));
const MANIFEST = buildUiManifest();
const byId = new Map(UI_CONTROLS.map((c) => [c.id, c]));
const json = (v) => JSON.parse(JSON.stringify(v));

// ── A · the format ───────────────────────────────────────────────────────────────────
ok('A1 one contract format, the surface states its own version, description only', () => {
  assert.equal(MANIFEST.format, SURFACE_CONTRACT_FORMAT);
  assert.equal(MANIFEST.format, 'kc-surface-contract/1');
  assert.equal(MANIFEST.surface.id, UI_MANIFEST_SURFACE_ID);
  assert.equal(MANIFEST.surface.id, 'agent-ui');
  assert.equal(MANIFEST.surface.version, AGENT_UI_SCHEMA, "the surface's version is its registry schema");
  assert.equal(MANIFEST.surface.registry, AGENT_UI_SCHEMA);
  assert.equal(MANIFEST.surface.descriptionOnly, true);
  assert.match(MANIFEST.surface.effect, /grants nothing/);
  assert.equal(MANIFEST.surface.bridge.hook, 'window.__KC_UI__');
});

// ── B · drift ────────────────────────────────────────────────────────────────────────
ok('B1 the committed manifest is byte-identical to a fresh generation from the registry', () => {
  const committed = readFileSync(join(HERE, '..', UI_MANIFEST_FILE), 'utf8');
  assert.equal(committed, serializeUiManifest(), 'registry drift: regenerate with scripts/writeUiManifest.mjs');
  assert.deepEqual(JSON.parse(committed), MANIFEST, 'the committed file parses to the generated manifest');
});

ok('B2 generation is deterministic: two generations are the same bytes', () => {
  assert.equal(serializeUiManifest(), serializeUiManifest());
});

// ── C · coverage ─────────────────────────────────────────────────────────────────────
ok('C1 Discover states every registry control exactly once, in registry order, panels as registered', () => {
  assert.deepEqual(
    MANIFEST.discover.controls.map((c) => c.id),
    UI_CONTROLS.map((c) => c.id),
    'discover controls are the registry, in registry order',
  );
  assert.deepEqual(
    MANIFEST.discover.subSurfaces.map((p) => p.id),
    PANELS.map((p) => p.id),
    'sub-surfaces are the registered panels',
  );
  for (const p of MANIFEST.discover.subSurfaces) {
    const reg = PANELS.find((x) => x.id === p.id);
    assert.equal(p.label, reg.label, `${p.id}: label as registered`);
    assert.equal(p.where, reg.where, `${p.id}: where as registered`);
    assert.equal(p.controls, UI_CONTROLS.filter((c) => c.panel === p.id).length, `${p.id}: control count`);
  }
  for (const d of MANIFEST.discover.controls) {
    const c = byId.get(d.id);
    assert.equal(d.panel, c.panel, `${d.id}: panel as registered`);
    assert.equal(d.label, c.label, `${d.id}: label as registered`);
    assert.equal(d.kind, c.kind, `${d.id}: kind as registered`);
    assert.equal(d.does, c.does, `${d.id}: does as registered`);
    assert.equal(d.stress, c.stress, `${d.id}: stress as registered`);
    assert.equal(d.source, c.source, `${d.id}: source as registered`);
    assert.equal(d.channelKind, c.channel ? c.channel.kind : null, `${d.id}: channel kind as registered`);
    assert.deepEqual(d.reads ?? null, c.reads ? [...c.reads] : null, `${d.id}: reads as registered`);
    assert.equal(d.note ?? null, c.note ?? null, `${d.id}: note as registered`);
    assert.equal(d.family ?? false, !!c.family, `${d.id}: family as registered`);
  }
});

ok('C2 commands are exactly the controls with a lawful channel; capabilities are the registered read surface', () => {
  const channelled = UI_CONTROLS.filter((c) => c.channel);
  assert.deepEqual(
    MANIFEST.discover.commands,
    channelled.map((c) => c.id),
  );
  assert.deepEqual(
    MANIFEST.act.map((a) => a.id),
    channelled.map((c) => c.id),
    'one act entry per channelled control',
  );
  const readSurface = [...new Set(UI_CONTROLS.flatMap((c) => c.reads ?? []))].sort();
  assert.deepEqual(MANIFEST.discover.capabilities, readSurface, 'capabilities are the union of registered reads');
  const withReads = UI_CONTROLS.filter((c) => c.reads && c.reads.length > 0);
  assert.deepEqual(
    MANIFEST.query.map((q) => q.id),
    [...withReads.map((c) => c.id), 'bridge.state', 'bridge.stage'],
    'one query per control with reads, plus the two bridge reads',
  );
});

ok('C3 controls without a channel state no Act entry — the reason rides on Discover, never silent', () => {
  for (const c of UI_CONTROLS.filter((x) => !x.channel)) {
    assert.ok(!MANIFEST.act.some((a) => a.id === c.id), `${c.id}: no channel, no act entry`);
    const d = MANIFEST.discover.controls.find((x) => x.id === c.id);
    assert.equal(d.channelKind, null, `${c.id}: discover states no channel`);
    assert.ok(d.note && d.note.length > 0, `${c.id}: discover carries the registry note (why no channel)`);
  }
});

// ── D · the contract minimum ─────────────────────────────────────────────────────────
ok('D1 every Act restates its channel verbatim and states typed input + output + failure modes', () => {
  for (const a of MANIFEST.act) {
    const c = byId.get(a.id);
    assert.deepEqual(a.channel, json(c.channel), `${a.id}: channel is the registry's own, restated`);
    assert.equal(a.description, c.does, `${a.id}: description is the registry's does`);
    assert.equal(a.kind, c.kind, `${a.id}: kind as registered`);
    assert.equal(a.panel, c.panel, `${a.id}: panel as registered`);
    assert.equal(a.source, c.source, `${a.id}: source as registered`);
    assert.equal(a.stress, c.stress, `${a.id}: stress as registered`);
    assert.ok(a.input && typeof a.input === 'object', `${a.id}: act states a typed input`);
    assert.ok(a.output && typeof a.output === 'object', `${a.id}: act states a typed output`);
    assert.deepEqual(a.output.required, ['ok', 'id'], `${a.id}: the bridge answer shape`);
    assert.ok(Array.isArray(a.failureModes) && a.failureModes.length > 0, `${a.id}: act states failure modes`);
    assert.deepEqual(a.walk ?? null, c.walk ? json(c.walk) : null, `${a.id}: walk as registered`);
    assert.equal(a.note ?? null, c.note ?? null, `${a.id}: note as registered`);
  }
});

ok('D2 every Query states a typed output covering exactly its registered reads; Verify states the readback', () => {
  for (const q of MANIFEST.query) {
    assert.ok(q.output && typeof q.output === 'object', `${q.id}: query states a typed output`);
    assert.ok(q.source, `${q.id}: query names its source`);
    if (byId.has(q.id)) {
      const c = byId.get(q.id);
      assert.deepEqual(
        Object.keys(q.output.properties),
        [...c.reads],
        `${q.id}: output keys are the control's registered reads`,
      );
      assert.equal(q.source, c.source, `${q.id}: source is the control's component`);
    }
  }
  const state = MANIFEST.query.find((q) => q.id === 'bridge.state');
  assert.deepEqual(
    Object.keys(state.output.properties),
    MANIFEST.discover.capabilities,
    'bridge.state reads back the whole stated read surface',
  );
  assert.ok(MANIFEST.verify.length >= 3, 'verify readback stated');
  for (const v of MANIFEST.verify) {
    assert.deepEqual(Object.keys(v.source).sort(), ['export', 'module'], `${v.id}: verify names a source export`);
    assert.ok(v.note && v.note.length > 0, `${v.id}: verify states what it proves`);
  }
  assert.deepEqual(
    MANIFEST.verify.map((v) => v.id),
    ['act-readback', 'state-readback', 'stage-readback', 'manifest-readback'],
  );
});

// ── E · the schemas state the registry's own values ──────────────────────────────────
ok('E1 act input schemas carry the registry values, not re-typed numbers', () => {
  for (const a of MANIFEST.act) {
    const c = byId.get(a.id);
    const v = a.input.properties.value;
    if (c.stops && c.range) {
      assert.deepEqual(v.anyOf[0].enum, json(c.stops), `${a.id}: segment stops are the entry's`);
      assert.equal(v.anyOf[1].minimum, c.range.min, `${a.id}: exact range min is the entry's`);
      assert.equal(v.anyOf[1].maximum, c.range.max, `${a.id}: exact range max is the entry's`);
    } else if (c.options) {
      assert.deepEqual(v.enum, json(c.options), `${a.id}: option enum is the entry's`);
    } else if (c.range) {
      assert.equal(v.minimum, c.range.min, `${a.id}: range min is the entry's`);
      assert.equal(v.maximum, c.range.max, `${a.id}: range max is the entry's`);
    }
    if (c.family) assert.deepEqual(a.input.required, ['param'], `${a.id}: family act requires the instance key`);
    else assert.deepEqual(a.input.required, [], `${a.id}: no param without a family`);
  }
});

// ── F · description only ─────────────────────────────────────────────────────────────
ok('F1 the manifest grants nothing: no grant-shaped key exists anywhere in it', () => {
  const banned = /^(grant|grants|permission|permissions|handler|execute|invoke|authority)$/;
  const walk = (v, path) => {
    if (Array.isArray(v)) return v.forEach((x, i) => walk(x, `${path}[${i}]`));
    if (v && typeof v === 'object')
      for (const [k, x] of Object.entries(v)) {
        assert.ok(!banned.test(k), `${path}.${k}: a manifest describes; it never grants or wires`);
        walk(x, `${path}.${k}`);
      }
  };
  walk(JSON.parse(serializeUiManifest()), 'manifest');
});

ok('F2 the generator reads only the registry and the format definition — no bridge, no instrument', () => {
  const src = readFileSync(join(HERE, 'uiManifest.mjs'), 'utf8').replace(/\/\/.*$/gm, '');
  const imports = [...src.matchAll(/from\s+'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(imports.sort(), ['../personas/personaManifest.mjs', './uiRegistry.mjs']);
});

console.log(`uiManifest.selfcheck: ${passed} checks passed`);
