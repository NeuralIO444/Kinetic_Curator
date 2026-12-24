// keptBeasts.selfcheck.mjs — #2709: a re-rendered keep stands with its own beasts.
//   node studio/keptBeasts.selfcheck.mjs
//
// hits_bridge writes a keep's beasts as measures (`keptBeasts`); render.mjs's loadProject mints them back into the
// pool before the project is parsed, so the keep's cast keeps them enabled and the sidecar features read their legs.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadProject } from "./render.mjs";
import { beastTile, dealBeastMeasures } from "../app/src/engine/beastTile.js";
import { recipeFeatures } from "../app/src/curator/recipeFeatures.js";

const dir = mkdtempSync(join(tmpdir(), "kc-kept-beasts-"));
const write = (name, doc) => {
  const p = join(dir, name);
  writeFileSync(p, JSON.stringify({ version: 1, seed: 1, ...doc }));
  return p;
};
const features = (doc) =>
  recipeFeatures({
    layoutParams: doc.layoutParams,
    content: {
      enabledAssets: doc.enabledAssets,
      assetOptions: doc.assetOptions,
      customAssets: doc.customAssets,
    },
  }).num;

const t = beastTile(dealBeastMeasures(5, 0));
const legs = t.rig.linkage.measures.legCount;

// the keep's beast is minted back, stays enabled, and its legs read
const doc = loadProject(
  write("kept.json", {
    enabledAssets: { [t.id]: true },
    keptBeasts: [t.rig.linkage.measures],
  }),
);
const tile = doc.customAssets.find((a) => a.id === t.id);
assert.ok(tile, "the tile is minted from its measures");
assert.equal(tile.category, "beast");
assert.equal(
  doc.enabledAssets[t.id],
  true,
  "minted before the parse, so the cast keeps it enabled",
);
assert.equal(features(doc).beast_strandbeest, 1);
assert.equal(features(doc).beast_legs, +((legs - 6) / 6).toFixed(4));

// without keptBeasts the parse drops the id, as it always did: the beast neither renders nor reads
const bare = loadProject(
  write("bare.json", { enabledAssets: { [t.id]: true } }),
);
assert.ok(!bare.enabledAssets?.[t.id]);
assert.equal(features(bare).beast_strandbeest, 0);

// a scrap of a measure set mints nothing
const junk = loadProject(
  write("junk.json", { keptBeasts: [null, "x", 7, {}, { legCount: 8 }] }),
);
assert.ok(
  !(junk.customAssets || []).some(
    (a) => a && String(a.id).startsWith("user:beast-"),
  ),
);

// the bridge's own cases (python, stdlib only): above all, favourites that share a seed stay one like each
const bridge = spawnSync(
  "python3",
  [fileURLToPath(new URL("./hits_bridge.py", import.meta.url)), "selfcheck"],
  {
    encoding: "utf8",
  },
);
assert.equal(
  bridge.error,
  undefined,
  `python3 did not start: ${bridge.error?.message}`,
);
assert.equal(bridge.status, 0, bridge.stdout + bridge.stderr);

console.log("keptBeasts selfcheck: OK (3 cases, and the bridge)");
