// personaManifest.selfcheck.mjs — #2461 slice 4: the persona-surface manifest + the contract law pin.
//
// Pins the slice's contract (program Q1/Q3/Q6; #2444 spec rulings 3–4, 2026-11-29):
//   A  the format is the ONE contract format (kc-surface-contract/1) and the surface states its
//      own version — the registry schema it is generated from
//   B  DRIFT: the committed manifest file is byte-identical to a fresh generation from the
//      registry — a registry change without regeneration fails here (#2444 ruling 4)
//   C  coverage: every roster persona appears exactly once, tier-marked; tiers as ruled (Q3)
//   D  the contract minimum on every served surface: Discover / Query / Act / Verify, every Act
//      with typed input + output + failure modes, every Query with a typed output
//   E  the Act schemas state the code's own bounds — enums and caps equal the registry limits
//      (which import the enforcing modules' constants), so a schema cannot drift from the code
//   F  description only (#2444 ruling 3): no grant-shaped data anywhere in the manifest, the
//      unserved tiers state empty query/act lists, and the generator reads only the registries
//   G  the head-consumption registry is stated per persona, exactly as registered (Q6)
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SURFACE_CONTRACT_FORMAT,
  PERSONA_MANIFEST_FILE,
  buildPersonaManifest,
  serializePersonaManifest,
} from './personaManifest.mjs';
import {
  PERSONA_SURFACE,
  PERSONA_SURFACE_SCHEMA,
  HEAD_CONSUMPTION_SCHEMA,
  HEAD_EARN_IN,
  SURFACE_TIERS,
  SURFACE_ROSTER,
  SURFACE_ROSTER_PROBLEMS,
  headConsumptionFor,
} from './surfaceRegistry.mjs';
import { getPersona } from './registry.mjs';

let passed = 0;
const ok = (name, fn) => {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
};
console.log('personaManifest.selfcheck');

const HERE = dirname(fileURLToPath(import.meta.url));
const MANIFEST = buildPersonaManifest();
const byId = (id) => MANIFEST.surfaces.find((s) => s.id === id);

// ── A · the format ───────────────────────────────────────────────────────────────────
ok('A1 one contract format, the surface states its own version, description only', () => {
  assert.equal(MANIFEST.format, SURFACE_CONTRACT_FORMAT);
  assert.equal(MANIFEST.format, 'kc-surface-contract/1');
  assert.equal(MANIFEST.surface.id, 'persona-surface');
  assert.equal(MANIFEST.surface.version, PERSONA_SURFACE_SCHEMA, "the surface's version is its registry schema");
  assert.equal(MANIFEST.surface.headRegistry, HEAD_CONSUMPTION_SCHEMA);
  assert.equal(MANIFEST.surface.descriptionOnly, true);
  assert.match(MANIFEST.surface.effect, /grants nothing/);
});

// ── B · drift ────────────────────────────────────────────────────────────────────────
ok('B1 the committed manifest is byte-identical to a fresh generation from the registry', () => {
  const committed = readFileSync(join(HERE, '..', PERSONA_MANIFEST_FILE), 'utf8');
  assert.equal(committed, serializePersonaManifest(), 'registry drift: regenerate with scripts/writePersonaManifest.mjs');
  assert.deepEqual(JSON.parse(committed), MANIFEST, 'the committed file parses to the generated manifest');
});

ok('B2 generation is deterministic: two generations are the same bytes', () => {
  assert.equal(serializePersonaManifest(), serializePersonaManifest());
});

// ── C · coverage ─────────────────────────────────────────────────────────────────────
ok('C1 every roster persona appears exactly once, tier-marked (Q3)', () => {
  assert.deepEqual([...SURFACE_ROSTER_PROBLEMS], [], 'the roster itself validates clean');
  assert.deepEqual(
    MANIFEST.surfaces.map((s) => s.id),
    SURFACE_ROSTER.map((r) => r.id),
    'manifest surfaces are the roster, in roster order',
  );
  for (const s of MANIFEST.surfaces) {
    const r = SURFACE_ROSTER.find((x) => x.id === s.id);
    assert.equal(s.tier, r.tier, `${s.id}: tier-marked as rostered`);
    assert.equal(s.served, r.served, `${s.id}: served flag as rostered`);
  }
  assert.deepEqual(
    MANIFEST.tiers.map((t) => [t.tier, t.served]),
    SURFACE_TIERS.map((t) => [t.tier, t.served]),
  );
  for (const t of MANIFEST.tiers)
    assert.deepEqual(
      t.personas,
      SURFACE_ROSTER.filter((r) => r.tier === t.tier).map((r) => r.id),
    );
});

ok('C2 Tier 2 identities are their kc-persona/1 records; Tier 3 holds no record (documented only)', () => {
  for (const id of ['governor', 'taste', 'reas']) {
    const s = byId(id);
    assert.equal(s.kind, getPersona(id).kind, `${id}: kind is its record's`);
    assert.equal(s.callsign, getPersona(id).identity.callsign, `${id}: callsign is its record's`);
    assert.equal(s.record, 'kc-persona/1');
    assert.equal(s.documented, true);
  }
  for (const id of ['curator', 'kinetic']) {
    const s = byId(id);
    assert.equal(s.kind, null, `${id}: no record exists to take a kind from — none is invented`);
    assert.equal(s.callsign, null);
    assert.equal(s.record, null);
    assert.equal(s.documented, true);
  }
});

// ── D · the contract minimum ─────────────────────────────────────────────────────────
ok('D1 every served surface states Discover / Query / Act / Verify in full', () => {
  for (const e of PERSONA_SURFACE) {
    const s = byId(e.id);
    assert.deepEqual(s.discover.capabilities, e.reads.map((r) => r.id), `${e.id}: capabilities are its reads`);
    assert.deepEqual(s.discover.commands, e.verbs.map((v) => v.id), `${e.id}: commands are its verbs`);
    assert.deepEqual(s.discover.channels.map((c) => c.name), e.channels.map((c) => c.name), `${e.id}: channels`);
    assert.ok(s.discover.subSurfaces.some((x) => x.id === 'heads'), `${e.id}: heads stated as a sub-surface`);
    assert.deepEqual(s.query.map((q) => q.id), e.reads.map((r) => r.id), `${e.id}: one query per read`);
    assert.deepEqual(s.act.map((a) => a.id), e.verbs.map((v) => v.id), `${e.id}: one act per verb`);
    for (const q of s.query) {
      assert.ok(q.output && typeof q.output === 'object', `${e.id}/${q.id}: query states a typed output`);
      assert.deepEqual(q.source, { module: q.source.module, export: q.source.export });
    }
    for (const a of s.act) {
      assert.ok(a.input && typeof a.input === 'object', `${e.id}/${a.id}: act states a typed input`);
      assert.ok(a.output && typeof a.output === 'object', `${e.id}/${a.id}: act states a typed output`);
      assert.ok(Array.isArray(a.failureModes) && a.failureModes.length > 0, `${e.id}/${a.id}: act states failure modes`);
      assert.ok(['reply', 'standing'].includes(a.invocation), `${e.id}/${a.id}: invocation is honest`);
    }
    assert.ok(s.verify.length >= 2, `${e.id}: verify readback stated`);
    assert.deepEqual(s.limits, JSON.parse(JSON.stringify(e.limits)), `${e.id}: limits are the registry's own`);
  }
});

// ── E · the schemas state the code's own bounds ──────────────────────────────────────
ok('E1 reply-verb schemas carry the registry limits, not re-typed numbers', () => {
  const davis = byId('davis');
  const route = davis.act.find((a) => a.id === 'route-edit');
  assert.deepEqual(route.input.properties.route.properties.op.enum, [...davis.limits.routeOps]);
  assert.deepEqual(route.input.properties.route.properties.key.enum, [...davis.limits.spectrumParams]);
  const propose = davis.act.find((a) => a.id === 'propose-asset');
  assert.deepEqual(propose.input.properties.state.oneOf[0].enum, [...davis.limits.canonicalStates]);
  assert.equal(propose.input.properties.line.maxLength, davis.limits.maxLine);
  assert.equal(propose.input.properties.state.oneOf[1].properties.decay.maximum, davis.limits.maxDecayBars);
  const lois = byId('lois');
  const critique = lois.act.find((a) => a.id === 'critique');
  assert.equal(critique.input.properties.critique.oneOf[1].properties.delta.maximum, lois.limits.critiqueDeltaMax);
  assert.equal(critique.input.properties.critique.oneOf[1].properties.delta.minimum, -lois.limits.critiqueDeltaMax);
  const queen = byId('queen');
  const mood = queen.act.find((a) => a.id === 'mood-reply');
  assert.deepEqual(mood.input.properties.mood.enum, [...queen.limits.moods]);
  assert.deepEqual(Object.keys(mood.input.properties.lean.properties), [...queen.limits.leanKeys]);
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
  walk(JSON.parse(serializePersonaManifest()), 'manifest');
});

ok('F2 unserved tiers state empty surfaces — documented, with nothing invented', () => {
  for (const s of MANIFEST.surfaces.filter((x) => !x.served)) {
    assert.deepEqual(s.query, [], `${s.id}: no queries claimed`);
    assert.deepEqual(s.act, [], `${s.id}: no commands claimed`);
    assert.deepEqual(s.discover.capabilities, []);
    assert.deepEqual(s.discover.commands, []);
    assert.deepEqual(s.heads, [], `${s.id}: no head consumption registered in v1 (Q6)`);
  }
});

ok('F3 the generator reads only the registries — it is not a call path into the instrument', () => {
  const src = readFileSync(join(HERE, 'personaManifest.mjs'), 'utf8').replace(/\/\/.*$/gm, '');
  const imports = [...src.matchAll(/from\s+'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(imports.sort(), ['./registry.mjs', './surfaceRegistry.mjs']);
});

// ── G · head consumption (Q6) ────────────────────────────────────────────────────────
ok('G1 head consumption is stated per persona, exactly as registered; the earn-in law is stated once', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(MANIFEST.earnIn)), JSON.parse(JSON.stringify(HEAD_EARN_IN)));
  for (const e of PERSONA_SURFACE) {
    const registered = headConsumptionFor(e.id);
    assert.deepEqual(
      byId(e.id).heads.map((h) => `${h.head}:${h.kind}`),
      registered.map((h) => `${h.head}:${h.kind}`),
      `${e.id}: heads as registered`,
    );
    for (const h of byId(e.id).heads) {
      const reg = registered.find((x) => x.head === h.head && x.kind === h.kind);
      assert.deepEqual(h.consumer, { module: reg.consumer.module, export: reg.consumer.export });
      assert.deepEqual(h.via, { module: reg.consumer.via.module, export: reg.consumer.via.export });
    }
  }
});

console.log(`personaManifest.selfcheck: ${passed} checks passed`);
