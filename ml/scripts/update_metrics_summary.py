"""Validate ML baseline artifacts/notebook and regenerate LATEST_METRICS.md."""

from __future__ import annotations

import ast
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
NOTEBOOK_PATH = ROOT / "ml" / "notebooks" / "amr_ncbi_portable_v1.ipynb"
CARD_PATH = ROOT / "ml" / "artifacts" / "ncbi_v1" / "amr_ncbi_model_card.json"
OPTIONAL_METRICS_PATH = ROOT / "docs" / "reports" / "metrics_summary.json"
SUMMARY_MD_PATH = ROOT / "ml" / "artifacts" / "ncbi_v1" / "LATEST_METRICS.md"
FORBIDDEN_MARKERS = ("amr-nexus-ml", "405626728841")


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(65536), b""):
            digest.update(chunk)
    return digest.hexdigest()


def validate_notebook(path: Path) -> None:
    if not path.exists():
        raise FileNotFoundError(f"Missing notebook: {path}")
    raw = path.read_text(encoding="utf-8")
    for marker in FORBIDDEN_MARKERS:
        if marker in raw:
            raise ValueError(f"Sensitive marker '{marker}' found in {path}")
    nb = json.loads(raw)
    if nb.get("nbformat") != 4:
        raise ValueError("Notebook must be nbformat v4")
    for idx, cell in enumerate(nb.get("cells", []), 1):
        if cell.get("cell_type") != "code":
            continue
        if cell.get("outputs"):
            raise ValueError(f"Code cell {idx} contains saved outputs; clear outputs before pushing")
        src = "".join(
            line for line in cell.get("source", []) if not line.lstrip().startswith("!")
        )
        ast.parse(src, filename=f"{path.name}:cell_{idx}")


def render_summary(card: dict, extra: dict | None, binary_status: str) -> str:
    cv = card.get("cv_metrics_portable", {})
    conf = card.get("conformal_90", {})
    africa = card.get("africa_subset", {})
    lines = [
        "# Latest Verified Baseline Metrics",
        "",
        "This file is regenerated automatically by `ml/scripts/update_metrics_summary.py`.",
        "",
        f"- **Model ID:** `{card.get('model_id')}`",
        f"- **Scope:** `{card.get('model_scope')}`",
        f"- **Deployment Mode:** `{card.get('deployment_mode')}`",
        f"- **Clinical Ready:** `{str(card.get('clinical_ready')).lower()}`",
        f"- **Trained At:** `{card.get('trained_at')}`",
        f"- **Cohort Size:** `{card.get('cohort_size')}` (MDR: `{card.get('mdr_prevalence_pct')}%`)",
        f"- **Africa Subset:** `n={africa.get('n')}` (MDR: `{africa.get('mdr_pct')}%`)",
        f"- **Primary Binary Check:** {binary_status}",
        "",
        "## Portable MDR 5-Fold CV",
        "",
        "| Metric | Value |",
        "| --- | ---: |",
        f"| AUROC | {cv.get('auroc_mean')} +/- {cv.get('auroc_std')} |",
        f"| Brier | {cv.get('brier_mean')} |",
        f"| ECE | {cv.get('ece_mean')} |",
        f"| Conformal `q_90` | {conf.get('q_90')} |",
        f"| OOF Abstention | {conf.get('oof_abstention_rate_pct')}% |",
    ]

    if extra and "temporal_holdout_portable" in extra:
        th = extra["temporal_holdout_portable"]
        lines.extend([
            "",
            "## Temporal Holdout (Portable)",
            "",
            "| Metric | Value |",
            "| --- | ---: |",
            f"| Test `n` | {th.get('n_test')} |",
            f"| Train MDR % | {th.get('train_mdr_pct')}% |",
            f"| Test MDR % | {th.get('test_mdr_pct')}% |",
            f"| AUROC | {th.get('auroc')} |",
            f"| Brier | {th.get('brier')} |",
            f"| ECE | {th.get('ece')} |",
        ])

    wisca = card.get("wisca_models", [])
    if wisca:
        lines.extend([
            "",
            "## WISCA Per-Drug Models (Model Card)",
            "",
            "| Antibiotic | `n` | % Susceptible | Pooled AUROC | Brier | ECE |",
            "| --- | ---: | ---: | ---: | ---: | ---: |",
        ])
        for row in wisca:
            name = row.get("antibiotic") or row.get("drug") or "unknown"
            lines.append(
                f"| {name} | {row.get('n')} | {row.get('pct_susceptible')}% "
                f"| {row.get('cv_auroc')} | {row.get('cv_brier')} | {row.get('cv_ece')} |"
            )

    lines.append("")
    return "\n".join(lines)


def main() -> None:
    validate_notebook(NOTEBOOK_PATH)
    card = json.loads(CARD_PATH.read_text(encoding="utf-8"))
    if not card.get("model_id"):
        raise ValueError("Model card missing model_id")

    extra = None
    if OPTIONAL_METRICS_PATH.exists():
        extra = json.loads(OPTIONAL_METRICS_PATH.read_text(encoding="utf-8"))

    checksum_map = {}
    if isinstance(card.get("checksums_sha256"), dict) and card["checksums_sha256"]:
        checksum_map = {str(k): str(v) for k, v in card["checksums_sha256"].items()}
    else:
        artifact_name = card.get("artifact_file", "amr_ncbi_mdr_portable.ubj")
        expected_sha = card.get("artifact_sha256")
        if expected_sha:
            checksum_map = {artifact_name: str(expected_sha)}

    verified_count = 0
    missing_names = []
    for fname, expected_sha in checksum_map.items():
        fpath = CARD_PATH.parent / fname
        if not fpath.exists():
            missing_names.append(fname)
            continue
        actual_sha = sha256_file(fpath)
        if actual_sha != expected_sha:
            raise ValueError(
                f"SHA-256 mismatch for {fname}: expected {expected_sha}, got {actual_sha}"
            )
        verified_count += 1

    if checksum_map and not missing_names:
        binary_status = f"all `{verified_count}/{len(checksum_map)}` binary artifacts SHA-256 verified"
    elif missing_names:
        binary_status = f"`{verified_count}/{len(checksum_map)}` verified (missing: {', '.join(missing_names)})"
    else:
        binary_status = "no checksums recorded in model card"

    SUMMARY_MD_PATH.write_text(render_summary(card, extra, binary_status), encoding="utf-8")
    print(f"Validated notebook, model card, and {verified_count} binaries. Wrote {SUMMARY_MD_PATH.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
