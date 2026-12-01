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
        county = norm.get("COUNTY") or norm.get("COUNTRY_A") or "Nairobi"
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
    subject_ref = str((header_meta.get("subject") or {}).get("reference") or "pt_fhir_001")
    patient_hash = subject_ref.split("/")[-1].strip() or "pt_fhir_001"
    county = str((header_meta.get("meta") or {}).get("county") or bundle.get("county") or "Nairobi")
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
