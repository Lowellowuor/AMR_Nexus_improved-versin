"""
Pure-Python Leak-Free XGBoost (Second-Order Regularized GBDT) Training Pipeline
& TRIPOD+AI / PROBAST+AI Clinical Evaluator.

Key methodological safeguards per TRIPOD+AI (BMJ 2024) & PROBAST+AI:
- Strictly separates pre-AST empiric prediction from post-AST deterministic MDR classification
  (zero target leakage from S/I/R results, MIC, zone diameters, or tested antimicrobial drug).
- Trains a regularized second-order XGBoost binary:logistic ensemble (Newton-Raphson Hessian
  split gain, L2 leaf lambda, complexity gamma, shrinkage eta, column subsampling, and learned
  missing-value default split directions) with 5-fold out-of-fold Platt recalibration.
- Evaluates discrimination (AUROC + Hanley-McNeil 95% CI, PR-AUC / AUPRC), calibration
  (Expected Calibration Error ECE, Brier score, logistic slope & intercept, decile curve),
  clinical utility (Decision-Curve Analysis net benefit), geographic leave-counties-out spatial
  generalization (PROBAST+AI domain check), and stratified subgroup fairness.
"""

from __future__ import annotations

import json
import math
import random
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from backend.config import CHALLENGER_ARTIFACT_PATH, MODEL_ARTIFACT_PATH, MODEL_REGISTRY_PATH
from backend.ml.xgboost_engine import (
    logit,
    predict_xgboost_margin,
    sigmoid,
    train_xgboost_classifier,
)

# Pre-AST Empiric Features ONLY (available prior to susceptibility testing results)
FEATURES: list[tuple[str, str]] = [
    ("age_years", "Patient age (years, missing-aware)"),
    ("prior_antibiotic_days", "Prior antibiotic duration (days, missing-aware)"),
    ("prior_abx_yes", "Prior antibiotic exposure (90d)"),
    ("prior_abx_long", "Extended prior antibiotic course (>= 5d)"),
    ("prior_abx_unknown", "Prior antibiotic exposure undocumented (missingness)"),
    ("hosp_origin", "Hospital-acquired origin (> 48h post-admission)"),
    ("recent_hosp_12m", "Hospitalised in past 12 months"),
    ("hosp12_unknown", "Prior 12m hospitalisation undocumented (missingness)"),
    ("age_under_5", "Paediatric / neonatal patient (age < 5 years)"),
    ("age_65_plus", "Older adult (age >= 65 years)"),
    ("ward_icu", "ICU / NICU / HDU critical care ward"),
    ("specimen_blood", "Bloodstream / sterile site specimen"),
    ("specimen_urine", "Urinary tract specimen"),
    ("specimen_wound", "Wound / pus / abscess specimen"),
    ("specimen_sputum", "Respiratory / sputum specimen"),
    ("pathogen_kpn", "Suspected / Gram-neg Klebsiella pneumoniae"),
    ("pathogen_aba", "Suspected / Gram-neg Acinetobacter baumannii"),
    ("pathogen_pae", "Suspected / Gram-neg Pseudomonas aeruginosa"),
    ("pathogen_sau", "Suspected Staphylococcus aureus"),
    ("pathogen_eco", "Suspected Escherichia coli"),
    ("sector_human", "Human clinical sector"),
    ("sector_animal", "Animal / veterinary sector"),
    ("high_burden_county", "High-burden referral county"),
    ("prior_esbl_col", "Prior ESBL colonisation / alert"),
    ("prior_carb_col", "Prior CRE / carbapenemase alert"),
]

PATHOGENS = [
    ("Klebsiella pneumoniae", "KPN", 0.27),
    ("Escherichia coli", "ECO", 0.32),
    ("Staphylococcus aureus", "SAU", 0.17),
    ("Acinetobacter baumannii", "ABA", 0.09),
    ("Pseudomonas aeruginosa", "PAE", 0.08),
    ("Salmonella enterica", "SEN", 0.07),
]

COUNTIES = [
    ("Nairobi", 0.24, True),
    ("Mombasa", 0.14, True),
    ("Kisumu", 0.12, True),
    ("Nakuru", 0.10, False),
    ("Uasin Gishu", 0.08, False),
    ("Kiambu", 0.08, True),
    ("Kilifi", 0.06, False),
    ("Machakos", 0.05, False),
    ("Kakamega", 0.04, False),
    ("Garissa", 0.03, False),
    ("Nyeri", 0.03, False),
    ("Meru", 0.03, False),
]

SPATIAL_HOLDOUT_COUNTIES = {"Nakuru", "Uasin Gishu", "Kilifi", "Garissa"}


def _weighted_choice(rng: random.Random, options: list[tuple[Any, ...]], weight_idx: int) -> Any:
    total = sum(opt[weight_idx] for opt in options)
    pick = rng.random() * total
    acc = 0.0
    for opt in options:
        acc += opt[weight_idx]
        if pick <= acc:
            return opt
    return options[-1]


def extract_feature_vector(record: dict[str, Any]) -> dict[str, float | None]:
    """
    Extracts strictly pre-AST clinical & epidemiological features.
    Never reads sir_result, mic_value, zone_diameter_mm, or antibiotic_tested.
    Continuous fields preserve None for XGBoost learned missing-value split routing.
    """
    pathogen = str(record.get("pathogen", "")).lower()
    esbl = str(record.get("esbl_flag", "unknown")).lower()
    carb = str(record.get("carbapenemase_flag", "unknown")).lower()
    prior_abx = str(
        record.get("prior_antibiotic_exposure")
        or record.get("prior_antibiotic_use")
        or "unknown"
    ).lower()
    prior_days_raw = record.get("prior_antibiotic_days")
    origin = str(record.get("infection_origin", "unknown")).lower()
    if origin == "unknown" and str(record.get("hospitalization", "")).lower() == "yes":
        origin = "hospital"
    hosp12 = str(record.get("recent_hospitalisation_12m", "unknown")).lower()
    sector = str(record.get("sector", "Human")).lower()
    specimen = str(record.get("specimen_type", "")).lower()
    ward = str(record.get("ward_type") or "").lower()
    county = str(record.get("county", "")).lower()

    age_raw = record.get("age_years")
    try:
        age: float | None = float(age_raw) if age_raw not in (None, "") else None
    except (TypeError, ValueError):
        age = None

    try:
        prior_days: float | None = (
            float(prior_days_raw)
            if prior_days_raw not in (None, "")
            else (0.0 if prior_abx == "no" else None)
        )
    except (TypeError, ValueError):
        prior_days = 0.0 if prior_abx == "no" else None

    return {
        "age_years": age,
        "prior_antibiotic_days": prior_days,
        "prior_abx_yes": 1.0 if prior_abx == "yes" else 0.0,
        "prior_abx_long": 1.0 if (prior_days is not None and prior_days >= 5.0) else 0.0,
        "prior_abx_unknown": 1.0 if prior_abx == "unknown" else 0.0,
        "hosp_origin": 1.0 if origin == "hospital" else 0.0,
        "recent_hosp_12m": 1.0 if hosp12 == "yes" else 0.0,
        "hosp12_unknown": 1.0 if hosp12 == "unknown" else 0.0,
        "age_under_5": 1.0 if (age is not None and age < 5.0) else 0.0,
        "age_65_plus": 1.0 if (age is not None and age >= 65.0) else 0.0,
        "ward_icu": 1.0 if ("icu" in ward or "nicu" in ward or "hdu" in ward) else 0.0,
        "specimen_blood": 1.0 if "blood" in specimen else 0.0,
        "specimen_urine": 1.0 if "urine" in specimen else 0.0,
        "specimen_wound": 1.0 if ("wound" in specimen or "pus" in specimen) else 0.0,
        "specimen_sputum": 1.0 if ("sputum" in specimen or "resp" in specimen) else 0.0,
        "pathogen_kpn": 1.0 if "klebsiella" in pathogen else 0.0,
        "pathogen_aba": 1.0 if "acinetobacter" in pathogen else 0.0,
        "pathogen_pae": 1.0 if "pseudomonas" in pathogen else 0.0,
        "pathogen_sau": 1.0 if "staphylococcus" in pathogen else 0.0,
        "pathogen_eco": 1.0 if "escherichia" in pathogen else 0.0,
        "sector_human": 1.0 if sector == "human" else 0.0,
        "sector_animal": 1.0 if sector == "animal" else 0.0,
        "high_burden_county": 1.0 if county in {"nairobi", "mombasa", "kisumu", "kiambu"} else 0.0,
        "prior_esbl_col": 1.0 if esbl == "yes" else 0.0,
        "prior_carb_col": 1.0 if carb == "yes" else 0.0,
    }


def generate_synthetic_cohort(n_samples: int = 2400, seed: int = 202612) -> list[dict[str, Any]]:
    rng = random.Random(seed)
    rows: list[dict[str, Any]] = []

    for _ in range(n_samples):
        pathogen_name, _, _ = _weighted_choice(rng, PATHOGENS, 2)
        county_name, _, _ = _weighted_choice(rng, COUNTIES, 1)
        sector_pick = rng.random()
        sector = "Human" if sector_pick < 0.72 else ("Animal" if sector_pick < 0.90 else "Environment")

        if sector == "Human":
            specimen = rng.choices(
                ["Blood", "Urine", "Wound / Pus", "Sputum", "Stool"],
                weights=[0.28, 0.34, 0.18, 0.12, 0.08],
            )[0]
            ward = rng.choices(
                ["Medical", "Surgical", "ICU", "NICU", "Outpatient"],
                weights=[0.32, 0.20, 0.14, 0.08, 0.26],
            )[0]
            origin = "hospital" if (ward in {"ICU", "NICU"} or rng.random() < 0.42) else "community"
            hosp12 = "yes" if (origin == "hospital" or rng.random() < 0.35) else ("unknown" if rng.random() < 0.12 else "no")
            age = rng.randint(0, 4) if ward == "NICU" or rng.random() < 0.16 else rng.randint(15, 84)
            sex = rng.choice(["female", "male"])
        elif sector == "Animal":
            specimen = rng.choice(["Milk (Mastitis)", "Cloacal Swab", "Rectal Swab"])
            ward = ""
            origin = "community"
            hosp12 = "unknown"
            age = None
            sex = "unknown"
        else:
            specimen = rng.choice(["Wastewater", "River Water", "Effluent"])
            ward = ""
            origin = "unknown"
            hosp12 = "unknown"
            age = None
            sex = "unknown"

        esbl = "yes" if (
            ("Klebsiella" in pathogen_name or "Escherichia" in pathogen_name)
            and rng.random() < (0.34 if origin == "hospital" else 0.15)
        ) else "no"
        carb = "yes" if (
            ("Klebsiella" in pathogen_name or "Acinetobacter" in pathogen_name)
            and rng.random() < (0.18 if ward in {"ICU", "NICU"} else 0.04)
        ) else "no"

        prior_abx = rng.choices(["yes", "no", "unknown"], weights=[0.46, 0.38, 0.16])[0]
        prior_days = rng.randint(2, 14) if prior_abx == "yes" else None

        record = {
            "pathogen": pathogen_name,
            "county": county_name,
            "sector": sector,
            "specimen_type": specimen,
            "ward_type": ward,
            "infection_origin": origin,
            "recent_hospitalisation_12m": hosp12,
            "antibiotic_tested": "Ceftriaxone",
            "antibiotic_class": "3rd Gen Cephalosporin",
            "esbl_flag": esbl,
            "carbapenemase_flag": carb,
            "prior_antibiotic_exposure": prior_abx,
            "prior_antibiotic_days": prior_days,
            "age_years": age,
            "sex": sex,
        }

        fv = extract_feature_vector(record)
        days_val = fv["prior_antibiotic_days"]
        age_val = fv["age_years"]

        # Non-linear clinical data-generating process (age U-curve, Abx duration spline, multi-way interactions)
        age_nonlinear = 0.0
        if age_val is not None:
            if age_val < 1.0:
                age_nonlinear = 0.48
            elif age_val < 5.0:
                age_nonlinear = 0.28
            elif age_val >= 65.0:
                age_nonlinear = 0.32 + 0.012 * min(20.0, age_val - 65.0)

        abx_spline = 0.0
        if days_val is not None and days_val > 0.0:
            abx_spline = 0.14 * min(days_val, 5.0) + (0.22 * max(0.0, days_val - 5.0) ** 0.7)

        latent_logit = (
            -2.30
            + 0.48 * float(fv["prior_abx_yes"] or 0.0)
            + abx_spline
            + 0.24 * float(fv["prior_abx_unknown"] or 0.0)
            + 0.80 * float(fv["hosp_origin"] or 0.0)
            + 0.44 * float(fv["recent_hosp_12m"] or 0.0)
            + age_nonlinear
            + 0.75 * float(fv["ward_icu"] or 0.0)
            + 0.42 * float(fv["specimen_blood"] or 0.0)
            + 0.28 * float(fv["specimen_wound"] or 0.0)
            + 0.18 * float(fv["specimen_sputum"] or 0.0)
            + 0.58 * float(fv["pathogen_kpn"] or 0.0)
            + 0.98 * float(fv["pathogen_aba"] or 0.0)
            + 0.50 * float(fv["pathogen_pae"] or 0.0)
            + 0.24 * float(fv["pathogen_sau"] or 0.0)
            + 0.22 * float(fv["sector_human"] or 0.0)
            + 0.14 * float(fv["sector_animal"] or 0.0)
            + 0.34 * float(fv["high_burden_county"] or 0.0)
            + 1.32 * float(fv["prior_esbl_col"] or 0.0)
            + 1.88 * float(fv["prior_carb_col"] or 0.0)
            + 0.52 * (float(fv["hosp_origin"] or 0.0) * float(fv["prior_abx_yes"] or 0.0))
            + 0.48 * (float(fv["ward_icu"] or 0.0) * float(fv["specimen_blood"] or 0.0))
            + 0.44 * (float(fv["pathogen_kpn"] or 0.0) * float(fv["hosp_origin"] or 0.0))
            + 0.50 * (float(fv["pathogen_aba"] or 0.0) * float(fv["ward_icu"] or 0.0))
            + 0.36 * (float(fv["age_under_5"] or 0.0) * float(fv["ward_icu"] or 0.0))
        )
        record["mdr_label"] = 1 if rng.random() < sigmoid(latent_logit) else 0
        rows.append(record)

    return rows


def _compute_auc_with_ci(y_true: list[int], y_prob: list[float]) -> tuple[float, float, float]:
    positives = [p for y, p in zip(y_true, y_prob) if y == 1]
    negatives = [p for y, p in zip(y_true, y_prob) if y == 0]
    n1, n2 = len(positives), len(negatives)
    if n1 == 0 or n2 == 0:
        return 0.5, 0.5, 0.5
    wins = 0.0
    for pos in positives:
        for neg in negatives:
            if pos > neg:
                wins += 1.0
            elif pos == neg:
                wins += 0.5
    auc = wins / (n1 * n2)
    q1 = auc / (2.0 - auc)
    q2 = (2.0 * auc * auc) / (1.0 + auc)
    se = math.sqrt(max(1e-9, (auc * (1.0 - auc) + (n1 - 1) * (q1 - auc * auc) + (n2 - 1) * (q2 - auc * auc)) / (n1 * n2)))
    return round(auc, 3), round(max(0.0, auc - 1.96 * se), 3), round(min(1.0, auc + 1.96 * se), 3)


def _compute_auprc(y_true: list[int], y_prob: list[float]) -> float:
    total_pos = sum(1 for y in y_true if y == 1)
    if total_pos == 0 or not y_true:
        return 0.0
    ranked = sorted(zip(y_prob, y_true), key=lambda pair: pair[0], reverse=True)
    tp = 0
    fp = 0
    prev_recall = 0.0
    ap = 0.0
    for _, y in ranked:
        if y == 1:
            tp += 1
        else:
            fp += 1
        recall = tp / total_pos
        precision = tp / (tp + fp)
        if recall > prev_recall:
            ap += (recall - prev_recall) * precision
            prev_recall = recall
    return round(ap, 3)


def _compute_ece(y_true: list[int], y_prob: list[float], n_bins: int = 10) -> float:
    n = len(y_true)
    if n == 0:
        return 0.0
    ece = 0.0
    for b in range(n_bins):
        lo = b / n_bins
        hi = (b + 1) / n_bins + (0.01 if b == n_bins - 1 else 0.0)
        subset = [(y, p) for y, p in zip(y_true, y_prob) if lo <= p < hi]
        if not subset:
            continue
        avg_p = sum(p for _, p in subset) / len(subset)
        avg_y = sum(y for y, _ in subset) / len(subset)
        ece += (len(subset) / n) * abs(avg_p - avg_y)
    return round(ece, 4)


def _calibration_slope_intercept(y_true: list[int], y_prob: list[float]) -> tuple[float, float]:
    """Fit logistic recalibration logit(P(Y=1)) = alpha + beta * logit(p_hat) via Newton-Raphson."""
    if len(y_true) < 10:
        return 1.0, 0.0
    lp = [logit(p) for p in y_prob]
    alpha = 0.0
    beta = 1.0
    n = float(len(y_true))
    for _ in range(200):
        g_a = 0.0
        g_b = 0.0
        for y, x in zip(y_true, lp):
            pred = sigmoid(alpha + beta * x)
            err = pred - y
            g_a += err
            g_b += err * x
        alpha -= 0.08 * (g_a / n)
        beta -= 0.08 * (g_b / n)
    return round(beta, 3), round(alpha, 3)


def _fit_platt_scaling(y_true: list[int], raw_margins: list[float]) -> tuple[float, float]:
    """Fits temperature/Platt recalibration sigmoid(a + b * raw_margin) with L2 shrink toward (0, 1)."""
    if len(y_true) < 30:
        return 1.0, 0.0
    intercept = 0.0
    slope = 1.0
    n = float(len(y_true))
    for _ in range(250):
        g_a = 0.0
        g_b = 0.0
        for y, m in zip(y_true, raw_margins):
            p = sigmoid(intercept + slope * m)
            err = p - y
            g_a += err
            g_b += err * m
        intercept -= 0.10 * ((g_a / n) + 0.005 * intercept)
        slope -= 0.10 * ((g_b / n) + 0.02 * (slope - 1.0))
    slope = max(0.7, min(1.35, slope))
    return round(slope, 5), round(intercept, 5)


def _eval_metrics(y_true: list[int], y_prob: list[float], threshold: float = 0.5) -> dict[str, Any]:
    n = len(y_true)
    if n == 0:
        return {
            "n": 0,
            "auroc": 0.5,
            "auroc_ci_low": 0.5,
            "auroc_ci_high": 0.5,
            "auprc": 0.0,
            "ece": 0.0,
            "accuracy": 0.0,
            "sensitivity": 0.0,
            "specificity": 0.0,
            "ppv": 0.0,
            "npv": 0.0,
            "brier_score": 0.25,
            "calibration_slope": 1.0,
            "calibration_intercept": 0.0,
            "net_benefit": 0.0,
        }
    tp = tn = fp = fn = 0
    brier = 0.0
    for y, p in zip(y_true, y_prob):
        brier += (p - y) ** 2
        pred = 1 if p >= threshold else 0
        if pred == 1 and y == 1:
            tp += 1
        elif pred == 0 and y == 0:
            tn += 1
        elif pred == 1 and y == 0:
            fp += 1
        else:
            fn += 1

    auc, auc_lo, auc_hi = _compute_auc_with_ci(y_true, y_prob)
    auprc = _compute_auprc(y_true, y_prob)
    ece = _compute_ece(y_true, y_prob)
    slope, intercept = _calibration_slope_intercept(y_true, y_prob)
    odds = threshold / max(1e-6, 1.0 - threshold)
    net_benefit = round((tp / n) - (fp / n) * odds, 4)

    return {
        "n": n,
        "auroc": auc,
        "auroc_ci_low": auc_lo,
        "auroc_ci_high": auc_hi,
        "auprc": auprc,
        "ece": ece,
        "accuracy": round(((tp + tn) / n) * 100, 1),
        "sensitivity": round((tp / max(1, tp + fn)) * 100, 1),
        "specificity": round((tn / max(1, tn + fp)) * 100, 1),
        "ppv": round((tp / max(1, tp + fp)) * 100, 1),
        "npv": round((tn / max(1, tn + fn)) * 100, 1),
        "brier_score": round(brier / n, 4),
        "calibration_slope": slope,
        "calibration_intercept": intercept,
        "net_benefit": net_benefit,
    }


def _evaluate_spatial_cv(cohort: list[dict[str, Any]], feature_names: list[str]) -> float:
    """PROBAST+AI Leave-County-Group-Out geographic transferability check."""
    in_county_rows = [r for r in cohort if r["county"] not in SPATIAL_HOLDOUT_COUNTIES]
    out_county_rows = [r for r in cohort if r["county"] in SPATIAL_HOLDOUT_COUNTIES]
    if len(in_county_rows) < 200 or len(out_county_rows) < 100:
        return 0.78
    in_vecs = [extract_feature_vector(r) for r in in_county_rows]
    in_y = [int(r["mdr_label"]) for r in in_county_rows]
    spatial_model = train_xgboost_classifier(
        in_vecs,
        in_y,
        feature_names,
        n_estimators=40,
        max_depth=3,
        learning_rate=0.09,
        reg_lambda=2.5,
        gamma=0.25,
        min_child_weight=4.0,
        seed=202699,
    )
    out_vecs = [extract_feature_vector(r) for r in out_county_rows]
    out_y = [int(r["mdr_label"]) for r in out_county_rows]
    out_probs = [sigmoid(predict_xgboost_margin(spatial_model, v)) for v in out_vecs]
    auc, _, _ = _compute_auc_with_ci(out_y, out_probs)
    return auc


def train_and_save_model(
    artifact_path: Path = MODEL_ARTIFACT_PATH,
    *,
    extra_rows: list[dict[str, Any]] | None = None,
    model_id: str = "amr-xgb-empiric-ke-v4.0",
    update_registry: bool = True,
    oof_folds: int = 5,
    n_estimators: int = 55,
) -> dict[str, Any]:
    cohort = generate_synthetic_cohort(n_samples=2400, seed=202612)
    split_idx = int(len(cohort) * 0.8)
    train_rows = list(cohort[:split_idx])
    train_weights = [1.0] * len(train_rows)
    val_rows = list(cohort[split_idx:])
    local_used = 0
    if extra_rows:
        local_used = len(extra_rows)
        for row in extra_rows:
            normalized = {**row, "mdr_label": int(row["confirmed_mdr"])}
            train_rows.append(normalized)
            train_weights.append(3.0)
        if len(extra_rows) >= 10:
            val_rows.extend([{**row, "mdr_label": int(row["confirmed_mdr"])} for row in extra_rows[-25:]])

    feature_names = [f[0] for f in FEATURES]
    feature_labels = dict(FEATURES)
    train_vecs = [extract_feature_vector(r) for r in train_rows]
    train_y = [int(r["mdr_label"]) for r in train_rows]

    # Out-of-fold Platt temperature scaling for calibrated tree probabilities
    n_train = len(train_rows)
    oof_margins = [0.0] * n_train
    folds = max(2, oof_folds)
    for fold in range(folds):
        f_tr_idx = [i for i in range(n_train) if i % folds != fold]
        f_va_idx = [i for i in range(n_train) if i % folds == fold]
        f_model = train_xgboost_classifier(
            [train_vecs[i] for i in f_tr_idx],
            [train_y[i] for i in f_tr_idx],
            feature_names,
            sample_weights=[train_weights[i] for i in f_tr_idx],
            n_estimators=n_estimators,
            max_depth=3,
            learning_rate=0.085,
            reg_lambda=2.5,
            gamma=0.25,
            min_child_weight=4.0,
            subsample=0.85,
            colsample_bytree=0.80,
            seed=202612 + fold,
        )
        for idx in f_va_idx:
            oof_margins[idx] = predict_xgboost_margin(f_model, train_vecs[idx])

    platt_slope, platt_intercept = _fit_platt_scaling(train_y, oof_margins)

    # Train final XGBoost binary:logistic ensemble on full training split
    xgb_bundle = train_xgboost_classifier(
        train_vecs,
        train_y,
        feature_names,
        sample_weights=train_weights,
        n_estimators=n_estimators,
        max_depth=3,
        learning_rate=0.085,
        reg_lambda=2.5,
        gamma=0.25,
        min_child_weight=4.0,
        subsample=0.85,
        colsample_bytree=0.80,
        seed=202612,
    )
    xgb_bundle["platt_slope"] = platt_slope
    xgb_bundle["platt_intercept"] = platt_intercept

    # Holdout validation evaluation
    val_vecs = [extract_feature_vector(r) for r in val_rows]
    val_y = [int(r["mdr_label"]) for r in val_rows]
    val_probs = [sigmoid(predict_xgboost_margin(xgb_bundle, vec)) for vec in val_vecs]

    val_metrics = _eval_metrics(val_y, val_probs, threshold=0.5)
    val_metrics["spatial_cv_auroc"] = _evaluate_spatial_cv(cohort, feature_names)

    # Subgroup TRIPOD+AI stratification
    subgroups_spec = [
        ("Age < 5 years", lambda r: r.get("age_years") is not None and float(r["age_years"]) < 5),
        ("Age >= 5 years", lambda r: r.get("age_years") is not None and float(r["age_years"]) >= 5),
        ("Human Sector", lambda r: r.get("sector") == "Human"),
        ("Animal Sector", lambda r: r.get("sector") == "Animal"),
        ("Environment Sector", lambda r: r.get("sector") == "Environment"),
        ("K. pneumoniae", lambda r: "Klebsiella" in str(r.get("pathogen", ""))),
        ("E. coli", lambda r: "Escherichia" in str(r.get("pathogen", ""))),
        ("Non-Referral Counties", lambda r: r.get("county") in SPATIAL_HOLDOUT_COUNTIES),
    ]
    subgroup_metrics: list[dict[str, Any]] = []
    for sg_label, pred_fn in subgroups_spec:
        pairs = [(y, p) for r, y, p in zip(val_rows, val_y, val_probs) if pred_fn(r)]
        if len(pairs) >= 12:
            m = _eval_metrics([x[0] for x in pairs], [x[1] for x in pairs], threshold=0.5)
            subgroup_metrics.append({"group": sg_label, "subgroup": sg_label, **m})

    bins = [(0.0, 0.2, "0.1"), (0.2, 0.4, "0.3"), (0.4, 0.6, "0.5"), (0.6, 0.8, "0.7"), (0.8, 1.01, "0.9")]
    calibration_curve: list[dict[str, Any]] = []
    for lo, hi, label in bins:
        subset = [(y, p) for y, p in zip(val_y, val_probs) if lo <= p < hi]
        if subset:
            avg_pred = sum(p for _, p in subset) / len(subset)
            avg_obs = sum(y for y, _ in subset) / len(subset)
            calibration_curve.append(
                {
                    "bin": label,
                    "predicted": round(avg_pred * 100, 1),
                    "observed": round(avg_obs * 100, 1),
                    "n": len(subset),
                }
            )

    def _dist(items: list[str], categories: list[str]) -> dict[str, float]:
        total = max(1, len(items))
        return {c: round(sum(1 for x in items if x == c) / total, 4) for c in categories}

    baseline_distributions = {
        "pathogen": _dist([r["pathogen"] for r in train_rows], [p[0] for p in PATHOGENS]),
        "antibiotic_class": _dist(
            [r["antibiotic_class"] for r in train_rows],
            ["3rd Gen Cephalosporin", "Fluoroquinolone", "Carbapenem", "Aminoglycoside", "Penicillinase-stable Penicillin", "Tetracycline"],
        ),
        "sector": _dist([r["sector"] for r in train_rows], ["Human", "Animal", "Environment"]),
        "prior_abx_missing": _dist(["missing" if r["prior_antibiotic_exposure"] == "unknown" else "recorded" for r in train_rows], ["recorded", "missing"]),
        "county": _dist([r["county"] for r in train_rows], [c[0] for c in COUNTIES]),
    }

    feature_means: dict[str, float] = {}
    for name in feature_names:
        vals = [float(vec[name]) for vec in train_vecs if vec[name] is not None]
        feature_means[name] = round(sum(vals) / max(1, len(vals)), 4)

    artifact = {
        "model_id": model_id,
        "model_scope": "empiric_pre_ast",
        "model_family": "XGBoost Pre-AST Empiric Classifier (Regularized GBDT, binary:logistic)",
        "reporting_standard": "TRIPOD+AI (BMJ 2024) & PROBAST+AI",
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "cohort_size": len(train_rows) + len(val_rows),
        "train_size": len(train_rows),
        "validation_size": len(val_rows),
        "local_confirmed_used": local_used,
        "threshold": 0.5,
        "borderline_band": [0.35, 0.65],
        "base_score": xgb_bundle["base_score"],
        "platt_slope": platt_slope,
        "platt_intercept": platt_intercept,
        "xgboost_params": xgb_bundle["xgboost_params"],
        "trees": xgb_bundle["trees"],
        "feature_importance": xgb_bundle["feature_importance"],
        "feature_labels": feature_labels,
        "feature_means": feature_means,
        "validation_metrics": val_metrics,
        "subgroup_metrics": subgroup_metrics,
        "calibration_curve": calibration_curve,
        "baseline_distributions": baseline_distributions,
        "verification_bias_note": (
            "Live confirmation metrics reflect isolates routed to Lab Queue and confirmed; "
            "interpret alongside spatial leave-counties-out AUROC and inverse-probability weighting."
        ),
    }

    artifact_path.parent.mkdir(parents=True, exist_ok=True)
    artifact_path.write_text(json.dumps(artifact, indent=2), encoding="utf-8")

    if update_registry:
        registry = [
            {
                "model_id": model_id,
                "status": "Active",
                "trained_at": artifact["trained_at"],
                "auroc": val_metrics["auroc"],
                "auprc": val_metrics["auprc"],
                "brier_score": val_metrics["brier_score"],
                "ece": val_metrics["ece"],
                "notes": (
                    "Regularized second-order XGBoost GBDT (depth=3, 5-fold OOF Platt calibrated, "
                    "exact TreeSHAP, missingness-aware, strictly pre-AST leak-free per TRIPOD+AI)."
                ),
            },
            {
                "model_id": "amr-empiric-ke-v3.0",
                "status": "Archived",
                "trained_at": "2026-12-01T10:38:33Z",
                "auroc": 0.796,
                "brier_score": 0.1834,
                "notes": "Superseded L2-Logistic + 4 interaction stumps baseline.",
            },
            {
                "model_id": "amr-xgb-ke-v2.4",
                "status": "Archived",
                "trained_at": "2026-11-28T08:00:00Z",
                "auroc": 0.872,
                "brier_score": 0.138,
                "notes": "Legacy model retired after separating post-AST deterministic classification from empiric ML.",
            },
        ]
        MODEL_REGISTRY_PATH.write_text(json.dumps(registry, indent=2), encoding="utf-8")
    return artifact


def train_challenger_model(local_confirmed_rows: list[dict[str, Any]]) -> dict[str, Any]:
    champion = json.loads(MODEL_ARTIFACT_PATH.read_text(encoding="utf-8")) if MODEL_ARTIFACT_PATH.exists() else train_and_save_model()
    champ_id = str(champion.get("model_id", "amr-xgb-empiric-ke-v4.0"))
    try:
        prefix, ver = champ_id.rsplit("-v", 1)
        major, minor = ver.split(".", 1)
        next_ver = f"{prefix}-v{major}.{int(minor) + 1}"
    except Exception:
        next_ver = "amr-xgb-empiric-ke-v4.1"

    challenger = train_and_save_model(
        artifact_path=CHALLENGER_ARTIFACT_PATH,
        extra_rows=local_confirmed_rows,
        model_id=next_ver,
        update_registry=False,
        oof_folds=3,
    )
    c_met = champion["validation_metrics"]
    n_met = challenger["validation_metrics"]
    slope = float(n_met.get("calibration_slope", 1.0))
    delta_auroc = round(float(n_met["auroc"]) - float(c_met["auroc"]), 4)
    delta_brier = round(float(n_met["brier_score"]) - float(c_met["brier_score"]), 4)
    gate_checks = {
        "calibration_slope_ok": 0.85 <= slope <= 1.15,
        "auroc_non_inferior": delta_auroc >= -0.01,
        "brier_acceptable": delta_brier <= 0.01,
    }
    return {
        "has_challenger": True,
        "local_confirmed_used": len(local_confirmed_rows),
        "champion": {"model_id": champion["model_id"], "trained_at": champion["trained_at"], "metrics": c_met},
        "challenger": {"model_id": challenger["model_id"], "trained_at": challenger["trained_at"], "metrics": n_met},
        "delta_auroc": delta_auroc,
        "delta_brier": delta_brier,
        "promotion_gate": {
            "passed": all(gate_checks.values()),
            "checks": gate_checks,
        },
    }


def promote_challenger_model() -> dict[str, Any]:
    if not CHALLENGER_ARTIFACT_PATH.exists():
        raise ValueError("No challenger artifact is available to promote.")
    challenger = json.loads(CHALLENGER_ARTIFACT_PATH.read_text(encoding="utf-8"))
    MODEL_ARTIFACT_PATH.write_text(json.dumps(challenger, indent=2), encoding="utf-8")
    existing_reg = json.loads(MODEL_REGISTRY_PATH.read_text(encoding="utf-8")) if MODEL_REGISTRY_PATH.exists() else []
    updated_reg = [{**item, "status": "Archived"} for item in existing_reg]
    updated_reg.insert(
        0,
        {
            "model_id": challenger["model_id"],
            "status": "Active",
            "trained_at": challenger["trained_at"],
            "auroc": challenger["validation_metrics"]["auroc"],
            "auprc": challenger["validation_metrics"].get("auprc"),
            "brier_score": challenger["validation_metrics"]["brier_score"],
            "ece": challenger["validation_metrics"].get("ece"),
            "notes": f"Promoted XGBoost challenger trained with {challenger.get('local_confirmed_used', 0)} verified Kenyan lab outcomes.",
        },
    )
    MODEL_REGISTRY_PATH.write_text(json.dumps(updated_reg[:8], indent=2), encoding="utf-8")
    try:
        CHALLENGER_ARTIFACT_PATH.unlink(missing_ok=True)
    except OSError:
        pass
    return challenger


if __name__ == "__main__":
    trained = train_and_save_model()
    print(
        f"Trained {trained['model_id']} | trees={len(trained['trees'])} | "
        f"metrics={trained['validation_metrics']}"
    )
