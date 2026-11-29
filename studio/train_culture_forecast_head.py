#!/usr/bin/env python3
"""Train the CULTURE dish-forecast heads (#2571, XGBoost expansion #4) from a
kc-culture-forecast-rows dataset.

    ~/workspace/.venv-xgb/bin/python studio/train_culture_forecast_head.py <rows.json> \
        [--out studio/culture-forecast-model.json] \
        [--report studio/culture-forecast-report.json]

READ-ONLY AGAINST CULTURE (the issue's hard boundary): the dataset is built
app-side by curator/cultureForecastFeatures.mjs (buildForecastDataset) from
telemetry the dish already publishes — density field, life field, citizen
life readings, morsels, dish pressure. Nothing here steps, seeds or reads
the simulation; it trains on banked rows only.

One regressor per output (objective reg:squarederror), over the ONE feature
universe app/src/curator/cultureForecastFeatures.mjs declares:
  * dieOff     — deaths over the horizon as a share of the snapshot population
  * deadGround — the realized dead-ground share at snapshot + horizon
  * dishCost   — the realized dish frame cost (ms) at the forecast population;
                 rows with a null dishCost label train only the share outputs
The exported artifact is the bounded tree file
app/src/curator/cultureForecastHead.mjs consumes: {kind
'kc-culture-forecast', version, featuresVersion, outputs: {<output>:
{version, kind, head, labeledRows, heldOut, trainedAt, featuresVersion
[, calibrationBand]}}} with head = {kind 'xgboost-trees', objective
'reg:squarederror', baseScore, fidelity, fitOn, features, trees} inside the
house bounds (<=512 trees, depth <=6, <=20000 nodes — curator.py's XGB_MAX_*).

Earn-in discipline (A2): training uses the live-true set only (the app-side
row validator already refuses anything else; load_dataset re-checks). The
held-out score stamped per output is Spearman against realized outcomes on
a deterministic holdout (every 5th row, ordered by takeId then position —
takes never straddle: rows sharing a takeId hold out together). The app
gate opens an output only at >=200 labeled rows AND held-out >= 0.3; this
script stamps the honest numbers and never inflates them — a below-bar
artifact is a true record of a head that has not earned in, and the app
keeps the gate shut on it.

Calibration criterion (draft #4, recorded for the future wiring): the
deadGround report carries `withinBand` — the share of held-out rows whose
predicted dead-ground share lands within CALIBRATION_BAND (+-0.05) of the
realized share — plus the mean absolute error. The band is stamped into
the deadGround entry as `calibrationBand`.

Everything up to the training section is stdlib-only, so the shaping,
conversion, walk, Spearman and calibration math are testable with no
xgboost installed (studio/train_culture_forecast_head_selfcheck.py).
"""
import argparse
import json
import math
import sys
from pathlib import Path

# ── the artifact contract (mirrors app/src/curator/cultureForecastHead.mjs) ──
FORECAST_KIND = "kc-culture-forecast"
FORECAST_VERSION = 1
HEAD_KIND = "xgboost-trees"
OBJECTIVE = "reg:squarederror"
FEATURES_VERSION = 1
ROW_KIND = "kc-culture-forecast-rows"
HORIZON_BEATS = 8
MAX_TREES = 512
MAX_DEPTH = 6
MAX_NODES = 20000
OUTPUTS = ("dieOff", "deadGround", "dishCost")
LABEL_KEY = {"dieOff": "dieOff", "deadGround": "deadGround", "dishCost": "dishCost"}
CALIBRATION_BAND = 0.05
EARN_IN_MIN_ROWS = 200
EARN_IN_MIN_SPEARMAN = 0.3

# The feature universe (mirrors cultureForecastFeatures.mjs exactly:
# categoricals in binding order, then 'num.<key>' for each numeric).
CATEGORICALS = ["roomEnergy"]
NUMERICS = [
    "citizens", "beasts", "young", "old", "meanAge", "meanFat",
    "starvingShare", "food", "foodPerCitizen", "densityTotal",
    "densityMax", "densityMean", "deadShare", "deadDelta", "liveShare",
    "meanActivity", "onDeadShare", "pressure", "pins", "takeAge",
]
FEATURE_NAMES = CATEGORICALS + [f"num.{k}" for k in NUMERICS]

# Small-data hyperparameters, the cost head's discipline: depth 3 / 60
# rounds keeps the ensemble far inside the artifact bounds while the
# rows are few; the bounds are enforced again at export.
PARAMS = {"objective": OBJECTIVE, "max_depth": 3, "eta": 0.15,
          "min_child_weight": 2, "subsample": 0.9, "colsample_bytree": 0.8,
          "seed": 2571, "verbosity": 0}
NUM_BOOST_ROUND = 60


def spearman(a, b) -> float:
    """Rank correlation (average ranks for ties). 0.0 when undefined.
    (curator.py's spearman, verbatim in behaviour.)"""
    def ranks(xs):
        order = sorted(range(len(xs)), key=lambda i: xs[i])
        r = [0.0] * len(xs)
        i = 0
        while i < len(order):
            j = i
            while j + 1 < len(order) and xs[order[j + 1]] == xs[order[i]]:
                j += 1
            for k in range(i, j + 1):
                r[order[k]] = (i + j) / 2
            i = j + 1
        return r

    if len(a) != len(b) or len(a) < 2:
        return 0.0
    ra, rb = ranks(list(a)), ranks(list(b))
    ma, mb = sum(ra) / len(ra), sum(rb) / len(rb)
    cov = sum((x - ma) * (y - mb) for x, y in zip(ra, rb))
    va = sum((x - ma) ** 2 for x in ra) ** 0.5
    vb = sum((y - mb) ** 2 for y in rb) ** 0.5
    return cov / (va * vb) if va and vb else 0.0


# ── feature shaping (stdlib only) ─────────────────────────────────────────

def _spelled(value) -> str:
    if value is True:
        return "true"
    if value is False:
        return "false"
    return str(value)


def design_columns(bags: list[dict]):
    """(declared feature names, design columns): the declared names are
    the universe in binding order; the design is one-hot 'key=value' term
    columns (sorted) for the categoricals, then the numeric columns under
    their declared names."""
    terms = sorted({f"{k}={_spelled(bag[k])}" for bag in bags
                    for k in CATEGORICALS if k in bag})
    return list(FEATURE_NAMES), terms + [f"num.{k}" for k in NUMERICS]


def design_matrix(bags: list[dict], columns: list[str]):
    """Bags -> numeric matrix rows over the design columns (one-hot
    membership 0/1 for term columns, raw values for numeric columns;
    an absent numeric walks as 0.0, the app's convention)."""
    import numpy as np

    X = np.zeros((len(bags), len(columns)))
    for r, bag in enumerate(bags):
        num = bag.get("num") or {}
        for c, colname in enumerate(columns):
            if colname.startswith("num."):
                v = num.get(colname[4:], 0.0)
                X[r, c] = float(v) if isinstance(v, (int, float)) else 0.0
            else:
                key, _, value = colname.partition("=")
                if key in bag and _spelled(bag[key]) == value:
                    X[r, c] = 1.0
    return X


# ── the spec walk (mirrors cultureForecastHead.mjs walkTree / treeEq) ─────

def _forecast_eq(a, b) -> bool:
    if a is b or (a == b and type(a) is type(b)):
        return True
    if isinstance(a, bool) and isinstance(b, str):
        return ("true" if a else "false") == b
    if isinstance(b, bool) and isinstance(a, str):
        return a == ("true" if b else "false")
    return False


def forecast_feature_value(bag: dict, name: str):
    if name.startswith("num."):
        v = (bag.get("num") or {}).get(name[4:], 0.0)
        return float(v) if isinstance(v, (int, float)) else 0.0
    return bag.get(name)


def walk_forecast_tree(node: dict, bag: dict, names: list[str]) -> float:
    while "leaf" not in node:
        val = forecast_feature_value(bag, names[node["f"]])
        if node["op"] == "<":
            go = (isinstance(val, (int, float)) and not isinstance(val, bool)
                  and val < node["v"])
        else:
            go = _forecast_eq(val, node["v"])
        node = node["y"] if go else node["n"]
    return float(node["leaf"])


def predict_forecast(head: dict, bag: dict) -> float:
    """The exported head applied to a bag: baseScore + Σ leaves (the app's
    raw regression margin; the scorer's clamping is the app's business)."""
    return head["baseScore"] + sum(
        walk_forecast_tree(t, bag, head["features"]) for t in head["trees"])


def model_stats(head: dict):
    """(tree count, max depth, total nodes) — the app's artifact bounds."""
    def rec(node, depth):
        if "leaf" in node:
            return 1, depth
        ln, ld = rec(node["y"], depth + 1)
        rn, rd = rec(node["n"], depth + 1)
        return 1 + ln + rn, max(ld, rd)

    nodes = depth = 0
    for t in head["trees"]:
        n, d = rec(t, 0)
        nodes += n
        depth = max(depth, d)
    return len(head["trees"]), depth, nodes


# ── XGBoost dump -> exported trees (mirrors train_cost_head.py) ───────────

def _convert_node(node, columns, names, gains):
    if "leaf" in node:
        return {"leaf": round(float(node["leaf"]), 6)}
    split = node["split"]
    if split in columns:
        col = split
    elif split.startswith("f") and split[1:].isdigit() and int(split[1:]) < len(columns):
        col = columns[int(split[1:])]
    else:
        raise ValueError(f"xgboost split names unknown feature {split!r}")
    cond = float(node["split_condition"])
    kids = {c["nodeid"]: c for c in node["children"]}
    yes = _convert_node(kids[node["yes"]], columns, names, gains)
    no = _convert_node(kids[node["no"]], columns, names, gains)
    gain = round(float(gains.get(node["nodeid"], 0.0)), 6)
    if col.startswith("num."):
        return {"f": names.index(col), "op": "<", "v": round(cond, 6),
                "y": yes, "n": no, "gain": gain}
    key, _, value = col.partition("=")
    if not value:
        raise ValueError(f"design column {col!r} is not a term column")
    if not 0.0 < cond <= 1.0:
        raise ValueError(f"one-hot column {col!r} split at {cond} is not a membership test")
    v = True if value == "true" else False if value == "false" else value
    # XGBoost routes x < cond to the yes child; on a 0/1 column that is
    # exactly 'term absent', so the spec equality node (y = feature equals
    # value) takes the children swapped.
    return {"f": names.index(key), "op": "=", "v": v,
            "y": no, "n": yes, "gain": gain}


def convert_dump(dump, columns, names, gains=None):
    gains = gains or {}
    return [_convert_node(t, columns, names, gains.get(i, {}))
            for i, t in enumerate(dump)]


def calibrate_base_score(margins, leaf_sums) -> float:
    """baseScore for the exported head: the median (booster margin −
    Σ exported leaves) over the rows, so baseScore + Σ leaves reproduces
    the booster's predictions whatever its own base_score bookkeeping
    does. (curator.calibrate_base_score via train_cost_head.)"""
    res = sorted(m - s for m, s in zip(margins, leaf_sums))
    if not res:
        raise ValueError("no rows to calibrate on")
    mid = len(res) // 2
    return res[mid] if len(res) % 2 else (res[mid - 1] + res[mid]) / 2


def _xgb_gains(bst, dump):
    """{(tree, nodeid): gain} — the cost head's three-source fallback."""
    try:
        df = bst.trees_to_dataframe()
        out: dict = {}
        for _, row in df.iterrows():
            if row.get("Feature") in (None, "Leaf"):
                continue
            out.setdefault(int(row["Tree"]), {})[int(row["Node"])] = float(row["Gain"])
        return out
    except Exception:
        pass
    out = {}

    def rec(node, tree_idx):
        if "leaf" in node:
            return
        if "gain" in node:
            out.setdefault(tree_idx, {})[int(node["nodeid"])] = float(node["gain"])
        for c in node.get("children", []):
            rec(c, tree_idx)

    for i, t in enumerate(dump or []):
        rec(t, i)
    if out:
        return out
    try:
        import re

        for t, text in enumerate(bst.get_dump(dump_format="text", with_stats=True)):
            for line in text.splitlines():
                m = re.match(r"\s*(\d+):\[.*\].*gain=([-\d.eE+]+)", line)
                if m:
                    out.setdefault(t, {})[int(m.group(1))] = float(m.group(2))
        return out
    except Exception:
        return {}


# ── calibration math (stdlib only) ────────────────────────────────────────

def calibration_report(preds, actuals, band: float = CALIBRATION_BAND) -> dict:
    """The draft's calibration criterion, measured: the share of rows
    predicted within +-band of the realized share, and the MAE."""
    pairs = list(zip(preds, actuals))
    if not pairs:
        return {"band": band, "withinBand": 0.0, "mae": 0.0, "rows": 0}
    within = sum(1 for p, a in pairs if abs(p - a) <= band) / len(pairs)
    mae = sum(abs(p - a) for p, a in pairs) / len(pairs)
    return {"band": band, "withinBand": round(within, 4), "mae": round(mae, 4),
            "rows": len(pairs)}


# ── dataset loading ───────────────────────────────────────────────────────

def _finite_number(value) -> bool:
    """A real finite number — mirrors the JS side's finite(): typeof number
    and Number.isFinite. Python bool is an int subclass, so True/False must
    be excluded explicitly (JS refuses booleans), and NaN/Infinity must be
    excluded via math.isfinite (Infinity >= 0 is True, so a range check
    alone does not refuse it)."""
    return (isinstance(value, (int, float)) and not isinstance(value, bool)
            and math.isfinite(value))


def load_dataset(path):
    """A kc-culture-forecast-rows file -> (trainable rows, excluded count).
    Trainable: liveTrue, the ruled horizon, features inside the universe,
    finite share labels — the app-side validateForecastRow, re-checked
    here (the trust boundary runs on both sides). dishCost may be null:
    the row then trains the share outputs only."""
    data = json.loads(Path(path).read_text())
    if data.get("kind") != ROW_KIND:
        raise ValueError(f"{path}: not a {ROW_KIND} file")
    if data.get("featuresVersion") != FEATURES_VERSION:
        raise ValueError(f"{path}: rows are features v{data.get('featuresVersion')}, "
                         f"this trainer binds v{FEATURES_VERSION}")
    names = set(FEATURE_NAMES)
    rows, excluded = [], 0
    for row in data["rows"]:
        labels = row.get("labels") or {}
        feats = row.get("features") or {}
        num = feats.get("num") or {}
        ok = (
            row.get("liveTrue") is True
            and _finite_number(row.get("horizonBeats"))
            and row.get("horizonBeats") == HORIZON_BEATS
            and all(k in names for k in feats if k != "num")
            and all(f"num.{k}" in names and _finite_number(v)
                    for k, v in num.items())
            and _finite_number(labels.get("dieOff"))
            and 0 <= labels["dieOff"] <= 1
            and _finite_number(labels.get("deadGround"))
            and 0 <= labels["deadGround"] <= 1
            and (labels.get("dishCost") is None
                 or (_finite_number(labels.get("dishCost"))
                     and labels["dishCost"] >= 0))
        )
        if ok:
            rows.append({"takeId": str(row.get("takeId") or ""),
                         "features": feats,
                         "labels": {"dieOff": float(labels["dieOff"]),
                                    "deadGround": float(labels["deadGround"]),
                                    "dishCost": (None if labels.get("dishCost") is None
                                                 else float(labels["dishCost"]))}})
        else:
            excluded += 1
    if len(rows) < 8:
        raise ValueError(f"{path}: only {len(rows)} trainable rows — too few to train")
    return rows, excluded, data


def holdout_split(rows):
    """Deterministic holdout: rows ordered by (takeId, position); every
    5th TAKE (not row) is held out whole, so a take never straddles
    train/test. Returns (train_idx, test_idx) into `rows`."""
    order = sorted(range(len(rows)), key=lambda i: (rows[i]["takeId"], i))
    takes = []
    for i in order:
        if rows[i]["takeId"] not in takes:
            takes.append(rows[i]["takeId"])
    held = {t for k, t in enumerate(takes) if k % 5 == 4}
    if not held and len(takes) > 1:
        held = {takes[-1]}
    test = [i for i in order if rows[i]["takeId"] in held]
    train = [i for i in order if rows[i]["takeId"] not in held]
    return train, test


# ── training (xgboost) ────────────────────────────────────────────────────

def _fit_booster(X, y, columns):
    import xgboost

    d = xgboost.DMatrix(X, label=y, feature_names=columns)
    return xgboost.train(PARAMS, d, num_boost_round=NUM_BOOST_ROUND, verbose_eval=False)


def _export_head(bst, columns, names, bags, held_out, fit_on):
    import xgboost

    dump = [json.loads(s) for s in bst.get_dump(dump_format="json", with_stats=True)]
    trees = convert_dump(dump, columns, names, _xgb_gains(bst, dump))
    d = xgboost.DMatrix(design_matrix(bags, columns), feature_names=columns)
    margins = bst.predict(d, output_margin=True)
    leaf_sums = [sum(walk_forecast_tree(t, bag, names) for t in trees) for bag in bags]
    base = calibrate_base_score([float(m) for m in margins], leaf_sums)
    head = {"kind": HEAD_KIND, "objective": OBJECTIVE,
            "baseScore": round(float(base), 6), "fidelity": round(float(held_out), 6),
            "fitOn": fit_on, "features": list(names), "trees": trees}
    n_trees, depth, nodes = model_stats(head)
    if n_trees > MAX_TREES or depth > MAX_DEPTH or nodes > MAX_NODES:
        raise ValueError(f"exported head exceeds the artifact bounds "
                         f"({n_trees} trees, depth {depth}, {nodes} nodes)")
    return head


def train_on_rows(rows, trained_at=""):
    """Train + honestly evaluate per output. Returns (artifact, report):
    each output's held-out Spearman is measured by WALKING THE EXPORTED
    fold head, so the numbers judge the artifact, not the booster."""
    import numpy as np

    train_idx, test_idx = holdout_split(rows)
    outputs = {}
    report_outputs = {}
    for output in OUTPUTS:
        key = LABEL_KEY[output]
        usable = [i for i in range(len(rows)) if rows[i]["labels"][key] is not None]
        tr = [i for i in train_idx if i in usable]
        te = [i for i in test_idx if i in usable]
        if len(tr) < 8 or len(te) < 2:
            report_outputs[output] = {"rowsUsed": len(usable), "trainRows": len(tr),
                                      "heldOutRows": len(te),
                                      "heldOutSpearman": None,
                                      "note": "too few usable rows to train this output"}
            continue
        bags = [rows[i]["features"] for i in usable]
        names, columns = design_columns(bags)
        X = design_matrix(bags, columns)
        y = np.asarray([rows[i]["labels"][key] for i in usable])
        pos = {row_i: k for k, row_i in enumerate(usable)}

        # Held-out honesty: a fold head trained on the train rows only,
        # scored by walking its exported trees over the held-out rows.
        bst_f = _fit_booster(X[[pos[i] for i in tr]], y[[pos[i] for i in tr]], columns)
        head_f = _export_head(bst_f, columns, names,
                              [rows[i]["features"] for i in tr], 0.0, len(tr))
        preds = [predict_forecast(head_f, rows[i]["features"]) for i in te]
        actuals = [rows[i]["labels"][key] for i in te]
        held_out = spearman(preds, actuals)

        # The shipped head for this output: refit on every usable row.
        bst = _fit_booster(X, y, columns)
        head = _export_head(bst, columns, names, bags, held_out, len(usable))
        n_trees, depth, nodes = model_stats(head)
        entry = {"version": 1, "kind": output, "head": head,
                 "labeledRows": len(usable),
                 "heldOut": round(float(held_out), 6),
                 "trainedAt": trained_at, "featuresVersion": FEATURES_VERSION}
        rep = {"rowsUsed": len(usable), "trainRows": len(tr), "heldOutRows": len(te),
               "heldOutSpearman": round(float(held_out), 6),
               "earnIn": len(usable) >= EARN_IN_MIN_ROWS and held_out >= EARN_IN_MIN_SPEARMAN,
               "model": {"trees": n_trees, "maxDepth": depth, "nodes": nodes}}
        if output == "deadGround":
            entry["calibrationBand"] = CALIBRATION_BAND
            rep["calibration"] = calibration_report(preds, actuals)
        outputs[output] = entry
        report_outputs[output] = rep

    if not outputs:
        raise ValueError("no output had enough usable rows to train")
    artifact = {"kind": FORECAST_KIND, "version": FORECAST_VERSION,
                "featuresVersion": FEATURES_VERSION, "trainedAt": trained_at,
                "outputs": outputs}
    report = {"outputs": report_outputs,
              "holdout": {"trainRows": len(train_idx), "heldOutRows": len(test_idx),
                          "rule": "every 5th take (by takeId) held out whole"}}
    return artifact, report


def main(argv=None):
    ap = argparse.ArgumentParser(description="Train the KC-1 CULTURE dish-forecast heads (#2571).")
    ap.add_argument("dataset", help="kc-culture-forecast-rows JSON (from buildForecastDataset)")
    here = Path(__file__).resolve().parent
    ap.add_argument("--out", default=str(here / "culture-forecast-model.json"))
    ap.add_argument("--report", default=str(here / "culture-forecast-report.json"))
    args = ap.parse_args(argv)

    try:
        import xgboost  # noqa: F401
    except ImportError:
        print("xgboost is not installed — use the project venv: "
              "~/workspace/.venv-xgb/bin/python", file=sys.stderr)
        return 2

    rows, excluded, data = load_dataset(args.dataset)
    artifact, report = train_on_rows(rows, trained_at=str(data.get("generatedAt") or ""))
    report = {"dataset": {"path": str(args.dataset), "kind": data.get("kind"),
                          "version": data.get("version"),
                          "featuresVersion": data.get("featuresVersion"),
                          "horizonBeats": data.get("horizonBeats"),
                          "rowsTotal": len(data["rows"]), "rowsTrainable": len(rows),
                          "excluded": excluded},
              "hyperparams": {**PARAMS, "numBoostRound": NUM_BOOST_ROUND,
                              "earnIn": {"minRows": EARN_IN_MIN_ROWS,
                                         "minSpearman": EARN_IN_MIN_SPEARMAN},
                              "calibrationBand": CALIBRATION_BAND},
              **report}
    Path(args.out).write_text(json.dumps(artifact, indent=1) + "\n")
    Path(args.report).write_text(json.dumps(report, indent=1) + "\n")

    print(f"culture forecast: {len(rows)} trainable rows, {excluded} excluded")
    for output in OUTPUTS:
        rep = report["outputs"].get(output) or {}
        if rep.get("heldOutSpearman") is None:
            print(f"  {output}: not trained — {rep.get('note', 'no rows')}")
            continue
        line = (f"  {output}: {rep['rowsUsed']} rows, held-out Spearman "
                f"{rep['heldOutSpearman']:.3f}, earn-in {'YES' if rep['earnIn'] else 'no'}")
        if "calibration" in rep:
            cal = rep["calibration"]
            line += (f"; calibration: {cal['withinBand']:.2f} within "
                     f"+-{cal['band']} (MAE {cal['mae']})")
        print(line)
    print(f"  wrote {args.out} + {args.report}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
