// node src/data/assets/assets-redrawn.selfcheck.mjs
// The redraws (asset library plan, step 7): each stands beside the mark it replaces, takes its seat in every deal, and nothing
// saved before them changes.
import assert from 'node:assert/strict';
import { ASSETS, ASSETS_AUTHORED, ASSETS_CONSTRUCTS } from './index.js';
import { ASSETS_REDRAWN, REDRAWN, RETIRED_IDS } from './assets-redrawn.js';
import { NEVER_DEALT, dealableRecords } from '../../state/rollPool.mjs';
import { CHAPTERS, CHAPTER_UNDEALT, chapterDeck } from '../chapters.js';
import { COMPOSITION_PRESETS } from '../presets.js';
import { VOICE_DECK } from '../voiceDeck.js';
import { poolDescriptors } from '../../panels/assetPoolLogic.mjs';
import { birthPopulation } from '../../curator/birthLive.mjs';
import { isGrowMark } from '../growMarks.mjs';
import { renderSvg } from '../../../../studio/render.mjs';
import { parseProject } from '../../state/projectDocument.js';

const byId = new Map(ASSETS.map((a) => [a.id, a]));
let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  ✓ ${name}`);
};

ok('every redraw answers for a mark that is still in the catalogue, on the same terms', () => {
  assert.equal(ASSETS_REDRAWN.length, 47);
  assert.equal(RETIRED_IDS.length, 44);
  for (const [old, id] of Object.entries(REDRAWN)) {
    const [a, b] = [byId.get(old), byId.get(id)];
    for (const k of ['category', 'weight', 'density', 'scale', 'rotate']) assert.deepEqual(b[k], a[k], `${id}: ${k}`);
    assert.notEqual(b.svg, a.svg);
    assert.equal(
      ASSETS.indexOf(b),
      ASSETS.indexOf(a) + 1,
      `${id}: right behind the old one, so the deals keep their order`,
    );
  }
  for (const a of ASSETS_REDRAWN) {
    assert.ok(byId.get(a.id).regions?.length, `${a.id}: has its parts`);
    assert.ok(!/NaN|undefined|<text/.test(a.svg));
  }
});

ok('the old one is dealt and shown nowhere, the new one everywhere', () => {
  const dealt = new Set(dealableRecords(ASSETS).map((r) => r.id));
  const shown = new Set(poolDescriptors(ASSETS).map((r) => r.id));
  const named = JSON.stringify([COMPOSITION_PRESETS, VOICE_DECK, CHAPTERS, CHAPTERS.map((c) => chapterDeck(c))]);
  for (const id of RETIRED_IDS) {
    assert.ok(NEVER_DEALT.includes(id) && CHAPTER_UNDEALT.includes(id));
    assert.ok(!dealt.has(id) && !shown.has(id) && !named.includes(`"${id}"`), id);
  }
  for (const a of ASSETS_REDRAWN) assert.ok(dealt.has(a.id) && shown.has(a.id), a.id);
});

ok('nothing built from the old drawings moves: the constructs, and a project that shows the whole library', () => {
  assert.ok(!ASSETS_AUTHORED.some((a) => ASSETS_REDRAWN.includes(a)));
  for (const c of ASSETS_CONSTRUCTS) assert.ok(!ASSETS_REDRAWN.some((a) => c.svg.includes(a.svg)));
  const page = (enabledAssets) => {
    const doc = parseProject({
      version: 1,
      seed: 1305,
      paletteId: 'praystation',
      enabledAssets,
      layoutParams: { count: 36, mode: 'fibonacci', lifeDrift: 0 },
    });
    assert.ok(doc.ok);
    return renderSvg(doc.doc, { time: 0 });
  };
  const line = (id) => byId.get(id).svg.match(/ d="([^"]+)"/)[1];
  assert.ok(page({ mrk_beast_01_r: true }).includes(line('mrk_beast_01_r')), 'named: placed');
  const old = page({ mrk_beast_01: true });
  assert.ok(
    old.includes(line('mrk_beast_01')) && !old.includes(line('mrk_beast_01_r')),
    'the old name: the old drawing',
  );
  const all = page('all');
  assert.ok(!ASSETS_REDRAWN.some((a) => all.includes(a.svg)));
});

ok('a project from before them still grows its births from the marks it has on', () => {
  const state = {
    layoutParams: { composition: 'x' },
    kineticVoiceId: 'hype',
    enabledAssets: { line_spiral_01: true, org_petal_01: true },
  };
  assert.deepEqual(
    birthPopulation(state).sources.map((s) => s.key),
    ['as:line_spiral_01', 'as:org_petal_01'],
  );
});

ok('all but the four plain shapes that only sit there draw themselves', () => {
  const still = ASSETS_REDRAWN.map((a) => a.id).filter((id) => !isGrowMark(id, 5));
  assert.deepEqual(still, ['geo_star6_01_r', 'geo_star5_01_r', 'geo_halfcircle_01_r', 'geo_quartercircle_01_r']);
});

console.log(`assets-redrawn.selfcheck: ${n} checks passed`);
