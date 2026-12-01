"""
Hospital-Acquired Outbreak & Ward Cluster Detection Engine + Alert Response KPIs.

Detects spatiotemporal IPC clusters when >= 2 hospital-origin/ward isolates sharing
(facility_name, ward_type, pathogen) and resistance mechanism occur within a
14-day rolling window (or immediately for critical rare phenotypes like VRSA),
links affected cases into CASE-IPC-* outbreak dossiers, and tracks alert precision & response times.
"""

from __future__ import annotations

import json
import sqlite3
import uuid
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from statistics import median
from typing import Any


def _parse_dt(raw: str | None) -> datetime:
    if not raw:
        return datetime.now(timezone.utc)
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except ValueError:
        try:
            return datetime.strptime(raw[:10], "%Y-%m-%d").replace(tzinfo=timezone.utc)
        except ValueError:
            return datetime.now(timezone.utc)


def _mechanism_signature(row: sqlite3.Row) -> str:
    genes = []
    try:
        genes = json.loads(row["gene_markers_json"] or "[]")
    except Exception:
        genes = []
    if "staphylococcus aureus" in str(row["pathogen"] or "").lower() and "vancomycin" in str(row["antibiotic_tested"] or "").lower() and str(row["sir_result"] or "").upper() in {"I", "R"}:
        return "VISA / VRSA Rare Phenotype"
    if str(row["carbapenemase_flag"] or "").lower() == "yes":
        return "Carbapenemase"
    if genes:
        return ", ".join(sorted(str(g) for g in genes[:2]))
    if str(row["esbl_flag"] or "").lower() == "yes":
        return "ESBL"
    if "staphylococcus" in str(row["pathogen"] or "").lower() and str(row["sir_result"] or "").upper() == "R":
        return "MRSA / Beta-lactam R"
    if int(row["mdr_flag"] or 0) == 1:
        return "MDR Phenotype"
    return "Susceptible / Baseline"


def detect_ward_clusters(
    conn: sqlite3.Connection,
    *,
    county: str | None = None,
    window_days: int = 14,
) -> list[dict[str, Any]]:
    params: list[Any] = []
    where_clauses = [
        "sector = 'Human'",
        "ward_type IS NOT NULL",
        "trim(ward_type) != ''",
        "(COALESCE(infection_origin, 'unknown') = 'hospital' OR lower(ward_type) LIKE '%icu%' OR lower(ward_type) LIKE '%nicu%' OR lower(ward_type) LIKE '%hdu%')",
    ]
    if county:
        where_clauses.append("county = ?")
        params.append(county)

    rows = conn.execute(
        f"SELECT * FROM predictions WHERE {' AND '.join(where_clauses)} ORDER BY created_at DESC LIMIT 1000",
        params,
    ).fetchall()

    grouped: dict[tuple[str, str, str, str], list[sqlite3.Row]] = defaultdict(list)
    for r in rows:
        mech = _mechanism_signature(r)
        if mech == "Susceptible / Baseline":
            continue
        key = (
            str(r["facility_name"]),
            str(r["ward_type"]),
            str(r["pathogen"]),
            mech,
        )
        grouped[key].append(r)

    clusters: list[dict[str, Any]] = []
    for (facility, ward, pathogen, mech), items in grouped.items():
        if len(items) < 2 and mech != "VISA / VRSA Rare Phenotype":
            continue
        dated = sorted(items, key=lambda r: _parse_dt(r["collection_date"] or r["created_at"]))
        newest_dt = _parse_dt(dated[-1]["collection_date"] or dated[-1]["created_at"])
        cutoff = newest_dt - timedelta(days=window_days)
        in_window = [r for r in dated if _parse_dt(r["collection_date"] or r["created_at"]) >= cutoff]
        distinct_patients = {str(r["patient_id_hash"]) for r in in_window}
        if mech != "VISA / VRSA Rare Phenotype" and (len(in_window) < 2 or len(distinct_patients) < 2):
            continue

        county_name = str(in_window[-1]["county"])
        is_critical_ward = any(k in ward.lower() for k in ("icu", "nicu", "hdu"))
        severity = (
            "Critical"
            if (mech in {"Carbapenemase", "VISA / VRSA Rare Phenotype"} or is_critical_ward or len(distinct_patients) >= 3)
            else "High"
        )

        clusters.append(
            {
                "cluster_id": f"IPC-{uuid.uuid5(uuid.NAMESPACE_DNS, f'{facility}:{ward}:{pathogen}:{mech}').hex[:8].upper()}",
                "county": county_name,
                "facility_name": facility,
                "ward_type": ward,
                "pathogen": pathogen,
                "mechanism": mech,
                "origin_scope": "Hospital-origin / Critical care",
                "severity": severity,
                "isolate_count": len(in_window),
                "patient_count": len(distinct_patients),
                "window_days": window_days,
                "first_seen": str(in_window[0]["collection_date"] or in_window[0]["created_at"])[:10],
                "last_seen": str(in_window[-1]["collection_date"] or in_window[-1]["created_at"])[:10],
                "case_ids": sorted({str(r["case_id"]) for r in in_window if r["case_id"]}),
                "prediction_ids": [str(r["id"]) for r in in_window],
            }
        )

    clusters.sort(key=lambda c: (0 if c["severity"] == "Critical" else 1, -c["patient_count"], c["last_seen"]))
    return clusters


def check_and_record_cluster_alert(
    conn: sqlite3.Connection,
    *,
    prediction: dict[str, Any],
    actor_email: str,
) -> dict[str, Any] | None:
    ward = str(prediction.get("ward_type") or "").strip()
    if not ward:
        return None
    clusters = detect_ward_clusters(conn, county=str(prediction.get("county")))
    pid = str(prediction["id"])
    matched = next((c for c in clusters if pid in c["prediction_ids"]), None)
    if not matched:
        return None

    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    title = (
        f"Nosocomial Cluster Alert: {matched['pathogen']} ({matched['mechanism']}) "
        f"in {matched['facility_name']} — {matched['ward_type']}"
    )
    existing = conn.execute(
        "SELECT id FROM alerts WHERE status != 'resolved' AND title = ?",
        (title,),
    ).fetchone()

    if existing:
        conn.execute(
            "UPDATE alerts SET description = ?, severity = ? WHERE id = ?",
            (
                (
                    f"{matched['patient_count']} distinct patients ({matched['isolate_count']} hospital-origin isolates) "
                    f"detected within {matched['window_days']} days ({matched['first_seen']} to {matched['last_seen']})."
                ),
                matched["severity"],
                existing["id"],
            ),
        )
        return matched

    ipc_case_id = f"CASE-IPC-{matched['cluster_id'][4:]}"
    has_case = conn.execute("SELECT id FROM cases WHERE id = ?", (ipc_case_id,)).fetchone()
    if not has_case:
        conn.execute(
            """
            INSERT INTO cases (
                id, patient_id_hash, county, facility_name, primary_pathogen,
                status, clinical_summary, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, 'open', ?, ?, ?)
            """,
            (
                ipc_case_id,
                f"cluster_{matched['cluster_id'].lower()}",
                matched["county"],
                matched["facility_name"],
                matched["pathogen"],
                (
                    f"WHO IPC Outbreak Investigation Dossier: {matched['patient_count']} patients in "
                    f"{matched['ward_type']} sharing {matched['pathogen']} ({matched['mechanism']})."
                ),
                now,
                now,
            ),
        )
        conn.execute(
            "INSERT INTO case_events (id, case_id, event_type, actor, summary, timestamp) VALUES (?, ?, 'created', ?, ?, ?)",
            (f"ev_{uuid.uuid4().hex[:8]}", ipc_case_id, actor_email, f"Auto-opened IPC cluster investigation {matched['cluster_id']}.", now),
        )

    alt_id = f"alt_{uuid.uuid4().hex[:8]}"
    conn.execute(
        """
        INSERT INTO alerts (
            id, title, description, severity, status, sla_status, county, pathogen,
            sector, age_hours, escalated, assigned_to, root_cause_hint, case_id,
            action_id, resolution_notes, created_at, acknowledged_at, resolved_at
        ) VALUES (?, ?, ?, ?, 'open', 'on_track', ?, ?, 'Human', 0, 1, 'IPC Lead', ?, ?, NULL, NULL, ?, NULL, NULL)
        """,
        (
            alt_id,
            title,
            (
                f"{matched['patient_count']} distinct patients ({matched['isolate_count']} isolates) "
                f"detected within {matched['window_days']} days in {matched['ward_type']}."
            ),
            matched["severity"],
            matched["county"],
            matched["pathogen"],
            f"Spatiotemporal IPC Cluster ({matched['mechanism']} in {matched['ward_type']})",
            ipc_case_id,
            now,
        ),
    )
    matched["alert_id"] = alt_id
    matched["ipc_case_id"] = ipc_case_id
    return matched


def compute_alert_performance(conn: sqlite3.Connection, county: str | None = None) -> dict[str, Any]:
    params: list[Any] = []
    where = ""
    if county:
        where = "WHERE county = ?"
        params.append(county)
    rows = conn.execute(
        f"SELECT status, created_at, acknowledged_at, resolved_at, closure_reason FROM alerts {where}",
        params,
    ).fetchall()

    ack_hours: list[float] = []
    resolve_hours: list[float] = []
    resolved_rows = [r for r in rows if r["status"] == "resolved"]
    true_positives = 0

    for r in rows:
        created = _parse_dt(r["created_at"])
        if r["acknowledged_at"]:
            ack = _parse_dt(r["acknowledged_at"])
            ack_hours.append(max(0.0, (ack - created).total_seconds() / 3600.0))
        if r["resolved_at"]:
            res = _parse_dt(r["resolved_at"])
            resolve_hours.append(max(0.0, (res - created).total_seconds() / 3600.0))
        if r["status"] == "resolved":
            reason = str(r["closure_reason"] or "confirmed_action").lower()
            if reason not in {"false_positive", "duplicate"}:
                true_positives += 1

    precision_pct = round((true_positives / len(resolved_rows)) * 100.0, 1) if resolved_rows else 100.0
    return {
        "total_alerts": len(rows),
        "resolved_count": len(resolved_rows),
        "precision_pct": precision_pct,
        "median_ack_hours": round(median(ack_hours), 1) if ack_hours else None,
        "median_resolve_hours": round(median(resolve_hours), 1) if resolve_hours else None,
    }
