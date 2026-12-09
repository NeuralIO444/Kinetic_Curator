#!/usr/bin/env python3
"""Per-persona stage-adjustment head trainer (#2362 slice 2): the offline trainer for the
per-persona heads — one gradient-boosted tree head per director (LOIS, DAVIS), ranking
that persona's candidate stage adjustments (spec #2362, Matt's five rulings, 2026-11-29).

    python3 studio/train_persona_adjust_head.py train --rows <persona-adjust-rows.json> --taste <taste.json>
        [--store <dir>] [--force] [--now <iso8601>] [--report <report.json>]

The rows are the app's labeled-row contract (app/src/curator/tasteHead.js:
personaAdjustRowFromAction / validatePersonaAdjustRow, mirrored below): one row per
executed adjustment from slice 1's attributed action record, joined to Matt's ruling on
it — kept (label 1) or overridden (label 0). Only live-true rows train (A2: the
live-true set only); every other row is excluded, never imputed, and a row whose
features speak outside its persona's universe is refused (domain law, ruling 5).

HONEST STATE (2026-12-09): zero labeled rows exist. The ruling join is built
(studio/personaAdjustRows.mjs, slice 4: conservative labels only, Matt's 2026-12-07
ruling — a lock on the moved parameter or a ledger pass is overridden, a ledger keep
is kept, silence is no row; only LOIS layout-family moves join, so DAVIS moves yield
no rows under the ruling as it stands). No real take has fed the join yet, so there
is still nothing to train and no artifact to ship. No model is fabricated to fill
the slot. The join → trainer → app-readback chain is pinned end to end by
studio/personaAdjustChain.selfcheck.mjs.

The A2 rulings are the contract, enforced here as they are in
train_poem_fit_head.py:

  Q1  Rows carry only the live-true features (the extractor's law); the trainer trains
      on exactly what the rows carry and nothing else.
  Q2  heldOut = Spearman(the head's score, the label) on held-out rows — the label IS
      Matt's ruling weight (kept 1, overridden 0).
  Q3  The held-out split is BY TAKE (a takeSeed is wholly train or wholly held-out —
      rulings inside one take are not independent evidence), deterministic (a hash
      order over take groups, stable across runs and machines), ~80/20 with a floor of
      30 held-out rows: below the floor nothing ships that run. Rows carrying no
      takeSeed form singleton groups of one.
  Q4  Beat-the-old is a strict beat on the SAME held-out slice with the same metric,
      no margin. A first-ever head ships only at heldOut >= 0.3 (HEAD_MIN_FIDELITY);
      below the bar it never enters taste.json.
  Q6  labeledRows stamped on the entry counts ALL of that persona's labeled rows
      (train + held-out) — the app's earn-in gate reads it against the 200-row law.
  R1  (ruling 1) The two heads are separate in everything: separate fits, separate
      held-out scores, separate watermarks, separate store versions. One persona's
      pass never reads, ships or blocks the other's.

The watermark rule (per persona): the entry is retrained only when its labeled-row
count grew since the last attempt that actually fit a challenger (shipped, rejected,
or below the bar); --force overrides. Floor and no-fit attempts do not move it.

Incumbents are read through a shape gate: each persona's adjust entry is validated up
front against the app's rules (mirrored below), and an entry that fails is no
incumbent — a malformed entry in the file can never crash a run.

Stdlib for shaping / split / store; xgboost is imported only inside the fit step
(train_persona_heads.py's shape), so CI — which has no xgboost — runs the stdlib
selfcheck with fixture heads of known scores. Head conversion, base-score
calibration, the spec walk and the Spearman rank correlation are curator.py's own
functions, imported, so the trainer can never drift from the pipeline that ships the
taste head.

The store lives beside taste.json: <taste dir>/adjust-heads/<persona>/v<n>.json holds
each shipped version's entry artifact exactly as written, and
<taste dir>/adjust-heads/history.jsonl logs every train attempt (per persona).
Versions are monotonic per persona and never reused.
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

ROW_KIND = "kc-persona-adjust-row"
ROW_VERSION = 1
ROWS_FORMAT = "kc-persona-adjust-rows"
ROWS_VERSION = 1
REPORT_FORMAT = "kc-persona-adjust-train-report"
REPORT_VERSION = 1
PERSONA_ADJUST_FEATURES_VERSION = 1
HEAD_MIN_FIDELITY = 0.3  # the A2 earn-in bar (tasteHead.js HEAD_MIN_FIDELITY).
MIN_LABELED_ROWS = 200  # the A2 earn-in count (tasteHead.js ADJUST_MIN_LABELED_ROWS, read from EARN_IN_MIN_LABELED_TURNS).
HELDOUT_FLOOR = 30  # Q3: below this many held-out rows, nothing ships that run.
HELDOUT_FRACTION = 0.2  # Q3: ~80/20 by rows.
XGB_ROUNDS = 60
XGB_MAX_DEPTH = 3
XGB_SEED = 2362

PERSONAS = ["lois", "davis"]
RULINGS = {"kept": 1, "overridden": 0}

# The feature universes, mirrored from app/src/curator/personaAdjustFeatures.mjs
# (binding order: categoricals, then num.<key>). A head naming anything outside its
# persona's list is no incumbent and no challenger ships — the two lists share only
# the candidate's own shape; their context domains are disjoint (ruling 5).
CATEGORICALS = ["parameter", "family", "direction"]
MOVE_NUMERICS = ["before", "after", "delta", "absDelta"]
LOIS_NUMERICS = MOVE_NUMERICS + ["density", "compositionPressure", "typeCrowding", "population"]
DAVIS_NUMERICS = MOVE_NUMERICS + ["motionContinuity", "decay", "shimmer"]
FEATURE_NAMES = {
    "lois": CATEGORICALS + [f"num.{k}" for k in LOIS_NUMERICS],
    "davis": CATEGORICALS + [f"num.{k}" for k in DAVIS_NUMERICS],
}


def canonical(obj):
    """The taste file's canonical write (curator.py's form): sorted keys, indent 1."""
    return json.dumps(obj, indent=1, sort_keys=True)


def utc_now_iso():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


# ── the store ────────────────────────────────────────────────────────────────────


def default_store(taste_path):
    return os.path.join(os.path.dirname(os.path.abspath(taste_path)), "adjust-heads")


def persona_store(store, persona):
    return os.path.join(store, persona)


def store_artifact_path(store, persona, version):
    return os.path.join(persona_store(store, persona), f"v{version}.json")


def stored_versions(store, persona):
    out = []
    d = persona_store(store, persona)
    if os.path.isdir(d):
        for name in os.listdir(d):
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


def watermark(records, persona):
    """The labeled-row count of this persona's last attempt that actually fit a
    challenger (shipped, rejected, or below the bar) — floor and no-fit attempts
    never move it, and the other persona's attempts never touch it (R1)."""
    mark = None
    for rec in records:
        if rec.get("event") == "train" and rec.get("persona") == persona and rec.get("verdict") in (
            "shipped",
            "rejected",
            "below-bar",
        ):
            mark = rec.get("labeledRows")
    return mark


# ── the row gate (mirrors validatePersonaAdjustRow) ──────────────────────────────


def _finite(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x)


def _is_int(x):
    return isinstance(x, int) and not isinstance(x, bool)


def row_ok(row):
    """The app's labeled-row gate, mirrored: kind / version / persona / universe
    version / live-true, the label is its ruling's own, and the features speak only
    the persona's declared universe."""
    if not isinstance(row, dict):
        return False
    if row.get("kind") != ROW_KIND or row.get("version") != ROW_VERSION:
        return False
    persona = row.get("persona")
    if persona not in PERSONAS:
        return False
    if row.get("featuresVersion") != PERSONA_ADJUST_FEATURES_VERSION:
        return False
    if row.get("liveTrue") is not True:
        return False
    ruling = row.get("ruling")
    if ruling not in RULINGS or row.get("label") != RULINGS[ruling]:
        return False
    feats = row.get("features")
    if not isinstance(feats, dict):
        return False
    names = set(FEATURE_NAMES[persona])
    for k, v in feats.items():
        if k == "num":
            continue
        if k not in names or not isinstance(v, str):
            return False
    num = feats.get("num")
    if not isinstance(num, dict):
        return False
    for k, v in num.items():
        if f"num.{k}" not in names or not _finite(v):
            return False
    return True


# ── the split (Q3) ────────────────────────────────────────────────────────────────


def split_rows(rows, persona):
    """Deterministic by-take split for one persona's rows. Take groups (by takeSeed;
    a row with no takeSeed is its own group) are ordered by a salted hash, then dealt
    to the held-out side whole until it holds at least max(floor, 20% of rows) — one
    take never straddles. Returns (train_idx, held_idx) in row order."""
    groups = {}
    for i, r in enumerate(rows):
        seed = r.get("takeSeed")
        key = f"take:{seed}" if _is_int(seed) and seed >= 0 else f"row:{i}"
        groups.setdefault(key, []).append(i)
    order = sorted(groups, key=lambda k: hashlib.sha256(f"adjust:{persona}:{k}".encode()).hexdigest())
    target = max(HELDOUT_FLOOR, math.ceil(HELDOUT_FRACTION * len(rows)))
    held = set()
    held_count = 0
    for key in order:
        if held_count >= target:
            break
        held.update(groups[key])
        held_count += len(groups[key])
    train_idx = [i for i in range(len(rows)) if i not in held]
    held_idx = [i for i in range(len(rows)) if i in held]
    return train_idx, held_idx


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


def fit_head_xgb(persona):
    """Build the real fit function for one persona (its own seed — R1)."""

    def fit(rows, train_idx, columns):
        import xgboost as xgb  # the fit step is the only place xgboost exists

        def matrix(idxs):
            X, y = [], []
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
            return X, y

        X, y = matrix(train_idx)
        if len(set(y)) < 2:
            return None
        dtrain = xgb.DMatrix(X, label=y, feature_names=columns)
        params = {
            "objective": "binary:logistic",
            "max_depth": XGB_MAX_DEPTH,
            "eta": 0.15,
            "subsample": 0.9,
            "colsample_bytree": 0.9,
            "seed": XGB_SEED + (0 if persona == "lois" else 1),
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

    return fit


def head_scores(head, rows, idx):
    """The head's score per row (curator's spec walk — the same walk the app mirrors)."""
    return [curator.score_spec_head(head, rows[i].get("features") or {}) for i in idx]


def heldout_score(head, rows, idx):
    """Q2: Spearman(score, label) on the held-out takes."""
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


def _head_ok(head, persona):
    """The app's tree-head shape gate, mirrored: the xgboost-trees kind, the logistic
    objective, features bound to THIS persona's universe, and the artifact bounds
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
    if any(not isinstance(f, str) or f not in FEATURE_NAMES[persona] for f in features):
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


def incumbent_entry_ok(entry, persona):
    """The app's adjust entry gate, mirrored (tasteHead.js validateAdjustSection)."""
    if not isinstance(entry, dict):
        return False
    if not _is_int(entry.get("version")) or entry["version"] < 1:
        return False
    if entry.get("kind") != persona:
        return False
    if not _is_int(entry.get("labeledRows")) or entry["labeledRows"] < 0:
        return False
    if not _finite(entry.get("heldOut")) or abs(entry["heldOut"]) > 1 + SCORE_EPSILON:
        return False
    if entry.get("featuresVersion") != PERSONA_ADJUST_FEATURES_VERSION:
        return False
    return _head_ok(entry.get("head"), persona)


# ── the train pass (one persona — R1: separate in everything) ────────────────────


def train_persona(persona, rows, taste, store, force=False, now=None, fit_fn=None):
    """One persona's training pass over its own rows. Mutates `taste` only where this
    persona's head ships; returns this persona's report section."""
    fit_fn = fit_fn or fit_head_xgb(persona)
    now = now or utc_now_iso()
    history = read_history(store)
    section = taste.get("adjust") if isinstance(taste.get("adjust"), dict) else {}
    raw_incumbent = section.get(persona) if isinstance(section.get(persona), dict) else None
    incumbent = raw_incumbent if incumbent_entry_ok(raw_incumbent, persona) else None
    labeled_count = len(rows)
    report = {"rowsUsed": labeled_count, "shipped": False}

    def log(verdict, **extra):
        append_history(
            store, {"event": "train", "persona": persona, "at": now, "verdict": verdict, "labeledRows": labeled_count, **extra}
        )

    if labeled_count == 0:
        report["verdict"] = "no-corpus"
        return report
    mark = watermark(history, persona)
    if not force and mark is not None and labeled_count <= mark:
        report["verdict"] = "skipped-watermark"
        return report
    train_idx, held_idx = split_rows(rows, persona)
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
    if not _head_ok(head, persona):
        report["verdict"] = "no-fit"
        report["note"] = "challenger fails the app's shape gate (kind / objective / this persona's universe) — shipping it would neutralize the section on load"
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
    # Ship it — this persona's entry only; the other persona's entry is untouched (R1).
    head = dict(head)
    stamp = _clamp_stamp(challenger)
    head["fidelity"] = stamp
    highest = max([incumbent["version"] if incumbent else 0] + stored_versions(store, persona))
    version = highest + 1
    shipped = {
        "version": version,
        "kind": persona,
        "head": head,
        "labeledRows": labeled_count,  # Q6: ALL of this persona's labeled rows, train + held-out
        "heldOut": stamp,
        "trainedAt": now,
        "featuresVersion": PERSONA_ADJUST_FEATURES_VERSION,
    }
    os.makedirs(persona_store(store, persona), exist_ok=True)
    with open(store_artifact_path(store, persona, version), "w", encoding="utf-8") as fh:
        fh.write(canonical(shipped))
    if not isinstance(taste.get("adjust"), dict):
        taste["adjust"] = {}
    taste["adjust"][persona] = shipped
    report["verdict"] = "shipped"
    report["version"] = version
    report["heldOut"] = stamp
    report["shipped"] = True
    log("shipped", heldOut=challenger, version=version)
    return report


def train(rows_artifact, taste, store, force=False, now=None, fit_fns=None):
    """The whole run: the row gate first (invalid rows are dropped and counted, never
    repaired), then one independent pass per persona (R1). Mutates `taste` only where
    a head ships; the caller writes the file only when the report says something
    shipped (a no-ship run leaves taste.json byte-unchanged). fit_fns maps persona ->
    fit function (injected by the stdlib selfcheck); the CLI passes None for the real
    xgboost fits."""
    if rows_artifact.get("format") != ROWS_FORMAT or rows_artifact.get("version") != ROWS_VERSION:
        raise ValueError(f"not a {ROWS_FORMAT} v{ROWS_VERSION} artifact")
    if rows_artifact.get("featuresVersion") != PERSONA_ADJUST_FEATURES_VERSION:
        raise ValueError(
            f"rows carry featuresVersion {rows_artifact.get('featuresVersion')}, "
            f"this trainer writes {PERSONA_ADJUST_FEATURES_VERSION}"
        )
    now = now or utc_now_iso()
    fit_fns = fit_fns or {}
    raw_rows = rows_artifact.get("rows") or []
    valid = [r for r in raw_rows if row_ok(r)]
    by_persona = {p: [r for r in valid if r["persona"] == p] for p in PERSONAS}
    personas = {}
    for persona in PERSONAS:
        personas[persona] = train_persona(
            persona,
            by_persona[persona],
            taste,
            store,
            force=force,
            now=now,
            fit_fn=fit_fns.get(persona),
        )
    return {
        "format": REPORT_FORMAT,
        "version": REPORT_VERSION,
        "trainedAt": now,
        "rowsSeen": len(raw_rows),
        "rowsDropped": len(raw_rows) - len(valid),
        "personas": personas,
        "shipped": any(p["shipped"] for p in personas.values()),
    }


def load_json(path):
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def main(argv=None):
    ap = argparse.ArgumentParser(description="Train the per-persona stage-adjustment heads (#2362).")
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
        report = train(rows_artifact, taste, store, force=args.force, now=args.now)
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
