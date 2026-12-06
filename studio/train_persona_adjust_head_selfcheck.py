#!/usr/bin/env python3
"""Stdlib selfcheck for studio/train_persona_adjust_head.py (#2362 slice 2).

    python3 studio/train_persona_adjust_head_selfcheck.py

No xgboost: the fits are injected with fixture heads of known scores, so the row gate,
the by-take split, the ship rule, the per-persona watermark and the report are judged
exactly. The LOIS fixture splits on direction (raise = kept) — a perfectly separating
head (held-out Spearman 1.0). The DAVIS fixture splits on shimmer the wrong way round —
a perfectly anti-separating head (held-out Spearman −1.0) that must stay below the bar.
"""
import json
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import train_persona_adjust_head as tah  # noqa: E402

CHECKS = 0


def ok(name):
    global CHECKS
    CHECKS += 1
    print(f"  ok {CHECKS} — {name}")


def lois_fixture_head(rows, train_idx, columns):
    return {
        "kind": "xgboost-trees",
        "objective": "binary:logistic",
        "baseScore": 0.0,
        "fidelity": 0.0,
        "fitOn": len(train_idx),
        "features": ["direction"],
        "trees": [{"f": 0, "op": "=", "v": "raise", "y": {"leaf": 2.0}, "n": {"leaf": -2.0}, "gain": 1.0}],
    }


def lois_anti_head(rows, train_idx, columns):
    return {
        "kind": "xgboost-trees",
        "objective": "binary:logistic",
        "baseScore": 0.0,
        "fidelity": 0.0,
        "fitOn": len(train_idx),
        "features": ["direction"],
        "trees": [{"f": 0, "op": "=", "v": "lower", "y": {"leaf": 2.0}, "n": {"leaf": -2.0}, "gain": 1.0}],
    }


def davis_anti_head(rows, train_idx, columns):
    return {
        "kind": "xgboost-trees",
        "objective": "binary:logistic",
        "baseScore": 0.0,
        "fidelity": 0.0,
        "fitOn": len(train_idx),
        "features": ["num.shimmer"],
        "trees": [{"f": 0, "op": "<", "v": 0.5, "y": {"leaf": 2.0}, "n": {"leaf": -2.0}, "gain": 1.0}],
    }


def make_row(persona, take, i):
    label = i % 2
    ruling = "kept" if label == 1 else "overridden"
    if persona == "lois":
        features = {
            "parameter": "density",
            "family": "layout",
            "direction": "raise" if label == 1 else "lower",
            "num": {"delta": 0.2 if label == 1 else -0.2},
        }
    else:
        features = {
            "parameter": "marksGlow",
            "family": "marks",
            "direction": "raise",
            "num": {"shimmer": 0.9 if label == 1 else 0.1},
        }
    return {
        "kind": tah.ROW_KIND,
        "version": tah.ROW_VERSION,
        "persona": persona,
        "featuresVersion": 1,
        "features": features,
        "ruling": ruling,
        "label": label,
        "source": "live-take",
        "liveTrue": True,
        "takeSeed": 1000 + take,
    }


def make_rows(n_takes=40, per_take=3):
    rows = []
    for persona in tah.PERSONAS:
        for take in range(n_takes):
            for i in range(per_take):
                rows.append(make_row(persona, take, i))
    return {"format": tah.ROWS_FORMAT, "version": tah.ROWS_VERSION, "featuresVersion": 1, "rows": rows}


def fresh_taste():
    return {"kind": "kc-taste", "version": 1}


# ── the row gate ──────────────────────────────────────────────────────────────
def check_row_gate():
    good = make_row("lois", 0, 1)
    assert tah.row_ok(good)
    foreign = json.loads(json.dumps(good))
    foreign["features"]["num"]["shimmer"] = 0.5  # a DAVIS feature in a LOIS row
    assert not tah.row_ok(foreign)
    mismatched = dict(good, label=0)  # ruling says kept, label says overridden
    assert not tah.row_ok(mismatched)
    assert not tah.row_ok(dict(good, liveTrue=False))
    assert not tah.row_ok(dict(good, persona="carson"))
    ok("the row gate refuses a foreign feature, a label that is not its ruling’s, a non-live-true row, an unknown persona")


# ── the universes ─────────────────────────────────────────────────────────────
def check_universes():
    assert "num.density" in tah.FEATURE_NAMES["lois"]
    assert "num.density" not in tah.FEATURE_NAMES["davis"]
    assert "num.shimmer" in tah.FEATURE_NAMES["davis"]
    assert "num.shimmer" not in tah.FEATURE_NAMES["lois"]
    assert tah.MIN_LABELED_ROWS == 200 and tah.HEAD_MIN_FIDELITY == 0.3
    ok("the mirrored universes are disjoint in their context domains; the A2 gate numbers stand at 200 / 0.3")


# ── the split ─────────────────────────────────────────────────────────────────
def check_split():
    rows = [r for r in make_rows()["rows"] if r["persona"] == "lois"]
    train_idx, held_idx = tah.split_rows(rows, "lois")
    train2, held2 = tah.split_rows(rows, "lois")
    assert (train_idx, held_idx) == (train2, held2), "the split is deterministic"
    assert len(held_idx) >= tah.HELDOUT_FLOOR, "the held-out floor is met"
    train_takes = {rows[i]["takeSeed"] for i in train_idx}
    held_takes = {rows[i]["takeSeed"] for i in held_idx}
    assert not (train_takes & held_takes), "no take straddles the split"
    assert len(train_idx) + len(held_idx) == len(rows)
    ok("the split is deterministic, by take (no straddle), and meets the held-out floor")


# ── the train run: one ships, one stays below the bar (R1) ────────────────────
def check_train_run():
    with tempfile.TemporaryDirectory() as d:
        store = os.path.join(d, "adjust-heads")
        taste = fresh_taste()
        artifact = make_rows()
        report = tah.train(
            artifact,
            taste,
            store,
            now="2026-12-06T00:00:00Z",
            fit_fns={"lois": lois_fixture_head, "davis": davis_anti_head},
        )
        assert report["format"] == tah.REPORT_FORMAT and report["version"] == tah.REPORT_VERSION
        assert report["rowsSeen"] == 240 and report["rowsDropped"] == 0
        lois = report["personas"]["lois"]
        davis = report["personas"]["davis"]
        assert lois["verdict"] == "shipped" and lois["shipped"] is True, lois
        assert lois["heldOutSpearman"] == 1.0, lois
        assert davis["verdict"] == "below-bar" and davis["shipped"] is False, davis
        assert davis["heldOutSpearman"] == -1.0, davis
        assert report["shipped"] is True
        # the taste gained LOIS's entry only — DAVIS's absence is untouched (R1)
        assert set(taste["adjust"].keys()) == {"lois"}
        entry = taste["adjust"]["lois"]
        assert entry["kind"] == "lois" and entry["version"] == 1
        assert entry["labeledRows"] == 120, "Q6: ALL of the persona's labeled rows are stamped"
        assert entry["heldOut"] == 1.0
        assert tah.incumbent_entry_ok(entry, "lois"), "the shipped entry passes the app's mirrored gate"
        assert os.path.exists(tah.store_artifact_path(store, "lois", 1))
        assert not os.path.exists(tah.store_artifact_path(store, "davis", 1))
        history = tah.read_history(store)
        verdicts = {(r["persona"], r["verdict"]) for r in history if r.get("event") == "train"}
        assert ("lois", "shipped") in verdicts and ("davis", "below-bar") in verdicts
        ok("one run, two independent passes: LOIS ships at Spearman 1.0, DAVIS stays below the bar at −1.0, taste gains LOIS only")

        # watermark: the same corpus again fits nothing new for either persona
        report2 = tah.train(
            artifact,
            taste,
            store,
            now="2026-12-07T00:00:00Z",
            fit_fns={"lois": lois_fixture_head, "davis": davis_anti_head},
        )
        assert report2["personas"]["lois"]["verdict"] == "skipped-watermark"
        assert report2["personas"]["davis"]["verdict"] == "skipped-watermark"
        assert taste["adjust"]["lois"]["version"] == 1
        ok("the watermark is per persona: an ungrown corpus is skipped for both, independently")

        # forced, with an anti head against the shipped incumbent: rejected, version stands
        report3 = tah.train(
            artifact,
            taste,
            store,
            force=True,
            now="2026-12-08T00:00:00Z",
            fit_fns={"lois": lois_anti_head, "davis": davis_anti_head},
        )
        assert report3["personas"]["lois"]["verdict"] == "rejected", report3["personas"]["lois"]
        assert taste["adjust"]["lois"]["version"] == 1
        ok("beat-the-old is a strict beat: a worse challenger is rejected and the incumbent stands")


# ── honest states ─────────────────────────────────────────────────────────────
def check_honest_states():
    with tempfile.TemporaryDirectory() as d:
        store = os.path.join(d, "adjust-heads")
        taste = fresh_taste()
        empty = {"format": tah.ROWS_FORMAT, "version": tah.ROWS_VERSION, "featuresVersion": 1, "rows": []}
        report = tah.train(empty, taste, store, fit_fns={"lois": lois_fixture_head, "davis": davis_anti_head})
        assert report["shipped"] is False
        assert report["personas"]["lois"]["verdict"] == "no-corpus"
        assert report["personas"]["davis"]["verdict"] == "no-corpus"
        assert "adjust" not in taste, "a no-corpus run writes nothing"
        ok("zero rows (today's honest state): both personas report no-corpus and the taste is untouched")

        bad = dict(empty, format="kc-something-else")
        try:
            tah.train(bad, fresh_taste(), store)
            raise AssertionError("a foreign rows artifact must raise")
        except ValueError:
            pass
        ok("a rows artifact of the wrong format raises instead of training")

        # a malformed incumbent is no incumbent: the run ships over it as v1
        taste2 = fresh_taste()
        taste2["adjust"] = {"lois": {"kind": "lois", "version": "banana"}}
        report2 = tah.train(
            make_rows(),
            taste2,
            os.path.join(d, "s2"),
            now="2026-12-06T00:00:00Z",
            fit_fns={"lois": lois_fixture_head, "davis": davis_anti_head},
        )
        assert report2["personas"]["lois"]["verdict"] == "shipped"
        assert taste2["adjust"]["lois"]["version"] == 1
        ok("a malformed incumbent entry is no incumbent — the shape gate reads it as absent, never crashes")


def main():
    check_row_gate()
    check_universes()
    check_split()
    check_train_run()
    check_honest_states()
    print(f"train_persona_adjust_head_selfcheck: {CHECKS} checks passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
