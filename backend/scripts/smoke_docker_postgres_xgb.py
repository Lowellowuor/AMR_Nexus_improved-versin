#!/usr/bin/env python3
"""Live PostgreSQL + XGBoost (.ubj) smoke verification script (P0-10).

Usage:
  # Check prerequisites and verify 9-artifact SHA-256 checksums without requiring Docker:
  python3 backend/scripts/smoke_docker_postgres_xgb.py --check-only

  # Run live against a running Postgres instance (e.g. docker-compose.postgres.yml):
  AMR_DATABASE_URL=postgresql://amr_app:PASSWORD@localhost:5432/amr_nexus \
    python3 backend/scripts/smoke_docker_postgres_xgb.py
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.ml.ncbi_shadow import get_ncbi_shadow_status, predict_ncbi_shadow


def _check_prereqs() -> dict[str, bool]:
    status: dict[str, bool] = {}
    for mod in ("psycopg", "psycopg_pool", "xgboost", "numpy"):
        try:
            __import__(mod)
            status[mod] = True
        except ImportError:
            status[mod] = False
    return status


def main() -> int:
    parser = argparse.ArgumentParser(description="Smoke-test PostgreSQL pool + XGBoost .ubj inference.")
    parser.add_argument("--check-only", action="store_true", help="Report prerequisite availability and verify SHA-256 checksums.")
    parser.add_argument("--dry-run-compose", action="store_true", help="Skip booting compose; test AMR_DATABASE_URL or localhost default.")
    args = parser.parse_args()

    prereqs = _check_prereqs()
    shadow_status = get_ncbi_shadow_status()
    report = {
        "prerequisites": prereqs,
        "ncbi_sha256_verified": bool(shadow_status.get("sha256_verified")),
        "ncbi_artifact_dir": str(shadow_status.get("artifacts_dir", "")),
        "postgres_smoke": "skipped",
        "xgboost_inference_smoke": "skipped",
    }

    if args.check_only:
        print(json.dumps(report, indent=2))
        return 0 if report["ncbi_sha256_verified"] else 1

    missing = [k for k, ok in prereqs.items() if not ok]
    if missing:
        report["error"] = f"Missing runtime packages for live smoke test: {', '.join(missing)}"
        print(json.dumps(report, indent=2))
        return 2

    db_url = (os.environ.get("AMR_DATABASE_URL") or "").strip()
    if not db_url:
        report["error"] = "AMR_DATABASE_URL must be set for live PostgreSQL smoke test."
        print(json.dumps(report, indent=2))
        return 2

    from backend.db_postgres import PostgresDatabaseManager

    mgr = PostgresDatabaseManager(database_url=db_url)
    try:
        mgr.initialize()
        with mgr.transaction() as tx:
            row = tx.execute(
                "SELECT COUNT(*) AS cnt FROM information_schema.tables WHERE table_schema = 'public'"
            ).fetchone()
            table_count = int(row["cnt"]) if row else 0
            tx.execute("SELECT 1")
        report["postgres_smoke"] = "ok"
        report["postgres_public_tables"] = table_count
    finally:
        mgr.close_all()

    os.environ["AMR_NCBI_SHADOW_MODE"] = "true"
    sample = {
        "pathogen": "Klebsiella pneumoniae",
        "sector": "Human",
        "specimen_type": "Blood",
        "infection_origin": "hospital",
        "antibiotic_tested": "Ceftriaxone",
    }
    pred = predict_ncbi_shadow(sample, enabled=True)
    if pred is None or pred.get("status") != "ok" or not pred.get("sha256_verified"):
        report["xgboost_inference_smoke"] = "failed"
        report["xgboost_status"] = None if pred is None else pred.get("status")
        if isinstance(pred, dict) and pred.get("error"):
            report["xgboost_error"] = str(pred["error"])
        print(json.dumps(report, indent=2))
        return 1
    report["xgboost_inference_smoke"] = "ok"
    report["sample_shadow_output"] = {
        "model_id": pred.get("model_id"),
        "clinical_ready": pred.get("clinical_ready"),
        "sha256_verified": pred.get("sha256_verified"),
        "safe_json_encoder": pred.get("safe_json_encoder"),
        "mdr_probability": pred.get("mdr_probability"),
    }
    print(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
