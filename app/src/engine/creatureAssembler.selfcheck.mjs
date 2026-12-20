// creatureAssembler.selfcheck.mjs — #1849 (slice 1 of #1848): the WetLab assembler, measured against its acceptance.
//
//   1. a creature record assembles from ANY pool shape with H / L marked
//   2. reassembly from the same seed + asset + points is identical (byte for byte); the seed is what varies a deal
//   3. a project with records reloads them intact (serialize → JSON → parse → the store's applyProject)
//   4. zero behaviour change on stage: the dish is identical with and without records, and no stage path reads them
//   5. the Look / Voice references resolve to the real decks; the genome carries all five families, value + source
//   6. the trust boundary refuses a dishonest record whole
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assembleCreature,
  sanitizeCreatureRecord,
  sanitizeCreatureRecords,
  GENE_FAMILIES,
  CREATURE_ASSEMBLY_KIND,
  MAX_CREATURE_RECORDS,
  isLookId,
  isVoiceId,
} from './creatureAssembler.js';
import { ASSETS } from '../data/assets/index.js';
import { autoAttachPoints } from './autoAttach.js';
import { COMPOSITION_PRESETS } from '../data/presets.js';
import { VOICE_DECK } from '../data/voiceDeck.js';
import { serializeProject, parseProject } from '../state/projectDocument.js';
import { useStore } from '../state/store.js';
import { SCENE_KEYS } from '../gl/playback.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const S = () => useStore.getState();
const bytes = (v) => JSON.stringify(v);

/** Mark an asset's points the way an artist would: the first point the head, the next two limbs. */
const marked = (asset) =>
  autoAttachPoints(asset.svg).map((p, i) => ({ ...p, role: i === 0 ? 'H' : i <= 2 ? 'L' : undefined }));

ok('1. every pool shape with H / L marked assembles a record that passes its own door', () => {
  let withHead = 0;
  for (const a of ASSETS) {
    const r = assembleCreature({ assetId: a.id, points: marked(a), seed: 7 });
    assert.ok(r, `${a.id} assembles`);
    assert.equal(r.kind, CREATURE_ASSEMBLY_KIND);
    assert.equal(r.body, a.id, 'the body is the shape');
    assert.deepEqual(
      sanitizeCreatureRecord(JSON.parse(bytes(r))),
      r,
      `${a.id}: the record is exactly what its door keeps`,
    );
    if (r.head) withHead++;
  }
  assert.ok(withHead > ASSETS.length * 0.9, `most shapes carry a head (${withHead}/${ASSETS.length})`);
  // the parts come from the roles: head = H, limbs = L, plain points stay joints
  const pts = [
    { x: 10, y: 10, role: 'L' },
    { x: 50, y: 5, role: 'H' },
    { x: 90, y: 10, role: 'L' },
    { x: 50, y: 95 },
  ];
  const r = assembleCreature({ assetId: ASSETS[0].id, points: pts, seed: 1 });
  assert.deepEqual(r.head, { x: 50, y: 5 });
  assert.deepEqual(r.limbs, [
    { x: 10, y: 10 },
    { x: 90, y: 10 },
  ]);
  assert.deepEqual(r.joints, [{ x: 50, y: 95 }]);
  assert.deepEqual(Object.values(r.drives), [null, null, null, null], 'drive slots are empty — honest');
  // a shape with nothing marked is still a body: no head, no limbs, never a fabricated part
  const bare = assembleCreature({ assetId: ASSETS[0].id, points: [], seed: 1 });
  assert.equal(bare.head, null);
  assert.deepEqual(bare.limbs, []);
  assert.equal(assembleCreature({ assetId: '', points: pts }), null, 'no asset, no record');
});

ok('2. reassembly is byte-identical; the seed (and only the inputs) vary the deal', () => {
  const a = ASSETS[3];
  const one = bytes(assembleCreature({ assetId: a.id, points: marked(a), seed: 1849 }));
  for (let i = 0; i < 5; i++)
    assert.equal(bytes(assembleCreature({ assetId: a.id, points: marked(a), seed: 1849 })), one);
  const deals = new Set();
  for (let seed = 1; seed <= 40; seed++) {
    const r = assembleCreature({ assetId: a.id, points: marked(a), seed });
    deals.add(`${r.look}|${r.voice}`);
  }
  assert.ok(deals.size > 20, `seeds deal varied Look/Voice pairs (${deals.size}/40)`);
  const moved = marked(a).map((p, i) => (i === 0 ? { ...p, x: Math.min(100, p.x + 1) } : p));
  assert.notEqual(
    assembleCreature({ assetId: a.id, points: moved, seed: 1849 }).id,
    JSON.parse(one).id,
    'moving a point is a different creature',
  );
  // a named Look / Voice is kept and sourced to its deck; a bogus one falls back to the deal
  const named = assembleCreature({
    assetId: a.id,
    points: marked(a),
    seed: 2,
    lookId: 'praystation',
    voiceId: 'swarm',
  });
  assert.equal(named.look, 'praystation');
  assert.equal(named.voice, 'swarm');
  assert.equal(named.genome.find((g) => g.id === 'look').source, 'look:praystation');
  const bogus = assembleCreature({ assetId: a.id, points: marked(a), seed: 2, lookId: 'nope', voiceId: 'nope' });
  assert.ok(isLookId(bogus.look) && isVoiceId(bogus.voice));
  assert.equal(bogus.genome.find((g) => g.id === 'voice').source, 'dealt');
});

ok(
  '5. Look / Voice resolve to the real decks; the genome carries FORM / LOOK / VOICE / MATERIAL / DRIVE, value + source',
  () => {
    const lookIds = new Set(COMPOSITION_PRESETS.map((p) => p.id));
    const voiceIds = new Set(VOICE_DECK.map((v) => v.id));
    for (let seed = 0; seed < 60; seed++) {
      const a = ASSETS[seed % ASSETS.length];
      const r = assembleCreature({ assetId: a.id, points: marked(a), seed });
      assert.ok(lookIds.has(r.look), `${r.look} is a real Look`);
      assert.ok(voiceIds.has(r.voice), `${r.voice} is a real Voice`);
      const fams = [...new Set(r.genome.map((g) => g.family))];
      assert.deepEqual(fams, [...GENE_FAMILIES], 'all five families, in canonical order');
      for (const g of r.genome) {
        assert.ok('value' in g && typeof g.source === 'string' && g.source.length > 0, `${g.id} has value + source`);
      }
      assert.equal(r.genome.find((g) => g.id === 'look').value, r.look, 'the LOOK gene is the reference');
      assert.equal(r.genome.find((g) => g.id === 'voice').value, r.voice, 'the VOICE gene is the reference');
    }
  },
);

ok('6. the door refuses a dishonest record whole', () => {
  const good = assembleCreature({ assetId: ASSETS[0].id, points: marked(ASSETS[0]), seed: 9 });
  const bad = (patch) => sanitizeCreatureRecord({ ...JSON.parse(bytes(good)), ...patch });
  assert.equal(bad({ kind: 'kc-creature/1' }), null, 'wrong kind');
  assert.equal(bad({ look: 'not-a-look' }), null, 'a Look that resolves to no deck');
  assert.equal(bad({ voice: 'not-a-voice' }), null, 'a Voice that resolves to no deck');
  // consistent but unresolvable: the field and its gene agree on a Look / Voice no deck has
  for (const id of ['look', 'voice']) {
    const c = JSON.parse(bytes(good));
    c[id] = `ghost-${id}`;
    c.genome.find((g) => g.id === id).value = c[id];
    assert.equal(sanitizeCreatureRecord(c), null, `a consistent ${id} that resolves to no deck`);
  }
  assert.equal(bad({ id: 'creature' }), null, 'malformed id');
  assert.equal(bad({ head: { x: 500, y: 5 } }), null, 'a head off the box');
  assert.equal(bad({ limbs: [{ x: 1, y: 1 }] }), null, 'fields disagreeing with their genes');
  assert.equal(
    bad({ drives: { approval: 99, crowding: null, strain: null, boredom: null } }),
    null,
    'a drive slot out of range',
  );
  const hot = JSON.parse(bytes(good));
  hot.genome.find((x) => x.id === 'approval').value = 99;
  assert.equal(sanitizeCreatureRecord(hot), null, 'a drive gene out of range is refused, never clamped');
  const src = JSON.parse(bytes(good));
  src.genome[0].source = 'from the internet <script>';
  assert.equal(sanitizeCreatureRecord(src), null, 'a source outside the grammar');
  const g = JSON.parse(bytes(good));
  g.genome = g.genome.slice(0, -1);
  assert.equal(sanitizeCreatureRecord(g), null, 'a gene missing');
  const swapped = JSON.parse(bytes(good));
  swapped.genome = [swapped.genome[1], swapped.genome[0], ...swapped.genome.slice(2)];
  assert.equal(sanitizeCreatureRecord(swapped), null, 'genes out of order');
  assert.equal(sanitizeCreatureRecord(null), null);
  assert.deepEqual(sanitizeCreatureRecords('x'), []);
  assert.deepEqual(sanitizeCreatureRecords([good, good, { kind: 'x' }]), [good], 'de-duplicated, junk dropped');
  const many = Array.from({ length: MAX_CREATURE_RECORDS + 5 }, (_, i) =>
    assembleCreature({ assetId: ASSETS[0].id, points: [], seed: i + 1 }),
  );
  assert.equal(sanitizeCreatureRecords(many).length, MAX_CREATURE_RECORDS, 'capped');
});

ok(
  'store: ASSEMBLE banks a record off the project seed; the same assembly twice is one record; remove drops it',
  () => {
    const a = ASSETS[5];
    useStore.setState({ seed: 0x1849, creatureRecords: [] });
    S().assembleCreature(a.id, marked(a));
    assert.equal(S().creatureRecords.length, 1);
    const rec = S().creatureRecords[0];
    assert.deepEqual(rec, assembleCreature({ assetId: a.id, points: marked(a), seed: 0x1849 }));
    const list = S().creatureRecords;
    S().assembleCreature(a.id, marked(a));
    assert.equal(S().creatureRecords, list, 'reassembling the same creature is a no-op');
    useStore.setState({ seed: 0x1850 });
    S().assembleCreature(a.id, marked(a));
    assert.equal(S().creatureRecords.length, 2, 'a new seed is a new deal');
    S().removeCreatureRecord(rec.id);
    assert.equal(S().creatureRecords.length, 1);
    assert.ok(!S().creatureRecords.some((r) => r.id === rec.id));
  },
);

ok('store: the lab is told what the press did; a full bank refuses instead of evicting another creature', () => {
  const a = ASSETS[6];
  useStore.setState({ seed: 11, creatureRecords: [], creatureAssembleNote: null });
  S().assembleCreature(a.id, marked(a));
  assert.equal(S().creatureAssembleNote.status, 'banked');
  S().assembleCreature(a.id, marked(a));
  assert.equal(S().creatureAssembleNote.status, 'already');
  const full = Array.from({ length: MAX_CREATURE_RECORDS }, (_, i) =>
    assembleCreature({ assetId: ASSETS[1].id, points: [], seed: 1000 + i }),
  );
  useStore.setState({ creatureRecords: full, seed: 99 });
  S().assembleCreature(a.id, marked(a));
  assert.equal(S().creatureAssembleNote.status, 'full');
  assert.equal(S().creatureRecords, full, 'nothing evicted');
});

ok('custom (user:) assets assemble and round-trip like library shapes', () => {
  const r = assembleCreature({ assetId: 'user:my-shape', points: [{ x: 50, y: 10, role: 'H' }], seed: 3 });
  assert.equal(r.body, 'user:my-shape');
  assert.deepEqual(sanitizeCreatureRecord(JSON.parse(bytes(r))), r);
});

ok("forward compatibility: a newer build's genes and drives survive this build's load AND its next save", () => {
  const good = assembleCreature({ assetId: ASSETS[0].id, points: marked(ASSETS[0]), seed: 21 });
  const newer = JSON.parse(bytes(good));
  newer.genome.push({ family: 'PATTERN', id: 'tile', value: { kind: 'hex', n: 6 }, source: 'parent:cr-0000beef' });
  newer.genome.push({ family: 'DRIVE', id: 'hunger', value: 1.2, source: 'mut:cr-0000beef~3' });
  newer.drives.hunger = 0.8;
  newer.drives.approval = 1.5;
  const kept = sanitizeCreatureRecord(newer);
  assert.ok(kept, 'the newer record loads');
  assert.deepEqual(kept, newer, 'every addition is kept verbatim');
  const doc = JSON.parse(JSON.stringify(serializeProject({ ...S(), creatureRecords: [newer] })));
  assert.deepEqual(doc.creatureRecords, [newer], 'and survives the next save');
  const bad1 = JSON.parse(bytes(newer));
  bad1.genome.push({ family: 'pattern', id: 'Tile', value: 1, source: 'wild' });
  assert.equal(sanitizeCreatureRecord(bad1), null, 'a malformed addition');
  const bad2 = JSON.parse(bytes(newer));
  bad2.genome.push({ ...bad2.genome[4] });
  assert.equal(sanitizeCreatureRecord(bad2), null, 'a gene is one gene');
  const bad3 = JSON.parse(bytes(good));
  for (let i = 0; i < 80; i++) bad3.genome.push({ family: 'XY', id: `g${i}`, value: i, source: 'wild' });
  assert.equal(sanitizeCreatureRecord(bad3), null, 'capped');
  const fine = JSON.parse(bytes(good));
  fine.joints = fine.joints.map((p) => ({ x: p.x + 0.001, y: p.y }));
  fine.genome.find((g) => g.id === 'joints').value = fine.joints;
  assert.deepEqual(sanitizeCreatureRecord(fine).joints, good.joints, 'snapped back to 2 decimals');
});

ok('hostile documents never throw: 600 mangled records are refused or kept, never crash the loader', () => {
  const base = bytes(assembleCreature({ assetId: ASSETS[0].id, points: marked(ASSETS[0]), seed: 5 }));
  let s = 0x1849;
  const rnd = () => (s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296;
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  const junk = [null, 0, -1, 1e309, 'x', [], {}, true, { x: 1 }, [[1]], 'look:praystation'];
  const fields = ['kind', 'id', 'seed', 'body', 'head', 'look', 'voice', 'drives', 'genome'];
  let refused = 0;
  for (let i = 0; i < 600; i++) {
    const r = JSON.parse(base);
    const mangle = pick([
      () => (r[pick(fields)] = pick(junk)),
      () => (r.genome[Math.floor(rnd() * r.genome.length)] = pick(junk)),
      () => (r.genome[Math.floor(rnd() * r.genome.length)].value = pick(junk)),
      () => (r.drives[pick(Object.keys(r.drives))] = pick(junk)),
    ]);
    mangle();
    let out;
    assert.doesNotThrow(() => (out = sanitizeCreatureRecords([r])));
    if (!out.length) refused++;
  }
  assert.ok(refused > 400, `most mangles are refused (${refused}/600)`);
});

ok('3. a project with records reloads them intact, byte-stable, through the real save and load', () => {
  const recs = [0, 1, 2].map((i) =>
    assembleCreature({ assetId: ASSETS[i].id, points: marked(ASSETS[i]), seed: 100 + i }),
  );
  useStore.setState({ creatureRecords: recs });
  const text = JSON.stringify(serializeProject(S()));
  const parsed = parseProject(JSON.parse(text));
  assert.ok(parsed.ok, parsed.error);
  assert.equal(bytes(parsed.doc.creatureRecords), bytes(recs), 'the document round-trips byte for byte');
  useStore.setState({ creatureRecords: [] });
  S().applyProject(parsed.doc);
  assert.equal(bytes(S().creatureRecords), bytes(recs), 'the store holds them again after a load');
  // a second save is the same bytes (stable), and a project without records writes no field (exports as before)
  assert.equal(JSON.stringify(serializeProject(S())), text);
  useStore.setState({ creatureRecords: [] });
  assert.ok(!('creatureRecords' in serializeProject(S())), 'no records, no field');
  S().applyProject(parseProject(JSON.parse(JSON.stringify(serializeProject(S())))).doc);
  assert.deepEqual(S().creatureRecords, [], 'a doc without records loads none');
});

ok('4. zero behaviour change on stage: assembling moves only the record bank, and no stage path reads it', () => {
  // the store: an ASSEMBLE press changes the record bank and its note, and nothing else in the store
  const a = ASSETS[2];
  useStore.setState({ creatureRecords: [], creatureAssembleNote: null });
  const snapshot = () => {
    const o = {};
    for (const [k, v] of Object.entries(S())) if (typeof v !== 'function') o[k] = bytes(v);
    return o;
  };
  const before = snapshot();
  S().assembleCreature(a.id, marked(a));
  const after = snapshot();
  const moved = Object.keys(after).filter((k) => after[k] !== before[k]);
  // #1850 re-pin (cause: Matt's ruling 2026-11-02 — an assembled creature joins the asset pool as a tile): an ASSEMBLE
  // press now also adds that tile to the overlay (customAssets). Still nothing else moves — no layout, no pool switch,
  // no seed: the tile reaches the stage only when the artist turns it on (creatureInjection.selfcheck.mjs).
  assert.deepEqual(
    moved.sort(),
    ['creatureAssembleNote', 'creatureRecords', 'customAssets'],
    `assemble moved: ${moved.join(', ')}`,
  );
  assert.ok(!SCENE_KEYS.includes('creatureRecords'), 'takes do not carry records (nothing on stage reads them)');
  // the only readers are the assembler, the store, the project file and the wet lab
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const allowed = new Set([
    'engine/creatureAssembler.js',
    'engine/creatureAssembler.selfcheck.mjs',
    'state/slices/globalSlice.js',
    // #2322: the scene half of the project load moved out of globalSlice into state/sceneApply.js (applyProject and
    // applyScene both call it); it sanitizes the doc's creatureRecords exactly as the load always has — a backstage
    // door, not a stage reader (the stage still reaches every creature through its pool TILE alone)
    'state/sceneApply.js',
    // #2324: the recipe's scene-block key list names `creatureRecords` (a literal list of document keys that a link
    // carries; it reads no record), and the v3 recipe suite assembles one real creature to dress a scene with
    // (a test, not a stage reader)
    'state/recipeSceneKeys.js',
    'state/recipeUrls.v3.selfcheck.mjs',
    'state/projectDocument.js',
    'state/projectWatch.mjs',
    'panels/WetLab.jsx',
    'panels/wetLabLogic.mjs', // #1946 — the wet lab's own logic: the shape card, breed filters and part preview
    'panels/wetLab.selfcheck.mjs',
    // #1850: the deal filter imports only the tile-id test (keeps creature tiles undealt) — it never reads a record;
    // the stage reaches a creature through its pool TILE, never through creatureRecords
    'state/rollPool.mjs',
    'engine/creatureInjection.selfcheck.mjs',
    // #1850: the one-file bundle carries the records with their tiles — persistence, like projectDocument, not stage
    'hooks/useProjectPayload.js',
    'panels/pipeline/DataExportRow.jsx',
    // #1851: the rig suite assembles through the store (redraw on re-assembly) — a test, not a stage reader; the stage
    // poses a creature through its pool TILE's rig, never through creatureRecords
    'engine/creatureRig.selfcheck.mjs',
    'engine/creatureRole.selfcheck.mjs', // #1945 — builds a real creature to test Davis's role deal
    // #1852: breeding reads records to make records (the wet lab's backstage work) — no stage path reads either
    'engine/creatureBreed.js',
    'engine/creatureBreed.selfcheck.mjs',
    // #1947: the kin suite banks and breeds through the store (a test, not a stage reader)
    'engine/creatureKin.selfcheck.mjs',
    // #1949: the mood suite assembles a creature to pose (a test, not a stage reader)
    'engine/creatureMoods.selfcheck.mjs',
    // #1870: the Genome Timeline — the wet lab's backstage genome surface (model, component, suite): it reads a
    // record to show its genes and writes hand edits back through the one door; the stage never sees it
    'components/genomeTimeline.model.mjs',
    'components/GenomeTimeline.jsx',
    'components/genomeTimeline.selfcheck.mjs',
    // #2030: the Lineage Tree — the wet lab's backstage ancestry surface (model, component, suite): it reads a
    // record's retained ancestry to walk its family; the stage never sees it
    'components/lineageTree.model.mjs',
    'components/LineageTree.jsx',
    'components/lineageTree.selfcheck.mjs',
    // #2500: the Lineage Tree's third-parent pin — a test of the tree's model against the breeder, not a stage reader
    'components/lineageThirdParent.selfcheck.mjs',
    // #1871: the Strand Bank — the wet lab's assembler posture (model + suite): the catalogue of named strands
    // and the warnings a combination carries; assembly still writes through the engine and the one door
    'components/strandBank.model.mjs',
    'components/strandBank.selfcheck.mjs',
    // #1872: Simulate / Cultivate — the wet lab's dry-run surface (model, panel, miniature, suite): it reads a
    // record to play its sketch and derive its cost / integrity reads, and writes the cultivation note back
    // through the one door; the stage never sees it (the miniature renders contract instances in the panel)
    'components/cultivate.model.mjs',
    'components/CreatureCultivate.jsx',
    'components/CreatureMiniature.jsx',
    'components/cultivate.selfcheck.mjs',
    // issue 2342 — TEST DRIVE T1 assembles a creature to drive its gaits in the WetLab preview (a test, not a stage reader)
    'components/testDrive.selfcheck.mjs',
    // issue 2343 — TEST DRIVE T2 assembles a creature to drive its moods (a test, not a stage reader)
    'components/testDriveMood.selfcheck.mjs',
    // issue 2344 — TEST DRIVE T3 assembles a trio to breed its baby preview (a test, not a stage reader)
    'components/testDriveBaby.selfcheck.mjs',
    // #2008: the Riso field Look suite assembles creatures to prove the picker-only Look stays off the
    // assembler's dice (a test, not a stage reader)
    'gl/risoFieldLook.selfcheck.mjs',
    // #2119: the P7 step-1 pin suite builds tiles through the assembler's own door to prove a part takes
    // its asset kineme and region kinemes (a test, not a stage reader — it reads contract output only)
    'gl/figurePartKineme.selfcheck.mjs',
    // #2831: the figure-spin suite builds tiles through the assembler's own door to prove a spinning figure turns
    // as one (a test, not a stage reader — it reads contract output only)
    'gl/figureSpin.selfcheck.mjs',
    // #2905: the reduced-motion spin suite builds a tile through the assembler's door to prove a figure slows with
    // the plain marks (a test, not a stage reader — it reads contract output only)
    'gl/reducedMotionSpin.selfcheck.mjs',
    // WEAVE DO3 (#2897): the shared-FLOOR suite builds a figure tile through the assembler's door to prove its ground
    // paints under the layer's marks (a test, not a stage reader — it reads contract output only)
    'gl/drawLawFloor.selfcheck.mjs',
    // #2119: the P7 step-3.2 mobile suite bakes its fixture through mobileTile, the tile bake beside
    // creatureTile (a test, not a stage reader — the stage reaches a mobile through its pool TILE's rig)
    'engine/mobileFigure.selfcheck.mjs',
    // #2119: the P7 step-3.3 re-pipe pin suite bakes its golden fixtures through creatureTile, the
    // assembler's own door (a test, not a stage reader — it reads expansion and contract output only)
    'gl/creatureRepipe.selfcheck.mjs',
    // #2037: KINETIC births — the deal's backstage breeding read, the #1852 posture one level up: the
    // population read (curator/birthLive.mjs) and the store's press site (state/slices/layoutSlice.js)
    // read the bank to breed from it, and the pure core (engine/kineticBirths.mjs) works on records
    // handed to it — the stage still reaches every creature, born or banked, through its pool TILE
    // alone (the resolver pool merge carries tiles, never records), and the suite is a test
    'curator/birthLive.mjs',
    'engine/kineticBirths.mjs',
    'engine/kineticBirths.selfcheck.mjs',
    'state/slices/layoutSlice.js',
    // #2232: the WetLab's deal adapter (KIN and CUR) — a backstage reader like the births core: it deals,
    // breeds and reads creature records for the lab's hand and hands them to the host, which banks them
    // through bankCreature; the stage reaches every banked creature through its pool TILE alone, as before
    'deal/creatureAdapter.mjs',
    'deal/creatureAdapter.selfcheck.mjs',
    // #2232: the lab's KIN strip (panels/WetLabDealStrip.jsx) reads the bank to deal and to breed from it, and
    // taps bank through the store's one door; its suite is a test. The stage still reaches every banked
    // creature through its pool TILE alone.
    'panels/WetLabDealStrip.jsx',
    'panels/wetLabDeal.selfcheck.mjs',
    // #2339: PAINT's material-gene suite — a test of the assembler and breeder, not a stage reader
    'engine/creatureMaterial.selfcheck.mjs',
    // #2340: PAINT's drawing suite — a test of the tile bake, not a stage reader
    'engine/creaturePaint.selfcheck.mjs',
    // #2341: PAINT's genome-card suite — a test of the hand-edit door, not a stage reader
    'components/genomeMaterial.selfcheck.mjs',
    // #2488: the CULTIVATE-press suite — a test: it banks and breeds through the store's own actions and
    // reads the bank back to prove the chip press wrote the note; not a stage reader
    'components/cultivatePress.selfcheck.mjs',
    // #2544: the stage deal — the stage's own KINETIC presses now deal creatures (Matt's ruling,
    // 2026-11-26: they join the roll): the pure core reads the bank to know who already stands and
    // builds each dealt creature's tile the bank's way (creatureTile over skeletonFounder); dealt
    // creatures stand as stage births, and the stage still reaches every creature, dealt, born or
    // banked, through its pool TILE alone. Its suite is a test.
    'state/stageKineticDeal.mjs',
    'state/stageKineticDeal.selfcheck.mjs',
    // #2551: the K-deal ordering suite — a test: it deals through the stage deal's own core and reads
    // the standing births back to prove the ordering head's order and stamps; not a stage reader
    'curator/kDealOrder.selfcheck.mjs',
    // #2568 slice 5: the birth-beat channel suite — a test: it assembles one fixture creature through
    // the assembler to stand its tile in a resolver session and pin the fold's replay law; not a
    // stage reader (the stage reaches the creature through its pool tile alone, as before)
    'gl/figureBirths.selfcheck.mjs',
    // #2569: the restage-head suite — a test: it deals through the stage deal's own core to prove
    // the closed gate leaves the deal byte-identical; not a stage reader
    'curator/restageHead.selfcheck.mjs',
    // #2362 slice B: the cut-rank suite — a test: it seeds an empty creature bank in its fixture
    // state reset and never reads or banks a record; not a stage reader
    'state/cutRank.selfcheck.mjs',
  ]);
  const hits = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir)) {
      const p = join(dir, e);
      if (statSync(p).isDirectory()) {
        walk(p);
        continue;
      }
      if (!/\.(js|mjs|jsx)$/.test(e)) continue;
      const rel = relative(root, p);
      if (allowed.has(rel)) continue;
      if (/creatureRecords|creatureAssembler/.test(readFileSync(p, 'utf8'))) hits.push(rel);
    }
  };
  walk(root);
  assert.deepEqual(hits, [], `stage-side readers of creature records: ${hits.join(', ')}`);
});

console.log(`creatureAssembler.selfcheck: ${n} checks passed`);
