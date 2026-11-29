#!/usr/bin/env python3
"""Train the restage-prediction head (#2569, XGBoost expansion draft #2) from
kc-restage-row labeled rows.

    ~/workspace/.venv-xgb/bin/python studio/train_restage_head.py <rows.json> \
        [--out studio/restage-head-model.json] [--report studio/restage-head-report.json]

The rows are the app's labeled-row collection path (app/src/curator/restageHead.mjs):
one row per dealt scene — {kind 'kc-restage-row', version, featuresVersion, features,
settledRung, rungIndex, source, liveTrue} — the scene's composition at deal time vs the
rung the never-pause ladder (#2536) actually settled on. Only live-true rows train
(A2: the live-true set only); every other row is excluded, never imputed.

HONEST STATE (2026-11-29): the settled-rung label does not exist in telemetry yet,
because the ladder that settles is #2536's and is unbuilt — a take's stress record
(curator/stressRecord.js) is not a settled rung and is never read as one here. This
script is the offline half of the rails: it consumes rows in the shape the collection
path lands, and until rows accrue there is nothing to train and no artifact to ship.
No model is fabricated to fill the slot.

Shape (a sibling of the T4 Governor cost head, studio/train_cost_head.py): scene-level
prediction. Inputs are the dealt scene's composition (recipe mix, node/creature counts,
Look, FX stack) plus the T4 per-recipe cost predictions as features — the universe
declared in app/src/curator/restageFeatures.mjs, restated below and bound exactly.
Output form: rung CLASSIFICATION over the ruled ladder (the ladder consumes rungs,
not milliseconds). The ensemble fits the rung's ordinal position
(rungIndex / (rungs - 1)) under binary:logistic — the taste family's objective, so the
export rides curator.py's distill path (convert_xgb_dump + calibrate_base_score) and
the app walks it with the shared scorer (tasteHead.js scoreTreeHeadWith); the predicted
rung is the nearest rung to the scored position (restageHead.mjs rungForScore).

Held-out score is Spearman against settled rungs (the A2 form: label weights are the
rung indices). The earn-in gate — >= 200 labeled rows AND held-out Spearman >= 0.3 —
is evaluated and REPORTED here, and enforced again app-side (restageHeadEarnedIn);
this script ships the artifact either way, because a below-gate artifact still proves
nothing live: the app refuses to score with it. The draft's no-harm criterion
(time-to-stable-frame must not regress on the stress corpus with the head live) is
recorded in every report as a criterion for the future live wiring — this offline
script cannot and does not claim it.

Everything up to the training section is stdlib-only (curator.py's spearman /
conversion helpers included), so the shaping, filtering and gate math are testable
with no xgboost installed (studio/train_restage_head_selfcheck.py).
"""
import argparse
import json
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import curator  # noqa: E402  (spearman, convert_xgb_dump, calibrate_base_score, score_spec_head)

# ── the artifact contract (mirrors app/src/curator/restageHead.mjs) ───────
RESTAGE_HEAD_KIND = "kc-restage-head"
RESTAGE_HEAD_VERSION = 1
RESTAGE_ROW_KIND = "kc-restage-row"
RESTAGE_ROW_VERSION = 1
RESTAGE_FEATURES_VERSION = 1
XGB_HEAD_KIND = "xgboost-trees"
XGB_OBJECTIVE = "binary:logistic"
MAX_TREES = 512
MAX_DEPTH = 6
MAX_NODES = 20000

# The ruled ladder (#2536, all five questions ruled 2026-11-25): the Governor sheds
# first (tiers, then resolution), node counts thin, directors restage last (thin and
# simplify only — the Look never changes), and the floor is the current scene thinned
# to its skeleton. The classification's classes, in order.
RUNGS = ["full", "governor-tier", "governor-resolution", "node-thin",
         "directors-restage", "floor-skeleton"]

# The feature universe (mirrors app/src/curator/restageFeatures.mjs, binding order:
# categoricals, then `num.<key>` numerics). Training columns bind to exactly this.
RESTAGE_CATEGORICALS = ["look", "voice"]
RESTAGE_NUMERICS = ["recipes", "recipeKinds", "nodes", "creatures", "constructs",
                    "tiles", "fxCount", "fxKinds", "costPredMean", "costPredMax",
                    "costPredSum"]
RESTAGE_FEATURE_NAMES = RESTAGE_CATEGORICALS + [f"num.{k}" for k in RESTAGE_NUMERICS]

# The A2 earn-in law, restated for this head's rows.
MIN_LABELED_ROWS = 200
MIN_HELD_OUT_SPEARMAN = 0.3

# The no-harm criterion the future live wiring must prove (draft #2). Recorded in
# every report; never claimed by this offline script.
NO_HARM_CRITERION = ("with the head live, time-to-stable-frame must not regress on "
                     "the stress corpus (unproven until the #2536 wiring exists)")

# Small-data hyperparameters, in the cost head's idiom: depth 3 / 60 rounds keeps the
# ensemble far inside the artifact bounds while the ordinal target does the work.
PARAMS = {"objective": XGB_OBJECTIVE, "max_depth": 3, "eta": 0.15,
          "min_child_weight": 2, "subsample": 0.9, "colsample_bytree": 0.8,
          "seed": 2569, "verbosity": 0}
NUM_BOOST_ROUND = 60
MIN_TRAINABLE_ROWS = 8


def rung_index(rung) -> int:
    """A rung's index on the ladder, or -1 for any other name."""
    return RUNGS.index(rung) if rung in RUNGS else -1


def rung_target(rung) -> float:
    """The training target: the rung's ordinal position in [0, 1]."""
    return rung_index(rung) / (len(RUNGS) - 1)


def earn_in(labeled_rows: int, held_out_spearman: float) -> bool:
    """The A2 gate, exactly as the app enforces it: >= 200 rows AND >= 0.3."""
    return labeled_rows >= MIN_LABELED_ROWS and held_out_spearman >= MIN_HELD_OUT_SPEARMAN


# ── row loading / filtering (stdlib only) ─────────────────────────────────

def _valid_features(features) -> bool:
    """A row's features speak only the declared universe: categoricals are strings at
    the top level, numerics are finite numbers in the `num` block."""
    if not isinstance(features, dict):
        return False
    for k, v in features.items():
        if k == "num":
            if not isinstance(v, dict):
                return False
            for nk, nv in v.items():
                if f"num.{nk}" not in RESTAGE_FEATURE_NAMES:
                    return False
                if not isinstance(nv, (int, float)) or isinstance(nv, bool):
                    return False
                if not math.isfinite(nv):
                    return False
        elif k in RESTAGE_CATEGORICALS:
            if not isinstance(v, str):
                return False
        else:
            return False
    return True


def filter_rows(raw_rows):
    """Raw parsed rows -> (trainable rows, excluded [{index, reason}]).
    Trainable: the row kind/version, the current features universe, liveTrue is
    exactly True (A2: the live-true set only), a ruled settled rung, and features
    inside the universe. Everything else is excluded, never imputed."""
    rows, excluded = [], []
    for i, r in enumerate(raw_rows):
        reason = None
        if not isinstance(r, dict):
            reason = "not a row object"
        elif r.get("kind") != RESTAGE_ROW_KIND or r.get("version") != RESTAGE_ROW_VERSION:
            reason = "not a kc-restage-row v1"
        elif r.get("featuresVersion") != RESTAGE_FEATURES_VERSION:
            reason = "stale featuresVersion"
        elif r.get("liveTrue") is not True:
            reason = "not live-true (A2 trains on the live-true set only)"
        elif rung_index(r.get("settledRung")) < 0:
            reason = "no ruled settled rung"
        elif not _valid_features(r.get("features")):
            reason = "features outside the declared universe"
        if reason:
            excluded.append({"index": i, "reason": reason})
        else:
            rows.append({"features": r["features"], "settledRung": r["settledRung"],
                         "rungIndex": rung_index(r["settledRung"]),
                         "source": r.get("source") or "live-take"})
    return rows, excluded


def load_rows(path):
    """A rows file -> (trainable rows, excluded, file kind). Accepts a bare list,
    {rows: [...]}, or {kind: 'kc-restage-rows', rows: [...]}."""
    data = json.loads(Path(path).read_text())
    if isinstance(data, list):
        raw, kind = data, "bare-list"
    elif isinstance(data, dict) and isinstance(data.get("rows"), list):
        raw, kind = data["rows"], data.get("kind") or "rows-object"
    else:
        raise ValueError(f"{path}: not a restage rows file (list or {{rows: [...]}})")
    rows, excluded = filter_rows(raw)
    return rows, excluded, kind


# ── feature shaping (stdlib only, in train_cost_head.py's idiom) ──────────

def _spelled(value) -> str:
    if value is True:
        return "true"
    if value is False:
        return "false"
    return str(value)


def design_columns(bags):
    """(declared feature names, design columns): the categorical keys in binding
    order, then the numerics, as the declared features; one-hot 'key=value' term
    columns (sorted), then the numeric columns under their declared names, as
    the design — curator.py's layout, bound to the restage universe only."""
    terms = sorted({f"{k}={_spelled(bag[k])}" for bag in bags
                    for k in RESTAGE_CATEGORICALS if k in bag})
    nums = [f"num.{k}" for k in RESTAGE_NUMERICS]
    return list(RESTAGE_FEATURE_NAMES), terms + nums


def design_matrix(bags, columns):
    """Bags -> numeric matrix rows over the design columns (one-hot membership
    0/1 for term columns, raw values for numeric columns; absent numeric = 0.0,
    the walker's default)."""
    import numpy as np

    X = np.zeros((len(bags), len(columns)))
    for r, bag in enumerate(bags):
        num = bag.get("num") or {}
        for c, colname in enumerate(columns):
            if colname.startswith("num."):
                X[r, c] = float(num.get(colname[4:], 0.0))
            else:
                key, _, value = colname.partition("=")
                if key in bag and _spelled(bag[key]) == value:
                    X[r, c] = 1.0
    return X


def model_stats(head):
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


def held_out_split(rows):
    """A deterministic split: every 5th row (index 4, 9, ...) is held out when
    there are enough rows to hold any out; the rest train. Returns
    (train_rows, held_out_rows)."""
    if len(rows) < 10:
        return list(rows), []
    train = [r for i, r in enumerate(rows) if i % 5 != 4]
    held = [r for i, r in enumerate(rows) if i % 5 == 4]
    return train, held


# ── training (xgboost) ────────────────────────────────────────────────────

def _fit_booster(X, y, columns):
    import xgboost

    d = xgboost.DMatrix(X, label=y, feature_names=columns)
    return xgboost.train(PARAMS, d, num_boost_round=NUM_BOOST_ROUND, verbose_eval=False)


def _export_head(bst, columns, bags, *, fidelity, fit_on):
    """A trained booster -> the artifact's head dict, through curator.py's distill
    path (the taste family's export: convert the dump, calibrate baseScore so the
    exported walk reproduces the booster's margins)."""
    import xgboost

    dump = [json.loads(s) for s in bst.get_dump(dump_format="json", with_stats=True)]
    gains = {}
    try:
        df = bst.trees_to_dataframe()
        for _, row in df.iterrows():
            if row.get("Feature") in (None, "Leaf"):
                continue
            gains.setdefault(int(row["Tree"]), {})[int(row["Node"])] = float(row["Gain"])
    except Exception:
        gains = {}
    names, trees = curator.convert_xgb_dump(dump, columns, gains)
    d = xgboost.DMatrix(design_matrix(bags, columns), feature_names=columns)
    margins = bst.predict(d, output_margin=True)
    leaf_sums = [curator._spec_leaf_sum(trees, bag, names) for bag in bags]
    base = curator.calibrate_base_score([float(m) for m in margins], leaf_sums)
    head = {"kind": XGB_HEAD_KIND, "objective": XGB_OBJECTIVE,
            "baseScore": round(float(base), 6), "fidelity": round(float(fidelity), 4),
            "fitOn": fit_on, "features": list(names), "trees": trees}
    n_trees, depth, nodes = model_stats(head)
    if n_trees > MAX_TREES or depth > MAX_DEPTH or nodes > MAX_NODES:
        raise ValueError(f"exported head exceeds the artifact bounds "
                         f"({n_trees} trees, depth {depth}, {nodes} nodes)")
    return head


def train_on_rows(rows, *, trained_at=""):
    """Train + honestly evaluate. Returns (artifact, report): the held-out
    Spearman comes from a split model walked through the EXPORTED trees (the
    artifact the app would ship, not the booster behind it); the shipped head
    is then refit on every trainable row with that score stamped."""
    bags = [r["features"] for r in rows]
    _, columns = design_columns(bags)
    y = [rung_target(r["settledRung"]) for r in rows]
    import numpy as np

    train_rows, held_rows = held_out_split(rows)
    held_spearman = 0.0
    if held_rows and len(train_rows) >= 2:
        tr_bags = [r["features"] for r in train_rows]
        bst = _fit_booster(design_matrix(tr_bags, columns),
                           np.asarray([rung_target(r["settledRung"]) for r in train_rows]),
                           columns)
        split_head = _export_head(bst, columns, tr_bags, fidelity=0.0, fit_on=len(train_rows))
        preds = [curator.score_spec_head(split_head, r["features"]) for r in held_rows]
        held_spearman = curator.spearman(preds, [r["rungIndex"] for r in held_rows])

    bst = _fit_booster(design_matrix(bags, columns), np.asarray(y), columns)
    head = _export_head(bst, columns, bags, fidelity=held_spearman, fit_on=len(rows))
    n_trees, depth, nodes = model_stats(head)
    artifact = {"kind": RESTAGE_HEAD_KIND, "version": RESTAGE_HEAD_VERSION,
                "head": head, "labeledRows": len(rows),
                "heldOut": round(float(held_spearman), 4),
                "trainedAt": trained_at, "featuresVersion": RESTAGE_FEATURES_VERSION,
                "rungs": list(RUNGS)}
    report = {"rowsUsed": len(rows), "rowsTrain": len(train_rows),
              "rowsHeldOut": len(held_rows),
              "heldOutSpearman": round(float(held_spearman), 4),
              "gate": {"minLabeledRows": MIN_LABELED_ROWS,
                       "minHeldOutSpearman": MIN_HELD_OUT_SPEARMAN,
                       "earnedIn": earn_in(len(rows), held_spearman)},
              "noHarmCriterion": NO_HARM_CRITERION,
              "model": {"trees": n_trees, "maxDepth": depth, "nodes": nodes,
                        "baseScore": head["baseScore"]},
              "features": {"declared": list(RESTAGE_FEATURE_NAMES),
                           "designColumns": len(columns)},
              "rungs": list(RUNGS)}
    return artifact, report


def main(argv=None):
    ap = argparse.ArgumentParser(description="Train the KC-1 restage-prediction head (#2569).")
    ap.add_argument("rows", help="kc-restage-row JSON (from the app's collection path)")
    here = Path(__file__).resolve().parent
    ap.add_argument("--out", default=str(here / "restage-head-model.json"))
    ap.add_argument("--report", default=str(here / "restage-head-report.json"))
    ap.add_argument("--trained-at", default="", help="stamp for the artifact (e.g. 2026-11-29)")
    args = ap.parse_args(argv)

    try:
        import xgboost  # noqa: F401
    except ImportError:
        print("xgboost is not installed — use the project venv: "
              "~/workspace/.venv-xgb/bin/python", file=sys.stderr)
        return 2

    rows, excluded, kind = load_rows(args.rows)
    if len(rows) < MIN_TRAINABLE_ROWS:
        print(f"restage head: only {len(rows)} trainable live-true rows "
              f"({len(excluded)} excluded) — too few to train; no artifact written",
              file=sys.stderr)
        return 2
    artifact, report = train_on_rows(rows, trained_at=args.trained_at)
    report = {"rowsFile": {"path": str(args.rows), "kind": kind,
                           "rowsTotal": len(rows) + len(excluded),
                           "rowsTrainable": len(rows), "excluded": excluded},
              "hyperparams": {**PARAMS, "numBoostRound": NUM_BOOST_ROUND,
                              "target": "rungIndex / (rungs - 1)"},
              **report}
    Path(args.out).write_text(json.dumps(artifact, indent=1) + "\n")
    Path(args.report).write_text(json.dumps(report, indent=1) + "\n")
    g = report["gate"]
    print(f"restage head: {report['rowsUsed']} live-true rows used, "
          f"{report['rowsHeldOut']} held out, held-out Spearman "
          f"{report['heldOutSpearman']:.3f} — gate "
          f"{'OPEN' if g['earnedIn'] else 'CLOSED'} "
          f"(needs >= {g['minLabeledRows']} rows at >= {g['minHeldOutSpearman']})")
    m = report["model"]
    print(f"  model: {m['trees']} trees, depth <= {m['maxDepth']}, {m['nodes']} nodes, "
          f"baseScore {m['baseScore']}")
    print(f"  wrote {args.out} + {args.report}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
