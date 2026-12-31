#!/usr/bin/env python3
"""Validate and normalize a de-identified Kenyan pilot lab-AST / WHONET intake CSV.

Checks Kenya DPA de-identification guardrails (rejects PII columns and phone/email
patterns), validates organism/specimen/date/AST/MDR fields, reports bedside covariate
completeness, and optionally writes a clean CSV compatible with
`ml/scripts/retrain_ncbi_v2_pipeline.py`.

Pure Python stdlib — zero third-party dependencies required.
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import sys
from collections import Counter
from datetime import datetime
from pathlib import Path
from typing import Any

REQUIRED_CANONICAL_COLS = ("deidentified_sample_id", "collection_dt", "taxgroup", "spec_grp")
BEDSIDE_COVARIATE_COLS = (
    "ward_type",
    "age_years",
    "sex",
    "hospital_onset_gt48h",
    "prior_abx_90d",
    "prior_abx_days",
    "indwelling_device",
    "comorbidity_flag",
)
AST_SUSCEPTIBLE_COLS = (
    "s_ceftriaxone",
    "s_ciprofloxacin",
    "s_gentamicin",
    "s_amikacin",
    "s_meropenem",
    "s_piperacillin_tazobactam",
)
ALLOWED_TAXGROUPS = {
    "Acinetobacter baumannii",
    "E.coli and Shigella",
    "Klebsiella pneumoniae",
    "Pseudomonas aeruginosa",
    "Salmonella enterica",
    "Staphylococcus aureus",
}
ALLOWED_SPEC_GRPS = {
    "blood",
    "dairy",
    "environment",
    "meat_poultry",
    "other",
    "respiratory",
    "stool_gut",
    "urine",
    "wound_swab",
}
ALLOWED_SECTORS = {"Animal", "Environment", "Human"}
ALLOWED_EPI_TYPES = {"clinical", "environmental/other", "unknown"}
ALLOWED_HOST_GRPS = {"cattle", "human", "other_or_unknown", "poultry", "swine"}

# Common WHONET / LIS column aliases normalized automatically on read.
COLUMN_ALIASES = {
    "sample_id": "deidentified_sample_id",
    "biosample_acc": "deidentified_sample_id",
    "isolate_id": "deidentified_sample_id",
    "spec_date": "collection_dt",
    "collection_date": "collection_dt",
    "organism": "taxgroup",
    "org": "taxgroup",
    "spec_type": "spec_grp",
    "specimen": "spec_grp",
    "ward": "ward_type",
    "age": "age_years",
    "cro": "s_ceftriaxone",
    "cip": "s_ciprofloxacin",
    "gen": "s_gentamicin",
    "amk": "s_amikacin",
    "mem": "s_meropenem",
    "tzp": "s_piperacillin_tazobactam",
}

TAXGROUP_NORMALIZATION = {
    "escherichia coli": "E.coli and Shigella",
    "e. coli": "E.coli and Shigella",
    "e.coli": "E.coli and Shigella",
    "shigella": "E.coli and Shigella",
    "eco": "E.coli and Shigella",
    "k. pneumoniae": "Klebsiella pneumoniae",
    "kpn": "Klebsiella pneumoniae",
    "a. baumannii": "Acinetobacter baumannii",
    "aba": "Acinetobacter baumannii",
    "p. aeruginosa": "Pseudomonas aeruginosa",
    "pae": "Pseudomonas aeruginosa",
    "s. enterica": "Salmonella enterica",
    "salmonella": "Salmonella enterica",
    "sal": "Salmonella enterica",
    "s. aureus": "Staphylococcus aureus",
    "sau": "Staphylococcus aureus",
}

SPECIMEN_NORMALIZATION = {
    "bl": "blood",
    "bld": "blood",
    "blood culture": "blood",
    "ur": "urine",
    "uri": "urine",
    "sp": "respiratory",
    "sputum": "respiratory",
    "bal": "respiratory",
    "ta": "respiratory",
    "tracheal aspirate": "respiratory",
    "st": "stool_gut",
    "stool": "stool_gut",
    "faeces": "stool_gut",
    "sw": "wound_swab",
    "wound": "wound_swab",
    "pus": "wound_swab",
    "env": "environment",
}

FORBIDDEN_PII_TOKENS = (
    "patient_name",
    "full_name",
    "first_name",
    "last_name",
    "surname",
    "national_id",
    "id_number",
    "passport",
    "nhif",
    "sha_number",
    "phone",
    "telephone",
    "mobile",
    "email",
    "e_mail",
    "date_of_birth",
    "dob",
    "birth_date",
    "home_address",
    "physical_address",
    "next_of_kin",
    "patient_mrn",
    "mrn",
    "ip_number",
)

EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
KE_PHONE_RE = re.compile(r"(?:\+?254|0)(?:7|1)\d{8}\b")
PLAIN_NAME_COL_RE = re.compile(r"^(?:name|patient|address|contact)$")


def _normalize_key(raw: str) -> str:
    k = raw.strip().lower().replace("-", "_").replace(" ", "_")
    return COLUMN_ALIASES.get(k, k)


def _normalize_taxgroup(val: str) -> str:
    s = val.strip()
    if s in ALLOWED_TAXGROUPS:
        return s
    return TAXGROUP_NORMALIZATION.get(s.lower(), s)


def _normalize_spec_grp(val: str) -> str:
    s = val.strip().lower()
    if s in ALLOWED_SPEC_GRPS:
        return s
    return SPECIMEN_NORMALIZATION.get(s, s)


def _parse_iso_date(val: str) -> bool:
    s = val.strip()
    if not s:
        return False
    for fmt in ("%Y-%m-%d", "%Y/%m/%d", "%d/%m/%Y", "%Y-%m-%dT%H:%M:%S"):
        try:
            datetime.strptime(s[:19] if "T" in s else s, fmt)
            return True
        except ValueError:
            continue
    return False


def _parse_susceptible(val: str) -> int | None:
    """Convert S/I/R or 1/0 to susceptible flag (1=S, 0=I/R non-susceptible, None=untested)."""
    s = val.strip().upper()
    if not s:
        return None
    if s in {"1", "S", "SUSCEPTIBLE"}:
        return 1
    if s in {"0", "R", "I", "RESISTANT", "INTERMEDIATE", "NS", "NON-SUSCEPTIBLE"}:
        return 0
    return None


def _parse_binary(val: str) -> int | None:
    s = val.strip().lower()
    if not s:
        return None
    if s in {"1", "true", "yes", "y"}:
        return 1
    if s in {"0", "false", "no", "n"}:
        return 0
    return None


def validate_csv(input_path: Path, clean_out: Path | None = None) -> dict[str, Any]:
    if not input_path.exists():
        raise FileNotFoundError(f"Input CSV not found: {input_path}")

    with input_path.open("r", encoding="utf-8-sig", newline="") as fh:
        reader = csv.DictReader(fh)
        if not reader.fieldnames:
            return {"ok": False, "errors": ["CSV has no header row."], "warnings": []}

        raw_headers = list(reader.fieldnames)
        norm_headers = [_normalize_key(h) for h in raw_headers]
        header_map = dict(zip(raw_headers, norm_headers))
        mapped_aliases = {
            raw: norm for raw, norm in header_map.items() if raw.strip().lower() != norm
        }

        errors: list[str] = []
        warnings: list[str] = []

        # 1. Kenya DPA PII column guard.
        for raw, norm in header_map.items():
            raw_low = raw.strip().lower().replace("-", "_").replace(" ", "_")
            if PLAIN_NAME_COL_RE.match(raw_low) or any(tok in raw_low for tok in FORBIDDEN_PII_TOKENS):
                errors.append(f"Forbidden PII column detected: '{raw}'. Strip identifiers before intake.")

        # 2. Required columns check.
        present = set(norm_headers)
        missing_req = [c for c in REQUIRED_CANONICAL_COLS if c not in present]
        if missing_req:
            errors.append(f"Missing required column(s): {', '.join(missing_req)}")

        if "mdr_label" not in present and len([c for c in AST_SUSCEPTIBLE_COLS if c in present]) < 3:
            errors.append("Provide 'mdr_label' (0/1) or at least 3 AST susceptibility columns (s_* or CRO/CIP/GEN/AMK/MEM/TZP).")

        seen_ids: set[str] = set()
        duplicate_ids = 0
        example_rows = 0
        pii_cell_hits = 0
        clean_rows: list[dict[str, Any]] = []
        pathogen_counts: Counter[str] = Counter()
        mdr_counts: Counter[int] = Counter()
        cov_filled: Counter[str] = Counter()

        for row_num, raw_row in enumerate(reader, start=2):
            row = {header_map[k]: (v or "").strip() for k, v in raw_row.items() if k is not None}

            # Scan all cell values for accidental phone numbers or emails.
            for col_name, cell_val in row.items():
                if cell_val and (EMAIL_RE.search(cell_val) or KE_PHONE_RE.search(cell_val)):
                    pii_cell_hits += 1
                    errors.append(f"Row {row_num} column '{col_name}' appears to contain an email or Kenyan phone number.")

            sample_id = row.get("deidentified_sample_id", "")
            if sample_id.startswith("EXAMPLE_SYNTH_"):
                example_rows += 1
                continue

            if not sample_id:
                errors.append(f"Row {row_num}: empty deidentified_sample_id.")
                continue
            if sample_id in seen_ids:
                duplicate_ids += 1
                warnings.append(f"Row {row_num}: duplicate deidentified_sample_id '{sample_id}' (will be skipped in clean CSV).")
                continue
            seen_ids.add(sample_id)

            dt = row.get("collection_dt", "")
            if not _parse_iso_date(dt):
                errors.append(f"Row {row_num}: invalid or missing collection_dt '{dt}' (expected YYYY-MM-DD).")

            taxgroup = _normalize_taxgroup(row.get("taxgroup", ""))
            if taxgroup not in ALLOWED_TAXGROUPS:
                warnings.append(f"Row {row_num}: taxgroup '{row.get('taxgroup', '')}' outside the 6 core priority groups.")

            spec_grp = _normalize_spec_grp(row.get("spec_grp", ""))
            if spec_grp not in ALLOWED_SPEC_GRPS:
                warnings.append(f"Row {row_num}: unrecognized spec_grp '{row.get('spec_grp', '')}' (mapped to 'other' if exported).")
                spec_grp = "other"

            sector = row.get("sector", "Human") or "Human"
            if sector not in ALLOWED_SECTORS:
                warnings.append(f"Row {row_num}: invalid sector '{sector}', defaulting to 'Human'.")
                sector = "Human"

            epi_type = (row.get("epi_type", "clinical") or "clinical").lower()
            if epi_type not in ALLOWED_EPI_TYPES:
                epi_type = "unknown"

            host_grp = (row.get("host_grp", "human") or "human").lower()
            if host_grp not in ALLOWED_HOST_GRPS:
                host_grp = "other_or_unknown"

            ast_vals: dict[str, str] = {}
            non_susc = 0
            tested = 0
            for col in AST_SUSCEPTIBLE_COLS:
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
                    errors.append(f"Row {row_num}: missing mdr_label and fewer than 3 tested AST drugs to derive it.")
                    continue

            for cov in BEDSIDE_COVARIATE_COLS:
                if row.get(cov, ""):
                    cov_filled[cov] += 1

            pathogen_counts[taxgroup] += 1
            mdr_counts[mdr_val] += 1
            clean_rows.append(
                {
                    "biosample_acc": sample_id,
                    "collection_dt": dt,
                    "facility_code": row.get("facility_code", ""),
                    "taxgroup": taxgroup,
                    "sector": sector,
                    "epi_type": epi_type,
                    "spec_grp": spec_grp,
                    "host_grp": host_grp,
                    "mdr_label": mdr_val,
                    **{cov: row.get(cov, "") for cov in BEDSIDE_COVARIATE_COLS},
                    **ast_vals,
                }
            )

    n_real = len(clean_rows)
    if example_rows > 0:
        warnings.append(f"Skipped {example_rows} synthetic EXAMPLE_SYNTH_* placeholder row(s).")

    covariate_completeness = {
        cov: round((cov_filled[cov] / n_real) * 100.0, 1) if n_real else 0.0
        for cov in BEDSIDE_COVARIATE_COLS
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
                "facility_code",
                "taxgroup",
                "sector",
                "epi_type",
                "spec_grp",
                "host_grp",
                "mdr_label",
                *BEDSIDE_COVARIATE_COLS,
                *AST_SUSCEPTIBLE_COLS,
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
        "meets_100_case_pilot_gate": n_real >= 100,
        "mdr_rate_pct": mdr_rate_pct,
        "pathogen_counts": dict(pathogen_counts),
        "bedside_covariate_completeness_pct": covariate_completeness,
        "aliases_mapped": mapped_aliases,
        "errors": errors,
        "warnings": warnings,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate de-identified Kenyan pilot lab-AST / WHONET intake CSV.")
    parser.add_argument("--input-csv", type=Path, required=True, help="Path to partner lab CSV.")
    parser.add_argument("--write-clean-csv", type=Path, default=None, help="Optional normalized output CSV path.")
    parser.add_argument("--json-out", type=Path, default=None, help="Optional validation summary JSON path.")
    args = parser.parse_args()

    report = validate_csv(args.input_csv, clean_out=args.write_clean_csv)
    rendered = json.dumps(report, indent=2)
    if args.json_out:
        args.json_out.parent.mkdir(parents=True, exist_ok=True)
        args.json_out.write_text(rendered + "\n", encoding="utf-8")
    print(rendered)
    return 0 if report["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
