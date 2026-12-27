"""
WHONET, HL7 FHIR R4, and Kenya KHIS / DHIS2 Interoperability Parsers & Exporters.
"""

from __future__ import annotations

import csv
import io
import sqlite3
from datetime import datetime, timezone
from typing import Any

WHONET_ORG_MAP: dict[str, str] = {
    "kpn": "Klebsiella pneumoniae",
    "eco": "Escherichia coli",
    "sau": "Staphylococcus aureus",
    "aba": "Acinetobacter baumannii",
    "pae": "Pseudomonas aeruginosa",
    "sen": "Salmonella enterica",
    "sal": "Salmonella enterica",
}

WHONET_SPEC_MAP: dict[str, str] = {
    "bl": "Blood",
    "ur": "Urine",
    "pu": "Wound / Pus",
    "sp": "Sputum",
    "st": "Stool",
    "mi": "Milk (Mastitis)",
}

WHONET_ABX_COLUMNS: list[tuple[str, str, str]] = [
    ("CRO", "Ceftriaxone", "3rd Gen Cephalosporin"),
    ("CTX", "Ceftriaxone", "3rd Gen Cephalosporin"),
    ("MEM", "Meropenem", "Carbapenem"),
    ("CIP", "Ciprofloxacin", "Fluoroquinolone"),
    ("GEN", "Gentamicin", "Aminoglycoside"),
    ("FOX", "Cefoxitin", "Penicillinase-stable Penicillin"),
    ("VAN", "Vancomycin", "Glycopeptide"),
    ("NIT", "Nitrofurantoin", "Nitrofuran"),
    ("AMP", "Ampicillin", "Penicillin"),
]

COUNTY_ORG_UNITS: dict[str, str] = {
    "Nairobi": "KE_COUNTY_047",
    "Mombasa": "KE_COUNTY_001",
    "Kisumu": "KE_COUNTY_042",
    "Nakuru": "KE_COUNTY_032",
    "Uasin Gishu": "KE_COUNTY_027",
    "Kiambu": "KE_COUNTY_022",
    "Kilifi": "KE_COUNTY_003",
    "Machakos": "KE_COUNTY_016",
    "Kakamega": "KE_COUNTY_037",
    "Garissa": "KE_COUNTY_007",
    "Nyeri": "KE_COUNTY_019",
    "Meru": "KE_COUNTY_012",
}


def _glass_lookup(conn: sqlite3.Connection | None) -> dict[tuple[str, str], str]:
    if conn is None:
        return {}
    rows = conn.execute("SELECT source_field, local_value, glass_label FROM glass_mappings WHERE mapped = 1").fetchall()
    return {(str(r["source_field"]).lower(), str(r["local_value"]).lower()): str(r["glass_label"] or r["local_value"]) for r in rows}


def _resolve_glass(glass_map: dict[tuple[str, str], str], field: str, raw_value: str) -> str:
    cleaned = raw_value.strip()
    if not cleaned:
        return cleaned
    return glass_map.get((field.lower(), cleaned.lower()), cleaned)


def parse_whonet_text(conn: sqlite3.Connection, raw_text: str) -> list[dict[str, Any]]:
    """
    Parses WHONET CSV or tab-delimited exports into normalized AMR Nexus isolate records.
    Supports standard WHONET columns (PATIENT_ID, ORGANISM, SPEC_TYPE, DATE_SPEC, WARD,
    INSTITUTION, COUNTY, plus antibiotic disk/MIC columns like CRO_ND30, MEM_NM, CIP_ND5).
    """
    cleaned = raw_text.strip()
    if not cleaned:
        return []
    delimiter = "\t" if "\t" in cleaned.splitlines()[0] else ","
    reader = csv.DictReader(io.StringIO(cleaned), delimiter=delimiter)
    glass_map = _glass_lookup(conn)

    parsed_rows: list[dict[str, Any]] = []
    for row in reader:
        norm = {str(k).strip().upper(): (v or "").strip() for k, v in row.items() if k}
        patient_id = norm.get("PATIENT_ID") or norm.get("IDENTIFICATION") or norm.get("SPEC_NUM")
        if not patient_id:
            continue

        org_raw = norm.get("ORGANISM") or "kpn"
        pathogen = _resolve_glass(glass_map, "pathogen", WHONET_ORG_MAP.get(org_raw.lower(), org_raw))
        spec_raw = norm.get("SPEC_TYPE") or "bl"
        specimen = _resolve_glass(glass_map, "specimen", WHONET_SPEC_MAP.get(spec_raw.lower(), spec_raw))
        county = norm.get("COUNTY") or norm.get("COUNTRY_A") or ""
        if not county:
            raise ValueError(
                f"WHONET row for patient '{patient_id}' is missing required COUNTY column."
            )
        facility = norm.get("INSTITUTION") or norm.get("LABORATORY") or f"{county} WHONET Lab"
        ward = norm.get("WARD") or norm.get("DEPARTMENT") or ""
        origin = "hospital" if (norm.get("ORIGIN", "").lower() in {"ho", "hosp", "hospital"} or ward) else "community"
        sector = norm.get("SECTOR") or "Human"
        if sector.lower() not in {"human", "animal", "environment"}:
            sector = "Human"
        coll_date = norm.get("DATE_SPEC") or datetime.now(timezone.utc).strftime("%Y-%m-%d")

        # Extract tested antibiotics from WHONET columns (e.g. CRO_ND30, MEM_NM, CRO_SIR)
        matched_abx = False
        for col_key, val in norm.items():
            if not val:
                continue
            prefix = col_key.split("_")[0]
            abx_match = next(((abx, cls) for code, abx, cls in WHONET_ABX_COLUMNS if code == prefix), None)
            if not abx_match:
                continue
            abx_name, abx_cls = abx_match
            matched_abx = True
            sir = val.upper() if val.upper() in {"S", "I", "R"} else None
            mic = None
            zone = None
            if sir is None:
                try:
                    num = float(val.lstrip("<>="))
                    if "_NM" in col_key or "_EM" in col_key:
                        mic = num
                        sir = "R" if num >= 4 else ("S" if num <= 1 else "I")
                    else:
                        zone = num
                        sir = "S" if num >= 23 else ("R" if num <= 18 else "I")
                except ValueError:
                    sir = "R"

            parsed_rows.append(
                {
                    "patient_id_hash": patient_id,
                    "county": county,
                    "sub_county": norm.get("SUB_COUNTY") or "Central",
                    "facility_name": facility,
                    "facility_type": "WHONET Sentinel Lab",
                    "sector": sector.title(),
                    "specimen_type": specimen,
                    "pathogen": pathogen,
                    "test_method": "WHONET Export",
                    "antibiotic_tested": abx_name,
                    "antibiotic_class": abx_cls,
                    "sir_result": sir,
                    "mic_value": mic,
                    "zone_diameter_mm": zone,
                    "collection_date": coll_date[:10],
                    "ward_type": ward or None,
                    "infection_origin": origin,
                    "esbl_flag": "yes" if norm.get("ESBL", "").lower() in {"+", "pos", "yes", "1"} else "unknown",
                }
            )

        if not matched_abx:
            sir_fallback = (norm.get("SIR") or norm.get("RESULT") or "R").upper()
            if sir_fallback not in {"S", "I", "R"}:
                sir_fallback = "R"
            parsed_rows.append(
                {
                    "patient_id_hash": patient_id,
                    "county": county,
                    "sub_county": "Central",
                    "facility_name": facility,
                    "facility_type": "WHONET Sentinel Lab",
                    "sector": sector.title(),
                    "specimen_type": specimen,
                    "pathogen": pathogen,
                    "test_method": "WHONET Export",
                    "antibiotic_tested": _resolve_glass(glass_map, "antibiotic", norm.get("ANTIBIOTIC") or "Ceftriaxone"),
                    "antibiotic_class": "3rd Gen Cephalosporin",
                    "sir_result": sir_fallback,
                    "collection_date": coll_date[:10],
                    "ward_type": ward or None,
                    "infection_origin": origin,
                }
            )

    return parsed_rows


def parse_fhir_bundle(bundle: dict[str, Any], conn: sqlite3.Connection | None = None) -> list[dict[str, Any]]:
    """
    Parses an HL7 FHIR R4 Bundle or DiagnosticReport containing Microbiology Observation
    entries into normalized AMR Nexus isolate payloads mapped through GLASS mappings.
    """
    glass_map = _glass_lookup(conn)
    resources: list[dict[str, Any]] = []
    if bundle.get("resourceType") == "Bundle":
        for entry in bundle.get("entry") or []:
            if isinstance(entry, dict) and isinstance(entry.get("resource"), dict):
                resources.append(entry["resource"])
    elif bundle.get("resourceType") in {"DiagnosticReport", "Observation"}:
        resources.append(bundle)

    observations = [r for r in resources if r.get("resourceType") == "Observation"]
    reports = [r for r in resources if r.get("resourceType") == "DiagnosticReport"]
    if not observations and reports:
        for rep in reports:
            for c in rep.get("contained") or []:
                if isinstance(c, dict) and c.get("resourceType") == "Observation":
                    observations.append(c)

    header_meta = reports[0] if reports else (observations[0] if observations else {})
    subject_ref = str((header_meta.get("subject") or {}).get("reference") or "").strip()
    patient_hash = subject_ref.split("/")[-1].strip() if subject_ref else ""
    if not patient_hash:
        raise ValueError("FHIR payload is missing required subject.reference for patient identity.")
    county = str((header_meta.get("meta") or {}).get("county") or bundle.get("county") or "").strip()
    if not county:
        raise ValueError("FHIR payload is missing required county metadata (meta.county or bundle.county).")
    facility = str((header_meta.get("performer") or [{}])[0].get("display") or f"{county} HL7 FHIR Lab")
    effective = str(header_meta.get("effectiveDateTime") or datetime.now(timezone.utc).strftime("%Y-%m-%d"))[:10]

    items: list[dict[str, Any]] = []
    for obs in observations:
        raw_abx = str(((obs.get("code") or {}).get("text")) or ((obs.get("code") or {}).get("coding") or [{}])[0].get("display") or "Ceftriaxone")
        code_text = _resolve_glass(glass_map, "antibiotic", raw_abx)
        interp = (obs.get("interpretation") or [{}])[0]
        interp_code = str(((interp.get("coding") or [{}])[0].get("code")) or "R").upper()
        if interp_code not in {"S", "I", "R"}:
            interp_code = "R"
        val_qty = (obs.get("valueQuantity") or {}).get("value")
        raw_pathogen = str(((obs.get("bodySite") or {}).get("text")) or bundle.get("pathogen") or "Klebsiella pneumoniae")
        pathogen = _resolve_glass(glass_map, "pathogen", raw_pathogen)
        raw_specimen = str(((obs.get("specimen") or {}).get("display")) or bundle.get("specimen_type") or "Blood")
        specimen = _resolve_glass(glass_map, "specimen", raw_specimen)
        items.append(
            {
                "patient_id_hash": patient_hash,
                "county": county,
                "sub_county": "Central",
                "facility_name": facility,
                "facility_type": "FHIR-Connected LIS",
                "sector": "Human",
                "specimen_type": specimen,
                "pathogen": pathogen,
                "test_method": "HL7 FHIR R4 Observation",
                "antibiotic_tested": code_text,
                "antibiotic_class": "3rd Gen Cephalosporin" if "cef" in code_text.lower() else "Carbapenem" if "meropenem" in code_text.lower() else "Fluoroquinolone",
                "sir_result": interp_code,
                "mic_value": float(val_qty) if val_qty is not None else None,
                "collection_date": effective,
                "ward_type": str((obs.get("meta") or {}).get("ward") or "Medical"),
                "infection_origin": "hospital",
            }
        )

    return items


CANONICAL_GLASS_SUGGESTIONS: dict[tuple[str, str], dict[str, str]] = {
    ("pathogen", "klebsiella pneumoniae"): {"code": "KPN", "label": "Klebsiella pneumoniae", "system": "SNOMED CT"},
    ("pathogen", "escherichia coli"): {"code": "ECO", "label": "Escherichia coli", "system": "SNOMED CT"},
    ("pathogen", "staphylococcus aureus"): {"code": "SAU", "label": "Staphylococcus aureus", "system": "SNOMED CT"},
    ("pathogen", "acinetobacter baumannii"): {"code": "ABA", "label": "Acinetobacter baumannii", "system": "SNOMED CT"},
    ("pathogen", "pseudomonas aeruginosa"): {"code": "PAE", "label": "Pseudomonas aeruginosa", "system": "SNOMED CT"},
    ("pathogen", "salmonella enterica"): {"code": "SEN", "label": "Salmonella enterica", "system": "SNOMED CT"},
    ("specimen", "blood"): {"code": "BLOOD", "label": "Bloodstream (GLASS-SPEC-01)", "system": "SNOMED CT"},
    ("specimen", "urine"): {"code": "URINE", "label": "Urinary tract (GLASS-SPEC-02)", "system": "SNOMED CT"},
    ("specimen", "stool"): {"code": "STOOL", "label": "Stool / Enteric (GLASS-SPEC-03)", "system": "SNOMED CT"},
    ("specimen", "wound / pus"): {"code": "WOUND", "label": "Purulent / Wound exudate (GLASS-SPEC-04)", "system": "SNOMED CT"},
    ("specimen", "sputum"): {"code": "RESP", "label": "Lower respiratory tract (GLASS-SPEC-05)", "system": "SNOMED CT"},
    ("specimen", "milk (mastitis)"): {"code": "MILK", "label": "Veterinary Mastitis Milk", "system": "WHO Tricycle / VET"},
    ("specimen", "wastewater"): {"code": "WWATER", "label": "Environmental Wastewater Effluent", "system": "WHO Tricycle"},
    ("antibiotic", "ceftriaxone"): {"code": "CRO", "label": "Ceftriaxone (J01DD04)", "system": "WHO ATC / LOINC"},
    ("antibiotic", "ceftazidime"): {"code": "CAZ", "label": "Ceftazidime (J01DD02)", "system": "WHO ATC / LOINC"},
    ("antibiotic", "meropenem"): {"code": "MEM", "label": "Meropenem (J01DH02)", "system": "WHO ATC / LOINC"},
    ("antibiotic", "ciprofloxacin"): {"code": "CIP", "label": "Ciprofloxacin (J01MA02)", "system": "WHO ATC / LOINC"},
    ("antibiotic", "gentamicin"): {"code": "GEN", "label": "Gentamicin (J01GB03)", "system": "WHO ATC / LOINC"},
    ("antibiotic", "amikacin"): {"code": "AMK", "label": "Amikacin (J01GB06)", "system": "WHO ATC / LOINC"},
    ("antibiotic", "oxacillin"): {"code": "OXA", "label": "Oxacillin (J01CF04)", "system": "WHO ATC / LOINC"},
    ("antibiotic", "cefoxitin"): {"code": "FOX", "label": "Cefoxitin (J01DC01)", "system": "WHO ATC / LOINC"},
    ("antibiotic", "vancomycin"): {"code": "VAN", "label": "Vancomycin (J01XA01)", "system": "WHO ATC / LOINC"},
    ("antibiotic", "colistin"): {"code": "COL", "label": "Colistin (J01XB01)", "system": "WHO ATC / LOINC"},
    ("antibiotic", "ampicillin"): {"code": "AMP", "label": "Ampicillin (J01CA01)", "system": "WHO ATC / LOINC"},
    ("antibiotic", "nitrofurantoin"): {"code": "NIT", "label": "Nitrofurantoin (J01XE01)", "system": "WHO ATC / LOINC"},
    ("antibiotic", "azithromycin"): {"code": "AZM", "label": "Azithromycin (J01FA10)", "system": "WHO ATC / LOINC"},
}


def find_unmapped_terms(conn: sqlite3.Connection, rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    mapped_rows = conn.execute("SELECT source_field, local_value FROM glass_mappings WHERE mapped = 1").fetchall()
    mapped_set = {(str(r["source_field"]).lower(), str(r["local_value"]).lower()) for r in mapped_rows}
    counts: dict[tuple[str, str], int] = {}
    display_val: dict[tuple[str, str], str] = {}

    for row in rows:
        checks = [
            ("pathogen", str(row.get("pathogen") or "").strip()),
            ("antibiotic", str(row.get("antibiotic_tested") or "").strip()),
            ("specimen", str(row.get("specimen_type") or "").strip()),
        ]
        for sf, val in checks:
            if not val or val.lower() in {"pending", "empiric (pending culture)"}:
                continue
            key = (sf, val.lower())
            if key not in mapped_set:
                counts[key] = counts.get(key, 0) + 1
                display_val[key] = val

    out: list[dict[str, Any]] = []
    for (sf, low_val), occ in sorted(counts.items(), key=lambda x: -x[1]):
        sug = CANONICAL_GLASS_SUGGESTIONS.get((sf, low_val))
        out.append(
            {
                "source_field": sf,
                "local_value": display_val[(sf, low_val)],
                "occurrences": occ,
                "suggested_code": sug["code"] if sug else display_val[(sf, low_val)][:4].upper(),
                "suggested_label": sug["label"] if sug else display_val[(sf, low_val)],
                "terminology_system": sug["system"] if sug else ("SNOMED CT" if sf in {"pathogen", "specimen"} else "WHO ATC / LOINC"),
            }
        )
    return out


def build_dhis2_payload(conn: sqlite3.Connection, *, period: str | None = None, county: str | None = None) -> dict[str, Any]:
    pe = period or datetime.now(timezone.utc).strftime("%Y%m")
    params: list[Any] = []
    where = "WHERE isolates_n > 0"
    if county:
        where += " AND county = ?"
        params.append(county)

    rows = conn.execute(f"SELECT county, isolates_n, mdr_count FROM county_metrics {where}", params).fetchall()
    data_values: list[dict[str, Any]] = []
    for r in rows:
        c_name = str(r["county"])
        org_unit = COUNTY_ORG_UNITS.get(c_name, f"KE_COUNTY_{c_name[:3].upper()}")
        total = int(r["isolates_n"])
        mdr = int(r["mdr_count"])
        rate = round((mdr / total) * 100.0, 1) if total else 0.0
        data_values.extend(
            [
                {"dataElement": "AMR_ISOLATES_TOTAL", "period": pe, "orgUnit": org_unit, "county": c_name, "value": total},
                {"dataElement": "AMR_MDR_CONFIRMED_OR_PROB", "period": pe, "orgUnit": org_unit, "county": c_name, "value": mdr},
                {"dataElement": "AMR_MDR_RATE_PCT", "period": pe, "orgUnit": org_unit, "county": c_name, "value": rate},
            ]
        )

    return {
        "dataSet": "KE_MOH_AMR_GLASS_MONTHLY",
        "completeDate": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "period": pe,
        "orgUnitsCount": len(rows),
        "dataValues": data_values,
    }
