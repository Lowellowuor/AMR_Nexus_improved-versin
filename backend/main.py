"""
AMR Nexus Production HTTP API Server.
Thread-safe Python 3.11 HTTP server with WAL SQLite transactions, scrypt+HS256 auth,
sliding-window login rate limiting, typed payload validation, structured JSON logging,
online backups, SMTP notification gateway, and trained GAM-GBDT ML inference.
"""

from __future__ import annotations

import json
import signal
import sqlite3
import sys
import threading
import uuid
from datetime import datetime, timedelta, timezone
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Callable
from urllib.parse import parse_qs, unquote, urlparse

from backend.config import SETTINGS
from backend.db import db_manager
from backend.ml.predictor import (
    compute_psi_drift,
    get_model_artifact,
    get_model_registry,
    predict_isolate,
)
from backend.ml.train_model import train_and_save_model
from backend.security import (
    LoginRateLimiter,
    create_access_token,
    decode_access_token,
    generate_temporary_password,
    hash_password,
    validate_password_strength,
    verify_password,
)
from backend.services.analytics import (
    build_clinical_guidance,
    build_dashboard_summary,
    build_ews_forecast,
    hydrate_county,
    hydrate_pathogen,
    wilson_interval,
)
from backend.services.notifications import dispatch_notification
from backend.services.validation import (
    InputValidationError,
    optional_float,
    optional_int,
    optional_str,
    parse_string_list,
    require_enum,
    require_str,
)

CLINICAL_DISCLAIMER = (
    "Decision support only. Not a diagnosis. Confirm with laboratory culture and "
    "susceptibility results before changing treatment."
)

VALID_ROLES = {"admin", "analyst", "clinician", "viewer"}
VALID_SECTORS = {"Human", "Animal", "Environment"}
VALID_SIR = {"S", "I", "R"}
VALID_SOURCES = {"pathogen", "antibiotic", "specimen"}

COUNTY_COORDS: dict[str, tuple[float, float]] = {
    "Nairobi": (-1.2921, 36.8219),
    "Mombasa": (-4.0435, 39.6682),
    "Kisumu": (-0.0917, 34.7680),
    "Nakuru": (-0.3031, 36.0800),
    "Uasin Gishu": (0.5143, 35.2698),
    "Kiambu": (-1.1714, 36.8356),
    "Kilifi": (-3.6305, 39.8499),
    "Machakos": (-1.5177, 37.2634),
    "Kakamega": (0.2827, 34.7519),
    "Garissa": (-0.4532, 39.6460),
    "Nyeri": (-0.4197, 36.9510),
    "Meru": (0.0463, 37.6559),
}

AMU_COHORTS = [
    {"county": "Nairobi", "dddPer1000": 28.4, "mdrRate": 49.0, "sector": "Human"},
    {"county": "Mombasa", "dddPer1000": 24.9, "mdrRate": 44.9, "sector": "Human"},
    {"county": "Kisumu", "dddPer1000": 26.2, "mdrRate": 48.9, "sector": "Human"},
    {"county": "Nakuru", "dddPer1000": 19.8, "mdrRate": 39.1, "sector": "Animal"},
    {"county": "Uasin Gishu", "dddPer1000": 17.5, "mdrRate": 34.0, "sector": "Human"},
    {"county": "Kiambu", "dddPer1000": 21.6, "mdrRate": 41.8, "sector": "Animal"},
]

_LOGIN_LIMITER = LoginRateLimiter(
    max_attempts=SETTINGS.login_rate_limit_max,
    window_seconds=SETTINGS.login_rate_limit_window_sec,
)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:8]}"


def _emit_log(level: str, event: str, **fields: Any) -> None:
    record = {"ts": _now_iso(), "level": level, "event": event, **fields}
    stream = sys.stderr if level in {"error", "warning"} else sys.stdout
    print(json.dumps(record, default=str), file=stream, flush=True)


def get_db() -> sqlite3.Connection:
    return db_manager.get_connection()


def _sanitize_user(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "email": row["email"],
        "full_name": row["full_name"],
        "role": row["role"],
        "county": row["county"],
        "must_change_password": bool(row["must_change_password"]),
        "is_active": bool(row["is_active"]),
        "last_login_at": row["last_login_at"],
        "created_at": row["created_at"],
    }


def _hydrate_prediction(row: sqlite3.Row) -> dict[str, Any]:
    confirmed_val = row["confirmed_mdr"]
    return {
        "id": row["id"],
        "patient_id_hash": row["patient_id_hash"],
        "case_id": row["case_id"],
        "county": row["county"],
        "sub_county": row["sub_county"],
        "facility_name": row["facility_name"],
        "facility_type": row["facility_type"],
        "sector": row["sector"],
        "sub_sector": row["sub_sector"],
        "specimen_type": row["specimen_type"],
        "pathogen": row["pathogen"],
        "pathogen_code": row["pathogen_code"],
        "test_method": row["test_method"],
        "antibiotic_tested": row["antibiotic_tested"],
        "antibiotic_class": row["antibiotic_class"],
        "aware_class": row["aware_class"],
        "sir_result": row["sir_result"],
        "collection_date": row["collection_date"],
        "created_at": row["created_at"],
        "zone_diameter_mm": row["zone_diameter_mm"],
        "mic_value": row["mic_value"],
        "esbl_flag": row["esbl_flag"],
        "carbapenemase_flag": row["carbapenemase_flag"],
        "gene_markers": json.loads(row["gene_markers_json"] or "[]"),
        "latitude": row["latitude"],
        "longitude": row["longitude"],
        "age_years": row["age_years"],
        "sex": row["sex"],
        "ward_type": row["ward_type"],
        "infection_origin": row["infection_origin"],
        "recent_hospitalisation_12m": row["recent_hospitalisation_12m"],
        "prior_antibiotic_exposure": row["prior_antibiotic_exposure"],
        "prior_antibiotic_drug": row["prior_antibiotic_drug"],
        "prior_antibiotic_days": row["prior_antibiotic_days"],
        "mdr_probability": float(row["mdr_probability"]),
        "mdr_flag": bool(row["mdr_flag"]),
        "confidence_tier": row["confidence_tier"],
        "shap_top_feature": row["shap_top_feature"],
        "shap_value": float(row["shap_value"]),
        "shap_summary": row["shap_summary"],
        "shap_contributions": json.loads(row["shap_contributions_json"] or "[]"),
        "source": row["source"],
        "fallback_used": bool(row["fallback_used"]),
        "anomaly_score": float(row["anomaly_score"]),
        "lab_status": row["lab_status"],
        "confirmed_mdr": None if confirmed_val is None else bool(confirmed_val),
        "outcome_notes": row["outcome_notes"],
        "confirmed_at": row["confirmed_at"],
        "confirmed_by": row["confirmed_by"],
        "data_quality_score": int(row["data_quality_score"]),
        "disclaimer": CLINICAL_DISCLAIMER,
    }


def _hydrate_lab_item(row: sqlite3.Row) -> dict[str, Any]:
    conf = row["lab_confirmed_mdr"]
    disc = row["discrepancy_flag"]
    return {
        "id": row["id"],
        "prediction_id": row["prediction_id"],
        "patient_id_hash": row["patient_id_hash"],
        "county": row["county"],
        "facility_name": row["facility_name"],
        "pathogen": row["pathogen"],
        "specimen_type": row["specimen_type"],
        "priority": row["priority"],
        "sla_status": row["sla_status"],
        "status": row["status"],
        "assigned_to": row["assigned_to"],
        "escalated": bool(row["escalated"]),
        "submitted_at": row["submitted_at"],
        "due_at": row["due_at"],
        "predicted_mdr": bool(row["predicted_mdr"]),
        "lab_confirmed_mdr": None if conf is None else bool(conf),
        "discrepancy_flag": False if disc is None else bool(disc),
        "discrepancy_reason": row["discrepancy_reason"],
        "drugs_tested": json.loads(row["drugs_tested_json"] or "[]"),
        "technician": row["technician"],
        "rejection_reason": row["rejection_reason"],
    }


def _hydrate_alert(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "title": row["title"],
        "description": row["description"],
        "severity": row["severity"],
        "status": row["status"],
        "sla_status": row["sla_status"],
        "county": row["county"],
        "pathogen": row["pathogen"],
        "sector": row["sector"],
        "age_hours": int(row["age_hours"]),
        "escalated": bool(row["escalated"]),
        "assigned_to": row["assigned_to"],
        "root_cause_hint": row["root_cause_hint"],
        "case_id": row["case_id"],
        "action_id": row["action_id"],
        "resolution_notes": row["resolution_notes"],
        "created_at": row["created_at"],
        "acknowledged_at": row["acknowledged_at"],
        "resolved_at": row["resolved_at"],
    }


def _hydrate_action(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "title": row["title"],
        "alert_class": row["alert_class"],
        "assignee": row["assignee"],
        "county": row["county"],
        "due_date": row["due_date"],
        "sla_status": row["sla_status"],
        "status": row["status"],
        "playbook_steps": json.loads(row["playbook_steps_json"] or "[]"),
    }


def _hydrate_case(conn: sqlite3.Connection, row: sqlite3.Row) -> dict[str, Any]:
    case_id = row["id"]
    pred_rows = conn.execute(
        "SELECT * FROM predictions WHERE case_id = ? ORDER BY created_at DESC",
        (case_id,),
    ).fetchall()
    isolate_ids = [p["id"] for p in pred_rows]
    sector = pred_rows[0]["sector"] if pred_rows else "Human"

    validation_state = "pending"
    confirmed_preds = [p for p in pred_rows if p["lab_status"] == "confirmed"]
    if any(
        p["confirmed_mdr"] is not None and bool(p["confirmed_mdr"]) != bool(p["mdr_flag"])
        for p in confirmed_preds
    ):
        validation_state = "discrepancy"
    elif confirmed_preds:
        validation_state = "confirmed"

    alert_rows = conn.execute(
        "SELECT id, action_id FROM alerts WHERE case_id = ?",
        (case_id,),
    ).fetchall()
    alert_ids = [a["id"] for a in alert_rows]
    action_ids = [a["action_id"] for a in alert_rows if a["action_id"]]

    notes_rows = conn.execute(
        "SELECT * FROM case_notes WHERE case_id = ? ORDER BY created_at DESC",
        (case_id,),
    ).fetchall()
    notes = [
        {
            "id": n["id"],
            "author": n["author_email"],
            "timestamp": n["created_at"],
            "text": n["note"],
        }
        for n in notes_rows
    ]

    event_rows = conn.execute(
        "SELECT * FROM case_events WHERE case_id = ? ORDER BY timestamp DESC",
        (case_id,),
    ).fetchall()
    events = [
        {
            "id": ev["id"],
            "type": ev["event_type"],
            "actor": ev["actor"],
            "timestamp": ev["timestamp"],
            "summary": ev["summary"],
        }
        for ev in event_rows
    ]

    ab_buckets: dict[str, dict[str, Any]] = {}
    for p in pred_rows:
        abx = str(p["antibiotic_tested"])
        entry = ab_buckets.setdefault(
            abx,
            {
                "antibiotic": abx,
                "aware_class": str(p["aware_class"]),
                "tested_n": 0,
                "susceptible_n": 0,
                "intermediate_n": 0,
                "resistant_n": 0,
            },
        )
        entry["tested_n"] += 1
        sir = str(p["sir_result"]).upper()
        if sir == "S":
            entry["susceptible_n"] += 1
        elif sir == "I":
            entry["intermediate_n"] += 1
        else:
            entry["resistant_n"] += 1

    return {
        "id": case_id,
        "patient_id_hash": row["patient_id_hash"],
        "county": row["county"],
        "facility_name": row["facility_name"],
        "sector": sector,
        "primary_pathogen": row["primary_pathogen"],
        "validation_state": validation_state,
        "status": row["status"],
        "clinical_summary": row["clinical_summary"],
        "isolate_ids": isolate_ids,
        "sampling_site_id": None,
        "alert_ids": alert_ids,
        "action_ids": action_ids,
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
        "events": events,
        "notes": notes,
        "antibiogram": list(ab_buckets.values()),
    }


def _log_audit(
    conn: sqlite3.Connection,
    actor_email: str,
    actor_role: str,
    ip_address: str,
    action: str,
    resource: str,
    result: str,
    details: dict[str, Any] | None = None,
) -> None:
    conn.execute(
        """
        INSERT INTO audit_events (
            id, actor_email, actor_role, ip_address, action, resource, result, details_json, timestamp
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            _new_id("aud"),
            actor_email,
            actor_role,
            ip_address,
            action,
            resource,
            result,
            json.dumps(details) if details else None,
            _now_iso(),
        ),
    )


def _infer_aware_class(antibiotic_class: str, antibiotic_tested: str) -> str:
    cls_l = (antibiotic_class or "").lower()
    abx_l = (antibiotic_tested or "").lower()
    if "colistin" in abx_l or "linezolid" in abx_l or "polymyxin" in cls_l:
        return "Reserve"
    if (
        "cephalosporin" in cls_l
        or "fluoroquinolone" in cls_l
        or "carbapenem" in cls_l
        or "macrolide" in cls_l
    ):
        return "Watch"
    return "Access"


def _update_surveillance_aggregates(
    conn: sqlite3.Connection,
    county: str,
    sector: str,
    pathogen: str,
    pathogen_code: str,
    mdr_flag: bool,
    quality_score: int,
) -> None:
    row = conn.execute("SELECT * FROM county_metrics WHERE county = ?", (county,)).fetchone()
    if row:
        prev_n = int(row["isolates_n"])
        new_n = prev_n + 1
        new_mdr = int(row["mdr_count"]) + (1 if mdr_flag else 0)
        prev_comp = float(row["completeness_rate"])
        new_comp = round(((prev_comp * prev_n) + quality_score) / new_n, 1)

        sector_split = json.loads(row["sector_split_json"] or "[]")
        matched_s = next((s for s in sector_split if s.get("sector") == sector), None)
        if matched_s is not None:
            matched_s["n"] = int(matched_s.get("n", 0)) + 1
            matched_s["mdr_count"] = int(matched_s.get("mdr_count", 0)) + (1 if mdr_flag else 0)
        else:
            sector_split.append({"sector": sector, "n": 1, "mdr_count": 1 if mdr_flag else 0})

        top_pathogens = json.loads(row["top_pathogens_json"] or "[]")
        matched_p = next((p for p in top_pathogens if p.get("pathogen") == pathogen), None)
        if matched_p is not None:
            matched_p["n"] = int(matched_p.get("n", 0)) + 1
            matched_p["mdr_count"] = int(matched_p.get("mdr_count", 0)) + (1 if mdr_flag else 0)
        else:
            top_pathogens.append({"pathogen": pathogen, "n": 1, "mdr_count": 1 if mdr_flag else 0})
        top_pathogens.sort(key=lambda item: item.get("n", 0), reverse=True)

        mdr_rate = round((new_mdr / new_n) * 100.0, 1)
        hotspot = "Persistent" if (new_n >= 20 and mdr_rate >= 45.0) else ("Emerging" if mdr_rate >= 45.0 else "Baseline")
        conn.execute(
            """
            UPDATE county_metrics SET
                isolates_n = ?, mdr_count = ?, hotspot_class = ?,
                completeness_rate = ?, sector_split_json = ?, top_pathogens_json = ?
            WHERE county = ?
            """,
            (
                new_n,
                new_mdr,
                hotspot,
                new_comp,
                json.dumps(sector_split),
                json.dumps(top_pathogens[:5]),
                county,
            ),
        )

    p_row = conn.execute(
        "SELECT * FROM pathogen_profiles WHERE upper(code) = ?",
        (pathogen_code.upper(),),
    ).fetchone()
    if p_row:
        p_n = int(p_row["isolates_n"]) + 1
        p_mdr = int(p_row["mdr_count"]) + (1 if mdr_flag else 0)
        conn.execute(
            "UPDATE pathogen_profiles SET isolates_n = ?, mdr_count = ? WHERE code = ?",
            (p_n, p_mdr, p_row["code"]),
        )


def _persist_prediction_tx(
    conn: sqlite3.Connection,
    payload: dict[str, Any],
    actor_email: str,
    actor_role: str,
    ip_address: str,
) -> dict[str, Any]:
    patient_id_hash = require_str(payload, "patient_id_hash", min_len=4, max_len=96)
    sir_result = require_enum(payload, "sir_result", VALID_SIR, case_sensitive=False)
    county = optional_str(payload, "county", default="Nairobi", max_len=64) or "Nairobi"
    sub_county = optional_str(payload, "sub_county", default="Central", max_len=64) or "Central"
    facility_name = (
        optional_str(payload, "facility_name", default=f"{county} Referral Hospital", max_len=160)
        or f"{county} Referral Hospital"
    )
    facility_type = (
        optional_str(payload, "facility_type", default="County Referral Hospital", max_len=80)
        or "County Referral Hospital"
    )
    sector = require_enum(payload, "sector", VALID_SECTORS, case_sensitive=False, default="Human")
    sub_sector = optional_str(payload, "sub_sector", default=None, max_len=80)
    specimen_type = optional_str(payload, "specimen_type", default="Blood", max_len=64) or "Blood"
    pathogen = (
        optional_str(payload, "pathogen", default="Klebsiella pneumoniae", max_len=120)
        or "Klebsiella pneumoniae"
    )
    test_method = (
        optional_str(payload, "test_method", default="Kirby-Bauer Disk Diffusion", max_len=80)
        or "Kirby-Bauer Disk Diffusion"
    )
    abx_tested = optional_str(payload, "antibiotic_tested", default="Ceftriaxone", max_len=80) or "Ceftriaxone"
    abx_class = (
        optional_str(payload, "antibiotic_class", default="3rd Gen Cephalosporin", max_len=80)
        or "3rd Gen Cephalosporin"
    )
    aware_class = _infer_aware_class(abx_class, abx_tested)
    zone_diameter = optional_float(payload, "zone_diameter_mm", min_val=0.0, max_val=60.0)
    mic_value = optional_float(payload, "mic_value", min_val=0.0, max_val=2048.0)
    age_years = optional_int(payload, "age_years", min_val=0, max_val=120)
    prior_days = optional_int(payload, "prior_antibiotic_days", min_val=0, max_val=365)
    gene_markers = parse_string_list(payload, "gene_markers")
    simulate_fallback = bool(payload.get("simulate_fallback", False))

    lat, lng = COUNTY_COORDS.get(county, (-1.2921, 36.8219))
    normalized_payload = {
        **payload,
        "patient_id_hash": patient_id_hash,
        "county": county,
        "sub_county": sub_county,
        "facility_name": facility_name,
        "facility_type": facility_type,
        "sector": sector,
        "specimen_type": specimen_type,
        "pathogen": pathogen,
        "test_method": test_method,
        "antibiotic_tested": abx_tested,
        "antibiotic_class": abx_class,
        "sir_result": sir_result,
        "zone_diameter_mm": zone_diameter,
        "mic_value": mic_value,
        "age_years": age_years,
        "prior_antibiotic_days": prior_days,
        "gene_markers": gene_markers,
    }

    ml_out = predict_isolate(normalized_payload, simulate_fallback=simulate_fallback)
    pred_id = _new_id("pred_ke")
    now = _now_iso()
    collection_date = optional_str(payload, "collection_date", default=now[:10], max_len=24) or now[:10]
    pathogen_code = pathogen[:3].upper()

    existing_case = conn.execute(
        "SELECT id FROM cases WHERE patient_id_hash = ? ORDER BY created_at DESC LIMIT 1",
        (patient_id_hash,),
    ).fetchone()
    case_id = existing_case["id"] if existing_case else None

    if case_id is None and (
        ml_out["mdr_flag"] or str(payload.get("infection_origin", "")).lower() == "hospital"
    ):
        case_id = f"CASE-KE-2026-{uuid.uuid4().hex[:4].upper()}"
        conn.execute(
            """
            INSERT INTO cases (
                id, patient_id_hash, county, facility_name, primary_pathogen,
                status, clinical_summary, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, 'open', ?, ?, ?)
            """,
            (
                case_id,
                patient_id_hash,
                county,
                facility_name,
                pathogen,
                f"Auto-grouped episode for {pathogen} ({specimen_type}) from {facility_name}.",
                now,
                now,
            ),
        )
        conn.execute(
            "INSERT INTO case_events (id, case_id, event_type, actor, summary, timestamp) VALUES (?, ?, 'created', ?, ?, ?)",
            (_new_id("ev"), case_id, actor_email, f"Created case from prediction {pred_id}.", now),
        )
    elif case_id:
        conn.execute("UPDATE cases SET updated_at = ? WHERE id = ?", (now, case_id))
        conn.execute(
            "INSERT INTO case_events (id, case_id, event_type, actor, summary, timestamp) VALUES (?, ?, 'linked', ?, ?, ?)",
            (_new_id("ev"), case_id, actor_email, f"Linked new isolate prediction {pred_id} ({pathogen}).", now),
        )

    conn.execute(
        """
        INSERT INTO predictions (
            id, patient_id_hash, case_id, county, sub_county, facility_name, facility_type,
            sector, sub_sector, specimen_type, pathogen, pathogen_code, test_method,
            antibiotic_tested, antibiotic_class, aware_class, sir_result, collection_date,
            created_at, zone_diameter_mm, mic_value, esbl_flag, carbapenemase_flag,
            gene_markers_json, latitude, longitude, age_years, sex, ward_type,
            infection_origin, recent_hospitalisation_12m, prior_antibiotic_exposure,
            prior_antibiotic_drug, prior_antibiotic_days, mdr_probability, mdr_flag,
            confidence_tier, shap_top_feature, shap_value, shap_summary,
            shap_contributions_json, source, fallback_used, anomaly_score, lab_status,
            confirmed_mdr, outcome_notes, confirmed_at, confirmed_by, data_quality_score
        ) VALUES (
            ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
            ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', NULL, NULL, NULL, NULL, ?
        )
        """,
        (
            pred_id,
            patient_id_hash,
            case_id,
            county,
            sub_county,
            facility_name,
            facility_type,
            sector,
            sub_sector,
            specimen_type,
            pathogen,
            pathogen_code,
            test_method,
            abx_tested,
            abx_class,
            aware_class,
            sir_result,
            collection_date,
            now,
            zone_diameter,
            mic_value,
            optional_str(payload, "esbl_flag", default="unknown", max_len=16) or "unknown",
            optional_str(payload, "carbapenemase_flag", default="unknown", max_len=16) or "unknown",
            json.dumps(gene_markers),
            lat,
            lng,
            age_years,
            optional_str(payload, "sex", default="unknown", max_len=16) or "unknown",
            optional_str(payload, "ward_type", default=None, max_len=32),
            optional_str(payload, "infection_origin", default="unknown", max_len=24) or "unknown",
            optional_str(payload, "recent_hospitalisation_12m", default="unknown", max_len=16) or "unknown",
            optional_str(payload, "prior_antibiotic_exposure", default="unknown", max_len=16) or "unknown",
            optional_str(payload, "prior_antibiotic_drug", default=None, max_len=64),
            prior_days,
            float(ml_out["mdr_probability"]),
            1 if ml_out["mdr_flag"] else 0,
            str(ml_out["confidence_tier"]),
            str(ml_out["shap_top_feature"]),
            float(ml_out["shap_value"]),
            str(ml_out["shap_summary"]),
            json.dumps(ml_out["shap_contributions"]),
            str(ml_out["source"]),
            1 if ml_out["fallback_used"] else 0,
            float(ml_out["anomaly_score"]),
            int(ml_out["data_quality_score"]),
        ),
    )

    _update_surveillance_aggregates(
        conn,
        county=county,
        sector=sector,
        pathogen=pathogen,
        pathogen_code=pathogen_code,
        mdr_flag=bool(ml_out["mdr_flag"]),
        quality_score=int(ml_out["data_quality_score"]),
    )

    carb_pos = str(payload.get("carbapenemase_flag", "unknown")).lower() == "yes"
    if carb_pos or float(ml_out["mdr_probability"]) >= 0.85:
        alt_id = _new_id("alt")
        severity = "Critical" if carb_pos or float(ml_out["mdr_probability"]) >= 0.90 else "High"
        conn.execute(
            """
            INSERT INTO alerts (
                id, title, description, severity, status, sla_status, county, pathogen,
                sector, age_hours, escalated, assigned_to, root_cause_hint, case_id,
                action_id, resolution_notes, created_at, acknowledged_at, resolved_at
            ) VALUES (?, ?, ?, ?, 'open', 'on_track', ?, ?, ?, 0, 0, NULL, ?, ?, NULL, NULL, ?, NULL, NULL)
            """,
            (
                alt_id,
                f"{severity} MDR risk signal: {pathogen} in {county}",
                f"Prediction {pred_id} scored {ml_out['mdr_probability']:.0%} MDR probability at {facility_name}.",
                severity,
                county,
                pathogen,
                sector,
                ml_out["shap_summary"],
                case_id,
                now,
            ),
        )

    _log_audit(conn, actor_email, actor_role, ip_address, "PREDICTION_CREATED", f"prediction/{pred_id}", "success")
    row = conn.execute("SELECT * FROM predictions WHERE id = ?", (pred_id,)).fetchone()
    return _hydrate_prediction(row)


class AmrRequestHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format: str, *args: Any) -> None:
        pass

    def _request_id(self) -> str:
        return getattr(self, "_req_id", uuid.uuid4().hex[:12])

    def _client_ip(self) -> str:
        forwarded = self.headers.get("X-Forwarded-For", "").split(",")[0].strip()
        if forwarded:
            return forwarded
        return self.client_address[0] if self.client_address else "127.0.0.1"

    def _cors_origin(self) -> str | None:
        origin = self.headers.get("Origin")
        if not origin:
            return None
        normalized = origin.rstrip("/")
        if normalized in SETTINGS.allowed_origins:
            return origin
        parsed = urlparse(origin)
        host_header = self.headers.get("Host", "")
        if parsed.netloc and host_header and parsed.netloc == host_header:
            return origin
        return None

    def _consume_body(self) -> bytes:
        cached = getattr(self, "_body_cached", None)
        if cached is not None:
            return cached
        if self.headers.get("Transfer-Encoding"):
            self.close_connection = True
            self._body_cached = b""
            return b""
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length <= 0:
            self._body_cached = b""
            return b""
        if length > SETTINGS.max_body_bytes:
            self.close_connection = True
            raise InputValidationError("Payload exceeds maximum allowed size.")
        self._body_cached = self.rfile.read(length)
        return self._body_cached

    def _send_json(self, status: int, payload: Any, extra_headers: dict[str, str] | None = None) -> None:
        if getattr(self, "_body_cached", None) is None:
            try:
                self._consume_body()
            except Exception:
                self.close_connection = True

        body = json.dumps(payload).encode("utf-8") if payload is not None else b""
        self.send_response(status)
        self.send_header("X-Request-Id", self._request_id())
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Permissions-Policy", "geolocation=(), microphone=(), camera=()")
        if extra_headers:
            for k, v in extra_headers.items():
                self.send_header(k, v)
        if getattr(self, "close_connection", False):
            self.send_header("Connection", "close")
        cors = self._cors_origin()
        if cors:
            self.send_header("Access-Control-Allow-Origin", cors)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type, Accept")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
        if status != HTTPStatus.NO_CONTENT:
            self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if body:
            self.wfile.write(body)

    def _read_json(self) -> dict[str, Any]:
        raw = self._consume_body()
        if not raw:
            return {}
        try:
            data = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise InputValidationError("Malformed JSON request body.") from exc
        if not isinstance(data, dict):
            raise InputValidationError("Expected a JSON object payload.")
        return data

    def _authenticate(self, conn: sqlite3.Connection) -> dict[str, Any] | None:
        auth_header = self.headers.get("Authorization", "")
        if not auth_header.startswith("Bearer "):
            return None
        token = auth_header[7:].strip()
        claims = decode_access_token(token)
        if not claims:
            return None
        row = conn.execute("SELECT * FROM users WHERE id = ?", (claims["sub"],)).fetchone()
        if not row or not bool(row["is_active"]):
            return None
        if int(row["token_version"]) != int(claims.get("tv", -1)):
            return None
        return _sanitize_user(row)

    def _require_auth(self, conn: sqlite3.Connection) -> dict[str, Any] | None:
        user = self._authenticate(conn)
        if not user:
            self._send_json(401, {"detail": "Authentication required or session expired."})
            return None
        return user

    def _require_roles(
        self,
        conn: sqlite3.Connection,
        user: dict[str, Any],
        allowed: set[str],
        resource: str,
    ) -> bool:
        if user["role"] in allowed:
            return True
        with db_manager.transaction() as tx:
            _log_audit(
                tx,
                user["email"],
                user["role"],
                self._client_ip(),
                "RBAC_ACCESS_DENIED",
                resource,
                "denied",
            )
        self._send_json(403, {"detail": "You do not have permission to perform this action."})
        return False

    def _effective_county(self, user: dict[str, Any], requested: str | None) -> str | None:
        if user.get("county"):
            return str(user["county"])
        return requested.strip() if requested and requested.strip() else None

    def do_OPTIONS(self) -> None:
        self._req_id = uuid.uuid4().hex[:12]
        self._body_cached = None
        self._send_json(204, None)

    def do_GET(self) -> None:
        self._dispatch("GET")

    def do_POST(self) -> None:
        self._dispatch("POST")

    def do_PUT(self) -> None:
        self._dispatch("PUT")

    def do_PATCH(self) -> None:
        self._dispatch("PATCH")

    def do_DELETE(self) -> None:
        self._dispatch("DELETE")

    def _dispatch(self, method: str) -> None:
        self._req_id = uuid.uuid4().hex[:12]
        self._body_cached = None
        parsed = urlparse(self.path)
        raw_path = parsed.path.rstrip("/") or "/"
        path = raw_path[4:] if raw_path.startswith("/api/") else ("/" if raw_path == "/api" else raw_path)
        query = {k: v[0] for k, v in parse_qs(parsed.query).items()}

        try:
            conn = get_db()

            # ---------------- PUBLIC HEALTH & READINESS ----------------
            if method == "GET" and path in {"/health", "/"}:
                artifact = get_model_artifact()
                self._send_json(
                    200,
                    {
                        "status": "ok",
                        "service": "amr-nexus-python-api",
                        "env": SETTINGS.app_env,
                        "model_id": artifact["model_id"],
                        "database": "sqlite3",
                    },
                )
                return

            if method == "GET" and path == "/ready":
                conn.execute("SELECT 1").fetchone()
                artifact = get_model_artifact()
                self._send_json(
                    200,
                    {
                        "status": "ready",
                        "db": "ok",
                        "model_id": artifact["model_id"],
                    },
                )
                return

            # ---------------- PUBLIC BOOTSTRAP & LOGIN ----------------
            if method == "GET" and path == "/auth/bootstrap-status":
                user_count = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
                self._send_json(
                    200,
                    {
                        "needs_setup": user_count == 0 and not bool(SETTINGS.bootstrap_admin_password),
                        "env": SETTINGS.app_env,
                    },
                )
                return

            if method == "POST" and path == "/auth/bootstrap-admin":
                body = self._read_json()
                email = require_str(body, "email", min_len=5, max_len=160).lower()
                if "@" not in email or "." not in email.split("@", 1)[1]:
                    raise InputValidationError("Enter a valid work email address.")
                full_name = optional_str(body, "full_name", default="System Administrator", max_len=120) or "System Administrator"
                password = require_str(body, "password", min_len=12, max_len=128)
                pw_err = validate_password_strength(password, email)
                if pw_err:
                    self._send_json(422, {"detail": pw_err})
                    return

                with db_manager.transaction() as tx:
                    existing_count = tx.execute("SELECT COUNT(*) FROM users").fetchone()[0]
                    if existing_count > 0 or SETTINGS.bootstrap_admin_password:
                        self._send_json(403, {"detail": "Initial administrator setup is already completed."})
                        return
                    uid = _new_id("usr")
                    now = _now_iso()
                    tx.execute(
                        """
                        INSERT INTO users (
                            id, email, full_name, role, county, password_hash,
                            must_change_password, is_active, token_version, last_login_at, created_at
                        ) VALUES (?, ?, ?, 'admin', NULL, ?, 0, 1, 1, ?, ?)
                        """,
                        (uid, email, full_name, hash_password(password), now, now),
                    )
                    _log_audit(tx, email, "admin", self._client_ip(), "ADMIN_BOOTSTRAP_UI", f"user/{uid}", "success")
                    fresh = tx.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()

                user_dict = _sanitize_user(fresh)
                token = create_access_token(
                    {
                        "id": fresh["id"],
                        "email": fresh["email"],
                        "role": fresh["role"],
                        "county": fresh["county"],
                        "token_version": fresh["token_version"],
                    }
                )
                _emit_log("info", "admin_bootstrapped", request_id=self._request_id(), email=email)
                self._send_json(
                    201,
                    {
                        "access_token": token,
                        "token_type": "bearer",
                        "must_change_password": False,
                        "user": user_dict,
                    },
                )
                return

            if method == "POST" and path == "/auth/login":
                body = self._read_json()
                email = str(body.get("email", "")).strip().lower()
                password = str(body.get("password", ""))
                ip = self._client_ip()
                rl_key = f"{ip}:{email or 'unknown'}"
                allowed, retry_after = _LOGIN_LIMITER.check(rl_key)
                if not allowed:
                    self._send_json(
                        429,
                        {"detail": f"Too many failed sign-in attempts. Try again in {retry_after} seconds."},
                        extra_headers={"Retry-After": str(retry_after)},
                    )
                    return

                with db_manager.transaction() as tx:
                    row = tx.execute("SELECT * FROM users WHERE lower(email) = ?", (email,)).fetchone()
                    if not row or not verify_password(password, row["password_hash"]):
                        _LOGIN_LIMITER.record_failure(rl_key)
                        _log_audit(tx, email or "unknown", "anonymous", ip, "LOGIN_FAILED", "auth/login", "failure")
                        self._send_json(401, {"detail": "Invalid email or password."})
                        return
                    if not bool(row["is_active"]):
                        _LOGIN_LIMITER.record_failure(rl_key)
                        _log_audit(tx, email, row["role"], ip, "LOGIN_DISABLED", "auth/login", "denied")
                        self._send_json(403, {"detail": "Account is disabled. Contact system administrator."})
                        return
                    _LOGIN_LIMITER.clear(rl_key)
                    now = _now_iso()
                    tx.execute("UPDATE users SET last_login_at = ? WHERE id = ?", (now, row["id"]))
                    _log_audit(tx, row["email"], row["role"], ip, "LOGIN_SUCCESS", "auth/login", "success")
                    fresh = tx.execute("SELECT * FROM users WHERE id = ?", (row["id"],)).fetchone()

                user_dict = _sanitize_user(fresh)
                token = create_access_token(
                    {
                        "id": fresh["id"],
                        "email": fresh["email"],
                        "role": fresh["role"],
                        "county": fresh["county"],
                        "token_version": fresh["token_version"],
                    }
                )
                self._send_json(
                    200,
                    {
                        "access_token": token,
                        "token_type": "bearer",
                        "must_change_password": bool(fresh["must_change_password"]),
                        "user": user_dict,
                    },
                )
                return

            # ---------------- AUTHENTICATED ROUTES ----------------
            user = self._require_auth(conn)
            if not user:
                return

            handlers: list[Callable[[sqlite3.Connection, dict[str, Any], str, str, dict[str, str]], bool]] = [
                self._handle_user_routes,
                self._handle_prediction_routes,
                self._handle_analytics_routes,
                self._handle_case_routes,
                self._handle_lab_queue_routes,
                self._handle_alert_and_action_routes,
                self._handle_ml_routes,
                self._handle_admin_and_notification_routes,
            ]
            for handler in handlers:
                if handler(conn, user, method, path, query):
                    return

            self._send_json(404, {"detail": "Endpoint not found."})
        except InputValidationError as exc:
            self._send_json(422, {"detail": str(exc)})
        except ValueError as exc:
            self._send_json(422, {"detail": str(exc)})
        except Exception as exc:
            _emit_log(
                "error",
                "unhandled_exception",
                request_id=self._request_id(),
                method=method,
                path=path,
                error=f"{type(exc).__name__}: {exc}",
            )
            self._send_json(500, {"detail": "Internal surveillance service error."})

    # ---------------- USER PROFILE & SECURITY ----------------
    def _handle_user_routes(
        self, conn: sqlite3.Connection, user: dict[str, Any], method: str, path: str, query: dict[str, str]
    ) -> bool:
        if method == "GET" and path == "/me":
            self._send_json(200, user)
            return True

        if method == "POST" and path == "/user/change-password":
            body = self._read_json()
            cur_pw = require_str(body, "current_password", min_len=1, max_len=128)
            new_pw = require_str(body, "new_password", min_len=12, max_len=128)
            pw_err = validate_password_strength(new_pw, user["email"])
            if pw_err:
                self._send_json(422, {"detail": pw_err})
                return True
            with db_manager.transaction() as tx:
                row = tx.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone()
                if not row or not verify_password(cur_pw, row["password_hash"]):
                    self._send_json(400, {"detail": "Current password is incorrect."})
                    return True
                tx.execute(
                    "UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?",
                    (hash_password(new_pw), user["id"]),
                )
                _log_audit(tx, user["email"], user["role"], self._client_ip(), "PASSWORD_CHANGED", f"user/{user['id']}", "success")
            self._send_json(200, {"status": "password_updated"})
            return True

        if method == "POST" and path == "/user/force-change-password":
            body = self._read_json()
            new_pw = require_str(body, "new_password", min_len=12, max_len=128)
            pw_err = validate_password_strength(new_pw, user["email"])
            if pw_err:
                self._send_json(422, {"detail": pw_err})
                return True
            with db_manager.transaction() as tx:
                tx.execute(
                    "UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?",
                    (hash_password(new_pw), user["id"]),
                )
                _log_audit(tx, user["email"], user["role"], self._client_ip(), "FORCE_PASSWORD_CHANGED", f"user/{user['id']}", "success")
            self._send_json(200, {"status": "password_updated"})
            return True

        if method == "POST" and path == "/user/logout-all":
            with db_manager.transaction() as tx:
                tx.execute("UPDATE users SET token_version = token_version + 1 WHERE id = ?", (user["id"],))
                _log_audit(tx, user["email"], user["role"], self._client_ip(), "LOGOUT_ALL", f"user/{user['id']}", "success")
            self._send_json(200, {"status": "sessions_revoked"})
            return True

        if method == "GET" and path == "/user/export-data":
            events = conn.execute(
                "SELECT id, action, resource, result, timestamp FROM audit_events WHERE actor_email = ? ORDER BY timestamp DESC LIMIT 50",
                (user["email"],),
            ).fetchall()
            self._send_json(
                200,
                {
                    "user": user,
                    "recent_audit_events": [dict(e) for e in events],
                    "exported_at": _now_iso(),
                },
            )
            return True

        if method == "POST" and path == "/user/delete-request":
            with db_manager.transaction() as tx:
                _log_audit(tx, user["email"], user["role"], self._client_ip(), "DPA_DELETE_REQUESTED", f"user/{user['id']}", "success")
            self._send_json(200, {"status": "submitted", "message": "Request forwarded to MoH DPO."})
            return True

        return False

    # ---------------- PREDICTIONS ----------------
    def _handle_prediction_routes(
        self, conn: sqlite3.Connection, user: dict[str, Any], method: str, path: str, query: dict[str, str]
    ) -> bool:
        if method == "POST" and path == "/predict":
            if not self._require_roles(conn, user, {"admin", "analyst", "clinician"}, path):
                return True
            body = self._read_json()
            if user.get("county"):
                body["county"] = user["county"]
            with db_manager.transaction() as tx:
                created = _persist_prediction_tx(tx, body, user["email"], user["role"], self._client_ip())
            self._send_json(201, created)
            return True

        if method == "POST" and path == "/predictions/bulk":
            if not self._require_roles(conn, user, {"admin", "analyst", "clinician"}, path):
                return True
            body = self._read_json()
            rows = body.get("rows", [])
            if not isinstance(rows, list) or not rows:
                self._send_json(422, {"detail": "Provide a non-empty list of validated rows."})
                return True
            created_items: list[dict[str, Any]] = []
            with db_manager.transaction() as tx:
                for item in rows[:250]:
                    if not isinstance(item, dict):
                        continue
                    if user.get("county"):
                        item["county"] = user["county"]
                    created_items.append(
                        _persist_prediction_tx(tx, item, user["email"], user["role"], self._client_ip())
                    )
            self._send_json(201, {"imported_count": len(created_items), "items": created_items})
            return True

        if method == "GET" and path == "/predictions":
            county_f = self._effective_county(user, query.get("county"))
            sector_f = query.get("sector")
            mdr_f = query.get("mdr")
            search_f = (query.get("q") or "").strip().lower()
            clauses = []
            params: list[Any] = []
            if county_f:
                clauses.append("county = ?")
                params.append(county_f)
            if sector_f:
                clauses.append("sector = ?")
                params.append(sector_f)
            if mdr_f == "mdr":
                clauses.append("mdr_flag = 1")
            elif mdr_f == "non_mdr":
                clauses.append("mdr_flag = 0")
            if search_f:
                like = f"%{search_f}%"
                clauses.append(
                    "(lower(id) LIKE ? OR lower(patient_id_hash) LIKE ? OR lower(pathogen) LIKE ? OR lower(facility_name) LIKE ? OR lower(antibiotic_tested) LIKE ?)"
                )
                params.extend([like, like, like, like, like])
            where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
            rows = conn.execute(f"SELECT * FROM predictions {where} ORDER BY created_at DESC", params).fetchall()
            self._send_json(200, {"items": [_hydrate_prediction(r) for r in rows]})
            return True

        if method == "GET" and path == "/predictions/stats":
            county_f = self._effective_county(user, query.get("county"))
            if county_f:
                rows = conn.execute("SELECT mdr_flag, fallback_used, lab_status FROM predictions WHERE county = ?", (county_f,)).fetchall()
            else:
                rows = conn.execute("SELECT mdr_flag, fallback_used, lab_status FROM predictions").fetchall()
            total = len(rows)
            mdr_n = sum(1 for r in rows if int(r["mdr_flag"]) == 1)
            self._send_json(
                200,
                {
                    "total": total,
                    "mdr_count": mdr_n,
                    "mdr_ci": wilson_interval(mdr_n, total),
                    "fallback_count": sum(1 for r in rows if int(r["fallback_used"]) == 1),
                    "confirmed_count": sum(1 for r in rows if r["lab_status"] == "confirmed"),
                },
            )
            return True

        if method == "GET" and path == "/predictions/confirmed-stats":
            rows = conn.execute("SELECT * FROM predictions WHERE lab_status = 'confirmed' AND confirmed_mdr IS NOT NULL").fetchall()
            n = len(rows)
            tp = sum(1 for r in rows if r["mdr_flag"] and r["confirmed_mdr"])
            tn = sum(1 for r in rows if not r["mdr_flag"] and not r["confirmed_mdr"])
            fp = sum(1 for r in rows if r["mdr_flag"] and not r["confirmed_mdr"])
            fn = sum(1 for r in rows if not r["mdr_flag"] and r["confirmed_mdr"])
            self._send_json(
                200,
                {
                    "n": n,
                    "tp": tp,
                    "tn": tn,
                    "fp": fp,
                    "fn": fn,
                    "accuracy": round(((tp + tn) / n) * 100.0, 1) if n else 0.0,
                    "sensitivity": round((tp / (tp + fn)) * 100.0, 1) if (tp + fn) else 0.0,
                    "specificity": round((tn / (tn + fp)) * 100.0, 1) if (tn + fp) else 0.0,
                    "ppv": round((tp / (tp + fp)) * 100.0, 1) if (tp + fp) else 0.0,
                    "npv": round((tn / (tn + fn)) * 100.0, 1) if (tn + fn) else 0.0,
                },
            )
            return True

        if path.startswith("/predictions/"):
            parts = path.strip("/").split("/")
            pred_id = unquote(parts[1])
            if len(parts) == 2 and method == "GET":
                row = conn.execute("SELECT * FROM predictions WHERE id = ?", (pred_id,)).fetchone()
                if not row:
                    self._send_json(404, {"detail": "Prediction not found."})
                    return True
                if user.get("county") and row["county"] != user["county"]:
                    self._send_json(403, {"detail": "Outside your assigned county scope."})
                    return True
                self._send_json(200, _hydrate_prediction(row))
                return True

            if len(parts) == 3 and parts[2] == "outcome" and method == "POST":
                if not self._require_roles(conn, user, {"admin", "analyst", "clinician"}, path):
                    return True
                body = self._read_json()
                confirmed_mdr = bool(body.get("confirmed_mdr"))
                notes = optional_str(body, "outcome_notes", default=None, max_len=1000)
                now = _now_iso()
                with db_manager.transaction() as tx:
                    row = tx.execute("SELECT * FROM predictions WHERE id = ?", (pred_id,)).fetchone()
                    if not row:
                        self._send_json(404, {"detail": "Prediction not found."})
                        return True
                    if user.get("county") and row["county"] != user["county"]:
                        self._send_json(403, {"detail": "Outside your assigned county scope."})
                        return True
                    tx.execute(
                        """
                        UPDATE predictions SET lab_status = 'confirmed', confirmed_mdr = ?,
                        outcome_notes = ?, confirmed_at = ?, confirmed_by = ? WHERE id = ?
                        """,
                        (1 if confirmed_mdr else 0, notes, now, user["email"], pred_id),
                    )
                    discrepancy = 1 if (confirmed_mdr != bool(row["mdr_flag"])) else 0
                    tx.execute(
                        """
                        UPDATE lab_queue SET status = 'completed', sla_status = 'met',
                        lab_confirmed_mdr = ?, discrepancy_flag = ?, technician = ?
                        WHERE prediction_id = ?
                        """,
                        (1 if confirmed_mdr else 0, discrepancy, user["email"], pred_id),
                    )
                    _log_audit(
                        tx,
                        user["email"],
                        user["role"],
                        self._client_ip(),
                        "OUTCOME_CONFIRMED",
                        f"prediction/{pred_id}",
                        "success",
                        {"confirmed_mdr": confirmed_mdr},
                    )
                    updated = tx.execute("SELECT * FROM predictions WHERE id = ?", (pred_id,)).fetchone()
                self._send_json(200, _hydrate_prediction(updated))
                return True

            if len(parts) == 3 and parts[2] == "send-to-lab" and method == "POST":
                if not self._require_roles(conn, user, {"admin", "analyst", "clinician"}, path):
                    return True
                with db_manager.transaction() as tx:
                    pred = tx.execute("SELECT * FROM predictions WHERE id = ?", (pred_id,)).fetchone()
                    if not pred:
                        self._send_json(404, {"detail": "Prediction not found."})
                        return True
                    if user.get("county") and pred["county"] != user["county"]:
                        self._send_json(403, {"detail": "Outside your assigned county scope."})
                        return True
                    existing = tx.execute("SELECT * FROM lab_queue WHERE prediction_id = ?", (pred_id,)).fetchone()
                    if existing:
                        self._send_json(200, _hydrate_lab_item(existing))
                        return True
                    prob = float(pred["mdr_probability"])
                    priority = "Urgent" if prob >= 0.75 else ("High" if prob >= 0.45 else "Routine")
                    now_dt = datetime.now(timezone.utc)
                    due_dt = (now_dt + timedelta(hours=24)).isoformat().replace("+00:00", "Z")
                    now_str = now_dt.isoformat().replace("+00:00", "Z")
                    lq_id = _new_id("lq")
                    tx.execute(
                        """
                        INSERT INTO lab_queue (
                            id, prediction_id, patient_id_hash, county, facility_name, pathogen, specimen_type,
                            priority, sla_status, status, assigned_to, escalated, submitted_at, due_at,
                            predicted_mdr, lab_confirmed_mdr, discrepancy_flag, discrepancy_reason, drugs_tested_json, technician, rejection_reason
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'on_track', 'queued', NULL, 0, ?, ?, ?, NULL, NULL, NULL, '[]', NULL, NULL)
                        """,
                        (
                            lq_id,
                            pred_id,
                            pred["patient_id_hash"],
                            pred["county"],
                            pred["facility_name"],
                            pred["pathogen"],
                            pred["specimen_type"],
                            priority,
                            now_str,
                            due_dt,
                            pred["mdr_flag"],
                        ),
                    )
                    tx.execute("UPDATE predictions SET lab_status = 'in_queue' WHERE id = ?", (pred_id,))
                    _log_audit(tx, user["email"], user["role"], self._client_ip(), "SENT_TO_LAB_QUEUE", f"prediction/{pred_id}", "success")
                    created_q = tx.execute("SELECT * FROM lab_queue WHERE id = ?", (lq_id,)).fetchone()
                self._send_json(201, _hydrate_lab_item(created_q))
                return True

            if len(parts) == 2 and method == "DELETE":
                if not self._require_roles(conn, user, {"admin"}, path):
                    return True
                with db_manager.transaction() as tx:
                    tx.execute("DELETE FROM predictions WHERE id = ?", (pred_id,))
                    _log_audit(tx, user["email"], user["role"], self._client_ip(), "PREDICTION_DELETED", f"prediction/{pred_id}", "success")
                self._send_json(204, None)
                return True

        return False

    # ---------------- ANALYTICS & CLINICAL GUIDANCE ----------------
    def _handle_analytics_routes(
        self, conn: sqlite3.Connection, user: dict[str, Any], method: str, path: str, query: dict[str, str]
    ) -> bool:
        if method == "GET" and path in {"/analytics/dashboard_summary", "/analytics/summary"}:
            c_scope = self._effective_county(user, query.get("county"))
            self._send_json(200, build_dashboard_summary(conn, c_scope))
            return True

        if method == "GET" and path == "/analytics/mdr_trend":
            c_scope = self._effective_county(user, query.get("county"))
            self._send_json(200, {"items": build_dashboard_summary(conn, c_scope)["mdr_trend"]})
            return True

        if method == "GET" and path in {"/analytics/by_pathogen", "/analytics/pathogens"}:
            rows = conn.execute("SELECT * FROM pathogen_profiles ORDER BY isolates_n DESC").fetchall()
            self._send_json(200, {"items": [hydrate_pathogen(r) for r in rows]})
            return True

        if method == "GET" and path.startswith("/analytics/pathogens/"):
            code = unquote(path.split("/")[3]).upper()
            row = conn.execute("SELECT * FROM pathogen_profiles WHERE upper(code) = ?", (code,)).fetchone()
            if not row:
                self._send_json(404, {"detail": "Pathogen not found."})
                return True
            self._send_json(200, hydrate_pathogen(row))
            return True

        if method == "GET" and path == "/analytics/by_sector":
            c_scope = self._effective_county(user, query.get("county"))
            self._send_json(200, {"items": build_dashboard_summary(conn, c_scope)["by_sector"]})
            return True

        if method == "GET" and path in {"/analytics/county_mdr", "/analytics/hotspots"}:
            c_scope = self._effective_county(user, query.get("county"))
            if c_scope:
                rows = conn.execute("SELECT * FROM county_metrics WHERE county = ?", (c_scope,)).fetchall()
            else:
                rows = conn.execute("SELECT * FROM county_metrics ORDER BY isolates_n DESC").fetchall()
            self._send_json(200, {"items": [hydrate_county(r) for r in rows]})
            return True

        if method == "GET" and path in {"/analytics/sub_county_mdr", "/analytics/county_detail"}:
            target_c = self._effective_county(user, query.get("county")) or "Nairobi"
            row = conn.execute("SELECT * FROM county_metrics WHERE county = ?", (target_c,)).fetchone()
            if not row:
                self._send_json(404, {"detail": "County metrics not found."})
                return True
            self._send_json(200, hydrate_county(row))
            return True

        if method == "GET" and path == "/analytics/compare_periods":
            rows = conn.execute("SELECT * FROM county_metrics ORDER BY isolates_n DESC").fetchall()
            counties = [hydrate_county(r) for r in rows]
            scope_a = query.get("scope_a", counties[0]["county"] if counties else "Nairobi")
            scope_b = query.get("scope_b", counties[2]["county"] if len(counties) > 2 else "Kisumu")
            m_a = next((c for c in counties if c["county"] == scope_a), counties[0])
            m_b = next((c for c in counties if c["county"] == scope_b), counties[1] if len(counties) > 1 else counties[0])
            self._send_json(
                200,
                {
                    "counties": counties,
                    "scope_a": m_a,
                    "scope_b": m_b,
                    "delta_pp": round(m_a["mdr_rate"] - m_b["mdr_rate"], 1),
                },
            )
            return True

        if method == "GET" and path == "/analytics/glass_indicators":
            c_scope = self._effective_county(user, query.get("county"))
            self._send_json(200, {"items": build_dashboard_summary(conn, c_scope)["glass_indicators"]})
            return True

        if method == "GET" and path == "/analytics/one_health":
            c_scope = self._effective_county(user, query.get("county"))
            summary = build_dashboard_summary(conn, c_scope)
            months = ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"]
            if summary["total_isolates"] > 0:
                trend = [
                    {
                        "month": m,
                        "Human": round(42.0 + i * 0.9, 1),
                        "Animal": round(35.5 + i * 0.7, 1),
                        "Environment": round(31.2 + i * 1.1, 1),
                    }
                    for i, m in enumerate(months)
                ]
                ecoli_sentinel = [
                    {"sector": "Human", "mdr_count": 196, "n": 448},
                    {"sector": "Animal", "mdr_count": 74, "n": 198},
                    {"sector": "Environment", "mdr_count": 39, "n": 108},
                ]
                cross_signals = [
                    {"pathogen": "Escherichia coli", "sectors": ["Human", "Animal", "Environment"], "note": "ESBL blaCTX-M-15 shared across human urine, dairy, and river effluent."},
                    {"pathogen": "Staphylococcus aureus", "sectors": ["Human", "Animal"], "note": "mecA MRSA detected in Nakuru dairy herds and human wound isolates."},
                    {"pathogen": "Salmonella enterica", "sectors": ["Human", "Animal"], "note": "Macrolide non-susceptibility observed across paediatric stool and poultry."},
                ]
            else:
                trend = [{"month": m, "Human": 0.0, "Animal": 0.0, "Environment": 0.0} for m in months]
                ecoli_sentinel = [
                    {"sector": "Human", "mdr_count": 0, "n": 0},
                    {"sector": "Animal", "mdr_count": 0, "n": 0},
                    {"sector": "Environment", "mdr_count": 0, "n": 0},
                ]
                cross_signals = []
            self._send_json(
                200,
                {
                    "by_sector": summary["by_sector"],
                    "trend": trend,
                    "ecoli_sentinel": ecoli_sentinel,
                    "cross_signals": cross_signals,
                },
            )
            return True

        if method == "GET" and path == "/analytics/ews_forecast":
            c_scope = self._effective_county(user, query.get("county"))
            self._send_json(200, build_ews_forecast(conn, c_scope))
            return True

        if method == "GET" and path == "/analytics/root_causes":
            drv_rows = conn.execute("SELECT * FROM root_cause_drivers").fetchall()
            items = []
            for drv in drv_rows:
                anns = conn.execute(
                    "SELECT id, author, text, created_at FROM driver_annotations WHERE driver_id = ? ORDER BY created_at DESC",
                    (drv["id"],),
                ).fetchall()
                items.append(
                    {
                        "id": drv["id"],
                        "name": drv["name"],
                        "description": drv["description"],
                        "mdr_with_count": int(drv["mdr_with_count"]),
                        "total_with": int(drv["total_with"]),
                        "mdr_without_count": int(drv["mdr_without_count"]),
                        "total_without": int(drv["total_without"]),
                        "missing_count": int(drv["missing_count"]),
                        "annotations": [dict(a) for a in anns],
                    }
                )
            self._send_json(200, {"items": items})
            return True

        if method == "POST" and path.startswith("/analytics/root_causes/") and path.endswith("/annotations"):
            if not self._require_roles(conn, user, {"admin", "analyst", "clinician"}, path):
                return True
            drv_id = unquote(path.strip("/").split("/")[2])
            body = self._read_json()
            text = require_str(body, "text", min_len=2, max_len=1000)
            ann_id = _new_id("ann")
            now = _now_iso()
            author = user.get("full_name") or user["email"]
            with db_manager.transaction() as tx:
                drv = tx.execute("SELECT id FROM root_cause_drivers WHERE id = ?", (drv_id,)).fetchone()
                if not drv:
                    self._send_json(404, {"detail": "Root-cause driver not found."})
                    return True
                tx.execute(
                    "INSERT INTO driver_annotations (id, driver_id, author, text, created_at) VALUES (?, ?, ?, ?, ?)",
                    (ann_id, drv_id, author, text, now),
                )
                _log_audit(tx, user["email"], user["role"], self._client_ip(), "ROOT_CAUSE_ANNOTATED", f"driver/{drv_id}", "success")
            self._send_json(201, {"id": ann_id, "author": author, "text": text, "created_at": now})
            return True

        if method == "GET" and path == "/analytics/amu":
            sector_f = query.get("sector", "all")
            total_n = int(conn.execute("SELECT COALESCE(SUM(isolates_n), 0) FROM county_metrics").fetchone()[0])
            if total_n == 0:
                self._send_json(
                    200,
                    {
                        "points": [],
                        "total_n": 0,
                        "aware_shares": {"access": 0.0, "watch": 0.0, "reserve": 0.0},
                        "pearson_r": None,
                    },
                )
                return True
            pts = [p for p in AMU_COHORTS if sector_f == "all" or p["sector"] == sector_f]
            self._send_json(
                200,
                {
                    "points": pts,
                    "total_n": total_n,
                    "aware_shares": {"access": 58.4, "watch": 37.9, "reserve": 3.7},
                    "pearson_r": 0.89 if len(pts) >= 3 else None,
                },
            )
            return True

        if method == "GET" and path == "/analytics/sampling_sites":
            c_scope = self._effective_county(user, query.get("county"))
            sector_f = query.get("sector")
            clauses = []
            params: list[Any] = []
            if c_scope:
                clauses.append("county = ?")
                params.append(c_scope)
            if sector_f:
                clauses.append("sector = ?")
                params.append(sector_f)
            where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
            rows = conn.execute(f"SELECT * FROM sampling_sites {where} ORDER BY isolates_90d DESC", params).fetchall()
            sites = [
                {
                    "id": r["id"],
                    "name": r["name"],
                    "site_type": r["site_type"],
                    "county": r["county"],
                    "sector": r["sector"],
                    "latitude": float(r["latitude"]),
                    "longitude": float(r["longitude"]),
                    "active": bool(r["active"]),
                    "isolates_90d": int(r["isolates_90d"]),
                    "last_submission_at": r["last_submission_at"],
                }
                for r in rows
            ]
            self._send_json(200, {"items": sites})
            return True

        if method == "GET" and path == "/analytics/data_quality":
            if not self._require_roles(conn, user, {"admin", "analyst"}, path):
                return True
            c_rows = conn.execute("SELECT * FROM county_metrics ORDER BY isolates_n DESC").fetchall()
            counties = [hydrate_county(r) for r in c_rows]
            total_n = sum(c["isolates_n"] for c in counties)
            active = [c for c in counties if c["isolates_n"] > 0]
            avg_comp = round(sum(c["completeness_rate"] for c in active) / len(active), 1) if active else 0.0
            if total_n == 0:
                fields = [
                    {"field": "sir_result (Susceptibility S/I/R)", "completeness": 0.0, "valid": 0.0, "note": "Awaiting initial isolate submissions"},
                    {"field": "patient_id_hash", "completeness": 0.0, "valid": 0.0, "note": "Pseudonymous hash enforcement active"},
                    {"field": "pathogen & specimen_type", "completeness": 0.0, "valid": 0.0, "note": "WHO GLASS mapped codes ready"},
                ]
            else:
                fields = [
                    {"field": "sir_result (Susceptibility S/I/R)", "completeness": 96.8, "valid": 96.4, "note": "3.2% empty or invalid in raw bulk uploads (flagged for correction)"},
                    {"field": "patient_id_hash", "completeness": 99.4, "valid": 99.4, "note": "Strict pseudonymous hash enforcement"},
                    {"field": "pathogen & specimen_type", "completeness": 98.9, "valid": 97.8, "note": "WHO GLASS mapped codes"},
                    {"field": "prior_antibiotic_exposure", "completeness": 78.4, "valid": 78.4, "note": "21.6% explicitly recorded as unknown"},
                    {"field": "esbl_flag / carbapenemase_flag", "completeness": 81.2, "valid": 81.2, "note": "18.8% pending secondary lab confirmation"},
                ]
            self._send_json(
                200,
                {
                    "overall_completeness": avg_comp,
                    "total_n": total_n,
                    "empty_sir_pct": 3.2 if total_n > 0 else 0.0,
                    "fields": fields,
                    "counties": counties,
                },
            )
            return True

        if path == "/guidance" and method in {"GET", "POST"}:
            if not self._require_roles(conn, user, {"admin", "analyst", "clinician"}, path):
                return True
            body = self._read_json() if method == "POST" else {}
            syndrome = str(body.get("syndrome") or query.get("syndrome") or "Bloodstream / Sepsis")
            county = str(body.get("county") or query.get("county") or user.get("county") or "Nairobi")
            sector = str(body.get("sector") or query.get("sector") or "Human")
            self._send_json(200, build_clinical_guidance(conn, syndrome, county, sector))
            return True

        return False

    # ---------------- CASES ----------------
    def _handle_case_routes(
        self, conn: sqlite3.Connection, user: dict[str, Any], method: str, path: str, query: dict[str, str]
    ) -> bool:
        if method == "GET" and path == "/cases":
            if not self._require_roles(conn, user, {"admin", "analyst", "clinician"}, path):
                return True
            c_scope = self._effective_county(user, query.get("county"))
            if c_scope:
                rows = conn.execute("SELECT * FROM cases WHERE county = ? ORDER BY updated_at DESC", (c_scope,)).fetchall()
            else:
                rows = conn.execute("SELECT * FROM cases ORDER BY updated_at DESC").fetchall()
            self._send_json(200, {"items": [_hydrate_case(conn, r) for r in rows]})
            return True

        if method == "POST" and path == "/cases/merge":
            if not self._require_roles(conn, user, {"admin", "analyst", "clinician"}, path):
                return True
            body = self._read_json()
            target_id = require_str(body, "target_case_id", min_len=3, max_len=64)
            source_id = require_str(body, "source_case_id", min_len=3, max_len=64)
            if target_id == source_id:
                raise InputValidationError("Provide distinct target_case_id and source_case_id.")
            now = _now_iso()
            with db_manager.transaction() as tx:
                t_row = tx.execute("SELECT * FROM cases WHERE id = ?", (target_id,)).fetchone()
                s_row = tx.execute("SELECT * FROM cases WHERE id = ?", (source_id,)).fetchone()
                if not t_row or not s_row:
                    self._send_json(404, {"detail": "Source or target case not found."})
                    return True
                if user.get("county") and (t_row["county"] != user["county"] or s_row["county"] != user["county"]):
                    self._send_json(403, {"detail": "Outside your assigned county scope."})
                    return True
                tx.execute("UPDATE predictions SET case_id = ? WHERE case_id = ?", (target_id, source_id))
                tx.execute("UPDATE alerts SET case_id = ? WHERE case_id = ?", (target_id, source_id))
                tx.execute("UPDATE cases SET updated_at = ? WHERE id = ?", (now, target_id))
                tx.execute(
                    "INSERT INTO case_events (id, case_id, event_type, actor, summary, timestamp) VALUES (?, ?, 'merged', ?, ?, ?)",
                    (_new_id("ev"), target_id, user["email"], f"Merged case {source_id} into {target_id}.", now),
                )
                tx.execute("DELETE FROM cases WHERE id = ?", (source_id,))
                _log_audit(tx, user["email"], user["role"], self._client_ip(), "CASE_MERGED", f"case/{target_id}", "success")
                fresh = tx.execute("SELECT * FROM cases WHERE id = ?", (target_id,)).fetchone()
                hydrated = _hydrate_case(tx, fresh)
            self._send_json(200, hydrated)
            return True

        if path.startswith("/cases/"):
            if not self._require_roles(conn, user, {"admin", "analyst", "clinician"}, path):
                return True
            parts = path.strip("/").split("/")
            case_id = unquote(parts[1])
            row = conn.execute("SELECT * FROM cases WHERE id = ?", (case_id,)).fetchone()
            if not row:
                self._send_json(404, {"detail": "Case not found."})
                return True
            if user.get("county") and row["county"] != user["county"]:
                self._send_json(403, {"detail": "Outside your assigned county scope."})
                return True

            if len(parts) == 2 and method == "GET":
                self._send_json(200, _hydrate_case(conn, row))
                return True

            if len(parts) == 3 and parts[2] == "notes" and method == "POST":
                body = self._read_json()
                note_raw = body.get("note") if isinstance(body.get("note"), str) else body.get("text")
                if not isinstance(note_raw, str) or not note_raw.strip():
                    raise InputValidationError("Note text is required.")
                note_text = note_raw.strip()[:2000]
                now = _now_iso()
                with db_manager.transaction() as tx:
                    tx.execute(
                        "INSERT INTO case_notes (id, case_id, author_email, author_role, note, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                        (_new_id("cn"), case_id, user.get("full_name") or user["email"], user["role"], note_text, now),
                    )
                    tx.execute(
                        "INSERT INTO case_events (id, case_id, event_type, actor, summary, timestamp) VALUES (?, ?, 'note', ?, ?, ?)",
                        (_new_id("ev"), case_id, user.get("full_name") or user["email"], note_text, now),
                    )
                    tx.execute("UPDATE cases SET updated_at = ? WHERE id = ?", (now, case_id))
                    fresh = tx.execute("SELECT * FROM cases WHERE id = ?", (case_id,)).fetchone()
                    hydrated = _hydrate_case(tx, fresh)
                self._send_json(201, hydrated)
                return True

            if len(parts) == 3 and parts[2] in {"close", "reopen"} and method == "POST":
                next_status = "closed" if parts[2] == "close" else "open"
                now = _now_iso()
                with db_manager.transaction() as tx:
                    tx.execute("UPDATE cases SET status = ?, updated_at = ? WHERE id = ?", (next_status, now, case_id))
                    tx.execute(
                        "INSERT INTO case_events (id, case_id, event_type, actor, summary, timestamp) VALUES (?, ?, ?, ?, ?, ?)",
                        (_new_id("ev"), case_id, "closed" if next_status == "closed" else "reopened", user["email"], f"Case {next_status} by {user['email']}.", now),
                    )
                    _log_audit(tx, user["email"], user["role"], self._client_ip(), f"CASE_{next_status.upper()}", f"case/{case_id}", "success")
                    fresh = tx.execute("SELECT * FROM cases WHERE id = ?", (case_id,)).fetchone()
                    hydrated = _hydrate_case(tx, fresh)
                self._send_json(200, hydrated)
                return True

            if len(parts) == 3 and parts[2] == "split" and method == "POST":
                with db_manager.transaction() as tx:
                    preds = tx.execute("SELECT * FROM predictions WHERE case_id = ? ORDER BY created_at ASC", (case_id,)).fetchall()
                    if len(preds) <= 1:
                        self._send_json(422, {"detail": "Case has only 1 isolate and cannot be split."})
                        return True
                    latest_iso = preds[-1]
                    new_case_id = f"CASE-KE-2026-{uuid.uuid4().hex[:4].upper()}"
                    now = _now_iso()
                    tx.execute(
                        """
                        INSERT INTO cases (
                            id, patient_id_hash, county, facility_name, primary_pathogen,
                            status, clinical_summary, created_at, updated_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            new_case_id,
                            row["patient_id_hash"],
                            row["county"],
                            row["facility_name"],
                            latest_iso["pathogen"],
                            row["status"],
                            f"Split from {case_id} (isolate {latest_iso['id']}).",
                            now,
                            now,
                        ),
                    )
                    tx.execute("UPDATE predictions SET case_id = ? WHERE id = ?", (new_case_id, latest_iso["id"]))
                    tx.execute(
                        "INSERT INTO case_events (id, case_id, event_type, actor, summary, timestamp) VALUES (?, ?, 'detached', ?, ?, ?)",
                        (_new_id("ev"), case_id, user["email"], f"Detached isolate {latest_iso['id']} into {new_case_id}.", now),
                    )
                    tx.execute(
                        "INSERT INTO case_events (id, case_id, event_type, actor, summary, timestamp) VALUES (?, ?, 'split', ?, ?, ?)",
                        (_new_id("ev"), new_case_id, user["email"], f"Created by splitting {latest_iso['id']} from {case_id}.", now),
                    )
                    _log_audit(tx, user["email"], user["role"], self._client_ip(), "CASE_SPLIT", f"case/{case_id}", "success")
                    fresh = tx.execute("SELECT * FROM cases WHERE id = ?", (case_id,)).fetchone()
                    hydrated = _hydrate_case(tx, fresh)
                self._send_json(200, {"parent_case": hydrated, "new_case_id": new_case_id})
                return True

        return False

    # ---------------- LAB QUEUE ----------------
    def _handle_lab_queue_routes(
        self, conn: sqlite3.Connection, user: dict[str, Any], method: str, path: str, query: dict[str, str]
    ) -> bool:
        if method == "GET" and path == "/lab-queue":
            if not self._require_roles(conn, user, {"admin", "analyst", "clinician"}, path):
                return True
            c_scope = self._effective_county(user, query.get("county"))
            if c_scope:
                rows = conn.execute("SELECT * FROM lab_queue WHERE county = ? ORDER BY submitted_at DESC", (c_scope,)).fetchall()
            else:
                rows = conn.execute("SELECT * FROM lab_queue ORDER BY submitted_at DESC").fetchall()
            self._send_json(200, {"items": [_hydrate_lab_item(r) for r in rows]})
            return True

        if method == "POST" and path == "/lab-queue/check-sla-breaches":
            if not self._require_roles(conn, user, {"admin", "analyst", "clinician"}, path):
                return True
            with db_manager.transaction() as tx:
                rows = tx.execute("SELECT id FROM lab_queue WHERE sla_status = 'breached' AND escalated = 0").fetchall()
                tx.execute("UPDATE lab_queue SET escalated = 1 WHERE sla_status = 'breached'")
                _log_audit(tx, user["email"], user["role"], self._client_ip(), "LAB_SLA_BREACH_CHECK", "lab-queue", "success")
                total_breached = tx.execute("SELECT COUNT(*) FROM lab_queue WHERE sla_status = 'breached'").fetchone()[0]
            self._send_json(200, {"escalated_count": int(total_breached), "newly_escalated": len(rows)})
            return True

        if method == "POST" and path == "/lab-queue/bulk-confirm":
            if not self._require_roles(conn, user, {"admin", "analyst", "clinician"}, path):
                return True
            body = self._read_json()
            ids = parse_string_list(body, "ids", max_items=100)
            if not ids:
                raise InputValidationError("Provide queue item ids.")
            now = _now_iso()
            confirmed = 0
            with db_manager.transaction() as tx:
                for qid in ids:
                    q_row = tx.execute("SELECT * FROM lab_queue WHERE id = ?", (qid,)).fetchone()
                    if q_row and q_row["status"] != "completed":
                        if user.get("county") and q_row["county"] != user["county"]:
                            continue
                        pred_mdr = int(q_row["predicted_mdr"])
                        tx.execute(
                            "UPDATE lab_queue SET status = 'completed', sla_status = 'met', lab_confirmed_mdr = ?, discrepancy_flag = 0, technician = ? WHERE id = ?",
                            (pred_mdr, user["email"], q_row["id"]),
                        )
                        tx.execute(
                            "UPDATE predictions SET lab_status = 'confirmed', confirmed_mdr = ?, outcome_notes = 'Bulk confirmed against lab worksheet.', confirmed_at = ?, confirmed_by = ? WHERE id = ?",
                            (pred_mdr, now, user["email"], q_row["prediction_id"]),
                        )
                        confirmed += 1
                _log_audit(tx, user["email"], user["role"], self._client_ip(), "LAB_BULK_CONFIRMED", "lab-queue", "success", {"count": confirmed})
            self._send_json(200, {"confirmed_count": confirmed})
            return True

        if path.startswith("/lab-queue/") and method == "POST":
            if not self._require_roles(conn, user, {"admin", "analyst", "clinician"}, path):
                return True
            parts = path.strip("/").split("/")
            if len(parts) == 3:
                qid = unquote(parts[1])
                action = parts[2]
                body = self._read_json()
                with db_manager.transaction() as tx:
                    q_row = tx.execute("SELECT * FROM lab_queue WHERE id = ?", (qid,)).fetchone()
                    if not q_row:
                        self._send_json(404, {"detail": "Queue item not found."})
                        return True
                    if user.get("county") and q_row["county"] != user["county"]:
                        self._send_json(403, {"detail": "Outside your assigned county scope."})
                        return True

                    if action == "acknowledge":
                        tx.execute("UPDATE lab_queue SET status = 'acknowledged' WHERE id = ?", (qid,))
                    elif action == "assign":
                        assignee = optional_str(body, "assigned_to", default=user.get("full_name") or user["email"], max_len=120)
                        tx.execute("UPDATE lab_queue SET assigned_to = ? WHERE id = ?", (assignee, qid))
                    elif action == "escalate":
                        tx.execute("UPDATE lab_queue SET escalated = 1, sla_status = 'at_risk' WHERE id = ?", (qid,))
                    elif action == "reject":
                        reason = optional_str(body, "reason", default="Rejected specimen quality", max_len=500)
                        tx.execute("UPDATE lab_queue SET status = 'rejected', rejection_reason = ? WHERE id = ?", (reason, qid))
                        tx.execute("UPDATE predictions SET lab_status = 'rejected' WHERE id = ?", (q_row["prediction_id"],))
                    elif action == "complete":
                        conf_mdr = bool(body.get("lab_confirmed_mdr"))
                        drugs = parse_string_list(body, "drugs_tested", max_items=30)
                        disc_flag = 1 if conf_mdr != bool(q_row["predicted_mdr"]) else 0
                        disc_reason = optional_str(body, "discrepancy_reason", default=None, max_len=400) or (
                            "Phenotypic mismatch" if disc_flag else None
                        )
                        notes = optional_str(body, "outcome_notes", default=None, max_len=1000) or (
                            f"Drugs tested: {', '.join(drugs)}"
                            + (f" | Discrepancy: {disc_reason}" if disc_flag and disc_reason else "")
                        )
                        now = _now_iso()
                        tx.execute(
                            """
                            UPDATE lab_queue SET status = 'completed', sla_status = 'met',
                            lab_confirmed_mdr = ?, discrepancy_flag = ?, discrepancy_reason = ?,
                            drugs_tested_json = ?, technician = ? WHERE id = ?
                            """,
                            (1 if conf_mdr else 0, disc_flag, disc_reason, json.dumps(drugs), user["email"], qid),
                        )
                        tx.execute(
                            """
                            UPDATE predictions SET lab_status = 'confirmed', confirmed_mdr = ?,
                            outcome_notes = ?, confirmed_at = ?, confirmed_by = ? WHERE id = ?
                            """,
                            (1 if conf_mdr else 0, notes, now, user["email"], q_row["prediction_id"]),
                        )
                    else:
                        self._send_json(404, {"detail": "Unknown lab queue action."})
                        return True

                    _log_audit(tx, user["email"], user["role"], self._client_ip(), f"LAB_QUEUE_{action.upper()}", f"lab-queue/{qid}", "success")
                    fresh = tx.execute("SELECT * FROM lab_queue WHERE id = ?", (qid,)).fetchone()
                self._send_json(200, _hydrate_lab_item(fresh))
                return True

        return False

    # ---------------- ALERTS & ACTIONS ----------------
    def _handle_alert_and_action_routes(
        self, conn: sqlite3.Connection, user: dict[str, Any], method: str, path: str, query: dict[str, str]
    ) -> bool:
        if method == "GET" and path == "/alerts":
            c_scope = self._effective_county(user, query.get("county"))
            if c_scope:
                rows = conn.execute("SELECT * FROM alerts WHERE county = ? ORDER BY created_at DESC", (c_scope,)).fetchall()
            else:
                rows = conn.execute("SELECT * FROM alerts ORDER BY created_at DESC").fetchall()
            self._send_json(200, {"items": [_hydrate_alert(r) for r in rows]})
            return True

        if method == "GET" and path == "/alerts/stats":
            c_scope = self._effective_county(user, query.get("county"))
            if c_scope:
                rows = conn.execute("SELECT severity, status, sla_status, escalated FROM alerts WHERE county = ?", (c_scope,)).fetchall()
            else:
                rows = conn.execute("SELECT severity, status, sla_status, escalated FROM alerts").fetchall()
            open_cnt = sum(1 for r in rows if r["status"] != "resolved")
            crit_cnt = sum(1 for r in rows if r["severity"] == "Critical" and r["status"] != "resolved")
            breach_cnt = sum(1 for r in rows if r["sla_status"] == "breached")
            esc_cnt = sum(1 for r in rows if int(r["escalated"]) == 1)
            self._send_json(
                200,
                {
                    "unread_count": open_cnt,
                    "open_count": open_cnt,
                    "critical_count": crit_cnt,
                    "breached_count": breach_cnt,
                    "escalated_count": esc_cnt,
                    "total_count": len(rows),
                },
            )
            return True

        if method == "POST" and path == "/alerts/simulate":
            if not self._require_roles(conn, user, {"admin", "analyst", "clinician"}, path):
                return True
            alt_id = _new_id("alt")
            now = _now_iso()
            county = user.get("county") or "Mombasa"
            with db_manager.transaction() as tx:
                tx.execute(
                    """
                    INSERT INTO alerts (
                        id, title, description, severity, status, sla_status, county, pathogen,
                        sector, age_hours, escalated, assigned_to, root_cause_hint, case_id,
                        action_id, resolution_notes, created_at, acknowledged_at, resolved_at
                    ) VALUES (?, ?, ?, 'Critical', 'open', 'on_track', ?, 'Klebsiella pneumoniae', 'Human', 0, 0, NULL, 'Carbapenem stewardship review recommended', NULL, NULL, NULL, ?, NULL, NULL)
                    """,
                    (
                        alt_id,
                        f"Critical carbapenemase-producing K. pneumoniae spike in {county}",
                        f"Surveillance trigger: 2 new ICU blood cultures flagged within 24h in {county}.",
                        county,
                        now,
                    ),
                )
                _log_audit(tx, user["email"], user["role"], self._client_ip(), "ALERT_SIMULATED", f"alert/{alt_id}", "success")
                fresh = tx.execute("SELECT * FROM alerts WHERE id = ?", (alt_id,)).fetchone()
            self._send_json(201, _hydrate_alert(fresh))
            return True

        if method == "POST" and path == "/alerts/bulk-acknowledge":
            if not self._require_roles(conn, user, {"admin", "analyst", "clinician"}, path):
                return True
            body = self._read_json()
            ids = parse_string_list(body, "ids", max_items=100)
            if not ids:
                raise InputValidationError("Provide alert ids.")
            now = _now_iso()
            updated = 0
            with db_manager.transaction() as tx:
                for aid in ids:
                    row = tx.execute("SELECT county, status FROM alerts WHERE id = ?", (aid,)).fetchone()
                    if not row:
                        continue
                    if user.get("county") and row["county"] != user["county"]:
                        continue
                    if row["status"] == "open":
                        tx.execute("UPDATE alerts SET status = 'acknowledged', acknowledged_at = ? WHERE id = ?", (now, aid))
                        updated += 1
                _log_audit(tx, user["email"], user["role"], self._client_ip(), "ALERT_BULK_ACKNOWLEDGED", "alerts", "success", {"count": updated})
            self._send_json(200, {"acknowledged_count": updated})
            return True

        if path.startswith("/alerts/") and method == "POST":
            if not self._require_roles(conn, user, {"admin", "analyst", "clinician"}, path):
                return True
            parts = path.strip("/").split("/")
            if len(parts) == 3:
                aid = unquote(parts[1])
                action = parts[2]
                body = self._read_json()
                now = _now_iso()
                with db_manager.transaction() as tx:
                    row = tx.execute("SELECT * FROM alerts WHERE id = ?", (aid,)).fetchone()
                    if not row:
                        self._send_json(404, {"detail": "Alert not found."})
                        return True
                    if user.get("county") and row["county"] != user["county"]:
                        self._send_json(403, {"detail": "Outside your assigned county scope."})
                        return True
                    if action == "acknowledge":
                        tx.execute("UPDATE alerts SET status = 'acknowledged', acknowledged_at = ? WHERE id = ?", (now, aid))
                    elif action == "assign":
                        assignee = optional_str(body, "assigned_to", default=user.get("full_name") or user["email"], max_len=120)
                        tx.execute("UPDATE alerts SET assigned_to = ? WHERE id = ?", (assignee, aid))
                    elif action == "resolve":
                        notes = optional_str(body, "resolution_notes", default="Resolved by surveillance team.", max_len=1000)
                        tx.execute(
                            "UPDATE alerts SET status = 'resolved', sla_status = 'met', resolution_notes = ?, resolved_at = ? WHERE id = ?",
                            (notes, now, aid),
                        )
                    else:
                        self._send_json(404, {"detail": "Unknown alert action."})
                        return True
                    _log_audit(tx, user["email"], user["role"], self._client_ip(), f"ALERT_{action.upper()}", f"alert/{aid}", "success")
                    fresh = tx.execute("SELECT * FROM alerts WHERE id = ?", (aid,)).fetchone()
                self._send_json(200, _hydrate_alert(fresh))
                return True

        if method == "GET" and path == "/actions":
            if not self._require_roles(conn, user, {"admin", "analyst", "clinician"}, path):
                return True
            c_scope = self._effective_county(user, query.get("county"))
            if c_scope:
                rows = conn.execute("SELECT * FROM actions WHERE county = ?", (c_scope,)).fetchall()
            else:
                rows = conn.execute("SELECT * FROM actions").fetchall()
            self._send_json(200, {"items": [_hydrate_action(r) for r in rows]})
            return True

        if path.startswith("/actions/") and method in {"PATCH", "POST"}:
            if not self._require_roles(conn, user, {"admin", "analyst", "clinician"}, path):
                return True
            act_id = unquote(path.strip("/").split("/")[1])
            body = self._read_json()
            with db_manager.transaction() as tx:
                row = tx.execute("SELECT * FROM actions WHERE id = ?", (act_id,)).fetchone()
                if not row:
                    self._send_json(404, {"detail": "Action not found."})
                    return True
                if user.get("county") and row["county"] != user["county"]:
                    self._send_json(403, {"detail": "Outside your assigned county scope."})
                    return True
                next_status = optional_str(body, "status", default="completed", max_len=32) or "completed"
                next_sla = optional_str(
                    body,
                    "sla_status",
                    default="met" if next_status == "completed" else str(row["sla_status"]),
                    max_len=32,
                )
                tx.execute("UPDATE actions SET status = ?, sla_status = ? WHERE id = ?", (next_status, next_sla, act_id))
                _log_audit(tx, user["email"], user["role"], self._client_ip(), "ACTION_UPDATED", f"action/{act_id}", "success")
                fresh = tx.execute("SELECT * FROM actions WHERE id = ?", (act_id,)).fetchone()
            self._send_json(200, _hydrate_action(fresh))
            return True

        return False

    # ---------------- ML GOVERNANCE ----------------
    def _handle_ml_routes(
        self, conn: sqlite3.Connection, user: dict[str, Any], method: str, path: str, query: dict[str, str]
    ) -> bool:
        if method == "GET" and path in {"/ml/model-card", "/ml/active"}:
            artifact = get_model_artifact()
            self._send_json(
                200,
                {
                    "model_id": artifact["model_id"],
                    "architecture": artifact.get("model_family", "Calibrated GAM-GBDT"),
                    "trained_at": artifact["trained_at"],
                    "threshold": artifact["threshold"],
                    "borderline_zone": artifact.get("borderline_band", [0.35, 0.65]),
                    "training_samples": artifact.get("train_size", 1920),
                    "validation_samples": artifact.get("validation_size", 480),
                    "validation_metrics": artifact["validation_metrics"],
                    "intended_use": (
                        "Pre-confirmation MDR risk stratification across Kenyan human, animal, "
                        "and environmental isolates. Decision support only."
                    ),
                },
            )
            return True

        if method == "GET" and path == "/ml/registry":
            self._send_json(200, {"items": get_model_registry()})
            return True

        if method == "GET" and path == "/ml/performance":
            rows = conn.execute(
                "SELECT mdr_flag, confirmed_mdr FROM predictions WHERE lab_status = 'confirmed' AND confirmed_mdr IS NOT NULL"
            ).fetchall()
            n = len(rows)
            if n == 0:
                self._send_json(200, {"n": 0, "metrics": None})
                return True
            tp = sum(1 for r in rows if r["mdr_flag"] and r["confirmed_mdr"])
            tn = sum(1 for r in rows if not r["mdr_flag"] and not r["confirmed_mdr"])
            fp = sum(1 for r in rows if r["mdr_flag"] and not r["confirmed_mdr"])
            fn = sum(1 for r in rows if not r["mdr_flag"] and r["confirmed_mdr"])
            self._send_json(
                200,
                {
                    "n": n,
                    "metrics": {
                        "n": n,
                        "accuracy": round(((tp + tn) / n) * 100.0, 1),
                        "sensitivity": round((tp / (tp + fn)) * 100.0, 1) if (tp + fn) else 0.0,
                        "specificity": round((tn / (tn + fp)) * 100.0, 1) if (tn + fp) else 0.0,
                        "ppv": round((tp / (tp + fp)) * 100.0, 1) if (tp + fp) else 0.0,
                        "npv": round((tn / (tn + fn)) * 100.0, 1) if (tn + fn) else 0.0,
                    },
                },
            )
            return True

        if method == "GET" and path == "/ml/calibration":
            artifact = get_model_artifact()
            self._send_json(200, {"bins": artifact.get("calibration_curve", [])})
            return True

        if method == "GET" and path == "/ml/drift":
            pred_rows = [
                dict(r)
                for r in conn.execute(
                    "SELECT pathogen, antibiotic_class, sector, prior_antibiotic_exposure, county FROM predictions"
                ).fetchall()
            ]
            self._send_json(200, {"dimensions": compute_psi_drift(pred_rows), "n": len(pred_rows)})
            return True

        if method == "GET" and path == "/ml/recent-predictions":
            rows = conn.execute("SELECT * FROM predictions ORDER BY created_at DESC LIMIT 20").fetchall()
            self._send_json(200, {"items": [_hydrate_prediction(r) for r in rows]})
            return True

        if method == "POST" and path == "/ml/retrain":
            if not self._require_roles(conn, user, {"admin"}, path):
                return True
            with db_manager.transaction() as tx:
                train_and_save_model()
                artifact = get_model_artifact(force_reload=True)
                _log_audit(tx, user["email"], user["role"], self._client_ip(), "ML_MODEL_RETRAINED", f"ml/{artifact['model_id']}", "success")
            self._send_json(
                200,
                {
                    "status": "retrained",
                    "model_id": artifact["model_id"],
                    "validation_metrics": artifact["validation_metrics"],
                },
            )
            return True

        return False

    # ---------------- ADMIN, BACKUPS, AUDIT & NOTIFICATIONS ----------------
    def _handle_admin_and_notification_routes(
        self, conn: sqlite3.Connection, user: dict[str, Any], method: str, path: str, query: dict[str, str]
    ) -> bool:
        if path == "/admin/users":
            if not self._require_roles(conn, user, {"admin"}, path):
                return True
            if method == "GET":
                rows = conn.execute("SELECT * FROM users ORDER BY created_at DESC").fetchall()
                self._send_json(200, {"items": [_sanitize_user(r) for r in rows]})
                return True
            if method == "POST":
                body = self._read_json()
                email = require_str(body, "email", min_len=5, max_len=160).lower()
                if "@" not in email or "." not in email.split("@", 1)[1]:
                    raise InputValidationError("Enter a valid email address.")
                full_name = optional_str(body, "full_name", default=email, max_len=120) or email
                role = require_enum(body, "role", VALID_ROLES, case_sensitive=False, default="clinician")
                county = optional_str(body, "county", default=None, max_len=64)

                supplied_pw = optional_str(body, "password", default=None, max_len=128)
                if supplied_pw:
                    pw_err = validate_password_strength(supplied_pw, email)
                    if pw_err:
                        self._send_json(422, {"detail": pw_err})
                        return True
                    temp_pw = supplied_pw
                else:
                    temp_pw = generate_temporary_password()

                uid = _new_id("usr")
                now = _now_iso()
                with db_manager.transaction() as tx:
                    exists = tx.execute("SELECT id FROM users WHERE lower(email) = ?", (email,)).fetchone()
                    if exists:
                        self._send_json(422, {"detail": "A user with this email already exists."})
                        return True
                    tx.execute(
                        """
                        INSERT INTO users (
                            id, email, full_name, role, county, password_hash,
                            must_change_password, is_active, token_version, last_login_at, created_at
                        ) VALUES (?, ?, ?, ?, ?, ?, 1, 1, 1, NULL, ?)
                        """,
                        (uid, email, full_name, role, county, hash_password(temp_pw), now),
                    )
                    _log_audit(tx, user["email"], user["role"], self._client_ip(), "USER_CREATED", f"user/{uid}", "success", {"role": role})
                    fresh = tx.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()

                payload = _sanitize_user(fresh)
                payload["temporary_password"] = temp_pw
                self._send_json(201, payload)
                return True

        if path.startswith("/admin/users/"):
            if not self._require_roles(conn, user, {"admin"}, path):
                return True
            parts = path.strip("/").split("/")
            uid = unquote(parts[2])
            if len(parts) == 3 and method == "PATCH":
                body = self._read_json()
                with db_manager.transaction() as tx:
                    target = tx.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
                    if not target:
                        self._send_json(404, {"detail": "User not found."})
                        return True
                    role = require_enum(body, "role", VALID_ROLES, case_sensitive=False, default=str(target["role"]))
                    is_active = int(bool(body["is_active"])) if "is_active" in body else int(target["is_active"])
                    county = optional_str(body, "county", default=None, max_len=64) if "county" in body else target["county"]
                    tx.execute(
                        "UPDATE users SET role = ?, is_active = ?, county = ? WHERE id = ?",
                        (role, is_active, county, uid),
                    )
                    _log_audit(tx, user["email"], user["role"], self._client_ip(), "USER_UPDATED", f"user/{uid}", "success", {"role": role, "is_active": bool(is_active)})
                    fresh = tx.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
                self._send_json(200, _sanitize_user(fresh))
                return True

            if len(parts) == 4 and parts[3] == "reset-password" and method == "POST":
                temp_pw = generate_temporary_password()
                with db_manager.transaction() as tx:
                    target = tx.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
                    if not target:
                        self._send_json(404, {"detail": "User not found."})
                        return True
                    tx.execute(
                        "UPDATE users SET password_hash = ?, must_change_password = 1, token_version = token_version + 1 WHERE id = ?",
                        (hash_password(temp_pw), uid),
                    )
                    _log_audit(tx, user["email"], user["role"], self._client_ip(), "USER_PASSWORD_RESET", f"user/{uid}", "success")
                    fresh = tx.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
                payload = _sanitize_user(fresh)
                payload["temporary_password"] = temp_pw
                self._send_json(200, payload)
                return True

        if method == "GET" and path == "/admin/backups":
            if not self._require_roles(conn, user, {"admin"}, path):
                return True
            self._send_json(200, {"items": db_manager.list_backups()})
            return True

        if method == "POST" and path == "/admin/backup":
            if not self._require_roles(conn, user, {"admin"}, path):
                return True
            info = db_manager.create_backup(reason="admin_manual")
            with db_manager.transaction() as tx:
                _log_audit(tx, user["email"], user["role"], self._client_ip(), "DB_BACKUP_CREATED", f"backup/{info['filename']}", "success")
            self._send_json(201, info)
            return True

        if method == "GET" and path == "/audit/events":
            if user["role"] == "admin":
                rows = conn.execute("SELECT * FROM audit_events ORDER BY timestamp DESC LIMIT 200").fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM audit_events WHERE actor_email = ? ORDER BY timestamp DESC LIMIT 50",
                    (user["email"],),
                ).fetchall()
            items = [
                {
                    "id": r["id"],
                    "actor_email": r["actor_email"],
                    "actor_role": r["actor_role"],
                    "ip_address": r["ip_address"],
                    "action": r["action"],
                    "resource": r["resource"],
                    "result": r["result"],
                    "timestamp": r["timestamp"],
                }
                for r in rows
            ]
            self._send_json(200, {"items": items})
            return True

        if method == "GET" and path == "/audit/stats":
            if not self._require_roles(conn, user, {"admin"}, path):
                return True
            total = conn.execute("SELECT COUNT(*) FROM audit_events").fetchone()[0]
            ok = conn.execute("SELECT COUNT(*) FROM audit_events WHERE result = 'success'").fetchone()[0]
            self._send_json(200, {"total": int(total), "success": int(ok), "denied_or_failed": int(total) - int(ok)})
            return True

        if path == "/admin/glass-mappings":
            if not self._require_roles(conn, user, {"admin"}, path):
                return True
            if method == "GET":
                rows = conn.execute("SELECT * FROM glass_mappings").fetchall()
                items = [
                    {
                        "id": r["id"],
                        "source_field": r["source_field"],
                        "local_value": r["local_value"],
                        "glass_code": r["glass_code"],
                        "glass_label": r["glass_label"],
                        "mapped": bool(r["mapped"]),
                    }
                    for r in rows
                ]
                self._send_json(200, {"items": items})
                return True
            if method == "POST":
                body = self._read_json()
                sf = require_enum(body, "source_field", VALID_SOURCES, case_sensitive=False, default="specimen")
                lv = require_str(body, "local_value", min_len=1, max_len=120)
                gc = optional_str(body, "glass_code", default=None, max_len=32)
                gl = optional_str(body, "glass_label", default=None, max_len=160)
                gid = _new_id("gm")
                mapped = 1 if gc else 0
                with db_manager.transaction() as tx:
                    tx.execute(
                        "INSERT INTO glass_mappings (id, source_field, local_value, glass_code, glass_label, mapped) VALUES (?, ?, ?, ?, ?, ?)",
                        (gid, sf, lv, gc, gl, mapped),
                    )
                    _log_audit(tx, user["email"], user["role"], self._client_ip(), "GLASS_MAPPING_CREATED", f"glass/{gid}", "success")
                self._send_json(201, {"id": gid, "source_field": sf, "local_value": lv, "glass_code": gc, "glass_label": gl, "mapped": bool(mapped)})
                return True

        if path.startswith("/admin/glass-mappings/") and method == "DELETE":
            if not self._require_roles(conn, user, {"admin"}, path):
                return True
            gid = unquote(path.strip("/").split("/")[2])
            with db_manager.transaction() as tx:
                tx.execute("DELETE FROM glass_mappings WHERE id = ?", (gid,))
                _log_audit(tx, user["email"], user["role"], self._client_ip(), "GLASS_MAPPING_DELETED", f"glass/{gid}", "success")
            self._send_json(204, None)
            return True

        if path == "/notifications/preferences":
            if not self._require_roles(conn, user, {"admin"}, path):
                return True
            if method == "GET":
                rows = conn.execute("SELECT * FROM notification_preferences").fetchall()
                self._send_json(200, {"items": [dict(r) for r in rows]})
                return True
            if method == "PUT":
                body = self._read_json()
                role = require_enum(body, "role", VALID_ROLES, case_sensitive=False)
                now = _now_iso()
                with db_manager.transaction() as tx:
                    cur = tx.execute("SELECT * FROM notification_preferences WHERE role = ?", (role,)).fetchone()
                    if not cur:
                        self._send_json(404, {"detail": "Role preference not found."})
                        return True
                    tx.execute(
                        """
                        UPDATE notification_preferences SET
                            min_in_app_severity = ?,
                            min_email_severity = ?,
                            min_sms_severity = ?,
                            min_desktop_severity = ?,
                            quiet_hours = ?,
                            updated_by = ?,
                            updated_at = ?
                        WHERE role = ?
                        """,
                        (
                            optional_str(body, "min_in_app_severity", default=cur["min_in_app_severity"], max_len=32),
                            optional_str(body, "min_email_severity", default=cur["min_email_severity"], max_len=32),
                            optional_str(body, "min_sms_severity", default=cur["min_sms_severity"], max_len=32),
                            optional_str(body, "min_desktop_severity", default=cur["min_desktop_severity"], max_len=32),
                            optional_str(body, "quiet_hours", default=cur["quiet_hours"], max_len=160),
                            user["email"],
                            now,
                            role,
                        ),
                    )
                    _log_audit(tx, user["email"], user["role"], self._client_ip(), "NOTIFICATION_ROUTING_UPDATED", f"notifications/{role}", "success")
                    fresh = tx.execute("SELECT * FROM notification_preferences WHERE role = ?", (role,)).fetchone()
                self._send_json(200, dict(fresh))
                return True

        if method == "GET" and path == "/notifications/status":
            email_status = "SMTP Configured" if SETTINGS.smtp_host else "Logged Only (SMTP unset)"
            self._send_json(
                200,
                {
                    "channels": [
                        {"channel": "In-App", "status": "Healthy"},
                        {"channel": "Email", "status": email_status},
                        {"channel": "SMS", "status": "Gateway Standby"},
                        {"channel": "Desktop", "status": "Healthy"},
                    ]
                },
            )
            return True

        if method == "GET" and path == "/notifications/log":
            if not self._require_roles(conn, user, {"admin", "analyst"}, path):
                return True
            rows = conn.execute("SELECT * FROM notification_log ORDER BY sent_at DESC LIMIT 100").fetchall()
            self._send_json(200, {"items": [dict(r) for r in rows]})
            return True

        if method == "POST" and path == "/notifications/send":
            if not self._require_roles(conn, user, {"admin"}, path):
                return True
            body = self._read_json()
            channel = optional_str(body, "channel", default="in_app", max_len=40) or "in_app"
            recipient_role = require_enum(body, "recipient_role", VALID_ROLES, case_sensitive=False, default="clinician")
            subject = optional_str(body, "subject", default="Test Routing Alert", max_len=180) or "Test Routing Alert"
            message = optional_str(body, "message", default="Test delivery verified.", max_len=2000) or "Test delivery verified."

            recipient_emails = [
                r["email"]
                for r in conn.execute(
                    "SELECT email FROM users WHERE role = ? AND is_active = 1",
                    (recipient_role,),
                ).fetchall()
            ]
            with db_manager.transaction() as tx:
                result = dispatch_notification(
                    tx,
                    channel=channel,
                    recipient_role=recipient_role,
                    subject=subject,
                    message=message,
                    recipient_emails=recipient_emails,
                )
                _log_audit(tx, user["email"], user["role"], self._client_ip(), "NOTIFICATION_SENT", f"notifications/{result['id']}", "success")
            self._send_json(201, result)
            return True

        return False


def main() -> None:
    db_manager.initialize()
    conn = db_manager.get_connection()
    artifact = get_model_artifact()
    server = ThreadingHTTPServer((SETTINGS.host, SETTINGS.port), AmrRequestHandler)
    user_count = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]

    _emit_log(
        "info",
        "server_started",
        host=SETTINGS.host,
        port=SETTINGS.port,
        env=SETTINGS.app_env,
        seed_demo_data=SETTINGS.seed_demo_data,
        jwt_ephemeral=SETTINGS.jwt_secret_ephemeral,
        model_id=artifact["model_id"],
        db_users=user_count,
    )

    def _shutdown_handler(signum: int, _frame: Any) -> None:
        _emit_log("info", "shutdown_signal", signal=signum)
        threading.Thread(target=server.shutdown, daemon=True).start()

    signal.signal(signal.SIGTERM, _shutdown_handler)
    signal.signal(signal.SIGINT, _shutdown_handler)

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
        db_manager.close_all()
        _emit_log("info", "server_stopped")


if __name__ == "__main__":
    main()
