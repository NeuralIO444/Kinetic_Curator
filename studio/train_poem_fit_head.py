#!/usr/bin/env python3
"""Poem-fit head trainer (#2570, XGBoost expansion draft #3): the offline trainer for the
poem-fit head — poem/stage fit for the standing poem's critical pass (#2151).

    python3 studio/train_poem_fit_head.py train --rows <poemfit-rows.json> --taste <taste.json>
        [--store <dir>] [--force] [--now <iso8601>] [--report <report.json>]

poemFitRows.mjs turns Matt's banked rulings on standing poems (accepts, rejects, answered
revisions) into encoded rows on the fit line (0 = reads empty, 0.5 = fits, 1 = reads
crowded); this trainer fits one gradient-boosted tree head over the poem-fit feature
universe (app/src/curator/poemFitFeatures.mjs) and ships it into taste.json's `poemfit`
section (tasteHead.js's shipped shape) — but only when it earns the slot. The A2 rulings
are the contract, enforced here as they are in train_persona_heads.py:

  Q1  Rows carry only the live-true features (poemFitRows' law); the trainer trains on
      exactly what the rows carry and nothing else.
  Q2  heldOut = Spearman(the head's fit score, the label) on held-out pairings — the label
      IS Matt's label weight on the fit line.
  Q3  The held-out split is BY PAIRING (a formKey is wholly train or wholly held-out —
      rulings on one materialization are not independent evidence), deterministic (a hash
      order over formKeys, stable across runs and machines), ~80/20 with a floor of 30
      held-out rows: below the floor nothing ships that run.
  Q4  Beat-the-old is a strict beat on the SAME held-out slice with the same metric, no
      margin. A first-ever head ships only at heldOut >= 0.3 (HEAD_MIN_FIDELITY); below
      the bar it never enters taste.json — no model is fabricated to fill the slot.
  Q6  labeledRows stamped on the entry counts ALL labeled rows (train + held-out) — the
      app's earn-in gate reads it against the 200-row law, so it must be the whole corpus.

The bands ship with the head, fixed at training time (draft #3's ruled recommendation —
fixed bands keep the request rule auditable): after the fit, the TRAIN slice's scores are
grouped by their labels and each band is the midpoint between neighbouring group means
(empty↔fits fixes the low band, fits↔crowded fixes the high band). A corpus missing any of
the three label groups cannot fix both bands honestly and does not ship.

The watermark rule: the entry is retrained only when its labeled-row count grew since the
last attempt that actually fit a challenger (shipped, rejected, or below the bar); --force
overrides. Floor and no-fit attempts do not move the watermark.

Incumbents are read through a shape gate: the poemfit entry is validated up front against
the app's rules (mirrored below), and an entry that fails is no incumbent — a malformed
entry in the file can never crash a run.

Stdlib for shaping / split / bands / store; xgboost is imported only inside the fit step
(train_persona_heads.py's shape), so CI — which has no xgboost — runs the stdlib selfcheck
with fixture heads of known scores. Head conversion, base-score calibration, the spec walk
and the Spearman rank correlation are curator.py's own functions, imported, so the trainer
can never drift from the pipeline that ships the taste head.

The store lives beside taste.json: <taste dir>/poemfit-heads/v<n>.json holds each shipped
version's entry artifact exactly as written, and history.jsonl logs every train attempt.
Versions are monotonic and never reused: a record's head stamp cites the version, so a
version number must name one artifact forever.
"""
import argparse
import hashlib
import json
import math
import os
import sys
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import curator  # noqa: E402  (stdlib-only at import; xgboost loads lazily inside its fit helpers)

ROWS_FORMAT = "kc-poemfit-rows"
ROWS_VERSION = 1
REPORT_FORMAT = "kc-poemfit-train-report"
REPORT_VERSION = 1
POEMFIT_FEATURES_VERSION = 1
HEAD_MIN_FIDELITY = 0.3  # the A2 earn-in bar (tasteHead.js HEAD_MIN_FIDELITY).
HELDOUT_FLOOR = 30  # Q3: below this many held-out rows, nothing ships that run.
HELDOUT_FRACTION = 0.2  # Q3: ~80/20 by rows.
XGB_ROUNDS = 60
XGB_MAX_DEPTH = 3
XGB_SEED = 2570

# The poem-fit feature universe, mirrored from app/src/curator/poemFitFeatures.mjs
# (poemFitFeatureNames): categoricals first, then num.<key>. A head naming anything
# outside this list is no incumbent and no challenger ships.
POEMFIT_CATEGORICALS = ["poet", "register", "layout", "script", "doctrine"]
POEMFIT_NUMERICS = [
    "lines",
    "words",
    "chars",
    "density",
    "stamps",
    "stagePopulation",
    "populationRatio",
    "dwellMs",
    "typeAreaShare",
    "aspect",
]
POEMFIT_FEATURE_NAMES = POEMFIT_CATEGORICALS + [f"num.{k}" for k in POEMFIT_NUMERICS]

# The fit line's label groups (poemFitRows.mjs POEMFIT_LABELS).
LABEL_EMPTY = 0.0
LABEL_FITS = 0.5
LABEL_CROWDED = 1.0


def canonical(obj):
    """The taste file's canonical write (curator.py's form): sorted keys, indent 1."""
    return json.dumps(obj, indent=1, sort_keys=True)


def utc_now_iso():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


# ── the store ────────────────────────────────────────────────────────────────────


def default_store(taste_path):
    return os.path.join(os.path.dirname(os.path.abspath(taste_path)), "poemfit-heads")


def store_artifact_path(store, version):
    return os.path.join(store, f"v{version}.json")


def stored_versions(store):
    out = []
    if os.path.isdir(store):
        for name in os.listdir(store):
            if name.startswith("v") and name.endswith(".json"):
                try:
                    out.append(int(name[1:-5]))
                except ValueError:
                    pass
    return sorted(out)


def read_history(store):
    path = os.path.join(store, "history.jsonl")
    records = []
    if os.path.exists(path):
        with open(path, encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if line:
                    try:
                        records.append(json.loads(line))
                    except json.JSONDecodeError:
                        pass
    return records


def append_history(store, record):
    os.makedirs(store, exist_ok=True)
    with open(os.path.join(store, "history.jsonl"), "a", encoding="utf-8") as fh:
        fh.write(json.dumps(record, sort_keys=True) + "\n")


def watermark(records):
    """The labeled-row count of the last attempt that actually fit a challenger
    (shipped, rejected, or below the bar) — floor and no-fit attempts never move it."""
    mark = None
    for rec in records:
        if rec.get("event") == "train" and rec.get("verdict") in ("shipped", "rejected", "below-bar"):
            mark = rec.get("labeledRows")
    return mark


# ── the split (Q3) ───────────────────────────────────────────────────────────────


def split_rows(rows):
    """Deterministic by-pairing split. Pairings (formKeys) are ordered by a salted hash,
    then dealt to the held-out side whole until it holds at least max(floor, 20% of rows)
    — one materialization never straddles. Returns (train_idx, held_idx) in row order."""
    labeled = [i for i, r in enumerate(rows) if r.get("weight") != 0]
    by_pairing = {}
    for i in labeled:
        by_pairing.setdefault(rows[i].get("formKey"), []).append(i)
    order = sorted(by_pairing, key=lambda k: hashlib.sha256(f"poemfit:{k}".encode()).hexdigest())
    target = max(HELDOUT_FLOOR, math.ceil(HELDOUT_FRACTION * len(labeled)))
    held = set()
    held_count = 0
    for key in order:
        if held_count >= target:
            break
        held.update(by_pairing[key])
        held_count += len(by_pairing[key])
    train_idx = [i for i in labeled if i not in held]
    held_idx = [i for i in labeled if i in held]
    return train_idx, held_idx


# ── the bands (fixed at training time) ───────────────────────────────────────────


def derive_bands(scored):
    """The two ruled bands from (score, label) pairs on the TRAIN slice: each band is the
    midpoint between neighbouring label-group means (empty↔fits → low, fits↔crowded →
    high). Returns {low, high} or None when a label group is missing or the midpoints do
    not order — a corpus that cannot fix both bands honestly does not ship."""
    groups = {LABEL_EMPTY: [], LABEL_FITS: [], LABEL_CROWDED: []}
    for score, label in scored:
        if label in groups:
            groups[label].append(score)
    if any(not v for v in groups.values()):
        return None
    mean = {k: sum(v) / len(v) for k, v in groups.items()}
    low = (mean[LABEL_EMPTY] + mean[LABEL_FITS]) / 2
    high = (mean[LABEL_FITS] + mean[LABEL_CROWDED]) / 2
    low = min(1.0, max(0.0, low))
    high = min(1.0, max(0.0, high))
    if not low < high:
        return None
    return {"low": round(low, 6), "high": round(high, 6)}


# ── the fit (xgboost lives only here) ────────────────────────────────────────────


def feature_columns(rows, idx):
    """The design-matrix columns for the fit, in curator.convert_xgb_dump's layout:
    categorical terms first (feature_terms' one term rule), then num.* sorted."""
    cats = set()
    nums = set()
    for i in idx:
        feats = rows[i].get("features") or {}
        cats.update(curator.feature_terms(feats))
        for key in feats.get("num") or {}:
            nums.add(f"num.{key}")
    return sorted(cats) + sorted(nums)


def fit_head_xgb(rows, train_idx, columns):
    """Fit one challenger on the train slice and convert it to a spec head (curator's
    converter + calibrator). Labels are the fit line itself (0 / 0.5 / 1) under the
    logistic objective — the head's probability IS the fit score. Returns None when the
    slice cannot carry a fit (a single label value)."""
    import xgboost as xgb  # the fit step is the only place xgboost exists

    def matrix(idxs):
        X, y, w = [], [], []
        for i in idxs:
            feats = rows[i].get("features") or {}
            terms = set(curator.feature_terms(feats))
            num = feats.get("num") or {}
            X.append(
                [
                    (1.0 if col in terms else 0.0)
                    if not col.startswith("num.")
                    else float(num.get(col[4:], 0.0) or 0.0)
                    for col in columns
                ]
            )
            y.append(float(rows[i]["label"]))
            w.append(abs(float(rows[i]["weight"])))
        return X, y, w

    X, y, w = matrix(train_idx)
    if len(set(y)) < 2:
        return None
    dtrain = xgb.DMatrix(X, label=y, weight=w, feature_names=columns)
    params = {
        "objective": "binary:logistic",
        "max_depth": XGB_MAX_DEPTH,
        "eta": 0.15,
        "subsample": 0.9,
        "colsample_bytree": 0.9,
        "seed": XGB_SEED,
        "verbosity": 0,
    }
    booster = xgb.train(params, dtrain, num_boost_round=XGB_ROUNDS)
    dump = [json.loads(s) for s in booster.get_dump(dump_format="json")]
    names, trees = curator.convert_xgb_dump(dump, columns, curator._xgb_gains(booster))
    margins = [float(m) for m in booster.predict(dtrain, output_margin=True)]
    leaf_sums = [curator._spec_leaf_sum(trees, rows[i].get("features") or {}, names) for i in train_idx]
    return {
        "kind": "xgboost-trees",
        "objective": "binary:logistic",
        "baseScore": curator.calibrate_base_score(margins, leaf_sums),
        "fidelity": 0.0,  # stamped by the caller with the held-out score once judged
        "fitOn": len(train_idx),
        "features": names,
        "trees": trees,
    }


def head_scores(head, rows, idx):
    """The head's fit score per row (curator's spec walk — the same walk the app mirrors)."""
    return [curator.score_spec_head(head, rows[i].get("features") or {}) for i in idx]


def heldout_score(head, rows, idx):
    """Q2: Spearman(fit score, label) on the held-out pairings."""
    return curator.spearman(head_scores(head, rows, idx), [float(rows[i]["label"]) for i in idx])


# #2437 — clamp at BOTH ends (train_persona_heads.py's ruling, restated): the trainer
# never stamps a score outside [0, 1]; the app clamps on read as a backstop.
SCORE_EPSILON = 1e-9


def _clamp_stamp(score):
    if abs(score) <= 1:
        return score
    if abs(score) <= 1 + SCORE_EPSILON:
        return math.copysign(1.0, score)
    return score


def _finite(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x)


def _is_int(x):
    return isinstance(x, int) and not isinstance(x, bool)


def _head_ok(head):
    """The app's tree-head shape gate, mirrored: the xgboost-trees kind, the logistic
    objective, features bound to the poem-fit universe, and the artifact bounds
    (≤512 trees, depth ≤6, ≤20000 nodes — curator.spec_head_stats)."""
    if not isinstance(head, dict):
        return False
    if head.get("kind") != "xgboost-trees" or head.get("objective") != "binary:logistic":
        return False
    if not _finite(head.get("baseScore")) or not _finite(head.get("fidelity")):
        return False
    if abs(head["fidelity"]) > 1 + SCORE_EPSILON:
        return False
    features = head.get("features")
    if not isinstance(features, list) or not features:
        return False
    if any(not isinstance(f, str) or f not in POEMFIT_FEATURE_NAMES for f in features):
        return False
    if len(set(features)) != len(features):
        return False
    trees = head.get("trees")
    if not isinstance(trees, list) or not trees:
        return False
    try:
        n_trees, depth, n_nodes = curator.spec_head_stats(head)
    except Exception:
        return False
    return n_trees <= curator.XGB_MAX_TREES and depth <= curator.XGB_MAX_DEPTH and n_nodes <= curator.XGB_MAX_NODES


def incumbent_entry_ok(entry):
    """The app's poemfit entry gate, mirrored (tasteHead.js validatePoemFitSection)."""
    if not isinstance(entry, dict):
        return False
    if not _is_int(entry.get("version")) or entry["version"] < 1:
        return False
    if entry.get("kind") != "poemfit":
        return False
    if not _is_int(entry.get("labeledRows")) or entry["labeledRows"] < 0:
        return False
    if not _finite(entry.get("heldOut")) or abs(entry["heldOut"]) > 1 + SCORE_EPSILON:
        return False
    if entry.get("featuresVersion") != POEMFIT_FEATURES_VERSION:
        return False
    bands = entry.get("bands")
    if not isinstance(bands, dict) or not _finite(bands.get("low")) or not _finite(bands.get("high")):
        return False
    if bands["low"] < 0 or bands["high"] > 1 or not bands["low"] < bands["high"]:
        return False
    return _head_ok(entry.get("head"))


# ── the train pass ───────────────────────────────────────────────────────────────


def train(rows_artifact, taste, taste_path, store, force=False, now=None, fit_fn=None):
    """One training pass. Mutates `taste` only where the head ships; the caller writes the
    file only when the returned report says something shipped (a no-ship run leaves
    taste.json byte-unchanged). fit_fn(rows, train_idx, columns) -> spec head | None is
    injectable for the stdlib selfcheck; the CLI passes fit_head_xgb."""
    if rows_artifact.get("format") != ROWS_FORMAT or rows_artifact.get("version") != ROWS_VERSION:
        raise ValueError(f"not a {ROWS_FORMAT} v{ROWS_VERSION} artifact")
    if rows_artifact.get("featuresVersion") != POEMFIT_FEATURES_VERSION:
        raise ValueError(
            f"rows carry featuresVersion {rows_artifact.get('featuresVersion')}, "
            f"this trainer writes {POEMFIT_FEATURES_VERSION}"
        )
    fit_fn = fit_fn or fit_head_xgb
    now = now or utc_now_iso()
    rows = rows_artifact.get("rows") or []
    history = read_history(store)
    raw_incumbent = taste.get("poemfit") if isinstance(taste.get("poemfit"), dict) else None
    incumbent = raw_incumbent if incumbent_entry_ok(raw_incumbent) else None
    labeled_count = sum(1 for r in rows if r.get("weight") != 0)
    report = {
        "format": REPORT_FORMAT,
        "version": REPORT_VERSION,
        "trainedAt": now,
        "rowsUsed": labeled_count,
        "shipped": False,
    }

    def log(verdict, **extra):
        append_history(store, {"event": "train", "at": now, "verdict": verdict, "labeledRows": labeled_count, **extra})

    if labeled_count == 0:
        report["verdict"] = "no-corpus"
        return report
    mark = watermark(history)
    if not force and mark is not None and labeled_count <= mark:
        report["verdict"] = "skipped-watermark"
        return report
    train_idx, held_idx = split_rows(rows)
    report["trainRows"] = len(train_idx)
    report["heldOutRows"] = len(held_idx)
    if len(held_idx) < HELDOUT_FLOOR or not train_idx:
        report["verdict"] = "heldout-floor"
        log("heldout-floor")
        return report
    columns = feature_columns(rows, train_idx)
    head = fit_fn(rows, train_idx, columns)
    if head is None:
        report["verdict"] = "no-fit"
        log("no-fit")
        return report
    n_trees, depth, n_nodes = curator.spec_head_stats(head)
    if n_trees > curator.XGB_MAX_TREES or depth > curator.XGB_MAX_DEPTH or n_nodes > curator.XGB_MAX_NODES:
        report["verdict"] = "no-fit"
        report["note"] = f"challenger exceeds the artifact bounds ({n_trees} trees, depth {depth}, {n_nodes} nodes)"
        log("no-fit")
        return report
    challenger = heldout_score(head, rows, held_idx)
    incumbent_score = heldout_score(incumbent["head"], rows, held_idx) if incumbent is not None else None
    report["heldOutSpearman"] = challenger
    report["incumbentHeldOut"] = incumbent_score
    if incumbent is None and challenger < HEAD_MIN_FIDELITY:
        report["verdict"] = "below-bar"  # Q4: a first head under the bar never enters taste.json
        log("below-bar", heldOut=challenger)
        return report
    if incumbent is not None and not challenger > incumbent_score:
        report["verdict"] = "rejected"  # Q4: beat-the-old is a strict beat, same slice, no margin
        log("rejected", heldOut=challenger)
        return report
    bands = derive_bands([(s, float(rows[i]["label"])) for i, s in zip(train_idx, head_scores(head, rows, train_idx))])
    if bands is None:
        report["verdict"] = "no-fit"
        report["note"] = "the train slice cannot fix both bands (a label group is missing or the midpoints do not order)"
        log("no-fit")
        return report
    report["bands"] = bands
    # Ship it.
    head = dict(head)
    stamp = _clamp_stamp(challenger)
    head["fidelity"] = stamp
    highest = max([incumbent["version"] if incumbent else 0] + stored_versions(store))
    version = highest + 1
    shipped = {
        "version": version,
        "kind": "poemfit",
        "head": head,
        "bands": bands,
        "labeledRows": labeled_count,  # Q6: ALL labeled rows, train + held-out
        "heldOut": stamp,
        "trainedAt": now,
        "featuresVersion": POEMFIT_FEATURES_VERSION,
    }
    os.makedirs(store, exist_ok=True)
    with open(store_artifact_path(store, version), "w", encoding="utf-8") as fh:
        fh.write(canonical(shipped))
    taste["poemfit"] = shipped
    report["verdict"] = "shipped"
    report["version"] = version
    report["heldOut"] = stamp
    report["shipped"] = True
    log("shipped", heldOut=challenger, version=version)
    return report


def load_json(path):
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def main(argv=None):
    ap = argparse.ArgumentParser(description="Train the poem-fit head (#2570).")
    sub = ap.add_subparsers(dest="cmd", required=True)
    t = sub.add_parser("train")
    t.add_argument("--rows", required=True)
    t.add_argument("--taste", required=True)
    t.add_argument("--store", default=None)
    t.add_argument("--force", action="store_true")
    t.add_argument("--now", default=None)
    t.add_argument("--report", default=None)
    args = ap.parse_args(argv)
    if args.cmd == "train":
        rows_artifact = load_json(args.rows)
        taste = load_json(args.taste)
        store = args.store or default_store(args.taste)
        report = train(rows_artifact, taste, args.taste, store, force=args.force, now=args.now)
        if report["shipped"]:
            with open(args.taste, "w", encoding="utf-8") as fh:
                fh.write(canonical(taste))
        if args.report:
            with open(args.report, "w", encoding="utf-8") as fh:
                fh.write(canonical(report))
        print(json.dumps(report, indent=1, sort_keys=True))
        return 0
    return 2


if __name__ == "__main__":
    sys.exit(main())
