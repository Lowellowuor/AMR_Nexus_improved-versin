import type { AstEvaluationResult, SectorType, SirResult } from '@/src/types/amr';

export const BREAKPOINT_BUNDLE_VERSION = '2026.12.1';
export const CLSI_EDITION = 'CLSI M100 36th Ed. (2026)';
export const EUCAST_EDITION = 'EUCAST v16.1 (2026)';
export const VET_ECOFF_EDITION = 'CLSI VET01 / EUCAST ECOFF';

interface ThresholdSet {
  micS: number;
  micR: number;
  zoneS: number;
  zoneR: number;
}

const BREAKPOINTS: Array<{ org: string; abx: string; clsi: ThresholdSet; eucast: ThresholdSet }> = [
  { org: 'klebsiella pneumoniae', abx: 'ceftriaxone', clsi: { micS: 1, micR: 4, zoneS: 23, zoneR: 19 }, eucast: { micS: 1, micR: 4, zoneS: 25, zoneR: 21 } },
  { org: 'escherichia coli', abx: 'ceftriaxone', clsi: { micS: 1, micR: 4, zoneS: 23, zoneR: 19 }, eucast: { micS: 1, micR: 4, zoneS: 25, zoneR: 21 } },
  { org: 'klebsiella pneumoniae', abx: 'meropenem', clsi: { micS: 1, micR: 4, zoneS: 23, zoneR: 19 }, eucast: { micS: 2, micR: 16, zoneS: 22, zoneR: 15 } },
  { org: 'escherichia coli', abx: 'meropenem', clsi: { micS: 1, micR: 4, zoneS: 23, zoneR: 19 }, eucast: { micS: 2, micR: 16, zoneS: 22, zoneR: 15 } },
  { org: 'acinetobacter baumannii', abx: 'meropenem', clsi: { micS: 2, micR: 8, zoneS: 18, zoneR: 14 }, eucast: { micS: 2, micR: 16, zoneS: 21, zoneR: 14 } },
  { org: 'pseudomonas aeruginosa', abx: 'meropenem', clsi: { micS: 2, micR: 8, zoneS: 19, zoneR: 15 }, eucast: { micS: 2, micR: 16, zoneS: 24, zoneR: 17 } },
  { org: 'klebsiella pneumoniae', abx: 'ciprofloxacin', clsi: { micS: 0.25, micR: 1, zoneS: 26, zoneR: 21 }, eucast: { micS: 0.25, micR: 1, zoneS: 25, zoneR: 21 } },
  { org: 'escherichia coli', abx: 'ciprofloxacin', clsi: { micS: 0.25, micR: 1, zoneS: 26, zoneR: 21 }, eucast: { micS: 0.25, micR: 1, zoneS: 25, zoneR: 21 } },
  { org: 'salmonella enterica', abx: 'ciprofloxacin', clsi: { micS: 0.06, micR: 1, zoneS: 31, zoneR: 20 }, eucast: { micS: 0.06, micR: 0.125, zoneS: 20, zoneR: 19 } },
  { org: 'escherichia coli', abx: 'nitrofurantoin', clsi: { micS: 32, micR: 128, zoneS: 17, zoneR: 14 }, eucast: { micS: 64, micR: 64.1, zoneS: 11, zoneR: 10 } },
  { org: 'staphylococcus aureus', abx: 'cefoxitin', clsi: { micS: 4, micR: 8, zoneS: 22, zoneR: 21 }, eucast: { micS: 4, micR: 4.1, zoneS: 22, zoneR: 21 } },
  { org: 'staphylococcus aureus', abx: 'vancomycin', clsi: { micS: 2, micR: 16, zoneS: 17, zoneR: 14 }, eucast: { micS: 2, micR: 2.1, zoneS: 17, zoneR: 14 } },
  { org: 'klebsiella pneumoniae', abx: 'gentamicin', clsi: { micS: 2, micR: 8, zoneS: 18, zoneR: 14 }, eucast: { micS: 2, micR: 4, zoneS: 17, zoneR: 16 } },
  { org: 'escherichia coli', abx: 'gentamicin', clsi: { micS: 2, micR: 8, zoneS: 18, zoneR: 14 }, eucast: { micS: 2, micR: 4, zoneS: 17, zoneR: 16 } },
  { org: 'pseudomonas aeruginosa', abx: 'ceftazidime', clsi: { micS: 8, micR: 32, zoneS: 18, zoneR: 14 }, eucast: { micS: 0.001, micR: 16, zoneS: 50, zoneR: 16 } },
];

const INTRINSIC_RESISTANCE: Record<string, string[]> = {
  klebsiella: ['ampicillin', 'amoxicillin'],
  acinetobacter: ['ampicillin', 'amoxicillin', 'ertapenem', 'nitrofurantoin'],
  pseudomonas: ['ampicillin', 'amoxicillin', 'ceftriaxone', 'cefotaxime', 'ertapenem', 'tetracycline', 'trimethoprim'],
  staphylococcus: ['aztreonam', 'colistin'],
};

export function previewClsiRules(input: {
  pathogen: string;
  antibiotic_tested: string;
  antibiotic_class: string;
  sir_result: SirResult;
  specimen_type?: string;
  mic_value?: number | null;
  zone_diameter_mm?: number | null;
  esbl_flag?: string;
  carbapenemase_flag?: string;
  breakpoint_standard?: 'CLSI' | 'EUCAST';
  sector?: SectorType;
}): AstEvaluationResult {
  const pLow = input.pathogen.trim().toLowerCase();
  const aLow = input.antibiotic_tested.trim().toLowerCase();
  const clsLow = input.antibiotic_class.trim().toLowerCase();
  const specLow = (input.specimen_type || '').trim().toLowerCase();
  const useEucast = input.breakpoint_standard === 'EUCAST';
  const isNonHuman = input.sector === 'Animal' || input.sector === 'Environment';

  const matched = BREAKPOINTS.find((b) => pLow.includes(b.org) && aLow.includes(b.abx));
  let autoSir: SirResult | null = null;
  let basis: string | null = null;
  const standard = isNonHuman ? VET_ECOFF_EDITION : useEucast ? EUCAST_EDITION : CLSI_EDITION;

  if (matched) {
    const bp = useEucast ? matched.eucast : matched.clsi;
    if (input.mic_value != null && !Number.isNaN(input.mic_value)) {
      autoSir = input.mic_value <= bp.micS ? 'S' : input.mic_value >= bp.micR ? 'R' : 'I';
      basis = `MIC ${input.mic_value} mg/L (S <= ${bp.micS}, R >= ${bp.micR})`;
    } else if (input.zone_diameter_mm != null && !Number.isNaN(input.zone_diameter_mm)) {
      autoSir = input.zone_diameter_mm >= bp.zoneS ? 'S' : input.zone_diameter_mm <= bp.zoneR ? 'R' : 'I';
      basis = `Disk zone ${input.zone_diameter_mm} mm (S >= ${bp.zoneS}, R <= ${bp.zoneR})`;
    }
  }

  const flags: AstEvaluationResult['flags'] = [];

  for (const [orgKw, abxList] of Object.entries(INTRINSIC_RESISTANCE)) {
    if (pLow.includes(orgKw) && abxList.some((k) => aLow.includes(k)) && input.sir_result === 'S') {
      flags.push({
        code: 'INTRINSIC_RESISTANCE_CONFLICT',
        severity: 'critical',
        message: `Expert rule alert: ${input.pathogen} is intrinsically resistant to ${input.antibiotic_tested}; reporting 'S' will route to Lab Verification.`,
      });
    }
  }

  if (pLow.includes('staphylococcus aureus') && aLow.includes('vancomycin') && input.sir_result !== 'S') {
    flags.push({
      code: 'RARE_PHENOTYPE_VRSA',
      severity: 'critical',
      message: 'Rare phenotype alert: Vancomycin non-susceptible S. aureus (VISA/VRSA) requires reference lab confirmation.',
    });
  }

  if ((clsLow.includes('carbapenem') || aLow.includes('meropenem')) && input.sir_result === 'R' && input.carbapenemase_flag === 'no') {
    flags.push({
      code: 'CARBAPENEM_MECHANISM_DISCORDANCE',
      severity: 'warning',
      message: `Phenotype-mechanism discrepancy: ${input.antibiotic_tested} is R while carbapenemase screen is negative.`,
    });
  }

  if ((clsLow.includes('3rd gen') || aLow.includes('ceftriaxone')) && input.sir_result === 'S' && input.esbl_flag === 'yes') {
    flags.push({
      code: 'ESBL_CEPHALOSPORIN_DISCORDANCE',
      severity: 'warning',
      message: `ESBL screen is positive while ${input.antibiotic_tested} is marked S. Verify breakpoint before release.`,
    });
  }

  if (aLow.includes('nitrofurantoin') && specLow && !specLow.includes('urine')) {
    flags.push({
      code: 'SPECIMEN_AGENT_MISMATCH',
      severity: 'warning',
      message: `CLSI M100 urinary-only agent: ${input.antibiotic_tested} should not be reported for ${input.specimen_type} specimens.`,
    });
  }

  if (aLow.includes('daptomycin') && (specLow.includes('sputum') || specLow.includes('respiratory') || specLow.includes('bal'))) {
    flags.push({
      code: 'SPECIMEN_AGENT_MISMATCH',
      severity: 'warning',
      message: 'CLSI M100 expert rule: Daptomycin is inactivated by pulmonary surfactant in respiratory specimens.',
    });
  }

  if (autoSir && autoSir !== input.sir_result) {
    flags.push({
      code: 'BREAKPOINT_INTERPRETATION_MISMATCH',
      severity: 'critical',
      message: `Breakpoint mismatch (${standard}): ${basis} interprets as '${autoSir}', not '${input.sir_result}'.`,
    });
  }

  const exposureNote =
    (autoSir === 'I' || input.sir_result === 'I') && useEucast
      ? "EUCAST v16.1 'I': Susceptible, Increased Exposure (requires high-dose regimen)."
      : undefined;

  return {
    breakpoint_standard: standard,
    breakpoint_version: BREAKPOINT_BUNDLE_VERSION,
    non_human_ecoff_notice: isNonHuman,
    exposure_note: exposureNote,
    auto_interpreted_sir: autoSir,
    breakpoint_basis: basis,
    reported_sir: input.sir_result,
    flags,
    requires_lab_verification: flags.length > 0,
  };
}

export interface PanelAgentPreset {
  antibiotic_tested: string;
  antibiotic_class: string;
  default_sir: SirResult;
}

const ENTEROBACTERALES_PANEL: PanelAgentPreset[] = [
  { antibiotic_tested: 'Ampicillin', antibiotic_class: 'Penicillin', default_sir: 'R' },
  { antibiotic_tested: 'Ceftriaxone', antibiotic_class: '3rd Gen Cephalosporin', default_sir: 'S' },
  { antibiotic_tested: 'Ciprofloxacin', antibiotic_class: 'Fluoroquinolone', default_sir: 'S' },
  { antibiotic_tested: 'Gentamicin', antibiotic_class: 'Aminoglycoside', default_sir: 'S' },
  { antibiotic_tested: 'Meropenem', antibiotic_class: 'Carbapenem', default_sir: 'S' },
  { antibiotic_tested: 'Nitrofurantoin', antibiotic_class: 'Nitrofuran', default_sir: 'S' },
];

const NON_FERMENTER_PANEL: PanelAgentPreset[] = [
  { antibiotic_tested: 'Ceftazidime', antibiotic_class: '3rd Gen Cephalosporin', default_sir: 'S' },
  { antibiotic_tested: 'Ciprofloxacin', antibiotic_class: 'Fluoroquinolone', default_sir: 'S' },
  { antibiotic_tested: 'Gentamicin', antibiotic_class: 'Aminoglycoside', default_sir: 'S' },
  { antibiotic_tested: 'Meropenem', antibiotic_class: 'Carbapenem', default_sir: 'S' },
  { antibiotic_tested: 'Colistin', antibiotic_class: 'Polymyxin', default_sir: 'S' },
];

const STAPH_PANEL: PanelAgentPreset[] = [
  { antibiotic_tested: 'Cefoxitin', antibiotic_class: 'Beta-lactam / Penicillinase-stable', default_sir: 'S' },
  { antibiotic_tested: 'Ciprofloxacin', antibiotic_class: 'Fluoroquinolone', default_sir: 'S' },
  { antibiotic_tested: 'Gentamicin', antibiotic_class: 'Aminoglycoside', default_sir: 'S' },
  { antibiotic_tested: 'Erythromycin', antibiotic_class: 'Macrolide', default_sir: 'S' },
  { antibiotic_tested: 'Vancomycin', antibiotic_class: 'Glycopeptide', default_sir: 'S' },
];

export function getPresetPanelForPathogen(pathogen: string, specimenType?: string): PanelAgentPreset[] {
  const pLow = pathogen.toLowerCase();
  const isUrine = (specimenType || '').toLowerCase().includes('urine');
  if (pLow.includes('staphylococcus')) {
    return STAPH_PANEL;
  }
  if (pLow.includes('pseudomonas') || pLow.includes('acinetobacter')) {
    return NON_FERMENTER_PANEL;
  }
  return ENTEROBACTERALES_PANEL.filter((item) =>
    item.antibiotic_tested === 'Nitrofurantoin' ? isUrine : true
  );
}

export function evaluateClientAstPanel(input: {
  pathogen: string;
  specimen_type: string;
  esbl_flag?: string;
  carbapenemase_flag?: string;
  breakpoint_standard?: 'CLSI' | 'EUCAST';
  sector?: SectorType;
  panel: Array<{
    antibiotic_tested: string;
    antibiotic_class: string;
    sir_result: SirResult;
    mic_value?: number | null;
    zone_diameter_mm?: number | null;
  }>;
}): {
  testedClasses: number;
  nonSusceptibleClasses: number;
  predictedProfile: 'Susceptible' | 'Non-MDR Resistant' | 'MDR' | 'XDR' | 'PDR';
  flags: AstEvaluationResult['flags'];
  requiresVerification: boolean;
} {
  const tested = new Set<string>();
  const nonSusceptible = new Set<string>();
  const allFlags: AstEvaluationResult['flags'] = [];
  const seen = new Set<string>();
  let hasCarbR = false;
  let hasColistinR = false;

  for (const row of input.panel) {
    const cls = row.antibiotic_class.toLowerCase();
    tested.add(cls);
    if (row.sir_result === 'R' || row.sir_result === 'I') {
      nonSusceptible.add(cls);
    }
    if (cls.includes('carbapenem') && (row.sir_result === 'R' || row.sir_result === 'I')) {
      hasCarbR = true;
    }
    if (row.antibiotic_tested.toLowerCase().includes('colistin') && row.sir_result === 'R') {
      hasColistinR = true;
    }
    const ev = previewClsiRules({
      pathogen: input.pathogen,
      specimen_type: input.specimen_type,
      antibiotic_tested: row.antibiotic_tested,
      antibiotic_class: row.antibiotic_class,
      sir_result: row.sir_result,
      mic_value: row.mic_value,
      zone_diameter_mm: row.zone_diameter_mm,
      esbl_flag: input.esbl_flag,
      carbapenemase_flag: input.carbapenemase_flag,
      breakpoint_standard: input.breakpoint_standard,
      sector: input.sector,
    });
    for (const fl of ev.flags) {
      const key = `${fl.code}:${fl.message}`;
      if (!seen.has(key)) {
        seen.add(key);
        allFlags.push(fl);
      }
    }
  }

  let profile: 'Susceptible' | 'Non-MDR Resistant' | 'MDR' | 'XDR' | 'PDR' = 'Susceptible';
  if (tested.size >= 4 && nonSusceptible.size >= tested.size && hasCarbR && hasColistinR) {
    profile = 'PDR';
  } else if ((hasCarbR && hasColistinR) || (tested.size >= 4 && tested.size - nonSusceptible.size <= 1 && nonSusceptible.size >= 3 && hasCarbR)) {
    profile = 'XDR';
  } else if (nonSusceptible.size >= 3) {
    profile = 'MDR';
  } else if (nonSusceptible.size >= 1) {
    profile = 'Non-MDR Resistant';
  }

  return {
    testedClasses: tested.size,
    nonSusceptibleClasses: nonSusceptible.size,
    predictedProfile: profile,
    flags: allFlags,
    requiresVerification: allFlags.length > 0,
  };
}

