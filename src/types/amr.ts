export type SectorType = 'Human' | 'Animal' | 'Environment';
export type SirResult = 'S' | 'I' | 'R';
export type ConfidenceTier = 'High' | 'Moderate' | 'Borderline';
export type AlertSeverity = 'Critical' | 'High' | 'Medium' | 'Low';
export type AlertStatus = 'open' | 'acknowledged' | 'resolved';
export type SlaStatus = 'on_track' | 'at_risk' | 'breached' | 'met' | 'missed';
export type HotspotClass = 'Persistent' | 'Emerging' | 'Episodic' | 'Baseline';
export type AwareClass = 'Access' | 'Watch' | 'Reserve';
export type WhoPriorityTier = 'Critical' | 'High' | 'Medium';

export interface ShapFeatureContribution {
  feature: string;
  label: string;
  value: number;
  direction: 'increases_risk' | 'decreases_risk';
}

export interface PredictionRecord {
  id: string;
  patient_id_hash: string;
  case_id?: string | null;
  county: string;
  sub_county: string;
  facility_name: string;
  facility_type: string;
  sector: SectorType;
  sub_sector?: string;
  specimen_type: string;
  pathogen: string;
  pathogen_code: string;
  test_method: string;
  antibiotic_tested: string;
  antibiotic_class: string;
  aware_class: AwareClass;
  sir_result: SirResult | 'Pending';
  collection_date: string;
  created_at: string;
  zone_diameter_mm?: number | null;
  mic_value?: number | null;
  esbl_flag?: 'yes' | 'no' | 'unknown';
  carbapenemase_flag?: 'yes' | 'no' | 'unknown';
  gene_markers?: string[];
  latitude?: number | null;
  longitude?: number | null;
  age_years?: number | null;
  sex?: 'female' | 'male' | 'unknown';
  ward_type?: string;
  infection_origin?: 'community' | 'hospital' | 'unknown';
  recent_hospitalisation_12m?: 'yes' | 'no' | 'unknown';
  prior_antibiotic_exposure?: 'yes' | 'no' | 'unknown';
  prior_antibiotic_drug?: string | null;
  prior_antibiotic_days?: number | null;
  prior_otc_exposure?: 'yes' | 'no' | 'unknown';
  prior_abx_source?: string | null;
  mdr_probability: number;
  mdr_flag: boolean;
  confidence_tier: ConfidenceTier;
  shap_top_feature: string;
  shap_value: number;
  shap_summary: string;
  shap_contributions: ShapFeatureContribution[];
  source: 'ml' | 'fallback';
  fallback_used: boolean;
  anomaly_score: number;
  lab_status: 'pending' | 'in_queue' | 'confirmed' | 'rejected';
  confirmed_mdr?: boolean | null;
  outcome_notes?: string | null;
  confirmed_at?: string | null;
  confirmed_by?: string | null;
  data_quality_score: number;
  ast_flags?: Array<{ code: string; severity: string; message: string }>;
  breakpoint_standard?: string;
  breakpoint_version?: string;
  interpreted_at?: string;
  admission_date?: string | null;
  isolate_eligibility?: 'diagnostic' | 'screening' | 'empiric';
  submission_mode?: 'post_ast' | 'empiric';
  resistance_profile?: string;
  priority_phenotypes?: Array<{ code: string; label: string; tier: string }>;
  ast_panel_results?: Array<{
    antibiotic_tested: string;
    antibiotic_class: string;
    reported_sir: SirResult;
    auto_interpreted_sir: SirResult | null;
    breakpoint_basis: string | null;
  }>;
  empiric_mdr_probability?: number;
  model_scope?: string;
  cost_threshold?: number;
  syndrome_profile?: string;
  conformal_set?: string[];
  conformal_abstain?: boolean;
  conformal_coverage_target?: number;
  facility_calibration_applied?: boolean;
  agent_susceptibilities?: Array<{
    antibiotic: string;
    aware_class: AwareClass | string;
    predicted_pct_s: number;
  }>;
  anomaly_drivers?: string[];
  idempotency_key?: string | null;
  coords_masked?: boolean;
}

export interface StandardsRegistry {
  clsi_m100: string;
  eucast: string;
  clsi_m39: string;
  who_aware: string;
  who_bppl: string;
  who_glass: string;
  who_tricycle: string;
  ai_reporting: string;
  legal_framework: string;
  aware_access_target_pct: number;
  model_id?: string;
  model_scope?: string;
  data_as_of?: string;
  facilities_reporting?: number;
}

export interface CountyMetric {
  county: string;
  latitude: number;
  longitude: number;
  isolates_n: number;
  mdr_count: number;
  mdr_rate: number;
  eb_shrunk_rate?: number;
  exceedance_prob?: number;
  fdr_q_value?: number;
  ci_low: number;
  ci_high: number;
  delta_vs_national_pp: number;
  hotspot_class: HotspotClass;
  completeness_rate: number;
  cultures_per_1000_admissions?: number;
  blood_culture_rate_pct?: number;
  low_n_caution?: boolean;
  small_cell_suppressed?: boolean;
  readiness_status?: 'operational' | 'low_stock' | 'stockout';
  missing_agents?: string[];
  diagnostic_blind_spot?: boolean;
  testing_gap_reason?: 'reagent_stockout' | 'no_cultures_submitted' | null;
  otc_exposure_n?: number;
  otc_exposure_known_n?: number;
  otc_exposure_pct?: number | null;
  top_pathogens: Array<{ pathogen: string; n: number; mdr_count: number }>;
  sector_split: Array<{ sector: SectorType; n: number; mdr_count: number }>;
  specimen_split: Array<{ specimen: string; n: number }>;
  class_resistance: Array<{ antibiotic_class: string; resistant_n: number; total_n: number }>;
  sub_counties: Array<{ sub_county: string; n: number; mdr_count: number }>;
  monthly_rates: Array<{ month: string; county_rate: number; national_rate: number; n: number }>;
}

export interface AlertItem {
  id: string;
  title: string;
  description: string;
  alert_type?: string;
  severity: AlertSeverity;
  status: AlertStatus;
  sla_status: SlaStatus;
  county: string;
  pathogen: string;
  sector: SectorType;
  case_id?: string | null;
  action_id?: string | null;
  assigned_to?: string | null;
  age_hours: number;
  escalated: boolean;
  root_cause_hint: string;
  resolution_notes?: string | null;
  closure_reason?: string | null;
  created_at: string;
  acknowledged_at?: string | null;
  resolved_at?: string | null;
}

export interface CaseEvent {
  id: string;
  type: 'created' | 'linked' | 'detached' | 'merged' | 'split' | 'closed' | 'reopened' | 'note';
  actor: string;
  timestamp: string;
  summary: string;
}

export interface CaseNote {
  id: string;
  author: string;
  timestamp: string;
  text: string;
}

export interface IpcBundleChecklist {
  contact_precautions: boolean;
  environmental_cleaning: boolean;
  cohorting_or_isolation: boolean;
  active_ward_screening: boolean;
  antimicrobial_stewardship_review: boolean;
}

export interface CaseIsolateTimelineItem {
  id: string;
  patient_id_hash: string;
  collection_date: string;
  specimen_type: string;
  sir_result: string;
  ward_type?: string | null;
  resistance_profile?: string;
  mdr_flag: boolean;
}

export interface CaseRecord {
  id: string;
  patient_id_hash: string;
  county: string;
  facility_name: string;
  sector: SectorType;
  primary_pathogen: string;
  validation_state: 'pending' | 'confirmed' | 'discrepancy';
  status: 'open' | 'closed';
  clinical_summary?: string;
  is_ipc_cluster?: boolean;
  ipc_bundle?: IpcBundleChecklist;
  patient_count?: number;
  ward_type?: string | null;
  isolate_timeline?: CaseIsolateTimelineItem[];
  isolate_ids: string[];
  sampling_site_id?: string | null;
  alert_ids: string[];
  action_ids: string[];
  created_at: string;
  updated_at: string;
  events: CaseEvent[];
  notes: CaseNote[];
  antibiogram: Array<{
    antibiotic: string;
    aware_class: AwareClass;
    tested_n: number;
    susceptible_n: number;
    intermediate_n: number;
    resistant_n: number;
  }>;
}

export interface LabQueueItem {
  id: string;
  prediction_id: string;
  patient_id_hash: string;
  county: string;
  facility_name: string;
  pathogen: string;
  specimen_type: string;
  priority: 'Urgent' | 'High' | 'Routine' | 'Critical';
  sla_status: SlaStatus;
  status: 'queued' | 'acknowledged' | 'completed' | 'rejected';
  assigned_to?: string | null;
  escalated: boolean;
  submitted_at: string;
  due_at: string;
  predicted_mdr: boolean;
  lab_confirmed_mdr?: boolean | null;
  discrepancy_flag?: boolean;
  discrepancy_reason?: string | null;
  queue_reason?: string;
  drugs_tested?: string[];
  technician?: string | null;
  rejection_reason?: string | null;
}

export interface PathogenProfile {
  code: string;
  name: string;
  who_priority: WhoPriorityTier;
  who_bppl_2024_phenotype?: string;
  isolates_n: number;
  mdr_count: number;
  mdr_rate?: number;
  ci_low?: number;
  ci_high?: number;
  key_mechanisms?: string[];
  aware_resistance: Array<{ aware_class: AwareClass; resistant_n: number; total_n: number }>;
  antibiogram: Array<{
    antibiotic: string;
    antibiotic_class: string;
    aware_class: AwareClass;
    susceptible_n: number;
    intermediate_n: number;
    resistant_n: number;
    total_n: number;
    pct_s?: number;
    pct_i?: number;
    pct_r?: number;
    ci_s_low?: number;
    ci_s_high?: number;
    ci_r_low?: number;
    ci_r_high?: number;
  }>;
  top_counties: Array<{ county: string; n: number; mdr_count: number }>;
  monthly_trend: Array<{ month: string; mdr_rate: number; n: number }>;
  mechanism_trend?: Array<Record<string, string | number>>;
}

export interface RootCauseDriver {
  id: string;
  name: string;
  description: string;
  mdr_with_count: number;
  total_with: number;
  mdr_without_count: number;
  total_without: number;
  missing_count: number;
  missing_pct?: number;
  adjusted_or?: number;
  ci_low?: number;
  ci_high?: number;
  paf_pct?: number;
  confounding_note?: string;
  annotations: Array<{ id: string; author: string; text: string; created_at: string }>;
}

export interface SamplingSite {
  id: string;
  name: string;
  site_type: 'Referral Hospital' | 'County Lab' | 'Livestock Abattoir' | 'Dairy Cooperative' | 'Wastewater Sentinel';
  county: string;
  sector: SectorType;
  latitude: number;
  longitude: number;
  coords_masked?: boolean;
  eqa_status?: string;
  active: boolean;
  reporting_tier?: 'Reporting' | 'Silent' | 'Inactive';
  isolates_90d: number;
  last_submission_at: string;
  stale_days?: number;
  readiness_status?: 'operational' | 'low_stock' | 'stockout';
  culture_media_ok?: boolean;
  missing_agents?: string[];
  readiness_notes?: string | null;
  readiness_updated_at?: string | null;
  live_isolates_count?: number;
  confirmed_count?: number;
  mdr_rate_pct?: number;
  ast_completeness_pct?: number;
  active_ipc_clusters?: number;
}

export interface SamplingSitesResponse {
  items: SamplingSite[];
  summary?: {
    total_sites: number;
    active_sites: number;
    silent_sites: number;
    stockout_sites: number;
    low_stock_sites: number;
    eqa_passed_sites: number;
    counties_covered: number;
    total_kenya_counties: number;
    total_isolates_90d: number;
    sector_counts: Record<SectorType, number>;
    coverage_gaps: Array<{
      county: string;
      isolates_n: number;
      hotspot_class: HotspotClass;
      site_count: number;
      pillars_covered: SectorType[];
      missing_pillars: SectorType[];
    }>;
  };
}

export interface ActionItem {
  id: string;
  title: string;
  alert_class: string;
  assignee: string;
  county: string;
  due_date: string;
  sla_status: SlaStatus;
  status: 'open' | 'in_progress' | 'completed';
  playbook_steps: string[];
  completed_steps?: string[];
  blocker_note?: string | null;
  linked_alert_id?: string | null;
}

export interface AuditEvent {
  id: string;
  actor_email: string;
  actor_role: string;
  ip_address: string;
  action: string;
  resource: string;
  result: 'success' | 'denied' | 'failure';
  timestamp: string;
}

export interface GlassMapping {
  id: string;
  source_field: 'pathogen' | 'antibiotic' | 'specimen';
  local_value: string;
  glass_code: string | null;
  glass_label: string | null;
  mapped: boolean;
  terminology_system?: string;
  version?: string;
  approved_at?: string | null;
}

export interface AstEvaluationResult {
  breakpoint_standard: string;
  breakpoint_version?: string;
  interpreted_at?: string;
  non_human_ecoff_notice?: boolean;
  exposure_note?: string;
  auto_interpreted_sir: SirResult | null;
  breakpoint_basis: string | null;
  reported_sir: string;
  flags: Array<{ code: string; severity: 'critical' | 'warning'; message: string }>;
  requires_lab_verification: boolean;
}

export interface AntibiogramCell {
  n: number;
  susceptible_n: number;
  intermediate_n: number;
  resistant_n: number;
  pct_susceptible: number;
  ci_low?: number;
  ci_high?: number;
  low_n_caution: boolean;
  intrinsic_r?: boolean;
  delta_pct_s?: number | null;
  cascade_tier?: '1st-line Access' | '2nd-line Watch' | 'Reserve / Restricted' | string;
  stockout_flagged?: boolean;
  stockout_sites?: string[];
}

export interface AntibiogramResponse {
  standard: string;
  deduplicated: boolean;
  human_diagnostic_only?: boolean;
  raw_isolates: number;
  deduplicated_isolates: number;
  duplicates_removed: number;
  unlinkable_patient_ids?: number;
  antibiotics: string[];
  antibiotic_tiers?: Record<string, string>;
  stockout_agents?: string[];
  facilities: string[];
  wards: string[];
  matrix: Array<{
    pathogen: string;
    total_isolates: number;
    low_n_caution: boolean;
    cells: Record<string, AntibiogramCell | null>;
  }>;
}

export interface AwareScorecardResponse {
  who_target_access_pct: number;
  aware_edition?: string;
  metric_basis?: string;
  total_n: number;
  national_shares: { access: number; watch: number; reserve: number };
  facilities_meeting_target: number;
  facilities_total: number;
  facilities: Array<{
    facility_name: string;
    county: string;
    total_n: number;
    access_pct: number;
    watch_pct: number;
    reserve_pct: number;
    meets_who_70_target?: boolean;
    meets_who_60_target: boolean;
    reserve_alert: boolean;
    mdr_rate: number;
  }>;
}

export interface WardClusterItem {
  cluster_id: string;
  county: string;
  facility_name: string;
  ward_type: string;
  pathogen: string;
  mechanism: string;
  origin_scope?: string;
  severity: 'Critical' | 'High';
  isolate_count: number;
  patient_count: number;
  window_days: number;
  first_seen: string;
  last_seen: string;
  case_ids: string[];
  prediction_ids: string[];
}

export interface LabReadinessItem {
  id: string;
  county: string;
  facility_name: string;
  reporting_month: string;
  status: 'operational' | 'low_stock' | 'stockout';
  culture_media_ok: boolean;
  missing_agents: string[];
  notes: string | null;
  updated_by: string;
  updated_at: string;
}

export interface ChallengerComparison {
  has_challenger: boolean;
  local_confirmed_used?: number;
  champion: {
    model_id: string;
    trained_at: string;
    metrics: Record<string, number>;
  };
  challenger: {
    model_id: string;
    trained_at: string;
    metrics: Record<string, number>;
  } | null;
  delta_auroc?: number;
  delta_brier?: number;
  promotion_gate?: {
    passed: boolean;
    checks: {
      calibration_slope_ok: boolean;
      auroc_non_inferior: boolean;
      brier_acceptable: boolean;
    };
  };
}

export interface AstPanelEntry {
  antibiotic_tested: string;
  antibiotic_class: string;
  sir_result: SirResult | '';
  mic_value?: number | null;
  zone_diameter_mm?: number | null;
}

export interface PatientHistoryResponse {
  patient_found: boolean;
  prior_count: number;
  prior_mdr_count: number;
  prior_esbl: boolean;
  prior_carbapenemase: boolean;
  prior_pathogens: string[];
  last_seen: string | null;
  recent_records: Array<{
    id: string;
    collection_date: string;
    pathogen: string;
    specimen_type: string;
    resistance_profile: string;
    mdr_flag: boolean;
    facility_name: string;
  }>;
  matching_ward_clusters: WardClusterItem[];
  active_county_clusters: number;
}

export interface DashboardSummaryResponse {
  national_baseline_rate: number;
  total_isolates: number;
  total_mdr: number;
  mdr_ci: { rate: number; low: number; high: number; n: number; k: number };
  delta_vs_prev_period_pp: number;
  open_alerts: number;
  confirmed_outcomes: number;
  completeness_rate: number;
  active_filters?: {
    window: 'all' | '30d' | '90d' | '180d';
    sector: 'all' | SectorType;
    origin: 'all' | 'hospital' | 'community';
    pathogen?: string;
    specimen_type?: string;
    deduplicate: boolean;
  };
  specimen_breakdown?: Array<{
    specimen: string;
    n: number;
    mdr_count: number;
    mdr_rate: number;
    ci_low: number;
    ci_high: number;
  }>;
  m39_summary?: {
    deduplicated: boolean;
    raw_records: number;
    dedup_records: number;
    duplicates_removed: number;
    unlinkable_hashes: number;
  };
  lab_readiness_summary?: {
    total_sites: number;
    operational: number;
    low_stock: number;
    stockout: number;
    blind_spot_counties: Array<{
      county: string;
      status: 'operational' | 'low_stock' | 'stockout';
      missing_agents: string[];
      facility_name: string;
    }>;
  };
  operational_pulse?: {
    active_clusters: number;
    cluster_items: WardClusterItem[];
    lab_queue_pending: number;
    lab_queue_breached: number;
    discrepancies_open: number;
  };
  stewardship_and_reporting?: {
    amu_ddd: {
      access_pct: number;
      watch_pct: number;
      reserve_pct: number;
      mean_ddd_per_1000: number;
      who_target_access_pct: number;
      cohorts_reporting: number;
    };
    khis_sync: {
      reporting_counties: number;
      target_counties: number;
      last_sync_at: string | null;
      last_system: string | null;
    };
  };
  aware_consumption: {
    accessPct: number;
    watchPct: number;
    reservePct: number;
    n: number;
    targetAccessPct?: number;
    metricBasis?: string;
  };
  otc_exposure_summary?: {
    otc_yes_n: number;
    known_n: number;
    unknown_n: number;
    otc_pct: number | null;
    by_source: Record<string, number>;
    top_counties: Array<{ county: string; otc_n: number; known_n: number; otc_pct: number }>;
  };
  testing_intensity?: {
    cultures_per_1000_admissions: number;
    blood_culture_rate_pct: number;
    ast_completeness_pct?: number;
    facilities_reporting: number;
  };
  data_as_of?: string;
  glass_ris_rows?: Array<{
    pathogen_code: string;
    pathogen: string;
    antibiotic: string;
    aware_class: string;
    tested_n: number;
    susceptible_n: number;
    intermediate_n: number;
    resistant_n: number;
    pct_resistant: number;
    pct_susceptible: number;
    deduplicated: boolean;
    county_scope: string;
  }>;
  priority_phenotypes?: Array<{
    code: string;
    label: string;
    tier?: 'Critical' | 'High' | 'Medium';
    who_tier?: 'Critical' | 'High' | 'Medium';
    n?: number;
    tested_n?: number;
    pct?: number;
    rate?: number;
  }>;
  mdr_trend: Array<{ month: string; mdr_rate: number; ci_low: number; ci_high: number; n: number }>;
  by_sector: Array<{ sector: SectorType; n: number; mdr_count: number; mdr_rate: number; ci_low: number; ci_high: number; breakpoint_basis?: string }>;
  by_pathogen: PathogenProfile[];
  glass_indicators: Array<{
    code: string;
    name: string;
    who_priority: 'Critical' | 'High' | 'Medium';
    n: number;
    mdr_rate: number;
    ci_low: number;
    ci_high: number;
  }>;
  counties: CountyMetric[];
}

export interface CompareCohortMetric extends CountyMetric {
  label?: string;
  period_label?: string;
}

export interface ComparePeriodsResponse {
  mode: 'counties' | 'periods';
  filters?: {
    sector: string;
    origin: string;
    deduplicate: boolean;
  };
  counties: CompareCohortMetric[];
  scope_a: CompareCohortMetric;
  scope_b: CompareCohortMetric;
  delta_pp: number;
  diff_ci: {
    diff_pp: number;
    ci_low_pp: number;
    ci_high_pp: number;
    p_value: number;
    statistically_distinguishable: boolean;
  };
  case_mix_adjusted?: {
    adjusted_or: number;
    ci_low: number;
    ci_high: number;
    strata_count: number;
    note: string;
  };
  phenotype_deltas?: Array<{
    antibiotic_class: string;
    rate_a: number;
    n_a: number;
    rate_b: number;
    n_b: number;
    delta_pp: number;
    p_value: number;
    fdr_q_value: number;
    significant: boolean;
  }>;
  aware_delta?: {
    a: { access: number; watch: number; reserve: number };
    b: { access: number; watch: number; reserve: number };
    access_delta_pp: number;
  };
  min_n_warning?: string | null;
  intensity_warning?: string | null;
  blind_spot_warning?: string | null;
  definition_note?: string;
}

export interface ClinicalGuidanceResponse {
  syndrome: string;
  county: string;
  sector: string;
  pathogen: string;
  specimen_type: string;
  county_mdr_rate: number;
  county_isolates_n: number;
  recommended_first_line: string;
  aware_category: string;
  stewardship_caution: string;
  pk_pd_exclusions: string[];
  antibiogram_grounded_options: Array<{
    antibiotic: string;
    aware_class: string;
    local_pct_s: number | null;
    local_n: number;
    low_n_caution: boolean;
    wisca_predicted_pct_s?: number | null;
    clinical_note: string;
  }>;
  personalized_wisca?: Array<{
    antibiotic: string;
    aware_class: string;
    predicted_pct_s: number;
  }>;
  empiric_mdr_risk?: number;
  cost_threshold?: number;
  conformal_set?: string[];
  antibiogram_standard?: string;
  stockout_agents?: string[];
  escalation_note: string;
  disclaimer: string;
}

export interface UnmappedGlassTerm {
  source_field: 'pathogen' | 'antibiotic' | 'specimen';
  local_value: string;
  occurrences: number;
  suggested_code: string;
  suggested_label: string;
  terminology_system: string;
}

export interface ReportPreviewResponse {
  template_id: string;
  title: string;
  period: string;
  scope: string;
  headline_metrics: Array<{ label: string; value: string }>;
  key_findings: string[];
  summary: DashboardSummaryResponse;
}

export interface ReportArchiveItem {
  id: string;
  template_id: string;
  title: string;
  scope: string;
  format: string;
  period: string;
  created_by: string;
  summary: Record<string, unknown>;
  created_at: string;
}

export interface MlDiscrepanciesResponse {
  mismatches: PredictionRecord[];
  mismatch_count: number;
  confirmed_total: number;
  subgroup_live: Array<{
    subgroup: string;
    n: number;
    accuracy: number | null;
    sensitivity: number | null;
    specificity: number | null;
  }>;
  dca_curve: Array<{
    threshold: number;
    model_net_benefit: number;
    treat_all_net_benefit: number;
    treat_none_net_benefit: number;
  }>;
  error_slices?: Array<{
    slice: string;
    n: number;
    error_count: number;
    error_rate_pct: number;
    dominant_error: string;
  }>;
  concept_drift?: {
    mean_predicted_pct: number;
    observed_confirmed_pct: number;
    delta_pp: number;
    status: 'nominal' | 'warning' | 'critical';
    n: number;
  };
  retrain_readiness: {
    confirmed_count: number;
    target_count: number;
    ready: boolean;
    pct: number;
  };
}

