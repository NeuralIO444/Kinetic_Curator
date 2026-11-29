#!/usr/bin/env python3
"""Stdlib selfcheck for studio/train_poem_fit_head.py (#2570).

    python3 studio/train_poem_fit_head_selfcheck.py

No xgboost: the fit is injected (train_persona_heads.py's selfcheck shape) with fixture
heads of known scores, so the split, the bands, the ship rule, the watermark and the
report are judged exactly. The fixture head splits on num.density in two steps, so the
three label groups score sigmoid(-2) / sigmoid(0) / sigmoid(+2) — a perfectly separating
head (held-out Spearman 1.0) whose bands must derive to the group-mean midpoints.
"""
import json
import math
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import train_poem_fit_head as tph  # noqa: E402

CHECKS = 0


def ok(name):
    global CHECKS
    CHECKS += 1
    print(f"  ok {CHECKS} — {name}")


def fixture_head(rows, train_idx, columns):
    return {
        "kind": "xgboost-trees",
        "objective": "binary:logistic",
        "baseScore": 0.0,
        "fidelity": 0.0,
        "fitOn": len(train_idx),
        "features": ["num.density"],
        "trees": [
            {
                "f": 0,
                "op": "<",
                "v": 0.25,
                "y": {"leaf": -2.0},
                "n": {"f": 0, "op": "<", "v": 0.5, "y": {"leaf": 0.0}, "n": {"leaf": 2.0}, "gain": 1.0},
                "gain": 1.0,
            }
        ],
    }


def flat_head(rows, train_idx, columns):
    return {
        "kind": "xgboost-trees",
        "objective": "binary:logistic",
        "baseScore": 0.0,
        "fidelity": 0.0,
        "fitOn": len(train_idx),
        "features": ["num.density"],
        "trees": [{"leaf": 0.0}],
    }


def make_rows(n_per_group=70):
    rows = []
    for label, density in ((0.0, 0.1), (0.5, 0.35), (1.0, 0.6)):
        for i in range(n_per_group):
            rows.append(
                {
                    "formKey": f"fk-{label}-{i}",
                    "poetId": "greenleaf",
                    "pieceId": "g1",
                    "features": {"poet": "greenleaf", "num": {"density": density}},
                    "label": label,
                    "weight": 1,
                    "ruling": "accept" if label == 0.5 else "revise",
                    "read": None if label == 0.5 else ("empty" if label == 0.0 else "crowded"),
                }
            )
    return {"format": tph.ROWS_FORMAT, "version": tph.ROWS_VERSION, "featuresVersion": 1, "rows": rows}


def sigmoid(x):
    return 1 / (1 + math.exp(-x))


# ── the split: deterministic, by pairing, floored ─────────────────────────────
rows = make_rows()["rows"]
a_train, a_held = tph.split_rows(rows)
b_train, b_held = tph.split_rows(rows)
assert (a_train, a_held) == (b_train, b_held), "the split is deterministic"
train_keys = {rows[i]["formKey"] for i in a_train}
held_keys = {rows[i]["formKey"] for i in a_held}
assert not train_keys & held_keys, "a pairing never straddles the split"
assert len(a_held) >= tph.HELDOUT_FLOOR, "the held-out floor is dealt first"
ok("split: deterministic hash order over formKeys, by pairing, ≥30 held out")

# ── the bands: group-mean midpoints, or an honest refusal ─────────────────────
scored = [(sigmoid(-2), 0.0), (sigmoid(0), 0.5), (sigmoid(2), 1.0)]
bands = tph.derive_bands(scored)
assert abs(bands["low"] - (sigmoid(-2) + sigmoid(0)) / 2) < 1e-6
assert abs(bands["high"] - (sigmoid(0) + sigmoid(2)) / 2) < 1e-6
assert tph.derive_bands([(0.1, 0.0), (0.9, 1.0)]) is None, "no fits group: no honest bands"
ok("bands: midpoints between the label-group means; a missing group refuses")

# ── a separating head ships, stamped whole ────────────────────────────────────
with tempfile.TemporaryDirectory() as td:
    store = os.path.join(td, "poemfit-heads")
    taste = {"kind": "kc-taste", "version": 1}
    report = tph.train(
        make_rows(), taste, os.path.join(td, "taste.json"), store,
        now="2026-11-29T00:00:00Z", fit_fn=fixture_head,
    )
    assert report["verdict"] == "shipped", report
    assert report["rowsUsed"] == 210 and report["heldOutRows"] >= 30
    assert abs(report["heldOutSpearman"] - 1.0) < 1e-9, "the separating head reads Spearman 1.0 vs the labels"
    entry = taste["poemfit"]
    assert entry["kind"] == "poemfit" and entry["version"] == 1
    assert entry["labeledRows"] == 210, "Q6: labeledRows counts ALL labeled rows"
    assert entry["heldOut"] == 1.0 and entry["featuresVersion"] == 1
    assert abs(entry["bands"]["low"] - (sigmoid(-2) + 0.5) / 2) < 1e-6, "the low band ships with the head"
    assert tph.incumbent_entry_ok(entry), "the shipped entry passes the app's mirrored gate"
    assert os.path.exists(tph.store_artifact_path(store, 1)), "the store keeps the shipped artifact"
    ok("ship: a separating head enters taste.json with bands, the whole-corpus count, and a store artifact")

    # ── the watermark: an ungrown corpus is not retrained ─────────────────────
    report2 = tph.train(
        make_rows(), taste, os.path.join(td, "taste.json"), store,
        now="2026-11-29T01:00:00Z", fit_fn=fixture_head,
    )
    assert report2["verdict"] == "skipped-watermark", report2
    ok("watermark: the same corpus does not retrain without --force")

# ── below the bar, nothing ships — no fabricated model ────────────────────────
with tempfile.TemporaryDirectory() as td:
    store = os.path.join(td, "poemfit-heads")
    taste = {"kind": "kc-taste", "version": 1}
    before = json.dumps(taste, sort_keys=True)
    report = tph.train(
        make_rows(), taste, os.path.join(td, "taste.json"), store,
        now="2026-11-29T00:00:00Z", fit_fn=flat_head,
    )
    assert report["verdict"] == "below-bar", report
    assert report["heldOutSpearman"] == 0.0
    assert json.dumps(taste, sort_keys=True) == before and "poemfit" not in taste, "the taste is untouched"
    ok("below-bar: a flat head (Spearman 0) never enters taste.json")

# ── the floor: too few rows to judge, nothing ships ───────────────────────────
with tempfile.TemporaryDirectory() as td:
    store = os.path.join(td, "poemfit-heads")
    taste = {"kind": "kc-taste", "version": 1}
    report = tph.train(
        make_rows(7), taste, os.path.join(td, "taste.json"), store,
        now="2026-11-29T00:00:00Z", fit_fn=fixture_head,
    )
    assert report["verdict"] == "heldout-floor", report
    assert "poemfit" not in taste
    ok("heldout-floor: 21 rows cannot fill a 30-row held-out slice — nothing ships")

print(f"train_poem_fit_head_selfcheck: OK ({CHECKS} checks)")
