#!/usr/bin/env python3
"""Paired shadow-prediction vs confirmed lab AST outcome validation harness (P0-10 / P2-5).

Reads predictions from the active database (SQLite or PostgreSQL), pairs rows that have
both a shadow probability and a confirmed lab MDR outcome, and emits AUROC, Brier score,
10-bin ECE, abstention rate, and pre-specified pilot pass-threshold checks without ever
fabricating missing metrics.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.db import db_manager


PILOT_THRESHOLDS = {
    "min_local_temporal_auroc": 0.75,
    "max_ece": 0.05,
    "max_abstention_pct": 25.0,
    "min_per_pathogen_auroc": 0.65,
}


def compute_auroc(labels: list[int], scores: list[float]) -> float | None:
    pos = [s for y, s in zip(labels, scores) if y == 1]
    neg = [s for y, s in zip(labels, scores) if y == 0]
    if not pos or not neg:
        return None
    wins = 0.0
    for p in pos:
        for n in neg:
            if p > n:
                wins += 1.0
            elif p == n:
                wins += 0.5
    return round(wins / (len(pos) * len(neg)), 4)


def compute_brier(labels: list[int], scores: list[float]) -> float | None:
    if not labels:
        return None
    return round(sum((s - y) ** 2 for y, s in zip(labels, scores)) / len(labels), 4)


def compute_ece(labels: list[int], scores: list[float], bins: int = 10) -> float | None:
    n = len(labels)
    if n == 0:
        return None
    ece = 0.0
    for b in range(bins):
        lo = b / bins
        hi = (b + 1) / bins
        idxs = [
            i for i, s in enumerate(scores)
            if (lo <= s < hi) or (b == bins - 1 and s == 1.0)
        ]
        if not idxs:
            continue
        conf = sum(scores[i] for i in idxs) / len(idxs)
        acc = sum(labels[i] for i in idxs) / len(idxs)
        ece += (len(idxs) / n) * abs(acc - conf)
    return round(ece, 4)


def evaluate_pairs(pairs: list[dict[str, Any]]) -> dict[str, Any]:
    labels = [int(p["confirmed_mdr"]) for p in pairs]
    scores = [float(p["shadow_prob"]) for p in pairs]
    abstained = sum(1 for p in pairs if bool(p.get("abstained")))
    abstention_pct = round((abstained / len(pairs)) * 100.0, 2) if pairs else None
    auroc = compute_auroc(labels, scores)
    brier = compute_brier(labels, scores)
    ece = compute_ece(labels, scores)

    by_pathogen: dict[str, list[dict[str, Any]]] = {}
    for p in pairs:
        by_pathogen.setdefault(str(p.get("pathogen") or "unknown"), []).append(p)

    per_pathogen: dict[str, Any] = {}
    per_pathogen_pass = True if by_pathogen else False
    for patho, items in sorted(by_pathogen.items()):
        p_y = [int(i["confirmed_mdr"]) for i in items]
        p_s = [float(i["shadow_prob"]) for i in items]
        p_auc = compute_auroc(p_y, p_s)
        per_pathogen[patho] = {
            "n": len(items),
            "auroc": p_auc,
            "brier": compute_brier(p_y, p_s),
            "ece": compute_ece(p_y, p_s),
        }
        if p_auc is None or p_auc < PILOT_THRESHOLDS["min_per_pathogen_auroc"]:
            per_pathogen_pass = False

    checks = {
        "sufficient_pairs": len(pairs) >= 100,
        "auroc_ok": auroc is not None and auroc >= PILOT_THRESHOLDS["min_local_temporal_auroc"],
        "ece_ok": ece is not None and ece < PILOT_THRESHOLDS["max_ece"],
        "abstention_ok": abstention_pct is not None and abstention_pct < PILOT_THRESHOLDS["max_abstention_pct"],
        "per_pathogen_auroc_ok": per_pathogen_pass,
    }
    return {
        "paired_count": len(pairs),
        "auroc": auroc,
        "brier": brier,
        "ece": ece,
        "abstention_pct": abstention_pct,
        "per_pathogen": per_pathogen,
        "thresholds": PILOT_THRESHOLDS,
        "checks": checks,
        "pilot_ready_for_decide_ai": all(checks.values()),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate paired shadow predictions against confirmed lab AST outcomes.")
    parser.add_argument("--json-out", type=Path, default=None, help="Optional path to write JSON report.")
    args = parser.parse_args()

    db_manager.initialize()
    conn = db_manager.get_connection()
    rows = conn.execute(
        """
        SELECT *
        FROM predictions
        WHERE deleted_at IS NULL AND lab_status = 'confirmed' AND confirmed_mdr IS NOT NULL
        ORDER BY confirmed_at ASC
        """
    ).fetchall()

    pairs = []
    for r in rows:
        keys = set(r.keys())
        if r["mdr_probability"] is None:
            continue
        abstained = (
            bool(r["conformal_abstain"])
            if "conformal_abstain" in keys
            else (str(r["confidence_tier"] or "") == "Borderline" if "confidence_tier" in keys else False)
        )
        pairs.append(
            {
                "id": r["id"],
                "pathogen": r["pathogen"],
                "shadow_prob": float(r["mdr_probability"]),
                "confirmed_mdr": int(r["confirmed_mdr"]),
                "abstained": abstained,
            }
        )
    report = evaluate_pairs(pairs)
    rendered = json.dumps(report, indent=2)
    if args.json_out:
        args.json_out.parent.mkdir(parents=True, exist_ok=True)
        args.json_out.write_text(rendered + "\n", encoding="utf-8")
    print(rendered)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
