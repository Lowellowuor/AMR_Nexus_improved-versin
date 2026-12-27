"""
Convert `ml/artifacts/ncbi_v1/amr_ncbi_preprocessors.joblib` (pickle) into a
zero-pickle JSON encoder spec (`amr_ncbi_preprocessor.json`) for safer runtime
loading in production.

Run locally with matching training libraries:
    pip install scikit-learn==1.6.1 joblib numpy
    python3 ml/scripts/export_safe_preprocessor.py
"""

from __future__ import annotations

import json
from pathlib import Path

ARTIFACTS_DIR = Path(__file__).resolve().parents[2] / "ml" / "artifacts" / "ncbi_v1"
SRC_JOBLIB = ARTIFACTS_DIR / "amr_ncbi_preprocessors.joblib"
DST_JSON = ARTIFACTS_DIR / "amr_ncbi_preprocessor.json"


def main() -> None:
    import joblib  # type: ignore[import-not-found]

    if not SRC_JOBLIB.exists():
        raise FileNotFoundError(f"Missing {SRC_JOBLIB}")
    bundle = joblib.load(SRC_JOBLIB)
    ohe = bundle["ohe"]
    spec = {
        "schema_version": 1,
        "format": "safe_json_ohe",
        "cat_cols": [str(c) for c in bundle.get("cat_cols", [])],
        "categories": [[str(v) for v in arr] for arr in ohe.categories_],
        "col_medians": [float(v) for v in bundle.get("col_medians", [])],
        "numeric_tail": ["collection_year"],
        "conformal_q90": float(bundle.get("conformal_q90", 0.759)),
    }
    DST_JSON.write_text(json.dumps(spec, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote safe JSON preprocessor spec to {DST_JSON} ({len(spec['col_medians'])} features)")


if __name__ == "__main__":
    main()
