// overlapMode.selfcheck.mjs — #2770 OV1 (#2415 flat overprint): the
// per-Look content-layer overlap mode and the multiply content draw.
//
// What OV1 ships: the `overlapMode` layout param ('alpha' default =
// absent, or 'overprint'), its contract carriage (content layers only,
// carried only while 'overprint'), and the renderer path that prints an
// overprint layer's marks one at a time onto the accumulation below
// with true multiply. Arming a shipped Look is OV2 (#2771); the loot
// law is OV3 (#2772) — this suite pins that no Look carries the mode yet.
//
// Node (no GL):
// - normalizeLayoutParams: absent stays absent (the #1804 hash rule);
//   a carried 'alpha' canonicalizes back to absent; 'overprint'
//   survives; garbage drops to absent.
// - validateLayoutParams: 'overprint'/'alpha' are structural; a bogus
//   value is rejected, not clamped.
// - buildSceneContract: the no-param contract and the 'alpha' contract
//   are JSON-identical; the 'overprint' contract differs only by the
//   one key on the content layer.
// - assertSceneContract: an overlap mode on a non-content layer, or a
//   carried value other than 'overprint', fails closed.
// - No shipped Look carries overlapMode (OV1 scope line; OV2 changes
//   this deliberately).
//
// Browser (skipped when the Playwright browser is absent), rawResolve
// data space (the accumInput precedent: presentation resolve is
// nonlinear, data bytes are the quantity the composite promises), on a
// hand-built scene of geo_square_01 marks over a #e8e8e8 ground:
// - alpha: white prints white, black full, red pure, the red/blue
//   crossing is the top mark (blue) exactly.
// - overprint: white prints NOTHING (the pixel is the ground), black
//   prints full, red-only is ground×red, blue-only is ground×blue, and
//   the crossing is ground×red×blue — darker than either mark alone.
// - replay exact: both contracts render byte-identical pixels twice;
//   the no-param and 'alpha' renders are byte-identical to each other.
import assert from 'node:assert/strict';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const okAsync = async (name, fn) => {
  await fn();
  n++;
  console.log(`  [ok] ${name}`);
};

// --- Node: the param door ---------------------------------------------------

const { normalizeLayoutParams, validateLayoutParams } = await import('../data/layout-modes.js');
const { STYLE_LOOKS } = await import('../data/styleLooks.js');

ok('normalize: absent stays absent; alpha canonicalizes to absent; overprint survives', () => {
  assert.ok(!Object.hasOwn(normalizeLayoutParams({}), 'overlapMode'), 'no default key (the #1804 hash rule)');
  assert.ok(
    !Object.hasOwn(normalizeLayoutParams({ overlapMode: 'alpha' }), 'overlapMode'),
    "a carried 'alpha' is the absence, canonically",
  );
  assert.equal(normalizeLayoutParams({ overlapMode: 'overprint' }).overlapMode, 'overprint');
});

ok('normalize: garbage values drop to absent, never ride the doc', () => {
  for (const bad of ['multiply', 'OVERPRINT', 42, null, true, {}]) {
    assert.ok(
      !Object.hasOwn(normalizeLayoutParams({ overlapMode: bad }), 'overlapMode'),
      `${JSON.stringify(bad)} must not survive normalize`,
    );
  }
});

ok('validate: the two modes are structural; a bogus value is rejected', () => {
  assert.deepEqual(validateLayoutParams({ overlapMode: 'overprint' }).rejected, []);
  assert.deepEqual(validateLayoutParams({ overlapMode: 'alpha' }).rejected, []);
  assert.deepEqual(validateLayoutParams({ overlapMode: 'multiply' }).rejected, ['overlapMode']);
  assert.deepEqual(validateLayoutParams({ overlapMode: 42 }).rejected, ['overlapMode']);
});

// --- Node: the contract carriage ---------------------------------------------

const { buildSceneContract, assertSceneContract } = await import('./sceneContract.js');

const GROUND = '#e8e8e8';
const item = (x, y, color, scale = 2.5) => ({
  assetId: 'geo_square_01',
  x,
  y,
  scale,
  scaleY: scale,
  rotation: 0,
  color,
  accent: color,
  alpha: 100,
  zTier: 0,
  key: '',
});
const ITEMS = [
  item(200, 350, '#ffffff'), // white, alone
  item(420, 350, '#000000'), // black, alone
  item(640, 350, '#ff2020'), // red
  item(740, 350, '#0080ff'), // blue, over red's right half
];
const buildContract = (layoutParams) => {
  const doc = {
    version: 1,
    layoutParams,
    quality: 'balanced',
    layers: [{ id: 'c', name: 'C', type: 'content', visible: true }],
  };
  const rl = {
    id: 'c',
    layer: { name: 'C', type: 'content' },
    layerOpacity: 1,
    layerBlendMode: 'normal',
    layoutParams,
    palette: { id: 'ov1-probe', bg: GROUND, swatches: [GROUND] },
    items: ITEMS,
  };
  return buildSceneContract({ doc, resolvedLayers: [rl], caps: null });
};

const contractPlain = buildContract(normalizeLayoutParams({}));
const contractAlpha = buildContract(normalizeLayoutParams({ overlapMode: 'alpha' }));
const contractOver = buildContract(normalizeLayoutParams({ overlapMode: 'overprint' }));

ok('contract: no-param and alpha contracts are byte-identical JSON', () => {
  assert.equal(JSON.stringify(contractAlpha), JSON.stringify(contractPlain));
  assert.ok(!Object.hasOwn(contractPlain.layers[0], 'overlapMode'), 'absence is the alpha contract');
});

ok('contract: overprint differs only by the one key on the content layer', () => {
  assert.equal(contractOver.layers[0].overlapMode, 'overprint');
  const stripped = structuredClone(contractOver);
  delete stripped.layers[0].overlapMode;
  assert.equal(JSON.stringify(stripped), JSON.stringify(contractPlain), 'nothing else moves');
});

ok('contract validation: the mode is content-only and only ever overprint', () => {
  const onFx = structuredClone(contractOver);
  onFx.layers[0] = { ...onFx.layers[0], type: 'fx', fx: [] };
  assert.throws(() => assertSceneContract(onFx), /only content layers carry an overlap mode/);
  const carriedAlpha = structuredClone(contractOver);
  carriedAlpha.layers[0].overlapMode = 'alpha';
  assert.throws(() => assertSceneContract(carriedAlpha), /only ever 'overprint'/);
});

// --- Node: OV1 arms no Look (that is OV2's slice) ----------------------------

ok('no shipped Look carries overlapMode yet (arming is OV2, #2771)', () => {
  for (const look of STYLE_LOOKS) {
    assert.ok(!Object.hasOwn(look.params || {}, 'overlapMode'), `${look.id} must not arm overprint in OV1`);
  }
});

// --- Browser: the printed pixels ----------------------------------------------

async function runBrowserTests() {
  const { renderViaGL, closeGlDriver } = await import('./parity/glDriver.mjs');
  const W = 200,
    H = 140;
  const opts = { width: W, height: H, bg: GROUND, rawResolve: true };
  const px = (buf, sx, sy) => {
    const x = Math.round((sx / 1000) * W),
      y = Math.round((sy / 700) * H);
    const i = (y * W + x) * 4;
    return [buf[i], buf[i + 1], buf[i + 2]];
  };
  const near = (got, want, tol = 3) => got.every((v, c) => Math.abs(v - want[c]) <= tol);

  const a1 = (await renderViaGL(contractPlain, opts)).pixels;
  const a2 = (await renderViaGL(contractAlpha, opts)).pixels;
  const o1 = (await renderViaGL(contractOver, opts)).pixels;
  const o2 = (await renderViaGL(contractOver, opts)).pixels;

  await okAsync('alpha: the marks print as themselves (white white, crossing = top mark)', () => {
    assert.ok(near(px(a1, 60, 80), [232, 232, 232]), 'bare ground');
    assert.ok(near(px(a1, 200, 350), [255, 255, 255]), 'white mark is white');
    assert.ok(near(px(a1, 420, 350), [0, 0, 0]), 'black mark is black');
    assert.ok(near(px(a1, 600, 350), [255, 32, 32]), 'red-only is pure red');
    assert.ok(near(px(a1, 690, 350), [0, 128, 255]), 'crossing is the top mark (blue), unmixed');
  });

  await okAsync('overprint: white prints nothing, black full, singles are ground×ink', () => {
    assert.ok(near(px(o1, 200, 350), [232, 232, 232]), 'white over the ground is the ground — nothing printed');
    assert.ok(near(px(o1, 420, 350), [0, 0, 0]), 'black prints full');
    assert.ok(near(px(o1, 600, 350), [232, 29, 29]), 'red-only = ground × red');
    assert.ok(near(px(o1, 790, 350), [0, 116, 232]), 'blue-only = ground × blue');
  });

  await okAsync('overprint: the red/blue crossing darkens to ground×red×blue', () => {
    const cross = px(o1, 690, 350);
    assert.ok(near(cross, [0, 15, 29]), `crossing is the triple product, got ${cross}`);
    const sum = (p) => p[0] + p[1] + p[2];
    assert.ok(sum(cross) < sum(px(o1, 600, 350)), 'crossing darker than red alone');
    assert.ok(sum(cross) < sum(px(o1, 790, 350)), 'crossing darker than blue alone');
  });

  await okAsync('replay exact, and the default path is byte-identical with or without the param', () => {
    assert.ok(Buffer.from(o1).equals(Buffer.from(o2)), 'overprint renders byte-identical twice');
    assert.ok(Buffer.from(a1).equals(Buffer.from(a2)), 'no-param and alpha renders are byte-identical');
  });

  await closeGlDriver();
}

try {
  await runBrowserTests();
} catch (e) {
  if (/Executable doesn't exist/.test(e.message || '')) {
    console.log('  [skip] browser overprint tests: Playwright browser not installed in this environment');
  } else {
    throw e;
  }
}

console.log(`overlapMode.selfcheck: ${n} checks passed`);
