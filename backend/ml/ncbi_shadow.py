"""
Shadow-mode loader and inference wrapper for the portable NCBI surveillance
baseline (`amr-ncbi-xgb-portable-v1`).

Safety contract:
- Off by default (`AMR_NCBI_SHADOW_MODE=false`).
- Strictly read-only shadow evaluation (`clinical_ready: False`); never overrides
  primary clinical outputs or dosing logic.
- Lazily imports optional ML packages (`xgboost`, `joblib`, `pandas`) so the
  backend runs cleanly even when those binaries are absent.
- Verifies primary artifact SHA-256 against `amr_ncbi_model_card.json` before
  loading model weights.
"""

from __future__ import annotations

import hashlib
import importlib.util
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from backend.config import SETTINGS

MODEL_CARD_FILENAME = "amr_ncbi_model_card.json"
PREPROCESSOR_FILENAME = "amr_ncbi_preprocessors.joblib"
SAFE_PREPROCESSOR_JSON_FILENAME = "amr_ncbi_preprocessor.json"

# Per-species WISCA safety gates from the verified within-species audit.
WISCA_SPECIES_GATES: dict[tuple[str, str], dict[str, Any]] = {
    ("Acinetobacter baumannii", "Piperacillin-Tazobactam"): {
        "status": "suppressed_low_auroc",
        "within_species_auroc": 0.457,
        "reason": "Within-species AUROC below random (0.457); do not surface clinically.",
    },
    ("Klebsiella pneumoniae", "Ceftriaxone"): {
        "status": "caution_low_auroc",
        "within_species_auroc": 0.559,
        "reason": "Weak within-species AUROC (0.559); requires local recalibration.",
    },
}

MIN_PATHOGEN_MDR_AUROC = 0.65

# Per-pathogen MDR auto-suppression gates from the verified portable NCBI v2 audit (no year).
PATHOGEN_MDR_GATES: dict[str, dict[str, Any]] = {
    "Acinetobacter baumannii": {
        "status": "suppressed_low_auroc",
        "auroc_v2": 0.5656,
        "ci95_v2": [0.4885, 0.6395],
        "reason": "Portable metadata AUROC 0.5656 (95% CI includes 0.5); insufficient signal without bedside covariates.",
        "fallback_guidance": "Use deterministic CLSI/EUCAST rules and local unit antibiogram.",
    },
    "Salmonella enterica": {
        "status": "suppressed_low_auroc",
        "auroc_v2": 0.5808,
        "ci95_v2": [0.563, 0.5991],
        "reason": "Portable metadata AUROC 0.5808 (< 0.65 gate) with near-zero DCA net benefit; insufficient signal.",
        "fallback_guidance": "Use deterministic CLSI/EUCAST rules and local unit antibiogram.",
    },
    "Staphylococcus aureus": {
        "status": "caution_borderline_auroc",
        "auroc_v2": 0.6651,
        "ci95_v2": [0.6022, 0.7224],
        "reason": "Borderline portable metadata AUROC 0.6651 (95% CI dips below 0.65); interpret with local MRSA rates.",
        "fallback_guidance": "Verify against cefoxitin screen and local unit antibiogram.",
    },
}

_SHADOW_CACHE: dict[str, Any] | None = None
_SHADOW_CACHE_KEY: tuple[str, float] | None = None


def _sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(65536), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _deps_available(has_safe_json: bool = False) -> bool:
    required = ("xgboost",) if has_safe_json else ("xgboost", "joblib", "pandas")
    return all(importlib.util.find_spec(pkg) is not None for pkg in required)


def _load_card(artifacts_dir: Path) -> dict[str, Any] | None:
    card_path = artifacts_dir / MODEL_CARD_FILENAME
    if not card_path.exists():
        return None
    return json.loads(card_path.read_text(encoding="utf-8"))


def _required_files(card: dict[str, Any], artifacts_dir: Path | None = None) -> list[str]:
    has_safe_json = (
        artifacts_dir is not None and (artifacts_dir / SAFE_PREPROCESSOR_JSON_FILENAME).exists()
    )
    files = [
        MODEL_CARD_FILENAME,
        SAFE_PREPROCESSOR_JSON_FILENAME if has_safe_json else PREPROCESSOR_FILENAME,
        str(card.get("artifact_file") or "amr_ncbi_mdr_portable.ubj"),
    ]
    for item in card.get("wisca_models", []):
        art = item.get("artifact") or item.get("artifact_file")
        if art:
            files.append(str(art))
    return files


def _resolve_taxgroup(raw: str) -> str:
    s = raw.strip().lower()
    if any(tok in s for tok in ("e. coli", "e.coli", "escherichia", "shigella")):
        return "E.coli and Shigella"
    if "salmonella" in s:
        return "Salmonella enterica"
    if "klebsiella" in s:
        return "Klebsiella pneumoniae"
    if "staph" in s and "aureus" in s:
        return "Staphylococcus aureus"
    if "acinetobacter" in s:
        return "Acinetobacter baumannii"
    if "pseudomonas" in s:
        return "Pseudomonas aeruginosa"
    return raw.strip() or "unknown"


def _resolve_specimen(raw: str) -> str:
    s = raw.strip().lower()
    if any(k in s for k in ("blood", "sepsis", "serum")):
        return "blood"
    if any(k in s for k in ("urine", "uro")):
        return "urine"
    if any(k in s for k in ("stool", "feces", "faec", "rectal", "cecal", "gut")):
        return "stool_gut"
    if any(k in s for k in ("sputum", "resp", "lung", "trach", "bronch", "nasal", "throat")):
        return "respiratory"
    if any(k in s for k in ("wound", "abscess", "pus", "skin", "swab", "tissue")):
        return "wound_swab"
    if any(k in s for k in ("dairy", "milk", "cheese")):
        return "dairy"
    if any(k in s for k in ("meat", "poultry", "chicken", "beef", "pork", "carcass")):
        return "meat_poultry"
    if any(k in s for k in ("water", "sewage", "soil", "env", "wastewater")):
        return "environment"
    return "other"


def _resolve_sector(raw_sector: str, spec_grp: str) -> str:
    s = raw_sector.strip().lower()
    if "env" in s or spec_grp == "environment":
        return "Environment"
    if "animal" in s or "vet" in s or "food" in s or spec_grp in {"dairy", "meat_poultry"}:
        return "Animal"
    if "human" in s or "clinical" in s or not s:
        return "Human"
    return "Human"


def _resolve_host(raw_host: str, sector: str) -> str:
    s = raw_host.strip().lower()
    if any(k in s for k in ("cattle", "bovine", "cow", "dairy")):
        return "cattle"
    if any(k in s for k in ("poultry", "chicken", "turkey", "broiler", "avian")):
        return "poultry"
    if any(k in s for k in ("swine", "pig", "porcine", "pork")):
        return "swine"
    if "human" in s or (not s and sector == "Human"):
        return "human"
    return "other_or_unknown"


def _resolve_year(raw_date: Any) -> float:
    text = str(raw_date or "").strip()
    if len(text) >= 4 and text[:4].isdigit():
        return float(max(2000, min(2026, int(text[:4]))))
    return float(min(2026, datetime.now(timezone.utc).year))


def map_payload_to_ncbi_features(payload: dict[str, Any]) -> dict[str, Any]:
    """Map an app pre-AST request payload to the 6 portable NCBI metadata features."""
    taxgroup = _resolve_taxgroup(str(payload.get("pathogen") or payload.get("taxgroup") or ""))
    spec_grp = _resolve_specimen(str(payload.get("specimen_type") or payload.get("spec_grp") or ""))
    raw_sector = str(payload.get("sector") or "")
    sector = _resolve_sector(raw_sector, spec_grp)

    raw_epi = str(payload.get("epi_type") or payload.get("infection_origin") or "").strip().lower()
    if sector == "Human" or raw_epi in {"clinical", "hospital", "community"}:
        epi_type = "clinical"
    elif sector in {"Environment", "Animal"}:
        epi_type = "environmental/other"
    else:
        epi_type = "unknown"

    host_raw = str(payload.get("host_grp") or payload.get("host") or "")
    host_grp = _resolve_host(host_raw, sector)

    return {
        "taxgroup": taxgroup,
        "sector": sector,
        "epi_type": epi_type,
        "spec_grp": spec_grp,
        "host_grp": host_grp,
        "collection_year": _resolve_year(payload.get("collection_date") or payload.get("collection_year")),
    }


def apply_wisca_safety_gates(
    taxgroup: str,
    raw_scores: dict[str, float],
) -> tuple[dict[str, float | None], dict[str, dict[str, Any]]]:
    """Apply verified per-species AUROC safety gates to shadow WISCA outputs."""
    filtered: dict[str, float | None] = {}
    flags: dict[str, dict[str, Any]] = {}
    for drug, pct_s in raw_scores.items():
        gate = WISCA_SPECIES_GATES.get((taxgroup, drug))
        if gate and gate["status"] == "suppressed_low_auroc":
            filtered[drug] = None
            flags[drug] = gate
        elif gate:
            filtered[drug] = pct_s
            flags[drug] = gate
        else:
            filtered[drug] = pct_s
    return filtered, flags


def apply_pathogen_mdr_gate(
    taxgroup: str,
    raw_prob: float,
) -> tuple[float | None, dict[str, Any] | None]:
    """Suppress noisy MDR probabilities when per-pathogen AUROC fails the >= 0.65 gate."""
    gate = PATHOGEN_MDR_GATES.get(taxgroup)
    if not gate:
        return round(raw_prob, 3), None
    if gate["status"] == "suppressed_low_auroc":
        return None, dict(gate)
    return round(raw_prob, 3), dict(gate)


def get_ncbi_shadow_status(
    *,
    enabled: bool | None = None,
    artifacts_dir: Path | None = None,
) -> dict[str, Any]:
    """Return read-only status of the NCBI shadow-mode baseline."""
    is_enabled = SETTINGS.ncbi_shadow_mode if enabled is None else enabled
    target_dir = SETTINGS.ncbi_artifacts_dir if artifacts_dir is None else artifacts_dir
    has_safe_json = (target_dir / SAFE_PREPROCESSOR_JSON_FILENAME).exists()
    base: dict[str, Any] = {
        "enabled": is_enabled,
        "clinical_ready": False,
        "deployment_mode": "shadow_only_requires_local_clinical_recalibration",
        "artifacts_dir": str(target_dir),
        "safe_json_encoder": has_safe_json,
        "dependencies_available": _deps_available(has_safe_json=has_safe_json),
    }

    card: dict[str, Any] | None = None
    try:
        card = _load_card(target_dir)
    except Exception as exc:
        return {**base, "status": "error", "error": f"Invalid model card JSON: {exc}"}

    if card is None:
        return {
            **base,
            "model_id": "amr-ncbi-xgb-portable-v1",
            "status": "artifacts_missing" if is_enabled else "disabled",
            "missing_files": [MODEL_CARD_FILENAME],
            "sha256_verified": False,
        }

    base["model_id"] = card.get("model_id", "amr-ncbi-xgb-portable-v1")
    req = _required_files(card, artifacts_dir=target_dir)
    missing = [name for name in req if not (target_dir / name).exists()]
    if missing:
        return {
            **base,
            "status": "artifacts_missing" if is_enabled else "disabled",
            "missing_files": missing,
            "sha256_verified": False,
        }

    checksum_map: dict[str, str] = {}
    if isinstance(card.get("checksums_sha256"), dict) and card["checksums_sha256"]:
        checksum_map = {str(k): str(v) for k, v in card["checksums_sha256"].items()}
    else:
        mdr_name = str(card.get("artifact_file") or "amr_ncbi_mdr_portable.ubj")
        expected_sha = str(card.get("artifact_sha256") or "")
        if expected_sha:
            checksum_map = {mdr_name: expected_sha}

    if not checksum_map:
        return {
            **base,
            "status": "checksum_missing",
            "missing_files": [],
            "sha256_verified": False,
        }

    for fname, expected_sha in checksum_map.items():
        fpath = target_dir / fname
        if not fpath.exists():
            return {
                **base,
                "status": "artifacts_missing" if is_enabled else "disabled",
                "missing_files": [fname],
                "sha256_verified": False,
            }
        actual_sha = _sha256_file(fpath)
        if actual_sha != expected_sha:
            return {
                **base,
                "status": "checksum_mismatch",
                "missing_files": [],
                "sha256_verified": False,
                "mismatch_file": fname,
                "expected_sha256": expected_sha,
                "actual_sha256": actual_sha,
            }

    base["missing_files"] = []
    base["sha256_verified"] = True
    base["verified_files_count"] = len(checksum_map)
    if not is_enabled:
        return {**base, "status": "disabled"}
    if not base["dependencies_available"]:
        return {**base, "status": "dependencies_missing"}
    return {**base, "status": "ready"}


def _load_bundle(artifacts_dir: Path, card: dict[str, Any]) -> dict[str, Any]:
    global _SHADOW_CACHE, _SHADOW_CACHE_KEY
    card_path = artifacts_dir / MODEL_CARD_FILENAME
    safe_json_path = artifacts_dir / SAFE_PREPROCESSOR_JSON_FILENAME
    safe_mtime = safe_json_path.stat().st_mtime if safe_json_path.exists() else 0.0
    key = (str(artifacts_dir.resolve()), card_path.stat().st_mtime + safe_mtime)
    if _SHADOW_CACHE is not None and _SHADOW_CACHE_KEY == key:
        return _SHADOW_CACHE

    import xgboost as xgb  # type: ignore[import-not-found]

    if safe_json_path.exists():
        pre_bundle: dict[str, Any] = {
            "safe_json": json.loads(safe_json_path.read_text(encoding="utf-8"))
        }
    else:
        import joblib  # type: ignore[import-not-found]

        pre_bundle = joblib.load(artifacts_dir / PREPROCESSOR_FILENAME)

    mdr_file = str(card.get("artifact_file") or "amr_ncbi_mdr_portable.ubj")
    mdr_model = xgb.Booster()
    mdr_model.load_model(str(artifacts_dir / mdr_file))

    wisca_models: dict[str, Any] = {}
    for item in card.get("wisca_models", []):
        drug = str(item.get("antibiotic") or item.get("drug") or "")
        art = str(item.get("artifact") or item.get("artifact_file") or "")
        if drug and art:
            wm = xgb.Booster()
            wm.load_model(str(artifacts_dir / art))
            wisca_models[drug] = wm

    _SHADOW_CACHE = {
        "card": card,
        "pre_bundle": pre_bundle,
        "mdr_model": mdr_model,
        "wisca_models": wisca_models,
    }
    _SHADOW_CACHE_KEY = key
    return _SHADOW_CACHE


def _predict_positive_proba(xgb: Any, np: Any, model: Any, x_mat: Any) -> float:
    """Return class-1 probability using native Booster/DMatrix (no scikit-learn required)."""
    if hasattr(model, "predict_proba"):
        return float(model.predict_proba(x_mat)[0, 1])
    arr = np.asarray(x_mat, dtype=np.float32)
    dmat = xgb.DMatrix(arr)
    preds = np.asarray(model.predict(dmat), dtype=float)
    if preds.ndim == 2 and preds.shape[1] >= 2:
        return float(preds[0, 1])
    return float(preds.reshape(-1)[0])


def _encode_features(pre_bundle: dict[str, Any], frame: Any, features: dict[str, Any]) -> Any:
    """
    Build the 27-column feature matrix expected by the real Colab `.ubj` models:
    `[ohe.transform(frame[cat_cols]), collection_year]`, imputing NaNs with `col_medians`.
    Falls back to `mdr_preprocessor` if loading a legacy packaged bundle.
    """
    if "safe_json" in pre_bundle:
        spec = pre_bundle["safe_json"]
        cat_cols = list(
            spec.get("cat_cols")
            or ["taxgroup", "sector", "epi_type", "spec_grp", "host_grp"]
        )
        categories = spec.get("categories") or []
        row_vec: list[float] = []
        for col, cats in zip(cat_cols, categories):
            val = str(features.get(col, ""))
            for cat in cats:
                row_vec.append(1.0 if val == str(cat) else 0.0)
        row_vec.append(float(features["collection_year"]))
        col_medians = spec.get("col_medians") or []
        if len(col_medians) == len(row_vec):
            row_vec = [
                float(col_medians[i]) if v != v else v for i, v in enumerate(row_vec)
            ]
        return [row_vec]

    if "ohe" in pre_bundle:
        import numpy as np  # type: ignore[import-not-found]

        cat_cols = list(
            pre_bundle.get("cat_cols")
            or ["taxgroup", "sector", "epi_type", "spec_grp", "host_grp"]
        )
        ohe = pre_bundle["ohe"]
        cat_mat = ohe.transform(frame[cat_cols])
        if hasattr(cat_mat, "toarray"):
            cat_mat = cat_mat.toarray()
        year_val = float(features["collection_year"])
        x_mat = np.hstack([np.asarray(cat_mat, dtype=float), np.array([[year_val]], dtype=float)])
        col_medians = pre_bundle.get("col_medians")
        if col_medians is not None:
            med = np.asarray(col_medians, dtype=float)
            if med.shape[0] == x_mat.shape[1]:
                mask = np.isnan(x_mat)
                if np.any(mask):
                    x_mat = np.where(mask, med.reshape(1, -1), x_mat)
        return x_mat

    if "mdr_preprocessor" in pre_bundle:
        return pre_bundle["mdr_preprocessor"].transform(frame)

    raise KeyError(
        "Unsupported preprocessor bundle schema: expected 'safe_json', 'ohe' (with 'cat_cols', "
        "'col_medians', 'iso_forest'), or legacy 'mdr_preprocessor'."
    )


def predict_ncbi_shadow(
    payload: dict[str, Any],
    *,
    enabled: bool | None = None,
    artifacts_dir: Path | None = None,
) -> dict[str, Any] | None:
    """
    Execute non-authoritative shadow prediction when `AMR_NCBI_SHADOW_MODE=true`.
    Returns `None` when disabled so primary responses remain completely unchanged.
    """
    is_enabled = SETTINGS.ncbi_shadow_mode if enabled is None else enabled
    if not is_enabled:
        return None

    target_dir = SETTINGS.ncbi_artifacts_dir if artifacts_dir is None else artifacts_dir
    status = get_ncbi_shadow_status(enabled=True, artifacts_dir=target_dir)
    if status["status"] != "ready":
        return {
            "status": status["status"],
            "model_id": status.get("model_id", "amr-ncbi-xgb-portable-v1"),
            "clinical_ready": False,
            "deployment_mode": status["deployment_mode"],
            "missing_files": status.get("missing_files", []),
            "sha256_verified": status.get("sha256_verified", False),
        }

    try:
        card = _load_card(target_dir)
        assert card is not None
        bundle = _load_bundle(target_dir, card)
        features = map_payload_to_ncbi_features(payload)

        pre_bundle = bundle["pre_bundle"]
        using_safe_json = "safe_json" in pre_bundle
        frame: Any = None
        if not using_safe_json:
            import pandas as pd  # type: ignore[import-not-found]

            frame = pd.DataFrame([features])

        import numpy as np  # type: ignore[import-not-found]
        import xgboost as xgb  # type: ignore[import-not-found]

        x_shared = _encode_features(pre_bundle, frame, features)
        p_mdr = _predict_positive_proba(xgb, np, bundle["mdr_model"], x_shared)

        default_q90 = float(card.get("conformal_90", {}).get("q_90", 0.759))
        q_90 = float(
            pre_bundle.get("safe_json", {}).get("conformal_q90", pre_bundle.get("conformal_q90", default_q90))
        )
        conformal_set: list[str] = []
        if p_mdr <= q_90:
            conformal_set.append("Non-MDR")
        if (1.0 - p_mdr) <= q_90:
            conformal_set.append("MDR")

        ood_model = pre_bundle.get("iso_forest") or pre_bundle.get("ood_model")
        ood_warn = bool(ood_model.predict(x_shared)[0] == -1) if ood_model is not None else False

        wisca_raw: dict[str, float] = {}
        wisca_pres = pre_bundle.get("wisca_preprocessors", {})
        for drug, model in bundle["wisca_models"].items():
            if using_safe_json or "ohe" in pre_bundle:
                xd = x_shared
            else:
                pre_d = wisca_pres.get(drug)
                if pre_d is None:
                    continue
                xd = pre_d.transform(frame)
            p_s = _predict_positive_proba(xgb, np, model, xd)
            wisca_raw[drug] = round(p_s * 100.0, 1)

        wisca_safe, safety_flags = apply_wisca_safety_gates(features["taxgroup"], wisca_raw)
        mdr_prob_safe, mdr_gate = apply_pathogen_mdr_gate(features["taxgroup"], p_mdr)
        mdr_suppressed = mdr_prob_safe is None
        final_conformal_set = ["Non-MDR", "MDR"] if mdr_suppressed else conformal_set

        return {
            "status": "ok",
            "model_id": card.get("model_id", "amr-ncbi-xgb-portable-v1"),
            "clinical_ready": False,
            "deployment_mode": card.get(
                "deployment_mode", "shadow_only_requires_local_clinical_recalibration"
            ),
            "sha256_verified": True,
            "safe_json_encoder": using_safe_json,
            "features_used": features,
            "mdr_probability": mdr_prob_safe,
            "mdr_suppressed": mdr_suppressed,
            "mdr_gate": mdr_gate,
            "conformal_set_90": final_conformal_set,
            "conformal_abstain": True if mdr_suppressed else (len(final_conformal_set) != 1),
            "ood_warning": ood_warn,
            "wisca_pct_susceptible": wisca_safe,
            "wisca_safety_flags": safety_flags,
        }
    except Exception as exc:
        return {
            "status": "error",
            "model_id": status.get("model_id", "amr-ncbi-xgb-portable-v1"),
            "clinical_ready": False,
            "deployment_mode": status["deployment_mode"],
            "error": str(exc),
        }
