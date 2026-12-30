"""
End-to-end integration & clinical verification test suite for AMR Nexus backend.
Runs against an isolated temporary SQLite database using Python's built-in unittest.
"""

from __future__ import annotations

import json
import os
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path
from typing import Any

_TMP_DIR = tempfile.TemporaryDirectory(prefix="amr_nexus_test_")
_DB_PATH = Path(_TMP_DIR.name) / "test_amr_nexus.db"
_BACKUP_DIR = Path(_TMP_DIR.name) / "backups"

os.environ["AMR_ENV"] = "development"
os.environ["AMR_SEED_DEMO_DATA"] = "true"
os.environ["AMR_DB_PATH"] = str(_DB_PATH)
os.environ["AMR_BACKUP_DIR"] = str(_BACKUP_DIR)
os.environ["AMR_JWT_SECRET"] = "test_secret_key_for_amr_nexus_verification_0123456789"
os.environ["AMR_ALLOWED_ORIGINS"] = "http://localhost:3000,http://localhost:5173"

from backend.db import db_manager  # noqa: E402
from backend.main import AmrRequestHandler  # noqa: E402


class AmrApiIntegrationTests(unittest.TestCase):
    server: ThreadingHTTPServer
    thread: threading.Thread
    base_url: str
    admin_token: str
    viewer_token: str

    @classmethod
    def setUpClass(cls) -> None:
        db_manager.initialize()
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), AmrRequestHandler)
        port = cls.server.server_address[1]
        cls.base_url = f"http://127.0.0.1:{port}"
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

        # Claim first-run admin account via bootstrap endpoint
        status, boot = cls._request("GET", "/api/auth/bootstrap-status")
        assert status == 200 and boot["needs_setup"] is True

        status, created = cls._request(
            "POST",
            "/api/auth/bootstrap-admin",
            body={
                "email": "lead.admin@amrnexus.ke",
                "full_name": "Lead Surveillance Admin",
                "password": "Strong#AmrPassword2026!",
            },
        )
        assert status == 201
        cls.admin_token = created["access_token"]

        # Create a read-only viewer to verify RBAC enforcement
        status, viewer_res = cls._request(
            "POST",
            "/api/admin/users",
            token=cls.admin_token,
            body={
                "email": "observer@amrnexus.ke",
                "full_name": "National Viewer",
                "role": "viewer",
                "password": "Viewer#StrongPass2026!",
            },
        )
        assert status == 201
        # Complete forced temporary password change for viewer
        _, login_v = cls._request(
            "POST",
            "/api/auth/login",
            body={"email": "observer@amrnexus.ke", "password": "Viewer#StrongPass2026!"},
        )
        st_fc, forced_v = cls._request(
            "POST",
            "/api/user/force-change-password",
            token=login_v["access_token"],
            body={"new_password": "Viewer#RotatedPass2026!"},
        )
        assert st_fc == 200 and forced_v["status"] == "password_updated"
        st_lv2, login_v2 = cls._request(
            "POST",
            "/api/auth/login",
            body={"email": "observer@amrnexus.ke", "password": "Viewer#RotatedPass2026!"},
        )
        assert st_lv2 == 200
        cls.viewer_token = login_v2["access_token"]

    @classmethod
    def tearDownClass(cls) -> None:
        cls.server.shutdown()
        cls.server.server_close()
        db_manager.close_all()
        _TMP_DIR.cleanup()

    @classmethod
    def _request(
        cls,
        method: str,
        path: str,
        *,
        token: str | None = None,
        body: dict[str, Any] | None = None,
        headers: dict[str, str] | None = None,
    ) -> tuple[int, Any]:
        raw = json.dumps(body).encode("utf-8") if body is not None else None
        req = urllib.request.Request(f"{cls.base_url}{path}", data=raw, method=method)
        req.add_header("Accept", "application/json")
        if token:
            req.add_header("Authorization", f"Bearer {token}")
        if raw is not None:
            req.add_header("Content-Type", "application/json")
        if headers:
            for k, v in headers.items():
                req.add_header(k, v)
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                text = resp.read().decode("utf-8")
                return resp.status, (json.loads(text) if text else None)
        except urllib.error.HTTPError as err:
            text = err.read().decode("utf-8")
            return err.code, (json.loads(text) if text else None)

    def test_health_readiness_and_bootstrap_lock(self) -> None:
        st_h, health = self._request("GET", "/health")
        self.assertEqual(st_h, 200)
        self.assertEqual(health["status"], "ok")
        self.assertEqual(health["service"], "amr-nexus-python-api")

        st_r, ready = self._request("GET", "/ready")
        self.assertEqual(st_r, 200)
        self.assertEqual(ready["db"], "ok")

        # Bootstrap must be permanently locked after first admin exists
        st_b, _ = self._request(
            "POST",
            "/api/auth/bootstrap-admin",
            body={
                "email": "attacker@example.com",
                "full_name": "Rogue User",
                "password": "Rogue#Password2026!",
            },
        )
        self.assertEqual(st_b, 403)

    def test_cors_preflight_allowlist_and_rejection(self) -> None:
        req_ok = urllib.request.Request(f"{self.base_url}/api/standards", method="OPTIONS")
        req_ok.add_header("Origin", "http://localhost:5173")
        with urllib.request.urlopen(req_ok, timeout=5) as resp:
            self.assertEqual(resp.status, 204)
            self.assertEqual(resp.headers.get("Access-Control-Allow-Origin"), "http://localhost:5173")
            self.assertIn("X-Request-Id", resp.headers.get("Access-Control-Expose-Headers", ""))

        req_bad = urllib.request.Request(f"{self.base_url}/api/standards", method="OPTIONS")
        req_bad.add_header("Origin", "https://untrusted.example.com")
        with urllib.request.urlopen(req_bad, timeout=5) as resp:
            self.assertIsNone(resp.headers.get("Access-Control-Allow-Origin"))

    def _create_verified_user(self, email: str, full_name: str, role: str, password: str) -> str:
        st_u, _ = self._request(
            "POST",
            "/api/admin/users",
            token=self.admin_token,
            body={
                "email": email,
                "full_name": full_name,
                "role": role,
                "password": password,
            },
        )
        self.assertEqual(st_u, 201)
        st_l1, login1 = self._request(
            "POST",
            "/api/auth/login",
            body={"email": email, "password": password},
        )
        self.assertEqual(st_l1, 200)
        rotated = f"{password}_R1!"
        st_fc, forced = self._request(
            "POST",
            "/api/user/force-change-password",
            token=login1["access_token"],
            body={"new_password": rotated},
        )
        self.assertEqual(st_fc, 200)
        self.assertEqual(forced["status"], "password_updated")
        st_l2, login2 = self._request(
            "POST",
            "/api/auth/login",
            body={"email": email, "password": rotated},
        )
        self.assertEqual(st_l2, 200)
        return login2["access_token"]

    def test_rbac_blocks_viewer_writes_and_admin_endpoints(self) -> None:
        analyst_token = self._create_verified_user(
            "analyst.rbac@amrnexus.ke", "Surveillance Analyst", "analyst", "Analyst#Pass2026!"
        )
        clinician_token = self._create_verified_user(
            "clinician.rbac@amrnexus.ke", "County Clinician", "clinician", "Clinician#Pass2026!"
        )

        # 1. Surveillance & Maps: all 4 roles can view
        for tok in (self.admin_token, analyst_token, clinician_token, self.viewer_token):
            st_dash, _ = self._request("GET", "/api/analytics/dashboard_summary", token=tok)
            self.assertEqual(st_dash, 200)

        # 2. Prediction History & Alerts: viewer is read-only; admin/analyst/clinician can read + write
        st_h_v, _ = self._request("GET", "/api/predictions", token=self.viewer_token)
        self.assertEqual(st_h_v, 200)
        st_al_v, _ = self._request("GET", "/api/alerts", token=self.viewer_token)
        self.assertEqual(st_al_v, 200)
        st_sim_v, _ = self._request("POST", "/api/alerts/simulate", token=self.viewer_token)
        self.assertEqual(st_sim_v, 403)
        st_sim_c, _ = self._request("POST", "/api/alerts/simulate", token=clinician_token)
        self.assertEqual(st_sim_c, 201)

        # 3. Predict MDR, Cases, Lab Queue: viewer restricted; admin/analyst/clinician allowed
        st_pred_v, _ = self._request(
            "POST",
            "/api/predict",
            token=self.viewer_token,
            body={"county": "Nairobi", "pathogen": "Escherichia coli"},
        )
        self.assertEqual(st_pred_v, 403)
        st_ast_v, _ = self._request(
            "POST",
            "/api/ast/interpret",
            token=self.viewer_token,
            body={"pathogen": "Escherichia coli", "antibiotic_tested": "Ceftriaxone", "sir_result": "R"},
        )
        self.assertEqual(st_ast_v, 403)
        st_cases_v, _ = self._request("GET", "/api/cases", token=self.viewer_token)
        self.assertEqual(st_cases_v, 403)
        st_lq_v, _ = self._request("GET", "/api/lab-queue", token=self.viewer_token)
        self.assertEqual(st_lq_v, 403)
        st_lq_c, _ = self._request("GET", "/api/lab-queue", token=clinician_token)
        self.assertEqual(st_lq_c, 200)

        # 4. Clinical Guidance & Bulk Import: viewer restricted; clinician/analyst allowed
        st_guid_v, _ = self._request("GET", "/api/guidance", token=self.viewer_token)
        self.assertEqual(st_guid_v, 403)
        st_guid_c, _ = self._request("GET", "/api/guidance", token=clinician_token)
        self.assertEqual(st_guid_c, 200)
        st_dhis_v, _ = self._request("GET", "/api/interop/dhis2-export", token=self.viewer_token)
        self.assertEqual(st_dhis_v, 403)

        # 5. Action Tracker: viewer restricted; clinician/analyst allowed
        st_act_v, _ = self._request("GET", "/api/actions", token=self.viewer_token)
        self.assertEqual(st_act_v, 403)
        st_act_c, _ = self._request("GET", "/api/actions", token=clinician_token)
        self.assertEqual(st_act_c, 200)

        # 6. Data Quality Audits: admin & analyst allowed; clinician & viewer restricted
        st_dq_a, _ = self._request("GET", "/api/analytics/data_quality", token=analyst_token)
        self.assertEqual(st_dq_a, 200)
        st_dq_c, _ = self._request("GET", "/api/analytics/data_quality", token=clinician_token)
        self.assertEqual(st_dq_c, 403)
        st_dq_v, _ = self._request("GET", "/api/analytics/data_quality", token=self.viewer_token)
        self.assertEqual(st_dq_v, 403)

        # 7. Reports & WHO GLASS Exports: all 4 roles can export/preview; viewer cannot write archive snapshots
        for tok in (self.admin_token, analyst_token, clinician_token, self.viewer_token):
            st_rep, _ = self._request("GET", "/api/analytics/report_preview?template=monthly_amr", token=tok)
            self.assertEqual(st_rep, 200)
            st_arch_g, _ = self._request("GET", "/api/reports/archive", token=tok)
            self.assertEqual(st_arch_g, 200)
        st_arch_v, _ = self._request(
            "POST",
            "/api/reports/archive",
            token=self.viewer_token,
            body={"template_id": "monthly_amr", "title": "Viewer Snapshot"},
        )
        self.assertEqual(st_arch_v, 403)

        # 8. Notification Routing & Admin: admin only; analyst, clinician, viewer restricted
        for tok in (analyst_token, clinician_token, self.viewer_token):
            for admin_ep in (
                "/api/admin/users",
                "/api/admin/glass-mappings",
                "/api/admin/glass-mappings/unmapped",
                "/api/notifications/preferences",
                "/api/notifications/status",
                "/api/notifications/log",
                "/api/audit/stats",
            ):
                st_adm, _ = self._request("GET", admin_ep, token=tok)
                self.assertEqual(st_adm, 403, f"Expected 403 on {admin_ep}")
        st_np_admin, _ = self._request("GET", "/api/notifications/preferences", token=self.admin_token)
        self.assertEqual(st_np_admin, 200)

    def test_clsi_intrinsic_rule_and_idempotent_predict(self) -> None:
        st_ast, ast_res = self._request(
            "POST",
            "/api/ast/interpret",
            token=self.admin_token,
            body={
                "pathogen": "Klebsiella pneumoniae",
                "antibiotic_tested": "Ampicillin",
                "antibiotic_class": "Penicillin",
                "sir_result": "S",
                "specimen_type": "Blood",
                "sector": "Human",
            },
        )
        self.assertEqual(st_ast, 200)
        self.assertTrue(ast_res["requires_lab_verification"])
        self.assertTrue(any(f["code"] == "INTRINSIC_RESISTANCE_CONFLICT" for f in ast_res["flags"]))

        idem = "idem_unit_test_001"
        payload = {
            "patient_id_hash": "KE-MRN-TEST-991",
            "county": "Nairobi",
            "sub_county": "Westlands",
            "facility_name": "Kenyatta National Hospital",
            "facility_type": "National Referral Hospital",
            "sector": "Human",
            "specimen_type": "Blood",
            "pathogen": "Klebsiella pneumoniae",
            "test_method": "VITEK 2",
            "antibiotic_tested": "Ceftriaxone",
            "antibiotic_class": "3rd Gen Cephalosporin",
            "sir_result": "R",
            "prior_antibiotic_use": "yes",
            "hospitalization": "yes",
            "ward_type": "ICU",
            "idempotency_key": idem,
        }
        st1, p1 = self._request("POST", "/api/predict", token=self.admin_token, body=payload)
        st2, p2 = self._request("POST", "/api/predict", token=self.admin_token, body=payload)
        self.assertEqual(st1, 201)
        self.assertIn(st2, (200, 201))
        self.assertEqual(p1["id"], p2["id"])
        self.assertIn("shap_contributions", p1)

    def test_antibiogram_guidance_interop_reports_and_ml_endpoints(self) -> None:
        st_ab, ab = self._request(
            "GET",
            "/api/analytics/antibiogram?county=Nairobi&deduplicate=true",
            token=self.admin_token,
        )
        self.assertEqual(st_ab, 200)
        self.assertIn("matrix", ab)

        st_g, guidance = self._request(
            "POST",
            "/api/guidance",
            token=self.admin_token,
            body={
                "syndrome": "UTI",
                "county": "Nairobi",
                "sector": "Human",
                "pathogen": "Escherichia coli",
                "specimen_type": "Urine",
                "renal_impairment": True,
                "age_years": 68,
                "prior_antibiotic_exposure": "yes",
            },
        )
        self.assertEqual(st_g, 200)
        self.assertIn("pk_pd_exclusions", guidance)
        self.assertIn("antibiogram_grounded_options", guidance)
        self.assertIn("personalized_wisca", guidance)
        self.assertGreaterEqual(len(guidance["personalized_wisca"]), 4)
        self.assertTrue(any(opt.get("wisca_predicted_pct_s") is not None for opt in guidance["antibiogram_grounded_options"]))

        st_ews, ews = self._request("GET", "/api/analytics/ews_forecast?county=Nairobi", token=self.admin_token)
        self.assertEqual(st_ews, 200)
        self.assertIn("Multivariate Ridge", ews.get("forecast_model", ""))
        self.assertGreaterEqual(len(ews.get("ml_drivers", [])), 4)

        st_sum_all, sum_all = self._request("GET", "/api/analytics/dashboard_summary", token=self.admin_token)
        st_sum_bld, sum_bld = self._request("GET", "/api/analytics/dashboard_summary?specimen_type=Blood", token=self.admin_token)
        self.assertEqual(st_sum_all, 200)
        self.assertEqual(st_sum_bld, 200)
        self.assertEqual(len(sum_all.get("specimen_breakdown", [])), 4)
        self.assertEqual(sum_bld.get("active_filters", {}).get("specimen_type"), "Blood")
        self.assertLess(sum_bld["total_isolates"], sum_all["total_isolates"])

        st_sites, sites_res = self._request("GET", "/api/analytics/sampling_sites", token=self.admin_token)
        self.assertEqual(st_sites, 200)
        self.assertIn("summary", sites_res)
        self.assertGreaterEqual(sites_res["summary"]["total_sites"], 6)
        self.assertIn("coverage_gaps", sites_res["summary"])
        st_site_new, site_new = self._request(
            "POST",
            "/api/analytics/sampling_sites",
            token=self.admin_token,
            body={
                "name": "Eldoret MTRH Sentinel Lab",
                "county": "Uasin Gishu",
                "sector": "Human",
                "site_type": "Referral Hospital",
            },
        )
        self.assertEqual(st_site_new, 201)
        self.assertTrue(site_new["active"])
        st_site_patch, site_patched = self._request(
            "PATCH",
            f"/api/analytics/sampling_sites/{site_new['id']}",
            token=self.admin_token,
            body={"active": False},
        )
        self.assertEqual(st_site_patch, 200)
        self.assertFalse(site_patched["active"])

        st_dry, dry = self._request(
            "POST",
            "/api/interop/whonet",
            token=self.admin_token,
            body={
                "text": "PATIENT_ID,ORGANISM,SPEC_TYPE,DATE_SPEC,WARD,INSTITUTION,COUNTY,CRO_NM\npt_dry_9,kpn,bl,2026-12-01,ICU,KNH,Nairobi,32",
                "dry_run": True,
            },
        )
        self.assertEqual(st_dry, 200)
        self.assertTrue(dry["dry_run"])
        self.assertGreaterEqual(dry["parsed_count"], 1)

        st_rep, rep = self._request(
            "GET",
            "/api/analytics/report_preview?template=quarterly_policy",
            token=self.admin_token,
        )
        self.assertEqual(st_rep, 200)
        self.assertIn("headline_metrics", rep)

        st_ml, ml_disc = self._request("GET", "/api/ml/discrepancies", token=self.admin_token)
        self.assertEqual(st_ml, 200)
        self.assertIn("dca_curve", ml_disc)
        self.assertIn("retrain_readiness", ml_disc)
        self.assertIn("error_slices", ml_disc)
        self.assertIn("concept_drift", ml_disc)
        self.assertIn("status", ml_disc["concept_drift"])

    def test_xgboost_model_card_treeshap_and_leakage_isolation(self) -> None:
        from backend.ml.predictor import get_model_artifact
        from backend.ml.train_model import extract_feature_vector
        from backend.ml.xgboost_engine import compute_exact_treeshap, expected_tree_value, predict_tree_margin, score_isolation_forest

        st_mc, mc = self._request("GET", "/api/ml/model-card", token=self.admin_token)
        self.assertEqual(st_mc, 200)
        self.assertEqual(mc["model_id"], "amr-xgb-empiric-ke-v4.1")
        self.assertEqual(mc["model_scope"], "empiric_pre_ast")
        self.assertEqual(mc["xgboost_params"]["booster"], "gbtree")
        self.assertEqual(mc["xgboost_params"]["objective"], "binary:logistic")
        self.assertGreaterEqual(mc["xgboost_params"]["n_estimators"], 40)
        vm = mc["validation_metrics"]
        self.assertGreater(vm["auroc"], 0.75)
        self.assertGreater(vm["auprc"], 0.75)
        self.assertLess(vm["ece"], 0.12)
        self.assertGreaterEqual(vm["spatial_cv_auroc"], 0.75)
        self.assertGreater(vm["ipw_auroc"], 0.70)
        self.assertGreaterEqual(vm["calibration_slope"], 0.85)
        self.assertLessEqual(vm["calibration_slope"], 1.15)
        self.assertIn("conformal_calibration", mc)
        self.assertGreaterEqual(mc["conformal_calibration"]["empirical_coverage"], 0.85)
        self.assertIsInstance(mc["conformal_calibration"]["target_coverage"], (int, float))
        self.assertIn("agent_models_summary", mc)
        self.assertEqual(len(mc["agent_models_summary"]), 6)
        for ag in mc["agent_models_summary"]:
            self.assertIsInstance(ag["auroc"], (int, float))
            self.assertIsInstance(ag["brier_score"], (int, float))
            self.assertIsInstance(ag["baseline_pct_s"], (int, float))
        self.assertIn("subgroup_metrics", mc)
        self.assertGreater(len(mc["subgroup_metrics"]), 0)
        for sg in mc["subgroup_metrics"]:
            self.assertIsInstance(sg["auroc"], (int, float))
            self.assertIsInstance(sg["sensitivity"], (int, float))
            self.assertIsInstance(sg["specificity"], (int, float))
        self.assertIn("syndrome_thresholds", mc)
        self.assertGreaterEqual(mc.get("facility_recalibration_count", 0), 1)
        self.assertIn("feature_importance", mc)
        self.assertGreater(len(mc["feature_importance"]), 5)

        # Verify zero AST leakage and syndrome asymmetric thresholds
        base_case = {
            "county": "Kisumu",
            "sub_county": "Kisumu Central",
            "facility_name": "Jaramogi Oginga Odinga TRH",
            "facility_type": "County Referral Hospital",
            "sector": "Human",
            "specimen_type": "Blood",
            "pathogen": "Klebsiella pneumoniae",
            "test_method": "Disk Diffusion",
            "antibiotic_tested": "Ceftriaxone",
            "antibiotic_class": "3rd Gen Cephalosporin",
            "prior_antibiotic_use": "yes",
            "prior_antibiotic_days": 7,
            "hospitalization": "yes",
            "ward_type": "ICU",
            "age_years": 2,
            "esbl_flag": "yes",
        }
        st_s, pred_s = self._request(
            "POST",
            "/api/predict",
            token=self.admin_token,
            body={**base_case, "patient_id_hash": "pt_xgb_leak_s", "sir_result": "S"},
        )
        st_r, pred_r = self._request(
            "POST",
            "/api/predict",
            token=self.admin_token,
            body={**base_case, "patient_id_hash": "pt_xgb_leak_r", "sir_result": "R", "mic_value": 64},
        )
        st_uti, pred_uti = self._request(
            "POST",
            "/api/predict",
            token=self.admin_token,
            body={
                **base_case,
                "patient_id_hash": "pt_xgb_uti",
                "specimen_type": "Urine",
                "ward_type": "OPD",
                "age_years": 32,
                "hospitalization": "no",
                "infection_origin": "community",
                "sir_result": "S",
            },
        )
        st_hosp_uti, pred_hosp_uti = self._request(
            "POST",
            "/api/predict",
            token=self.admin_token,
            body={**base_case, "patient_id_hash": "pt_xgb_hosp_uti", "specimen_type": "Urine", "ward_type": "Medical", "age_years": 32, "sir_result": "S"},
        )
        st_icu, pred_icu = self._request(
            "POST",
            "/api/predict",
            token=self.admin_token,
            body={**base_case, "patient_id_hash": "pt_xgb_icu_adult", "age_years": 54, "sir_result": "S"},
        )
        self.assertEqual(st_s, 201)
        self.assertEqual(st_r, 201)
        self.assertEqual(st_uti, 201)
        self.assertEqual(st_hosp_uti, 201)
        self.assertEqual(st_icu, 201)
        self.assertEqual(pred_s["empiric_mdr_probability"], pred_r["empiric_mdr_probability"])
        self.assertAlmostEqual(pred_s["cost_threshold"], 0.30, places=2)
        self.assertAlmostEqual(pred_icu["cost_threshold"], 0.28, places=2)
        self.assertAlmostEqual(pred_hosp_uti["cost_threshold"], 0.40, places=2)
        self.assertAlmostEqual(pred_uti["cost_threshold"], 0.55, places=2)
        self.assertEqual(len(pred_s["agent_susceptibilities"]), 6)
        self.assertGreaterEqual(len(pred_s["conformal_set"]), 1)
        self.assertIn("TreeSHAP", pred_s["shap_summary"])

        # Verify exact TreeSHAP local accuracy and Isolation Forest scoring on XGBoost artifact
        artifact = get_model_artifact()
        fv = extract_feature_vector({**base_case, "age_years": None, "prior_antibiotic_days": None, "prior_antibiotic_exposure": "unknown"})
        self.assertIsNone(fv["age_years"])
        self.assertEqual(fv["prior_abx_unknown"], 1.0)
        phi = compute_exact_treeshap(artifact["trees"], fv)
        expected_sum = sum(expected_tree_value(t) for t in artifact["trees"])
        raw_margin = sum(predict_tree_margin(t, fv) for t in artifact["trees"])
        self.assertAlmostEqual(expected_sum + sum(phi.values()), raw_margin, places=4)
        iso_score, iso_drivers = score_isolation_forest(
            artifact["isolation_forest"],
            fv,
            artifact.get("feature_means", {}),
            artifact.get("feature_labels", {}),
        )
        self.assertGreaterEqual(iso_score, 0.0)
        self.assertLessEqual(iso_score, 1.0)
        self.assertIsInstance(iso_drivers, list)


if __name__ == "__main__":
    unittest.main()
