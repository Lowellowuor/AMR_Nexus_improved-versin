"""Unit tests for the lazy, SHA-256-verified NCBI shadow-mode wrapper."""

from __future__ import annotations

import hashlib
import json
import tempfile
import unittest
from pathlib import Path

from backend.ml.ncbi_shadow import (
    apply_wisca_safety_gates,
    get_ncbi_shadow_status,
    map_payload_to_ncbi_features,
    predict_ncbi_shadow,
)


class NcbiShadowModeTests(unittest.TestCase):
    def test_disabled_by_default_returns_none(self) -> None:
        self.assertIsNone(predict_ncbi_shadow({"pathogen": "Klebsiella pneumoniae"}, enabled=False))
        status = get_ncbi_shadow_status(enabled=False)
        self.assertEqual(status["status"], "disabled")
        self.assertFalse(status["clinical_ready"])

    def test_missing_artifacts_degrades_gracefully(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            res = predict_ncbi_shadow(
                {"pathogen": "Klebsiella pneumoniae"},
                enabled=True,
                artifacts_dir=Path(tmp),
            )
            self.assertIsNotNone(res)
            self.assertEqual(res["status"], "artifacts_missing")
            self.assertFalse(res["clinical_ready"])

    def test_checksum_mismatch_blocks_loading(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            bad_bin = d / "amr_ncbi_mdr_portable.ubj"
            bad_bin.write_bytes(b"corrupted")
            (d / "amr_ncbi_preprocessors.joblib").write_bytes(b"stub")
            card = {
                "model_id": "amr-ncbi-xgb-portable-v1",
                "artifact_file": "amr_ncbi_mdr_portable.ubj",
                "artifact_sha256": hashlib.sha256(b"expected").hexdigest(),
                "wisca_models": [],
            }
            (d / "amr_ncbi_model_card.json").write_text(json.dumps(card), encoding="utf-8")
            status = get_ncbi_shadow_status(enabled=True, artifacts_dir=d)
            self.assertEqual(status["status"], "checksum_mismatch")
            self.assertFalse(status["sha256_verified"])

    def test_feature_mapping_and_wisca_safety_gates(self) -> None:
        feats = map_payload_to_ncbi_features({
            "pathogen": "E. coli",
            "sector": "Human",
            "specimen_type": "Blood culture",
            "infection_origin": "hospital",
            "collection_date": "2025-07-10",
        })
        self.assertEqual(feats["taxgroup"], "E.coli and Shigella")
        self.assertEqual(feats["spec_grp"], "blood")
        self.assertEqual(feats["sector"], "Human")
        self.assertEqual(feats["collection_year"], 2025.0)

        ab_scores, ab_flags = apply_wisca_safety_gates(
            "Acinetobacter baumannii",
            {"Piperacillin-Tazobactam": 41.8, "Meropenem": 58.9},
        )
        self.assertIsNone(ab_scores["Piperacillin-Tazobactam"])
        self.assertEqual(ab_flags["Piperacillin-Tazobactam"]["status"], "suppressed_low_auroc")
        self.assertEqual(ab_scores["Meropenem"], 58.9)

        kp_scores, kp_flags = apply_wisca_safety_gates(
            "Klebsiella pneumoniae",
            {"Ceftriaxone": 8.0},
        )
        self.assertEqual(kp_scores["Ceftriaxone"], 8.0)
        self.assertEqual(kp_flags["Ceftriaxone"]["status"], "caution_low_auroc")


if __name__ == "__main__":
    unittest.main()
