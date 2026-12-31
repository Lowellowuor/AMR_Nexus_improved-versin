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

    def test_colab_vocabulary_mapping_and_schema_guard(self) -> None:
        from backend.ml.ncbi_shadow import _encode_features

        poultry_feats = map_payload_to_ncbi_features({
            "pathogen": "Salmonella enterica",
            "specimen_type": "chicken meat",
            "host": "broiler",
            "collection_year": 2024,
        })
        self.assertEqual(poultry_feats["spec_grp"], "meat_poultry")
        self.assertEqual(poultry_feats["sector"], "Animal")
        self.assertEqual(poultry_feats["epi_type"], "environmental/other")
        self.assertEqual(poultry_feats["host_grp"], "poultry")

        stool_feats = map_payload_to_ncbi_features({
            "pathogen": "E. coli",
            "specimen_type": "stool",
            "sector": "Human",
        })
        self.assertEqual(stool_feats["spec_grp"], "stool_gut")
        self.assertEqual(stool_feats["host_grp"], "human")

        wound_feats = map_payload_to_ncbi_features({
            "pathogen": "Staph aureus",
            "specimen_type": "wound swab",
            "sector": "Human",
        })
        self.assertEqual(wound_feats["spec_grp"], "wound_swab")

        dairy_feats = map_payload_to_ncbi_features({
            "pathogen": "Salmonella",
            "specimen_type": "raw milk",
            "host": "bovine",
        })
        self.assertEqual(dairy_feats["spec_grp"], "dairy")
        self.assertEqual(dairy_feats["host_grp"], "cattle")

        with self.assertRaises(KeyError):
            _encode_features({}, {}, stool_feats)

        # Verify legacy mdr_preprocessor fallback still works.
        class _FakePre:
            def transform(self, frame: object) -> list[list[float]]:
                return [[0.0] * 27]

        self.assertEqual(len(_encode_features({"mdr_preprocessor": _FakePre()}, {}, stool_feats)[0]), 27)

    def test_real_artifacts_checksums_verified(self) -> None:
        real_dir = Path("ml/artifacts/ncbi_v1")
        if not (real_dir / "amr_ncbi_model_card.json").exists():
            self.skipTest("ml/artifacts/ncbi_v1 not present")
        status = get_ncbi_shadow_status(enabled=True, artifacts_dir=real_dir)
        self.assertTrue(status["sha256_verified"])
        self.assertTrue(status.get("safe_json_encoder"))
        self.assertEqual(status.get("verified_files_count"), 9)
        self.assertFalse(status["clinical_ready"])
        self.assertIn(status["status"], {"ready", "dependencies_missing"})

    def test_native_booster_proba_helper_without_sklearn(self) -> None:
        from backend.ml.ncbi_shadow import _predict_positive_proba

        class _FakeNpArray:
            def __init__(self, data: object) -> None:
                self._data = data
                self.ndim = 2 if isinstance(data, list) and data and isinstance(data[0], list) else 1
                self.shape = (len(data), len(data[0])) if self.ndim == 2 else (len(data),)

            def reshape(self, _n: int) -> list[float]:
                return list(self._data) if self.ndim == 1 else [v for row in self._data for v in row]

            def __getitem__(self, key: tuple[int, int]) -> float:
                r, c = key
                return float(self._data[r][c])

        class _FakeNp:
            float32 = float

            @staticmethod
            def asarray(val: object, dtype: object = None) -> _FakeNpArray:
                return _FakeNpArray(val)

        class _FakeXgb:
            @staticmethod
            def DMatrix(arr: object) -> object:
                return arr

        class _BinaryBooster:
            def predict(self, _dmat: object) -> list[float]:
                return [0.779]

        class _SoftprobBooster:
            def predict(self, _dmat: object) -> list[list[float]]:
                return [[0.221, 0.779]]

        self.assertAlmostEqual(_predict_positive_proba(_FakeXgb, _FakeNp, _BinaryBooster(), [[0.0] * 27]), 0.779)
        self.assertAlmostEqual(_predict_positive_proba(_FakeXgb, _FakeNp, _SoftprobBooster(), [[0.0] * 27]), 0.779)

    def test_pathogen_mdr_auto_suppression_gates(self) -> None:
        from backend.ml.ncbi_shadow import apply_pathogen_mdr_gate

        ab_prob, ab_gate = apply_pathogen_mdr_gate("Acinetobacter baumannii", 0.812)
        self.assertIsNone(ab_prob)
        self.assertIsNotNone(ab_gate)
        self.assertEqual(ab_gate["status"], "suppressed_low_auroc")
        self.assertIn("antibiogram", ab_gate["fallback_guidance"].lower())

        sal_prob, sal_gate = apply_pathogen_mdr_gate("Salmonella enterica", 0.345)
        self.assertIsNone(sal_prob)
        self.assertIsNotNone(sal_gate)
        self.assertEqual(sal_gate["status"], "suppressed_low_auroc")

        sa_prob, sa_gate = apply_pathogen_mdr_gate("Staphylococcus aureus", 0.192)
        self.assertEqual(sa_prob, 0.192)
        self.assertIsNotNone(sa_gate)
        self.assertEqual(sa_gate["status"], "caution_borderline_auroc")

        for strong in ("Klebsiella pneumoniae", "E.coli and Shigella", "Pseudomonas aeruginosa"):
            prob, gate = apply_pathogen_mdr_gate(strong, 0.779)
            self.assertEqual(prob, 0.779)
            self.assertIsNone(gate)


if __name__ == "__main__":
    unittest.main()
