# Kenyan Pilot Lab-AST & WHONET Intake Guide

Use this folder to collect **de-identified** retrospective or prospective isolate records from partner Kenyan microbiology labs ahead of local shadow-mode validation (`>= 100` paired isolates) and model recalibration.

## 1. Before Sending Any File (Kenya DPA 2019 De-Identification)

**Never include** patient names, National ID/passport numbers, phone numbers, email addresses, home addresses, dates of birth, NHIF/SHA numbers, MRNs, or inpatient numbers.

Replace the lab accession or patient link with a random site-local code in `deidentified_sample_id` (e.g., `KNH_PILOT_0001`). The key mapping back to the hospital record stays strictly inside the hospital under your signed **Data Processing Agreement (DPA)** and **IRB/ERC approval**.

## 2. Files in This Kit

- `kenyan_pilot_ast_intake_template.csv` — Canonical header row plus 3 `EXAMPLE_SYNTH_*` placeholder rows (delete them before submitting real data).
- `../scripts/validate_kenyan_pilot_csv.py` — Pure-Python validator (no extra packages needed). Checks PII leakage, date/organism/specimen/AST formatting, duplicates, and bedside covariate completeness.

## 3. Accepted WHONET / LIS Column Aliases

The validator accepts either the template headers or common WHONET export names:

| Template Column | Accepted Alias(es) | Notes |
| --- | --- | --- |
| `deidentified_sample_id` | `sample_id`, `isolate_id`, `biosample_acc` | Random study ID only (no MRN) |
| `collection_dt` | `spec_date`, `collection_date` | ISO `YYYY-MM-DD` preferred |
| `taxgroup` | `organism`, `org` | Accepts WHONET codes (`ECO`, `KPN`, `ABA`, `PAE`, `SAL`, `SAU`) |
| `spec_grp` | `spec_type`, `specimen` | Accepts `BL`/`BLD`, `UR`/`URI`, `SP`/`sputum`, `ST`/`stool`, `SW`/`wound` |
| `ward_type` | `ward` | `icu`, `inpatient_ward`, `opd`, `ed`, `peds`, etc. |
| `age_years` | `age` | Integer years (do not send DOB) |
| `s_ceftriaxone` .. `s_piperacillin_tazobactam` | `CRO`, `CIP`, `GEN`, `AMK`, `MEM`, `TZP` | Accepts `S`/`I`/`R` or `1` (S) / `0` (I/R); blank if untested |

## 4. Why Bedside Covariates Matter

Public NCBI metadata hit a performance ceiling because `13,154 / 13,343` rows share identical 5-feature combinations. Filling these 8 de-identified columns whenever available unlocks real local accuracy gains:

`ward_type`, `age_years`, `sex`, `hospital_onset_gt48h` (`0`/`1`), `prior_abx_90d` (`0`/`1`), `prior_abx_days`, `indwelling_device` (`0`/`1`), `comorbidity_flag` (`0`/`1`).

## 5. Run the Validator

```bash
# Check the template (expects ok: true, real_paired_rows: 0 because examples are skipped)
python3 ml/scripts/validate_kenyan_pilot_csv.py --input-csv ml/templates/kenyan_pilot_ast_intake_template.csv

# Validate a real de-identified lab export and write a clean CSV for retraining
python3 ml/scripts/validate_kenyan_pilot_csv.py \
  --input-csv path/to/hospital_export_deid.csv \
  --write-clean-csv path/to/kenya_pilot_clean.csv \
  --json-out path/to/validation_report.json
```

If any forbidden PII column, email address, or Kenyan phone number is detected, the validator exits non-zero and refuses to write `--write-clean-csv`.

## 6. Veterinary & Agricultural-Lab Intake (One Health)

For livestock, poultry, dairy, and WHO Tricycle environmental surveillance partners (DVS, ILRI, veterinary teaching labs, abattoir effluent sites):

- `kenyan_vet_ag_ast_intake_template.csv` — One Health schema with `sector` (`Animal` / `Environment`), `host_grp`, `farm_type`, `production_purpose`, `sample_matrix`, `prior_vet_abx_90d`, `vet_abx_class`, `abx_source` (`agrovet`, `vet_clinic`, `feed_additive`, `self_sourced`), `withdrawal_period_respected`, plus `TET`/`AMP` alongside the 6 core drugs.
- `../scripts/validate_kenyan_vet_ag_csv.py` — Rejects both human PII and farmer-identifying columns (`farmer_name`, `owner_phone`, `owner_email`, `gps_exact`), skips `EXAMPLE_SYNTH_*` placeholder rows, reports sector/host/source breakdowns, and exports a clean CSV compatible with `retrain_ncbi_v2_pipeline.py`.

```bash
python3 ml/scripts/validate_kenyan_vet_ag_csv.py --input-csv ml/templates/kenyan_vet_ag_ast_intake_template.csv
```

