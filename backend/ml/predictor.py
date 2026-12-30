"""
XGBoost ML inference engine, exact TreeSHAP additive explainer, per-agent WISCA
susceptibility predictor, Split-Conformal uncertainty sets, syndrome cost thresholds,
Empirical-Bayes facility recalibration, Isolation Forest OOD detector, and PSI drift.
"""

from __future__ import annotations

import json
import logging
import math
from typing import Any

from backend.config import CHALLENGER_ARTIFACT_PATH, MODEL_ARTIFACT_PATH, MODEL_REGISTRY_PATH
from backend.ml.train_model import (
    SYNDROME_COST_PROFILES,
    extract_feature_vector,
    resolve_syndrome_profile,
)
from backend.ml.xgboost_engine import (
    compute_exact_treeshap,
    predict_xgboost_margin,
    score_isolation_forest,
    sigmoid,
)
from backend.ml.ncbi_shadow import predict_ncbi_shadow
from backend.services.standards import classify_resistance_phenotype

logger = logging.getLogger("amr_nexus.ml")


class ModelUnavailableError(RuntimeError):
    """Raised when the trained ML artifact is missing, unreadable, or incompatible."""

_CACHED_ARTIFACT: dict[str, Any] | None = None


def get_model_artifact(force_reload: bool = False) -> dict[str, Any]:
    global _CACHED_ARTIFACT
    if _CACHED_ARTIFACT is not None and not force_reload:
        return _CACHED_ARTIFACT

    if not MODEL_ARTIFACT_PATH.exists():
        logger.error("Model artifact missing at %s; failing closed (no auto-training on serving path).", MODEL_ARTIFACT_PATH)
        raise ModelUnavailableError(
            "ML model artifact is unavailable. Run offline training CLI (python3 -m backend.ml.train_model) before serving."
        )

    try:
        loaded = json.loads(MODEL_ARTIFACT_PATH.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        logger.error("Model artifact unreadable at %s: %s", MODEL_ARTIFACT_PATH, exc)
        raise ModelUnavailableError("ML model artifact could not be loaded.") from exc

    if (
        loaded.get("model_scope") != "empiric_pre_ast"
        or not loaded.get("trees")
        or not loaded.get("agent_models")
        or not loaded.get("isolation_forest")
        or not loaded.get("conformal_calibration")
    ):
        logger.error(
            "Model artifact at %s is legacy or incomplete (missing required v4.1 keys); failing closed.",
            MODEL_ARTIFACT_PATH,
        )
        raise ModelUnavailableError(
            "ML model artifact is incompatible or incomplete. Run offline training CLI before serving."
        )

    _CACHED_ARTIFACT = loaded
    return _CACHED_ARTIFACT


def get_model_registry() -> list[dict[str, Any]]:
    get_model_artifact()
    if MODEL_REGISTRY_PATH.exists():
        return json.loads(MODEL_REGISTRY_PATH.read_text(encoding="utf-8"))
    return []


def get_challenger_comparison() -> dict[str, Any] | None:
    if not CHALLENGER_ARTIFACT_PATH.exists():
        return None
    try:
        challenger = json.loads(CHALLENGER_ARTIFACT_PATH.read_text(encoding="utf-8"))
        champion = get_model_artifact()
        c_met = champion.get("validation_metrics", {})
        n_met = challenger.get("validation_metrics", {})
        slope = float(n_met.get("calibration_slope", 1.0))
        delta_auroc = round(float(n_met.get("auroc", 0)) - float(c_met.get("auroc", 0)), 4)
        delta_brier = round(float(n_met.get("brier_score", 0)) - float(c_met.get("brier_score", 0)), 4)
        checks = {
            "calibration_slope_ok": 0.85 <= slope <= 1.15,
            "auroc_non_inferior": delta_auroc >= -0.01,
            "brier_acceptable": delta_brier <= 0.01,
        }
        return {
            "has_challenger": True,
            "local_confirmed_used": int(challenger.get("local_confirmed_used", 0)),
            "champion": {"model_id": champion.get("model_id"), "trained_at": champion.get("trained_at"), "metrics": c_met},
            "challenger": {"model_id": challenger.get("model_id"), "trained_at": challenger.get("trained_at"), "metrics": n_met},
            "delta_auroc": delta_auroc,
            "delta_brier": delta_brier,
            "promotion_gate": {"passed": all(checks.values()), "checks": checks},
        }
    except Exception:
        return None


def _confidence_tier(prob: float, conformal_set: list[str] | None = None) -> str:
    if conformal_set and len(conformal_set) == 2:
        return "Borderline"
    if 0.35 <= prob <= 0.65:
        return "Borderline"
    if prob >= 0.78 or prob <= 0.22:
        return "High"
    return "Moderate"


def _compute_data_quality_score(payload: dict[str, Any]) -> int:
    score = 72
    if payload.get("zone_diameter_mm") is not None or payload.get("mic_value") is not None:
        score += 6
    if str(payload.get("esbl_flag", "unknown")) in {"yes", "no"}:
        score += 5
    if str(payload.get("carbapenemase_flag", "unknown")) in {"yes", "no"}:
        score += 5
    if str(payload.get("prior_antibiotic_exposure", "unknown")) in {"yes", "no"}:
        score += 5
    if str(payload.get("infection_origin", "unknown")) in {"community", "hospital"}:
        score += 4
    if payload.get("age_years") is not None:
        score += 3
    return min(100, score)


def predict_agent_susceptibilities(payload: dict[str, Any]) -> list[dict[str, Any]]:
    """
    Runs all 6 pre-AST per-agent XGBoost classifiers to return patient-personalized
    WISCA P(Susceptible | X, Drug_k) probabilities for empiric guidance.
    """
    try:
        artifact = get_model_artifact()
    except Exception:
        return []
    agent_models: dict[str, Any] = artifact.get("agent_models", {})
    if not agent_models:
        return []
    fv = extract_feature_vector(payload)
    out: list[dict[str, Any]] = []
    for drug_name, bundle in agent_models.items():
        p_s = sigmoid(predict_xgboost_margin(bundle, fv))
        pct_s = round(max(4.0, min(98.0, p_s * 100.0)), 1)
        out.append(
            {
                "antibiotic": drug_name,
                "aware_class": str(bundle.get("aware_class", "Watch")),
                "predicted_pct_s": pct_s,
            }
        )
    out.sort(key=lambda item: item["predicted_pct_s"], reverse=True)
    return out


def _rule_based_fallback(payload: dict[str, Any]) -> dict[str, Any]:
    score = 0.24
    contributions: list[dict[str, Any]] = []

    if str(payload.get("esbl_flag", "unknown")).lower() == "yes":
        score += 0.18
        contributions.append({"feature": "prior_esbl_col", "label": "Prior ESBL colonisation / alert", "value": 0.18, "direction": "increases_risk"})
    if str(payload.get("carbapenemase_flag", "unknown")).lower() == "yes":
        score += 0.26
        contributions.append({"feature": "prior_carb_col", "label": "Prior CRE / carbapenemase alert", "value": 0.26, "direction": "increases_risk"})
    if str(payload.get("prior_antibiotic_exposure", "unknown")).lower() == "yes":
        score += 0.16
        contributions.append({"feature": "prior_abx_yes", "label": "Prior antibiotic exposure", "value": 0.16, "direction": "increases_risk"})
    if str(payload.get("infection_origin", "unknown")).lower() == "hospital":
        score += 0.14
        contributions.append({"feature": "hosp_origin", "label": "Hospital-acquired origin", "value": 0.14, "direction": "increases_risk"})
    if "icu" in str(payload.get("ward_type") or "").lower():
        score += 0.12
        contributions.append({"feature": "ward_icu", "label": "Critical care (ICU/NICU) ward", "value": 0.12, "direction": "increases_risk"})
    if not contributions:
        contributions.append({"feature": "baseline", "label": "Community baseline profile", "value": -0.06, "direction": "decreases_risk"})

    prob = round(max(0.05, min(0.96, score)), 2)
    contributions.sort(key=lambda c: abs(c["value"]), reverse=True)
    top = contributions[0]
    syn_key = resolve_syndrome_profile(payload)
    syn_spec = SYNDROME_COST_PROFILES.get(syn_key, SYNDROME_COST_PROFILES["surveillance_default"])
    cost_thr = float(syn_spec["threshold"])
    classification = classify_resistance_phenotype({**payload, "mdr_flag": 1 if prob >= cost_thr else 0})
    conformal_set = ["MDR", "Non-MDR"] if 0.35 <= prob <= 0.65 else (["MDR"] if prob >= 0.5 else ["Non-MDR"])
    return {
        "mdr_probability": prob,
        "empiric_mdr_probability": prob,
        "model_scope": "empiric_pre_ast",
        "mdr_flag": classification["resistance_profile"] in {"MDR", "XDR", "PDR"} or prob >= cost_thr,
        "cost_threshold": cost_thr,
        "syndrome_profile": syn_spec["label"],
        "conformal_set": conformal_set,
        "conformal_abstain": len(conformal_set) == 2,
        "conformal_coverage_target": 0.90,
        "facility_calibration_applied": False,
        "agent_susceptibilities": [],
        "resistance_profile": classification["resistance_profile"],
        "priority_phenotypes": classification["priority_phenotypes"],
        "who_bppl_2024_tier": classification["who_bppl_2024_tier"],
        "confidence_tier": _confidence_tier(prob, conformal_set),
        "shap_top_feature": top["feature"],
        "shap_value": top["value"],
        "shap_summary": "Deterministic clinical fallback estimate (XGBoost artifact unavailable): reflects pre-AST exposure and setting risk.",
        "shap_contributions": contributions[:5],
        "source": "fallback",
        "fallback_used": True,
        "anomaly_score": 0.72 if str(payload.get("carbapenemase_flag", "")).lower() == "yes" else 0.18,
        "anomaly_drivers": ["Fallback clinical heuristic"],
        "data_quality_score": _compute_data_quality_score(payload),
    }


def predict_isolate(payload: dict[str, Any], simulate_fallback: bool = False) -> dict[str, Any]:
    if simulate_fallback:
        return _rule_based_fallback(payload)

    try:
        artifact = get_model_artifact()
    except ModelUnavailableError:
        raise
    except Exception:
        return _rule_based_fallback(payload)

    fv = extract_feature_vector(payload)
    labels: dict[str, str] = artifact.get("feature_labels", {})
    means: dict[str, float] = artifact.get("feature_means", {})
    trees: list[dict[str, Any]] = artifact.get("trees", [])
    platt_slope = float(artifact.get("platt_slope", 1.0))

    # Hierarchical Empirical-Bayes facility baseline logit offset
    fac_name = str(payload.get("facility_name") or "").strip()
    fac_map: dict[str, Any] = artifact.get("facility_recalibration", {})
    fac_entry = fac_map.get(fac_name)
    fac_offset = float(fac_entry.get("logit_offset", 0.0)) if isinstance(fac_entry, dict) else 0.0

    margin = predict_xgboost_margin(artifact, fv) + fac_offset
    raw_prob = max(0.03, min(0.98, sigmoid(margin)))
    prob = round(raw_prob, 2)

    # Exact path-dependent TreeSHAP in calibrated log-odds scaled smoothly to probability impact
    phi_tree = compute_exact_treeshap(trees, fv)
    prob_scale = max(0.14, min(0.26, raw_prob * (1.0 - raw_prob) + 0.10)) * platt_slope

    raw_contribs: list[dict[str, Any]] = []
    for name, phi_logit in phi_tree.items():
        val = round(phi_logit * prob_scale, 2)
        if abs(val) >= 0.02:
            raw_contribs.append(
                {
                    "feature": name,
                    "label": labels.get(name, name),
                    "value": val,
                    "direction": "increases_risk" if val >= 0 else "decreases_risk",
                }
            )

    raw_contribs.sort(key=lambda c: abs(c["value"]), reverse=True)
    top_contribs = raw_contribs[:5] or [
        {"feature": "baseline", "label": "Baseline Kenyan pre-AST profile", "value": -0.05, "direction": "decreases_risk"}
    ]

    top = top_contribs[0]
    sign = "+" if top["value"] >= 0 else ""
    summary = (
        f"TreeSHAP attribution (model behaviour, non-causal): {top['label']} ({sign}{top['value']:.2f}) "
        f"under XGBoost pre-AST model {artifact['model_id']}."
    )

    # Syndrome-specific asymmetric cost threshold
    syn_key = resolve_syndrome_profile(payload)
    syn_table = artifact.get("syndrome_thresholds", SYNDROME_COST_PROFILES)
    syn_spec = syn_table.get(syn_key, SYNDROME_COST_PROFILES["surveillance_default"])
    cost_thr = float(syn_spec.get("threshold", artifact.get("threshold", 0.5)))

    # Split-Conformal Prediction Set (90% guaranteed marginal coverage, missingness-stratified)
    conf_cfg = artifact.get("conformal_calibration", {})
    has_missing = fv.get("age_years") is None or float(fv.get("prior_abx_unknown") or 0.0) > 0.5
    q_conf = float(conf_cfg.get("q_incomplete" if has_missing else "q_complete", 0.65))
    conformal_set: list[str] = []
    if (1.0 - raw_prob) <= q_conf:
        conformal_set.append("MDR")
    if raw_prob <= q_conf:
        conformal_set.append("Non-MDR")
    if not conformal_set:
        conformal_set = ["MDR" if raw_prob >= cost_thr else "Non-MDR"]
    conformal_abstain = len(conformal_set) == 2

    # Unsupervised Isolation Forest OOD Anomaly Detection
    iforest = artifact.get("isolation_forest", {})
    anomaly_score, anomaly_drivers = score_isolation_forest(iforest, fv, means, labels)

    # Per-agent personalized WISCA susceptibility predictions
    agent_susceptibilities = predict_agent_susceptibilities(payload)

    classification = classify_resistance_phenotype({**payload, "mdr_flag": 1 if prob >= cost_thr else 0})

    result = {
        "mdr_probability": prob,
        "empiric_mdr_probability": prob,
        "model_scope": "empiric_pre_ast",
        "mdr_flag": classification["resistance_profile"] in {"MDR", "XDR", "PDR"} or prob >= cost_thr,
        "cost_threshold": cost_thr,
        "syndrome_profile": str(syn_spec.get("label", "General Surveillance")),
        "conformal_set": conformal_set,
        "conformal_abstain": conformal_abstain,
        "conformal_coverage_target": float(conf_cfg.get("target_coverage", 0.90)),
        "facility_calibration_applied": abs(fac_offset) >= 0.005,
        "agent_susceptibilities": agent_susceptibilities,
        "resistance_profile": classification["resistance_profile"],
        "priority_phenotypes": classification["priority_phenotypes"],
        "who_bppl_2024_tier": classification["who_bppl_2024_tier"],
        "confidence_tier": _confidence_tier(prob, conformal_set),
        "shap_top_feature": top["feature"],
        "shap_value": top["value"],
        "shap_summary": summary,
        "shap_contributions": top_contribs,
        "source": "ml",
        "fallback_used": False,
        "anomaly_score": anomaly_score,
        "anomaly_drivers": anomaly_drivers,
        "data_quality_score": _compute_data_quality_score(payload),
    }
    shadow = predict_ncbi_shadow(payload)
    if shadow is not None:
        result["shadow_ncbi_v1"] = shadow
    return result


def _psi(expected: dict[str, float], actual_items: list[str]) -> float:
    total = len(actual_items)
    if total == 0:
        return 0.0
    eps = 0.005
    score = 0.0
    for cat, exp_p in expected.items():
        act_p = sum(1 for x in actual_items if x == cat) / total
        e = max(eps, float(exp_p))
        a = max(eps, float(act_p))
        score += (a - e) * math.log(a / e)
    return round(abs(score), 2)


def compute_psi_drift(predictions: list[dict[str, Any]]) -> list[dict[str, Any]]:
    artifact = get_model_artifact()
    baselines = artifact.get("baseline_distributions", {})

    if not predictions:
        return [
            {"dimension": "Pathogen mix shift (PSI)", "score": 0.0, "warning": 0.15, "critical": 0.25},
            {"dimension": "Antibiotic panel distribution", "score": 0.0, "warning": 0.15, "critical": 0.25},
            {"dimension": "Sector balance (Human/Animal/Env)", "score": 0.0, "warning": 0.15, "critical": 0.25},
            {"dimension": "Prior antibiotic missingness", "score": 0.0, "warning": 0.15, "critical": 0.25},
            {"dimension": "County reporting volume", "score": 0.0, "warning": 0.15, "critical": 0.25},
        ]

    return [
        {"dimension": "Pathogen mix shift (PSI)", "score": _psi(baselines.get("pathogen", {}), [str(p.get("pathogen", "")) for p in predictions]), "warning": 0.15, "critical": 0.25},
        {"dimension": "Antibiotic panel distribution", "score": _psi(baselines.get("antibiotic_class", {}), [str(p.get("antibiotic_class", "")) for p in predictions]), "warning": 0.15, "critical": 0.25},
        {"dimension": "Sector balance (Human/Animal/Env)", "score": _psi(baselines.get("sector", {}), [str(p.get("sector", "")) for p in predictions]), "warning": 0.15, "critical": 0.25},
        {
            "dimension": "Prior antibiotic missingness",
            "score": _psi(
                baselines.get("prior_abx_missing", {}),
                ["missing" if str(p.get("prior_antibiotic_exposure", "unknown")) == "unknown" else "recorded" for p in predictions],
            ),
            "warning": 0.15,
            "critical": 0.25,
        },
        {"dimension": "County reporting volume", "score": _psi(baselines.get("county", {}), [str(p.get("county", "")) for p in predictions]), "warning": 0.15, "critical": 0.25},
    ]
