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
