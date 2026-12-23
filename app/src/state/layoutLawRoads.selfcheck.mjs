// layoutLawRoads.selfcheck.mjs — #2924: a scene kept before the layout law comes back as it was, on every road that lands one, and the
// law reaches the kernel. STAMP_KEYS are the keys whose absence means "as it always was".
import assert from 'node:assert/strict';
import { useStore } from './store.js';
import { DEFAULT_LAYOUT_PARAMS, LAYOUT_LAW, PARAM_SPEC, STAMP_KEYS, TOTEM_SENSES } from '../data/layout-modes.js';
import { PHYLLO_FORMS } from '../engine/phylloDrift.mjs';
import { mixVoiceState } from '../data/voices.js';
import { buildPlacements } from '../engine/buildPlacements.js';
import { ASSETS } from '../data/assets/index.js';
import { PALETTES } from '../data/palettes.js';

const S = () => useStore.getState();
let checks = 0;
const ok = (m) => {
  checks++;
  console.log(`  ok ${m}`);
};
const stampOf = (k) =>
  k === 'fillShape'
    ? 'user:mark'
    : k === 'layoutLaw'
      ? LAYOUT_LAW
      : k === 'phylloForm'
        ? PHYLLO_FORMS.at(-1)
        : k === 'totemSense'
          ? TOTEM_SENSES.at(-1)
          : k === 'layoutBefore'
            ? { count: 90 } // #3022: stands only while TOTEM is up
            : PARAM_SPEC[k].max;
const stamps = Object.fromEntries(STAMP_KEYS.map((k) => [k, stampOf(k)]));
const held = (p) => STAMP_KEYS.filter((k) => p[k] !== undefined);
const stand = () => useStore.setState({ layoutParams: { ...DEFAULT_LAYOUT_PARAMS, mode: 'totem', ...stamps } });
const keep = (extra = {}) => ({
  id: 'k',
  seed: 5,
  config: { palette: { id: 'bone' }, layout: { ...DEFAULT_LAYOUT_PARAMS, mode: 'dla', count: 123, ...extra } },
});

for (const road of ['recallFavorite', 'morphToFavorite']) {
  stand();
  S()[road](keep());
  assert.equal(S().layoutParams.mode, 'dla');
  assert.deepEqual(held(S().layoutParams), [], `${road} brings an old keep back without a stamp`);
  stand();
  S()[road](keep({ ...stamps, mode: 'totem' }));
  assert.deepEqual(held(S().layoutParams), STAMP_KEYS, `${road} keeps the stamps of a new keep`);
}
// a keep that holds nothing to glide takes the other branch of the morph
stand();
S().morphToFavorite({ id: 'k', seed: 5, config: { palette: { id: 'bone' }, layout: { mode: 'dla' } } });
assert.deepEqual(held(S().layoutParams), []);
ok('an old favorite comes back unstamped by recall and by morph; a new one keeps its stamps');

const old = { params: { ...DEFAULT_LAYOUT_PARAMS, mode: 'dla' } };
const now = { params: { ...DEFAULT_LAYOUT_PARAMS, mode: 'totem', ...stamps } };
assert.deepEqual(held(mixVoiceState(now, old, 0).params), STAMP_KEYS);
for (const t of [0.01, 0.5, 1]) {
  assert.deepEqual(held(mixVoiceState(now, old, t).params), [], `mixing into an old scene, ${t}`);
  assert.equal(mixVoiceState(old, now, t).params.layoutLaw, LAYOUT_LAW, `mixing into a new scene, ${t}`);
}
ok('a MIX draws the arriving scene under its own law from the first mixed frame');

const places = (layoutLaw) => {
  const { items } = buildPlacements({
    layoutParams: { ...DEFAULT_LAYOUT_PARAMS, mode: 'colonize', ...(layoutLaw ? { layoutLaw } : null) },
    activeAssets: ASSETS.slice(0, 2),
    palette: PALETTES[0],
    seed: 7,
    canvasW: 1600,
    canvasH: 900,
  });
  assert.ok(items.length > 20, 'marks are drawn');
  return JSON.stringify(items.map((i) => [i.x, i.y]));
};
assert.notEqual(places(0), places(LAYOUT_LAW));
ok('buildPlacements hands the law to the kernel');
console.log(`layoutLawRoads.selfcheck: ${checks} checks passed`);
