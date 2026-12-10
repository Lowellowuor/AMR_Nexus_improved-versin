"""
Automated CLSI M100 36th Ed. (2026) / EUCAST v16.1 (2026) & VET/ECOFF Breakpoint Interpreter
and Expert Intrinsic-Resistance Rules.

Computes S/I/R interpretations from raw MIC (mg/L) or Kirby-Bauer disk diffusion zone
diameters (mm), records exact standard/version metadata, differentiates human clinical
breakpoints from Animal/Environment VET/ECOFF cut-offs, and detects impossible phenotypes.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

CLSI_EDITION = "CLSI M100 36th Ed. (2026)"
EUCAST_EDITION = "EUCAST v16.1 (2026)"
VET_ECOFF_EDITION = "CLSI VET01 / EUCAST ECOFF"
BUNDLE_VERSION = "2026.12.1"

# Breakpoints: (organism_key, antibiotic_key) -> CLSI M100 Ed36 and EUCAST v16.1 thresholds
BREAKPOINTS: dict[tuple[str, str], dict[str, Any]] = {
    ("klebsiella pneumoniae", "ceftriaxone"): {
        "clsi": {"mic_s_le": 1.0, "mic_r_ge": 4.0, "zone_s_ge": 23.0, "zone_r_le": 19.0},
        "eucast": {"mic_s_le": 1.0, "mic_r_ge": 4.0, "zone_s_ge": 25.0, "zone_r_le": 21.0},
    },
    ("escherichia coli", "ceftriaxone"): {
        "clsi": {"mic_s_le": 1.0, "mic_r_ge": 4.0, "zone_s_ge": 23.0, "zone_r_le": 19.0},
        "eucast": {"mic_s_le": 1.0, "mic_r_ge": 4.0, "zone_s_ge": 25.0, "zone_r_le": 21.0},
    },
    ("klebsiella pneumoniae", "meropenem"): {
        "clsi": {"mic_s_le": 1.0, "mic_r_ge": 4.0, "zone_s_ge": 23.0, "zone_r_le": 19.0},
        "eucast": {"mic_s_le": 2.0, "mic_r_ge": 16.0, "zone_s_ge": 22.0, "zone_r_le": 15.0},
    },
    ("escherichia coli", "meropenem"): {
        "clsi": {"mic_s_le": 1.0, "mic_r_ge": 4.0, "zone_s_ge": 23.0, "zone_r_le": 19.0},
        "eucast": {"mic_s_le": 2.0, "mic_r_ge": 16.0, "zone_s_ge": 22.0, "zone_r_le": 15.0},
    },
    ("acinetobacter baumannii", "meropenem"): {
        "clsi": {"mic_s_le": 2.0, "mic_r_ge": 8.0, "zone_s_ge": 18.0, "zone_r_le": 14.0},
        "eucast": {"mic_s_le": 2.0, "mic_r_ge": 16.0, "zone_s_ge": 21.0, "zone_r_le": 14.0},
    },
    ("pseudomonas aeruginosa", "meropenem"): {
        "clsi": {"mic_s_le": 2.0, "mic_r_ge": 8.0, "zone_s_ge": 19.0, "zone_r_le": 15.0},
        "eucast": {"mic_s_le": 2.0, "mic_r_ge": 16.0, "zone_s_ge": 24.0, "zone_r_le": 17.0},
    },
    ("klebsiella pneumoniae", "ciprofloxacin"): {
        "clsi": {"mic_s_le": 0.25, "mic_r_ge": 1.0, "zone_s_ge": 26.0, "zone_r_le": 21.0},
        "eucast": {"mic_s_le": 0.25, "mic_r_ge": 1.0, "zone_s_ge": 25.0, "zone_r_le": 21.0},
    },
    ("escherichia coli", "ciprofloxacin"): {
        "clsi": {"mic_s_le": 0.25, "mic_r_ge": 1.0, "zone_s_ge": 26.0, "zone_r_le": 21.0},
        "eucast": {"mic_s_le": 0.25, "mic_r_ge": 1.0, "zone_s_ge": 25.0, "zone_r_le": 21.0},
    },
    ("salmonella enterica", "ciprofloxacin"): {
        "clsi": {"mic_s_le": 0.06, "mic_r_ge": 1.0, "zone_s_ge": 31.0, "zone_r_le": 20.0},
        "eucast": {"mic_s_le": 0.06, "mic_r_ge": 0.125, "zone_s_ge": 20.0, "zone_r_le": 19.0},
    },
    ("escherichia coli", "nitrofurantoin"): {
        "clsi": {"mic_s_le": 32.0, "mic_r_ge": 128.0, "zone_s_ge": 17.0, "zone_r_le": 14.0},
        "eucast": {"mic_s_le": 64.0, "mic_r_ge": 64.1, "zone_s_ge": 11.0, "zone_r_le": 10.0},
    },
    ("staphylococcus aureus", "cefoxitin"): {
        "clsi": {"mic_s_le": 4.0, "mic_r_ge": 8.0, "zone_s_ge": 22.0, "zone_r_le": 21.0},
        "eucast": {"mic_s_le": 4.0, "mic_r_ge": 4.1, "zone_s_ge": 22.0, "zone_r_le": 21.0},
    },
    ("staphylococcus aureus", "vancomycin"): {
        "clsi": {"mic_s_le": 2.0, "mic_r_ge": 16.0, "zone_s_ge": 17.0, "zone_r_le": 14.0},
        "eucast": {"mic_s_le": 2.0, "mic_r_ge": 2.1, "zone_s_ge": 17.0, "zone_r_le": 14.0},
    },
    ("klebsiella pneumoniae", "gentamicin"): {
        "clsi": {"mic_s_le": 2.0, "mic_r_ge": 8.0, "zone_s_ge": 18.0, "zone_r_le": 14.0},
        "eucast": {"mic_s_le": 2.0, "mic_r_ge": 4.0, "zone_s_ge": 17.0, "zone_r_le": 16.0},
    },
    ("escherichia coli", "gentamicin"): {
        "clsi": {"mic_s_le": 2.0, "mic_r_ge": 8.0, "zone_s_ge": 18.0, "zone_r_le": 14.0},
        "eucast": {"mic_s_le": 2.0, "mic_r_ge": 4.0, "zone_s_ge": 17.0, "zone_r_le": 16.0},
    },
    ("pseudomonas aeruginosa", "ceftazidime"): {
        "clsi": {"mic_s_le": 8.0, "mic_r_ge": 32.0, "zone_s_ge": 18.0, "zone_r_le": 14.0},
        "eucast": {"mic_s_le": 0.001, "mic_r_ge": 16.0, "zone_s_ge": 50.0, "zone_r_le": 16.0},
    },
}

INTRINSIC_RESISTANCE: dict[str, set[str]] = {
    "klebsiella": {"ampicillin", "amoxicillin"},
    "acinetobacter": {"ampicillin", "amoxicillin", "ertapenem", "nitrofurantoin"},
    "pseudomonas": {"ampicillin", "amoxicillin", "ceftriaxone", "cefotaxime", "ertapenem", "tetracycline", "trimethoprim-sulfamethoxazole"},
    "staphylococcus": {"aztreonam", "colistin"},
}


def interpret_breakpoint(
    pathogen: str,
    antibiotic: str,
    *,
    mic_value: float | None = None,
    zone_diameter_mm: float | None = None,
    standard_preference: str = "CLSI",
    sector: str = "Human",
) -> dict[str, Any]:
    pref = "eucast" if "eucast" in str(standard_preference or "").lower() else "clsi"
    sector_norm = str(sector or "Human").strip()
    is_non_human = sector_norm in {"Animal", "Environment"}
    standard_label = VET_ECOFF_EDITION if is_non_human else (EUCAST_EDITION if pref == "eucast" else CLSI_EDITION)

    p_key = pathogen.strip().lower()
    a_key = antibiotic.strip().lower()
    entry = BREAKPOINTS.get((p_key, a_key))
    if not entry:
        for (org, abx), candidate in BREAKPOINTS.items():
            if org in p_key and abx in a_key:
                entry = candidate
                break

    if not entry:
        return {
            "matched": False,
            "interpreted_sir": None,
            "standard": f"{standard_label} (Panel lookup unavailable)",
            "version": BUNDLE_VERSION,
            "non_human_notice": is_non_human,
            "basis": None,
        }

    bp = entry[pref]
    sir: str | None = None
    basis: str | None = None

    if mic_value is not None:
        if mic_value <= bp["mic_s_le"]:
            sir = "S"
        elif mic_value >= bp["mic_r_ge"]:
            sir = "R"
        else:
            sir = "I"
        basis = f"MIC {mic_value} mg/L (S <= {bp['mic_s_le']}, R >= {bp['mic_r_ge']})"
    elif zone_diameter_mm is not None:
        if zone_diameter_mm >= bp["zone_s_ge"]:
            sir = "S"
        elif zone_diameter_mm <= bp["zone_r_le"]:
            sir = "R"
        else:
            sir = "I"
        basis = f"Disk zone {zone_diameter_mm} mm (S >= {bp['zone_s_ge']}, R <= {bp['zone_r_le']})"
    else:
        basis = "Awaiting MIC or zone diameter entry"

    exposure_note = None
    if sir == "I" and pref == "eucast":
        exposure_note = "EUCAST v16.1 'I': Susceptible, Increased Exposure (requires higher dosing regimen)."
    elif sir == "I" and pref == "clsi" and ("cefe" in a_key or "ceftazidime" in a_key):
        exposure_note = "CLSI M100 Ed36: Verify Susceptible-Dose Dependent (SDD) dosing where applicable."

    return {
        "matched": True,
        "interpreted_sir": sir,
        "standard": standard_label,
        "version": BUNDLE_VERSION,
        "non_human_notice": is_non_human,
        "exposure_note": exposure_note,
        "basis": basis,
    }


def evaluate_ast_rules(payload: dict[str, Any]) -> dict[str, Any]:
    pathogen = str(payload.get("pathogen", "")).strip()
    antibiotic = str(payload.get("antibiotic_tested", "")).strip()
    abx_class = str(payload.get("antibiotic_class", "")).strip().lower()
    reported_sir = str(payload.get("sir_result", "")).strip().upper()
    esbl = str(payload.get("esbl_flag", "unknown")).strip().lower()
    carb = str(payload.get("carbapenemase_flag", "unknown")).strip().lower()
    standard_pref = str(payload.get("breakpoint_standard", "CLSI")).strip()
    sector = str(payload.get("sector", "Human")).strip()

    mic_raw = payload.get("mic_value")
    zone_raw = payload.get("zone_diameter_mm")
    mic_val = float(mic_raw) if mic_raw not in (None, "") else None
    zone_val = float(zone_raw) if zone_raw not in (None, "") else None

    bp_eval = interpret_breakpoint(
        pathogen,
        antibiotic,
        mic_value=mic_val,
        zone_diameter_mm=zone_val,
        standard_preference=standard_pref,
        sector=sector,
    )
    flags: list[dict[str, str]] = []

    p_low = pathogen.lower()
    a_low = antibiotic.lower()

    for org_kw, resistant_abx in INTRINSIC_RESISTANCE.items():
        if org_kw in p_low and any(kw in a_low for kw in resistant_abx) and reported_sir == "S":
            flags.append(
                {
                    "code": "INTRINSIC_RESISTANCE_CONFLICT",
                    "severity": "critical",
                    "message": (
                        f"Expert rule alert: {pathogen} is intrinsically resistant to {antibiotic}; "
                        "reporting 'S' requires immediate microbiology verification."
                    ),
                }
            )

    if "staphylococcus aureus" in p_low and "vancomycin" in a_low and reported_sir in {"I", "R"}:
        flags.append(
            {
                "code": "RARE_PHENOTYPE_VRSA",
                "severity": "critical",
                "message": (
                    "Rare phenotype alert: Vancomycin non-susceptible S. aureus (VISA/VRSA) requires "
                    "reference lab confirmation and immediate IPC notification."
                ),
            }
        )

    if ("carbapenem" in abx_class or "meropenem" in a_low) and reported_sir == "R" and carb == "no":
        flags.append(
            {
                "code": "CARBAPENEM_MECHANISM_DISCORDANCE",
                "severity": "warning",
                "message": (
                    f"Phenotype-mechanism discrepancy: {antibiotic} is Resistant (R) while carbapenemase "
                    "screen is negative. Consider AmpC + porin loss or repeat carbapenemase assay."
                ),
            }
        )

    if ("3rd gen" in abx_class or "ceftriaxone" in a_low) and reported_sir == "S" and esbl == "yes":
        flags.append(
            {
                "code": "ESBL_CEPHALOSPORIN_DISCORDANCE",
                "severity": "warning",
                "message": (
                    f"ESBL screen is positive while {antibiotic} is marked Susceptible (S). "
                    "Verify MIC/zone breakpoint before releasing clinical report."
                ),
            }
        )

    specimen_low = str(payload.get("specimen_type", "")).strip().lower()
    if "nitrofurantoin" in a_low and specimen_low and "urine" not in specimen_low:
        flags.append(
            {
                "code": "SPECIMEN_AGENT_MISMATCH",
                "severity": "warning",
                "message": (
                    f"CLSI M100 urinary-only agent: {antibiotic} does not achieve therapeutic concentrations "
                    f"in {payload.get('specimen_type')} and should not be reported for systemic therapy."
                ),
            }
        )
    if "daptomycin" in a_low and ("sputum" in specimen_low or "respiratory" in specimen_low or "bal" in specimen_low):
        flags.append(
            {
                "code": "SPECIMEN_AGENT_MISMATCH",
                "severity": "warning",
                "message": (
                    "CLSI M100 expert rule: Daptomycin is inactivated by pulmonary surfactant and must not be reported for respiratory specimens."
                ),
            }
        )

    auto_sir = bp_eval.get("interpreted_sir")
    if auto_sir and reported_sir and auto_sir != reported_sir:
        flags.append(
            {
                "code": "BREAKPOINT_INTERPRETATION_MISMATCH",
                "severity": "critical",
                "message": (
                    f"Breakpoint mismatch ({bp_eval['standard']}): {bp_eval['basis']} interprets as '{auto_sir}', "
                    f"but '{reported_sir}' was submitted."
                ),
            }
        )

    requires_verification = any(f["severity"] == "critical" for f in flags) or len(flags) > 0
    return {
        "breakpoint_standard": bp_eval["standard"],
        "breakpoint_version": BUNDLE_VERSION,
        "interpreted_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "non_human_ecoff_notice": bool(bp_eval.get("non_human_notice")),
        "exposure_note": bp_eval.get("exposure_note"),
        "auto_interpreted_sir": auto_sir,
        "breakpoint_basis": bp_eval["basis"],
        "reported_sir": reported_sir,
        "flags": flags,
        "requires_lab_verification": requires_verification,
    }


def evaluate_ast_panel(payload: dict[str, Any]) -> dict[str, Any]:
    """
    Evaluates a multi-drug AST panel for a single isolate if payload['ast_panel'] is provided,
    otherwise delegates to single-agent evaluate_ast_rules().
    """
    raw_panel = payload.get("ast_panel")
    if not isinstance(raw_panel, list) or not raw_panel:
        return evaluate_ast_rules(payload)

    combined_flags: list[dict[str, str]] = []
    seen_flag_keys: set[tuple[str, str]] = set()
    panel_results: list[dict[str, Any]] = []
    primary_eval: dict[str, Any] | None = None

    for entry in raw_panel[:16]:
        if not isinstance(entry, dict):
            continue
        merged = {
            **payload,
            "antibiotic_tested": entry.get("antibiotic_tested") or payload.get("antibiotic_tested"),
            "antibiotic_class": entry.get("antibiotic_class") or payload.get("antibiotic_class"),
            "sir_result": entry.get("sir_result") or payload.get("sir_result"),
            "mic_value": entry.get("mic_value"),
            "zone_diameter_mm": entry.get("zone_diameter_mm"),
        }
        ev = evaluate_ast_rules(merged)
        if primary_eval is None:
            primary_eval = ev
        panel_results.append(
            {
                "antibiotic_tested": merged["antibiotic_tested"],
                "antibiotic_class": merged["antibiotic_class"],
                "reported_sir": ev["reported_sir"],
                "auto_interpreted_sir": ev["auto_interpreted_sir"],
                "breakpoint_basis": ev["breakpoint_basis"],
            }
        )
        for fl in ev["flags"]:
            k = (fl["code"], fl["message"])
            if k not in seen_flag_keys:
                seen_flag_keys.add(k)
                combined_flags.append(fl)

    base = primary_eval or evaluate_ast_rules(payload)
    return {
        **base,
        "flags": combined_flags,
        "panel_results": panel_results,
        "requires_lab_verification": len(combined_flags) > 0,
    }

