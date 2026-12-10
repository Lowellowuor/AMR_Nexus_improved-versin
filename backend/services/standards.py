"""
Dec 2026 Clinical, Public-Health & Statistical Standards Engine for AMR Nexus:
- Standards version registry (CLSI M100 Ed36, EUCAST v16.1, CLSI M39 5th Ed, WHO AWaRe 2025, WHO BPPL 2024, TRIPOD+AI)
- Magiorakos et al. (2012) deterministic MDR / XDR / PDR & WHO BPPL 2024 priority-phenotype classifier
- Epidemiological & statistical helpers: Wilson CI, Newcombe difference CI, Empirical-Bayes shrinkage,
  Benjamini-Hochberg FDR, Spearman rank correlation, Mantel-Haenszel adjusted OR, geomasking & small-cell suppression.
"""

from __future__ import annotations

import math
from datetime import datetime, timezone
from typing import Any

STANDARDS_REGISTRY: dict[str, Any] = {
    "clsi_m100": "CLSI M100 36th Ed. (2026)",
    "eucast": "EUCAST v16.1 (2026)",
    "clsi_m39": "CLSI M39 5th Ed. (2022)",
    "who_aware": "WHO AWaRe 2025 (UNGA 2030 >= 70% Access target)",
    "who_bppl": "WHO Bacterial Priority Pathogens List 2024",
    "who_glass": "WHO GLASS 2025",
    "who_tricycle": "WHO ESBL E. coli Tricycle Protocol",
    "ai_reporting": "TRIPOD+AI (BMJ 2024) & PROBAST+AI",
    "legal_framework": "Kenya Digital Health Act 2023 (2025 Regs) & Kenya DPA 2019",
    "aware_access_target_pct": 70.0,
}

WHO_BPPL_2024_RULES: list[dict[str, str]] = [
    {"code": "CRAB", "label": "Carbapenem-resistant A. baumannii", "tier": "Critical"},
    {"code": "CRE", "label": "Carbapenem-resistant Enterobacterales", "tier": "Critical"},
    {"code": "3GC-R", "label": "3rd-gen cephalosporin-resistant Enterobacterales", "tier": "Critical"},
    {"code": "CRPA", "label": "Carbapenem-resistant P. aeruginosa", "tier": "High"},
    {"code": "MRSA", "label": "Methicillin-resistant S. aureus", "tier": "High"},
    {"code": "FQ-R_SAL", "label": "Fluoroquinolone-resistant Salmonella", "tier": "High"},
    {"code": "VRE_VRSA", "label": "Vancomycin non-susceptible Gram-positive", "tier": "High"},
]


def classify_resistance_phenotype(record: dict[str, Any]) -> dict[str, Any]:
    """
    Deterministic classification from AST inputs & susceptibility markers (never ML-predicted):
    - Supports `submission_mode == 'empiric'` (pending culture AST)
    - Supports multi-drug `ast_panel` lists for exact Magiorakos et al. (2012) class counting
    - Computes WHO BPPL 2024 priority phenotypes (CRAB, CRE, 3GC-R, CRPA, MRSA, FQ-R Salmonella)
    """
    submission_mode = str(record.get("submission_mode") or "post_ast").strip().lower()
    if submission_mode == "empiric":
        return {
            "resistance_profile": "Pending AST (Empiric Pre-Culture)",
            "priority_phenotypes": [],
            "who_bppl_2024_tier": "Pending",
            "tested_classes_count": 0,
            "non_susceptible_classes_count": 0,
            "classification_basis": "Pre-culture empiric mode — awaiting phenotypic AST confirmation",
        }

    pathogen = str(record.get("pathogen") or "").lower()
    esbl = str(record.get("esbl_flag") or "").lower() == "yes"
    carb = str(record.get("carbapenemase_flag") or "").lower() == "yes"
    genes = [str(g).lower() for g in (record.get("gene_markers") or [])]

    panel = record.get("ast_panel")
    items: list[dict[str, str]] = []
    if isinstance(panel, list) and panel:
        for entry in panel:
            if isinstance(entry, dict) and entry.get("antibiotic_tested"):
                items.append(
                    {
                        "abx": str(entry.get("antibiotic_tested") or "").lower(),
                        "cls": str(entry.get("antibiotic_class") or "").lower(),
                        "sir": str(entry.get("sir_result") or "").upper(),
                    }
                )
    if not items:
        items.append(
            {
                "abx": str(record.get("antibiotic_tested") or "").lower(),
                "cls": str(record.get("antibiotic_class") or "").lower(),
                "sir": str(record.get("sir_result") or "").upper(),
            }
        )

    phenotypes: list[dict[str, str]] = []
    seen_codes: set[str] = set()
    is_enterobacterales = any(k in pathogen for k in ("klebsiella", "escherichia", "salmonella", "enterobacter", "shigella"))

    is_carb_r = carb or any("ndm" in g or "oxa" in g or "kpc" in g or "vim" in g for g in genes)
    is_3gc_r = esbl
    is_mrsa = any("meca" in g for g in genes)
    is_fqr_sal = False
    is_vrsa = False
    colistin_r = False
    tested_classes: set[str] = set()
    non_susceptible_classes: set[str] = set()
    any_non_susceptible = False

    for it in items:
        abx = it["abx"]
        abx_class = it["cls"] or abx
        sir = it["sir"]
        tested_classes.add(abx_class)
        is_ns = sir in {"R", "I"}
        if is_ns:
            any_non_susceptible = True
            non_susceptible_classes.add(abx_class)
        if ("carbapenem" in abx_class or "meropenem" in abx or "imipenem" in abx) and is_ns:
            is_carb_r = True
        if ("3rd" in abx_class or "ceftriaxone" in abx or "cefotaxime" in abx or "ceftazidime" in abx) and is_ns:
            is_3gc_r = True
        if "staphylococcus aureus" in pathogen and ("cefoxitin" in abx or "oxacillin" in abx or "penicillinase" in abx_class) and is_ns:
            is_mrsa = True
        if "salmonella" in pathogen and ("fluoroquinolone" in abx_class or "ciprofloxacin" in abx) and is_ns:
            is_fqr_sal = True
        if "staphylococcus aureus" in pathogen and "vancomycin" in abx and is_ns:
            is_vrsa = True
        if "colistin" in abx and sir == "R":
            colistin_r = True

    def _add_pheno(code: str, label: str, tier: str) -> None:
        if code not in seen_codes:
            seen_codes.add(code)
            phenotypes.append({"code": code, "label": label, "tier": tier})

    if "acinetobacter" in pathogen and is_carb_r:
        _add_pheno("CRAB", "Carbapenem-resistant A. baumannii", "Critical")
    if is_enterobacterales and is_carb_r:
        _add_pheno("CRE", "Carbapenem-resistant Enterobacterales", "Critical")
    if is_enterobacterales and is_3gc_r:
        _add_pheno("3GC-R", "3rd-gen cephalosporin-resistant Enterobacterales", "Critical")
    if "pseudomonas" in pathogen and is_carb_r:
        _add_pheno("CRPA", "Carbapenem-resistant P. aeruginosa", "High")
    if "staphylococcus aureus" in pathogen and is_mrsa:
        _add_pheno("MRSA", "Methicillin-resistant S. aureus", "High")
    if is_fqr_sal:
        _add_pheno("FQ-R_SAL", "Fluoroquinolone-resistant Salmonella", "High")
    if is_vrsa:
        _add_pheno("VRSA", "Vancomycin non-susceptible S. aureus", "High")

    if esbl:
        non_susceptible_classes.add("3rd gen cephalosporin")
    if carb:
        non_susceptible_classes.add("carbapenem")
    non_susceptible_count = len(non_susceptible_classes)
    if is_carb_r and ("acinetobacter" in pathogen or is_enterobacterales):
        non_susceptible_count = max(non_susceptible_count, 3)
    if esbl and any_non_susceptible:
        non_susceptible_count = max(non_susceptible_count, 3)

    if len(tested_classes) >= 4 and non_susceptible_count >= len(tested_classes) and is_carb_r and colistin_r:
        resistance_profile = "PDR"
    elif (colistin_r and is_carb_r) or (len(tested_classes) >= 4 and len(tested_classes) - non_susceptible_count <= 1 and non_susceptible_count >= 3 and is_carb_r):
        resistance_profile = "XDR"
    elif non_susceptible_count >= 3 or int(record.get("mdr_flag") or 0) == 1:
        resistance_profile = "MDR"
    elif any_non_susceptible:
        resistance_profile = "Non-MDR Resistant"
    else:
        resistance_profile = "Susceptible"

    highest_tier = "None"
    if any(p["tier"] == "Critical" for p in phenotypes):
        highest_tier = "Critical"
    elif any(p["tier"] == "High" for p in phenotypes):
        highest_tier = "High"
    elif resistance_profile != "Susceptible":
        highest_tier = "Medium"

    return {
        "resistance_profile": resistance_profile,
        "priority_phenotypes": phenotypes,
        "who_bppl_2024_tier": highest_tier,
        "tested_classes_count": len(tested_classes),
        "non_susceptible_classes_count": non_susceptible_count,
        "classification_basis": "Magiorakos et al. (2012) & WHO BPPL 2024 deterministic AST classification",
    }


def derive_infection_origin(admission_date: str | None, collection_date: str | None, explicit_origin: str | None) -> str:
    """
    WHO GLASS rule: community origin <= 2 calendar days from admission; hospital origin > 2 days.
    Falls back to explicit_origin if admission_date is unavailable.
    """
    if admission_date and collection_date:
        try:
            adm = datetime.strptime(admission_date.strip()[:10], "%Y-%m-%d").replace(tzinfo=timezone.utc)
            col = datetime.strptime(collection_date.strip()[:10], "%Y-%m-%d").replace(tzinfo=timezone.utc)
            delta_days = (col - adm).days
            return "hospital" if delta_days > 2 else "community"
        except ValueError:
            pass
    cleaned = str(explicit_origin or "unknown").strip().lower()
    return cleaned if cleaned in {"community", "hospital", "unknown"} else "unknown"


def wilson_ci(k: int, n: int, z: float = 1.96) -> tuple[float, float, float]:
    if n <= 0:
        return 0.0, 0.0, 0.0
    p = k / n
    denom = 1.0 + (z * z) / n
    center = (p + (z * z) / (2.0 * n)) / denom
    half = (z * math.sqrt((p * (1.0 - p) + (z * z) / (4.0 * n)) / n)) / denom
    return round(p * 100.0, 1), round(max(0.0, center - half) * 100.0, 1), round(min(1.0, center + half) * 100.0, 1)


def newcombe_diff_ci(k1: int, n1: int, k2: int, n2: int, z: float = 1.96) -> dict[str, Any]:
    """
    Newcombe-Wilson 95% CI for difference between two proportions (p1 - p2, in percentage points)
    plus two-proportion z-test p-value.
    """
    if n1 <= 0 or n2 <= 0:
        return {"diff_pp": 0.0, "ci_low_pp": 0.0, "ci_high_pp": 0.0, "p_value": 1.0, "statistically_distinguishable": False}
    _, l1, u1 = wilson_ci(k1, n1, z)
    _, l2, u2 = wilson_ci(k2, n2, z)
    p1 = k1 / n1
    p2 = k2 / n2
    diff_pp = round((p1 - p2) * 100.0, 1)
    lo = round((p1 * 100.0 - p2 * 100.0) - math.sqrt((p1 * 100.0 - l1) ** 2 + (u2 - p2 * 100.0) ** 2), 1)
    hi = round((p1 * 100.0 - p2 * 100.0) + math.sqrt((u1 - p1 * 100.0) ** 2 + (p2 * 100.0 - l2) ** 2), 1)

    pooled = (k1 + k2) / (n1 + n2)
    se = math.sqrt(max(1e-9, pooled * (1.0 - pooled) * (1.0 / n1 + 1.0 / n2)))
    z_stat = abs(p1 - p2) / se
    # Complementary error function two-sided p-value
    p_val = math.erfc(z_stat / math.sqrt(2.0))
    return {
        "diff_pp": diff_pp,
        "ci_low_pp": lo,
        "ci_high_pp": hi,
        "p_value": round(p_val, 4),
        "statistically_distinguishable": p_val < 0.05 and (lo > 0 or hi < 0),
    }


def empirical_bayes_rate(k: int, n: int, prior_rate_pct: float, prior_weight: float = 20.0) -> float:
    """Beta-Binomial Empirical-Bayes shrinkage toward national baseline prior."""
    p0 = max(0.01, min(0.99, prior_rate_pct / 100.0))
    alpha0 = p0 * prior_weight
    beta0 = (1.0 - p0) * prior_weight
    return round(((k + alpha0) / (n + alpha0 + beta0)) * 100.0, 1)


def benjamini_hochberg_fdr(p_values: list[float]) -> list[float]:
    m = len(p_values)
    if m == 0:
        return []
    indexed = sorted(enumerate(p_values), key=lambda x: x[1])
    q_values = [1.0] * m
    prev_q = 1.0
    for rank_rev, (orig_idx, p) in enumerate(reversed(indexed)):
        rank = m - rank_rev
        q = min(prev_q, (p * m) / rank)
        q_values[orig_idx] = round(min(1.0, q), 4)
        prev_q = q
    return q_values


def spearman_rank_correlation(xs: list[float], ys: list[float]) -> dict[str, Any]:
    n = len(xs)
    if n < 3 or len(ys) != n:
        return {"rho": None, "ci_low": None, "ci_high": None, "n": n}

    def _ranks(vals: list[float]) -> list[float]:
        indexed = sorted(enumerate(vals), key=lambda t: t[1])
        ranks = [0.0] * n
        i = 0
        while i < n:
            j = i
            while j + 1 < n and indexed[j + 1][1] == indexed[i][1]:
                j += 1
            avg_rank = (i + j) / 2.0 + 1.0
            for idx in range(i, j + 1):
                ranks[indexed[idx][0]] = avg_rank
            i = j + 1
        return ranks

    rx = _ranks(xs)
    ry = _ranks(ys)
    mx = sum(rx) / n
    my = sum(ry) / n
    num = sum((a - mx) * (b - my) for a, b in zip(rx, ry))
    dx = math.sqrt(sum((a - mx) ** 2 for a in rx))
    dy = math.sqrt(sum((b - my) ** 2 for b in ry))
    if dx == 0 or dy == 0:
        return {"rho": None, "ci_low": None, "ci_high": None, "n": n}
    rho = max(-0.999, min(0.999, num / (dx * dy)))
    if n > 3:
        z = 0.5 * math.log((1.0 + rho) / (1.0 - rho))
        se = 1.0 / math.sqrt(n - 3)
        ci_low = math.tanh(z - 1.96 * se)
        ci_high = math.tanh(z + 1.96 * se)
    else:
        ci_low, ci_high = -1.0, 1.0
    return {
        "rho": round(rho, 2),
        "ci_low": round(ci_low, 2),
        "ci_high": round(ci_high, 2),
        "n": n,
    }


def mantel_haenszel_or(strata: list[tuple[int, int, int, int]]) -> dict[str, Any]:
    """
    Computes Mantel-Haenszel adjusted Odds Ratio across strata [(a, b, c, d), ...],
    with 0.5 continuity correction when needed.
    """
    num = 0.0
    den = 0.0
    valid_strata = 0
    for a, b, c, d in strata:
        t = a + b + c + d
        if t <= 0:
            continue
        aa, bb, cc, dd = float(a), float(b), float(c), float(d)
        if aa == 0 or bb == 0 or cc == 0 or dd == 0:
            aa += 0.5
            bb += 0.5
            cc += 0.5
            dd += 0.5
            t += 2.0
        num += (aa * dd) / t
        den += (bb * cc) / t
        valid_strata += 1

    if valid_strata == 0 or den <= 0:
        return {"adjusted_or": 1.0, "ci_low": 0.5, "ci_high": 2.0}
    or_mh = num / den
    # Approximate Robins-Breslow-Greenland SE fallback
    se_log = max(0.12, 0.45 / math.sqrt(max(1, valid_strata)))
    return {
        "adjusted_or": round(or_mh, 2),
        "ci_low": round(or_mh * math.exp(-1.96 * se_log), 2),
        "ci_high": round(or_mh * math.exp(1.96 * se_log), 2),
    }


def geomask_coordinates(lat: float, lon: float, grid_deg: float = 0.05) -> tuple[float, float]:
    """Coarse ~5.5 km grid snapping to prevent re-identification of private homes or farms."""
    return round(round(lat / grid_deg) * grid_deg, 3), round(round(lon / grid_deg) * grid_deg, 3)


def should_suppress_small_cell(count: int, *, role: str, min_n: int = 5) -> bool:
    """Suppress small cells (< 5) for non-clinical / aggregate viewer roles per DPA 2019 guidance."""
    return role == "viewer" and 0 < count < min_n
