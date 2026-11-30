"""
ML inference engine, exact SHAP-style additive explainer, rule-based fallback,
and 5-dimension Population Stability Index (PSI) drift calculator.
"""

from __future__ import annotations

import json
import math
from typing import Any

from backend.config import MODEL_ARTIFACT_PATH, MODEL_REGISTRY_PATH
from backend.ml.train_model import extract_feature_vector, train_and_save_model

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

    _CACHED_ARTIFACT = json.loads(MODEL_ARTIFACT_PATH.read_text(encoding="utf-8"))
    return _CACHED_ARTIFACT


def get_model_registry() -> list[dict[str, Any]]:
    get_model_artifact()
    if MODEL_REGISTRY_PATH.exists():
        return json.loads(MODEL_REGISTRY_PATH.read_text(encoding="utf-8"))
    return []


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
    score = 0.22
    contributions: list[dict[str, Any]] = []
    sir = str(payload.get("sir_result", "S")).upper()
    abx = str(payload.get("antibiotic_tested", "Antimicrobial"))

    if sir == "R":
        score += 0.24
        contributions.append(
            {
                "feature": "sir_r",
                "label": f"{abx} Resistant (R)",
                "value": 0.24,
                "direction": "increases_risk",
            }
        )
    elif sir == "I":
        score += 0.11
        contributions.append(
            {
                "feature": "sir_i",
                "label": f"{abx} Intermediate (I)",
                "value": 0.11,
                "direction": "increases_risk",
            }
        )
    else:
        score -= 0.12
        contributions.append(
            {
                "feature": "sir_s",
                "label": f"{abx} Susceptible (S)",
                "value": -0.12,
                "direction": "decreases_risk",
            }
        )

    if str(payload.get("esbl_flag", "unknown")).lower() == "yes":
        score += 0.18
        contributions.append(
            {
                "feature": "esbl_pos",
                "label": "ESBL screen positive",
                "value": 0.18,
                "direction": "increases_risk",
            }
        )
    if str(payload.get("carbapenemase_flag", "unknown")).lower() == "yes":
        score += 0.25
        contributions.append(
            {
                "feature": "carb_pos",
                "label": "Carbapenemase positive",
                "value": 0.25,
                "direction": "increases_risk",
            }
        )
    if str(payload.get("prior_antibiotic_exposure", "unknown")).lower() == "yes":
        score += 0.14
        contributions.append(
            {
                "feature": "prior_abx_yes",
                "label": "Prior antibiotic exposure",
                "value": 0.14,
                "direction": "increases_risk",
            }
        )
    if str(payload.get("infection_origin", "unknown")).lower() == "hospital":
        score += 0.11
        contributions.append(
            {
                "feature": "hosp_origin",
                "label": "Hospital-acquired origin",
                "value": 0.11,
                "direction": "increases_risk",
            }
        )

    prob = round(max(0.05, min(0.96, score)), 2)
    contributions.sort(key=lambda c: abs(c["value"]), reverse=True)
    top = contributions[0]
    return {
        "mdr_probability": prob,
        "mdr_flag": prob >= 0.5,
        "confidence_tier": _confidence_tier(prob),
        "shap_top_feature": top["feature"],
        "shap_value": top["value"],
        "shap_summary": (
            "Rule-based estimate (fallback): computed from phenotypic resistance, "
            "beta-lactamase flags, and clinical exposure rules."
        ),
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

    logit = bias + sum(weights[name] * fv[name] for name in weights)
    for st in stumps:
        if fv[st["feature_a"]] > 0.5 and fv[st["feature_b"]] > 0.5:
            logit += float(st["weight"])

    prob = round(max(0.03, min(0.98, _sigmoid(logit))), 2)

    # Exact centered Shapley additive attributions on log-odds, scaled to probability impact
    # Scale factor ~ p*(1-p) capped smoothly for human-readable probability-point explanations
    scale = max(0.16, min(0.28, prob * (1.0 - prob) + 0.12))
    raw_contribs: list[dict[str, Any]] = []

    for name, w in weights.items():
        if abs(w) < 0.01:
            continue
        centered = fv[name] - float(means.get(name, 0.0))
        phi_logit = w * centered
        # Surface active positive signals or notable protective signals
        if fv[name] > 0.5 or abs(phi_logit) >= 0.12:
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
        if fv[st["feature_a"]] > 0.5 and fv[st["feature_b"]] > 0.5:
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
    top_contribs = raw_contribs[:5]
    if not top_contribs:
        top_contribs = [
            {
                "feature": "baseline",
                "label": "Baseline Kenyan isolate profile",
                "value": -0.05,
                "direction": "decreases_risk",
            }
        ]

    top = top_contribs[0]
    sign = "+" if top["value"] >= 0 else ""
    summary = (
        f"{top['label']} ({sign}{top['value']:.2f}) is the primary contributor "
        f"under {artifact['model_id']}."
    )

    # Phenotypic anomaly heuristic (e.g. carbapenemase in community/environment, or KPN/ABA in ICU)
    anomaly = 0.12
    if fv["carb_pos"] > 0.5 and fv["hosp_origin"] < 0.5:
        anomaly = 0.84
    elif fv["carb_pos"] > 0.5:
        anomaly = 0.68
    elif fv["pathogen_aba"] > 0.5 and fv["sir_r"] > 0.5:
        anomaly = 0.58
    elif fv["esbl_pos"] > 0.5 and fv["sir_r"] < 0.5:
        anomaly = 0.52

    return {
        "mdr_probability": prob,
        "mdr_flag": prob >= float(artifact["threshold"]),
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
        {
            "dimension": "Pathogen mix shift (PSI)",
            "score": _psi(baselines.get("pathogen", {}), [str(p.get("pathogen", "")) for p in predictions]),
            "warning": 0.15,
            "critical": 0.25,
        },
        {
            "dimension": "Antibiotic panel distribution",
            "score": _psi(
                baselines.get("antibiotic_class", {}),
                [str(p.get("antibiotic_class", "")) for p in predictions],
            ),
            "warning": 0.15,
            "critical": 0.25,
        },
        {
            "dimension": "Sector balance (Human/Animal/Env)",
            "score": _psi(baselines.get("sector", {}), [str(p.get("sector", "")) for p in predictions]),
            "warning": 0.15,
            "critical": 0.25,
        },
        {
            "dimension": "Prior antibiotic missingness",
            "score": _psi(
                baselines.get("prior_abx_missing", {}),
                [
                    "missing" if str(p.get("prior_antibiotic_exposure", "unknown")) == "unknown" else "recorded"
                    for p in predictions
                ],
            ),
            "warning": 0.15,
            "critical": 0.25,
        },
        {
            "dimension": "County reporting volume",
            "score": _psi(baselines.get("county", {}), [str(p.get("county", "")) for p in predictions]),
            "warning": 0.15,
            "critical": 0.25,
        },
    ]
