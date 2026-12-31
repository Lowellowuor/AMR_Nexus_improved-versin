#!/usr/bin/env python3
"""Validate and normalize a de-identified Kenyan veterinary / agricultural-lab AST CSV.

Designed for One Health partners (DVS, ILRI, veterinary teaching labs, dairy/poultry
surveillance, and WHO Tricycle environmental sampling sites). Enforces Kenya DPA
de-identification guardrails, normalizes organism/species/matrix/AST codes, reports
sector/host/antibiotic-source completeness, and optionally outputs a normalized CSV
compatible with `ml/scripts/retrain_ncbi_v2_pipeline.py`.

Pure Python stdlib — zero third-party dependencies required.
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
from collections import Counter
from pathlib import Path
from typing import Any

# Reuse canonical normalization and Kenya DPA PII guardrails from the human lab validator.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from validate_kenyan_pilot_csv import (  # noqa: E402
    ALLOWED_TAXGROUPS,
    AST_SUSCEPTIBLE_COLS,
    EMAIL_RE,
    FORBIDDEN_PII_TOKENS,
    KE_PHONE_RE,
    PLAIN_NAME_COL_RE,
    _normalize_spec_grp,
    _normalize_taxgroup,
    _parse_binary,
    _parse_iso_date,
    _parse_susceptible,
)

REQUIRED_VET_COLS = ("deidentified_sample_id", "collection_dt", "taxgroup", "sector", "host_grp")
VET_COVARIATE_COLS = (
    "farm_type",
    "production_purpose",
    "sample_matrix",
    "prior_vet_abx_90d",
    "vet_abx_class",
    "abx_source",
    "withdrawal_period_respected",
)
VET_AST_COLS = AST_SUSCEPTIBLE_COLS + ("s_tetracycline", "s_ampicillin")
ALLOWED_VET_SECTORS = {"Animal", "Environment"}
ALLOWED_HOST_GRPS = {"cattle", "poultry", "swine", "goat_sheep", "camel", "fish", "other_or_unknown"}
ALLOWED_ABX_SOURCES = {"agrovet", "vet_clinic", "feed_additive", "self_sourced", "none", "unknown"}

VET_COLUMN_ALIASES = {
    "sample_id": "deidentified_sample_id",
    "isolate_id": "deidentified_sample_id",
    "biosample_acc": "deidentified_sample_id",
    "collection_date": "collection_dt",
    "spec_date": "collection_dt",
    "organism": "taxgroup",
    "org": "taxgroup",
    "species": "host_grp",
    "animal_species": "host_grp",
    "matrix": "sample_matrix",
    "specimen": "spec_grp",
    "spec_type": "spec_grp",
    "cro": "s_ceftriaxone",
    "cip": "s_ciprofloxacin",
    "gen": "s_gentamicin",
    "amk": "s_amikacin",
    "mem": "s_meropenem",
    "tzp": "s_piperacillin_tazobactam",
    "tet": "s_tetracycline",
    "amp": "s_ampicillin",
}

HOST_NORMALIZATION = {
    "cow": "cattle",
    "bovine": "cattle",
    "dairy_cow": "cattle",
    "chicken": "poultry",
    "broiler": "poultry",
    "layer": "poultry",
    "avian": "poultry",
    "pig": "swine",
    "porcine": "swine",
    "goat": "goat_sheep",
    "sheep": "goat_sheep",
    "ovine": "goat_sheep",
    "caprine": "goat_sheep",
    "env": "other_or_unknown",
    "environment": "other_or_unknown",
    "water": "other_or_unknown",
}

VET_FORBIDDEN_OWNER_TOKENS = ("farmer_name", "owner_name", "owner_phone", "owner_email", "farm_owner", "gps_exact")


def _normalize_vet_key(raw: str) -> str:
    k = raw.strip().lower().replace("-", "_").replace(" ", "_")
    return VET_COLUMN_ALIASES.get(k, k)


def _normalize_host(val: str) -> str:
    s = val.strip().lower().replace(" ", "_")
    if s in ALLOWED_HOST_GRPS:
        return s
    return HOST_NORMALIZATION.get(s, "other_or_unknown")


def validate_vet_csv(input_path: Path, clean_out: Path | None = None) -> dict[str, Any]:
    if not input_path.exists():
        raise FileNotFoundError(f"Input CSV not found: {input_path}")

    with input_path.open("r", encoding="utf-8-sig", newline="") as fh:
        reader = csv.DictReader(fh)
        if not reader.fieldnames:
            return {"ok": False, "errors": ["CSV has no header row."], "warnings": []}

        raw_headers = list(reader.fieldnames)
        norm_headers = [_normalize_vet_key(h) for h in raw_headers]
        header_map = dict(zip(raw_headers, norm_headers))
        mapped_aliases = {
            raw: norm for raw, norm in header_map.items() if raw.strip().lower() != norm
        }

        errors: list[str] = []
        warnings: list[str] = []
        forbidden_tokens = FORBIDDEN_PII_TOKENS + VET_FORBIDDEN_OWNER_TOKENS

        for raw in raw_headers:
            raw_low = raw.strip().lower().replace("-", "_").replace(" ", "_")
            if PLAIN_NAME_COL_RE.match(raw_low) or any(tok in raw_low for tok in forbidden_tokens):
                errors.append(
                    f"Forbidden PII / farmer-identifying column detected: '{raw}'. Replace with anonymized site_code."
                )

        present = set(norm_headers)
        missing_req = [c for c in REQUIRED_VET_COLS if c not in present]
        if missing_req:
            errors.append(f"Missing required column(s): {', '.join(missing_req)}")

        if "mdr_label" not in present and len([c for c in VET_AST_COLS if c in present]) < 3:
            errors.append(
                "Provide 'mdr_label' (0/1) or at least 3 AST susceptibility columns (s_* or CRO/CIP/GEN/AMK/MEM/TZP/TET/AMP)."
            )

        seen_ids: set[str] = set()
        duplicate_ids = 0
        example_rows = 0
        pii_cell_hits = 0
        clean_rows: list[dict[str, Any]] = []
        sector_counts: Counter[str] = Counter()
        host_counts: Counter[str] = Counter()
        pathogen_counts: Counter[str] = Counter()
        abx_source_counts: Counter[str] = Counter()
        mdr_counts: Counter[int] = Counter()
        cov_filled: Counter[str] = Counter()

        for row_num, raw_row in enumerate(reader, start=2):
            row = {header_map[k]: (v or "").strip() for k, v in raw_row.items() if k is not None}

            for col_name, cell_val in row.items():
                if cell_val and (EMAIL_RE.search(cell_val) or KE_PHONE_RE.search(cell_val)):
                    pii_cell_hits += 1
                    errors.append(
                        f"Row {row_num} column '{col_name}' appears to contain an email or Kenyan phone number."
                    )

            sample_id = row.get("deidentified_sample_id", "")
            if sample_id.startswith("EXAMPLE_SYNTH_"):
                example_rows += 1
                continue

            if not sample_id:
                errors.append(f"Row {row_num}: empty deidentified_sample_id.")
                continue
            if sample_id in seen_ids:
                duplicate_ids += 1
                warnings.append(f"Row {row_num}: duplicate deidentified_sample_id '{sample_id}' (skipped).")
                continue
            seen_ids.add(sample_id)

            dt = row.get("collection_dt", "")
            if not _parse_iso_date(dt):
                errors.append(f"Row {row_num}: invalid or missing collection_dt '{dt}' (expected YYYY-MM-DD).")

            taxgroup = _normalize_taxgroup(row.get("taxgroup", ""))
            if taxgroup not in ALLOWED_TAXGROUPS:
                warnings.append(f"Row {row_num}: taxgroup '{row.get('taxgroup', '')}' outside the 6 core priority groups.")

            raw_sector = (row.get("sector", "") or "").strip().title()
            if raw_sector not in ALLOWED_VET_SECTORS:
                errors.append(
                    f"Row {row_num}: invalid sector '{row.get('sector', '')}' (expected 'Animal' or 'Environment')."
                )
                continue

            host_grp = _normalize_host(row.get("host_grp", ""))
            spec_raw = row.get("spec_grp", "") or ("environment" if raw_sector == "Environment" else "other")
            spec_grp = _normalize_spec_grp(spec_raw)

            abx_source = (row.get("abx_source", "unknown") or "unknown").strip().lower()
            if abx_source not in ALLOWED_ABX_SOURCES:
                warnings.append(f"Row {row_num}: unrecognized abx_source '{abx_source}', mapped to 'unknown'.")
                abx_source = "unknown"

            ast_vals: dict[str, str] = {}
            non_susc = 0
            tested = 0
            for col in VET_AST_COLS:
                raw_ast = row.get(col, "")
                parsed = _parse_susceptible(raw_ast)
                if raw_ast and parsed is None:
                    errors.append(f"Row {row_num}: invalid AST value '{raw_ast}' in '{col}' (use S/I/R or 1/0).")
                if parsed is not None:
                    tested += 1
                    if parsed == 0:
                        non_susc += 1
                    ast_vals[col] = str(parsed)
                else:
                    ast_vals[col] = ""

            mdr_raw = row.get("mdr_label", "")
            mdr_val = _parse_binary(mdr_raw)
            if mdr_raw and mdr_val is None:
                errors.append(f"Row {row_num}: invalid mdr_label '{mdr_raw}' (use 0 or 1).")
            if mdr_val is None:
                if tested >= 3:
                    mdr_val = 1 if non_susc >= 3 else 0
                else:
                    errors.append(
                        f"Row {row_num}: missing mdr_label and fewer than 3 tested AST drugs to derive it."
                    )
                    continue

            for cov in VET_COVARIATE_COLS:
                if row.get(cov, ""):
                    cov_filled[cov] += 1

            sector_counts[raw_sector] += 1
            host_counts[host_grp] += 1
            pathogen_counts[taxgroup] += 1
            abx_source_counts[abx_source] += 1
            mdr_counts[mdr_val] += 1

            clean_rows.append(
                {
                    "biosample_acc": sample_id,
                    "collection_dt": dt,
                    "county": row.get("county", ""),
                    "site_code": row.get("site_code", ""),
                    "taxgroup": taxgroup,
                    "sector": raw_sector,
                    "epi_type": (row.get("epi_type", "environmental/other") or "environmental/other").lower(),
                    "spec_grp": spec_grp,
                    "host_grp": host_grp if host_grp in {"cattle", "poultry", "swine"} else "other_or_unknown",
                    "mdr_label": mdr_val,
                    **{cov: row.get(cov, "") for cov in VET_COVARIATE_COLS},
                    **ast_vals,
                }
            )

    n_real = len(clean_rows)
    if example_rows > 0:
        warnings.append(f"Skipped {example_rows} synthetic EXAMPLE_SYNTH_* placeholder row(s).")

    covariate_completeness = {
        cov: round((cov_filled[cov] / n_real) * 100.0, 1) if n_real else 0.0
        for cov in VET_COVARIATE_COLS
    }
    mdr_rate_pct = round((mdr_counts[1] / n_real) * 100.0, 1) if n_real else None

    ok = len(errors) == 0
    if ok and clean_out is not None:
        if n_real == 0:
            warnings.append("No real rows to export after skipping placeholder rows; clean CSV not written.")
        else:
            out_fields = [
                "biosample_acc",
                "collection_dt",
                "county",
                "site_code",
                "taxgroup",
                "sector",
                "epi_type",
                "spec_grp",
                "host_grp",
                "mdr_label",
                *VET_COVARIATE_COLS,
                *VET_AST_COLS,
            ]
            clean_out.parent.mkdir(parents=True, exist_ok=True)
            with clean_out.open("w", encoding="utf-8", newline="") as out_fh:
                writer = csv.DictWriter(out_fh, fieldnames=out_fields)
                writer.writeheader()
                writer.writerows(clean_rows)

    return {
        "ok": ok,
        "pii_guard_passed": pii_cell_hits == 0 and not any("Forbidden PII" in e for e in errors),
        "real_paired_rows": n_real,
        "example_rows_skipped": example_rows,
        "duplicate_ids_skipped": duplicate_ids,
        "mdr_rate_pct": mdr_rate_pct,
        "sector_counts": dict(sector_counts),
        "host_counts": dict(host_counts),
        "pathogen_counts": dict(pathogen_counts),
        "abx_source_counts": dict(abx_source_counts),
        "vet_covariate_completeness_pct": covariate_completeness,
        "aliases_mapped": mapped_aliases,
        "errors": errors,
        "warnings": warnings,
    }


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Validate de-identified Kenyan veterinary / agricultural-lab One Health AST intake CSV."
    )
    parser.add_argument("--input-csv", type=Path, required=True, help="Path to partner vet/ag lab CSV.")
    parser.add_argument("--write-clean-csv", type=Path, default=None, help="Optional normalized output CSV path.")
    parser.add_argument("--json-out", type=Path, default=None, help="Optional validation summary JSON path.")
    args = parser.parse_args()

    report = validate_vet_csv(args.input_csv, clean_out=args.write_clean_csv)
    rendered = json.dumps(report, indent=2)
    if args.json_out:
        args.json_out.parent.mkdir(parents=True, exist_ok=True)
        args.json_out.write_text(rendered + "\n", encoding="utf-8")
    print(rendered)
    return 0 if report["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
