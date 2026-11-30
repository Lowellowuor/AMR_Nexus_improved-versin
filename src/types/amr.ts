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
  sir_result: SirResult;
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
}

export interface CountyMetric {
  county: string;
  latitude: number;
  longitude: number;
  isolates_n: number;
  mdr_count: number;
  mdr_rate: number;
  ci_low: number;
  ci_high: number;
  delta_vs_national_pp: number;
  hotspot_class: HotspotClass;
  completeness_rate: number;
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

export interface CaseRecord {
  id: string;
  patient_id_hash: string;
  county: string;
  facility_name: string;
  sector: SectorType;
  primary_pathogen: string;
  validation_state: 'pending' | 'confirmed' | 'discrepancy';
  status: 'open' | 'closed';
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
  priority: 'Urgent' | 'High' | 'Routine';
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
  drugs_tested?: string[];
  technician?: string | null;
}

export interface PathogenProfile {
  code: string;
  name: string;
  who_priority: WhoPriorityTier;
  isolates_n: number;
  mdr_count: number;
  aware_resistance: Array<{ aware_class: AwareClass; resistant_n: number; total_n: number }>;
  antibiogram: Array<{
    antibiotic: string;
    antibiotic_class: string;
    aware_class: AwareClass;
    susceptible_n: number;
    intermediate_n: number;
    resistant_n: number;
    total_n: number;
  }>;
  top_counties: Array<{ county: string; n: number; mdr_count: number }>;
  monthly_trend: Array<{ month: string; mdr_rate: number; n: number }>;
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
  active: boolean;
  isolates_90d: number;
  last_submission_at: string;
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
}
