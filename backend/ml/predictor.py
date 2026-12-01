"""
ML inference engine, exact SHAP-style additive explainer, deterministic AST classification
separator, rule-based fallback, and 5-dimension Population Stability Index (PSI) drift calculator.
"""

from __future__ import annotations

import json
import math
from typing import Any

from backend.config import CHALLENGER_ARTIFACT_PATH, MODEL_ARTIFACT_PATH, MODEL_REGISTRY_PATH
from backend.ml.train_model import extract_feature_vector, train_and_save_model
from backend.services.standards import classify_resistance_phenotype

_CACHED_ARTIFACT: dict[str, Any] | None = None


def _sigmoid(z: float) -> float:
    if z >= 0:
        ez = math.exp(-z)
        return 1.0 / (1.0 + ez)
    ez = math.exp(z)
    return ez / (1.0 + ez)


def get_model_artifact(force_reload: bool = False) -> dict[str, Any]:
    global _CACHED_ARTIFACT
    if _CACHED_ARTIFACT is not None and not force_reload:
        return _CACHED_ARTIFACT

    if not MODEL_ARTIFACT_PATH.exists():
        _CACHED_ARTIFACT = train_and_save_model(MODEL_ARTIFACT_PATH)
        return _CACHED_ARTIFACT

    loaded = json.loads(MODEL_ARTIFACT_PATH.read_text(encoding="utf-8"))
    # Auto-upgrade legacy leaked artifact schema cleanly to v3.0 pre-AST schema
    if loaded.get("model_scope") != "empiric_pre_ast":
        _CACHED_ARTIFACT = train_and_save_model(MODEL_ARTIFACT_PATH)
        return _CACHED_ARTIFACT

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


def _confidence_tier(prob: float) -> str:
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
    classification = classify_resistance_phenotype({**payload, "mdr_flag": 1 if prob >= 0.5 else 0})
    return {
        "mdr_probability": prob,
        "empiric_mdr_probability": prob,
        "model_scope": "empiric_pre_ast",
        "mdr_flag": classification["resistance_profile"] in {"MDR", "XDR", "PDR"} or prob >= 0.5,
        "resistance_profile": classification["resistance_profile"],
        "priority_phenotypes": classification["priority_phenotypes"],
        "who_bppl_2024_tier": classification["who_bppl_2024_tier"],
        "confidence_tier": _confidence_tier(prob),
        "shap_top_feature": top["feature"],
        "shap_value": top["value"],
        "shap_summary": "Deterministic clinical fallback estimate (model unavailable): reflects pre-AST exposure and setting risk.",
        "shap_contributions": contributions[:5],
        "source": "fallback",
        "fallback_used": True,
        "anomaly_score": 0.72 if str(payload.get("carbapenemase_flag", "")).lower() == "yes" else 0.18,
        "data_quality_score": _compute_data_quality_score(payload),
    }


def predict_isolate(payload: dict[str, Any], simulate_fallback: bool = False) -> dict[str, Any]:
    if simulate_fallback:
        return _rule_based_fallback(payload)

    try:
        artifact = get_model_artifact()
    except Exception:
        return _rule_based_fallback(payload)

    fv = extract_feature_vector(payload)
    weights: dict[str, float] = artifact["weights"]
    means: dict[str, float] = artifact["feature_means"]
    labels: dict[str, str] = artifact["feature_labels"]
    bias: float = float(artifact["bias"])
    stumps: list[dict[str, Any]] = artifact["interaction_stumps"]

    logit = bias + sum(weights.get(name, 0.0) * fv.get(name, 0.0) for name in weights)
    for st in stumps:
        if fv.get(st["feature_a"], 0.0) > 0.5 and fv.get(st["feature_b"], 0.0) > 0.5:
            logit += float(st["weight"])

    prob = round(max(0.03, min(0.98, _sigmoid(logit))), 2)
    scale = max(0.16, min(0.28, prob * (1.0 - prob) + 0.12))
    raw_contribs: list[dict[str, Any]] = []

    for name, w in weights.items():
        if abs(w) < 0.01:
            continue
        centered = fv.get(name, 0.0) - float(means.get(name, 0.0))
        phi_logit = w * centered
        if fv.get(name, 0.0) > 0.5 or abs(phi_logit) >= 0.12:
            val = round(phi_logit * scale, 2)
            if abs(val) >= 0.02:
                raw_contribs.append(
                    {
                        "feature": name,
                        "label": labels.get(name, name),
                        "value": val,
                        "direction": "increases_risk" if val >= 0 else "decreases_risk",
                    }
                )

    for st in stumps:
        if fv.get(st["feature_a"], 0.0) > 0.5 and fv.get(st["feature_b"], 0.0) > 0.5:
            val = round(float(st["weight"]) * scale, 2)
            if abs(val) >= 0.02:
                raw_contribs.append(
                    {
                        "feature": st["id"],
                        "label": st["label"],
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
        f"SHAP attribution (model behaviour, non-causal): {top['label']} ({sign}{top['value']:.2f}) "
        f"under pre-AST model {artifact['model_id']}."
    )

    classification = classify_resistance_phenotype({**payload, "mdr_flag": 1 if prob >= float(artifact["threshold"]) else 0})
    sir = str(payload.get("sir_result", "S")).upper()

    anomaly = 0.12
    if fv.get("prior_carb_col", 0.0) > 0.5 and fv.get("hosp_origin", 0.0) < 0.5:
        anomaly = 0.84
    elif fv.get("prior_carb_col", 0.0) > 0.5:
        anomaly = 0.68
    elif fv.get("pathogen_aba", 0.0) > 0.5 and sir == "R":
        anomaly = 0.58
    elif fv.get("prior_esbl_col", 0.0) > 0.5 and sir == "S":
        anomaly = 0.52

    return {
        "mdr_probability": prob,
        "empiric_mdr_probability": prob,
        "model_scope": "empiric_pre_ast",
        "mdr_flag": classification["resistance_profile"] in {"MDR", "XDR", "PDR"} or prob >= float(artifact["threshold"]),
        "resistance_profile": classification["resistance_profile"],
        "priority_phenotypes": classification["priority_phenotypes"],
        "who_bppl_2024_tier": classification["who_bppl_2024_tier"],
        "confidence_tier": _confidence_tier(prob),
        "shap_top_feature": top["feature"],
        "shap_value": top["value"],
        "shap_summary": summary,
        "shap_contributions": top_contribs,
        "source": "ml",
        "fallback_used": False,
        "anomaly_score": round(anomaly, 2),
        "data_quality_score": _compute_data_quality_score(payload),
    }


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
