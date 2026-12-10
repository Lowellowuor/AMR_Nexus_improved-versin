"""
CLSI M39 5th Edition (2022) Cumulative Antibiogram & WHO AWaRe 2025 Stewardship Analytics.

Implements:
- First-isolate-per-patient deduplication within a 365-day window (keyed by patient_id_hash + pathogen)
- Eligibility enforcement (human diagnostic clinical isolates only by default per CLSI M39)
- Facility / county / ward / specimen / origin-stratified Pathogen x Antibiotic % Susceptible matrices with 95% Wilson CI
- Statistical < 30 isolate threshold flagging per CLSI M39 5th Ed.
- WHO AWaRe 2025 scorecard aligned with UNGA 2024 target (>= 70% Access by 2030)
"""

from __future__ import annotations

import json
import sqlite3
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any

from backend.services.clsi_rules import INTRINSIC_RESISTANCE
from backend.services.standards import STANDARDS_REGISTRY, wilson_ci


def _parse_date(raw: str | None) -> datetime:
    if not raw:
        return datetime.now(timezone.utc)
    cleaned = raw.strip().replace("Z", "+00:00")
    try:
        dt = datetime.fromisoformat(cleaned)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except ValueError:
        try:
            return datetime.strptime(raw[:10], "%Y-%m-%d").replace(tzinfo=timezone.utc)
        except ValueError:
            return datetime.now(timezone.utc)


def _is_intrinsic_resistance(pathogen: str, antibiotic: str) -> bool:
    p_low = (pathogen or "").lower()
    a_low = (antibiotic or "").lower()
    for org_kw, abx_set in INTRINSIC_RESISTANCE.items():
        if org_kw in p_low and any(kw in a_low for kw in abx_set):
            return True
    return False


def _cascade_tier(antibiotic: str, aware_class: str | None) -> str:
    a_low = (antibiotic or "").lower()
    aw = (aware_class or "").strip()
    if aw == "Reserve" or "colistin" in a_low or "linezolid" in a_low:
        return "Reserve / Restricted"
    if aw == "Access" or any(k in a_low for k in ("ampicillin", "amoxicillin", "gentamicin", "nitrofurantoin", "oxacillin", "cefoxitin")):
        return "1st-line Access"
    return "2nd-line Watch"


def deduplicate_first_isolates(rows: list[sqlite3.Row]) -> tuple[list[sqlite3.Row], int, int]:
    """
    CLSI M39 5th Ed. first-isolate-per-patient-per-365-days rule:
    Keeps the earliest isolate per (patient_id_hash, pathogen) within each 365-day episode window
    regardless of specimen source or susceptibility profile. Also counts weak/unlinkable hashes.
    """
    ordered = sorted(rows, key=lambda r: (r["collection_date"] or r["created_at"] or ""))
    last_kept: dict[tuple[str, str], datetime] = {}
    kept: list[sqlite3.Row] = []
    removed = 0
    unlinkable_count = 0

    for r in ordered:
        pid = str(r["patient_id_hash"] or "").strip()
        if len(pid) < 4:
            unlinkable_count += 1
        key = (pid or f"anon_{r['id']}", str(r["pathogen"]))
        dt = _parse_date(r["collection_date"] or r["created_at"])
        prev = last_kept.get(key)
        if prev is not None and (dt - prev) <= timedelta(days=365):
            removed += 1
            continue
        last_kept[key] = dt
        kept.append(r)

    return kept, removed, unlinkable_count


def build_antibiogram(
    conn: sqlite3.Connection,
    *,
    county: str | None = None,
    sector: str | None = None,
    ward_type: str | None = None,
    facility_name: str | None = None,
    specimen_type: str | None = None,
    infection_origin: str | None = None,
    deduplicate: bool = True,
    human_diagnostic_only: bool = True,
) -> dict[str, Any]:
    clauses: list[str] = ["COALESCE(sir_result, '') != 'Pending'"]
    params: list[Any] = []
    if county:
        clauses.append("county = ?")
        params.append(county)
    if sector and sector.lower() != "all":
        clauses.append("sector = ?")
        params.append(sector)
    elif human_diagnostic_only:
        clauses.append("sector = 'Human'")
    if human_diagnostic_only:
        clauses.append("COALESCE(isolate_eligibility, 'diagnostic') = 'diagnostic'")
    if ward_type and ward_type.lower() != "all":
        clauses.append("ward_type = ?")
        params.append(ward_type)
    if facility_name and facility_name.lower() != "all":
        clauses.append("facility_name = ?")
        params.append(facility_name)
    if specimen_type and specimen_type.lower() != "all":
        clauses.append("specimen_type = ?")
        params.append(specimen_type)
    if infection_origin and infection_origin.lower() != "all":
        clauses.append("infection_origin = ?")
        params.append(infection_origin)

    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    raw_rows = conn.execute(f"SELECT * FROM predictions {where}", params).fetchall()
    raw_count = len(raw_rows)

    if deduplicate:
        rows, duplicates_removed, unlinkable_count = deduplicate_first_isolates(raw_rows)
    else:
        rows, duplicates_removed, unlinkable_count = raw_rows, 0, 0

    # Stockout / reagent readiness flags from lab_readiness
    if county:
        lr_rows = conn.execute(
            "SELECT county, facility_name, status, missing_agents_json FROM lab_readiness WHERE county = ? AND status IN ('low_stock', 'stockout')",
            (county,),
        ).fetchall()
    else:
        lr_rows = conn.execute(
            "SELECT county, facility_name, status, missing_agents_json FROM lab_readiness WHERE status IN ('low_stock', 'stockout')"
        ).fetchall()
    stockout_agents_map: dict[str, list[str]] = defaultdict(list)
    for lr in lr_rows:
        for ag in json.loads(lr["missing_agents_json"] or "[]"):
            stockout_agents_map[str(ag).strip().lower()].append(f"{lr['county']} ({lr['facility_name']})")

    matrix_counts: dict[str, dict[str, dict[str, Any]]] = defaultdict(
        lambda: defaultdict(lambda: {"s": 0, "i": 0, "r": 0, "total": 0, "aware_class": "Watch", "series": []})
    )
    antibiotics_seen: set[str] = set()
    facilities_seen: set[str] = set()
    wards_seen: set[str] = set()
    specimens_seen: set[str] = set()

    for r in sorted(rows, key=lambda item: (item["collection_date"] or item["created_at"] or "")):
        pathogen = str(r["pathogen"])
        abx = str(r["antibiotic_tested"])
        sir = str(r["sir_result"] or "").upper()
        antibiotics_seen.add(abx)
        if r["facility_name"]:
            facilities_seen.add(str(r["facility_name"]))
        if r["ward_type"]:
            wards_seen.add(str(r["ward_type"]))
        if r["specimen_type"]:
            specimens_seen.add(str(r["specimen_type"]))

        cell = matrix_counts[pathogen][abx]
        cell["total"] += 1
        cell["aware_class"] = str(r["aware_class"] or cell["aware_class"])
        cell["series"].append(sir)
        if sir == "S":
            cell["s"] += 1
        elif sir == "I":
            cell["i"] += 1
        elif sir == "R":
            cell["r"] += 1

    antibiotics = sorted(antibiotics_seen)
    pathogens_out: list[dict[str, Any]] = []
    for pathogen in sorted(matrix_counts.keys()):
        abx_map = matrix_counts[pathogen]
        total_for_pathogen = sum(c["total"] for c in abx_map.values())
        cells: dict[str, Any] = {}
        for abx in antibiotics:
            c = abx_map.get(abx)
            intrinsic = _is_intrinsic_resistance(pathogen, abx)
            tier = _cascade_tier(abx, c["aware_class"] if c else None)
            abx_low = abx.lower()
            stockout_sites = [
                sites
                for agent_kw, sites in stockout_agents_map.items()
                if agent_kw in abx_low or abx_low in agent_kw
            ]
            flat_stockout = sorted({s for sub in stockout_sites for s in sub})
            if not c or c["total"] == 0:
                if intrinsic:
                    cells[abx] = {
                        "n": 0,
                        "susceptible_n": 0,
                        "intermediate_n": 0,
                        "resistant_n": 0,
                        "pct_susceptible": 0.0,
                        "ci_low": 0.0,
                        "ci_high": 0.0,
                        "low_n_caution": True,
                        "intrinsic_r": True,
                        "delta_pct_s": 0.0,
                        "cascade_tier": tier,
                        "stockout_flagged": bool(flat_stockout),
                        "stockout_sites": flat_stockout,
                    }
                else:
                    cells[abx] = None
            else:
                pct_s, ci_low, ci_high = wilson_ci(c["s"], c["total"])
                series = c["series"]
                delta_pct_s = 0.0
                if len(series) >= 4:
                    mid = len(series) // 2
                    earlier = series[:mid]
                    recent = series[mid:]
                    early_s = (sum(1 for x in earlier if x == "S") / len(earlier)) * 100.0
                    recent_s = (sum(1 for x in recent if x == "S") / len(recent)) * 100.0
                    delta_pct_s = round(recent_s - early_s, 1)
                cells[abx] = {
                    "n": c["total"],
                    "susceptible_n": c["s"],
                    "intermediate_n": c["i"],
                    "resistant_n": c["r"],
                    "pct_susceptible": 0.0 if intrinsic else pct_s,
                    "ci_low": 0.0 if intrinsic else ci_low,
                    "ci_high": 0.0 if intrinsic else ci_high,
                    "low_n_caution": c["total"] < 30,
                    "intrinsic_r": intrinsic,
                    "delta_pct_s": delta_pct_s,
                    "cascade_tier": tier,
                    "stockout_flagged": bool(flat_stockout),
                    "stockout_sites": flat_stockout,
                }
        pathogens_out.append(
            {
                "pathogen": pathogen,
                "total_isolates": total_for_pathogen,
                "low_n_caution": total_for_pathogen < 30,
                "cells": cells,
            }
        )

    return {
        "standard": STANDARDS_REGISTRY["clsi_m39"],
        "breakpoint_standards_in_use": [STANDARDS_REGISTRY["clsi_m100"], STANDARDS_REGISTRY["eucast"]],
        "human_diagnostic_only": human_diagnostic_only,
        "deduplicated": deduplicate,
        "raw_isolates": raw_count,
        "deduplicated_isolates": len(rows),
        "duplicates_removed": duplicates_removed,
        "unlinkable_patient_ids": unlinkable_count,
        "stockout_agents": sorted(stockout_agents_map.keys()),
        "antibiotics": antibiotics,
        "antibiotic_tiers": {
            abx: _cascade_tier(
                abx,
                next(
                    (
                        matrix_counts[p][abx]["aware_class"]
                        for p in matrix_counts
                        if abx in matrix_counts[p]
                    ),
                    "Watch",
                ),
            )
            for abx in antibiotics
        },
        "facilities": sorted(facilities_seen),
        "wards": sorted(wards_seen),
        "specimens": sorted(specimens_seen),
        "matrix": pathogens_out,
    }


def build_aware_scorecard(
    conn: sqlite3.Connection,
    *,
    county: str | None = None,
    sector: str | None = None,
    window: str = "all",
) -> dict[str, Any]:
    params: list[Any] = []
    clauses: list[str] = []
    if sector and sector.lower() != "all":
        clauses.append("sector = ?")
        params.append(sector)
    else:
        clauses.append("sector = 'Human'")
    if county:
        clauses.append("county = ?")
        params.append(county)
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""

    rows = conn.execute(
        f"SELECT county, facility_name, aware_class, mdr_flag, collection_date, created_at FROM predictions {where}",
        params,
    ).fetchall()

    if window in {"30d", "90d", "180d"} and rows:
        days = 30 if window == "30d" else (90 if window == "90d" else 180)
        newest = max(_parse_date(r["collection_date"] or r["created_at"]) for r in rows)
        cutoff = newest - timedelta(days=days)
        rows = [r for r in rows if _parse_date(r["collection_date"] or r["created_at"]) >= cutoff]

    target_pct = float(STANDARDS_REGISTRY["aware_access_target_pct"])
    by_facility: dict[str, dict[str, Any]] = {}
    totals = {"Access": 0, "Watch": 0, "Reserve": 0, "total": 0}

    for r in rows:
        fac = str(r["facility_name"] or f"{r['county']} Facility")
        aw = str(r["aware_class"] or "Watch")
        if aw not in {"Access", "Watch", "Reserve"}:
            aw = "Watch"
        totals[aw] += 1
        totals["total"] += 1

        entry = by_facility.setdefault(
            fac,
            {
                "facility_name": fac,
                "county": str(r["county"]),
                "Access": 0,
                "Watch": 0,
                "Reserve": 0,
                "total": 0,
                "mdr_count": 0,
            },
        )
        entry[aw] += 1
        entry["total"] += 1
        entry["mdr_count"] += int(r["mdr_flag"] or 0)

    facilities_out: list[dict[str, Any]] = []
    for entry in by_facility.values():
        n = entry["total"]
        access_pct = round((entry["Access"] / n) * 100.0, 1) if n else 0.0
        watch_pct = round((entry["Watch"] / n) * 100.0, 1) if n else 0.0
        reserve_pct = round((entry["Reserve"] / n) * 100.0, 1) if n else 0.0
        meets_target = access_pct >= target_pct if n > 0 else False
        facilities_out.append(
            {
                "facility_name": entry["facility_name"],
                "county": entry["county"],
                "total_n": n,
                "access_pct": access_pct,
                "watch_pct": watch_pct,
                "reserve_pct": reserve_pct,
                "meets_who_70_target": meets_target,
                "meets_who_60_target": meets_target,
                "low_n_caution": n < 30,
                "reserve_alert": reserve_pct >= 10.0,
                "mdr_rate": round((entry["mdr_count"] / n) * 100.0, 1) if n else 0.0,
            }
        )

    facilities_out.sort(key=lambda x: x["total_n"], reverse=True)
    tn = totals["total"]
    return {
        "aware_edition": STANDARDS_REGISTRY["who_aware"],
        "who_target_access_pct": target_pct,
        "measurement_note": (
            "UNGA 2024 sets >= 70% Access share of human antibiotic consumption by 2030 (WHO AWaRe 2025). "
            "Facility rows reflect tested isolate panel AWaRe distribution paired with county DDD consumption monitoring."
        ),
        "total_n": tn,
        "national_shares": {
            "access": round((totals["Access"] / tn) * 100.0, 1) if tn else 0.0,
            "watch": round((totals["Watch"] / tn) * 100.0, 1) if tn else 0.0,
            "reserve": round((totals["Reserve"] / tn) * 100.0, 1) if tn else 0.0,
        },
        "facilities_meeting_target": sum(1 for f in facilities_out if f["meets_who_70_target"]),
        "facilities_total": len(facilities_out),
        "facilities": facilities_out[:30],
    }
