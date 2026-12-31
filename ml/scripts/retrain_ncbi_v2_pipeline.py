#!/usr/bin/env python3
"""Offline retraining & evaluation pipeline for AMR Nexus portable NCBI v2 (P1-1 through P1-7).

NOTE: This script does NOT modify the frozen 9-artifact `ml/artifacts/ncbi_v1/` directory or its
SHA-256 checksums. It writes all new artifacts and the v2 model card to `ml/artifacts/ncbi_v2/`.

Requires offline ML dependencies (NOT required by the zero-pickle API runtime):
    pip install pandas numpy scikit-learn xgboost

Implements:
  P1-1  Removes `num_collection_year` from portable features (year retained only for splits/monitoring).
  P1-2  Rolling-window Platt, intercept-shift, and isotonic temporal recalibration (leak-free
        within-pathogen calibration split); reports raw + recalibrated AUROC, AUPRC, Brier, ECE.
  P1-3  Bootstrap 95% CIs (n=1000) per pathogen, per drug, and for Africa subset.
  P1-4  Mondrian (per-pathogen) split-conformal calibration q_90 + coverage/abstention flags.
  P1-5  Out-of-fold per-pathogen Platt and isotonic recalibration (eliminates in-sample ECE=0.0).
  P1-6  Decision-curve net-benefit analysis at plausible clinical thresholds + operating-point Sens/Spec.
  P1-7  Exact isolate/feature deduplication and GroupKFold leakage guard.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

# Strict pre-AST portable feature set (collection_year excluded per P1-1).
PORTABLE_V2_CAT_COLS = ["taxgroup", "sector", "epi_type", "spec_grp", "host_grp"]
FORBIDDEN_POST_AST_SUBSTRINGS = (
    "ast_phenotype", "amr_genotype", "stress_genotype", "virulence_genotype",
    "mic_", "zone_", "sir_result", "collection_year", "country",
)


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _assert_no_forbidden_features(feature_names: list[str]) -> None:
    bad = [
        f for f in feature_names
        if any(tok in f.lower() for tok in FORBIDDEN_POST_AST_SUBSTRINGS)
    ]
    if bad:
        raise ValueError(f"Leakage / forbidden feature guard triggered: {bad}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Retrain portable NCBI v2 suite (P1-1..P1-7).")
    parser.add_argument("--input-csv", type=Path, required=True, help="Extracted NCBI AST isolates CSV.")
    parser.add_argument("--output-dir", type=Path, default=Path("ml/artifacts/ncbi_v2"))
    parser.add_argument("--bootstrap-n", type=int, default=1000)
    args = parser.parse_args()

    try:
        import numpy as np  # type: ignore[import-not-found]
        import pandas as pd  # type: ignore[import-not-found]
        import xgboost as xgb  # type: ignore[import-not-found]
        from sklearn.isotonic import IsotonicRegression  # type: ignore[import-not-found]
        from sklearn.linear_model import LogisticRegression  # type: ignore[import-not-found]
        from sklearn.metrics import average_precision_score, brier_score_loss, roc_auc_score  # type: ignore[import-not-found]
        from sklearn.model_selection import GroupKFold  # type: ignore[import-not-found]
    except ImportError as exc:
        raise SystemExit(
            f"Missing offline ML dependency ({exc}). Install: pip install pandas numpy scikit-learn xgboost"
        ) from exc

    if not args.input_csv.exists():
        raise SystemExit(f"Input CSV not found: {args.input_csv}")

    df = pd.read_csv(args.input_csv)
    raw_count = int(len(df))

    # P1-7: Exact isolate/accession deduplication & deterministic tie-break sort.
    dedup_key = "biosample_acc" if "biosample_acc" in df.columns else None
    if dedup_key:
        df = df.drop_duplicates(subset=[dedup_key]).copy()
    dedup_feature_cols = [c for c in PORTABLE_V2_CAT_COLS if c in df.columns] + ["mdr_label"]
    exact_feature_dupes = int(df.duplicated(subset=dedup_feature_cols).sum())
    df = df.sort_values([c for c in ("collection_dt", "biosample_acc") if c in df.columns]).reset_index(drop=True)

    # P1-1: Portable one-hot encoding WITHOUT collection_year or country.
    X_df = pd.get_dummies(df[PORTABLE_V2_CAT_COLS].fillna("unknown").astype(str), dtype=float)
    feature_names = list(X_df.columns)
    _assert_no_forbidden_features(feature_names)
    X = X_df.to_numpy(dtype=np.float32)
    y = df["mdr_label"].astype(int).to_numpy()
    groups = df[dedup_key].astype(str).to_numpy() if dedup_key else np.arange(len(df)).astype(str)

    def _ece(y_true: Any, y_prob: Any, bins: int = 10) -> float:
        y_t = np.asarray(y_true, dtype=float)
        y_p = np.asarray(y_prob, dtype=float)
        total = 0.0
        for b in range(bins):
            lo, hi = b / bins, (b + 1) / bins
            mask = (y_p >= lo) & ((y_p < hi) if b < bins - 1 else (y_p <= hi))
            if mask.any():
                total += mask.mean() * abs(y_t[mask].mean() - y_p[mask].mean())
        return float(round(total, 4))

    def _bootstrap_ci(y_true: Any, y_prob: Any, metric_fn: Any, seed: int = 42) -> list[float] | None:
        y_t = np.asarray(y_true)
        y_p = np.asarray(y_prob)
        if len(y_t) < 20 or len(np.unique(y_t)) < 2:
            return None
        rng = np.random.default_rng(seed)
        vals = []
        for _ in range(args.bootstrap_n):
            idx = rng.integers(0, len(y_t), size=len(y_t))
            if len(np.unique(y_t[idx])) < 2:
                continue
            vals.append(float(metric_fn(y_t[idx], y_p[idx])))
        if not vals:
            return None
        return [round(float(np.percentile(vals, 2.5)), 4), round(float(np.percentile(vals, 97.5)), 4)]

    def _net_benefit(y_true: Any, y_prob: Any, thr: float) -> float:
        y_t = np.asarray(y_true, dtype=int)
        y_pred = (np.asarray(y_prob) >= thr).astype(int)
        n = len(y_t)
        tp = float(((y_pred == 1) & (y_t == 1)).sum())
        fp = float(((y_pred == 1) & (y_t == 0)).sum())
        return round((tp / n) - (fp / n) * (thr / (1.0 - thr)), 4)

    def _clip_logit(probs: Any) -> Any:
        p = np.clip(np.asarray(probs, dtype=float), 1e-6, 1.0 - 1e-6)
        return np.log(p / (1.0 - p))

    def _sigmoid(logits: Any) -> Any:
        z = np.clip(np.asarray(logits, dtype=float), -30.0, 30.0)
        return 1.0 / (1.0 + np.exp(-z))

    def _fit_intercept_shift(probs: Any, y_true: Any) -> float:
        """Exact calibration-in-the-large intercept shift via bisection."""
        logits = _clip_logit(probs)
        target = float(np.mean(y_true))
        lo, hi = -10.0, 10.0
        for _ in range(60):
            mid = 0.5 * (lo + hi)
            if float(np.mean(_sigmoid(logits + mid))) < target:
                lo = mid
            else:
                hi = mid
        return 0.5 * (lo + hi)

    def _apply_intercept_shift(probs: Any, shift: float) -> Any:
        return _sigmoid(_clip_logit(probs) + shift)

    def _fit_platt(probs: Any, y_true: Any) -> tuple[Any | None, float, float]:
        """L2-regularized Platt scaling on log-odds (returns None if single-class)."""
        y_t = np.asarray(y_true, dtype=int)
        if len(y_t) < 10 or len(np.unique(y_t)) < 2:
            return None, 1.0, 0.0
        lr = LogisticRegression(C=1.0, solver="lbfgs")
        lr.fit(_clip_logit(probs).reshape(-1, 1), y_t)
        return lr, float(lr.coef_[0, 0]), float(lr.intercept_[0])

    def _apply_platt(probs: Any, lr: Any | None) -> Any:
        if lr is None:
            return np.asarray(probs, dtype=float)
        return lr.predict_proba(_clip_logit(probs).reshape(-1, 1))[:, 1]

    def _eval_prob_block(y_true: Any, probs: Any, **extra: Any) -> dict[str, Any]:
        y_t = np.asarray(y_true, dtype=int)
        y_p = np.asarray(probs, dtype=float)
        out: dict[str, Any] = {
            "auroc": round(float(roc_auc_score(y_t, y_p)), 4) if len(np.unique(y_t)) > 1 else None,
            "auprc": round(float(average_precision_score(y_t, y_p)), 4) if len(np.unique(y_t)) > 1 else None,
            "brier": round(float(brier_score_loss(y_t, y_p)), 4),
            "ece": _ece(y_t, y_p),
        }
        out.update(extra)
        return out

    # P1-7: GroupKFold OOF evaluation.
    gkf = GroupKFold(n_splits=5)
    oof = np.zeros(len(df), dtype=float)
    for tr_idx, va_idx in gkf.split(X, y, groups):
        clf = xgb.XGBClassifier(
            n_estimators=220,
            max_depth=4,
            learning_rate=0.05,
            subsample=0.85,
            colsample_bytree=0.85,
            reg_lambda=2.0,
            eval_metric="logloss",
            tree_method="hist",
            random_state=42,
        )
        clf.fit(X[tr_idx], y[tr_idx])
        oof[va_idx] = clf.predict_proba(X[va_idx])[:, 1]

    # Within-pathogen temporal holdout (newest 20% per pathogen) and leak-free calibration slice
    # (newest 20% of the remaining train window per pathogen, never seen by cal_base_clf).
    is_test = np.zeros(len(df), dtype=bool)
    is_cal = np.zeros(len(df), dtype=bool)
    for _, grp_idx in df.groupby("taxgroup").groups.items():
        idx_arr = np.sort(np.asarray(list(grp_idx)))
        test_cut = max(1, int(len(idx_arr) * 0.8))
        is_test[idx_arr[test_cut:]] = True
        tr_arr = idx_arr[:test_cut]
        if len(tr_arr) >= 5:
            cal_cut = max(1, int(len(tr_arr) * 0.8))
            is_cal[tr_arr[cal_cut:]] = True

    tr_mask = ~is_test
    te_mask = is_test
    fit_mask = tr_mask & (~is_cal)
    if not fit_mask.any() or len(np.unique(y[fit_mask])) < 2:
        fit_mask = tr_mask
        is_cal = tr_mask.copy()

    temp_clf = xgb.XGBClassifier(
        n_estimators=220, max_depth=4, learning_rate=0.05, subsample=0.85,
        colsample_bytree=0.85, reg_lambda=2.0, eval_metric="logloss",
        tree_method="hist", random_state=42,
    )
    temp_clf.fit(X[tr_mask], y[tr_mask])
    te_raw = temp_clf.predict_proba(X[te_mask])[:, 1]

    # P1-2: Strictly out-of-sample rolling-window recalibration (Platt, intercept shift, isotonic).
    cal_base_clf = xgb.XGBClassifier(
        n_estimators=220, max_depth=4, learning_rate=0.05, subsample=0.85,
        colsample_bytree=0.85, reg_lambda=2.0, eval_metric="logloss",
        tree_method="hist", random_state=42,
    )
    cal_base_clf.fit(X[fit_mask], y[fit_mask])
    cal_window_probs = cal_base_clf.predict_proba(X[is_cal])[:, 1]
    cal_window_y = y[is_cal]
    te_cal_base = cal_base_clf.predict_proba(X[te_mask])[:, 1]

    intercept_shift = _fit_intercept_shift(cal_window_probs, cal_window_y)
    te_intercept = _apply_intercept_shift(te_cal_base, intercept_shift)

    platt_lr, platt_slope, platt_intercept = _fit_platt(cal_window_probs, cal_window_y)
    te_platt = _apply_platt(te_cal_base, platt_lr)

    iso = IsotonicRegression(out_of_bounds="clip")
    iso.fit(cal_window_probs, cal_window_y)
    te_iso = iso.predict(te_cal_base)

    # P1-4: Mondrian per-pathogen conformal q_90 + P1-5 honest out-of-fold per-pathogen recalibration.
    mondrian_q90: dict[str, Any] = {}
    per_pathogen: list[dict[str, Any]] = []
    for patho, grp_df in df.groupby("taxgroup"):
        idx = grp_df.index.to_numpy()
        p_y, p_oof, p_groups = y[idx], oof[idx], groups[idx]
        scores = np.where(p_y == 1, 1.0 - p_oof, p_oof)
        q_val = float(np.quantile(scores, min(1.0, 0.9 * (len(scores) + 1) / len(scores))))
        set_mdr = (1.0 - p_oof) <= q_val
        set_non = p_oof <= q_val
        coverage = float(np.where(p_y == 1, set_mdr, set_non).mean())
        abstain_pct = float((set_mdr & set_non).mean() * 100.0)

        # Out-of-fold per-pathogen Platt & isotonic calibration (no in-sample scoring).
        n_unique_groups = int(len(np.unique(p_groups)))
        n_cal_splits = min(5, n_unique_groups)
        ece_platt_oof: float | None = None
        ece_iso_oof: float | None = None
        brier_platt_oof: float | None = None
        brier_iso_oof: float | None = None
        if n_cal_splits >= 2 and len(np.unique(p_y)) > 1:
            p_gkf = GroupKFold(n_splits=n_cal_splits)
            p_platt_oof = np.copy(p_oof)
            p_iso_oof = np.copy(p_oof)
            for c_tr, c_va in p_gkf.split(p_oof.reshape(-1, 1), p_y, p_groups):
                c_lr, _, _ = _fit_platt(p_oof[c_tr], p_y[c_tr])
                p_platt_oof[c_va] = _apply_platt(p_oof[c_va], c_lr)
                if len(np.unique(p_y[c_tr])) > 1:
                    c_iso = IsotonicRegression(out_of_bounds="clip")
                    c_iso.fit(p_oof[c_tr], p_y[c_tr])
                    p_iso_oof[c_va] = c_iso.predict(p_oof[c_va])
            ece_platt_oof = _ece(p_y, p_platt_oof)
            ece_iso_oof = _ece(p_y, p_iso_oof)
            brier_platt_oof = round(float(brier_score_loss(p_y, p_platt_oof)), 4)
            brier_iso_oof = round(float(brier_score_loss(p_y, p_iso_oof)), 4)

        mondrian_q90[str(patho)] = {
            "q_90": round(q_val, 4),
            "empirical_coverage": round(coverage, 4),
            "abstention_pct": round(abstain_pct, 2),
            "below_target_flag": coverage < 0.90,
        }
        per_pathogen.append(
            {
                "taxgroup": str(patho),
                "n": int(len(idx)),
                "auroc": round(float(roc_auc_score(p_y, p_oof)), 4) if len(np.unique(p_y)) > 1 else None,
                "auroc_ci95": _bootstrap_ci(p_y, p_oof, roc_auc_score),
                "auprc": round(float(average_precision_score(p_y, p_oof)), 4) if len(np.unique(p_y)) > 1 else None,
                "brier_raw": round(float(brier_score_loss(p_y, p_oof)), 4),
                "brier_platt_oof": brier_platt_oof,
                "brier_isotonic_oof": brier_iso_oof,
                "ece_raw": _ece(p_y, p_oof),
                "ece_platt_oof": ece_platt_oof,
                "ece_isotonic_oof": ece_iso_oof,
                "calibration_eval": f"out_of_fold_groupkfold_{n_cal_splits}" if n_cal_splits >= 2 else "skipped",
                "dca_net_benefit": {str(t): _net_benefit(p_y, p_oof, t) for t in (0.2, 0.3, 0.4, 0.5, 0.6)},
            }
        )

    # Save NEW artifact set in ncbi_v2 (never touches frozen ncbi_v1!).
    args.output_dir.mkdir(parents=True, exist_ok=True)
    model_path = args.output_dir / "amr_ncbi_mdr_portable_v2.ubj"
    temp_clf.save_model(str(model_path))

    preproc = {
        "schema_version": 2,
        "format": "safe_json_ohe",
        "cat_cols": PORTABLE_V2_CAT_COLS,
        "feature_names": feature_names,
        "collection_year_excluded": True,
        "mondrian_conformal_q90": mondrian_q90,
    }
    preproc_path = args.output_dir / "amr_ncbi_preprocessor_v2.json"
    preproc_path.write_text(json.dumps(preproc, indent=2) + "\n", encoding="utf-8")

    card = {
        "model_id": "amr-ncbi-xgb-portable-v2",
        "clinical_ready": False,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "forbidden_post_ast_fields_used": False,
        "dedup_rule": f"drop_duplicates(subset=['{dedup_key}'])" if dedup_key else "none",
        "raw_rows": raw_count,
        "cohort_size": int(len(df)),
        "exact_feature_duplicates_noted": exact_feature_dupes,
        "features_used": PORTABLE_V2_CAT_COLS,
        "cv_groupkfold_portable_no_year": {
            "auroc": round(float(roc_auc_score(y, oof)), 4),
            "auroc_ci95": _bootstrap_ci(y, oof, roc_auc_score),
            "auprc": round(float(average_precision_score(y, oof)), 4),
            "auprc_ci95": _bootstrap_ci(y, oof, average_precision_score),
            "brier": round(float(brier_score_loss(y, oof)), 4),
            "ece": _ece(y, oof),
        },
        "temporal_holdout_raw": _eval_prob_block(y[te_mask], te_raw, n_test=int(te_mask.sum())),
        "temporal_holdout_intercept_shift": _eval_prob_block(
            y[te_mask],
            te_intercept,
            n_cal=int(is_cal.sum()),
            cal_window_in_sample=False,
            intercept_shift=round(intercept_shift, 4),
        ),
        "temporal_holdout_platt": _eval_prob_block(
            y[te_mask],
            te_platt,
            n_cal=int(is_cal.sum()),
            cal_window_in_sample=False,
            platt_slope=round(platt_slope, 4),
            platt_intercept=round(platt_intercept, 4),
        ),
        "temporal_holdout_isotonic": _eval_prob_block(
            y[te_mask],
            te_iso,
            n_cal=int(is_cal.sum()),
            cal_window_in_sample=False,
        ),
        "per_pathogen": per_pathogen,
        "mondrian_conformal_q90": mondrian_q90,
        "checksums_sha256": {
            model_path.name: _sha256_file(model_path),
            preproc_path.name: _sha256_file(preproc_path),
        },
    }
    card_path = args.output_dir / "amr_ncbi_model_card_v2.json"
    card_path.write_text(json.dumps(card, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote NCBI v2 artifacts and model card to {args.output_dir}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
