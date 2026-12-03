// personaMcpServer.selfcheck.mjs — #2461 slice 5: the standalone MCP bridge over the persona surface.
//
// Pins the slice's contract (program Q1/Q2/Q4/Q5/Q6; Queen-deniability exemption 2026-11-25):
//   A  the wire protocol: JSON-RPC 2.0 over stdio — initialize / ping / tools, notifications
//      unanswered, protocol errors as protocol errors (never as decisions)
//   B  the tool surface: exactly the five tools; the persona enums in their schemas are the
//      manifest's own roster / served sets, derived — a registry change moves them or fails here
//   C  reads serve the one generation (Q1): get_manifest is the generator's output and parses
//      equal to the committed manifest file's generation; unserved tiers read as documented
//   D  acts that pass: each reply verb returns EXACTLY what the persona's own channel validator
//      (mindContract.validateReply) returns for the same reply — the bridge adds nothing
//   E  acts refused, fail-closed: unserved / unknown personas, unregistered verbs, standing
//      verbs (rules, not calls), Act-schema violations, and replies the channel validator drops
//   F  the bridge's reach: its relative imports are only the generator and the channel validator
//      — it reads the registry only through the one generation, and acts only through the gate
//   G  end to end over real stdio: a spawned server answers initialize, a happy act, a refusal,
//      and a parse error, then exits clean on stdin close
import assert from 'node:assert';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleJsonRpc, TOOLS, MCP_SERVER_NAME } from './personaMcpServer.mjs';
import { buildPersonaManifest, serializePersonaManifest } from '../src/personas/personaManifest.mjs';
import { validateReply } from '../src/curator/mindContract.js';

let passed = 0;
const ok = (name, fn) => {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
};
const okAsync = async (name, fn) => {
  await fn();
  passed++;
  console.log(`  ✓ ${name}`);
};
console.log('personaMcpServer.selfcheck');

const HERE = dirname(fileURLToPath(import.meta.url));
const MANIFEST = buildPersonaManifest();
let nextId = 0;
const rpc = (method, params) => handleJsonRpc({ jsonrpc: '2.0', id: ++nextId, method, params });
const call = (name, args) => {
  const res = rpc('tools/call', { name, arguments: args });
  assert.ok(res && res.result, `${name}: a tool result, not a protocol error`);
  return { payload: JSON.parse(res.result.content[0].text), isError: res.result.isError === true };
};
const refused = (name, args, pattern) => {
  const { payload, isError } = call(name, args);
  assert.ok(isError, `${name}: the call is an error result`);
  assert.equal(payload.refused, true, `${name}: the refusal says so`);
  assert.match(payload.reason, pattern, `${name}: the refusal reason names the gate`);
  return payload;
};

// ── A · the wire protocol ────────────────────────────────────────────────────────────
ok('A1 initialize answers with the surface version and tools capability; the protocol version echoes', () => {
  const res = rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {} });
  assert.equal(res.result.protocolVersion, '2025-03-26');
  assert.deepEqual(res.result.capabilities, { tools: {} });
  assert.equal(res.result.serverInfo.name, MCP_SERVER_NAME);
  assert.equal(res.result.serverInfo.version, MANIFEST.surface.version, "the server's version is the surface's own");
  const dflt = rpc('initialize', {});
  assert.equal(dflt.result.protocolVersion, '2025-03-26', 'no requested version -> the bridge default');
});

ok('A2 ping answers; unknown methods are protocol errors; notifications are never answered', () => {
  assert.deepEqual(rpc('ping').result, {});
  const unknown = rpc('resources/list');
  assert.equal(unknown.error.code, -32601);
  assert.equal(handleJsonRpc({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
  assert.equal(handleJsonRpc({ jsonrpc: '2.0', id: 9, method: 42 }).error.code, -32600);
  const batch = handleJsonRpc([
    { jsonrpc: '2.0', id: 1, method: 'ping' },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
  ]);
  assert.equal(batch.length, 1, 'a batch answers its requests and skips its notifications');
});

ok('A3 an unknown tool is a protocol error (-32602), not a tool result', () => {
  const res = rpc('tools/call', { name: 'hack_the_stage', arguments: {} });
  assert.equal(res.error.code, -32602);
  assert.ok(!res.result);
});

// ── B · the tool surface ─────────────────────────────────────────────────────────────
ok('B1 exactly the five tools, each with a description and an object input schema', () => {
  const listed = rpc('tools/list').result.tools;
  assert.deepEqual(
    listed.map((t) => t.name),
    ['list_personas', 'get_manifest', 'get_persona_surface', 'get_verb', 'invoke_verb'],
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(listed)),
    JSON.parse(JSON.stringify(TOOLS)),
    'the export is what is served',
  );
  for (const t of listed) {
    assert.ok(typeof t.description === 'string' && t.description.length > 0, `${t.name}: described`);
    assert.equal(t.inputSchema.type, 'object', `${t.name}: object input schema`);
  }
});

ok('B2 the persona enums are the manifest’s own sets — roster for reads, served trio for acts', () => {
  const byName = Object.fromEntries(TOOLS.map((t) => [t.name, t]));
  assert.deepEqual(
    byName.get_persona_surface.inputSchema.properties.persona.enum,
    MANIFEST.surfaces.map((s) => s.id),
    'reads cover the whole roster, tier-marked',
  );
  for (const tool of ['get_verb', 'invoke_verb'])
    assert.deepEqual(
      byName[tool].inputSchema.properties.persona.enum,
      MANIFEST.surfaces.filter((s) => s.served).map((s) => s.id),
      `${tool}: acts reach the served trio only (Q2)`,
    );
});

// ── C · reads serve the one generation ───────────────────────────────────────────────
ok('C1 get_manifest is the generator’s output — the same generation the committed file carries (Q1)', () => {
  const { payload, isError } = call('get_manifest');
  assert.equal(isError, false);
  assert.deepEqual(payload, JSON.parse(JSON.stringify(MANIFEST)));
  assert.deepEqual(payload, JSON.parse(serializePersonaManifest()), 'file and bridge are one generation');
  assert.equal(payload.format, 'kc-surface-contract/1');
  assert.equal(
    payload.surface.descriptionOnly,
    true,
    'the manifest still grants nothing — the bridge validates acts itself',
  );
});

ok('C2 list_personas states the roster tier-marked, served flags as ruled', () => {
  const { payload } = call('list_personas');
  assert.deepEqual(
    payload.personas.map((p) => [p.id, p.tier, p.served]),
    MANIFEST.surfaces.map((s) => [s.id, s.tier, s.served]),
  );
  assert.deepEqual(
    payload.personas.filter((p) => p.served).map((p) => p.id),
    ['davis', 'lois', 'queen'],
  );
});

ok('C3 an unserved persona reads as documented (empty surface); an unknown one is refused', () => {
  const gov = call('get_persona_surface', { persona: 'governor' });
  assert.equal(gov.isError, false, 'documentation is a lawful read');
  assert.equal(gov.payload.served, false);
  assert.deepEqual(gov.payload.act, []);
  assert.deepEqual(gov.payload.query, []);
  refused('get_persona_surface', { persona: 'nobody' }, /unknown persona/);
  refused('get_persona_surface', {}, /persona is required/);
});

ok('C4 get_verb states invocation honestly; cross-persona and unserved verbs are refused', () => {
  const sway = call('get_verb', { persona: 'queen', verb: 'sway' });
  assert.equal(sway.payload.verb.invocation, 'standing', 'a standing rule is described as one');
  const critique = call('get_verb', { persona: 'lois', verb: 'critique' });
  assert.equal(critique.payload.verb.invocation, 'reply');
  assert.ok(critique.payload.verb.input && critique.payload.verb.output, 'typed schemas stated');
  assert.ok(critique.payload.verb.failureModes.length > 0, 'failure modes stated');
  refused('get_verb', { persona: 'davis', verb: 'critique' }, /no registered verb/);
  refused('get_verb', { persona: 'governor', verb: 'critique' }, /not served in v1/);
});

// ── D · acts that pass ───────────────────────────────────────────────────────────────
ok('D1 each reply verb returns exactly the channel validator’s clean reply — nothing added', () => {
  const cases = [
    ['davis', 'propose-asset', { propose: { assetId: 'moth-1' } }],
    [
      'davis',
      'propose-asset',
      { propose: null, state: { id: 'glowworm', intensity: 0.5, decay: 2 }, line: 'a quiet one' },
    ],
    ['davis', 'route-edit', { propose: null, route: { op: 'add', input: 'beat', target: 'render.glow', depth: 0.5 } }],
    ['davis', 'route-edit', { propose: null, route: { op: 'spectrum', key: 'scale', value: 0.5 } }],
    ['lois', 'critique', { critique: { target: 'layout', delta: 0.2 } }],
    ['lois', 'critique', { critique: null }],
    ['queen', 'mood-reply', { mood: 'lift', lean: { wetness: 0.4 } }],
    ['queen', 'mood-reply', { mood: 'calm' }],
  ];
  for (const [persona, verb, reply] of cases) {
    const { payload, isError } = call('invoke_verb', { persona, verb, reply });
    assert.equal(isError, false, `${persona}/${verb}: the act passes`);
    assert.deepEqual(
      payload.decision,
      validateReply(persona, reply),
      `${persona}/${verb}: the decision is the validator's own`,
    );
    assert.equal(payload.persona, persona);
    assert.equal(payload.verb, verb);
  }
});

ok('D2 an invented face state is flagged as invented — the books stay honest', () => {
  const invented = call('invoke_verb', {
    persona: 'davis',
    verb: 'propose-asset',
    reply: { propose: null, state: { id: 'glowworm', intensity: 0.5, decay: 2 } },
  });
  assert.equal(invented.payload.invented, true);
  const canonical = call('invoke_verb', {
    persona: 'davis',
    verb: 'propose-asset',
    reply: { propose: null, state: 'FLOW' },
  });
  assert.equal(canonical.payload.invented, false);
  assert.deepEqual(canonical.payload.decision.state, { id: 'FLOW', intensity: 1, decay: 0 });
});

// ── E · acts refused, fail-closed ────────────────────────────────────────────────────
ok('E1 unserved and unknown personas cannot act (Q2/Q3)', () => {
  refused('invoke_verb', { persona: 'governor', verb: 'critique', reply: {} }, /not served in v1/);
  refused('invoke_verb', { persona: 'reas', verb: 'critique', reply: {} }, /not served in v1/);
  refused('invoke_verb', { persona: 'curator', verb: 'critique', reply: {} }, /not served in v1/);
  refused('invoke_verb', { persona: 'nobody', verb: 'critique', reply: {} }, /unknown persona/);
  refused('invoke_verb', { verb: 'critique', reply: {} }, /persona is required/);
});

ok('E2 unregistered verbs cannot be invoked — a persona holds only its own verbs', () => {
  refused('invoke_verb', { persona: 'davis', verb: 'critique', reply: { critique: null } }, /no registered verb/);
  refused('invoke_verb', { persona: 'queen', verb: 'propose-asset', reply: { propose: null } }, /no registered verb/);
  refused('invoke_verb', { persona: 'lois', verb: 'set-the-stage-on-fire', reply: {} }, /no registered verb/);
});

ok('E3 standing verbs are rules, not calls — invoking one is refused with its failure modes', () => {
  for (const [persona, verb] of [
    ['lois', 'brake'],
    ['lois', 'judge-deal'],
    ['lois', 'poem-revision-request'],
    ['queen', 'sway'],
  ]) {
    const payload = refused('invoke_verb', { persona, verb, reply: {} }, /standing rule/);
    assert.ok(Array.isArray(payload.failureModes) && payload.failureModes.length > 0, `${verb}: failure modes stated`);
  }
});

ok('E4 the manifest Act schema is a real gate: out-of-contract shapes are refused at it', () => {
  refused(
    'invoke_verb',
    { persona: 'lois', verb: 'critique', reply: { critique: { target: 'layout', delta: 0.3 } } },
    /Act schema/,
  );
  refused('invoke_verb', { persona: 'queen', verb: 'mood-reply', reply: { mood: 'angry' } }, /Act schema/);
  refused(
    'invoke_verb',
    { persona: 'queen', verb: 'mood-reply', reply: { mood: 'lift', lean: { wetness: 1.5 } } },
    /Act schema/,
  );
  refused(
    'invoke_verb',
    { persona: 'davis', verb: 'propose-asset', reply: { propose: { assetId: '' } } },
    /Act schema/,
  );
  refused(
    'invoke_verb',
    { persona: 'davis', verb: 'propose-asset', reply: { propose: null, state: 'NOPE' } },
    /Act schema/,
  );
  refused('invoke_verb', { persona: 'queen', verb: 'mood-reply', reply: {} }, /Act schema/);
});

ok('E5 the channel validator is a real second gate: schema-shaped replies it drops are refused', () => {
  // LOIS's schema marks nothing required, but her validator drops a reply with no critique key.
  refused('invoke_verb', { persona: 'lois', verb: 'critique', reply: { state: 'NOD' } }, /validateReply/);
  // The route schema types depth as a bare number; the route validator bounds it per target.
  refused(
    'invoke_verb',
    {
      persona: 'davis',
      verb: 'route-edit',
      reply: { propose: null, route: { op: 'add', input: 'beat', target: 'render.glow', depth: 99 } },
    },
    /validateReply/,
  );
  // The route schema types input as a bare string; the route validator knows the real inputs.
  refused(
    'invoke_verb',
    {
      persona: 'davis',
      verb: 'route-edit',
      reply: { propose: null, route: { op: 'add', input: 'not-an-input', target: 'render.glow', depth: 0.5 } },
    },
    /validateReply/,
  );
  // A retarget onto itself is schema-shaped and meaningless; the route validator refuses it.
  refused(
    'invoke_verb',
    {
      persona: 'davis',
      verb: 'route-edit',
      reply: { propose: null, route: { op: 'retarget', input: 'beat', from: 'render.glow', to: 'render.glow' } },
    },
    /validateReply/,
  );
});

ok('E6 a missing or non-object reply is refused before any gate', () => {
  refused('invoke_verb', { persona: 'lois', verb: 'critique' }, /must be an object/);
  refused('invoke_verb', { persona: 'lois', verb: 'critique', reply: 'loud' }, /must be an object/);
  refused('invoke_verb', { persona: 'lois', verb: 'critique', reply: [1, 2] }, /must be an object/);
});

// ── F · the bridge's reach ───────────────────────────────────────────────────────────
ok('F1 the bridge reaches the surface only through the generator and the channel validator', () => {
  const src = readFileSync(join(HERE, 'personaMcpServer.mjs'), 'utf8').replace(/\/\/.*$/gm, '');
  const relative = [...src.matchAll(/from\s+'(\.[^']+)'/g)].map((m) => m[1]).sort();
  assert.deepEqual(relative, ['../src/curator/mindContract.js', '../src/personas/personaManifest.mjs']);
});

// ── G · end to end over real stdio ───────────────────────────────────────────────────
await okAsync('G1 a spawned server speaks the protocol on stdio and exits clean when stdin closes', async () => {
  const child = spawn(process.execPath, [join(HERE, 'personaMcpServer.mjs')], { stdio: ['pipe', 'pipe', 'pipe'] });
  const responses = [];
  let buffer = '';
  const done = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('the spawned server did not answer in time')), 15000);
    child.stdout.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      for (const line of buffer.split('\n').slice(0, -1)) {
        if (!line.trim()) continue;
        responses.push(JSON.parse(line));
        if (responses.length === 4) {
          clearTimeout(timer);
          resolve();
        }
      }
      buffer = buffer.split('\n').slice(-1)[0];
    });
    child.on('error', reject);
  });
  child.stdin.write('this is not json\n');
  child.stdin.write(
    `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } })}\n`,
  );
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
  child.stdin.write(
    `${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'invoke_verb', arguments: { persona: 'lois', verb: 'critique', reply: { critique: { target: 'layout', delta: 0.2 } } } } })}\n`,
  );
  child.stdin.write(
    `${JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'invoke_verb', arguments: { persona: 'queen', verb: 'mood-reply', reply: { mood: 'angry' } } } })}\n`,
  );
  await done;
  const byId = (id) => responses.find((r) => r.id === id);
  assert.equal(responses.find((r) => r.id === null).error.code, -32700, 'a garbage line is a parse error');
  assert.equal(byId(1).result.serverInfo.name, MCP_SERVER_NAME);
  assert.deepEqual(JSON.parse(byId(2).result.content[0].text).decision, { critique: { target: 'layout', delta: 0.2 } });
  assert.equal(byId(3).result.isError, true, 'the refusal crosses the wire as a tool error');
  child.stdin.end();
  const code = await new Promise((resolve) => child.on('close', resolve));
  assert.equal(code, 0, 'the server exits clean when stdin closes');
});

console.log(`personaMcpServer.selfcheck: ${passed} checks passed`);
