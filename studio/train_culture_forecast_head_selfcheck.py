#!/usr/bin/env python3
"""Stdlib selfcheck for train_culture_forecast_head.py (#2571): the shaping,
walk, Spearman, calibration and holdout math — no xgboost needed.

    python3 studio/train_culture_forecast_head_selfcheck.py
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import train_culture_forecast_head as t

checks = 0


def ok(name):
    global checks
    checks += 1
    print(f"  ok {checks} — {name}")


# the universe mirrors the app module's binding order
assert t.FEATURE_NAMES[0] == "roomEnergy"
assert t.FEATURE_NAMES[1] == "num.citizens" and "num.deadShare" in t.FEATURE_NAMES
assert len(t.FEATURE_NAMES) == len(set(t.FEATURE_NAMES))
ok("universe: categorical first, numerics as num.<key>, no duplicates")

# design columns: one-hot terms sorted, then the numeric columns
bags = [
    {"roomEnergy": "mid", "num": {"citizens": 3, "deadShare": 0.5}},
    {"roomEnergy": "low", "num": {"citizens": 9}},
    {"num": {"citizens": 1}},
]
names, columns = t.design_columns(bags)
assert names == t.FEATURE_NAMES
assert columns[:2] == ["roomEnergy=low", "roomEnergy=mid"], columns[:2]
assert columns[2:] == [f"num.{k}" for k in t.NUMERICS]
X = t.design_matrix(bags, columns)
assert X[0][0] == 0.0 and X[0][1] == 1.0, "row 0 is roomEnergy=mid"
assert X[2][0] == 0.0 and X[2][1] == 0.0, "an absent categorical one-hots to all zero"
cit_col = columns.index("num.citizens")
assert X[1][cit_col] == 9.0 and X[0][columns.index("num.deadShare")] == 0.5
assert X[1][columns.index("num.deadShare")] == 0.0, "an absent numeric walks as 0"
ok("shaping: one-hot membership + numeric columns; absence is 0 on both")

# the walk mirrors the app's: numeric '<' splits, categorical '=' splits
head = {
    "baseScore": 0.5,
    "features": ["roomEnergy", "num.citizens"],
    "trees": [
        {"f": 1, "op": "<", "v": 5, "y": {"leaf": -0.3}, "n": {"leaf": 0.3}, "gain": 1},
        {"f": 0, "op": "=", "v": "mid", "y": {"leaf": 0.1}, "n": {"leaf": 0.0}, "gain": 1},
    ],
}
assert abs(t.predict_forecast(head, {"roomEnergy": "mid", "num": {"citizens": 3}}) - 0.3) < 1e-9
assert abs(t.predict_forecast(head, {"roomEnergy": "low", "num": {"citizens": 9}}) - 0.8) < 1e-9
assert abs(t.predict_forecast(head, {"num": {}}) - 0.2) < 1e-9, "absent citizens walk as 0 (< 5)"
ok("walk: baseScore + Σ leaves over '<' and '=' splits, app-identical")

# spearman: perfect, reversed, undefined
assert abs(t.spearman([1, 2, 3], [10, 20, 30]) - 1.0) < 1e-9
assert abs(t.spearman([1, 2, 3], [30, 20, 10]) + 1.0) < 1e-9
assert t.spearman([1], [1]) == 0.0 and t.spearman([2, 2], [1, 3]) == 0.0
ok("spearman: +-1 at the extremes, 0.0 when undefined")

# calibration: within-band share + MAE at the stated band
rep = t.calibration_report([0.50, 0.90, 0.10], [0.52, 0.80, 0.12])
assert rep["band"] == t.CALIBRATION_BAND == 0.05
assert abs(rep["withinBand"] - 2 / 3) < 1e-3, "two of three inside +-0.05"
assert abs(rep["mae"] - (0.02 + 0.10 + 0.02) / 3) < 1e-4
ok("calibration: withinBand share and MAE at the +-0.05 band")

# holdout: takes never straddle; every 5th take held out whole
rows = [{"takeId": f"take-{k}", "features": {}, "labels": {}} for k in range(10)]
rows += [{"takeId": "take-4", "features": {}, "labels": {}} for _ in range(3)]
train_idx, test_idx = t.holdout_split(rows)
train_takes = {rows[i]["takeId"] for i in train_idx}
test_takes = {rows[i]["takeId"] for i in test_idx}
assert not (train_takes & test_takes), "no take on both sides"
assert test_takes == {"take-4", "take-9"}, test_takes
assert len(test_idx) == 5, "take-4's extra rows hold out with it"
ok("holdout: every 5th take held out whole, never straddled")

# bounds: model_stats counts the exported shape
stats = t.model_stats(head)
assert stats == (2, 1, 6), stats
ok("model_stats: (trees, depth, nodes) for the artifact bounds")

# load_dataset mirrors the JS validator: non-finite and bool values are
# refused for every label slot and for feature slots (Finding 1).
import json
import tempfile


def _good_row():
    return {
        "takeId": "take-0",
        "liveTrue": True,
        "horizonBeats": t.HORIZON_BEATS,
        "features": {"roomEnergy": "mid", "num": {"citizens": 3, "deadShare": 0.5}},
        "labels": {"dieOff": 0.1, "deadGround": 0.5, "dishCost": 5.0},
    }


def _load_with(poisoned):
    rows = [_good_row() for _ in range(10)] + [poisoned]
    data = {"kind": t.ROW_KIND, "featuresVersion": t.FEATURES_VERSION, "rows": rows}
    with tempfile.NamedTemporaryFile(
        "w", suffix=".json", delete=False
    ) as fh:
        json.dump(data, fh)
        path = fh.name
    return t.load_dataset(path)


def _poison_label(key, value):
    row = _good_row()
    row["labels"][key] = value
    return row


def _poison_feature(key, value):
    row = _good_row()
    row["features"]["num"][key] = value
    return row


for _key in ("dieOff", "deadGround", "dishCost"):
    for _bad in (float("nan"), float("inf"), float("-inf"), True, False):
        # False as dieOff/deadGround is in [0,1] as 0 and as dishCost >= 0,
        # so without the bool exclusion it would be admitted; NaN/Infinity
        # likewise slip past a bare range check for dishCost.
        _trainable, _excluded, _ = _load_with(_poison_label(_key, _bad))
        assert len(_trainable) == 10 and _excluded == 1, (_key, _bad, len(_trainable), _excluded)
ok("load_dataset: NaN/Infinity/bool refused for every label slot (dieOff, deadGround, dishCost)")

for _bad in (float("nan"), float("inf"), float("-inf"), True, False):
    _trainable, _excluded, _ = _load_with(_poison_feature("citizens", _bad))
    assert len(_trainable) == 10 and _excluded == 1, (_bad, len(_trainable), _excluded)
ok("load_dataset: NaN/Infinity/bool refused for a feature slot (num.citizens)")

# a clean dataset still loads whole
_trainable, _excluded, _ = _load_with(_good_row())
assert len(_trainable) == 11 and _excluded == 0
ok("load_dataset: clean rows still trainable (11 trainable, 0 excluded)")

print(f"train_culture_forecast_head_selfcheck: OK ({checks} checks)")
