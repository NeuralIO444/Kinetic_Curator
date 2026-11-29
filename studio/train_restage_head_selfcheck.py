#!/usr/bin/env python3
"""Selfcheck for the restage-prediction head trainer (#2569).

    python3 studio/train_restage_head_selfcheck.py

Proves the parts that must be right before any model is trained: the row
filter keeps only live-true rows with ruled rungs and in-universe features
(A2), the design binds exactly the declared universe (the mirror of
app/src/curator/restageFeatures.mjs), the earn-in gate math matches the
app's edges, and a synthetic artifact head walks to the hand-computed
score through curator.py's spec walk (the same walk the app mirrors).
The end-to-end section trains a tiny synthetic row set when xgboost is
installed and skips — loudly, not silently — when it is not.

Stdlib only for the main sections; no real dataset is read.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import curator  # noqa: E402
import train_restage_head as trh  # noqa: E402

# ── the universe mirror ───────────────────────────────────────────────────
assert trh.RESTAGE_FEATURE_NAMES == [
    "look", "voice",
    "num.recipes", "num.recipeKinds", "num.nodes", "num.creatures",
    "num.constructs", "num.tiles", "num.fxCount", "num.fxKinds",
    "num.costPredMean", "num.costPredMax", "num.costPredSum",
], trh.RESTAGE_FEATURE_NAMES
assert trh.RUNGS == ["full", "governor-tier", "governor-resolution", "node-thin",
                     "directors-restage", "floor-skeleton"]
assert trh.rung_target("full") == 0.0 and trh.rung_target("floor-skeleton") == 1.0
assert trh.rung_index("look-swap") == -1, "a Look swap is not a rung (#2536 Q2)"

# ── the row filter: live-true, ruled, in-universe — or excluded ───────────
GOOD = {"kind": "kc-restage-row", "version": 1, "featuresVersion": 1,
        "features": {"look": "dusk-flock", "num": {"costPredMax": 40.0, "nodes": 12}},
        "settledRung": "node-thin", "rungIndex": 3, "source": "live-take",
        "liveTrue": True}
rows, excluded = trh.filter_rows([
    GOOD,
    {**GOOD, "liveTrue": False},                       # not live-true (A2)
    {**GOOD, "settledRung": "look-swap"},              # an unruled label
    {**GOOD, "features": {"num": {"boredom": 1}}},     # a foreign feature
    {**GOOD, "featuresVersion": 99},                   # a stale universe
    {"kind": "kc-cost-dataset", "rows": []},           # not a row at all
])
assert len(rows) == 1 and rows[0]["rungIndex"] == 3, rows
assert len(excluded) == 5, excluded
assert any("live-true" in e["reason"] for e in excluded)

# ── non-finite numerics are excluded (the JS mirror's finite() gate) ──────
# json.loads accepts NaN/Infinity literals by default, so a parsed row can
# carry them; validateRestageRow refuses them app-side via finite(), and the
# trainer must refuse them too — while a finite control row still passes.
rows, excluded = trh.filter_rows([
    GOOD,                                                        # finite control
    {**GOOD, "features": {"num": {"nodes": float("nan")}}},     # NaN
    {**GOOD, "features": {"num": {"nodes": float("inf")}}},     # +Infinity
    {**GOOD, "features": {"num": {"nodes": float("-inf")}}},    # -Infinity
])
assert len(rows) == 1 and rows[0]["rungIndex"] == 3, rows
assert len(excluded) == 3, excluded
assert all("features outside the declared universe" in e["reason"] for e in excluded), excluded

# ── the design binds the declared universe ────────────────────────────────
bags = [{"look": "dusk-flock", "num": {"nodes": 3}},
        {"look": "bone", "voice": "random", "num": {"nodes": 9}}]
names, columns = trh.design_columns(bags)
assert names == trh.RESTAGE_FEATURE_NAMES, names
assert columns[:3] == ["look=bone", "look=dusk-flock", "voice=random"], columns
assert columns[3:] == [f"num.{k}" for k in trh.RESTAGE_NUMERICS], columns

# ── the gate, at the app's own edges ──────────────────────────────────────
assert trh.earn_in(199, 0.5) is False, "one row short stays shut"
assert trh.earn_in(200, 0.29) is False, "below the bar stays shut"
assert trh.earn_in(200, 0.30) is True, "at both edges exactly: open"
assert trh.earn_in(250, 0.5) is True

# ── spearman: the A2 score, against settled rungs ─────────────────────────
assert abs(curator.spearman([0.1, 0.4, 0.9], [0, 3, 5]) - 1.0) < 1e-12
assert abs(curator.spearman([0.9, 0.4, 0.1], [0, 3, 5]) + 1.0) < 1e-12

# ── a synthetic head walks to the hand-computed score ─────────────────────
head = {"kind": trh.XGB_HEAD_KIND, "objective": "binary:logistic", "baseScore": 0.0,
        "fidelity": 0.5, "fitOn": 250, "features": ["num.costPredMax"],
        "trees": [{"f": 0, "op": "<", "v": 20, "gain": 1.0,
                   "y": {"leaf": -4.0}, "n": {"leaf": 4.0}}]}
light = curator.score_spec_head(head, {"num": {"costPredMax": 5}})
heavy = curator.score_spec_head(head, {"num": {"costPredMax": 40}})
assert abs(light - 0.01798620996209156) < 1e-12, light  # sigmoid(-4)
assert abs(heavy - 0.9820137900379085) < 1e-12, heavy  # sigmoid(+4)
assert trh.model_stats(head) == (1, 1, 3)

# ── the held-out split is deterministic ───────────────────────────────────
train, held = trh.held_out_split(list(range(20)))
assert held == [4, 9, 14, 19] and len(train) == 16
train, held = trh.held_out_split(list(range(5)))
assert held == [] and train == list(range(5)), "too few to hold out: all train, no held-out score"

# ── end-to-end on synthetic rows, when xgboost is present ─────────────────
try:
    import xgboost  # noqa: F401
except ImportError:
    print("train_restage_head selfcheck: xgboost not installed — "
          "end-to-end train SKIPPED (stdlib sections passed)")
else:
    import random

    rng = random.Random(2569)
    synth = []
    for i in range(60):
        cost = rng.uniform(2, 60)
        rung = "full" if cost < 15 else "node-thin" if cost < 35 else "floor-skeleton"
        synth.append({"kind": "kc-restage-row", "version": 1, "featuresVersion": 1,
                      "features": {"look": "dusk-flock",
                                   "num": {"costPredMax": round(cost, 3), "nodes": 10}},
                      "settledRung": rung, "source": "synthetic", "liveTrue": True})
    trainable, excluded = trh.filter_rows(synth)
    assert len(trainable) == 60 and not excluded
    artifact, report = trh.train_on_rows(trainable, trained_at="selfcheck")
    assert artifact["kind"] == "kc-restage-head"
    assert artifact["labeledRows"] == 60
    assert artifact["rungs"] == trh.RUNGS
    n_trees, depth, nodes = trh.model_stats(artifact["head"])
    assert n_trees <= 512 and depth <= 6 and nodes <= 20000, "inside the artifact bounds"
    assert report["heldOutSpearman"] > 0.3, report["heldOutSpearman"]
    assert report["gate"]["earnedIn"] is False, "60 rows can never open a 200-row gate"
    print("train_restage_head selfcheck: end-to-end synthetic train OK "
          f"(held-out Spearman {report['heldOutSpearman']})")

print("train_restage_head selfcheck OK")
